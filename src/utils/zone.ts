import { describeValue } from "./validate";
import { codedTypeError, codedRangeError } from "./errors";
import { toValidDate } from "./date";
import type { DateInput } from "./date";

const ZONE_CACHE_LIMIT = 64;
const offsetFormatters = new Map<string, Intl.DateTimeFormat>();
let lastZoneKey: string | undefined;

const ZERO_OFFSET_ZONES = new Set([
  "utc",
  "etc/utc",
  "gmt",
  "etc/gmt",
  "etc/gmt+0",
  "etc/gmt-0",
  "etc/gmt0",
]);
const ETC_GMT_OFFSET_RE = /^etc\/gmt([+-])(1[0-4]|[1-9])$/;
const ISO_OFFSET_ZONE_RE = /^([+-])([01]\d|2[0-3])(?::?([0-5]\d))?$/;
const MAX_DATE_MS = 8.64e15;

/**
 * Returns fixed UTC offset in seconds (positive east of Greenwich) for canonical zero-DST zones,
 * or `undefined` when full `Intl.DateTimeFormat` evaluation is required.
 */
export const resolveFixedOffsetSeconds = (timeZone: string): number | undefined => {
  const key = timeZone.toLowerCase();
  if (ZERO_OFFSET_ZONES.has(key)) return 0;
  const etcMatch = ETC_GMT_OFFSET_RE.exec(key);
  if (etcMatch) {
    const sign = etcMatch[1];
    const hours = Number(etcMatch[2]);
    // IANA Etc/GMT uses POSIX inverted signs: Etc/GMT-14..Etc/GMT-1 are UTC+14..UTC+1; Etc/GMT+1..Etc/GMT+12 are UTC-1..UTC-12.
    if (sign === "+" && hours > 12) return undefined;
    return sign === "-" ? hours * 3600 : -hours * 3600;
  }
  const isoMatch = ISO_OFFSET_ZONE_RE.exec(key);
  if (isoMatch) {
    const sign = isoMatch[1] === "-" ? -1 : 1;
    const seconds = sign * (Number(isoMatch[2]) * 3600 + Number(isoMatch[3] ?? 0) * 60);
    return seconds === 0 ? 0 : seconds;
  }
  return undefined;
};

/** Throws a TypeError for a non-string and a RangeError for a zone the runtime does not know. */
export const getOffsetFormatter = (timeZone: unknown): Intl.DateTimeFormat => {
  if (typeof timeZone !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `timeZone must be a string, received ${describeValue(timeZone)}`);
  const key = timeZone.toLowerCase();
  const cached = offsetFormatters.get(key);
  if (cached !== undefined) {
    if (lastZoneKey !== key) {
      offsetFormatters.delete(key);
      offsetFormatters.set(key, cached);
      lastZoneKey = key;
    }
    return cached;
  }
  try {
    const formatter = new Intl.DateTimeFormat("en-US-u-ca-gregory-nu-latn", {
      timeZone,
      era: "short",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    offsetFormatters.set(key, formatter);
    lastZoneKey = key;
    if (offsetFormatters.size > ZONE_CACHE_LIMIT) {
      offsetFormatters.delete(offsetFormatters.keys().next().value as string);
    }
    return formatter;
  } catch {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `Invalid time zone: ${timeZone}`);
  }
};

export interface ExtractedZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  millisecond: number;
  offsetSeconds: number;
}

/** Compute UTC milliseconds for Gregorian components, handling years 0..99 without 1900 shift. */
export const utcMsFromParts = (
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  millisecond = 0,
): number => {
  if (year >= 100) return Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  const d = new Date(0);
  d.setUTCFullYear(year, month - 1, day);
  d.setUTCHours(hour, minute, second, millisecond);
  return d.getTime();
};

/** Extract wall-clock components and exact UTC offset (seconds east of Greenwich) without intermediate maps. */
export const extractZonedParts = (date: DateInput, timeZone: string): ExtractedZonedParts => {
  const instant = toValidDate(date);
  if (typeof timeZone !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `timeZone must be a string, received ${describeValue(timeZone)}`);
  }
  const fixedOffset = resolveFixedOffsetSeconds(timeZone);
  if (fixedOffset !== undefined) {
    const shiftedMs = instant.getTime() + fixedOffset * 1000;
    if (shiftedMs >= -MAX_DATE_MS && shiftedMs <= MAX_DATE_MS) {
      const shifted = fixedOffset === 0 ? instant : new Date(shiftedMs);
      return {
        year: shifted.getUTCFullYear(),
        month: shifted.getUTCMonth() + 1,
        day: shifted.getUTCDate(),
        hour: shifted.getUTCHours(),
        minute: shifted.getUTCMinutes(),
        second: shifted.getUTCSeconds(),
        millisecond: shifted.getUTCMilliseconds(),
        offsetSeconds: fixedOffset,
      };
    }
  }
  const parts = getOffsetFormatter(timeZone).formatToParts(instant);
  let era = "";
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (const part of parts) {
    switch (part.type) {
      case "era": era = part.value; break;
      case "year": year = Number(part.value); break;
      case "month": month = Number(part.value); break;
      case "day": day = Number(part.value); break;
      case "hour": hour = Number(part.value); break;
      case "minute": minute = Number(part.value); break;
      case "second": second = Number(part.value); break;
    }
  }
  if (era === "BC") year = 1 - year;
  if (hour === 24) hour = 0;
  const millisecond = instant.getUTCMilliseconds();
  const localAsUtc = utcMsFromParts(year, month, day, hour, minute, second, 0);
  const instantAtSecond = Math.floor(instant.getTime() / 1000) * 1000;
  const rawOffset = (localAsUtc - instantAtSecond) / 1000;
  const offsetSeconds = rawOffset === 0 ? 0 : rawOffset;
  return { year, month, day, hour, minute, second, millisecond, offsetSeconds };
};

/** UTC offset of `timeZone` at `date` in seconds, positive east of Greenwich. */
export const getOffsetSeconds = (date: DateInput, timeZone: string): number =>
  extractZonedParts(date, timeZone).offsetSeconds;

/** Accepts fixed offsets on every runtime, including those whose `Intl` does not know zones such as `"+05:30"`. */
export const assertTimeZone = (timeZone: unknown): void => {
  if (typeof timeZone !== "string" || resolveFixedOffsetSeconds(timeZone) === undefined) getOffsetFormatter(timeZone);
};
