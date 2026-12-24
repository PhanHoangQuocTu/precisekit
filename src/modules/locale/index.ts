/**
 * Strict, non-rounding locale-aware parsers for numbers, currencies, and percentages
 * using runtime ICU/`Intl.NumberFormat` metadata.
 *
 * @module locale
 */
import { assertObject, describeValue } from "../../utils/validate";
import {
  codedRangeError,
  codedTypeError,
  getErrorArgument,
  getErrorCode,
  hasErrorCode,
  NumericRangeError,
  NumericTypeError,
} from "../../utils/errors";
import type { NumericErrorCode, PreciseKitErrorCode } from "../../utils/errors";
import { isSupportedCurrency } from "../formatter/country-currencies";
import { decimalToString, MAX_EXPONENT, outOfRange, toDecimal } from "../../utils/numeric";

export { NumericTypeError, NumericRangeError, hasErrorCode, getErrorCode, getErrorArgument };
export type { NumericErrorCode, PreciseKitErrorCode };

/** Standard decimal notation only. Locale digits, grouping and affixes must match ICU data exactly. */
export interface LocalizedNumberOptions { locale: string }
/** Options for {@link parseLocalizedCurrency}. */
export interface LocalizedCurrencyOptions extends LocalizedNumberOptions {
  currency: string;
  currencyDisplay?: "symbol" | "code" | "narrowSymbol";
  currencySign?: "standard" | "accounting";
  /** Allow custom three-letter ISO-style currency codes outside the bundled list (e.g. "PTS", "XYZ"). Default: false. */
  allowCustomCurrency?: boolean;
}
/** Options for {@link parseLocalizedPercent}. */
export type LocalizedPercentOptions = LocalizedNumberOptions;

type LocalizedStyle = "decimal" | "currency" | "percent";

interface LocaleProfile {
  formatter: Intl.NumberFormat;
  decimalSeparator: string | undefined;
  groupSeparator: string | undefined;
  digits: ReadonlyMap<string, string>;
  primary: number;
  secondary: number;
  affixes: readonly { prefix: string; suffix: string; negative: boolean }[];
  groupingByExponent: Map<number, boolean>;
}

const LOCALE_PROFILE_LIMIT = 64;
const localeProfiles = new Map<string, LocaleProfile>();

function getLocaleProfile(locale: string, format: Intl.NumberFormatOptions): LocaleProfile {
  const key = JSON.stringify([locale, format]);
  const cached = localeProfiles.get(key);
  if (cached) {
    localeProfiles.delete(key);
    localeProfiles.set(key, cached);
    return cached;
  }

  const formatter = new Intl.NumberFormat(locale, { ...format, maximumFractionDigits: 20 });
  const decimalSeparator = formatter.formatToParts(1.1234567).find(p => p.type === "decimal")?.value;
  // ICU can choose different grouping rules for decimal, currency and percent
  // styles in the same locale. Probe the actual style, using exact bigint input.
  const groupParts = formatter.formatToParts(123456789012345n);
  const groupSeparator = groupParts.find(p => p.type === "group")?.value;
  const digits = new Map<string, string>();
  const digitFormatter = new Intl.NumberFormat(locale, { useGrouping: false });
  for (let i = 0; i < 10; i++) digits.set(digitFormatter.format(i), String(i));
  const lengths = groupParts.filter(p => p.type === "integer").map(p => [...p.value].length);
  const primary = lengths[lengths.length - 1] ?? 3;
  const secondary = lengths[lengths.length - 2] ?? primary;
  const numericTypes = new Set(["integer", "group", "decimal", "fraction"]);
  const affixes = [12345.6, -12345.6].map(sample => {
    const parts = formatter.formatToParts(sample);
    const start = parts.findIndex(p => numericTypes.has(p.type));
    let end = parts.length - 1;
    while (end > 0) {
      const part = parts[end];
      if (part === undefined || numericTypes.has(part.type)) break;
      end--;
    }
    return {
      prefix: parts.slice(0, start).map(p => p.value).join(""),
      suffix: parts.slice(end + 1).map(p => p.value).join(""),
      negative: sample < 0,
    };
  });
  const profile: LocaleProfile = {
    formatter, decimalSeparator, groupSeparator, digits, primary, secondary, affixes,
    groupingByExponent: new Map(),
  };
  localeProfiles.set(key, profile);
  if (localeProfiles.size > LOCALE_PROFILE_LIMIT) localeProfiles.delete(localeProfiles.keys().next().value as string);
  return profile;
}

function parse(value: string, options: LocalizedNumberOptions, style: LocalizedStyle, currencyOptions?: LocalizedCurrencyOptions): string {
  if (typeof value !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `value must be a string, received ${describeValue(value)}`);
  assertObject(options, "options");
  const locale = options.locale;
  if (typeof locale !== "string" || !locale) throw codedTypeError("ERR_INVALID_ARG_TYPE", `locale must be a nonempty string, received ${describeValue(locale)}`);
  if (value.length > MAX_EXPONENT * 2 + 100) throw outOfRange("Localized input is too long");
  let currency: string | undefined;
  let currencyDisplay: LocalizedCurrencyOptions["currencyDisplay"];
  let currencySign: LocalizedCurrencyOptions["currencySign"];
  if (style === "currency") {
    const requestedCurrency = currencyOptions?.currency;
    if (!currencyOptions || typeof requestedCurrency !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `currency must be a string, received ${describeValue(requestedCurrency)}`);
    const allowCustom = currencyOptions.allowCustomCurrency;
    if (allowCustom !== undefined && typeof allowCustom !== "boolean") {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.allowCustomCurrency must be a boolean, received ${describeValue(allowCustom)}`);
    }
    const code = requestedCurrency.toUpperCase();
    if (!isSupportedCurrency(code)) {
      if (!allowCustom) throw outOfRange(`Unsupported currency: ${describeValue(requestedCurrency)}`);
      if (!/^[A-Z]{3}$/.test(code)) {
        throw codedRangeError("ERR_INVALID_ARG_VALUE", `currency must be a three-letter code, received ${describeValue(requestedCurrency)}`);
      }
    }
    currency = code;
    currencyDisplay = currencyOptions.currencyDisplay;
    if (currencyDisplay !== undefined && !["symbol", "code", "narrowSymbol"].includes(currencyDisplay)) {
      throw outOfRange(`options.currencyDisplay must be "symbol", "code", or "narrowSymbol", received ${describeValue(currencyDisplay)}`);
    }
    currencySign = currencyOptions.currencySign;
    if (currencySign !== undefined && !["standard", "accounting"].includes(currencySign)) {
      throw outOfRange(`options.currencySign must be "standard" or "accounting", received ${describeValue(currencySign)}`);
    }
  }
  const { formatter, decimalSeparator, groupSeparator, digits, primary, secondary, affixes, groupingByExponent } =
    getLocaleProfile(locale, { style, currency, currencyDisplay, currencySign });

  let body: string | undefined;
  let negative = false;
  for (const affix of affixes) {
    const { prefix, suffix } = affix;
    if (value.startsWith(prefix) && value.endsWith(suffix)) {
      const candidate = value.slice(prefix.length, suffix ? -suffix.length : undefined);
      // A positive decimal's empty affixes must not consume a negative pattern.
      if ([...candidate].some(c => digits.has(c))) {
        const forbidden = [...candidate].some(c => !digits.has(c) && c !== decimalSeparator && c !== groupSeparator);
        if (!forbidden) { body = candidate; negative = affix.negative; break; }
      }
    }
  }
  if (body === undefined) throw outOfRange("Localized affix or digits do not match locale");
  const fractions = decimalSeparator ? body.split(decimalSeparator) : [body];
  if (fractions.length > 2 || !fractions[0] || fractions.length === 2 && !fractions[1]) throw outOfRange("Malformed localized decimal");
  const groups = groupSeparator ? fractions[0].split(groupSeparator) : [fractions[0]];
  const decode = (text: string): string => {
    let result = "";
    for (const char of text) {
      const digit = digits.get(char);
      if (digit === undefined) throw outOfRange("Invalid localized digit");
      result += digit;
    }
    return result;
  };
  const integerGroups = groups.map(decode);
  if (integerGroups.some(g => !g)) throw outOfRange("Empty digit group");
  if (groups.length > 1) {
    const firstGroup = integerGroups[0] ?? "";
    const lastGroup = integerGroups[integerGroups.length - 1] ?? "";
    if (lastGroup.length !== primary || firstGroup.length > secondary || integerGroups.slice(1, -1).some(g => g.length !== secondary)) throw outOfRange("Malformed grouping");
    // Some locales do not group four-digit numbers; validate the first grouped magnitude too.
    const totalDigits = integerGroups.reduce((n, g) => n + g.length, 0);
    const sampleExponent = totalDigits - (style === "percent" ? 3 : 1);
    if (totalDigits <= 15 && sampleExponent >= 0) {
      let usesGrouping = groupingByExponent.get(sampleExponent);
      if (usesGrouping === undefined) {
        usesGrouping = formatter.formatToParts(10n ** BigInt(sampleExponent)).some(p => p.type === "group");
        groupingByExponent.set(sampleExponent, usesGrouping);
      }
      if (!usesGrouping) throw outOfRange("Grouping not used at this magnitude");
    }
  }
  const fracText = fractions[1];
  const fraction = fractions.length === 2 && fracText !== undefined ? decode(fracText) : "";
  const canonical = (negative ? "-" : "") + integerGroups.join("") + (fraction ? "." + fraction : "");
  const parsed = toDecimal(canonical, "value");
  if (style !== "percent" || parsed.isZero()) return decimalToString(parsed);
  return decimalToString(toDecimal(`${decimalToString(parsed)}e-2`, "percent"));
}

/** Parse strict locale decimal text to canonical exact decimal text; rejects exponent, malformed grouping and mixed digits.
 * Locale behavior depends on runtime ICU data. Caller input is never mutated.
 * @param value Text using the locale's digits, separators and sign.
 * @param options Locale configuration; no locale is guessed from input.
 * @returns Canonical decimal text without grouping or insignificant zeroes.
 * @throws TypeError for invalid input types; RangeError for malformed locale text or unsupported numeric magnitude.
 * @example parseLocalizedNumber("1.234,56", { locale: "de-DE" }) // "1234.56"
 */
export function parseLocalizedNumber(value: string, options: LocalizedNumberOptions): string { return parse(value, options, "decimal"); }

/** Parse currency text with an explicit code and matching locale affix. Symbol/code/accounting modes are explicit; no currency guessing.
 * @param value Currency text with exact locale affixes and spacing.
 * @param options Locale, active currency code and optional display/accounting modes.
 * @returns Canonical exact amount, without the currency affix.
 * @throws TypeError for invalid input types; RangeError for unknown currencies, mismatched affixes or malformed numeric text.
 * @example parseLocalizedCurrency("1.234,56 €", { locale: "de-DE", currency: "EUR" }) // "1234.56"
 */
export function parseLocalizedCurrency(value: string, options: LocalizedCurrencyOptions): string { return parse(value, options, "currency", options); }

/** Parse a locale percent with its required affix into an exact fractional ratio.
 * @param value Percent text including the locale's required percent affix.
 * @param options Locale configuration.
 * @returns Canonical decimal ratio; twelve percent becomes "0.12".
 * @throws TypeError for invalid input types; RangeError for malformed affixes, grouping, digits or unsupported numeric magnitude.
 * @example parseLocalizedPercent("12,5 %", { locale: "de-DE" }) // "0.125"
 */
export function parseLocalizedPercent(value: string, options: LocalizedPercentOptions): string { return parse(value, options, "percent"); }
