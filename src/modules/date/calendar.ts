import { codedRangeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import {
  formatCalendarDateSerial,
  parseCalendarDateSerial,
} from "./calendar-rules";
import type { CalendarDateInput, CalendarDateResult } from "./calendar-rules";

const isGregorianLeapYear = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

const daysInGregorianMonth = (year: number, monthIndex: number): number => {
  if (monthIndex === 1) return isGregorianLeapYear(year) ? 29 : 28;
  return monthIndex === 3 || monthIndex === 5 || monthIndex === 8 || monthIndex === 10 ? 30 : 31;
};

/** Type guard for strict Gregorian YYYY-MM-DD date strings in years 0000 through 9999. Never throws.
 * @param value Unknown candidate value.
 * @returns True if value is a valid YYYY-MM-DD Gregorian calendar date.
 * @example isValidCalendarDate("2024-02-29") // true
 */
export function isValidCalendarDate(value: unknown): value is CalendarDateResult {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const year = +value.slice(0, 4);
  const month = +value.slice(5, 7);
  const day = +value.slice(8);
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
  const left = parseCalendarDateSerial(a);
  const right = parseCalendarDateSerial(b);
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
  const start = parseCalendarDateSerial(date);
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
  const target = start + amount;
  if (!Number.isSafeInteger(target)) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  return formatCalendarDateSerial(target);
}

/** Adds signed calendar months to a YYYY-MM-DD date with end-of-month clamping, independent of timezone and DST.
 * @param date Starting Gregorian YYYY-MM-DD date.
 * @param amount Signed safe integer month offset.
 * @returns Resulting YYYY-MM-DD date.
 * @throws {RangeError} If date, amount or resulting year (0000–9999) is invalid.
 * @example addCalendarMonths("2026-01-31", 1) // "2026-02-28"
 */
export function addCalendarMonths(date: CalendarDateInput, amount: number): CalendarDateResult {
  parseCalendarDateSerial(date);
  if (!Number.isSafeInteger(amount)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `amount must be a safe integer, received ${describeValue(amount)}`);
  }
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
  parseCalendarDateSerial(date);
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
  const diff = parseCalendarDateSerial(later) - parseCalendarDateSerial(earlier);
  return diff === 0 ? 0 : diff;
}
