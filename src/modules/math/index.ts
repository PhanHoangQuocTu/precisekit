/**
 * Arbitrary-precision decimal and BigInt arithmetic, exact rounding modes, square roots,
 * basis-point/percentage bridges, integer number theory, and exact aggregates.
 *
 * @module math
 */
export {
  summary,
  subtract,
  multiply,
  divide,
  modulo,
  power,
  sqrt,
  sign,
  abs,
  percentage,
  round,
  clamp,
  compareNumbers,
  isNumeric,
  toDecimalString,
  percentToRate,
  rateToPercent,
  basisPointsToRate,
  rateToBasisPoints,
  percentageChange,
} from "./arithmetic";
export type { DivideOptions, RoundingMode } from "./arithmetic";
export { factorial, fibonacci, gcd, lcm, isPrime } from "./integer";
export { median, medianBig, sumBig, averageBig, minBig, maxBig } from "./aggregate";
export { randomInt } from "./random";
export type { NumericInput } from "../../utils/numeric";
export { NumericTypeError, NumericRangeError, hasErrorCode, getErrorCode, getErrorArgument } from "../../utils/errors";
export type { NumericErrorCode, PreciseKitErrorCode } from "../../utils/errors";
