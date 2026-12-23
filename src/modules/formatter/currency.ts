import { describeValue } from "../../utils/validate";
import { codedTypeError, codedRangeError } from "../../utils/errors";
import { getDisplayNames, getNumberFormat } from "../../utils/intl-cache";
import { getCountryCurrencyCodes } from "./country-currencies";
import { normalizeCurrency } from "./number";

/** Active legal-tender codes from the bundled CLDR snapshot. Returns a fresh array. */
export function getCountryCurrencies(countryCode: string): string[] {
  if (typeof countryCode !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `countryCode must be a string, received ${describeValue(countryCode)}`);
  if (!/^[a-z]{2}$/i.test(countryCode)) throw codedRangeError("ERR_INVALID_ARG_VALUE", `countryCode must be a two-letter region code, received ${describeValue(countryCode)}`);
  return [...(getCountryCurrencyCodes(countryCode.toUpperCase()) ?? [])];
}

/** Symbols can be ambiguous; use the currency code for identification. */
export function getCurrencySymbol(
  currency: string,
  locale: Intl.LocalesArgument = "en-US",
  display: "symbol" | "narrowSymbol" = "symbol"
): string {
  const code = normalizeCurrency(currency);
  return getNumberFormat(locale, {
    style: "currency", currency: code, currencyDisplay: display,
  }).formatToParts(0).find(part => part.type === "currency")?.value ?? code;
}

/**
 * Localized display name of an ISO 4217 currency code, for example `"US Dollar"`.
 * Falls back to the upper-cased code when the runtime has no name for it.
 * Throws `TypeError` or `RangeError` when `currency` is not a three-letter code.
 * @example getCurrencyName("usd", "en-US") // "US Dollar"
 */
export function getCurrencyName(currency: string, locale: Intl.LocalesArgument = "en-US"): string {
  const code = normalizeCurrency(currency);
  return getDisplayNames(locale, { type: "currency" }).of(code) ?? code;
}