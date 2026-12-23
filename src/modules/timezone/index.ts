/**
 * IANA timezone conversions with TC39 Temporal DST disambiguation (`earlier`/`later`/`compatible`/`reject`),
 * high-speed UTC and fixed-offset fast-paths, and timezone day boundaries.
 *
 * @module timezone
 */
import { codedTypeError, codedRangeError, getErrorArgument, getErrorCode, hasErrorCode } from "../../utils/errors";
import { toValidDate } from "../../utils/date";
import { describeValue } from "../../utils/validate";
import type { DateInput } from "../../utils/date";
import type { PreciseKitErrorCode } from "../../utils/errors";
import { getDateTimeFormat } from "../../utils/intl-cache";
import { extractZonedParts, getOffsetFormatter, getOffsetSeconds, resolveFixedOffsetSeconds, utcMsFromParts } from "../../utils/zone";

export { hasErrorCode, getErrorCode, getErrorArgument };
export type { PreciseKitErrorCode };

/** Decomposed wall-clock date/time fields and UTC offset in a specific IANA timezone. */
export interface ZonedDateTimeParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
  /** Offset east of UTC in seconds (e.g. +25200 for Asia/Ho_Chi_Minh). */
  offsetSeconds: number;
  timeZone: string;
}

/** Wall-clock date and optional time components in a target timezone. */
export interface ZonedWallTimeParts {
  year: number;
  month: number;
  day: number;
  hour?: number;
  minute?: number;
  second?: number;
  millisecond?: number;
}

/** Input accepted by {@link zonedTimeToUtc}: structured parts or an ISO wall-clock string. */
export type ZonedWallTimeInput = ZonedWallTimeParts | string;
/** Strategy used to resolve ambiguous (fold) or skipped (gap) DST wall-clock times. */
export type TimeZoneDisambiguation = "compatible" | "earlier" | "later" | "reject";

/** Options for {@link zonedTimeToUtc}. */
export interface ZonedTimeToUtcOptions {
  /** DST fold/gap resolution strategy (TC39 Temporal semantics). Default: "compatible". */
  disambiguation?: TimeZoneDisambiguation;
}

const WALL_TIME_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?$/;

const timeZoneRangeError = (code: "ERR_AMBIGUOUS_TIME" | "ERR_NONEXISTENT_TIME", message: string) =>
  codedRangeError(code, message);

function assertBoundedInt(value: unknown, name: string, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be an integer, received ${describeValue(value)}`);
  }
  if (value < min || value > max) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `${name} must be between ${min} and ${max}, received ${describeValue(value)}`);
  }
  return value;
}

function parseWallTime(input: ZonedWallTimeInput): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
  wallMs: number;
} {
  let year: number;
  let month: number;
  let day: number;
  let hour = 0;
  let minute = 0;
  let second = 0;
  let millisecond = 0;

  if (typeof input === "string") {
    const match = WALL_TIME_RE.exec(input);
    if (!match) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", "Expected offset-free ISO wall-clock date/time (YYYY-MM-DD[THH:mm[:ss[.sss]]])");
    }
    year = assertBoundedInt(Number(match[1]), "year", 0, 9999);
    month = assertBoundedInt(Number(match[2]), "month", 1, 12);
    day = assertBoundedInt(Number(match[3]), "day", 1, 31);
    hour = match[4] !== undefined ? assertBoundedInt(Number(match[4]), "hour", 0, 23) : 0;
    minute = match[5] !== undefined ? assertBoundedInt(Number(match[5]), "minute", 0, 59) : 0;
    second = match[6] !== undefined ? assertBoundedInt(Number(match[6]), "second", 0, 59) : 0;
    millisecond = match[7] !== undefined ? assertBoundedInt(Number(match[7].padEnd(3, "0")), "millisecond", 0, 999) : 0;
  } else if (input !== null && typeof input === "object" && !Array.isArray(input) && !(input instanceof Date)) {
    year = assertBoundedInt(input.year, "year", 0, 9999);
    month = assertBoundedInt(input.month, "month", 1, 12);
    day = assertBoundedInt(input.day, "day", 1, 31);
    hour = input.hour === undefined ? 0 : assertBoundedInt(input.hour, "hour", 0, 23);
    minute = input.minute === undefined ? 0 : assertBoundedInt(input.minute, "minute", 0, 59);
    second = input.second === undefined ? 0 : assertBoundedInt(input.second, "second", 0, 59);
    millisecond = input.millisecond === undefined ? 0 : assertBoundedInt(input.millisecond, "millisecond", 0, 999);
  } else {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `input must be a wall-clock parts object or offset-free ISO wall-time string, received ${describeValue(input)}`);
  }

  const wallMs = utcMsFromParts(year, month, day, hour, minute, second, millisecond);
  const probe = new Date(wallMs);
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day
  ) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `Invalid Gregorian calendar date: ${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`);
  }
  return { year, month, day, hour, minute, second, millisecond, wallMs };
}

/**
 * Extracts exact Gregorian wall-clock components and UTC offset for an instant in an IANA time zone.
 * Preserves milliseconds and handles historical years 0000–9999 cleanly.
 * @example utcToZonedParts("2026-01-15T17:30:00.250Z", "Asia/Ho_Chi_Minh")
 */
export function utcToZonedParts(date: DateInput, timeZone: string): ZonedDateTimeParts {
  const parts = extractZonedParts(date, timeZone);
  return { ...parts, timeZone };
}

/**
 * Converts a wall-clock date/time in an IANA time zone into an exact UTC `Date` instant,
 * with explicit TC39 Temporal-compatible DST fold and gap disambiguation.
 * @example zonedTimeToUtc("2026-01-16T00:30:00", "Asia/Ho_Chi_Minh").toISOString() // "2026-01-15T17:30:00.000Z"
 */
export function zonedTimeToUtc(
  input: ZonedWallTimeInput,
  timeZone: string,
  options: ZonedTimeToUtcOptions = {},
): Date {
  if (typeof timeZone !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `timeZone must be a string, received ${describeValue(timeZone)}`);
  }
  const fixedOffset = resolveFixedOffsetSeconds(timeZone);
  if (fixedOffset === undefined) getOffsetFormatter(timeZone);
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const disambiguation = options.disambiguation ?? "compatible";
  if (
    disambiguation !== "compatible" &&
    disambiguation !== "earlier" &&
    disambiguation !== "later" &&
    disambiguation !== "reject"
  ) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.disambiguation must be "compatible", "earlier", "later", or "reject", received ${describeValue(disambiguation)}`);
  }

  const wall = parseWallTime(input);
  const { year, month, day, hour, minute, second, millisecond, wallMs } = wall;
  if (fixedOffset !== undefined) {
    return new Date(wallMs - fixedOffset * 1000);
  }
  const off0 = getOffsetSeconds(wallMs, timeZone);
  const approxUtc = wallMs - off0 * 1000;
  const DAY_MS = 86_400_000;
  const probeOffsets = new Set<number>([
    off0,
    getOffsetSeconds(approxUtc, timeZone),
    getOffsetSeconds(approxUtc - DAY_MS, timeZone),
    getOffsetSeconds(approxUtc + DAY_MS, timeZone),
    getOffsetSeconds(approxUtc - 2 * DAY_MS, timeZone),
    getOffsetSeconds(approxUtc + 2 * DAY_MS, timeZone),
  ]);

  const matched = new Set<number>();
  for (const offset of probeOffsets) {
    const candidateMs = wallMs - offset * 1000;
    const roundTrip = utcToZonedParts(candidateMs, timeZone);
    if (
      roundTrip.year === year &&
      roundTrip.month === month &&
      roundTrip.day === day &&
      roundTrip.hour === hour &&
      roundTrip.minute === minute &&
      roundTrip.second === second &&
      roundTrip.millisecond === millisecond
    ) {
      matched.add(candidateMs);
    }
  }

  const sorted = [...matched].sort((a, b) => a - b);
  if (sorted.length === 1) return new Date(sorted[0]);
  if (sorted.length >= 2) {
    if (disambiguation === "reject") {
      throw timeZoneRangeError("ERR_AMBIGUOUS_TIME", `Ambiguous wall-clock time in ${timeZone} due to DST fold`);
    }
    return new Date(disambiguation === "later" ? sorted[sorted.length - 1] : sorted[0]);
  }

  if (disambiguation === "reject") {
    throw timeZoneRangeError("ERR_NONEXISTENT_TIME", `Non-existent wall-clock time in ${timeZone} due to DST gap`);
  }
  const offBefore = getOffsetSeconds(approxUtc - 2 * DAY_MS, timeZone);
  const offAfter = getOffsetSeconds(approxUtc + 2 * DAY_MS, timeZone);
  return new Date(wallMs - (disambiguation === "earlier" ? offAfter : offBefore) * 1000);
}

/** Display style for {@link getTimeZoneName}. */
export type TimeZoneNameStyle =
  | "short"
  | "long"
  | "shortOffset"
  | "longOffset"
  | "shortGeneric"
  | "longGeneric";

/** Unit of measurement returned by {@link getTimeZoneOffset}. */
export type TimeZoneOffsetUnit = "seconds" | "minutes" | "hours";
/** Sign convention for {@link getTimeZoneOffset} (`"utc"` east-positive or `"native"` JS `getTimezoneOffset`). */
export type TimeZoneOffsetDirection = "utc" | "native";

/** Options for {@link getTimeZoneOffset}. */
export interface TimeZoneOffsetOptions {
  /** Unit of the returned offset. Default: "minutes". */
  unit?: TimeZoneOffsetUnit;
  /** "utc" is positive east of UTC; "native" matches Date#getTimezoneOffset(). Default: "utc". */
  direction?: TimeZoneOffsetDirection;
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
 * UTC instant for 00:00:00.000 of `date`'s civil calendar day in `timeZone`.
 * Handles midnight DST spring-forward gaps via `"compatible"` disambiguation.
 * @example startOfDayInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh").toISOString() // "2026-01-15T17:00:00.000Z"
 */
export function startOfDayInTimeZone(date: DateInput, timeZone: string): Date {
  const parts = utcToZonedParts(date, timeZone);
  return zonedTimeToUtc(
    { year: parts.year, month: parts.month, day: parts.day, hour: 0, minute: 0, second: 0, millisecond: 0 },
    timeZone,
    { disambiguation: "compatible" },
  );
}

/**
 * UTC instant for the final millisecond of `date`'s civil calendar day in `timeZone`
 * (1 ms before the start of the following civil day in `timeZone`), guaranteeing contiguous
 * non-overlapping day partitions across DST transitions.
 * @example endOfDayInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh").toISOString() // "2026-01-16T16:59:59.999Z"
 */
export function endOfDayInTimeZone(date: DateInput, timeZone: string): Date {
  const parts = utcToZonedParts(date, timeZone);
  if (parts.year === 9999 && parts.month === 12 && parts.day === 31) {
    return zonedTimeToUtc(
      { year: 9999, month: 12, day: 31, hour: 23, minute: 59, second: 59, millisecond: 999 },
      timeZone,
      { disambiguation: "later" },
    );
  }
  const nextUtc = new Date(utcMsFromParts(parts.year, parts.month, parts.day + 1, 0, 0, 0, 0));
  const nextStart = zonedTimeToUtc(
    {
      year: nextUtc.getUTCFullYear(),
      month: nextUtc.getUTCMonth() + 1,
      day: nextUtc.getUTCDate(),
      hour: 0,
      minute: 0,
      second: 0,
      millisecond: 0,
    },
    timeZone,
    { disambiguation: "compatible" },
  );
  return new Date(nextStart.getTime() - 1);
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
