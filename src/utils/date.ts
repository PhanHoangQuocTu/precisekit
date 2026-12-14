import { describeValue } from "./validate";
import { codedTypeError, codedRangeError } from "./errors";
import { parseISO } from "./date-format";

export type DateInput = Date | string | number;

/** Converts supported date inputs without accepting invalid moments. */
export const toValidDate = (date: unknown): Date => {
  let dateObj: Date;
  if (date instanceof Date) dateObj = date;
  else if (typeof date === "number") dateObj = new Date(date);
  else if (typeof date === "string") {
    // parseISO reads date-only strings as local time, unlike new Date().
    const iso = parseISO(date);
    dateObj = Number.isNaN(iso.getTime()) ? new Date(date) : iso;
  } else {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `date must be a Date, string or number, received ${describeValue(date)}`);
  }
  if (Number.isNaN(dateObj.getTime())) throw codedRangeError("ERR_INVALID_ARG_VALUE", `Invalid date: ${String(date)}`);
  return dateObj;
};
