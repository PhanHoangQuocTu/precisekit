import { codedRangeError, codedTypeError } from "../../../utils/errors";
import { describeValue } from "../../../utils/validate";
import type { ParsedCron } from "./types";

const MAX_LENGTH = 1024;
const MAX_ITEMS = 256;
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const WEEKDAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];
/** Longest length of each month; February counts its leap day. */
const MONTH_LENGTHS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const expandMacro = (text: string): string | undefined => {
  switch (text.toLowerCase()) {
    case "@yearly":
    case "@annually": return "0 0 1 1 *";
    case "@monthly": return "0 0 1 * *";
    case "@weekly": return "0 0 * * 0";
    case "@daily":
    case "@midnight": return "0 0 * * *";
    case "@hourly": return "0 * * * *";
    default: return undefined;
  }
};

interface Field {
  name: string;
  min: number;
  max: number;
  names?: readonly string[];
}

const FIELDS: readonly Field[] = [
  { name: "minute", min: 0, max: 59 },
  { name: "hour", min: 0, max: 23 },
  { name: "day-of-month", min: 1, max: 31 },
  { name: "month", min: 1, max: 12, names: MONTHS },
  { name: "day-of-week", min: 0, max: 7, names: WEEKDAYS },
];

const invalid = (message: string) => codedTypeError("ERR_INVALID_FORMAT", `Invalid Cron expression: ${message}`);

const parseValue = (text: string, field: Field): number => {
  const index = field.names?.indexOf(text.toUpperCase()) ?? -1;
  const value = index >= 0 ? index + field.min : /^\d{1,2}$/.test(text) ? Number(text) : -1;
  if (value < field.min || value > field.max) {
    throw invalid(`${field.name} has an unsupported value ${describeValue(text)}`);
  }
  return value;
};

const parseItem = (item: string, field: Field, values: Set<number>): void => {
  const [range = "", stepText, ...extra] = item.split("/");
  const isWildcard = range === "*";
  const bounds = range.split("-");
  if (extra.length > 0 || bounds.length > 2 || range === "") throw invalid(`${field.name} has a malformed item ${describeValue(item)}`);
  let step = 1;
  if (stepText !== undefined) {
    if (!isWildcard && bounds.length !== 2) throw invalid(`${field.name} needs "*" or a range before "/"`);
    step = /^\d{1,2}$/.test(stepText) ? Number(stepText) : 0;
    if (step < 1 || step > field.max) throw invalid(`${field.name} has an unsupported step ${describeValue(stepText)}`);
  }
  const start = isWildcard ? field.min : parseValue(bounds[0]!, field);
  // Weekday 7 is only another spelling of Sunday, so a wildcard must not count it twice.
  const end = isWildcard ? (field.max === 7 ? 6 : field.max) : bounds.length === 2 ? parseValue(bounds[1]!, field) : start;
  if (start > end) throw invalid(`${field.name} has a reversed range ${describeValue(item)}`);
  for (let value = start; value <= end; value += step) values.add(field.max === 7 ? value % 7 : value);
};

/**
 * Parses a five-field Unix Cron expression: minute, hour, day of month, month, day of week.
 *
 * Supports `*`, lists, inclusive ranges, steps after `*` or a range, `JAN`–`DEC` and `SUN`–`SAT` in any letter case, `0` or `7`
 * for Sunday, and the macros `@yearly`, `@annually`, `@monthly`, `@weekly`, `@daily`, `@midnight` and `@hourly`. Seconds and year
 * fields, `@reboot` and the Quartz characters `L`, `W`, `#` and `?` are rejected.
 *
 * As in Vixie cron, a day field that starts with `*` (including `*` with a step) is unrestricted. If both day fields are
 * restricted, a day matching either one matches; otherwise a day must match both.
 * @throws TypeError `ERR_INVALID_FORMAT` for syntax; RangeError `ERR_OUT_OF_RANGE` above 1,024 characters or 256 list items;
 * RangeError `ERR_INVALID_ARG_VALUE` for dates that never exist, such as 31 February.
 * @example parseCron("0 9 * * MON-FRI").daysOfWeek // [1, 2, 3, 4, 5]
 */
export function parseCron(expression: string): ParsedCron {
  if (typeof expression !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `expression must be a string, received ${describeValue(expression)}`);
  }
  if (expression.length > MAX_LENGTH) throw codedRangeError("ERR_OUT_OF_RANGE", `expression must be at most ${MAX_LENGTH} characters long`);
  const source = expression.trim();
  const text = source.startsWith("@") ? expandMacro(source) : source;
  if (text === undefined) throw invalid(`unsupported macro ${describeValue(source)}`);
  const parts = text.split(/[ \t]+/);
  if (parts.length !== FIELDS.length) throw invalid(`expected 5 fields, received ${text === "" ? 0 : parts.length}`);
  let items = 0;
  const [minutes, hours, daysOfMonth, months, daysOfWeek] = parts.map((part, index) => {
    const values = new Set<number>();
    const list = part.split(",");
    items += list.length;
    if (items > MAX_ITEMS) throw codedRangeError("ERR_OUT_OF_RANGE", `expression must have at most ${MAX_ITEMS} list items`);
    for (const item of list) parseItem(item, FIELDS[index]!, values);
    return Object.freeze([...values].sort((a, b) => a - b));
  }) as [readonly number[], readonly number[], readonly number[], readonly number[], readonly number[]];
  const dayOfMonthRestricted = !parts[2]!.startsWith("*");
  const dayOfWeekRestricted = !parts[4]!.startsWith("*");
  // Every date, including 29 February, falls on every weekday within the 400-year Gregorian cycle, so when both day fields must
  // match, only the month lengths can make the expression impossible. When either may match, some weekday always exists.
  if (!(dayOfMonthRestricted && dayOfWeekRestricted) && !months.some((month) => daysOfMonth[0]! <= MONTH_LENGTHS[month - 1]!)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "expression must allow at least one existing calendar date");
  }
  return Object.freeze({
    expression: source, minutes, hours, daysOfMonth, months, daysOfWeek, dayOfMonthRestricted, dayOfWeekRestricted,
  });
}

/**
 * True when {@link parseCron} accepts `expression`. Never throws.
 * @example isValidCron("0 0 31 2 *") // false: 31 February never exists
 */
export function isValidCron(expression: unknown): expression is string {
  try {
    parseCron(expression as string);
    return true;
  } catch {
    return false;
  }
}

/**
 * Parsed fields for either accepted input. A `ParsedCron` is parsed again from its text: hand-made objects then cannot bypass
 * validation, and objects from another loaded copy of the package keep working.
 */
export function resolveCron(cron: string | ParsedCron): ParsedCron {
  if (typeof cron === "string") return parseCron(cron);
  if (typeof cron !== "object" || cron === null || typeof cron.expression !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `cron must be an expression string or the result of parseCron, received ${describeValue(cron)}`);
  }
  return parseCron(cron.expression);
}
