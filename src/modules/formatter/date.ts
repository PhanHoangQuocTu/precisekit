import { ExactDecimal, outOfRange, overflowError, toDecimal } from "../../utils/numeric";
import { NumericRangeError, NumericTypeError } from "../../utils/errors";
import { assertObject, describeValue } from "../../utils/validate";
import type { NumericInput } from "../../utils/numeric";

export { isValidDate, formatDate, formatRelativeTime } from "./date-core";
export type { DateInput, FormatLocale, DateFnsLikeLocale, FormatDateOptions, RelativeTimeOptions } from "./date-core";

/** Options for {@link formatDuration}. */
export interface DurationOptions {
  /** Keep only the N largest non-zero units, e.g. 2 -> "1h 2m". Default: all. */
  maxUnits?: number;
}

/** Compact duration: 3723000 -> "1h 2m 3s"; under one second shows "ms". Accepts number, bigint and numeric strings; fractions of a millisecond are dropped. */
export function formatDuration(
  milliseconds: NumericInput,
  options: DurationOptions = {}
): string {
  assertObject(options, "options");
  const parsed = toDecimal(milliseconds, "milliseconds");
  if (parsed.isNeg() && !parsed.isZero()) throw outOfRange("milliseconds must be non-negative");
  const { maxUnits = Infinity } = options;
  if (maxUnits !== Infinity && (!Number.isInteger(maxUnits) || maxUnits < 1)) {
    throw outOfRange("maxUnits must be a positive integer");
  }
  const total = BigInt(parsed.floor().toFixed());
  if (total < 1000n) return `${total}ms`;
  let seconds = total / 1000n;
  const parts: string[] = [];
  for (const [label, size] of [["d", 86400n], ["h", 3600n], ["m", 60n], ["s", 1n]] as const) {
    const amount = seconds / size;
    seconds -= amount * size;
    if (amount > 0n) parts.push(`${amount}${label}`);
  }
  return parts.slice(0, maxUnits).join(" ");
}

const DURATION_UNITS: Record<string, number> = {
  ms: 1, msec: 1, msecs: 1, millisecond: 1, milliseconds: 1,
  s: 1000, sec: 1000, secs: 1000, second: 1000, seconds: 1000,
  m: 60_000, min: 60_000, mins: 60_000, minute: 60_000, minutes: 60_000,
  h: 3_600_000, hr: 3_600_000, hrs: 3_600_000, hour: 3_600_000, hours: 3_600_000,
  d: 86_400_000, day: 86_400_000, days: 86_400_000,
  w: 604_800_000, wk: 604_800_000, wks: 604_800_000, week: 604_800_000, weeks: 604_800_000,
};

const DURATION_PART = /(?:\s*(?:,|\band\b))?\s*([0-9]*\.?[0-9]+)\s*([a-z]*)/iy;

/**
 * Inverse of `formatDuration`: `"1h 2m 3s"`, `"1.5h"`, `"2 days, 4 hours"` or `"500ms"` to whole milliseconds.
 * Units: ms, s, m, h, d, w (and their long forms). A bare number is milliseconds. Sums are exact and a
 * fraction of a millisecond is rounded half-up. Throws `ERR_INVALID_FORMAT` for text it cannot read and
 * `ERR_OVERFLOW` beyond `Number.MAX_SAFE_INTEGER`.
 */
export function parseDuration(text: string): number {
  if (typeof text !== "string") {
    throw new NumericTypeError("ERR_INVALID_FORMAT", `text must be a string, received ${describeValue(text)}`);
  }
  const invalid = (): never => {
    throw new NumericTypeError("ERR_INVALID_FORMAT", `Cannot read ${describeValue(text)} as a duration such as "1h 2m 3s"`);
  };
  const source = text.trim();
  if (source === "") return invalid();
  let total = new ExactDecimal(0);
  let position = 0;
  let parts = 0;
  while (position < source.length) {
    DURATION_PART.lastIndex = position;
    const match = DURATION_PART.exec(source);
    if (!match) return invalid();
    const rawAmount = match[1];
    const rawUnit = match[2] ?? "";
    if (rawAmount === undefined) return invalid();
    const size = rawUnit === "" ? 1 : DURATION_UNITS[rawUnit.toLowerCase()];
    // A bare number means milliseconds, but only when it is the whole text.
    if (size === undefined || (rawUnit === "" && (parts > 0 || DURATION_PART.lastIndex < source.length))) return invalid();
    parts++;
    total = total.add(new ExactDecimal(rawAmount).mul(size));
    position = DURATION_PART.lastIndex;
  }
  const rounded = total.toDecimalPlaces(0);
  const milliseconds = rounded.toNumber();
  if (!rounded.isFinite()) throw overflowError("Duration");
  if (milliseconds > Number.MAX_SAFE_INTEGER) {
    throw new NumericRangeError("ERR_OVERFLOW", "Duration exceeds Number.MAX_SAFE_INTEGER milliseconds");
  }
  return milliseconds;
}
