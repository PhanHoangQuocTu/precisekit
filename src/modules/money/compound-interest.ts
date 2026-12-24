import { NumericRangeError, codedRangeError, codedTypeError } from "../../utils/errors";
import type { RoundingMode } from "../math/arithmetic";
import { describeValue } from "../../utils/validate";
import { MAX_EXPONENT, checkBigInt, guardBigInt, outOfRange, toDecimal } from "../../utils/numeric";
import type { NumericInput } from "../../utils/numeric";
import { Decimal as ExactDecimal } from "../../utils/decimal";
import type { CompoundInterestOptions, CompoundInterestResult } from "./types";
import { render, rounded, scale, toMinorUnits } from "./core";
import { FAST_RATIONAL_BIT_BUDGET, FIN_ONE, FIN_WORK_PRECISION, MAX_RATIONAL_BIT_BUDGET, bigIntBitLength, bigIntUpperDigitCount, evaluateWithAdaptivePrecision, roundPositiveSubTenth, tryReducePeriodRate } from "./finance-internal";

function computeCompoundTotalMinor(
  principalMinor: bigint,
  rateDec: ExactDecimal,
  yearsDec: ExactDecimal,
  compoundsPerYear: number,
  totalPeriods: number,
  digits: number,
  mode: RoundingMode,
): bigint {
  const principalDigits = bigIntUpperDigitCount(principalMinor);
  // Since principal < 10^principalDigits, r < 10^(rateDec.e + 1), t < 10^(yearsDec.e + 1),
  // u = r*t < 10^(rateDec.e + yearsDec.e + 2). Requiring both sums <= -4 guarantees u < 0.01
  // and P * ((1 + r/m)^(m*t) - 1) < 1.01 * P * u < 0.0101 < 0.1 < 0.5 minor units.
  if (rateDec.e + yearsDec.e <= -4 && principalDigits + rateDec.e + yearsDec.e <= -4) {
    return checkBigInt(principalMinor + roundPositiveSubTenth(mode), "Money result");
  }

  if (rateDec.e > 0 && rateDec.e * totalPeriods > MAX_EXPONENT) {
    throw new NumericRangeError("ERR_OVERFLOW", "compoundInterest result exceeds supported decimal precision range");
  }

  const reduced = tryReducePeriodRate(rateDec, BigInt(compoundsPerYear));
  const evalRational = (budget: number): bigint | undefined => {
    if (reduced === undefined) return undefined;
    const [a, b] = reduced;
    const ab = a + b;
    if (bigIntBitLength(ab) * totalPeriods > budget) return undefined;
    const nBig = BigInt(totalPeriods);
    return rounded(principalMinor * ab ** nBig, b ** nBig, mode);
  };

  const fastRational = evalRational(FAST_RATIONAL_BIT_BUDGET);
  if (fastRational !== undefined) return fastRational;

  const principalExact = ExactDecimal.from(false, principalMinor, -digits);
  const initialPrec = Math.max(FIN_WORK_PRECISION + 20, principalDigits + Math.max(0, -rateDec.e) + 40);
  return evaluateWithAdaptivePrecision(
    initialPrec,
    digits,
    mode,
    (workPrec) => {
      const ratePerPeriod = rateDec.div(compoundsPerYear, workPrec);
      const growth = FIN_ONE.add(ratePerPeriod).pow(totalPeriods, workPrec);
      const totalExact = principalExact.mul(growth);
      if (!growth.isFinite() || !totalExact.isFinite()) {
        throw new NumericRangeError("ERR_OVERFLOW", "compoundInterest result exceeds supported decimal precision range");
      }
      return totalExact;
    },
    () => evalRational(MAX_RATIONAL_BIT_BUDGET),
    "compoundInterest result sits too close to a rounding boundary to guarantee exact rounding within precision limits",
  );
}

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

  const totalMinor = guardBigInt(() =>
    computeCompoundTotalMinor(principalMinor, rateDec, yearsDec, compoundsPerYear, totalPeriods, digits, mode),
  );

  const interestMinor = totalMinor - principalMinor;
  return {
    principal: principalText,
    interest: render(interestMinor, digits),
    total: render(totalMinor, digits),
  };
}
