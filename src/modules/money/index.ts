/**
 * Exact BigInt minor-unit money arithmetic, tax/discount calculations, largest-remainder allocation,
 * SaaS proration, currency conversion, compound interest, loan amortization, NPV and IRR, exact token units,
 * and scoped currency helpers.
 *
 * @module money
 */
export {
  NumericTypeError,
  NumericRangeError,
  hasErrorCode,
  getErrorCode,
  getErrorArgument,
} from "../../utils/errors";
export type { NumericErrorCode, PreciseKitErrorCode } from "../../utils/errors";
export {
  percentToRate,
  rateToPercent,
  basisPointsToRate,
  rateToBasisPoints,
} from "../math/arithmetic";

export type {
  MoneyOptions,
  RoundMoneyOptions,
  FormatMoneyOptions,
  ConvertMoneyOptions,
  TaxOptions,
  TaxResult,
  DiscountOptions,
  DiscountResult,
  CompoundInterestOptions,
  CompoundInterestResult,
  LoanScheduleEntry,
  LoanAmortizationResult,
  MoneyHelper,
  ExtendedMoneyHelper,
  NetPresentValueOptions,
} from "./types";

export { toMinorUnits, fromMinorUnits, roundMoney } from "./core";
export {
  addMoney,
  subtractMoney,
  sumMoney,
  compareMoney,
  multiplyMoney,
  prorateMoney,
  prorateByDays,
  percentageOfMoney,
  absMoney,
  negateMoney,
  minMoney,
  maxMoney,
  isZeroMoney,
  isPositiveMoney,
  isNegativeMoney,
} from "./arithmetic";
export { allocateMoney, splitMoney } from "./allocation";
export { calculateTax, applyDiscount } from "./tax-discount";
export { convertMoney } from "./conversion";
export { formatMoney } from "./format";
export { compoundInterest } from "./compound-interest";
export { amortizeLoan } from "./amortization";
export { netPresentValue } from "./valuation";
export { internalRateOfReturn } from "./irr";
export type { InternalRateOfReturnOptions } from "./irr";
export { parseTokenUnits, formatTokenUnits, convertTokenUnits } from "./units";
export type { TokenRoundingOptions, FormatTokenUnitsOptions } from "./units";
export { createMoneyHelper } from "./helper";
