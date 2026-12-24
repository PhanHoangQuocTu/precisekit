import type { RoundingMode } from "../math/arithmetic";
import type { NumericInput } from "../../utils/numeric";

/**
 * Currency scales depend on the runtime ICU/CLDR data; supported codes use the bundled active-tender snapshot.
 * Custom three-letter codes need an explicit `fractionDigits`.
 */
export interface MoneyOptions {
  currency: string;
  roundingMode?: RoundingMode;
  /**
   * Minor-unit digits for a custom currency code that is not in the bundled list (for example an in-app token).
   * An integer from 0 through 18. A supported code keeps its standard scale, and a different value is rejected.
   */
  fractionDigits?: number;
}

/** Options for {@link roundMoney} requiring an explicit `roundingMode`. */
export interface RoundMoneyOptions extends MoneyOptions {
  roundingMode: RoundingMode;
}

/** Options for {@link formatMoney} and {@link createMoneyHelper}. */
export interface FormatMoneyOptions extends MoneyOptions {
  locale?: Intl.LocalesArgument;
  currencyDisplay?: Intl.NumberFormatOptions["currencyDisplay"];
  currencySign?: Intl.NumberFormatOptions["currencySign"];
  useGrouping?: Intl.NumberFormatOptions["useGrouping"];
}

/** Options for {@link convertMoney} between source and target currencies. */
export interface ConvertMoneyOptions {
  from: string;
  to: string;
  roundingMode?: RoundingMode;
  /** Minor-unit digits when `from` is a custom currency code; see `MoneyOptions.fractionDigits`. */
  fromFractionDigits?: number;
  /** Minor-unit digits when `to` is a custom currency code; see `MoneyOptions.fractionDigits`. */
  toFractionDigits?: number;
}

/** Options for {@link calculateTax} (`"inclusive"` or `"exclusive"`). */
export interface TaxOptions extends MoneyOptions {
  mode: "inclusive" | "exclusive";
}

/** Result returned by {@link calculateTax} with fixed-scale strings. */
export interface TaxResult {
  subtotal: string;
  tax: string;
  total: string;
}

/** Discount specification (`"fixed"` amount or `"percentage"` points) for {@link applyDiscount}. */
export type DiscountOptions = { type: "fixed" | "percentage"; value: NumericInput };

/** Result returned by {@link applyDiscount} with fixed-scale strings. */
export interface DiscountResult {
  original: string;
  discount: string;
  final: string;
}

/** Options for {@link compoundInterest}. */
export interface CompoundInterestOptions extends MoneyOptions {
  /** Number of compounding periods per year (integer 1–366). Default: `1` (annual). */
  compoundsPerYear?: number;
}

/** Options for {@link netPresentValue}. */
export interface NetPresentValueOptions extends MoneyOptions {
  /** `true`: the first cash flow is at time 0 and is not discounted. `false`: it is at the end of period 1. Default: `true`. */
  initialAtZero?: boolean;
}

/** Result returned by {@link compoundInterest} where `principal + interest === total`. */
export interface CompoundInterestResult {
  principal: string;
  interest: string;
  total: string;
}

/** Single monthly installment row in a {@link LoanAmortizationResult} schedule. */
export interface LoanScheduleEntry {
  readonly period: number;
  readonly payment: string;
  readonly principal: string;
  readonly interest: string;
  readonly balance: string;
}

/** Complete exact loan amortization summary and monthly schedule returned by {@link amortizeLoan}. */
export interface LoanAmortizationResult {
  readonly principal: string;
  readonly monthlyPayment: string;
  readonly totalPayment: string;
  readonly totalInterest: string;
  readonly schedule: readonly LoanScheduleEntry[];
}

/** Frozen per-instance money helper returned by {@link createMoneyHelper}. */
export interface MoneyHelper {
  readonly currency: string;
  readonly fractionDigits: number;
  toMinorUnits(amount: NumericInput, overrides?: Partial<MoneyOptions>): bigint;
  fromMinorUnits(amount: bigint | string, overrides?: Partial<MoneyOptions>): string;
  add(a: NumericInput, b: NumericInput, overrides?: Partial<MoneyOptions>): string;
  subtract(a: NumericInput, b: NumericInput, overrides?: Partial<MoneyOptions>): string;
  sum(amounts: readonly NumericInput[], overrides?: Partial<MoneyOptions>): string;
  compare(a: NumericInput, b: NumericInput, overrides?: Partial<MoneyOptions>): -1 | 0 | 1;
  multiply(amount: NumericInput, factor: NumericInput, overrides?: Partial<MoneyOptions>): string;
  allocate(amount: NumericInput, ratios: readonly NumericInput[], overrides?: Partial<MoneyOptions>): string[];
  split(amount: NumericInput, parts: number, overrides?: Partial<MoneyOptions>): string[];
  prorate(amount: NumericInput, used: NumericInput, total: NumericInput, overrides?: Partial<MoneyOptions>): string;
  percentageOf(amount: NumericInput, percent: NumericInput, overrides?: Partial<MoneyOptions>): string;
  calculateTax(amount: NumericInput, rate: NumericInput, mode: "inclusive" | "exclusive", overrides?: Partial<MoneyOptions>): TaxResult;
  applyDiscount(amount: NumericInput, discount: DiscountOptions, overrides?: Partial<MoneyOptions>): DiscountResult;
  abs(amount: NumericInput, overrides?: Partial<MoneyOptions>): string;
  negate(amount: NumericInput, overrides?: Partial<MoneyOptions>): string;
  min(amounts: readonly NumericInput[], overrides?: Partial<MoneyOptions>): string;
  max(amounts: readonly NumericInput[], overrides?: Partial<MoneyOptions>): string;
  isZero(amount: NumericInput, overrides?: Partial<MoneyOptions>): boolean;
  isPositive(amount: NumericInput, overrides?: Partial<MoneyOptions>): boolean;
  isNegative(amount: NumericInput, overrides?: Partial<MoneyOptions>): boolean;
  convert(
    amount: NumericInput,
    rate: NumericInput,
    to: string,
    overrides?: { toFractionDigits?: number; roundingMode?: RoundingMode },
  ): string;
  round(amount: NumericInput, roundingMode?: RoundingMode): string;
  format(amount: NumericInput, overrides?: Partial<FormatMoneyOptions>): string;
}

/**
 * Helper returned by {@link createMoneyHelper}: {@link MoneyHelper} plus financial functions.
 * It is a separate interface so that existing hand-written `MoneyHelper` implementations keep compiling.
 */
export interface ExtendedMoneyHelper extends MoneyHelper {
  compoundInterest(
    principal: NumericInput,
    annualRate: NumericInput,
    years: NumericInput,
    overrides?: Partial<CompoundInterestOptions>,
  ): CompoundInterestResult;
  amortizeLoan(
    principal: NumericInput,
    annualRate: NumericInput,
    months: number,
    overrides?: Partial<MoneyOptions>,
  ): LoanAmortizationResult;
  netPresentValue(rate: NumericInput, cashFlows: readonly NumericInput[], overrides?: Partial<NetPresentValueOptions>): string;
}
