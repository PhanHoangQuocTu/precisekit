import { codedRangeError } from "../../../utils/errors";
import { assertInteger, assertObject, describeValue } from "../../../utils/validate";
import { extractZonedParts, getOffsetSeconds, resolveFixedOffsetSeconds } from "../../../utils/zone";
import { DAY_MS, civilMidnight, matchesDay, resolveInstant } from "./calendar";
import { resolveCron } from "./parser";
import type { NextCronOptions, ParsedCron } from "./types";

const MINUTE_MS = 60_000;
/** More than any UTC offset in the time zone database, including local mean times. */
const MAX_OFFSET_MS = 57_600_000; // 16 hours
const MAX_DATE_MS = 8.64e15;

type Fold = "both" | "earlier" | "later";

/** Distinct UTC offsets in force at some point of a civil day, found by probing around it. */
const offsetsAround = (midnight: number, timeZone: string, fixed: number | undefined): number[] => {
  if (fixed !== undefined) return [fixed * 1000];
  const probes = [midnight - MAX_OFFSET_MS, midnight + DAY_MS / 2, midnight + DAY_MS + MAX_OFFSET_MS];
  const inRange = probes.filter((probe) => Math.abs(probe) <= MAX_DATE_MS);
  return [...new Set(inRange.map((probe) => getOffsetSeconds(probe, timeZone) * 1000))];
};

/** Adds the instants of every matching wall-clock minute of one civil day to `out`. */
const collectDay = (cron: ParsedCron, midnight: number, offsets: readonly number[], timeZone: string, fold: Fold,
  out: number[], from: number, count: number): void => {
  // Fields are sorted. Even in a fold no later wall minute can precede wall - largest offset.
  const largest = Math.max(...offsets);
  const smallest = Math.min(...offsets);
  let cutoff = Infinity;
  const initial = out.length;
  for (const hour of cron.hours) {
    if (midnight + (hour * 60 + 59) * MINUTE_MS - smallest <= from) continue;
    for (const minute of cron.minutes) {
      const wall = midnight + (hour * 60 + minute) * MINUTE_MS;
      if (wall - smallest <= from) continue;
      if (wall - largest > cutoff) return;
      if (offsets.length === 1) {
        out.push(wall - largest);
        if (out.length - initial >= count) return;
        continue;
      }
      // An offset is real for this wall time only if it is in force at the instant it implies. None: gap. Several: fold.
      const instants = offsets
        .map((offset) => wall - offset)
        .filter((instant, index) => Math.abs(instant) <= MAX_DATE_MS && getOffsetSeconds(instant, timeZone) * 1000 === offsets[index])
        .sort((a, b) => a - b);
      if (fold === "both") {
        for (const instant of instants) if (instant > from) out.push(instant);
      }
      else if (instants.length > 0) {
        const chosen = fold === "earlier" ? instants[0]! : instants[instants.length - 1]!;
        if (chosen > from) out.push(chosen);
      }
      if (out.length - initial >= count && cutoff === Infinity) cutoff = wall - smallest;
    }
  }
};

/** Matching civil days from `midnight` on, skipping whole months that cannot match. */
function* matchingDays(cron: ParsedCron, midnight: number, limit: number): Generator<number, void, undefined> {
  for (let day = midnight; day <= limit;) {
    const date = new Date(day);
    if (!cron.months.includes(date.getUTCMonth() + 1)) {
      day = civilMidnight(date.getUTCFullYear(), date.getUTCMonth() + 2, 1);
      continue;
    }
    if (matchesDay(cron, day)) yield day;
    day += DAY_MS;
  }
}

/** Occurrences strictly after `from` and not after `deadline`, in increasing order without duplicates. */
function* occurrences(cron: ParsedCron, from: number, deadline: number, timeZone: string, fold: Fold, count: number): Generator<number, void, undefined> {
  const { year, month, day } = extractZonedParts(from, timeZone); // also validates the zone
  const fixed = resolveFixedOffsetSeconds(timeZone);
  // Clocks going back across midnight can return to the previous civil day, so start one day early.
  const start = Math.max(civilMidnight(year, month, day) - DAY_MS, -MAX_DATE_MS);
  let pending: number[] = [];
  let pendingDay = Number.NaN;
  const flush = (): number[] => {
    const ready = pending.filter((time) => time <= deadline).sort((a, b) => a - b);
    pending = [];
    return ready;
  };
  for (const midnight of matchingDays(cron, start, deadline + MAX_OFFSET_MS)) {
    if (midnight - pendingDay !== DAY_MS) yield* flush();
    const offsets = offsetsAround(midnight, timeZone, fixed);
    collectDay(cron, midnight, offsets, timeZone, fold, pending, from, count);
    pendingDay = midnight;
    // Around a transition, instants of this day and the next can interleave: hold them until a day with a single offset.
    if (offsets.length === 1 || (pending.length >= count &&
        pending.every(time => time < midnight + DAY_MS - MAX_OFFSET_MS))) yield* flush();
  }
  yield* flush();
}

const search = (cron: string | ParsedCron, count: number, options: NextCronOptions): Date[] => {
  const parsed = resolveCron(cron);
  assertObject(options, "options");
  const from = options.from === undefined ? Date.now() : resolveInstant(options.from, "options.from");
  const { timeZone = "UTC", fold = "both", maxYears = 8 } = options;
  if (fold !== "both" && fold !== "earlier" && fold !== "later") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.fold must be "both", "earlier" or "later", received ${describeValue(fold)}`);
  }
  assertInteger(maxYears, "options.maxYears");
  if (maxYears < 1 || maxYears > 100) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxYears must be between 1 and 100, received ${describeValue(maxYears)}`);
  }
  const horizon = new Date(from);
  horizon.setUTCFullYear(horizon.getUTCFullYear() + maxYears);
  const deadline = Number.isNaN(horizon.getTime()) ? MAX_DATE_MS : horizon.getTime();
  const found: Date[] = [];
  for (const time of occurrences(parsed, from, deadline, timeZone, fold, count)) {
    found.push(new Date(time));
    if (found.length === count) return found;
  }
  throw codedRangeError(
    "ERR_OUT_OF_RANGE",
    `Cron search found ${found.length} of ${count} occurrences within ${maxYears} years; later ones may exist, raise options.maxYears`,
  );
};

/**
 * First occurrence strictly after `options.from` (default: now), at the start of a wall-clock minute.
 *
 * The wall clock is UTC unless `options.timeZone` is set, never the system zone. Times skipped when clocks go forward do not occur.
 * Times repeated when clocks go back occur twice unless `options.fold` selects one. Zone rules come from the runtime's data.
 * @throws RangeError `ERR_OUT_OF_RANGE` when nothing is found within `options.maxYears`; that does not prove there is no later one.
 * @example nextCronDate("30 2 * * *", { from: new Date("2026-03-08T05:00:00Z"), timeZone: "America/New_York" }).toISOString() // "2026-03-09T06:30:00.000Z"
 */
export function nextCronDate(cron: string | ParsedCron, options: NextCronOptions = {}): Date {
  return search(cron, 1, options)[0]!;
}

/**
 * The next `count` occurrences (1 to 10,000) in strictly increasing order, with the rules of {@link nextCronDate}.
 * Throws instead of returning fewer when the shared `options.maxYears` horizon ends first.
 * @example nextCronOccurrences("@daily", 2, { from: 0 }).map((d) => d.toISOString()) // ["1970-01-02T00:00:00.000Z", "1970-01-03T00:00:00.000Z"]
 */
export function nextCronOccurrences(cron: string | ParsedCron, count: number, options: NextCronOptions = {}): Date[] {
  assertInteger(count, "count");
  if (count < 1 || count > 10_000) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `count must be between 1 and 10000, received ${describeValue(count)}`);
  }
  return search(cron, count, options);
}
