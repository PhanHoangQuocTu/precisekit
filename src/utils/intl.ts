import { getNumberFormat } from "./intl-cache";
import { NumericRangeError } from "./errors";
import { ExactDecimal, invalidNumber, toDecimal } from "./numeric";
import type { NumericInput } from "./numeric";

let exactStrings: boolean | undefined;
/** Intl.NumberFormat v3 (Node 20+, current browsers) formats decimal strings without going through a double. */
const supportsExactStrings = (): boolean =>
  (exactStrings ??=
    (() => {
      try {
        return (
          new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 }).format(
            "12345678901234567890" as unknown as number
          ) === "12,345,678,901,234,567,890"
        );
      } catch {
        return false;
      }
    })());

export type IntlNumber = number | bigint | string;

/**
 * Validate a formatter input and return what `Intl.NumberFormat#format` should receive.
 * Strings and bigints keep every digit on runtimes with Intl.NumberFormat v3; older
 * runtimes only accept a string that survives conversion to a double unchanged.
 */
export const toIntlNumber = (value: unknown, name: string): IntlNumber => {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw invalidNumber(name, value);
    return value;
  }
  const decimal = toDecimal(value, name); // validates strings and bigints
  if (typeof value === "bigint" || supportsExactStrings()) return value as IntlNumber;
  const asNumber = Number(value);
  if (!Number.isFinite(asNumber) || !new ExactDecimal(asNumber).eq(decimal)) {
    throw new NumericRangeError(
      "ERR_PRECISION_LOSS",
      `${name} cannot be formatted exactly on this runtime (needs Intl.NumberFormat v3, Node 20+); received ${String(value).slice(0, 40)}`
    );
  }
  return asNumber;
};

/**
 * Fast path for already-validated canonical decimal strings (e.g. `money` minor-unit renders):
 * skips redundant `toDecimal` re-parsing on runtimes supporting `Intl.NumberFormat` v3.
 */
export const toCanonicalIntlNumber = (canonicalDecimal: string, name: string): IntlNumber => {
  if (supportsExactStrings()) return canonicalDecimal;
  return toIntlNumber(canonicalDecimal, name);
};

export type { NumericInput };

export { getNumberFormat };
