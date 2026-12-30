import { codedRangeError, codedTypeError } from "../../utils/errors";
import { utf8ByteLength } from "../../utils/utf8";
import { assertInteger, assertString, describeValue } from "../../utils/validate";

const CONTROL_AND_BIDI = /[\u0000-\u001F\u007F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CONTROL_AND_BIDI_CHECK = /[\u0000-\u001F\u007F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
const FORBIDDEN_FILENAME_CHARS = /[<>:"/\\|?*]/g;
const FORBIDDEN_FILENAME_CHECK = /[<>:"/\\|?*]/;
const WINDOWS_RESERVED_NAME = /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])\s*(?:\.|$)/i;

/** Linear-time O(n) helper matching ECMAScript `[\s.]` without polynomial regex backtracking. */
const isEdgeDotOrSpace = (ch: string): boolean => ch === "." || ch.trim().length === 0;

const trimEdgeDotsAndSpaces = (value: string): string => {
  let start = 0;
  let end = value.length;
  while (start < end && isEdgeDotOrSpace(value[start]!)) start++;
  while (end > start && isEdgeDotOrSpace(value[end - 1]!)) end--;
  return start === 0 && end === value.length ? value : value.slice(start, end);
};

const trimTrailingDotsAndSpaces = (value: string): string => {
  let end = value.length;
  while (end > 0 && isEdgeDotOrSpace(value[end - 1]!)) end--;
  return end === value.length ? value : value.slice(0, end);
};

const takeCharacters = (text: string, maxLength: number, maxBytes: number): string => {
  let result = "";
  let count = 0;
  let bytes = 0;
  for (const character of text) {
    bytes += utf8ByteLength(character);
    if (++count > maxLength || bytes > maxBytes) break;
    result += character;
  }
  return result;
};

/** Shortens a cleaned name to both limits, keeping the extension when a non-empty stem still fits. */
const truncateFilename = (name: string, maxLength: number, maxBytes: number): string => {
  if (name.length <= maxLength && (maxBytes === Infinity || name.length * 3 <= maxBytes || utf8ByteLength(name) <= maxBytes)) {
    return name;
  }
  const whole = takeCharacters(name, maxLength, maxBytes);
  if (whole === name) return name;
  const lastDot = name.lastIndexOf(".");
  if (lastDot > 0 && lastDot < name.length - 1) {
    const extension = name.slice(lastDot);
    const stem = trimTrailingDotsAndSpaces(
      takeCharacters(name.slice(0, lastDot), maxLength - Array.from(extension).length, maxBytes - utf8ByteLength(extension)),
    );
    if (stem.length > 0) return `${stem}${extension}`;
  }
  return trimTrailingDotsAndSpaces(whole) || "_";
};

export interface SanitizeFilenameOptions {
  /** Replacement text for forbidden characters (`<>:"/\\|?*`). Default: `"_"`. */
  replacement?: string;
  /** Fallback name when sanitization yields an empty string (must not be only dots/spaces). Default: `"file"`. */
  fallback?: string;
  /** Maximum length in Unicode code points (preserving extension when possible). Default: 255 (also capped at 255 UTF-8 bytes when omitted). */
  maxLength?: number;
}

/**
 * Sanitizes an untrusted filename for cross-platform storage: removes ASCII control and Unicode
 * bidi spoofing characters, replaces path separators and forbidden characters, trims edge dots/spaces,
 * neutralizes Windows reserved device names (`CON`, `NUL`, `COM1`–`COM9`, `COM¹`–`COM³`, `LPT¹`–`LPT³`,
 * `CONIN$`, `CONOUT$`) both before and after truncation, and caps length (also enforcing a 255-byte
 * UTF-8 ceiling when `options.maxLength` is omitted).
 * @example sanitizeFilename("../invoice\u202E.pdf") // "_invoice.pdf"
 */
export function sanitizeFilename(filename: string, options: SanitizeFilenameOptions = {}): string {
  assertString(filename, "filename");
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { replacement = "_", fallback = "file", maxLength = 255 } = options;
  if (typeof replacement !== "string" || CONTROL_AND_BIDI_CHECK.test(replacement) || FORBIDDEN_FILENAME_CHECK.test(replacement)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.replacement must be a safe string, received ${describeValue(replacement)}`);
  }
  if (typeof fallback !== "string" || trimEdgeDotsAndSpaces(fallback).length === 0 || CONTROL_AND_BIDI_CHECK.test(fallback) || FORBIDDEN_FILENAME_CHECK.test(fallback)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.fallback must be a non-empty safe filename, received ${describeValue(fallback)}`);
  }
  assertInteger(maxLength, "options.maxLength");
  if (maxLength < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxLength must be a positive integer, received ${describeValue(maxLength)}`);
  }

  let cleaned = trimEdgeDotsAndSpaces(
    filename
      .replace(CONTROL_AND_BIDI, "")
      .replace(FORBIDDEN_FILENAME_CHARS, replacement)
      .replace(/\s+/g, " "),
  );

  if (cleaned.length === 0) cleaned = fallback;
  if (WINDOWS_RESERVED_NAME.test(cleaned)) {
    cleaned = `${trimEdgeDotsAndSpaces(replacement) || "_"}${cleaned}`;
  }

  // Without an explicit limit, also fit the 255-byte name limit of common POSIX file systems.
  const maxBytes = options.maxLength === undefined ? 255 : Infinity;
  const fitted = truncateFilename(cleaned, maxLength, maxBytes);
  if (!WINDOWS_RESERVED_NAME.test(fitted)) return fitted;
  const prefix = trimEdgeDotsAndSpaces(replacement) || "_";
  const neutralized = truncateFilename(`${prefix}${fitted}`, maxLength, maxBytes);
  return WINDOWS_RESERVED_NAME.test(neutralized) ? truncateFilename(`_${fitted}`, maxLength, maxBytes) : neutralized;
}

/**
 * Pure, filesystem-free check that `path` is a clean relative POSIX-style path with no traversal or
 * dot/space-only segments (`..`, `.`, `.. `, `...`), no leading/trailing/empty slashes, no backslashes,
 * no Windows drive prefix, and no control or bidi characters. Never throws; non-strings return `false`.
 *
 * Security boundaries: this function does NOT URL-decode inputs (`a/..%2f` is treated as a literal
 * segment name—decode untrusted paths exactly once before checking and use that same decoded value),
 * and it does NOT check Windows reserved device names or resolve filesystem symlinks.
 * @example isSafeRelativePath("uploads/2026/report.pdf") // true
 */
export function isSafeRelativePath(path: unknown): path is string {
  if (typeof path !== "string" || path.length === 0) return false;
  if (CONTROL_AND_BIDI_CHECK.test(path)) return false;
  if (path.includes("\\") || path.startsWith("/") || path.endsWith("/")) return false;
  if (/^[A-Za-z]:/.test(path)) return false;
  const segments = path.split("/");
  for (const segment of segments) {
    if (trimTrailingDotsAndSpaces(segment).length === 0) return false;
  }
  return true;
}
