import { codedRangeError, codedTypeError } from "../../utils/errors";
import { assertObject, describeValue } from "../../utils/validate";

/** A validated-at-runtime Gregorian date-only string, years 0000 through 9999. */
export type CalendarDateInput = string;
/** A Gregorian date-only string formatted as YYYY-MM-DD. */
export type CalendarDateResult = string;

/** Calendar rules supplied by the caller; no official holiday database is included. */
export interface BusinessCalendarOptions {
  /** Sunday=0 through Saturday=6. Defaults to [0, 6]. */
  weekend?: readonly (0 | 1 | 2 | 3 | 4 | 5 | 6)[];
  holidays?: readonly CalendarDateInput[];
}

export const DAY_MS = 86_400_000;
export const MIN_DAY = -719_528; // 0000-01-01 relative to 1970-01-01.
export const MAX_DAY = 2_932_896; // 9999-12-31.

export const weekdayOfSerial = (day: number): number => (((day + 4) % 7) + 7) % 7;

export function parseCalendarDateSerial(value: CalendarDateInput): number {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `Expected YYYY-MM-DD, received ${describeValue(value)}`);
  }
  const year = +value.slice(0, 4);
  const month = +value.slice(5, 7);
  const day = +value.slice(8);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `Invalid Gregorian calendar date: ${describeValue(value)}`);
  }
  return date.getTime() / DAY_MS;
}

export function formatCalendarDateSerial(day: number): CalendarDateResult {
  if (day < MIN_DAY || day > MAX_DAY) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** @internal Normalized business-calendar predicate and range counter. */
export interface NormalizedBusinessCalendar {
  readonly workdaysPerWeek: number;
  readonly hasHolidays: boolean;
  count(start: number, end: number): number;
  isBusiness(day: number): boolean;
}

const DEFAULT_CALENDAR: NormalizedBusinessCalendar = {
  workdaysPerWeek: 5,
  hasHolidays: false,
  count(start: number, end: number): number {
    const length = end - start;
    let total = Math.floor(length / 7) * 5;
    for (let i = 0; i < length % 7; i++) {
      const wd = weekdayOfSerial(start + i);
      if (wd !== 0 && wd !== 6) total++;
    }
    return total;
  },
  isBusiness(day: number): boolean {
    const wd = weekdayOfSerial(day);
    return wd !== 0 && wd !== 6;
  },
};

/** @internal Validate and normalize caller-supplied weekend/holiday rules, preserving zero-allocation default fast path. */
export function normalizeBusinessCalendar(options: BusinessCalendarOptions): NormalizedBusinessCalendar {
  assertObject(options, "options");
  if (
    options.weekend === undefined &&
    (options.holidays === undefined || (Array.isArray(options.holidays) && options.holidays.length === 0))
  ) {
    return DEFAULT_CALENDAR;
  }
  const weekend = options.weekend ?? [0, 6];
  if (!Array.isArray(weekend) || Array.from(weekend).some((n) => !Number.isInteger(n) || n < 0 || n > 6)) {
    throw codedRangeError(
      "ERR_INVALID_ARG_VALUE",
      `options.weekend must be an array of integers from 0 through 6, received ${describeValue(weekend)}`,
    );
  }
  const excluded = new Set<number>(weekend);
  if (excluded.size === 7) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "Calendar must contain a working weekday");
  }
  if (options.holidays !== undefined && !Array.isArray(options.holidays)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.holidays must be an array, received ${describeValue(options.holidays)}`);
  }
  // Array.from visits sparse slots as undefined so parseCalendarDateSerial rejects them.
  const holidays = [...new Set(Array.from(options.holidays ?? [], parseCalendarDateSerial))]
    .filter((day) => !excluded.has(weekdayOfSerial(day)))
    .sort((a, b) => a - b);

  const lowerBound = (day: number): number => {
    let lo = 0;
    let hi = holidays.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (holidays[mid]! < day) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };

  const count = (start: number, end: number): number => {
    const length = end - start;
    let total = Math.floor(length / 7) * (7 - excluded.size);
    for (let i = 0; i < length % 7; i++) {
      if (!excluded.has(weekdayOfSerial(start + i))) total++;
    }
    return total - (lowerBound(end) - lowerBound(start));
  };

  return {
    workdaysPerWeek: 7 - excluded.size,
    hasHolidays: holidays.length > 0,
    count,
    isBusiness: (day: number) => !excluded.has(weekdayOfSerial(day)) && holidays[lowerBound(day)] !== day,
  };
}
