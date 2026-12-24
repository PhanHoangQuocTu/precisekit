import { codedRangeError, codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import { guardBigInt, outOfRange, toDecimal } from "../../utils/numeric";
import type { NumericInput } from "../../utils/numeric";
import type { MoneyOptions } from "./types";
import { render, scale, toMinorUnits } from "./core";

interface RemainderEntry {
  readonly index: number;
  readonly remainder: bigint;
}

/** Order by largest remainder descending, breaking ties by original input index ascending. */
function compareRemainderDescThenIndexAsc(a: RemainderEntry, b: RemainderEntry): number {
  if (a.remainder > b.remainder) return -1;
  if (a.remainder < b.remainder) return 1;
  return a.index - b.index;
}

/** Split positive or negative money by exact nonnegative ratios. Largest remainders win; ties use input order.
 * @param amount Exact amount to distribute; excess precision requires explicit rounding.
 * @param ratios Nonempty nonnegative exact weights whose total is positive; caller data is not mutated.
 * @param options Currency and optional input rounding mode.
 * @returns Fixed-scale amounts in ratio order whose minor units sum to the input amount's minor units.
 * @throws TypeError for invalid numeric inputs; RangeError for invalid ratios, precision, currency or magnitude.
 * @example allocateMoney("10", [1, 1, 1], { currency: "USD" }) // ["3.34", "3.33", "3.33"]
 */
export function allocateMoney(
  amount: NumericInput,
  ratios: readonly NumericInput[],
  options: MoneyOptions,
): string[] {
  const digits = scale(options);
  const units = toMinorUnits(amount, options);
  if (!Array.isArray(ratios) || ratios.length === 0) throw outOfRange("ratios must be nonempty");
  const parsed = Array.from(ratios, (v) => toDecimal(v, "ratio"));
  if (parsed.some((v) => v.neg && !v.isZero())) throw outOfRange("ratios must be nonnegative");
  const minExponent = parsed.reduce((min, v) => Math.min(min, v.x), 0);

  return guardBigInt(() => {
    const weights = parsed.map((v) => v.c * 10n ** BigInt(v.x - minExponent));
    const totalWeight = weights.reduce((acc, weight) => acc + weight, 0n);
    if (totalWeight === 0n) throw outOfRange("ratio total must be positive");

    const isNegative = units < 0n;
    const magnitude = isNegative ? -units : units;
    const shares = weights.map((weight) => (magnitude * weight) / totalWeight);
    const allocatedBase = shares.reduce((acc, share) => acc + share, 0n);
    let remainingUnits = magnitude - allocatedBase;

    const rankedRemainders: RemainderEntry[] = weights
      .map((weight, index) => ({ index, remainder: (magnitude * weight) % totalWeight }))
      .sort(compareRemainderDescThenIndexAsc);

    for (const entry of rankedRemainders) {
      if (remainingUnits === 0n) break;
      shares[entry.index] = shares[entry.index]! + 1n;
      remainingUnits--;
    }

    return shares.map((share) => render(isNegative ? -share : share, digits));
  });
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
