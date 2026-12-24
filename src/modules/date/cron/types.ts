/** Normalized, deeply frozen five-field Cron expression returned by {@link parseCron}. */
export interface ParsedCron {
  /** The trimmed source text. Functions that accept a `ParsedCron` read only this field. */
  readonly expression: string;
  /** Matching minutes, ascending, 0–59. */
  readonly minutes: readonly number[];
  /** Matching hours, ascending, 0–23. */
  readonly hours: readonly number[];
  /** Matching days of the month, ascending, 1–31. */
  readonly daysOfMonth: readonly number[];
  /** Matching months, ascending, 1–12. */
  readonly months: readonly number[];
  /** Matching weekdays, ascending, 0 (Sunday) to 6 (Saturday). */
  readonly daysOfWeek: readonly number[];
  /** False when the day-of-month field starts with `*`. */
  readonly dayOfMonthRestricted: boolean;
  /** False when the day-of-week field starts with `*`. */
  readonly dayOfWeekRestricted: boolean;
}

/** Options for {@link matchesCron}. */
export interface MatchesCronOptions {
  /** Time zone whose wall clock the expression describes: an IANA name or a fixed offset. Default: `"UTC"`. */
  timeZone?: string;
}

/** Options for {@link nextCronDate} and {@link nextCronOccurrences}. */
export interface NextCronOptions extends MatchesCronOptions {
  /** Occurrences are strictly after this instant. Default: the current time. */
  from?: Date | number;
  /** Which instants to return for a wall-clock time that occurs twice when clocks go back. Default: `"both"`. */
  fold?: "both" | "earlier" | "later";
  /** Search horizon in years after `from`, 1 to 100, shared by the whole request. Default: 8. */
  maxYears?: number;
}
