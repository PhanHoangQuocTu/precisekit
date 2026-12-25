import { codedRangeError, codedTypeError, NumericRangeError } from "../../utils/errors";
import { isSupportedCurrency } from "../formatter/country-currencies";
import type { RoundingMode } from "../math/arithmetic";
import { describeValue } from "../../utils/validate";
import { checkBigInt, guardBigInt, MAX_EXPONENT, outOfRange, toDecimal } from "../../utils/numeric";
import type { NumericInput } from "../../utils/numeric";
import type { Decimal as ExactDecimal } from "../../utils/decimal";
import type { MoneyOptions, RoundMoneyOptions } from "./types";

const ROUNDING_MODES: readonly RoundingMode[] = [
  "up",
  "down",
  "ceil",
  "floor",
  "half-up",
  "half-down",
  "half-even",
];

/** @internal Reject an unknown rounding mode; `undefined` means the caller did not choose one. */
export function assertRoundingMode(mode: unknown): void {
  if (mode !== undefined && !ROUNDING_MODES.includes(mode as RoundingMode)) {
    throw outOfRange(`Invalid roundingMode: ${describeValue(mode)}`);
  }
}

/** Precomputed powers of 10 from 10^0 through 10^18 for currency minor-unit scaling. */
export const POW10_SCALE: readonly bigint[] = [
  1n, 10n, 100n, 1000n, 10000n, 100000n, 1000000n, 10000000n, 100000000n, 1000000000n,
  10000000000n, 100000000000n, 1000000000000n, 10000000000000n, 100000000000000n,
  1000000000000000n, 10000000000000000n, 100000000000000000n, 1000000000000000000n,
];

/** Largest non-negative minor-unit integer safe for fast `Number` string rendering. */
export const MAX_FAST_RENDER = 9_007_199_254_740_991n;

const scaleCache = new Map<string, number>();
const PLAIN_SHORT_MONEY = /^[+-]?\d{1,30}(?:\.\d{1,18})?$/;

/** @internal Validate currency options and resolve the currency's minor-unit fraction digits (0..18). */
export function scale(options: MoneyOptions): number {
  if (!options || typeof options.currency !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `currency must be a string, received ${describeValue(options?.currency)}`);
  }
  const code = options.currency.toUpperCase();
  const custom = options.fractionDigits;
  if (custom !== undefined) {
    if (typeof custom !== "number") {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `fractionDigits must be a number, received ${describeValue(custom)}`);
    }
    if (!Number.isInteger(custom) || custom < 0 || custom > 18) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `fractionDigits must be an integer from 0 through 18, received ${describeValue(custom)}`);
    }
  }
  assertRoundingMode(options.roundingMode);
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

/** @internal Convert an exact Decimal into a signed rational `[numerator, denominator]` with `denominator > 0n`. */
export function decimalToRatio(d: ExactDecimal): [bigint, bigint] {
  return guardBigInt(() => {
    const signed = d.neg ? -d.c : d.c;
    if (d.x >= 0) {
      const factor = d.x <= 18 ? POW10_SCALE[d.x]! : 10n ** BigInt(d.x);
      return [signed * factor, 1n];
    }
    const shift = -d.x;
    const denom = shift <= 18 ? POW10_SCALE[shift]! : 10n ** BigInt(shift);
    return [signed, denom];
  });
}

/** @internal Parse a numeric input into an exact signed rational `[numerator, denominator]`. */
export function ratio(value: NumericInput, name: string): [bigint, bigint] {
  return decimalToRatio(toDecimal(value, name));
}

/** @internal Round a non-negative exact Decimal to currency minor units according to `mode`. */
export function decimalToMinorUnits(d: ExactDecimal, digits: number, mode: RoundingMode): bigint {
  if (d.c === 0n) return 0n;
  if (d.e + digits > MAX_EXPONENT) {
    throw new NumericRangeError("ERR_OVERFLOW", "Money result exceeds supported decimal precision range");
  }
  const shift = d.x + digits;
  if (shift >= 0) {
    const factor = shift <= 18 ? POW10_SCALE[shift]! : 10n ** BigInt(shift);
    return checkBigInt(d.c * factor, "Money result");
  }
  const drop = -shift;
  const divisor = drop <= 18 ? POW10_SCALE[drop]! : 10n ** BigInt(drop);
  return rounded(d.c, divisor, mode);
}

/** @internal Euclidean GCD for arbitrary-precision BigInt values. */
export function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

/** @internal Divide signed `n` by positive `d` and round to an integer using `mode` (or throw when excess precision has no mode). */
export function rounded(n: bigint, d: bigint, mode?: RoundingMode): bigint {
  const neg = n < 0n;
  const absN = neg ? -n : n;
  let q = absN / d;
  const r = absN % d;
  if (r !== 0n) {
    if (mode === undefined) throw outOfRange("Amount exceeds currency precision; provide roundingMode");
    let roundAway = false;
    if (mode === "up") {
      roundAway = true;
    } else if (mode === "ceil") {
      roundAway = !neg;
    } else if (mode === "floor") {
      roundAway = neg;
    } else if (mode === "half-up" || mode === "half-down" || mode === "half-even") {
      const twiceRem = r * 2n;
      if (twiceRem > d) {
        roundAway = true;
      } else if (twiceRem === d) {
        roundAway = mode === "half-up" || (mode === "half-even" && q % 2n !== 0n);
      }
    }
    if (roundAway) q++;
  }
  return checkBigInt(neg ? -q : q, "Money result");
}

/** @internal Format signed minor units into a fixed-scale decimal string with `digits` fractional places. */
export function render(value: bigint, digits: number): string {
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
  const factor = POW10_SCALE[digits]!;
  return guardBigInt(() => rounded(n * factor, d, options.roundingMode));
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
  if (typeof amount !== "bigint" && (typeof amount !== "string" || !/^[+-]?\d+$/.test(amount))) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `minor units must be bigint or integer string, received ${describeValue(amount)}`);
  }
  const value = toDecimal(amount, "amount").toBigInt();
  return render(value, digits);
}

/** Explicitly round an exact amount to the currency's minor-unit scale using the required `roundingMode`.
 * @param amount Exact decimal amount.
 * @param options Active currency code and required rounding mode.
 * @returns Fixed-scale decimal string in the currency's minor units.
 * @throws TypeError for invalid inputs; RangeError for unsupported currency, missing/invalid roundingMode or magnitude.
 * @example roundMoney("1.005", { currency: "USD", roundingMode: "half-even" }) // "1.00"
 */
export function roundMoney(amount: NumericInput, options: RoundMoneyOptions): string {
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `roundMoney options must be an object, received ${describeValue(options)}`);
  }
  if (options.roundingMode === undefined) throw outOfRange("roundingMode is required for roundMoney");
  const digits = scale(options);
  return render(toMinorUnits(amount, options), digits);
}
