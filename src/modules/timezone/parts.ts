import { codedRangeError, codedTypeError } from "../../utils/errors";
import { toValidDate } from "../../utils/date";
import type { DateInput } from "../../utils/date";
import { describeValue } from "../../utils/validate";
import { getDateTimeFormat } from "../../utils/intl-cache";
import { extractZonedParts, getOffsetFormatter, getOffsetSeconds } from "../../utils/zone";
import type { TimeZoneNameStyle, TimeZoneOffsetOptions, ZonedDateTimeParts } from "./types";

/**
 * Extracts exact Gregorian wall-clock components and UTC offset for an instant in an IANA time zone.
 * Preserves milliseconds and handles historical years 0000–9999 cleanly.
 * @example utcToZonedParts("2026-01-15T17:30:00.250Z", "Asia/Ho_Chi_Minh")
 */
export function utcToZonedParts(date: DateInput, timeZone: string): ZonedDateTimeParts {
  const parts = extractZonedParts(date, timeZone);
  return { ...parts, timeZone };
}

/** True when value is a time zone recognized by the runtime's Intl data. */
export function isTimeZone(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    getOffsetFormatter(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Offset at date in the requested unit. The default UTC convention is positive east
 * of UTC (`Asia/Ho_Chi_Minh` is +420 minutes / +7 hours). Set direction to "native"
 * for the opposite sign used by Date#getTimezoneOffset(). Defaults to the local zone.
 */
export function getTimeZoneOffset(
  date: DateInput = new Date(),
  timeZone: string = Intl.DateTimeFormat().resolvedOptions().timeZone,
  options: TimeZoneOffsetOptions = {},
): number {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { unit = "minutes", direction = "utc" } = options;
  if (unit !== "seconds" && unit !== "minutes" && unit !== "hours") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.unit must be "seconds", "minutes", or "hours", received ${describeValue(unit)}`);
  }
  if (direction !== "utc" && direction !== "native") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.direction must be "utc" or "native", received ${describeValue(direction)}`);
  }
  const seconds = getOffsetSeconds(date, timeZone);
  const signedSeconds = direction === "native" ? -seconds : seconds;
  const divisor = unit === "seconds" ? 1 : unit === "minutes" ? 60 : 3600;
  const offset = signedSeconds / divisor;
  return offset === 0 ? 0 : offset;
}

/** Returns the localized name or offset label of a time zone at date. */
export function getTimeZoneName(
  date: DateInput,
  timeZone: string,
  locale: Intl.LocalesArgument = "en-US",
  style: TimeZoneNameStyle = "short",
): string {
  getOffsetFormatter(timeZone);
  const parts = getDateTimeFormat(locale, { timeZone, timeZoneName: style }).formatToParts(toValidDate(date));
  return parts.find(({ type }) => type === "timeZoneName")?.value ?? "";
}

/** Formats an instant in an IANA time zone using Intl.DateTimeFormat. */
export function formatInTimeZone(
  date: DateInput,
  timeZone: string,
  locale: Intl.LocalesArgument = "en-US",
  options: Intl.DateTimeFormatOptions = { dateStyle: "medium", timeStyle: "medium" },
): string {
  getOffsetFormatter(timeZone);
  return getDateTimeFormat(locale, { ...options, timeZone }).format(toValidDate(date));
}

/**
 * Formats an instant's civil calendar date in `timeZone` as a strict Gregorian `YYYY-MM-DD` string
 * (years 0000–9999), bridging instants to timezone-independent business/calendar date helpers.
 * @example toCalendarDateInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh") // "2026-01-16"
 */
export function toCalendarDateInTimeZone(date: DateInput, timeZone: string): string {
  const parts = extractZonedParts(date, timeZone);
  if (parts.year < 0 || parts.year > 9999) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "Calendar result outside years 0000 through 9999");
  }
  return `${String(parts.year).padStart(4, "0")}-${String(parts.month).padStart(2, "0")}-${String(parts.day).padStart(2, "0")}`;
}
