import { formatTokens, localFields, shiftedFields } from "../../utils/date-format";
import type { FormatLocale, TokenFormatOptions } from "../../utils/date-format";
import { getOffsetSeconds } from "../../utils/zone";
import { assertObject } from "../../utils/validate";
import { toValidDate } from "../../utils/date";
import type { DateInput } from "../../utils/date";

export type { DateInput } from "../../utils/date";
export type { FormatLocale, DateFnsLikeLocale } from "../../utils/date-format";

/** True for a `Date` instance that holds a real moment (not `Invalid Date`). */
export function isValidDate(value: unknown): value is Date {
  return value instanceof Date && !Number.isNaN(value.getTime());
}

/** Options for {@link formatDate}, combining Unicode token formatting with locale and IANA time zone selection. */
export interface FormatDateOptions extends TokenFormatOptions {
  /**
   * BCP 47 tag or `Intl.Locale` for month, weekday and AM/PM names, or a `date-fns` locale object
   * (`import { vi } from "date-fns/locale"`). Default: English.
   */
  locale?: FormatLocale;
  /** IANA time zone to read the fields in, e.g. "Asia/Ho_Chi_Minh". Default: the runtime's local zone. */
  timeZone?: string;
}

/**
 * Format with Unicode date tokens (`yyyy-MM-dd HH:mm:ss`, `EEEE, MMMM do`, `xxx`). Input may be a Date,
 * an ISO string (date-only strings are local midnight) or epoch milliseconds. Wrap literal text in single
 * quotes: `"yyyy-MM-dd'T'HH:mm"`.
 */
export function formatDate(
  date: DateInput,
  formatStr: string,
  options: FormatDateOptions = {}
): string {
  assertObject(options, "options");
  const instant = toValidDate(date);
  const fields =
    options.timeZone === undefined
      ? localFields(instant)
      : shiftedFields(instant, getOffsetSeconds(instant, options.timeZone));
  return formatTokens(fields, formatStr, options.locale, options);
}

/** Options for {@link formatRelativeTime}, configuring locale, reference time, and numeric display style. */
export interface RelativeTimeOptions {
  locale?: Intl.LocalesArgument;
  /** Reference moment; defaults to the current time. */
  now?: DateInput;
  /** "auto" (default) gives "yesterday"; "always" gives "1 day ago". */
  numeric?: Intl.RelativeTimeFormatNumeric;
}

const SECOND = 1000;

/**
 * Whole units in `diff`, truncated toward zero, without floating-point division.
 * A tiny negative diff yields -0 on purpose: Intl reads it as "0 seconds ago", keeping the direction.
 */
const truncatedQuotient = (diff: number, size: number): number => {
  const whole = Number(BigInt(diff) / BigInt(size));
  return whole === 0 && diff < 0 ? -0 : whole;
};
const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365.25 * 24 * 3600 * SECOND],
  ["month", (365.25 / 12) * 24 * 3600 * SECOND],
  ["week", 7 * 24 * 3600 * SECOND],
  ["day", 24 * 3600 * SECOND],
  ["hour", 3600 * SECOND],
  ["minute", 60 * SECOND],
];

/** "3 hours ago", "in 2 days", "yesterday" using Intl.RelativeTimeFormat. */
export function formatRelativeTime(
  date: DateInput,
  options: RelativeTimeOptions = {}
): string {
  assertObject(options, "options");
  const { locale = "en-US", now = new Date(), numeric = "auto" } = options;
  const diff = toValidDate(date).getTime() - toValidDate(now).getTime();
  const formatter = new Intl.RelativeTimeFormat(locale, { numeric });
  for (const [unit, size] of RELATIVE_UNITS) {
    if (Math.abs(diff) >= size) {
      return formatter.format(truncatedQuotient(diff, size), unit);
    }
  }
  return formatter.format(truncatedQuotient(diff, SECOND), "second");
}
