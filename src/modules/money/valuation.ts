import { NumericRangeError, codedTypeError } from "../../utils/errors";
import { outOfRange } from "../../utils/numeric";
import type { NumericInput } from "../../utils/numeric";
import { describeValue } from "../../utils/validate";
import type { RoundingMode } from "../math/arithmetic";
import { decimalToRatio, gcdBigInt, render, rounded, scale } from "./core";
import { MAX_RATIONAL_BIT_BUDGET, bigIntBitLength } from "./finance-internal";
import type { NetPresentValueOptions } from "./types";
import { scaleCashFlows, toBoundedDecimal } from "./valuation-internal";

const MAX_CASH_FLOWS = 10_000;
/** Extra fraction bits tried by the interval evaluation, from cheap to thorough. */
const GUARD_BITS = [192, 1024, 4096] as const;
/** Largest growth, in bits, that the interval evaluation follows: a factor of about 10^4,900. Beyond it, time would explode. */
const MAX_GROWTH_BITS = 16_384;

const precisionLoss = (): NumericRangeError =>
  new NumericRangeError("ERR_PRECISION_LOSS", "netPresentValue cannot guarantee correct rounding within its precision budget");

/** Exact `sum(flow[t] * den^t * num^(last - t))`, the numerator of the value over `num^last`. */
const exactNumerator = (flows: readonly bigint[], num: bigint, den: bigint): bigint => {
  let total = flows[flows.length - 1]!;
  let power = 1n;
  for (let t = flows.length - 2; t >= 0; t--) {
    power *= num;
    total = total * den + flows[t]! * power;
  }
  return total;
};

/**
 * Lower and upper bounds of the discounted sum in units of `2^-bits`, by Horner's rule with outward rounding.
 * `BigInt >>` rounds towards negative infinity, which gives the lower bound directly and the upper one by negation.
 */
const boundSum = (flows: readonly bigint[], num: bigint, den: bigint, bits: number): [bigint, bigint] => {
  const width = BigInt(bits);
  const discountLow = (den << width) / num;
  const discountHigh = discountLow + 1n;
  let low = 0n;
  let high = 0n;
  for (let t = flows.length - 1; t >= 0; t--) {
    const flow = flows[t]! << width;
    low = ((low * (low >= 0n ? discountLow : discountHigh)) >> width) + flow;
    high = -((-high * (high >= 0n ? discountHigh : discountLow)) >> width) + flow;
  }
  return [low, high];
};

/** Estimated bits by which a negative rate enlarges the last flow. It only sets the working precision, never the proof. */
const growthBits = (periods: number, num: bigint, den: bigint): number => {
  if (den <= num) return 0;
  const ratio = Number((den << 64n) / num) / 2 ** 64;
  return Math.ceil(periods * (Number.isFinite(ratio) ? Math.log2(ratio) : bigIntBitLength(den) - bigIntBitLength(num)));
};

const evaluate = (flows: readonly bigint[], places: number, num: bigint, den: bigint, digits: number, mode: RoundingMode): bigint => {
  const last = flows.length - 1;
  const minor = 10n ** BigInt(digits);
  const flowUnit = 10n ** BigInt(places);
  if (last * bigIntBitLength(num > den ? num : den) <= MAX_RATIONAL_BIT_BUDGET) {
    return rounded(exactNumerator(flows, num, den) * minor, num ** BigInt(last) * flowUnit, mode);
  }
  const growth = growthBits(last, num, den);
  if (growth > MAX_GROWTH_BITS) throw precisionLoss();
  for (const guard of GUARD_BITS) {
    const bits = growth + guard;
    const [low, high] = boundSum(flows, num, den, bits);
    const unit = flowUnit << BigInt(bits);
    const result = rounded(low * minor, unit, mode);
    // Every mode is monotonic: equal ends prove that the exact value rounds to the same minor unit.
    if (result === rounded(high * minor, unit, mode)) return result;
  }
  throw precisionLoss();
};

/**
 * Net present value of equally spaced cash flows: `sum(cashFlow[t] / (1 + rate)^t)`, correctly rounded once to the currency's
 * minor units (default `half-even`).
 *
 * `rate` is a decimal ratio per period, so `"0.10"` is 10%, and must be above -1. By default the first flow is at time 0 and is
 * not discounted; `initialAtZero: false` places it at the end of period 1. Cash flows may carry more digits than the currency.
 * Evaluation is exact, or uses error bounds that prove the rounded result; otherwise it throws instead of guessing.
 * @param cashFlows 1 to 10,000 amounts; negative for money paid out.
 * @throws RangeError `ERR_OUT_OF_RANGE` for the rate, entry count or digits; `ERR_PRECISION_LOSS` when rounding cannot be proven.
 * @example netPresentValue("0.10", ["-1000", "600", "600"], { currency: "USD" }) // "41.32"
 */
export function netPresentValue(rate: NumericInput, cashFlows: readonly NumericInput[], options: NetPresentValueOptions): string {
  const digits = scale(options);
  const { initialAtZero = true } = options;
  if (typeof initialAtZero !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.initialAtZero must be a boolean, received ${describeValue(initialAtZero)}`);
  }
  const [rateNum, rateDen] = decimalToRatio(toBoundedDecimal(rate, "rate"));
  if (rateNum + rateDen <= 0n) throw outOfRange(`rate must be greater than -1, received ${describeValue(rate)}`);
  const { flows, places } = scaleCashFlows(cashFlows, 1, MAX_CASH_FLOWS);
  if (!initialAtZero) flows.unshift(0n);
  const divisor = gcdBigInt(rateNum + rateDen, rateDen);
  return render(
    evaluate(flows, places, (rateNum + rateDen) / divisor, rateDen / divisor, digits, options.roundingMode ?? "half-even"),
    digits,
  );
}
