import { NumericRangeError, codedRangeError, codedTypeError } from "../../utils/errors";
import type { RoundingMode } from "../math/arithmetic";
import { describeValue } from "../../utils/validate";
import { MAX_EXPONENT, checkBigInt, guardBigInt, outOfRange, toDecimal } from "../../utils/numeric";
import type { NumericInput } from "../../utils/numeric";
import { Decimal as ExactDecimal } from "../../utils/decimal";
import type { LoanAmortizationResult, LoanScheduleEntry, MoneyOptions } from "./types";
import { decimalToRatio, gcdBigInt, render, rounded, scale, toMinorUnits } from "./core";
import { FAST_RATIONAL_BIT_BUDGET, FIN_ONE, FIN_WORK_PRECISION, MAX_RATIONAL_BIT_BUDGET, bigIntBitLength, bigIntUpperDigitCount, evaluateWithAdaptivePrecision, isStrictlySubTenthInterest, roundPositiveSubTenth, tryReducePeriodRate } from "./finance-internal";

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
