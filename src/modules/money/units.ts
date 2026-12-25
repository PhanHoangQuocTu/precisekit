import { NumericRangeError, NumericTypeError, codedRangeError, codedTypeError } from "../../utils/errors";
import { outOfRange, toDecimal } from "../../utils/numeric";
import type { NumericInput } from "../../utils/numeric";
import { assertInteger, assertObject, describeValue } from "../../utils/validate";
import type { RoundingMode } from "../math/arithmetic";
import { assertRoundingMode, rounded } from "./core";

/** Options for {@link parseTokenUnits} and {@link convertTokenUnits}. */
export interface TokenRoundingOptions {
  /** How to drop digits below the smallest unit. Without it, dropping a non-zero digit throws `ERR_PRECISION_LOSS`. */
  roundingMode?: RoundingMode;
}

/** Options for {@link formatTokenUnits}. */
export interface FormatTokenUnitsOptions extends TokenRoundingOptions {
  /** Remove trailing fraction zeros beyond `minFractionDigits`. Default: `true`. */
  trimTrailingZeros?: boolean;
  /** Fewest fraction digits, 0 to `maxFractionDigits`. Default: 0. */
  minFractionDigits?: number;
  /** Most fraction digits, up to `decimals`. Default: `decimals`. */
  maxFractionDigits?: number;
}

const MAX_TOKEN_DECIMALS = 78;
const MAX_TOKEN_DIGITS = 1024;
const INTEGER_RE = /^[+-]?\d+$/;

// Only the 79 supported scale factors are cached. Exponent notation can require larger one-off powers.
const factors: bigint[] = [];
const pow10 = (exponent: number): bigint => exponent <= MAX_TOKEN_DECIMALS
  ? (factors[exponent] ??= 10n ** BigInt(exponent))
  : 10n ** BigInt(exponent);
let digitLimit: bigint | undefined;

const integerInRange = (value: unknown, name: string, max: number): number => {
  assertInteger(value, name);
  if ((value as number) < 0 || (value as number) > max) {
    throw outOfRange(`${name} must be between 0 and ${max}, received ${describeValue(value)}`);
  }
  return value as number;
};

const tooLong = (name: string): NumericRangeError => outOfRange(`${name} must have at most ${MAX_TOKEN_DIGITS} digits`);

const assertTokenSize = (value: bigint, name: string): bigint => {
  const limit = (digitLimit ??= pow10(MAX_TOKEN_DIGITS));
  if ((value < 0n ? -value : value) >= limit) throw tooLong(name);
  return value;
};

const resolveMode = (options: TokenRoundingOptions): RoundingMode | undefined => {
  assertObject(options, "options");
  assertRoundingMode(options.roundingMode);
  return options.roundingMode;
};

/** Exact quotient, or a rounded one only when the caller chose a mode. */
const divide = (numerator: bigint, denominator: bigint, mode: RoundingMode | undefined): bigint => {
  if (mode === undefined && numerator % denominator !== 0n) {
    throw new NumericRangeError("ERR_PRECISION_LOSS", "Value has non-zero digits below the smallest unit; provide roundingMode");
  }
  return rounded(numerator, denominator, mode);
};

const toUnits = (units: unknown): bigint => {
  if (typeof units === "bigint") return assertTokenSize(units, "units");
  if (typeof units !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `units must be a bigint or integer string, received ${describeValue(units)}`);
  }
  if (units.length > MAX_TOKEN_DIGITS + Number(units[0] === "+" || units[0] === "-")) throw tooLong("units");
  if (!INTEGER_RE.test(units)) {
    throw new NumericTypeError("ERR_INVALID_NUMBER", `units must be a bigint or integer string, received ${describeValue(units)}`);
  }
  return BigInt(units);
};

/**
 * Converts a decimal token amount into its integer count of smallest units, for example ether to wei. Exact by default.
 *
 * Prefer strings and bigints. A fractional `number` is read as its shortest JavaScript text, so digits lost before the call
 * cannot be recovered; a `number` integer beyond `Number.MAX_SAFE_INTEGER` is refused. Accepts an optional sign, leading
 * zeros and exponent notation; rejects whitespace, separators and empty text. Results may exceed uint256.
 * This changes units only. It does not price tokens or convert between currencies.
 * @param decimals Fraction digits of the token, 0 to 78.
 * @throws RangeError `ERR_PRECISION_LOSS` when non-zero digits would be dropped without `roundingMode`; `ERR_OUT_OF_RANGE` above 1,024 digits.
 * @example parseTokenUnits("1.5", 18) // 1500000000000000000n
 */
export function parseTokenUnits(amount: NumericInput, decimals: number, options: TokenRoundingOptions = {}): bigint {
  const scale = integerInRange(decimals, "decimals", MAX_TOKEN_DECIMALS);
  const mode = resolveMode(options);
  if (typeof amount === "string" && amount.length > MAX_TOKEN_DIGITS) {
    // Bound the scan before separating the coefficient from exponent notation.
    if (amount.length > MAX_TOKEN_DIGITS + 16) throw tooLong("amount");
    const coefficient = amount.split(/[eE]/, 1)[0]!;
    const sign = Number(coefficient[0] === "+" || coefficient[0] === "-");
    if (coefficient.length - sign - Number(coefficient.includes(".")) > MAX_TOKEN_DIGITS) throw tooLong("amount");
  }
  if (typeof amount === "bigint") assertTokenSize(amount, "amount");
  if (typeof amount === "number" && Number.isInteger(amount) && !Number.isSafeInteger(amount)) {
    throw new NumericRangeError("ERR_PRECISION_LOSS", "amount must be a safe integer when given as a number; pass a string or bigint");
  }
  const value = toDecimal(amount, "amount").trimmed();
  if (value.isZero()) return 0n;
  if (value.e + scale >= MAX_TOKEN_DIGITS) throw tooLong("amount");
  const sign = value.neg ? -1n : 1n;
  const shift = value.x + scale;
  if (shift >= 0) return sign * value.c * pow10(shift);
  // Below a tenth of a unit every rounding mode treats all magnitudes alike, so a huge power of ten is not needed.
  if (value.e + scale < -1) return divide(sign, 10n, mode);
  return divide(sign * value.c, pow10(-shift), mode);
}

/**
 * Formats an integer count of smallest token units as a plain decimal string, without exponent or negative zero.
 * Limiting `maxFractionDigits` so that non-zero digits would disappear requires `roundingMode`.
 * @param decimals Fraction digits of the token, 0 to 78.
 * @throws RangeError `ERR_PRECISION_LOSS` for lossy output without `roundingMode`; `ERR_OUT_OF_RANGE` for inconsistent digit limits.
 * @example formatTokenUnits(1500000000000000000n, 18) // "1.5"
 */
export function formatTokenUnits(units: bigint | string, decimals: number, options: FormatTokenUnitsOptions = {}): string {
  const scale = integerInRange(decimals, "decimals", MAX_TOKEN_DECIMALS);
  const mode = resolveMode(options);
  const { trimTrailingZeros = true } = options;
  if (typeof trimTrailingZeros !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.trimTrailingZeros must be a boolean, received ${describeValue(trimTrailingZeros)}`);
  }
  const max = options.maxFractionDigits === undefined ? scale : integerInRange(options.maxFractionDigits, "options.maxFractionDigits", scale);
  const min = options.minFractionDigits === undefined ? 0 : integerInRange(options.minFractionDigits, "options.minFractionDigits", scale);
  if (min > max) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "options.minFractionDigits must not exceed options.maxFractionDigits");
  }
  const value = divide(toUnits(units), pow10(scale - max), mode);
  const digits = (value < 0n ? -value : value).toString().padStart(max + 1, "0");
  const point = digits.length - max;
  let end = digits.length;
  if (trimTrailingZeros) while (end > point + min && digits.charCodeAt(end - 1) === 48) end--;
  return (value < 0n ? "-" : "") + digits.slice(0, point) + (end > point ? `.${digits.slice(point, end)}` : "");
}

/**
 * Re-expresses a quantity of smallest units at another decimal scale, for example 6-decimal units as 18-decimal units.
 * Supports scales 0 through 78 and unit magnitudes strictly below 10^1024 (at most 1,024 decimal digits).
 * Scaling up is exact within that limit and throws `ERR_OUT_OF_RANGE` when the converted result would exceed 1,024 digits.
 * Scaling down throws `ERR_PRECISION_LOSS` if non-zero digits would be dropped and no `roundingMode` is given.
 * This is a unit conversion of the same quantity, not an exchange rate.
 * @throws RangeError `ERR_OUT_OF_RANGE` for out-of-range scales or magnitudes reaching 10^1024; `ERR_PRECISION_LOSS` for lossy downscaling without `roundingMode`.
 * @example convertTokenUnits(1500000n, 6, 18) // 1500000000000000000n
 */
export function convertTokenUnits(
  units: bigint | string,
  fromDecimals: number,
  toDecimals: number,
  options: TokenRoundingOptions = {},
): bigint {
  const from = integerInRange(fromDecimals, "fromDecimals", MAX_TOKEN_DECIMALS);
  const to = integerInRange(toDecimals, "toDecimals", MAX_TOKEN_DECIMALS);
  const mode = resolveMode(options);
  const value = toUnits(units);
  return to >= from ? assertTokenSize(value * pow10(to - from), "units") : divide(value, pow10(from - to), mode);
}
