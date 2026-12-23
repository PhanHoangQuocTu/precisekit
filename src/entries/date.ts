/**
 * Civil calendar dates (`YYYY-MM-DD`), business day calculations with custom holidays,
 * ISO 8601 date & duration parsing/formatting, and local date arithmetic.
 *
 * @module date
 */
export * from "../modules/date";
export * from "../modules/date/business";
export * from "../modules/date/iso-duration";
export { isValidDate, formatDate, formatRelativeTime } from "../modules/formatter/date-core";
export type {
  DateInput,
  FormatLocale,
  DateFnsLikeLocale,
  FormatDateOptions,
  RelativeTimeOptions,
} from "../modules/formatter/date-core";
export { hasErrorCode, getErrorCode, getErrorArgument } from "../utils/errors";
export type { PreciseKitErrorCode } from "../utils/errors";
