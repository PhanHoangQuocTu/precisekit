import { codedTypeError } from "../../utils/errors";
import type { RoundingMode } from "../math/arithmetic";
import { describeValue } from "../../utils/validate";
import type { CompoundInterestOptions, ConvertMoneyOptions, ExtendedMoneyHelper, FormatMoneyOptions, MoneyOptions, NetPresentValueOptions } from "./types";
import { fromMinorUnits, roundMoney, scale, toMinorUnits } from "./core";
import {
  absMoney,
  addMoney,
  compareMoney,
  isNegativeMoney,
  isPositiveMoney,
  isZeroMoney,
  maxMoney,
  minMoney,
  multiplyMoney,
  negateMoney,
  percentageOfMoney,
  prorateMoney,
  subtractMoney,
  sumMoney,
} from "./arithmetic";
import { allocateMoney, splitMoney } from "./allocation";
import { applyDiscount, calculateTax } from "./tax-discount";
import { convertMoney } from "./conversion";
import { formatMoney } from "./format";
import { compoundInterest } from "./compound-interest";
import { amortizeLoan } from "./amortization";
import { netPresentValue } from "./valuation";

/** Create a per-instance scoped money helper with pre-bound currency, scale, locale and rounding defaults (zero global state).
 * @example const usd = createMoneyHelper({ currency: "USD", locale: "en-US" }); usd.add("0.10", "0.20") // "0.30"
 */
export function createMoneyHelper(defaults: FormatMoneyOptions): ExtendedMoneyHelper {
  if (!defaults || typeof defaults !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `defaults must be an object, received ${describeValue(defaults)}`);
  }
  const digits = scale(defaults);
  const currency = defaults.currency.toUpperCase();
  const base: MoneyOptions = { currency };
  if (defaults.fractionDigits !== undefined) base.fractionDigits = defaults.fractionDigits;
  if (defaults.roundingMode !== undefined) base.roundingMode = defaults.roundingMode;

  const mergeOpts = (overrides?: Partial<MoneyOptions>): MoneyOptions => {
    if (!overrides) return base;
    const merged: MoneyOptions = {
      currency: overrides.currency ?? base.currency,
    };
    const frac = overrides.fractionDigits ?? base.fractionDigits;
    if (frac !== undefined) merged.fractionDigits = frac;
    const rounding = overrides.roundingMode ?? base.roundingMode;
    if (rounding !== undefined) merged.roundingMode = rounding;
    return merged;
  };

  return Object.freeze<ExtendedMoneyHelper>({
    currency,
    fractionDigits: digits,
    toMinorUnits: (amount, overrides) => toMinorUnits(amount, mergeOpts(overrides)),
    fromMinorUnits: (amount, overrides) => fromMinorUnits(amount, mergeOpts(overrides)),
    add: (a, b, overrides) => addMoney(a, b, mergeOpts(overrides)),
    subtract: (a, b, overrides) => subtractMoney(a, b, mergeOpts(overrides)),
    sum: (amounts, overrides) => sumMoney(amounts, mergeOpts(overrides)),
    compare: (a, b, overrides) => compareMoney(a, b, mergeOpts(overrides)),
    multiply: (amount, factor, overrides) => multiplyMoney(amount, factor, mergeOpts(overrides)),
    allocate: (amount, ratios, overrides) => allocateMoney(amount, ratios, mergeOpts(overrides)),
    split: (amount, parts, overrides) => splitMoney(amount, parts, mergeOpts(overrides)),
    prorate: (amount, used, total, overrides) => prorateMoney(amount, used, total, mergeOpts(overrides)),
    percentageOf: (amount, percent, overrides) => percentageOfMoney(amount, percent, mergeOpts(overrides)),
    calculateTax: (amount, rate, mode, overrides) => calculateTax(amount, rate, { ...mergeOpts(overrides), mode }),
    applyDiscount: (amount, discount, overrides) => applyDiscount(amount, discount, mergeOpts(overrides)),
    abs: (amount, overrides) => absMoney(amount, mergeOpts(overrides)),
    negate: (amount, overrides) => negateMoney(amount, mergeOpts(overrides)),
    min: (amounts, overrides) => minMoney(amounts, mergeOpts(overrides)),
    max: (amounts, overrides) => maxMoney(amounts, mergeOpts(overrides)),
    isZero: (amount, overrides) => isZeroMoney(amount, mergeOpts(overrides)),
    isPositive: (amount, overrides) => isPositiveMoney(amount, mergeOpts(overrides)),
    isNegative: (amount, overrides) => isNegativeMoney(amount, mergeOpts(overrides)),
    convert: (amount, rate, to, overrides) => {
      const opts: ConvertMoneyOptions = { from: currency, to };
      if (defaults.fractionDigits !== undefined) opts.fromFractionDigits = defaults.fractionDigits;
      if (overrides?.toFractionDigits !== undefined) opts.toFractionDigits = overrides.toFractionDigits;
      const rounding = overrides?.roundingMode ?? defaults.roundingMode;
      if (rounding !== undefined) opts.roundingMode = rounding;
      return convertMoney(amount, rate, opts);
    },
    round: (amount, roundingMode) => {
      const mode = roundingMode ?? defaults.roundingMode;
      return roundMoney(amount, { ...base, roundingMode: mode as RoundingMode });
    },
    format: (amount, overrides) => formatMoney(amount, overrides ? { ...defaults, ...overrides } : defaults),
    compoundInterest: (principal, annualRate, years, overrides) => {
      const opts: CompoundInterestOptions = { ...mergeOpts(overrides) };
      if (overrides?.compoundsPerYear !== undefined) opts.compoundsPerYear = overrides.compoundsPerYear;
      return compoundInterest(principal, annualRate, years, opts);
    },
    amortizeLoan: (principal, annualRate, months, overrides) => amortizeLoan(principal, annualRate, months, mergeOpts(overrides)),
    netPresentValue: (rate, cashFlows, overrides) => {
      const opts: NetPresentValueOptions = { ...mergeOpts(overrides) };
      if (overrides?.initialAtZero !== undefined) opts.initialAtZero = overrides.initialAtZero;
      return netPresentValue(rate, cashFlows, opts);
    },
  });
}
