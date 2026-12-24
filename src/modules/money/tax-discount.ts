import { guardBigInt, outOfRange, toDecimal } from "../../utils/numeric";
import type { NumericInput } from "../../utils/numeric";
import type { DiscountOptions, DiscountResult, MoneyOptions, TaxOptions, TaxResult } from "./types";
import { ratio, render, rounded, scale, toMinorUnits } from "./core";

/** Calculate inclusive/exclusive tax; rate "0.08" means 8%. Generated values round half-even by default; refunds retain sign.
 * @param amount Exact subtotal for exclusive mode or total for inclusive mode.
 * @param rate Nonnegative fractional tax ratio, with no jurisdiction-specific interpretation.
 * @param options Currency, required tax mode and optional rounding mode.
 * @returns Fixed-scale subtotal, tax and total with an exact additive identity.
 * @throws TypeError for invalid numeric inputs; RangeError for invalid rate, mode, precision, currency or magnitude.
 * @example calculateTax("100", "0.08", { currency: "USD", mode: "exclusive" })
 */
export function calculateTax(amount: NumericInput, rate: NumericInput, options: TaxOptions): TaxResult {
  const digits = scale(options);
  const units = toMinorUnits(amount, options);
  const [n, d] = ratio(rate, "rate");
  if (n < 0n || !["inclusive", "exclusive"].includes(options.mode)) {
    throw outOfRange("Invalid tax options");
  }
  const mode = options.roundingMode ?? "half-even";
  return guardBigInt(() => {
    const subtotal = options.mode === "inclusive" ? rounded(units * d, d + n, mode) : units;
    const tax = options.mode === "inclusive" ? units - subtotal : rounded(units * n, d, mode);
    return {
      subtotal: render(subtotal, digits),
      tax: render(tax, digits),
      total: render(subtotal + tax, digits),
    };
  });
}

/** Apply a nonnegative fixed or percentage ("15" means 15%) discount. Rejects negative originals and excess discounts.
 * @param amount Nonnegative exact original amount.
 * @param discount Fixed amount or percentage from zero through one hundred; never clamped.
 * @param options Currency and optional rounding mode; generated percentage discounts default to half-even.
 * @returns Fixed-scale original, discount and final amounts whose minor units reconcile exactly.
 * @throws TypeError for invalid numeric inputs; RangeError for invalid/excess discounts, precision, currency or magnitude.
 * @example applyDiscount("100", { type: "percentage", value: "15" }, { currency: "USD" })
 */
export function applyDiscount(amount: NumericInput, discount: DiscountOptions, options: MoneyOptions): DiscountResult {
  const digits = scale(options);
  const units = toMinorUnits(amount, options);
  const original = toDecimal(amount, "amount");
  if ((original.neg && !original.isZero()) || !discount || !["fixed", "percentage"].includes(discount.type)) {
    throw outOfRange("Invalid discount");
  }
  const [n, d] = ratio(discount.value, "discount");
  if (n < 0n || (discount.type === "percentage" && n > 100n * d)) {
    throw outOfRange("Invalid discount value");
  }
  return guardBigInt(() => {
    if (discount.type === "fixed" && toDecimal(discount.value, "discount").gt(original)) {
      throw outOfRange("Discount exceeds original amount");
    }
    const reduction =
      discount.type === "fixed"
        ? toMinorUnits(discount.value, options)
        : rounded(units * n, d * 100n, options.roundingMode ?? "half-even");
    if (reduction > units) throw outOfRange("Discount exceeds original amount");
    return {
      original: render(units, digits),
      discount: render(reduction, digits),
      final: render(units - reduction, digits),
    };
  });
}
