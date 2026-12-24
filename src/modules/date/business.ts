import { codedRangeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import {
  formatCalendarDateSerial,
  MAX_DAY,
  MIN_DAY,
  normalizeBusinessCalendar,
  parseCalendarDateSerial,
} from "./calendar-rules";
import type {
  BusinessCalendarOptions,
  CalendarDateInput,
  CalendarDateResult,
} from "./calendar-rules";

export type {
  BusinessCalendarOptions,
  CalendarDateInput,
  CalendarDateResult,
} from "./calendar-rules";

export {
  isValidCalendarDate,
  compareCalendarDates,
  addCalendarDays,
  addCalendarMonths,
  subCalendarDays,
  subCalendarMonths,
  addCalendarYears,
  subCalendarYears,
  differenceInCalendarDateDays,
} from "./calendar";

/** Tests a date against caller-supplied holidays/weekends without timezone effects.
 * @param date Gregorian YYYY-MM-DD date in years 0000 through 9999.
 * @param options Caller-provided weekends and holidays; defaults to Saturday/Sunday.
 * @returns Whether the date is neither a weekend nor a holiday.
 * @throws {RangeError} If dates or weekend rules are invalid.
 * @throws {TypeError} If holidays is not an array.
 * @example isBusinessDay("2026-12-25", { holidays: ["2026-12-25"] }) // false
 */
export function isBusinessDay(date: CalendarDateInput, options: BusinessCalendarOptions = {}): boolean {
  return normalizeBusinessCalendar(options).isBusiness(parseCalendarDateSerial(date));
}

/**
 * Adds signed business days, excluding the starting date; zero returns the same date.
 * Uses week arithmetic and holiday indexing, independent of local time and DST.
 * Throws on invalid inputs or results outside years 0000 through 9999.
 * @param date Starting Gregorian YYYY-MM-DD date.
 * @param amount Signed safe integer count, excluding the starting day.
 * @param options Caller-provided weekends and holidays.
 * @returns Result as YYYY-MM-DD; zero returns the original date.
 * @throws {RangeError} If dates, amount, weekend rules or result range are invalid.
 * @throws {TypeError} If holidays is not an array.
 * @example addBusinessDays("2026-12-24", 1, { holidays: ["2026-12-25"] }) // "2026-12-28"
 */
export function addBusinessDays(
  date: CalendarDateInput,
  amount: number,
  options: BusinessCalendarOptions = {},
): CalendarDateResult {
  const start = parseCalendarDateSerial(date);
  const rules = normalizeBusinessCalendar(options);
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
  if (amount === 0) return date;
  const positive = amount > 0;
  const target = Math.abs(amount);
  const available = positive ? MAX_DAY - start : start - MIN_DAY;

  // O(1) direct week arithmetic when no holidays are configured (default or custom weekends).
  if (!rules.hasHolidays) {
    const fullWeeks = Math.floor((target - 1) / rules.workdaysPerWeek);
    if (fullWeeks > Math.floor(available / 7)) {
      throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
    }
    let remaining = target - fullWeeks * rules.workdaysPerWeek;
    let day = start + (positive ? fullWeeks * 7 : -fullWeeks * 7);
    const step = positive ? 1 : -1;
    while (remaining > 0) {
      day += step;
      if (day < MIN_DAY || day > MAX_DAY) {
        throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
      }
      if (rules.isBusiness(day)) remaining--;
    }
    return formatCalendarDateSerial(day);
  }

  const count = (distance: number) =>
    positive ? rules.count(start + 1, start + distance + 1) : rules.count(start - distance, start);
  if (count(available) < target) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  let low = 1;
  let high = available;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (count(mid) >= target) high = mid;
    else low = mid + 1;
  }
  return formatCalendarDateSerial(start + (positive ? low : -low));
}

/** Counts business dates in [start, end); reversed arguments negate the result.
 * @param start Gregorian YYYY-MM-DD interval start, included for forward intervals.
 * @param end Gregorian YYYY-MM-DD interval end, excluded for forward intervals.
 * @param options Caller-provided weekends and holidays.
 * @returns Signed business date count, or zero for equal dates.
 * @throws {RangeError} If dates or weekend rules are invalid.
 * @throws {TypeError} If holidays is not an array.
 * @example differenceInBusinessDays("2026-12-24", "2026-12-29", { holidays: ["2026-12-25"] }) // 2
 */
export function differenceInBusinessDays(
  start: CalendarDateInput,
  end: CalendarDateInput,
  options: BusinessCalendarOptions = {},
): number {
  const a = parseCalendarDateSerial(start);
  const b = parseCalendarDateSerial(end);
  const rules = normalizeBusinessCalendar(options);
  return a <= b ? rules.count(a, b) : -rules.count(b, a);
}

/** Returns the first business date strictly after date, never date itself.
 * @param date Gregorian YYYY-MM-DD starting date.
 * @param options Caller-provided weekends and holidays.
 * @returns Next business date as YYYY-MM-DD.
 * @throws {RangeError} If dates, rules or result range are invalid.
 * @throws {TypeError} If holidays is not an array.
 * @example nextBusinessDay("2026-12-25") // "2026-12-28"
 */
export function nextBusinessDay(date: CalendarDateInput, options: BusinessCalendarOptions = {}): CalendarDateResult {
  return addBusinessDays(date, 1, options);
}

/** Returns the first business date strictly before date, never date itself.
 * @param date Gregorian YYYY-MM-DD starting date.
 * @param options Caller-provided weekends and holidays.
 * @returns Previous business date as YYYY-MM-DD.
 * @throws {RangeError} If dates, rules or result range are invalid.
 * @throws {TypeError} If holidays is not an array.
 * @example previousBusinessDay("2026-12-28", { holidays: ["2026-12-25"] }) // "2026-12-24"
 */
export function previousBusinessDay(date: CalendarDateInput, options: BusinessCalendarOptions = {}): CalendarDateResult {
  return addBusinessDays(date, -1, options);
}

/** Lists all business dates in the inclusive interval [start, end]; returns an empty array when start > end.
 * @param start Inclusive Gregorian YYYY-MM-DD start date.
 * @param end Inclusive Gregorian YYYY-MM-DD end date.
 * @param options Caller-provided weekends and holidays.
 * @returns Ordered YYYY-MM-DD business dates.
 * @throws {RangeError} If dates or weekend rules are invalid.
 * @throws {TypeError} If holidays is not an array.
 * @example listBusinessDays("2026-12-24", "2026-12-28", { holidays: ["2026-12-25"] }) // ["2026-12-24", "2026-12-28"]
 */
export function listBusinessDays(
  start: CalendarDateInput,
  end: CalendarDateInput,
  options: BusinessCalendarOptions = {},
): CalendarDateResult[] {
  const from = parseCalendarDateSerial(start);
  const to = parseCalendarDateSerial(end);
  const rules = normalizeBusinessCalendar(options);
  if (from > to) return [];
  const result: CalendarDateResult[] = [];
  for (let day = from; day <= to; day++) {
    if (rules.isBusiness(day)) result.push(formatCalendarDateSerial(day));
  }
  return result;
}
