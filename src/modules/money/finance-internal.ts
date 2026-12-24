import { NumericRangeError } from "../../utils/errors";
import type { RoundingMode } from "../math/arithmetic";
import { MAX_PRECISION } from "../../utils/numeric";
import { Decimal as ExactDecimal } from "../../utils/decimal";
import { MAX_FAST_RENDER, decimalToMinorUnits, decimalToRatio, gcdBigInt } from "./core";

export const FIN_WORK_PRECISION = 60;
export const FIN_ONE = /* @__PURE__ */ new ExactDecimal("1");
const FIN_HALF = /* @__PURE__ */ new ExactDecimal("0.5");
const FIN_BOUNDARY_MARGIN = /* @__PURE__ */ new ExactDecimal("1e-15");
const FIN_ONE_MINUS_MARGIN = /* @__PURE__ */ new ExactDecimal("0.999999999999999");
const MAX_RATIONAL_RATE_SCALE = 2000;
export const FAST_RATIONAL_BIT_BUDGET = 32_768;
export const MAX_RATIONAL_BIT_BUDGET = 262_144;

export function bigIntBitLength(value: bigint): number {
  return value === 0n ? 0 : value.toString(16).length * 4;
}

export function bigIntUpperDigitCount(value: bigint): number {
  if (value <= MAX_FAST_RENDER) return String(Number(value)).length;
  return Math.ceil(bigIntBitLength(value) * 0.30103) + 1;
}

export function roundPositiveSubTenth(mode: RoundingMode): bigint {
  return mode === "up" || mode === "ceil" ? 1n : 0n;
}

export function isStrictlySubTenthInterest(balanceMinor: bigint, rateDec: ExactDecimal): boolean {
  return bigIntUpperDigitCount(balanceMinor) + rateDec.e <= -2;
}

function isSafelyAwayFromRoundingBoundary(exactInMinorUnits: ExactDecimal): boolean {
  const integerPart = exactInMinorUnits.toDecimalPlaces(0, 1); // ROUND_DOWN
  const frac = exactInMinorUnits.sub(integerPart);
  if (frac.lt(FIN_BOUNDARY_MARGIN) || frac.gt(FIN_ONE_MINUS_MARGIN)) {
    return false;
  }
  const distToHalf = frac.sub(FIN_HALF);
  const absDistToHalf = distToHalf.isNeg() ? distToHalf.negated() : distToHalf;
  return absDistToHalf.gt(FIN_BOUNDARY_MARGIN);
}

export function tryReducePeriodRate(rateDec: ExactDecimal, periodsPerYear: bigint): [bigint, bigint] | undefined {
  if (rateDec.x < -MAX_RATIONAL_RATE_SCALE || rateDec.x > MAX_RATIONAL_RATE_SCALE) {
    return undefined;
  }
  const [rawRateNum, rateDen] = decimalToRatio(rateDec);
  const rawPeriodDen = rateDen * periodsPerYear;
  const g = gcdBigInt(rawRateNum, rawPeriodDen);
  return [rawRateNum / g, rawPeriodDen / g];
}

export function evaluateWithAdaptivePrecision(
  initialPrec: number,
  digits: number,
  mode: RoundingMode,
  evaluateAt: (workPrec: number) => ExactDecimal | undefined,
  fallbackRational: () => bigint | undefined,
  precisionLossMessage: string,
): bigint {
  const scaleFactor = ExactDecimal.from(false, 1n, digits);
  let workPrec = initialPrec;
  while (workPrec <= MAX_PRECISION) {
    const exact = evaluateAt(workPrec);
    if (exact !== undefined) {
      const scaled = exact.mul(scaleFactor);
      if (scaled.e + 20 < workPrec && isSafelyAwayFromRoundingBoundary(scaled)) {
        return decimalToMinorUnits(exact, digits, mode);
      }
    }
    if (workPrec >= MAX_PRECISION) break;
    workPrec = Math.min(MAX_PRECISION, workPrec * 2);
  }
  const rationalResult = fallbackRational();
  if (rationalResult !== undefined) return rationalResult;
  throw new NumericRangeError("ERR_PRECISION_LOSS", precisionLossMessage);
}
