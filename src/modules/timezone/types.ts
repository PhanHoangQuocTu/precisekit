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
