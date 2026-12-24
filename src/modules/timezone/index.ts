/**
 * IANA timezone conversions with TC39 Temporal DST disambiguation (`earlier`/`later`/`compatible`/`reject`),
 * high-speed UTC and fixed-offset fast-paths, and timezone day boundaries.
 *
 * @module timezone
 */
export { hasErrorCode, getErrorCode, getErrorArgument } from "../../utils/errors";
export type { PreciseKitErrorCode } from "../../utils/errors";

export type {
  ZonedDateTimeParts,
  ZonedWallTimeParts,
  ZonedWallTimeInput,
  TimeZoneDisambiguation,
  ZonedTimeToUtcOptions,
  TimeZoneNameStyle,
  TimeZoneOffsetUnit,
  TimeZoneOffsetDirection,
  TimeZoneOffsetOptions,
} from "./types";

export {
  utcToZonedParts,
  isTimeZone,
  getTimeZoneOffset,
  getTimeZoneName,
  formatInTimeZone,
  toCalendarDateInTimeZone,
} from "./parts";

export {
  zonedTimeToUtc,
  startOfDayInTimeZone,
  endOfDayInTimeZone,
} from "./dst";
