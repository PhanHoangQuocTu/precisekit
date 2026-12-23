import { codedRangeError, codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";

/** Structured numeric components of an ISO 8601 duration (`±PnYnMnWnDTnHnMnS`). */
export interface IsoDurationParts {
  sign: 1 | -1;
  years: number;
  months: number;
  weeks: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
}

const DATE_UNIT_ORDER = ["Y", "M", "W", "D"] as const;
const TIME_UNIT_ORDER = ["H", "M", "S"] as const;

/**
 * Parses a strict ISO 8601 duration string (`±PnYnMnWnDTnHnMnS`) into structured numeric parts.
 * Supports fractional values (`.` or `,`) on the final component per ISO 8601 (for example `"PT1.5H"` or `"P1Y2M3DT4H5M6.5S"`).
 * Rejects empty `"P"` / `"PT"`, out-of-order units, or malformed text with `ERR_INVALID_FORMAT`.
 * @example parseIsoDuration("P1Y2M3DT4H5M6.5S")
 */
export function parseIsoDuration(input: string): IsoDurationParts {
  if (typeof input !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `input must be a string, received ${describeValue(input)}`);
  }
  if (input.length < 2) {
    throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration: ${describeValue(input)}`);
  }

  let i = 0;
  let sign: 1 | -1 = 1;
  if (input[0] === "-") {
    sign = -1;
    i = 1;
  } else if (input[0] === "+") {
    i = 1;
  }

  if (input[i] !== "P") {
    throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration: ${describeValue(input)}`);
  }
  i++;

  const result: IsoDurationParts = {
    sign,
    years: 0,
    months: 0,
    weeks: 0,
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
  };

  let inTime = false;
  let lastDateIndex = -1;
  let lastTimeIndex = -1;
  let componentCount = 0;
  let sawFraction = false;

  while (i < input.length) {
    if (input[i] === "T") {
      if (inTime || sawFraction) {
        throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration: ${describeValue(input)}`);
      }
      inTime = true;
      i++;
      if (i >= input.length) {
        throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration: ${describeValue(input)}`);
      }
      continue;
    }

    if (sawFraction) {
      throw codedTypeError("ERR_INVALID_FORMAT", `Only the final ISO 8601 duration unit may be fractional: ${describeValue(input)}`);
    }

    const numStart = i;
    let digitsBefore = 0;
    let digitsAfter = 0;
    let dotSeen = false;
    while (i < input.length) {
      const code = input.charCodeAt(i);
      if (code >= 48 && code <= 57) {
        if (dotSeen) digitsAfter++;
        else digitsBefore++;
        i++;
      } else if ((code === 46 || code === 44) && !dotSeen) {
        dotSeen = true;
        i++;
      } else {
        break;
      }
    }

    if (digitsBefore === 0 || (dotSeen && digitsAfter === 0) || i >= input.length) {
      throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration: ${describeValue(input)}`);
    }

    const rawNum = dotSeen ? input.slice(numStart, i).replace(",", ".") : input.slice(numStart, i);
    const value = Number(rawNum);
    if (!Number.isFinite(value)) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `ISO 8601 duration component out of finite range: ${describeValue(input)}`);
    }

    const unit = input[i]!;
    i++;
    componentCount++;
    if (dotSeen) sawFraction = true;

    if (!inTime) {
      const unitIndex = DATE_UNIT_ORDER.indexOf(unit as (typeof DATE_UNIT_ORDER)[number]);
      if (unitIndex < 0 || unitIndex <= lastDateIndex) {
        throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration date unit "${unit}": ${describeValue(input)}`);
      }
      lastDateIndex = unitIndex;
      if (unit === "Y") result.years = value;
      else if (unit === "M") result.months = value;
      else if (unit === "W") result.weeks = value;
      else result.days = value;
    } else {
      const unitIndex = TIME_UNIT_ORDER.indexOf(unit as (typeof TIME_UNIT_ORDER)[number]);
      if (unitIndex < 0 || unitIndex <= lastTimeIndex) {
        throw codedTypeError("ERR_INVALID_FORMAT", `Invalid ISO 8601 duration time unit "${unit}": ${describeValue(input)}`);
      }
      lastTimeIndex = unitIndex;
      if (unit === "H") result.hours = value;
      else if (unit === "M") result.minutes = value;
      else result.seconds = value;
    }
  }

  if (componentCount === 0) {
    throw codedTypeError("ERR_INVALID_FORMAT", `ISO 8601 duration must contain at least one unit: ${describeValue(input)}`);
  }

  return result;
}

const FORMAT_FIELDS: ReadonlyArray<readonly [keyof Omit<IsoDurationParts, "sign">, string, boolean]> = [
  ["years", "Y", false],
  ["months", "M", false],
  ["weeks", "W", false],
  ["days", "D", false],
  ["hours", "H", true],
  ["minutes", "M", true],
  ["seconds", "S", true],
];

/**
 * Formats structured duration components into a canonical ISO 8601 duration string.
 * All-zero components normalize to `"PT0S"`. Only the final non-zero component may be fractional.
 * @example formatIsoDuration({ hours: 1, minutes: 30 }) // "PT1H30M"
 */
export function formatIsoDuration(parts: Partial<IsoDurationParts>): string {
  if (!parts || typeof parts !== "object" || Array.isArray(parts)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `parts must be an object, received ${describeValue(parts)}`);
  }
  const sign = parts.sign ?? 1;
  if (sign !== 1 && sign !== -1) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `parts.sign must be 1 or -1, received ${describeValue(sign)}`);
  }

  const nonZero: Array<{ value: number; unit: string; isTime: boolean; key: string }> = [];
  for (const [key, unit, isTime] of FORMAT_FIELDS) {
    const raw = parts[key];
    if (raw === undefined) continue;
    if (typeof raw !== "number" || !Number.isFinite(raw)) {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `parts.${key} must be a finite number, received ${describeValue(raw)}`);
    }
    if (raw < 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `parts.${key} must be non-negative, received ${describeValue(raw)}`);
    }
    if (raw !== 0) {
      nonZero.push({ value: raw, unit, isTime, key });
    }
  }

  if (nonZero.length === 0) return "PT0S";

  for (let idx = 0; idx < nonZero.length - 1; idx++) {
    const entry = nonZero[idx]!;
    if (!Number.isInteger(entry.value)) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", `Only the final non-zero duration component may be fractional; parts.${entry.key} is ${entry.value}`);
    }
  }

  let datePart = "";
  let timePart = "";
  for (const entry of nonZero) {
    const token = `${entry.value}${entry.unit}`;
    if (entry.isTime) timePart += token;
    else datePart += token;
  }

  const prefix = sign === -1 ? "-P" : "P";
  return timePart.length > 0 ? `${prefix}${datePart}T${timePart}` : `${prefix}${datePart}`;
}
