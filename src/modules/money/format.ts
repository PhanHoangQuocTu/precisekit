import { codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import { getNumberFormat, toCanonicalIntlNumber } from "../../utils/intl";
import type { NumericInput } from "../../utils/numeric";
import type { FormatMoneyOptions } from "./types";
import { render, scale, toMinorUnits } from "./core";

const MONEY_FORMAT_CACHE_LIMIT = 64;
const moneyFormatCache = new Map<string, Intl.NumberFormat>();
let lastMoneyFormatKey: string | undefined;

/** Format an exact monetary amount using the currency's strict precision policy and cached `Intl.NumberFormat`.
 * Excess input precision rejects unless `roundingMode` is explicit, preventing silent `Intl` rounding.
 * @param amount Exact monetary amount.
 * @param options Active currency code, optional `roundingMode`, and optional locale/display formatting options.
 * @returns Localized formatted currency string preserving every significant digit.
 * @throws TypeError for invalid inputs; RangeError for unsupported currency, excess precision or magnitude.
 * @example formatMoney("1234.50", { currency: "USD", locale: "en-US" }) // "$1,234.50"
 */
export function formatMoney(amount: NumericInput, options: FormatMoneyOptions): string {
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `formatMoney options must be an object, received ${describeValue(options)}`);
  }
  const digits = scale(options);
  const fixed = render(toMinorUnits(amount, options), digits);
  const code = options.currency.toUpperCase();
  const locale = options.locale ?? "en-US";
  const intlValue = toCanonicalIntlNumber(fixed, "amount") as number;

  if (
    typeof locale === "string" &&
    options.currencyDisplay === undefined &&
    options.currencySign === undefined &&
    options.useGrouping === undefined
  ) {
    const fastKey = `${locale}\0${code}\0${digits}`;
    let formatter = moneyFormatCache.get(fastKey);
    if (formatter !== undefined) {
      if (lastMoneyFormatKey !== fastKey) {
        moneyFormatCache.delete(fastKey);
        moneyFormatCache.set(fastKey, formatter);
        lastMoneyFormatKey = fastKey;
      }
      return formatter.format(intlValue);
    }
    formatter = new Intl.NumberFormat(locale, {
      style: "currency",
      currency: code,
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    moneyFormatCache.set(fastKey, formatter);
    lastMoneyFormatKey = fastKey;
    if (moneyFormatCache.size > MONEY_FORMAT_CACHE_LIMIT) {
      const oldestKey = moneyFormatCache.keys().next().value;
      if (oldestKey !== undefined) moneyFormatCache.delete(oldestKey);
    }
    return formatter.format(intlValue);
  }

  const formatOptions: Intl.NumberFormatOptions = {
    style: "currency",
    currency: code,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  };
  if (options.currencyDisplay !== undefined) formatOptions.currencyDisplay = options.currencyDisplay;
  if (options.currencySign !== undefined) formatOptions.currencySign = options.currencySign;
  if (options.useGrouping !== undefined) formatOptions.useGrouping = options.useGrouping;
  return getNumberFormat(locale, formatOptions).format(intlValue);
}
