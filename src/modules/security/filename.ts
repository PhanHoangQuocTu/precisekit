import { codedRangeError, codedTypeError } from "../../utils/errors";
import { assertInteger, describeValue } from "../../utils/validate";

const CONTROL_AND_BIDI = /[\u0000-\u001F\u007F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CONTROL_AND_BIDI_CHECK = /[\u0000-\u001F\u007F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
const FORBIDDEN_FILENAME_CHARS = /[<>:"/\\|?*]/g;
const FORBIDDEN_FILENAME_CHECK = /[<>:"/\\|?*]/;
const WINDOWS_RESERVED_NAME = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;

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

export interface SanitizeFilenameOptions {
  /** Replacement text for forbidden characters (`<>:"/\\|?*`). Default: `"_"`. */
  replacement?: string;
  /** Fallback name when sanitization yields an empty string. Default: `"file"`. */
  fallback?: string;
  /** Maximum length in Unicode code points (preserving extension when possible). Default: 255. */
  maxLength?: number;
}

/**
 * Sanitizes an untrusted filename for cross-platform storage: removes ASCII control and Unicode
 * bidi spoofing characters, replaces path separators and forbidden characters, trims edge dots/spaces,
 * neutralizes Windows reserved device names (`CON`, `NUL`, `COM1`...), and caps length.
 * @example sanitizeFilename("../invoice\u202E.pdf") // "_invoice.pdf"
 */
export function sanitizeFilename(filename: string, options: SanitizeFilenameOptions = {}): string {
  if (typeof filename !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `filename must be a string, received ${describeValue(filename)}`);
  }
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { replacement = "_", fallback = "file", maxLength = 255 } = options;
  if (typeof replacement !== "string" || CONTROL_AND_BIDI_CHECK.test(replacement) || FORBIDDEN_FILENAME_CHECK.test(replacement)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.replacement must be a safe string, received ${describeValue(replacement)}`);
  }
  if (typeof fallback !== "string" || fallback.trim().length === 0 || CONTROL_AND_BIDI_CHECK.test(fallback) || FORBIDDEN_FILENAME_CHECK.test(fallback)) {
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
    cleaned = `${replacement || "_"}${cleaned}`;
  }

  const chars = Array.from(cleaned);
  if (chars.length <= maxLength) return cleaned;

  const lastDot = cleaned.lastIndexOf(".");
  if (lastDot > 0 && lastDot < cleaned.length - 1) {
    const extChars = Array.from(cleaned.slice(lastDot));
    if (extChars.length < maxLength) {
      const stem = trimTrailingDotsAndSpaces(
        Array.from(cleaned.slice(0, lastDot))
          .slice(0, maxLength - extChars.length)
          .join(""),
      );
      if (stem.length > 0) return `${stem}${extChars.join("")}`;
    }
  }
  return trimTrailingDotsAndSpaces(chars.slice(0, maxLength).join("")) || Array.from(fallback).slice(0, maxLength).join("");
}

/**
 * Pure, filesystem-free check that `path` is a clean relative POSIX-style path with no traversal (`..`, `.`),
 * no leading/trailing/empty slashes, no backslashes, no Windows drive prefix, and no control or bidi characters.
 * Never throws; non-strings return `false`.
 * @example isSafeRelativePath("uploads/2026/report.pdf") // true
 */
export function isSafeRelativePath(path: unknown): path is string {
  if (typeof path !== "string" || path.length === 0) return false;
  if (CONTROL_AND_BIDI_CHECK.test(path)) return false;
  if (path.includes("\\") || path.startsWith("/") || path.endsWith("/")) return false;
  if (/^[A-Za-z]:/.test(path)) return false;
  const segments = path.split("/");
  for (const segment of segments) {
    if (segment.length === 0 || segment === "." || segment === "..") return false;
  }
  return true;
}
