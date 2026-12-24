import { getDateTimeFormat } from "../../utils/intl-cache";
import { resolveFixedOffsetSeconds } from "../../utils/zone";

/** Localized `GMT+5:30` / `GMT+05:30` label, built from the runtime's own label for a whole-hour zone of the same sign. */
const offsetLabel = (locale: Intl.LocalesArgument, numberingSystem: string, seconds: number, long: boolean): string => {
  const digits = new Intl.NumberFormat("en", { numberingSystem });
  const localize = (text: string): string => text.replace(/\d/g, (digit) => digits.format(Number(digit)));
  const total = Math.abs(seconds) / 60;
  const hour = String(Math.floor(total / 60));
  const minute = total % 60;
  const template = getDateTimeFormat(locale, {
    numberingSystem,
    timeZone: seconds < 0 ? "Etc/GMT+11" : "Etc/GMT-11",
    timeZoneName: long || minute > 0 ? "longOffset" : "shortOffset",
  }).formatToParts(0).find(({ type }) => type === "timeZoneName")?.value ?? "";
  // "GMT+11:00" splits into the prefix, then ":" and any suffix such as a direction mark.
  const [prefix = "", rest = ""] = template.split(localize("11"));
  return prefix + localize(long ? hour.padStart(2, "0") : hour) + rest.replace(localize("00"), () => localize(String(minute).padStart(2, "0")));
};

interface ZonedFormatter {
  formatter: Intl.DateTimeFormat;
  /** Set when the formatter runs in UTC and the instant must be shifted by this offset. */
  shift: number;
}

/**
 * Formatter for `timeZone`, also on runtimes whose `Intl` rejects numeric offset zones such as `"+05:30"` (Node.js 20).
 * Whole hours map to the equivalent `Etc/GMT` zone; for other offsets the caller shifts the instant and formats it in UTC.
 */
const zonedFormatter = (timeZone: string, locale: Intl.LocalesArgument, options: Intl.DateTimeFormatOptions): ZonedFormatter => {
  try {
    return { formatter: getDateTimeFormat(locale, { ...options, timeZone }), shift: 0 };
  } catch (error) {
    const seconds = resolveFixedOffsetSeconds(timeZone);
    if (seconds === undefined) throw error;
    const hours = seconds / 3600;
    const whole = Number.isInteger(hours) && hours >= -12 && hours <= 14;
    const zone = whole && hours !== 0 ? `Etc/GMT${hours > 0 ? "-" : "+"}${Math.abs(hours)}` : "UTC";
    // Invalid locales and options throw here, as they do for every other zone.
    return { formatter: getDateTimeFormat(locale, { ...options, timeZone: zone }), shift: whole ? 0 : seconds };
  }
};

export const zoneName = (date: Date, timeZone: string, locale: Intl.LocalesArgument, style: NonNullable<Intl.DateTimeFormatOptions["timeZoneName"]>): string => {
  const { formatter, shift } = zonedFormatter(timeZone, locale, { timeZoneName: style });
  if (shift !== 0) return offsetLabel(locale, formatter.resolvedOptions().numberingSystem, shift, style.startsWith("long"));
  return formatter.formatToParts(date).find(({ type }) => type === "timeZoneName")?.value ?? "";
};

export const formatZoned = (date: Date, timeZone: string, locale: Intl.LocalesArgument, options: Intl.DateTimeFormatOptions): string => {
  const { formatter, shift } = zonedFormatter(timeZone, locale, options);
  if (shift === 0) return formatter.format(date);
  const shifted = new Date(date.getTime() + shift * 1000);
  const text = formatter.format(shifted);
  // Replace the "UTC" label by position. The text comes from format(), because V8 uses other spaces in formatToParts().
  let start = 0;
  for (const { type, value } of formatter.formatToParts(shifted)) {
    if (type === "timeZoneName") {
      const long = options.timeZoneName?.startsWith("long") ?? options.timeStyle === "full";
      return text.slice(0, start) + offsetLabel(locale, formatter.resolvedOptions().numberingSystem, shift, long) + text.slice(start + value.length);
    }
    start += value.length;
  }
  return text;
};
