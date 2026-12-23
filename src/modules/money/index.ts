/**
 * Exact BigInt minor-unit money arithmetic, tax/discount calculations, largest-remainder allocation,
 * SaaS proration, currency conversion, compound interest, loan amortization, and scoped currency helpers.
 *
 * @module money
 */
import {
  codedRangeError,
  codedTypeError,
  getErrorArgument,
  getErrorCode,
  hasErrorCode,
  NumericRangeError,
  NumericTypeError,
} from "../../utils/errors";
import { isSupportedCurrency } from "../formatter/country-currencies";
import { basisPointsToRate, percentToRate, rateToBasisPoints, rateToPercent } from "../math/arithmetic";
import type { RoundingMode } from "../math/arithmetic";
import { describeValue } from "../../utils/validate";
import type { NumericErrorCode, PreciseKitErrorCode } from "../../utils/errors";
import { getNumberFormat, toCanonicalIntlNumber } from "../../utils/intl";
import { checkBigInt, guardBigInt, MAX_EXPONENT, outOfRange, toDecimal } from "../../utils/numeric";
import type { NumericInput } from "../../utils/numeric";
import { Decimal as ExactDecimal } from "../../utils/decimal";

export {
  NumericTypeError,
  NumericRangeError,
  hasErrorCode,
  getErrorCode,
  getErrorArgument,
  percentToRate,
  rateToPercent,
  basisPointsToRate,
  rateToBasisPoints,
};
export type { NumericErrorCode, PreciseKitErrorCode };

/**
 * Currency scales depend on the runtime ICU/CLDR data; supported codes use the bundled active-tender snapshot.
 * Custom three-letter codes need an explicit `fractionDigits`.
 */
export interface MoneyOptions {
  currency: string;
  roundingMode?: RoundingMode;
  /**
   * Minor-unit digits for a custom currency code that is not in the bundled list (for example an in-app token).
   * An integer from 0 through 18. A supported code keeps its standard scale, and a different value is rejected.
   */
  fractionDigits?: number;
}
/** Options for {@link roundMoney} requiring an explicit `roundingMode`. */
export interface RoundMoneyOptions extends MoneyOptions { roundingMode: RoundingMode }
/** Options for {@link formatMoney} and {@link createMoneyHelper}. */
export interface FormatMoneyOptions extends MoneyOptions {
  locale?: Intl.LocalesArgument;
  currencyDisplay?: Intl.NumberFormatOptions["currencyDisplay"];
  currencySign?: Intl.NumberFormatOptions["currencySign"];
  useGrouping?: Intl.NumberFormatOptions["useGrouping"];
}
/** Options for {@link convertMoney} between source and target currencies. */
export interface ConvertMoneyOptions {
  from: string;
  to: string;
  roundingMode?: RoundingMode;
  /** Minor-unit digits when `from` is a custom currency code; see `MoneyOptions.fractionDigits`. */
  fromFractionDigits?: number;
  /** Minor-unit digits when `to` is a custom currency code; see `MoneyOptions.fractionDigits`. */
  toFractionDigits?: number;
}
/** Options for {@link calculateTax} (`"inclusive"` or `"exclusive"`). */
export interface TaxOptions extends MoneyOptions { mode: "inclusive" | "exclusive" }
/** Result returned by {@link calculateTax} with fixed-scale strings. */
export interface TaxResult { subtotal: string; tax: string; total: string }
/** Discount specification (`"fixed"` amount or `"percentage"` points) for {@link applyDiscount}. */
export type DiscountOptions = { type: "fixed" | "percentage"; value: NumericInput };
/** Result returned by {@link applyDiscount} with fixed-scale strings. */
export interface DiscountResult { original: string; discount: string; final: string }

const modes: readonly RoundingMode[] = ["up", "down", "ceil", "floor", "half-up", "half-down", "half-even"];
const POW10_SCALE: readonly bigint[] = Array.from({ length: 19 }, (_, i) => 10n ** BigInt(i));
const MAX_FAST_RENDER = 9_007_199_254_740_991n;
const scaleCache = new Map<string, number>();
const MONEY_FORMAT_CACHE_LIMIT = 64;
const moneyFormatCache = new Map<string, Intl.NumberFormat>();
let lastMoneyFormatKey: string | undefined;
function scale(options: MoneyOptions): number {
  if (!options || typeof options.currency !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `currency must be a string, received ${describeValue(options?.currency)}`);
  const code = options.currency.toUpperCase();
  const custom = options.fractionDigits;
  if (custom !== undefined) {
    if (typeof custom !== "number") throw codedTypeError("ERR_INVALID_ARG_TYPE", `fractionDigits must be a number, received ${describeValue(custom)}`);
    if (!Number.isInteger(custom) || custom < 0 || custom > 18) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `fractionDigits must be an integer from 0 through 18, received ${describeValue(custom)}`);
    }
  }
  if (options.roundingMode !== undefined && !modes.includes(options.roundingMode)) {
    throw outOfRange(`Invalid roundingMode: ${describeValue(options.roundingMode)}`);
  }
  if (!isSupportedCurrency(code)) {
    if (custom === undefined) throw outOfRange(`Unsupported currency: ${describeValue(options.currency)}`);
    if (!/^[A-Z]{3}$/.test(code)) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", `currency must be a three-letter code, received ${describeValue(options.currency)}`);
    }
    return custom;
  }
  let digits = scaleCache.get(code);
  if (digits === undefined) {
    digits = new Intl.NumberFormat("en-US", { style: "currency", currency: code }).resolvedOptions().maximumFractionDigits ?? 2;
    scaleCache.set(code, digits); // bounded: only codes from the bundled currency list reach here
  }
  if (custom !== undefined && custom !== digits) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `fractionDigits ${custom} conflicts with the standard scale ${digits} of ${code}`);
  }
  return digits;
}
function decimalToRatio(d: ExactDecimal): [bigint, bigint] {
  return guardBigInt(() => {
    const signed = d.neg ? -d.c : d.c;
    if (d.x >= 0) {
      return [signed * (d.x <= 18 ? POW10_SCALE[d.x]! : 10n ** BigInt(d.x)), 1n];
    }
    const shift = -d.x;
    return [signed, shift <= 18 ? POW10_SCALE[shift]! : 10n ** BigInt(shift)];
  });
}
function ratio(value: NumericInput, name: string): [bigint, bigint] {
  return decimalToRatio(toDecimal(value, name));
}
function decimalToMinorUnits(d: ExactDecimal, digits: number, mode: RoundingMode): bigint {
  const signed = d.neg ? -d.c : d.c;
  if (signed === 0n) return 0n;
  const scaledExp = d.e + digits;
  if (scaledExp > MAX_EXPONENT) {
    throw new NumericRangeError("ERR_OVERFLOW", "Money result exceeds supported decimal precision range");
  }
  if (scaledExp < -1) {
    // Strictly less than 0.1 minor units: avoid building a huge 10^drop BigInt divisor.
    if (mode === "up") return d.neg ? -1n : 1n;
    if (mode === "ceil") return d.neg ? 0n : 1n;
    if (mode === "floor") return d.neg ? -1n : 0n;
    return 0n;
  }
  const shift = d.x + digits;
  if (shift >= 0) {
    const factor = shift <= 18 ? POW10_SCALE[shift]! : 10n ** BigInt(shift);
    return checkBigInt(signed * factor, "Money result");
  }
  const drop = -shift;
  const divisor = drop <= 18 ? POW10_SCALE[drop]! : 10n ** BigInt(drop);
  return rounded(signed, divisor, mode);
}
function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}
function rounded(n: bigint, d: bigint, mode?: RoundingMode): bigint {
  const neg = n < 0n;
  const a = neg ? -n : n;
  let q = a / d;
  const r = a % d;
  if (r !== 0n) {
    if (mode === undefined) throw outOfRange("Amount exceeds currency precision; provide roundingMode");
    const up = mode === "up" || mode === "ceil" && !neg || mode === "floor" && neg ||
      (mode.startsWith("half-") && (r * 2n > d || r * 2n === d && (mode === "half-up" || mode === "half-even" && q % 2n !== 0n)));
    if (up) q++;
  }
  return checkBigInt(neg ? -q : q, "Money result");
}
function render(value: bigint, digits: number): string {
  if (value >= 0n && value <= MAX_FAST_RENDER) {
    if (digits === 2) {
      const n = Number(value);
      const cents = n % 100;
      const whole = (n - cents) / 100;
      return cents < 10 ? `${whole}.0${cents}` : `${whole}.${cents}`;
    }
    if (digits === 0) return String(Number(value));
  }
  checkBigInt(value, "Money result");
  const text = (value < 0n ? -value : value).toString().padStart(digits + 1, "0");
  return (value < 0n ? "-" : "") + (digits ? text.slice(0, -digits) + "." + text.slice(-digits) : text);
}
/** Convert an exact amount to bigint minor units. Excess precision requires explicit rounding; inputs are never mutated.
 * @param amount Exact decimal amount; number inputs retain only the precision already present in JavaScript.
 * @param options Active currency code and optional rounding mode.
 * @returns Signed bigint minor units for the runtime currency scale.
 * @throws TypeError for invalid numeric inputs; RangeError for unsupported currency, excess precision or unsupported magnitude.
 * @example toMinorUnits("12.34", { currency: "USD" }) // 1234n
 */
const PLAIN_SHORT_MONEY = /^[+-]?\d{1,30}(?:\.\d{1,18})?$/;

export function toMinorUnits(amount: NumericInput, options: MoneyOptions): bigint {
  const digits = scale(options);
  if (typeof amount === "string" && amount.length <= 36 && PLAIN_SHORT_MONEY.test(amount)) {
    const dot = amount.indexOf(".");
    const fracLen = dot === -1 ? 0 : amount.length - dot - 1;
    if (fracLen <= digits) {
      const sign = amount.charCodeAt(0) === 45 ? -1n : 1n;
      const start = amount.charCodeAt(0) === 45 || amount.charCodeAt(0) === 43 ? 1 : 0;
      const intPart = dot === -1 ? amount.slice(start) : amount.slice(start, dot);
      const fracPart = dot === -1 ? "" : amount.slice(dot + 1);
      const padded = intPart + fracPart + (digits > fracLen ? "0".repeat(digits - fracLen) : "");
      const units = BigInt(padded);
      return units === 0n ? 0n : sign * units;
    }
  }
  const [n, d] = ratio(amount, "amount");
  return guardBigInt(() => rounded(n * POW10_SCALE[digits], d, options.roundingMode));
}
/** Convert bigint or integer-string minor units to fixed-scale decimal text. Rejects nonintegers and unknown currencies.
 * @param amount Signed bigint or integer-string minor units.
 * @param options Active currency code and optional rounding mode validation.
 * @returns Decimal string with exactly the currency's fraction digits.
 * @throws TypeError for noninteger input; RangeError for unsupported currency or magnitude.
 * @example fromMinorUnits(1234n, { currency: "USD" }) // "12.34"
 */
export function fromMinorUnits(amount: bigint | string, options: MoneyOptions): string {
  const digits = scale(options);
  if (typeof amount !== "bigint" && (typeof amount !== "string" || !/^[+-]?\d+$/.test(amount))) throw codedTypeError("ERR_INVALID_ARG_TYPE", `minor units must be bigint or integer string, received ${describeValue(amount)}`);
  const value = toDecimal(amount, "amount").toBigInt();
  return render(value, digits);
}
/** Split positive or negative money by exact nonnegative ratios. Largest remainders win; ties use input order.
 * @param amount Exact amount to distribute; excess precision requires explicit rounding.
 * @param ratios Nonempty nonnegative exact weights whose total is positive; caller data is not mutated.
 * @param options Currency and optional input rounding mode.
 * @returns Fixed-scale amounts in ratio order whose minor units sum to the input amount's minor units.
 * @throws TypeError for invalid numeric inputs; RangeError for invalid ratios, precision, currency or magnitude.
 * @example allocateMoney("10", [1, 1, 1], { currency: "USD" }) // ["3.34", "3.33", "3.33"]
 */
export function allocateMoney(amount: NumericInput, ratios: readonly NumericInput[], options: MoneyOptions): string[] {
  const digits = scale(options);
  const units = toMinorUnits(amount, options);
  if (!Array.isArray(ratios) || ratios.length === 0) throw outOfRange("ratios must be nonempty");
  const parsed = Array.from(ratios, v => toDecimal(v, "ratio"));
  if (parsed.some(v => v.neg && !v.isZero())) throw outOfRange("ratios must be nonnegative");
  const exp = parsed.reduce((min, v) => Math.min(min, v.x), 0);
  return guardBigInt(() => {
    const weights = parsed.map(v => v.c * 10n ** BigInt(v.x - exp));
    const total = weights.reduce((a, b) => a + b, 0n);
    if (!total) throw outOfRange("ratio total must be positive");
    const magnitude = units < 0n ? -units : units;
    const shares = weights.map(w => magnitude * w / total);
    let left = magnitude - shares.reduce((a, b) => a + b, 0n);
    const order = weights.map((w, i) => ({ i, remainder: magnitude * w % total })).sort((a, b) => a.remainder > b.remainder ? -1 : a.remainder < b.remainder ? 1 : a.i - b.i);
    for (const { i } of order) { if (left === 0n) break; shares[i]++; left--; }
    return shares.map(v => render(units < 0n ? -v : v, digits));
  });
}
/** Calculate inclusive/exclusive tax; rate "0.08" means 8%. Generated values round half-even by default; refunds retain sign.
 * @param amount Exact subtotal for exclusive mode or total for inclusive mode.
 * @param rate Nonnegative fractional tax ratio, with no jurisdiction-specific interpretation.
 * @param options Currency, required tax mode and optional rounding mode.
 * @returns Fixed-scale subtotal, tax and total with an exact additive identity.
 * @throws TypeError for invalid numeric inputs; RangeError for invalid rate, mode, precision, currency or magnitude.
 * @example calculateTax("100", "0.08", { currency: "USD", mode: "exclusive" })
 */
export function calculateTax(amount: NumericInput, rate: NumericInput, options: TaxOptions): TaxResult {
  const digits = scale(options);
  const units = toMinorUnits(amount, options);
  const [n, d] = ratio(rate, "rate");
  if (n < 0n || !["inclusive", "exclusive"].includes(options.mode)) throw outOfRange("Invalid tax options");
  return guardBigInt(() => {
    const subtotal = options.mode === "inclusive" ? rounded(units * d, d + n, options.roundingMode ?? "half-even") : units;
    const tax = options.mode === "inclusive" ? units - subtotal : rounded(units * n, d, options.roundingMode ?? "half-even");
    return { subtotal: render(subtotal, digits), tax: render(tax, digits), total: render(subtotal + tax, digits) };
  });
}
/** Apply a nonnegative fixed or percentage ("15" means 15%) discount. Rejects negative originals and excess discounts.
 * @param amount Nonnegative exact original amount.
 * @param discount Fixed amount or percentage from zero through one hundred; never clamped.
 * @param options Currency and optional rounding mode; generated percentage discounts default to half-even.
 * @returns Fixed-scale original, discount and final amounts whose minor units reconcile exactly.
 * @throws TypeError for invalid numeric inputs; RangeError for invalid/excess discounts, precision, currency or magnitude.
 * @example applyDiscount("100", { type: "percentage", value: "15" }, { currency: "USD" })
 */
export function applyDiscount(amount: NumericInput, discount: DiscountOptions, options: MoneyOptions): DiscountResult {
  const digits = scale(options);
  const units = toMinorUnits(amount, options);
  const original = toDecimal(amount, "amount");
  if (original.neg && !original.isZero() || !discount || !["fixed", "percentage"].includes(discount.type)) throw outOfRange("Invalid discount");
  const [n, d] = ratio(discount.value, "discount");
  if (n < 0n || discount.type === "percentage" && n > 100n * d) throw outOfRange("Invalid discount value");
  return guardBigInt(() => {
    if (discount.type === "fixed" && toDecimal(discount.value, "discount").gt(original)) throw outOfRange("Discount exceeds original amount");
    const reduction = discount.type === "fixed" ? toMinorUnits(discount.value, options) : rounded(units * n, d * 100n, options.roundingMode ?? "half-even");
    if (reduction > units) throw outOfRange("Discount exceeds original amount");
    return { original: render(units, digits), discount: render(reduction, digits), final: render(units - reduction, digits) };
  });
}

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
  if (!Array.isArray(amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", `amounts must be an array, received ${describeValue(amounts)}`);
  let total = 0n;
  for (let i = 0; i < amounts.length; i++) {
    if (!(i in amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "amounts must not contain sparse slots");
    total = guardBigInt(() => total + toMinorUnits(amounts[i], options));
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

/** Convert an exact amount from one currency to another using an exact positive exchange rate.
 * Input precision exceeding `from` currency scale requires explicit `roundingMode`; target conversion defaults to half-even.
 * @param amount Exact amount in `from` currency.
 * @param rate Strictly positive exact exchange rate (`1 from = rate to`).
 * @param options Source currency, target currency and optional rounding mode.
 * @returns Fixed-scale decimal string in `to` currency minor units.
 * @throws TypeError for invalid numeric or option inputs; RangeError for unsupported currency, non-positive rate, excess precision or magnitude.
 * @example convertMoney("100.00", "25450", { from: "USD", to: "VND" }) // "2545000"
 */
export function convertMoney(amount: NumericInput, rate: NumericInput, options: ConvertMoneyOptions): string {
  if (!options || typeof options !== "object") throw codedTypeError("ERR_INVALID_ARG_TYPE", `convertMoney options must be an object, received ${describeValue(options)}`);
  const fromOptions: MoneyOptions = { currency: options.from, roundingMode: options.roundingMode, fractionDigits: options.fromFractionDigits };
  const toOptions: MoneyOptions = { currency: options.to, roundingMode: options.roundingMode, fractionDigits: options.toFractionDigits };
  const fromDigits = scale(fromOptions);
  const toDigits = scale(toOptions);
  const fromUnits = toMinorUnits(amount, fromOptions);
  const [n, d] = ratio(rate, "rate");
  if (n <= 0n) throw outOfRange("Exchange rate must be positive");
  return guardBigInt(() => {
    const numerator = fromUnits * n * POW10_SCALE[toDigits];
    const denominator = d * POW10_SCALE[fromDigits];
    return render(rounded(numerator, denominator, options.roundingMode ?? "half-even"), toDigits);
  });
}

/** Explicitly round an exact amount to the currency's minor-unit scale using the required `roundingMode`.
 * @param amount Exact decimal amount.
 * @param options Active currency code and required rounding mode.
 * @returns Fixed-scale decimal string in the currency's minor units.
 * @throws TypeError for invalid inputs; RangeError for unsupported currency, missing/invalid roundingMode or magnitude.
 * @example roundMoney("1.005", { currency: "USD", roundingMode: "half-even" }) // "1.00"
 */
export function roundMoney(amount: NumericInput, options: RoundMoneyOptions): string {
  if (!options || typeof options !== "object") throw codedTypeError("ERR_INVALID_ARG_TYPE", `roundMoney options must be an object, received ${describeValue(options)}`);
  if (options.roundingMode === undefined) throw outOfRange("roundingMode is required for roundMoney");
  const digits = scale(options);
  return render(toMinorUnits(amount, options), digits);
}

/** Format an exact monetary amount using the currency's strict precision policy and cached `Intl.NumberFormat`.
 * Excess input precision rejects unless `roundingMode` is explicit, preventing silent `Intl` rounding.
 * @param amount Exact monetary amount.
 * @param options Active currency code, optional `roundingMode`, and optional locale/display formatting options.
 * @returns Localized formatted currency string preserving every significant digit.
 * @throws TypeError for invalid inputs; RangeError for unsupported currency, excess precision or magnitude.
 * @example formatMoney("1234.50", { currency: "USD", locale: "en-US" }) // "$1,234.50"
 */
export function formatMoney(amount: NumericInput, options: FormatMoneyOptions): string {
  if (!options || typeof options !== "object") throw codedTypeError("ERR_INVALID_ARG_TYPE", `formatMoney options must be an object, received ${describeValue(options)}`);
  const digits = scale(options);
  const fixed = render(toMinorUnits(amount, options), digits);
  const code = options.currency.toUpperCase();
  const locale = options.locale ?? "en-US";
  const intlValue = toCanonicalIntlNumber(fixed, "amount") as number;

  if (typeof locale === "string" && options.currencyDisplay === undefined && options.currencySign === undefined && options.useGrouping === undefined) {
    const fastKey = `${locale}\0${code}\0${digits}`;
    let formatter = moneyFormatCache.get(fastKey);
    if (formatter !== undefined) {
      if (lastMoneyFormatKey !== fastKey) {
        moneyFormatCache.delete(fastKey);
        moneyFormatCache.set(fastKey, formatter);
        lastMoneyFormatKey = fastKey;
      }
      return formatter.format(intlValue);
    }
    formatter = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    moneyFormatCache.set(fastKey, formatter);
    lastMoneyFormatKey = fastKey;
    if (moneyFormatCache.size > MONEY_FORMAT_CACHE_LIMIT) {
      moneyFormatCache.delete(moneyFormatCache.keys().next().value as string);
    }
    return formatter.format(intlValue);
  }

  const formatOptions: Intl.NumberFormatOptions = {
    style: "currency",
    currency: code,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  };
  if (options.currencyDisplay !== undefined) formatOptions.currencyDisplay = options.currencyDisplay;
  if (options.currencySign !== undefined) formatOptions.currencySign = options.currencySign;
  if (options.useGrouping !== undefined) formatOptions.useGrouping = options.useGrouping;
  return getNumberFormat(locale, formatOptions).format(intlValue);
}

/** Split an exact monetary amount equally into `parts` shares whose sum equals the original amount.
 * Remainders are distributed one minor unit at a time from the first share, preserving sign.
 * @param amount Exact monetary amount.
 * @param parts Positive integer number of shares (1 through 1,000,000).
 * @param options Active currency code and optional rounding mode for excess input precision.
 * @returns Array of `parts` fixed-scale decimal strings summing to `amount`.
 * @example splitMoney("10.00", 3, { currency: "USD" }) // ["3.34", "3.33", "3.33"]
 */
export function splitMoney(amount: NumericInput, parts: number, options: MoneyOptions): string[] {
  const digits = scale(options);
  if (typeof parts !== "number" || !Number.isInteger(parts)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `parts must be an integer, received ${describeValue(parts)}`);
  }
  if (parts < 1 || parts > 1_000_000) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `parts must be an integer from 1 through 1000000, received ${describeValue(parts)}`);
  }
  const total = toMinorUnits(amount, options);
  const count = BigInt(parts);
  const base = total / count;
  const rem = total % count;
  const step = rem >= 0n ? 1n : -1n;
  const extra = Number(rem < 0n ? -rem : rem);
  const out = new Array<string>(parts);
  for (let i = 0; i < parts; i++) {
    out[i] = render(i < extra ? base + step : base, digits);
  }
  return out;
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
  let best = toMinorUnits(amounts[0], options);
  for (let i = 1; i < amounts.length; i++) {
    if (!(i in amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "amounts must not contain sparse slots");
    const current = toMinorUnits(amounts[i], options);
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
  let best = toMinorUnits(amounts[0], options);
  for (let i = 1; i < amounts.length; i++) {
    if (!(i in amounts)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "amounts must not contain sparse slots");
    const current = toMinorUnits(amounts[i], options);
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

/** Options for {@link compoundInterest}. */
export interface CompoundInterestOptions extends MoneyOptions {
  /** Number of compounding periods per year (integer 1–366). Default: `1` (annual). */
  compoundsPerYear?: number;
}

/** Result returned by {@link compoundInterest} where `principal + interest === total`. */
export interface CompoundInterestResult {
  principal: string;
  interest: string;
  total: string;
}

/** Single monthly installment row in a {@link LoanAmortizationResult} schedule. */
export interface LoanScheduleEntry {
  readonly period: number;
  readonly payment: string;
  readonly principal: string;
  readonly interest: string;
  readonly balance: string;
}

/** Complete exact loan amortization summary and monthly schedule returned by {@link amortizeLoan}. */
export interface LoanAmortizationResult {
  readonly principal: string;
  readonly monthlyPayment: string;
  readonly totalPayment: string;
  readonly totalInterest: string;
  readonly schedule: readonly LoanScheduleEntry[];
}

const FIN_WORK_PRECISION = 60;
const FIN_ONE = /* @__PURE__ */ new ExactDecimal("1");

/**
 * Calculates exact currency-scale compound interest: `A = P * (1 + r / n)^(n * t)`.
 * Guarantees `principal + interest === total` at exact currency minor-unit precision (default `half-even`).
 * @example compoundInterest("1000.00", "0.05", 2, { currency: "USD", compoundsPerYear: 12 })
 */
export function compoundInterest(
  principal: NumericInput,
  annualRate: NumericInput,
  years: NumericInput,
  options: CompoundInterestOptions,
): CompoundInterestResult {
  const digits = scale(options);
  const mode = options.roundingMode ?? "half-even";
  const compoundsPerYear = options.compoundsPerYear ?? 1;
  if (typeof compoundsPerYear !== "number" || !Number.isFinite(compoundsPerYear)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.compoundsPerYear must be a finite integer, received ${describeValue(compoundsPerYear)}`);
  }
  if (!Number.isInteger(compoundsPerYear)) {
    throw codedTypeError("ERR_NOT_INTEGER", `options.compoundsPerYear must be an integer, received ${describeValue(compoundsPerYear)}`);
  }
  if (compoundsPerYear < 1 || compoundsPerYear > 366) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.compoundsPerYear must be between 1 and 366, received ${describeValue(compoundsPerYear)}`);
  }

  const principalMinor = toMinorUnits(principal, options);
  if (principalMinor < 0n) {
    throw outOfRange(`principal must be non-negative, received ${describeValue(principal)}`);
  }
  const rateDec = toDecimal(annualRate, "annualRate");
  if (rateDec.isNeg() && !rateDec.isZero()) {
    throw outOfRange(`annualRate must be non-negative, received ${describeValue(annualRate)}`);
  }
  const yearsDec = toDecimal(years, "years");
  if (yearsDec.isNeg() && !yearsDec.isZero()) {
    throw outOfRange(`years must be non-negative, received ${describeValue(years)}`);
  }

  const periodsDec = yearsDec.mul(compoundsPerYear);
  if (!periodsDec.isInteger()) {
    throw codedTypeError("ERR_NOT_INTEGER", `years * compoundsPerYear must be an exact integer period count, received ${periodsDec.toFixed()}`);
  }
  const totalPeriodsBig = periodsDec.toBigInt();
  if (totalPeriodsBig > 10_000n) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `total compounding periods must not exceed 10000, received ${totalPeriodsBig.toString()}`);
  }
  const totalPeriods = Number(totalPeriodsBig);

  const principalText = render(principalMinor, digits);
  if (totalPeriods === 0 || rateDec.isZero() || principalMinor === 0n) {
    return { principal: principalText, interest: render(0n, digits), total: principalText };
  }

  const totalMinor = guardBigInt(() => {
    if (rateDec.e > 0 && rateDec.e * totalPeriods > MAX_EXPONENT) {
      throw new NumericRangeError("ERR_OVERFLOW", "compoundInterest result exceeds supported decimal precision range");
    }
    const principalExact = ExactDecimal.from(false, principalMinor, -digits);
    if (rateDec.e < -50) {
      // For ultra-tiny rates (r < 1e-50), avoid shifting 1 by huge exponents in (1 + r/n);
      // first-order interest P * r * t is exact well past 50 significant digits.
      const interestExact = principalExact.mul(rateDec).mul(yearsDec);
      const interestMinor = decimalToMinorUnits(interestExact, digits, mode);
      return checkBigInt(principalMinor + interestMinor, "Money result");
    }
    const ratePerPeriod = rateDec.div(compoundsPerYear, FIN_WORK_PRECISION);
    const growth = FIN_ONE.add(ratePerPeriod).pow(totalPeriods, FIN_WORK_PRECISION);
    const totalExact = principalExact.mul(growth);
    if (!growth.isFinite() || !totalExact.isFinite()) {
      throw new NumericRangeError("ERR_OVERFLOW", "compoundInterest result exceeds supported decimal precision range");
    }
    return decimalToMinorUnits(totalExact, digits, mode);
  });

  const interestMinor = totalMinor - principalMinor;
  return {
    principal: principalText,
    interest: render(interestMinor, digits),
    total: render(totalMinor, digits),
  };
}

/**
 * Generates an exact fixed-payment monthly loan amortization schedule in currency minor units.
 * Supports both 0% installment plans (`annualRate = 0`) and interest-bearing loans (`months` 1–1200).
 * Adjusts the final installment so the ending balance is strictly zero and `sum(principal) === principal`.
 * @example amortizeLoan("1000.00", "0.06", 12, { currency: "USD" })
 */
export function amortizeLoan(
  principal: NumericInput,
  annualRate: NumericInput,
  months: number,
  options: MoneyOptions,
): LoanAmortizationResult {
  const digits = scale(options);
  const mode = options.roundingMode ?? "half-even";
  if (typeof months !== "number" || !Number.isFinite(months)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `months must be a finite integer, received ${describeValue(months)}`);
  }
  if (!Number.isInteger(months)) {
    throw codedTypeError("ERR_NOT_INTEGER", `months must be an integer, received ${describeValue(months)}`);
  }
  if (months < 1 || months > 1200) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `months must be between 1 and 1200, received ${describeValue(months)}`);
  }

  const principalMinor = toMinorUnits(principal, options);
  if (principalMinor < 0n) {
    throw outOfRange(`principal must be non-negative, received ${describeValue(principal)}`);
  }
  const rateDec = toDecimal(annualRate, "annualRate");
  if (rateDec.isNeg() && !rateDec.isZero()) {
    throw outOfRange(`annualRate must be non-negative, received ${describeValue(annualRate)}`);
  }

  const zeroText = render(0n, digits);
  if (principalMinor === 0n) {
    const schedule: LoanScheduleEntry[] = Array.from({ length: months }, (_, i) => ({
      period: i + 1,
      payment: zeroText,
      principal: zeroText,
      interest: zeroText,
      balance: zeroText,
    }));
    return { principal: zeroText, monthlyPayment: zeroText, totalPayment: zeroText, totalInterest: zeroText, schedule };
  }

  const tinyRate = !rateDec.isZero() && rateDec.e < -50;
  if (!rateDec.isZero() && rateDec.e > 0 && rateDec.e * months > MAX_EXPONENT) {
    throw new NumericRangeError("ERR_OVERFLOW", "amortizeLoan calculation exceeds supported decimal precision range");
  }

  let rateNum = 0n;
  let monthlyRateDen = 1n;
  if (!rateDec.isZero() && !tinyRate) {
    const [rawRateNum, rateDen] = decimalToRatio(rateDec);
    const rawMonthlyDen = rateDen * 12n;
    const rateGcd = gcdBigInt(rawRateNum, rawMonthlyDen);
    rateNum = rawRateNum / rateGcd;
    monthlyRateDen = rawMonthlyDen / rateGcd;
  }

  let monthlyPaymentMinor: bigint;
  if (rateDec.isZero() || tinyRate) {
    monthlyPaymentMinor = rounded(principalMinor, BigInt(months), mode);
  } else {
    monthlyPaymentMinor = guardBigInt(() => {
      const monthlyRate = rateDec.div(12, FIN_WORK_PRECISION);
      const powN = FIN_ONE.add(monthlyRate).pow(months, FIN_WORK_PRECISION);
      const principalExact = ExactDecimal.from(false, principalMinor, -digits);
      const pmtExact = principalExact
        .mul(monthlyRate)
        .mul(powN)
        .div(powN.sub(FIN_ONE), FIN_WORK_PRECISION);
      if (!powN.isFinite() || !pmtExact.isFinite()) {
        throw new NumericRangeError("ERR_OVERFLOW", "amortizeLoan calculation exceeds supported decimal precision range");
      }
      return decimalToMinorUnits(pmtExact, digits, mode);
    });
  }

  const schedule: LoanScheduleEntry[] = new Array(months);
  let balance = principalMinor;
  let totalPaymentMinor = 0n;
  let totalInterestMinor = 0n;

  for (let period = 1; period <= months; period++) {
    const interestMinor = rateDec.isZero()
      ? 0n
      : tinyRate
        ? decimalToMinorUnits(ExactDecimal.from(false, balance, -digits).mul(rateDec).div(12, FIN_WORK_PRECISION), digits, mode)
        : rounded(balance * rateNum, monthlyRateDen, mode);
    let principalPaid: bigint;
    let paymentMinor: bigint;

    if (period === months || balance === 0n) {
      principalPaid = balance;
      paymentMinor = principalPaid + interestMinor;
      balance = 0n;
    } else {
      const candidatePrincipal = monthlyPaymentMinor - interestMinor;
      if (candidatePrincipal >= balance) {
        principalPaid = balance;
        paymentMinor = principalPaid + interestMinor;
        balance = 0n;
      } else {
        principalPaid = candidatePrincipal > 0n ? candidatePrincipal : 0n;
        paymentMinor = principalPaid + interestMinor;
        balance -= principalPaid;
      }
    }

    totalPaymentMinor += paymentMinor;
    totalInterestMinor += interestMinor;
    schedule[period - 1] = {
      period,
      payment: paymentMinor === 0n ? zeroText : render(paymentMinor, digits),
      principal: principalPaid === 0n ? zeroText : render(principalPaid, digits),
      interest: interestMinor === 0n ? zeroText : render(interestMinor, digits),
      balance: balance === 0n ? zeroText : render(balance, digits),
    };
  }

  return {
    principal: render(principalMinor, digits),
    monthlyPayment: render(monthlyPaymentMinor, digits),
    totalPayment: render(totalPaymentMinor, digits),
    totalInterest: render(totalInterestMinor, digits),
    schedule,
  };
}

/** Frozen per-instance money helper returned by {@link createMoneyHelper}. */
export interface MoneyHelper {
  readonly currency: string;
  readonly fractionDigits: number;
  toMinorUnits(amount: NumericInput, overrides?: Partial<MoneyOptions>): bigint;
  fromMinorUnits(amount: bigint | string, overrides?: Partial<MoneyOptions>): string;
  add(a: NumericInput, b: NumericInput, overrides?: Partial<MoneyOptions>): string;
  subtract(a: NumericInput, b: NumericInput, overrides?: Partial<MoneyOptions>): string;
  sum(amounts: readonly NumericInput[], overrides?: Partial<MoneyOptions>): string;
  compare(a: NumericInput, b: NumericInput, overrides?: Partial<MoneyOptions>): -1 | 0 | 1;
  multiply(amount: NumericInput, factor: NumericInput, overrides?: Partial<MoneyOptions>): string;
  allocate(amount: NumericInput, ratios: readonly NumericInput[], overrides?: Partial<MoneyOptions>): string[];
  split(amount: NumericInput, parts: number, overrides?: Partial<MoneyOptions>): string[];
  prorate(amount: NumericInput, used: NumericInput, total: NumericInput, overrides?: Partial<MoneyOptions>): string;
  percentageOf(amount: NumericInput, percent: NumericInput, overrides?: Partial<MoneyOptions>): string;
  calculateTax(amount: NumericInput, rate: NumericInput, mode: "inclusive" | "exclusive", overrides?: Partial<MoneyOptions>): TaxResult;
  applyDiscount(amount: NumericInput, discount: DiscountOptions, overrides?: Partial<MoneyOptions>): DiscountResult;
  abs(amount: NumericInput, overrides?: Partial<MoneyOptions>): string;
  negate(amount: NumericInput, overrides?: Partial<MoneyOptions>): string;
  min(amounts: readonly NumericInput[], overrides?: Partial<MoneyOptions>): string;
  max(amounts: readonly NumericInput[], overrides?: Partial<MoneyOptions>): string;
  isZero(amount: NumericInput, overrides?: Partial<MoneyOptions>): boolean;
  isPositive(amount: NumericInput, overrides?: Partial<MoneyOptions>): boolean;
  isNegative(amount: NumericInput, overrides?: Partial<MoneyOptions>): boolean;
  convert(
    amount: NumericInput,
    rate: NumericInput,
    to: string,
    overrides?: { toFractionDigits?: number; roundingMode?: RoundingMode },
  ): string;
  round(amount: NumericInput, roundingMode?: RoundingMode): string;
  format(amount: NumericInput, overrides?: Partial<FormatMoneyOptions>): string;
}

/** Create a per-instance scoped money helper with pre-bound currency, scale, locale and rounding defaults (zero global state).
 * @example const usd = createMoneyHelper({ currency: "USD", locale: "en-US" }); usd.add("0.10", "0.20") // "0.30"
 */
export function createMoneyHelper(defaults: FormatMoneyOptions): MoneyHelper {
  if (!defaults || typeof defaults !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `defaults must be an object, received ${describeValue(defaults)}`);
  }
  const digits = scale(defaults);
  const currency = defaults.currency.toUpperCase();
  const base: MoneyOptions = {
    currency,
    fractionDigits: defaults.fractionDigits,
    roundingMode: defaults.roundingMode,
  };
  const mergeOpts = (overrides?: Partial<MoneyOptions>): MoneyOptions =>
    overrides ? { ...base, ...overrides } : base;

  return Object.freeze<MoneyHelper>({
    currency,
    fractionDigits: digits,
    toMinorUnits: (amount, overrides) => toMinorUnits(amount, mergeOpts(overrides)),
    fromMinorUnits: (amount, overrides) => fromMinorUnits(amount, mergeOpts(overrides)),
    add: (a, b, overrides) => addMoney(a, b, mergeOpts(overrides)),
    subtract: (a, b, overrides) => subtractMoney(a, b, mergeOpts(overrides)),
    sum: (amounts, overrides) => sumMoney(amounts, mergeOpts(overrides)),
    compare: (a, b, overrides) => compareMoney(a, b, mergeOpts(overrides)),
    multiply: (amount, factor, overrides) => multiplyMoney(amount, factor, mergeOpts(overrides)),
    allocate: (amount, ratios, overrides) => allocateMoney(amount, ratios, mergeOpts(overrides)),
    split: (amount, parts, overrides) => splitMoney(amount, parts, mergeOpts(overrides)),
    prorate: (amount, used, total, overrides) => prorateMoney(amount, used, total, mergeOpts(overrides)),
    percentageOf: (amount, percent, overrides) => percentageOfMoney(amount, percent, mergeOpts(overrides)),
    calculateTax: (amount, rate, mode, overrides) => calculateTax(amount, rate, { ...mergeOpts(overrides), mode }),
    applyDiscount: (amount, discount, overrides) => applyDiscount(amount, discount, mergeOpts(overrides)),
    abs: (amount, overrides) => absMoney(amount, mergeOpts(overrides)),
    negate: (amount, overrides) => negateMoney(amount, mergeOpts(overrides)),
    min: (amounts, overrides) => minMoney(amounts, mergeOpts(overrides)),
    max: (amounts, overrides) => maxMoney(amounts, mergeOpts(overrides)),
    isZero: (amount, overrides) => isZeroMoney(amount, mergeOpts(overrides)),
    isPositive: (amount, overrides) => isPositiveMoney(amount, mergeOpts(overrides)),
    isNegative: (amount, overrides) => isNegativeMoney(amount, mergeOpts(overrides)),
    convert: (amount, rate, to, overrides) =>
      convertMoney(amount, rate, {
        from: currency,
        fromFractionDigits: defaults.fractionDigits,
        to,
        toFractionDigits: overrides?.toFractionDigits,
        roundingMode: overrides?.roundingMode ?? defaults.roundingMode,
      }),
    round: (amount, roundingMode) => {
      const mode = roundingMode ?? defaults.roundingMode;
      return roundMoney(amount, { ...base, roundingMode: mode as RoundingMode });
    },
    format: (amount, overrides) => formatMoney(amount, overrides ? { ...defaults, ...overrides } : defaults),
  });
}
