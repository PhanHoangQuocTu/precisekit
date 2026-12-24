import { NumericRangeError, codedRangeError } from "../../utils/errors";
import type { NumericInput } from "../../utils/numeric";
import { outOfRange } from "../../utils/numeric";
import { assertInteger, assertObject, describeValue } from "../../utils/validate";
import type { RoundingMode } from "../math/arithmetic";
import { assertRoundingMode, render, rounded } from "./core";
import { MAX_RATIONAL_BIT_BUDGET, bigIntBitLength } from "./finance-internal";
import { scaleCashFlows } from "./valuation-internal";

/** Options for {@link internalRateOfReturn}. */
export interface InternalRateOfReturnOptions {
  /** Fraction digits of the returned ratio, 0 to 18. Default: 6. */
  decimals?: number;
  /** Rounding of the last digit. Default: `"half-even"`. */
  roundingMode?: RoundingMode;
  /** Most cash-flow evaluations before giving up, 1 to 1,000. Default: 100. */
  maxIterations?: number;
}

const MAX_CASH_FLOWS = 1200;

const precisionLoss = (): NumericRangeError =>
  new NumericRangeError("ERR_PRECISION_LOSS", "internalRateOfReturn did not reach a proven result within its iteration or precision budget");

const option = (value: unknown, name: string, fallback: number, min: number, max: number): number => {
  if (value === undefined) return fallback;
  assertInteger(value, name);
  if ((value as number) < min || (value as number) > max) {
    throw outOfRange(`${name} must be between ${min} and ${max}, received ${describeValue(value)}`);
  }
  return value as number;
};

/** Removes zero flows at both ends, which do not move the root, and requires exactly one sign change. */
const conventionalFlows = (flows: readonly bigint[]): bigint[] => {
  let first = 0;
  let last = flows.length - 1;
  while (first <= last && flows[first] === 0n) first++;
  while (last >= first && flows[last] === 0n) last--;
  let changes = 0;
  let negative: boolean | undefined;
  for (let i = first; i <= last; i++) {
    const flow = flows[i]!;
    if (flow === 0n) continue;
    if (negative !== undefined && negative !== flow < 0n) changes++;
    negative = flow < 0n;
  }
  if (changes === 0) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "cashFlows must contain at least one positive and one negative entry");
  }
  if (changes > 1) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "cashFlows must change sign exactly once; other sequences can have several rates of return");
  }
  return flows.slice(first, last + 1);
};

interface Probe {
  /** -1 when the root is above the probed point, 0 at the root, 1 when it is below. */
  side: -1 | 0 | 1;
  /** Newton estimate of the root, when the slope allows one. */
  next: bigint | undefined;
}

/**
 * Largest grid point not above the root, and whether it is the root itself.
 *
 * With growth `g = point / grid = 1 + rate`, the sign of NPV equals the sign of the integer polynomial
 * `sum(flow[t] * grid^t * point^(last - t))`. One sign change means exactly one positive root (Descartes), so each exact sign
 * says on which side the root lies. Newton steps only propose points; the bracket is the proof.
 */
const locateRoot = (flows: readonly bigint[], grid: bigint, maxIterations: number): { floor: bigint; exact: boolean } => {
  const above = flows[0]! > 0n;
  const terms: bigint[] = [];
  let power = 1n;
  for (const flow of flows) {
    terms.push(flow * power);
    power *= grid;
  }
  let remaining = maxIterations;
  const probe = (point: bigint): Probe => {
    if (remaining-- <= 0 || bigIntBitLength(point) * (flows.length - 1) > MAX_RATIONAL_BIT_BUDGET) throw precisionLoss();
    let value = 0n;
    let slope = 0n;
    for (const term of terms) {
      slope = slope * point + value;
      value = value * point + term;
    }
    if (value === 0n) return { side: 0, next: undefined };
    return { side: value > 0n === above ? 1 : -1, next: slope === 0n ? undefined : point - value / slope };
  };

  let low = 0n; // growth 0 is rate -1, always below the root
  let high: bigint | undefined;
  let lowNext: bigint | undefined;
  let highNext: bigint | undefined;
  let point = grid; // rate 0
  let expansion = 1n;
  let bisect = false;
  for (;;) {
    const width = high === undefined ? undefined : high - low;
    const { side, next } = probe(point);
    if (side === 0) return { floor: point, exact: true };
    if (side < 0) {
      low = point;
      lowNext = next;
    } else {
      high = point;
      highNext = next;
    }
    if (high === undefined) {
      point <<= expansion;
      expansion *= 2n;
      continue;
    }
    if (high - low === 1n) return { floor: low, exact: false };
    // Bisect after any step that did not at least halve the bracket, so progress never depends on Newton.
    bisect = !bisect && width !== undefined && (high - low) * 2n > width;
    const estimate: bigint | undefined = highNext !== undefined && highNext >= low && highNext <= high ? highNext : lowNext;
    if (bisect || estimate === undefined || estimate < low || estimate > high) point = (low + high) >> 1n;
    else point = estimate === low ? low + 1n : estimate === high ? high - 1n : estimate;
  }
};

/**
 * Internal rate of return per period of equally spaced cash flows, as a fixed-scale decimal ratio: `"0.100000"` is 10%.
 *
 * Only conventional sequences are supported: after ignoring zeros the sign must change exactly once, which guarantees a single
 * rate above -1. Others, such as `[-100, 230, -132]` with both 10% and 20%, throw instead of returning an arbitrary rate.
 * Zero entries still count as periods.
 *
 * The rate is usually irrational, so the result is rounded (default `half-even`), not exact. The rounding itself is proven by
 * exact integer signs of the present value on both sides of the returned digit. A rate just above -1 can round to `"-1.000000"`.
 * @param cashFlows 2 to 1,200 amounts.
 * @throws RangeError `ERR_INVALID_ARG_VALUE` for unsupported sign patterns; `ERR_PRECISION_LOSS` when the budget runs out.
 * @example internalRateOfReturn(["-100", "110"]) // "0.100000"
 */
export function internalRateOfReturn(cashFlows: readonly NumericInput[], options: InternalRateOfReturnOptions = {}): string {
  assertObject(options, "options");
  const decimals = option(options.decimals, "options.decimals", 6, 0, 18);
  const maxIterations = option(options.maxIterations, "options.maxIterations", 100, 1, 1000);
  assertRoundingMode(options.roundingMode);
  const mode = options.roundingMode ?? "half-even";
  const flows = conventionalFlows(scaleCashFlows(cashFlows, 2, MAX_CASH_FLOWS).flows);
  // Half steps of the output digit: every rounding boundary of every mode is a grid point.
  const grid = 2n * 10n ** BigInt(decimals);
  const { floor, exact } = locateRoot(flows, grid, maxIterations);
  const halfSteps = floor - grid;
  return render(exact ? rounded(halfSteps, 2n, mode) : rounded(halfSteps * 2n + 1n, 4n, mode), decimals);
}
