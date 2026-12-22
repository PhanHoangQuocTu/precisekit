import { describeValue } from "./validate";
import { codedTypeError, codedRangeError } from "./errors";
import { toValidDate } from "./date";
import type { DateInput } from "./date";

const ZONE_CACHE_LIMIT = 64;
const offsetFormatters = new Map<string, Intl.DateTimeFormat>();
let lastZoneKey: string | undefined;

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
  const parts = getOffsetFormatter(timeZone).formatToParts(instant);
  let era = "";
  let year = 0;
  let month = 0;
  let day = 0;
  let hour = 0;
  let minute = 0;
  let second = 0;
  for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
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
