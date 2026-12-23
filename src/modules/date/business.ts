import { assertObject, describeValue } from "../../utils/validate";
import { codedTypeError, codedRangeError } from "../../utils/errors";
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

const DAY = 86400000;
const MIN = -719528; // 0000-01-01 relative to 1970-01-01.
const MAX = 2932896; // 9999-12-31.
const weekday = (day: number) => ((day + 4) % 7 + 7) % 7;

function parseDate(value: CalendarDateInput): number {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) throw codedRangeError("ERR_INVALID_ARG_VALUE", `Expected YYYY-MM-DD, received ${describeValue(value)}`);
  const year = +value.slice(0, 4), month = +value.slice(5, 7), day = +value.slice(8);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `Invalid Gregorian calendar date: ${describeValue(value)}`);
  }
  return date.getTime() / DAY;
}

function formatDate(day: number): CalendarDateResult {
  if (day < MIN || day > MAX) throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  return new Date(day * DAY).toISOString().slice(0, 10);
}

const DEFAULT_CALENDAR = {
  workdaysPerWeek: 5,
  hasHolidays: false,
  count(start: number, end: number): number {
    const length = end - start;
    let total = Math.floor(length / 7) * 5;
    for (let i = 0; i < length % 7; i++) {
      const wd = weekday(start + i);
      if (wd !== 0 && wd !== 6) total++;
    }
    return total;
  },
  isBusiness(day: number): boolean {
    const wd = weekday(day);
    return wd !== 0 && wd !== 6;
  },
};

function calendar(options: BusinessCalendarOptions) {
  assertObject(options, "options");
  if (
    options.weekend === undefined &&
    (options.holidays === undefined || (Array.isArray(options.holidays) && options.holidays.length === 0))
  ) {
    return DEFAULT_CALENDAR;
  }
  const weekend = options.weekend ?? [0, 6];
  if (!Array.isArray(weekend) || Array.from(weekend).some((n) => !Number.isInteger(n) || n < 0 || n > 6)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.weekend must be an array of integers from 0 through 6, received ${describeValue(weekend)}`);
  }
  const excluded = new Set<number>(weekend);
  if (excluded.size === 7) throw codedRangeError("ERR_INVALID_ARG_VALUE", "Calendar must contain a working weekday");
  if (options.holidays !== undefined && !Array.isArray(options.holidays)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.holidays must be an array, received ${describeValue(options.holidays)}`);
  }
  // Array.from visits sparse slots as undefined so parseDate rejects them.
  const holidays = [...new Set(Array.from(options.holidays ?? [], parseDate))]
    .filter((day) => !excluded.has(weekday(day))).sort((a, b) => a - b);
  const lower = (day: number) => {
    let lo = 0, hi = holidays.length;
    while (lo < hi) { const mid = (lo + hi) >>> 1; if (holidays[mid] < day) lo = mid + 1; else hi = mid; }
    return lo;
  };
  const count = (start: number, end: number) => {
    const length = end - start;
    let total = Math.floor(length / 7) * (7 - excluded.size);
    for (let i = 0; i < length % 7; i++) if (!excluded.has(weekday(start + i))) total++;
    return total - (lower(end) - lower(start));
  };
  return {
    workdaysPerWeek: 7 - excluded.size,
    hasHolidays: holidays.length > 0,
    count,
    isBusiness: (day: number) => !excluded.has(weekday(day)) && holidays[lower(day)] !== day,
  };
}

/** Tests a date against caller-supplied holidays/weekends without timezone effects.
 * @param date Gregorian YYYY-MM-DD date in years 0000 through 9999.
 * @param options Caller-provided weekends and holidays; defaults to Saturday/Sunday.
 * @returns Whether the date is neither a weekend nor a holiday.
 * @throws {RangeError} If dates or weekend rules are invalid.
 * @throws {TypeError} If holidays is not an array.
 * @example isBusinessDay("2026-12-25", { holidays: ["2026-12-25"] }) // false
 */
export function isBusinessDay(date: CalendarDateInput, options: BusinessCalendarOptions = {}): boolean {
  return calendar(options).isBusiness(parseDate(date));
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
export function addBusinessDays(date: CalendarDateInput, amount: number, options: BusinessCalendarOptions = {}): CalendarDateResult {
  const start = parseDate(date), rules = calendar(options);
  if (!Number.isSafeInteger(amount)) throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  if (amount === 0) return date;
  const positive = amount > 0, target = Math.abs(amount);
  const available = positive ? MAX - start : start - MIN;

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
      if (day < MIN || day > MAX) {
        throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
      }
      if (rules.isBusiness(day)) remaining--;
    }
    return formatDate(day);
  }

  const count = (distance: number) => positive ? rules.count(start + 1, start + distance + 1) : rules.count(start - distance, start);
  if (count(available) < target) throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  let low = 1, high = available;
  while (low < high) {
    const mid = Math.floor((low + high) / 2);
    if (count(mid) >= target) high = mid; else low = mid + 1;
  }
  return formatDate(start + (positive ? low : -low));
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
export function differenceInBusinessDays(start: CalendarDateInput, end: CalendarDateInput, options: BusinessCalendarOptions = {}): number {
  const a = parseDate(start), b = parseDate(end), rules = calendar(options);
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
  const from = parseDate(start);
  const to = parseDate(end);
  const rules = calendar(options);
  if (from > to) return [];
  const result: CalendarDateResult[] = [];
  for (let day = from; day <= to; day++) {
    if (rules.isBusiness(day)) result.push(formatDate(day));
  }
  return result;
}

/** Type guard for strict Gregorian YYYY-MM-DD date strings in years 0000 through 9999. Never throws.
 * @param value Unknown candidate value.
 * @returns True if value is a valid YYYY-MM-DD Gregorian calendar date.
 * @example isValidCalendarDate("2024-02-29") // true
 */
export function isValidCalendarDate(value: unknown): value is CalendarDateResult {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = +value.slice(0, 4), month = +value.slice(5, 7), day = +value.slice(8);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

/** Compares two validated Gregorian YYYY-MM-DD dates chronologically.
 * @param a First Gregorian YYYY-MM-DD date.
 * @param b Second Gregorian YYYY-MM-DD date.
 * @returns `-1` if `a < b`, `0` if equal, `1` if `a > b`.
 * @throws {RangeError} If either date is invalid.
 * @example compareCalendarDates("2026-01-01", "2026-01-02") // -1
 */
export function compareCalendarDates(a: CalendarDateInput, b: CalendarDateInput): -1 | 0 | 1 {
  const left = parseDate(a);
  const right = parseDate(b);
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Adds signed calendar days to a YYYY-MM-DD date independently of local timezone and DST.
 * @param date Starting Gregorian YYYY-MM-DD date.
 * @param amount Signed safe integer day offset.
 * @returns Resulting YYYY-MM-DD date.
 * @throws {RangeError} If date, amount or resulting year (0000–9999) is invalid.
 * @example addCalendarDays("2026-02-28", 1) // "2026-03-01"
 */
export function addCalendarDays(date: CalendarDateInput, amount: number): CalendarDateResult {
  const start = parseDate(date);
  if (!Number.isSafeInteger(amount)) throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  const target = start + amount;
  if (!Number.isSafeInteger(target)) throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  return formatDate(target);
}

const isGregorianLeapYear = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
const daysInGregorianMonth = (year: number, monthIndex: number): number => {
  if (monthIndex === 1) return isGregorianLeapYear(year) ? 29 : 28;
  return monthIndex === 3 || monthIndex === 5 || monthIndex === 8 || monthIndex === 10 ? 30 : 31;
};

/** Adds signed calendar months to a YYYY-MM-DD date with end-of-month clamping, independent of timezone and DST.
 * @param date Starting Gregorian YYYY-MM-DD date.
 * @param amount Signed safe integer month offset.
 * @returns Resulting YYYY-MM-DD date.
 * @throws {RangeError} If date, amount or resulting year (0000–9999) is invalid.
 * @example addCalendarMonths("2026-01-31", 1) // "2026-02-28"
 */
export function addCalendarMonths(date: CalendarDateInput, amount: number): CalendarDateResult {
  parseDate(date);
  if (!Number.isSafeInteger(amount)) throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  const year = +date.slice(0, 4);
  const monthIndex = +date.slice(5, 7) - 1;
  const day = +date.slice(8);
  const totalMonths = year * 12 + monthIndex + amount;
  if (!Number.isSafeInteger(totalMonths) || totalMonths < 0 || totalMonths > 9999 * 12 + 11) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonthIndex = totalMonths % 12;
  const clampedDay = Math.min(day, daysInGregorianMonth(targetYear, targetMonthIndex));
  return `${String(targetYear).padStart(4, "0")}-${String(targetMonthIndex + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

/** Subtracts signed calendar days from a YYYY-MM-DD date independently of local timezone and DST.
 * @param date Starting Gregorian YYYY-MM-DD date.
 * @param amount Signed safe integer day offset to subtract.
 * @returns Resulting YYYY-MM-DD date.
 * @example subCalendarDays("2026-03-01", 1) // "2026-02-28"
 */
export function subCalendarDays(date: CalendarDateInput, amount: number): CalendarDateResult {
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
  return addCalendarDays(date, -amount);
}

/** Subtracts signed calendar months from a YYYY-MM-DD date with end-of-month clamping, independent of timezone and DST.
 * @param date Starting Gregorian YYYY-MM-DD date.
 * @param amount Signed safe integer month offset to subtract.
 * @returns Resulting YYYY-MM-DD date.
 * @example subCalendarMonths("2026-03-31", 1) // "2026-02-28"
 */
export function subCalendarMonths(date: CalendarDateInput, amount: number): CalendarDateResult {
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
  const negated = -amount;
  if (!Number.isSafeInteger(negated)) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  return addCalendarMonths(date, negated);
}

/** Adds signed calendar years to a YYYY-MM-DD date with leap-day clamping (Feb 29 -> Feb 28), independent of timezone and DST.
 * @param date Starting Gregorian YYYY-MM-DD date.
 * @param amount Signed safe integer year offset.
 * @returns Resulting YYYY-MM-DD date.
 * @example addCalendarYears("2024-02-29", 1) // "2025-02-28"
 */
export function addCalendarYears(date: CalendarDateInput, amount: number): CalendarDateResult {
  parseDate(date);
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
  const year = +date.slice(0, 4);
  const monthIndex = +date.slice(5, 7) - 1;
  const day = +date.slice(8);
  const targetYear = year + amount;
  if (!Number.isSafeInteger(targetYear) || targetYear < 0 || targetYear > 9999) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  const clampedDay = Math.min(day, daysInGregorianMonth(targetYear, monthIndex));
  return `${String(targetYear).padStart(4, "0")}-${String(monthIndex + 1).padStart(2, "0")}-${String(clampedDay).padStart(2, "0")}`;
}

/** Subtracts signed calendar years from a YYYY-MM-DD date with leap-day clamping, independent of timezone and DST.
 * @param date Starting Gregorian YYYY-MM-DD date.
 * @param amount Signed safe integer year offset to subtract.
 * @returns Resulting YYYY-MM-DD date.
 * @example subCalendarYears("2024-02-29", 1) // "2023-02-28"
 */
export function subCalendarYears(date: CalendarDateInput, amount: number): CalendarDateResult {
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
  const negated = -amount;
  if (!Number.isSafeInteger(negated)) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  return addCalendarYears(date, negated);
}

/** Exact signed calendar day difference between two YYYY-MM-DD dates (`later - earlier`), independent of local timezone and DST.
 * @param later End Gregorian YYYY-MM-DD date.
 * @param earlier Start Gregorian YYYY-MM-DD date.
 * @returns Signed integer number of calendar days.
 * @example differenceInCalendarDateDays("2026-03-01", "2026-02-28") // 1
 */
export function differenceInCalendarDateDays(later: CalendarDateInput, earlier: CalendarDateInput): number {
  const diff = parseDate(later) - parseDate(earlier);
  return diff === 0 ? 0 : diff;
}
