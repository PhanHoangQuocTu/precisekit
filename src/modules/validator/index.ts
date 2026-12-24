/**
 * Strict, non-throwing runtime type guards and format validators (`isEmail`, `isUrl`,
 * `isUuid`, `isValidLuhn`, and primitive guards).
 *
 * @module validator
 */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/u;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-([1-8])[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export { isNil, isDefined, isString, isNumber, isBoolean, isFunction, isPromiseLike } from "./guards";

/**
 * Pragmatic syntax check (local@domain.tld, max 254 chars), not full RFC 5322.
 * It cannot tell whether a mailbox exists; confirm by sending a message.
 */
export function isEmail(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 254) return false;
  if (!EMAIL_PATTERN.test(value)) return false;
  const atIndex = value.indexOf("@");
  if (atIndex <= 0) return false;
  const local = value.slice(0, atIndex);
  const domain = value.slice(atIndex + 1);
  return (
    local.length <= 64 &&
    !local.startsWith(".") && !local.endsWith(".") && !local.includes("..") &&
    !domain.startsWith(".") && !domain.startsWith("-") && !domain.includes("..")
  );
}

/** Options controlling accepted URL protocols in {@link isUrl}. */
export interface IsUrlOptions {
  /** Accepted protocols including the colon. Default: ["http:", "https:"]. */
  protocols?: string[];
}

/** True when `value` parses as an absolute URL with an allowed protocol. */
export function isUrl(value: unknown, options: IsUrlOptions = {}): value is string {
  if (typeof value !== "string" || value.trim() !== value || value === "") return false;
  if (!options || typeof options !== "object" || Array.isArray(options)) return false;
  const { protocols = ["http:", "https:"] } = options;
  if (!Array.isArray(protocols)) return false;
  try {
    const url = new URL(value);
    return protocols.includes(url.protocol) && (url.hostname !== "" || url.protocol === "file:");
  } catch {
    return false;
  }
}

/** True for an RFC 4122/9562 UUID string (versions 1-8), case-insensitive. */
export function isUuid(value: unknown, version?: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8): value is string {
  if (typeof value !== "string") return false;
  const match = UUID_PATTERN.exec(value);
  return match !== null && (version === undefined || Number(match[1]) === version);
}

/**
 * Non-throwing, linear-time Luhn checksum validator (payment cards, IMEI, numeric IDs).
 * Accepts ASCII digits optionally separated by spaces or hyphens (2 through 64 digits total).
 * @example isValidLuhn("4532-0151-1283-0366") // true
 */
export function isValidLuhn(value: unknown): boolean {
  if (typeof value !== "string" || value.length < 2 || value.length > 128) return false;
  const digits: number[] = [];
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code >= 48 && code <= 57) {
      digits.push(code - 48);
      if (digits.length > 64) return false;
    } else if (code !== 32 && code !== 45) {
      return false;
    }
  }
  if (digits.length < 2) return false;
  let sum = 0;
  let doubleNext = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = digits[i]!;
    if (doubleNext) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    doubleNext = !doubleNext;
  }
  return sum % 10 === 0;
}
