import { codedRangeError, codedTypeError } from "../../utils/errors";
import { outOfRange, toDecimal } from "../../utils/numeric";
import type { NumericInput } from "../../utils/numeric";
import type { Decimal } from "../../utils/decimal";
import { describeValue } from "../../utils/validate";

/** Digits allowed on either side of the decimal point of a rate or cash flow. */
const MAX_SIDE_DIGITS = 1000;

/** Exact, trimmed Decimal whose integer form is cheap enough to build. */
export function toBoundedDecimal(value: NumericInput, name: string): Decimal {
  const decimal = toDecimal(value, name).trimmed();
  if (!decimal.isZero() && (decimal.e >= MAX_SIDE_DIGITS || decimal.x < -MAX_SIDE_DIGITS)) {
    throw outOfRange(`${name} must have at most ${MAX_SIDE_DIGITS} digits on each side of the decimal point`);
  }
  return decimal;
}

/** Cash flows as exact integers sharing the denominator `10^places`. */
export function scaleCashFlows(cashFlows: readonly NumericInput[], min: number, max: number): { flows: bigint[]; places: number } {
  if (!Array.isArray(cashFlows)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `cashFlows must be an array, received ${describeValue(cashFlows)}`);
  }
  if (cashFlows.length < min || cashFlows.length > max) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `cashFlows must contain between ${min} and ${max} entries, received ${cashFlows.length}`);
  }
  const values: Decimal[] = [];
  let places = 0;
  for (let i = 0; i < cashFlows.length; i++) {
    if (!(i in cashFlows)) throw codedTypeError("ERR_INVALID_ARG_TYPE", "cashFlows must not contain sparse slots");
    const value = toBoundedDecimal(cashFlows[i] as NumericInput, `cashFlows[${i}]`);
    values.push(value);
    if (!value.isZero()) places = Math.max(places, -value.x);
  }
  const flows = values.map((value) => {
    if (value.isZero()) return 0n;
    const magnitude = value.c * 10n ** BigInt(value.x + places);
    return value.neg ? -magnitude : magnitude;
  });
  return { flows, places };
}
