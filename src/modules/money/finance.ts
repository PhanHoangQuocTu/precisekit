import { codedRangeError, codedTypeError, NumericRangeError } from "../../utils/errors";
import type { RoundingMode } from "../math/arithmetic";
import { describeValue } from "../../utils/validate";
import { checkBigInt, guardBigInt, MAX_EXPONENT, MAX_PRECISION, outOfRange, toDecimal } from "../../utils/numeric";
import type { NumericInput } from "../../utils/numeric";
import { Decimal as ExactDecimal } from "../../utils/decimal";
import type {
  CompoundInterestOptions,
  CompoundInterestResult,
  LoanAmortizationResult,
  LoanScheduleEntry,
  MoneyOptions,
} from "./types";
import {
  decimalToMinorUnits,
  decimalToRatio,
  gcdBigInt,
  MAX_FAST_RENDER,
  render,
  rounded,
  scale,
  toMinorUnits,
} from "./core";

const FIN_WORK_PRECISION = 60;
const FIN_ONE = /* @__PURE__ */ new ExactDecimal("1");
const FIN_HALF = /* @__PURE__ */ new ExactDecimal("0.5");
const FIN_BOUNDARY_MARGIN = /* @__PURE__ */ new ExactDecimal("1e-15");
const FIN_ONE_MINUS_MARGIN = /* @__PURE__ */ new ExactDecimal("0.999999999999999");
const MAX_RATIONAL_RATE_SCALE = 2000;
const FAST_RATIONAL_BIT_BUDGET = 32_768;
const MAX_RATIONAL_BIT_BUDGET = 262_144;

function bigIntBitLength(value: bigint): number {
  return value === 0n ? 0 : value.toString(16).length * 4;
}

function bigIntUpperDigitCount(value: bigint): number {
  if (value <= MAX_FAST_RENDER) return String(Number(value)).length;
  return Math.ceil(bigIntBitLength(value) * 0.30103) + 1;
}

function roundPositiveSubTenth(mode: RoundingMode): bigint {
  return mode === "up" || mode === "ceil" ? 1n : 0n;
}

function isStrictlySubTenthInterest(balanceMinor: bigint, rateDec: ExactDecimal): boolean {
  return bigIntUpperDigitCount(balanceMinor) + rateDec.e <= -2;
}

/**
 * When `0 < PMT - P/n < 1/(2n)`, exact rounded PMT is determined directly from `P mod n`
 * without constructing huge powers of 10.
 */
function roundTinyPositiveShift(principalMinor: bigint, monthsBig: bigint, mode: RoundingMode): bigint {
  const q = principalMinor / monthsBig;
  const rem = principalMinor % monthsBig;
  if (rem * 2n < monthsBig) {
    return mode === "up" || mode === "ceil" ? q + 1n : q;
  }
  return mode === "down" || mode === "floor" ? q : q + 1n;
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

function tryReducePeriodRate(rateDec: ExactDecimal, periodsPerYear: bigint): [bigint, bigint] | undefined {
  if (rateDec.x < -MAX_RATIONAL_RATE_SCALE || rateDec.x > MAX_RATIONAL_RATE_SCALE) {
    return undefined;
  }
  const [rawRateNum, rateDen] = decimalToRatio(rateDec);
  const rawPeriodDen = rateDen * periodsPerYear;
  const g = gcdBigInt(rawRateNum, rawPeriodDen);
  return [rawRateNum / g, rawPeriodDen / g];
}

function evaluateWithAdaptivePrecision(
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

function roundPeriodInterest(
  balanceMinor: bigint,
  rateDec: ExactDecimal,
  reducedMonthlyRate: [bigint, bigint] | undefined,
  mode: RoundingMode,
): bigint {
  if (rateDec.isZero() || balanceMinor === 0n) return 0n;
  if (reducedMonthlyRate !== undefined) {
    return rounded(balanceMinor * reducedMonthlyRate[0], reducedMonthlyRate[1], mode);
  }
  if (isStrictlySubTenthInterest(balanceMinor, rateDec)) {
    return roundPositiveSubTenth(mode);
  }
  const [rawRateNum, rateDen] = decimalToRatio(rateDec);
  const rawMonthlyDen = rateDen * 12n;
  const g = gcdBigInt(rawRateNum, rawMonthlyDen);
  return rounded(balanceMinor * (rawRateNum / g), rawMonthlyDen / g, mode);
}

function computeMultiPeriodPaymentMinor(
  principalMinor: bigint,
  rateDec: ExactDecimal,
  months: number,
  digits: number,
  mode: RoundingMode,
  reducedMonthlyRate: [bigint, bigint] | undefined,
): bigint {
  const principalDigits = bigIntUpperDigitCount(principalMinor);
  if (principalDigits + rateDec.e <= -6) {
    return checkBigInt(roundTinyPositiveShift(principalMinor, BigInt(months), mode), "Money result");
  }

  if (rateDec.e > 0 && rateDec.e * months > MAX_EXPONENT) {
    throw new NumericRangeError("ERR_OVERFLOW", "amortizeLoan calculation exceeds supported decimal precision range");
  }

  const evalRational = (budget: number): bigint | undefined => {
    if (reducedMonthlyRate === undefined) return undefined;
    const [a, b] = reducedMonthlyRate;
    const ab = a + b;
    if (bigIntBitLength(ab) * months > budget) return undefined;
    const nBig = BigInt(months);
    const abN = ab ** nBig;
    const bN = b ** nBig;
    return rounded(principalMinor * a * abN, b * (abN - bN), mode);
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
      const monthlyRate = rateDec.div(12, workPrec);
      const powN = FIN_ONE.add(monthlyRate).pow(months, workPrec);
      const denom = powN.sub(FIN_ONE);
      if (!powN.isFinite()) {
        throw new NumericRangeError("ERR_OVERFLOW", "amortizeLoan calculation exceeds supported decimal precision range");
      }
      if (denom.isZero()) return undefined;
      const pmtExact = principalExact.mul(monthlyRate).mul(powN).div(denom, workPrec);
      if (!pmtExact.isFinite()) {
        throw new NumericRangeError("ERR_OVERFLOW", "amortizeLoan calculation exceeds supported decimal precision range");
      }
      return pmtExact;
    },
    () => evalRational(MAX_RATIONAL_BIT_BUDGET),
    "amortizeLoan monthly payment sits too close to a rounding boundary to guarantee exact rounding within precision limits",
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

/**
 * Generates an exact fixed-payment monthly loan amortization schedule in currency minor units.
 * Supports both 0% installment plans (`annualRate = 0`) and interest-bearing loans (`months` 1–1200).
 * For single-period loans (`months === 1`), `monthlyPayment` equals `principal + round(periodInterest)`
 * so `monthlyPayment`, `schedule[0].payment`, and `totalPayment` always reconcile identically.
 * For multi-period loans, adjusts the final installment so the ending balance is strictly zero and `sum(principal) === principal`.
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

  const reducedMonthlyRate = rateDec.isZero()
    ? undefined
    : guardBigInt(() => tryReducePeriodRate(rateDec, 12n));

  if (months === 1) {
    const interestMinor = guardBigInt(() =>
      roundPeriodInterest(principalMinor, rateDec, reducedMonthlyRate, mode),
    );
    const paymentMinor = checkBigInt(principalMinor + interestMinor, "Money result");
    const principalText = render(principalMinor, digits);
    const interestText = interestMinor === 0n ? zeroText : render(interestMinor, digits);
    const paymentText = paymentMinor === 0n ? zeroText : render(paymentMinor, digits);
    return {
      principal: principalText,
      monthlyPayment: paymentText,
      totalPayment: paymentText,
      totalInterest: interestText,
      schedule: [
        {
          period: 1,
          payment: paymentText,
          principal: principalText,
          interest: interestText,
          balance: zeroText,
        },
      ],
    };
  }

  const monthlyPaymentMinor = rateDec.isZero()
    ? rounded(principalMinor, BigInt(months), mode)
    : guardBigInt(() =>
        computeMultiPeriodPaymentMinor(principalMinor, rateDec, months, digits, mode, reducedMonthlyRate),
      );

  const schedule: LoanScheduleEntry[] = new Array(months);
  let balance = principalMinor;
  let totalPaymentMinor = 0n;
  let totalInterestMinor = 0n;

  for (let period = 1; period <= months; period++) {
    const interestMinor = rateDec.isZero()
      ? 0n
      : guardBigInt(() => roundPeriodInterest(balance, rateDec, reducedMonthlyRate, mode));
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
