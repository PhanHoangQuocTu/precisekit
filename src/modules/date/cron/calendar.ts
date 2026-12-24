import { codedRangeError, codedTypeError } from "../../../utils/errors";
import { describeValue } from "../../../utils/validate";
import { utcMsFromParts } from "../../../utils/zone";
import type { ParsedCron } from "./types";

export const DAY_MS = 86_400_000;

/** Milliseconds of civil midnight as if the wall clock were UTC. Days beyond the month's end roll over. */
export const civilMidnight = (year: number, month: number, day: number): number => utcMsFromParts(year, month, day, 0, 0, 0);

/** Whether a civil day satisfies the month and both day fields. `midnight` comes from {@link civilMidnight}. */
export function matchesDay(cron: ParsedCron, midnight: number): boolean {
  const date = new Date(midnight);
  if (!cron.months.includes(date.getUTCMonth() + 1)) return false;
  const inMonth = cron.daysOfMonth.includes(date.getUTCDate());
  const inWeek = cron.daysOfWeek.includes(date.getUTCDay());
  return cron.dayOfMonthRestricted && cron.dayOfWeekRestricted ? inMonth || inWeek : inMonth && inWeek;
}

/** Validated epoch milliseconds of a caller-supplied instant. */
export function resolveInstant(value: unknown, name: string): number {
  if (!(value instanceof Date) && typeof value !== "number") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a Date or epoch milliseconds, received ${describeValue(value)}`);
  }
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) throw codedRangeError("ERR_INVALID_ARG_VALUE", `${name} must be a valid date`);
  return time;
}
