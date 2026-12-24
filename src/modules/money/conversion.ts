import { codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import { guardBigInt, outOfRange } from "../../utils/numeric";
import type { NumericInput } from "../../utils/numeric";
import type { ConvertMoneyOptions, MoneyOptions } from "./types";
import { POW10_SCALE, ratio, render, rounded, scale, toMinorUnits } from "./core";

/** Convert an exact amount from one currency to another using an exact positive exchange rate.
 * Input precision exceeding `from` currency scale requires explicit `roundingMode`; target conversion defaults to half-even.
 * @param amount Exact amount in `from` currency.
 * @param rate Strictly positive exact exchange rate (`1 from = rate to`).
 * @param options Source currency, target currency and optional rounding mode.
 * @returns Fixed-scale decimal string in `to` currency minor units.
 * @throws TypeError for invalid numeric or option inputs; RangeError for unsupported currency, non-positive rate, excess precision or magnitude.
 * @example convertMoney("100.00", "25450", { from: "USD", to: "VND" }) // "2545000"
 */
export function convertMoney(amount: NumericInput, rate: NumericInput, options: ConvertMoneyOptions): string {
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `convertMoney options must be an object, received ${describeValue(options)}`);
  }
  const fromOptions: MoneyOptions = { currency: options.from };
  if (options.roundingMode !== undefined) fromOptions.roundingMode = options.roundingMode;
  if (options.fromFractionDigits !== undefined) fromOptions.fractionDigits = options.fromFractionDigits;

  const toOptions: MoneyOptions = { currency: options.to };
  if (options.roundingMode !== undefined) toOptions.roundingMode = options.roundingMode;
  if (options.toFractionDigits !== undefined) toOptions.fractionDigits = options.toFractionDigits;

  const fromDigits = scale(fromOptions);
  const toDigits = scale(toOptions);
  const fromUnits = toMinorUnits(amount, fromOptions);
  const [n, d] = ratio(rate, "rate");
  if (n <= 0n) throw outOfRange("Exchange rate must be positive");
  return guardBigInt(() => {
    const numerator = fromUnits * n * POW10_SCALE[toDigits]!;
    const denominator = d * POW10_SCALE[fromDigits]!;
    return render(rounded(numerator, denominator, options.roundingMode ?? "half-even"), toDigits);
  });
}
