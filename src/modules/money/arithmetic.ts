import { codedRangeError, codedTypeError } from "../../utils/errors";
import { assertInteger, describeValue } from "../../utils/validate";
import { guardBigInt } from "../../utils/numeric";
import type { NumericInput } from "../../utils/numeric";
import type { MoneyOptions } from "./types";
import { ratio, render, rounded, scale, toMinorUnits } from "./core";

/** Add two exact amounts in the same currency scale without floating-point error.
 * @param a First exact amount.
 * @param b Second exact amount.
 * @param options Currency and optional input rounding mode.
 * @returns Fixed-scale decimal string for the sum.
 * @throws TypeError for invalid numeric inputs; RangeError for unsupported currency, excess precision or magnitude.
 * @example addMoney("10.10", "0.20", { currency: "USD" }) // "10.30"
 */
export function addMoney(a: NumericInput, b: NumericInput, options: MoneyOptions): string {
  const digits = scale(options);
  const left = toMinorUnits(a, options);
  const right = toMinorUnits(b, options);
  return guardBigInt(() => render(left + right, digits));
}

/** Subtract `b` from `a` in the same currency scale without floating-point error.
 * @param a Minuend amount.
 * @param b Subtrahend amount.
 * @param options Currency and optional input rounding mode.
 * @returns Fixed-scale decimal string for the difference.
 * @throws TypeError for invalid numeric inputs; RangeError for unsupported currency, excess precision or magnitude.
 * @example subtractMoney("10.00", "2.75", { currency: "USD" }) // "7.25"
 */
export function subtractMoney(a: NumericInput, b: NumericInput, options: MoneyOptions): string {
  const digits = scale(options);
  const left = toMinorUnits(a, options);
  const right = toMinorUnits(b, options);
  return guardBigInt(() => render(left - right, digits));
}

/** Sum an array of exact amounts in the same currency scale. Returns zero at currency scale for an empty array.
 * @param amounts Readonly array of exact amounts; sparse slots reject.
 * @param options Currency and optional input rounding mode.
 * @returns Fixed-scale decimal string for the total.
 * @throws TypeError for non-array or invalid numeric entries; RangeError for unsupported currency, excess precision or magnitude.
 * @example sumMoney(["1.10", "2.20", "3.30"], { currency: "USD" }) // "6.60"
 */
export function sumMoney(amounts: readonly NumericInput[], options: MoneyOptions): string {
  const digits = scale(options);
  if (!Array.isArray(amounts)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `amounts must be an array, received ${describeValue(amounts)}`);
  }
  let total = 0n;
  for (let i = 0; i < amounts.length; i++) {
    if (!(i in amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "amounts must not contain sparse slots");
    total = guardBigInt(() => total + toMinorUnits(amounts[i]!, options));
  }
  return render(total, digits);
}

/** Compare two exact amounts in the same currency scale.
 * @param a First exact amount.
 * @param b Second exact amount.
 * @param options Currency and optional input rounding mode.
 * @returns `-1` if `a < b`, `0` if equal, `1` if `a > b`.
 * @throws TypeError for invalid numeric inputs; RangeError for unsupported currency, excess precision or magnitude.
 * @example compareMoney("10.00", "10.05", { currency: "USD" }) // -1
 */
export function compareMoney(a: NumericInput, b: NumericInput, options: MoneyOptions): -1 | 0 | 1 {
  const left = toMinorUnits(a, options);
  const right = toMinorUnits(b, options);
  return left < right ? -1 : left > right ? 1 : 0;
}

/** Multiply an exact amount by a rational factor and round the result to currency minor units (default: half-even).
 * @param amount Exact monetary amount; excess input precision requires explicit roundingMode.
 * @param factor Exact decimal multiplier (positive, zero or negative).
 * @param options Currency and optional rounding mode (defaults to half-even for the product).
 * @returns Fixed-scale decimal string in the currency's minor units.
 * @throws TypeError for invalid numeric inputs; RangeError for unsupported currency, excess input precision or magnitude.
 * @example multiplyMoney("19.99", "3", { currency: "USD" }) // "59.97"
 */
export function multiplyMoney(amount: NumericInput, factor: NumericInput, options: MoneyOptions): string {
  const digits = scale(options);
  const units = toMinorUnits(amount, options);
  const [n, d] = ratio(factor, "factor");
  return guardBigInt(() => render(rounded(units * n, d, options.roundingMode ?? "half-even"), digits));
}

/** Compute an exact prorated monetary amount: `amount * (used / total)`, rounded to minor units (default: half-even).
 * Useful for SaaS subscription upgrades/downgrades and partial billing periods.
 * @param amount Full-period monetary amount.
 * @param used Non-negative elapsed or used units (for example days used).
 * @param total Strictly positive total units in the period (for example days in billing cycle).
 * @param options Currency and optional rounding mode (defaults to half-even for the prorated result).
 * @returns Fixed-scale decimal string in currency minor units.
 * @example prorateMoney("30.00", 10, 30, { currency: "USD" }) // "10.00"
 */
export function prorateMoney(
  amount: NumericInput,
  used: NumericInput,
  total: NumericInput,
  options: MoneyOptions,
): string {
  const digits = scale(options);
  const units = toMinorUnits(amount, options);
  const [un, ud] = ratio(used, "used");
  const [tn, td] = ratio(total, "total");
  if (un < 0n) throw codedRangeError("ERR_OUT_OF_RANGE", `used must be non-negative, received ${describeValue(used)}`);
  if (tn <= 0n) throw codedRangeError("ERR_OUT_OF_RANGE", `total must be positive, received ${describeValue(total)}`);
  return guardBigInt(() =>
    render(rounded(units * un * td, ud * tn, options.roundingMode ?? "half-even"), digits),
  );
}

/** Prorate an amount by whole days: `amount * activeDays / totalDays`, exact and rounded once (default: half-even).
 * Same arithmetic as {@link prorateMoney}, but the day counts must be integers with `0 <= activeDays <= totalDays`.
 * Counting the days, including whether both end dates count, is the caller's responsibility.
 * @param amount Amount for the whole period; may be negative, for example for credits.
 * @param activeDays Days charged, from 0 to `totalDays`.
 * @param totalDays Days in the period, at least 1.
 * @throws TypeError `ERR_NOT_INTEGER` for fractional days; RangeError `ERR_OUT_OF_RANGE` for day counts outside the period.
 * @example prorateByDays("29.00", 10, 29, { currency: "USD" }) // "10.00"
 */
export function prorateByDays(amount: NumericInput, activeDays: number, totalDays: number, options: MoneyOptions): string {
  assertInteger(activeDays, "activeDays");
  assertInteger(totalDays, "totalDays");
  if (totalDays < 1 || totalDays > Number.MAX_SAFE_INTEGER) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `totalDays must be a positive safe integer, received ${describeValue(totalDays)}`);
  }
  if (activeDays < 0 || activeDays > totalDays) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `activeDays must be between 0 and totalDays (${totalDays}), received ${describeValue(activeDays)}`);
  }
  return prorateMoney(amount, activeDays, totalDays, options);
}

/** Return the absolute value of an exact monetary amount formatted at the currency's scale.
 * @example absMoney("-12.50", { currency: "USD" }) // "12.50"
 */
export function absMoney(amount: NumericInput, options: MoneyOptions): string {
  const digits = scale(options);
  const units = toMinorUnits(amount, options);
  return render(units < 0n ? -units : units, digits);
}

/** Negate an exact monetary amount, normalizing zero to positive `"0.00"` (never `"-0.00"`).
 * @example negateMoney("12.50", { currency: "USD" }) // "-12.50"
 */
export function negateMoney(amount: NumericInput, options: MoneyOptions): string {
  const digits = scale(options);
  const units = toMinorUnits(amount, options);
  return render(units === 0n ? 0n : -units, digits);
}

/** Return the smallest amount in a non-empty list of exact monetary amounts.
 * @example minMoney(["10.00", "2.50", "7.25"], { currency: "USD" }) // "2.50"
 */
export function minMoney(amounts: readonly NumericInput[], options: MoneyOptions): string {
  const digits = scale(options);
  if (!Array.isArray(amounts)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `amounts must be an array, received ${describeValue(amounts)}`);
  }
  if (amounts.length === 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "amounts must not be empty");
  }
  if (!(0 in amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "amounts must not contain sparse slots");
  let best = toMinorUnits(amounts[0]!, options);
  for (let i = 1; i < amounts.length; i++) {
    if (!(i in amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "amounts must not contain sparse slots");
    const current = toMinorUnits(amounts[i]!, options);
    if (current < best) best = current;
  }
  return render(best, digits);
}

/** Return the largest amount in a non-empty list of exact monetary amounts.
 * @example maxMoney(["10.00", "2.50", "7.25"], { currency: "USD" }) // "10.00"
 */
export function maxMoney(amounts: readonly NumericInput[], options: MoneyOptions): string {
  const digits = scale(options);
  if (!Array.isArray(amounts)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `amounts must be an array, received ${describeValue(amounts)}`);
  }
  if (amounts.length === 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "amounts must not be empty");
  }
  if (!(0 in amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "amounts must not contain sparse slots");
  let best = toMinorUnits(amounts[0]!, options);
  for (let i = 1; i < amounts.length; i++) {
    if (!(i in amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "amounts must not contain sparse slots");
    const current = toMinorUnits(amounts[i]!, options);
    if (current > best) best = current;
  }
  return render(best, digits);
}

/** True when the exact monetary amount equals zero minor units.
 * @example isZeroMoney("0.00", { currency: "USD" }) // true
 */
export function isZeroMoney(amount: NumericInput, options: MoneyOptions): boolean {
  return toMinorUnits(amount, options) === 0n;
}

/** True when the exact monetary amount is strictly greater than zero minor units.
 * @example isPositiveMoney("0.01", { currency: "USD" }) // true
 */
export function isPositiveMoney(amount: NumericInput, options: MoneyOptions): boolean {
  return toMinorUnits(amount, options) > 0n;
}

/** True when the exact monetary amount is strictly less than zero minor units.
 * @example isNegativeMoney("-0.01", { currency: "USD" }) // true
 */
export function isNegativeMoney(amount: NumericInput, options: MoneyOptions): boolean {
  return toMinorUnits(amount, options) < 0n;
}

/** Compute an exact percentage of a monetary amount (`percent` `"15"` means 15%), rounded to minor units (default: half-even).
 * @example percentageOfMoney("200.00", "15", { currency: "USD" }) // "30.00"
 */
export function percentageOfMoney(amount: NumericInput, percent: NumericInput, options: MoneyOptions): string {
  const digits = scale(options);
  const units = toMinorUnits(amount, options);
  const [n, d] = ratio(percent, "percent");
  return guardBigInt(() => render(rounded(units * n, d * 100n, options.roundingMode ?? "half-even"), digits));
}
