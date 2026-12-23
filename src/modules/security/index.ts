import { codedRangeError, codedTypeError } from "../../utils/errors";
import { assertArray, assertInteger, describeValue } from "../../utils/validate";
import { encodeUtf8, utf8ByteLength } from "../../utils/utf8";

/** Options controlling allowed origins and relative paths in {@link isSafeRedirectUrl}. */
export interface SafeRedirectOptions { allowedOrigins?: readonly string[]; allowRelative?: boolean }
/** Options controlling sensitive key matching and masking in {@link redactSensitiveFields}. */
export interface RedactionOptions {
  keys?: readonly string[];
  keyPatterns?: readonly RegExp[];
  caseSensitive?: boolean;
  replacement?: string;
  mask?: (value: unknown, key: string) => string;
}
/** Redaction can replace any matched field, including a numeric field, with a string. */
export type Redacted<T> = T extends Date ? Date : T extends readonly (infer U)[] ? (Redacted<U> | string)[] : T extends object ? { [K in keyof T]: Redacted<T[K]> | string } : T;
/** Options controlling query-parameter redaction in {@link sanitizeUrlForLogging}. */
export interface UrlLoggingOptions { sensitiveQueryKeys?: readonly string[]; caseSensitive?: boolean; replacement?: string; preserveFragment?: boolean }

/**
 * Accept a single-slash root-relative path (default) or HTTP(S) URL whose
 * exact parsed origin is allowlisted. Reject credentials, controls, backslashes,
 * protocol-relative targets, malformed Unicode/percent encoding and encoded
 * redirect delimiters. Encoding validation never rewrites the target. Not SSRF protection.
 * @example isSafeRedirectUrl("/dashboard", { allowedOrigins: ["https://example.com"] })
 * @param value Redirect target to validate.
 * @param options Exact origin allowlist and relative-path policy.
 * @returns Whether the target meets the configured policy.
 * @throws No parsing or option inspection exceptions escape.
 */
export function isSafeRedirectUrl(value: string, options: SafeRedirectOptions = {}): boolean {
  try {
  if (!options || typeof options !== "object" || (options.allowRelative !== undefined && typeof options.allowRelative !== "boolean") || (options.allowedOrigins !== undefined && (!Array.isArray(options.allowedOrigins) || !options.allowedOrigins.every(origin => typeof origin === "string")))) return false;
  if (typeof value !== "string" || !value || /[\s\\\u0000-\u001f\u007f]/u.test(value) || /%(?:0[0-9a-f]|1[0-9a-f]|7f|2f|5c|25)/i.test(value)) return false;
  // Validate raw UTF-16 and one layer of percent-encoded UTF-8 without using
  // the decoded value as a redirect or recursively interpreting its contents.
  encodeURI(value);
  decodeURIComponent(value);
  if (value.startsWith("/")) return options.allowRelative !== false && !value.startsWith("//");
  if (!/^https?:\/\//i.test(value)) return false;
  try {
    const target = new URL(value);
    if (target.username || target.password) return false;
    return (options.allowedOrigins ?? []).some(origin => {
      const allowed = new URL(origin);
      return !allowed.username && !allowed.password && allowed.pathname === "/" && !allowed.search && !allowed.hash && (allowed.protocol === "https:" || allowed.protocol === "http:") && allowed.origin === target.origin;
    });
  } catch { return false; }
  } catch { return false; }
}

/**
 * Return the input when safe, otherwise fallback.
 * @param value Untrusted redirect candidate.
 * @param options Redirect policy and required fallback, validated first.
 * @returns The validated candidate or fallback.
 * @throws TypeError for invalid fallback or malformed options.
 * @example getSafeRedirectTarget("//evil.example", { fallback: "/" })
 */
export function getSafeRedirectTarget(value: unknown, options: SafeRedirectOptions & { fallback: string }): string {
  try {
    const fallback = options.fallback;
    if (!isSafeRedirectUrl(fallback, options)) throw new TypeError();
    return typeof value === "string" && isSafeRedirectUrl(value, options) ? value : fallback;
  } catch { throw codedTypeError("ERR_INVALID_ARG_TYPE", "Invalid redirect fallback: fallback must itself be a safe redirect target under the given options"); }
}

/**
 * Clone own data properties of plain objects/arrays and Dates, redacting keys
 * case-insensitively by default. Preserve cycles without retaining references.
 * Accessors and unsupported objects throw a fixed error without input contents.
 * @example redactSensitiveFields({ password: "secret" }, { keys: ["password"] })
 * @param value Plain structured data; cycles, arrays and Dates are supported.
 * @param options Sensitive keys, case policy and optional replacement string.
 * @returns A detached copy whose matched fields contain the replacement.
 * @throws TypeError with a fixed message for unsupported data or invalid options.
 */
export function redactSensitiveFields<T>(value: T, options: RedactionOptions): Redacted<T> {
  try {
  if (
    !options ||
    typeof options !== "object" ||
    (options.keys === undefined && options.keyPatterns === undefined) ||
    (options.keys !== undefined && (!Array.isArray(options.keys) || !options.keys.every(key => typeof key === "string"))) ||
    (options.keyPatterns !== undefined && (!Array.isArray(options.keyPatterns) || !options.keyPatterns.every(pattern => pattern instanceof RegExp))) ||
    (options.replacement !== undefined && typeof options.replacement !== "string") ||
    (options.caseSensitive !== undefined && typeof options.caseSensitive !== "boolean") ||
    (options.mask !== undefined && typeof options.mask !== "function")
  ) throw new TypeError();
  const seen = new WeakMap<object, object>();
  const keys = new Set((options.keys ?? []).map(key => options.caseSensitive ? key : key.toLowerCase()));
  const patterns = (options.keyPatterns ?? []).map(pattern => new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, "")));
  const replacement = options.replacement ?? "[REDACTED]";
  const mask = options.mask;
  const clone = (node: unknown): unknown => {
    if (typeof node === "function" || typeof node === "symbol") throw new TypeError();
    if (node === null || typeof node !== "object") return node;
    const cached = seen.get(node);
    if (cached) return cached;
    const prototype = Object.getPrototypeOf(node);
    if (prototype === Date.prototype) {
      if (Reflect.ownKeys(node).length) throw new TypeError();
      const copy = new Date(Date.prototype.getTime.call(node));
      seen.set(node, copy);
      return copy;
    }
    if (Array.isArray(node) ? prototype !== Array.prototype : prototype !== Object.prototype && prototype !== null) throw new TypeError();
    const output: object = Array.isArray(node) ? [] : Object.create(prototype);
    seen.set(node, output);
    for (const key of Reflect.ownKeys(node)) {
      const descriptor = Object.getOwnPropertyDescriptor(node, key);
      if (!descriptor || !("value" in descriptor)) throw new TypeError();
      const matches = typeof key === "string" && (
        keys.has(options.caseSensitive ? key : key.toLowerCase()) ||
        patterns.some(pattern => pattern.test(key))
      );
      let nextValue: unknown;
      if (matches) {
        if (mask) {
          const masked = mask(descriptor.value, key);
          if (typeof masked !== "string") throw new TypeError();
          nextValue = masked;
        } else {
          nextValue = replacement;
        }
      } else {
        nextValue = clone(descriptor.value);
      }
      Object.defineProperty(output, key, { ...descriptor, value: nextValue });
    }
    return output;
  };
  return clone(value) as Redacted<T>;
  }
  catch { throw codedTypeError("ERR_INVALID_ARG_TYPE", "Unsupported value for redaction: input, replacement and mask output must be plain data, arrays, Dates or primitives"); }
}

/**
 * Remove credentials and, by default, fragments; replace every sensitive query
 * value (case-insensitive). WHATWG URL canonicalizes encoding. Malformed or
 * non-HTTP(S) URLs return "[INVALID_URL]", never the original input.
 * @param value Absolute HTTP(S) URL.
 * @param options Query redaction and fragment-retention policies.
 * @returns Canonical URL or the fixed invalid marker.
 * @throws No parsing or option inspection exceptions escape.
 * @example sanitizeUrlForLogging("https://example.com/?token=secret")
 */
export function sanitizeUrlForLogging(value: string, options: UrlLoggingOptions = {}): string {
  try {
    if (!options || typeof options !== "object" || (options.sensitiveQueryKeys !== undefined && (!Array.isArray(options.sensitiveQueryKeys) || !options.sensitiveQueryKeys.every(key => typeof key === "string"))) || (options.replacement !== undefined && typeof options.replacement !== "string") || (options.caseSensitive !== undefined && typeof options.caseSensitive !== "boolean") || (options.preserveFragment !== undefined && typeof options.preserveFragment !== "boolean")) return "[INVALID_URL]";
    if (typeof value !== "string") return "[INVALID_URL]";
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") return "[INVALID_URL]";
    url.username = ""; url.password = "";
    if (!options.preserveFragment) url.hash = "";
    const keys = new Set((options.sensitiveQueryKeys ?? ["token", "password", "secret", "api_key", "access_token", "authorization"]).map(key => options.caseSensitive ? key : key.toLowerCase()));
    const params = new URLSearchParams();
    url.searchParams.forEach((entry, key) => params.append(key, keys.has(options.caseSensitive ? key : key.toLowerCase()) ? options.replacement ?? "[REDACTED]" : entry));
    url.search = params.toString();
    return url.href;
  } catch { return "[INVALID_URL]"; }
}

/**
 * Runtime-neutral constant-time comparison for two strings (UTF-8 encoded) or two `Uint8Array` buffers.
 * Avoids short-circuiting on the first differing byte; throws `TypeError` on invalid or mismatched input types.
 * @param a First secret string or byte buffer.
 * @param b Second secret string or byte buffer (must match `a`'s type).
 * @returns True if both inputs have identical byte contents.
 * @throws {TypeError} If arguments are not both strings or both Uint8Arrays.
 * @example constantTimeEqual("sig_abc", "sig_abc") // true
 */
export function constantTimeEqual(a: string | Uint8Array, b: string | Uint8Array): boolean {
  let left: Uint8Array;
  let right: Uint8Array;
  if (typeof a === "string" && typeof b === "string") {
    left = encodeUtf8(a);
    right = encodeUtf8(b);
  } else if (a instanceof Uint8Array && b instanceof Uint8Array) {
    left = a;
    right = b;
  } else {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", "constantTimeEqual requires two strings or two Uint8Arrays");
  }
  const maxLength = Math.max(left.length, right.length);
  let diff = left.length ^ right.length;
  for (let i = 0; i < maxLength; i++) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}

const CONTROL_AND_BIDI = /[\u0000-\u001F\u007F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const CONTROL_AND_BIDI_CHECK = /[\u0000-\u001F\u007F\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/;
const FORBIDDEN_FILENAME_CHARS = /[<>:"/\\|?*]/g;
const FORBIDDEN_FILENAME_CHECK = /[<>:"/\\|?*]/;
const WINDOWS_RESERVED_NAME = /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i;
const FORMULA_TRIGGER = /^[\s\uFEFF]*[=+\-@\t\r]/;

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

export interface CsvOptions {
  /** Single-character field delimiter (cannot be `"`, `\r`, or `\n`). Default: `","`. */
  delimiter?: string;
  /** Neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) on string cells. Default: `true`. */
  protectFormulas?: boolean;
}

const resolveCsvOptions = (options: CsvOptions): { delimiter: string; protectFormulas: boolean } => {
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { delimiter = ",", protectFormulas = true } = options;
  if (typeof delimiter !== "string" || delimiter.length !== 1 || delimiter === '"' || delimiter === "\r" || delimiter === "\n") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.delimiter must be a single character other than quote or newline, received ${describeValue(delimiter)}`);
  }
  if (typeof protectFormulas !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.protectFormulas must be a boolean, received ${describeValue(protectFormulas)}`);
  }
  return { delimiter, protectFormulas };
};

/**
 * Escapes a single CSV cell per RFC 4180 and neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`, tab, CR)
 * on string values by prefixing a single quote (`'`). Finite JS `number` and `bigint` values stay numeric literals.
 * @example escapeCsvCell("=CMD|' /C calc'!A0") // "'=CMD|' /C calc'!A0"
 */
export function escapeCsvCell(value: unknown, options: CsvOptions = {}): string {
  const { delimiter, protectFormulas } = resolveCsvOptions(options);
  if (value === null || value === undefined) return "";

  let text: string;
  let isStringLike = false;
  if (typeof value === "string") {
    text = value;
    isStringLike = true;
  } else if (typeof value === "number" || typeof value === "bigint" || typeof value === "boolean") {
    text = String(value);
  } else if (value instanceof Date) {
    text = Number.isNaN(value.getTime()) ? "" : value.toISOString();
  } else {
    text = String(value);
    isStringLike = true;
  }

  if (protectFormulas && isStringLike && FORMULA_TRIGGER.test(text)) {
    text = `'${text}`;
  }

  if (text.includes(delimiter) || text.includes('"') || text.includes("\n") || text.includes("\r")) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Formats an array of values into a single RFC 4180 CSV row with formula-injection protection enabled by default.
 * @example formatCsvRow(["Alice", -42.5, "=SUM(A1)"]) // "Alice,-42.5,'=SUM(A1)"
 */
export function formatCsvRow(values: readonly unknown[], options: CsvOptions = {}): string {
  assertArray(values, "values");
  const resolved = resolveCsvOptions(options);
  return values.map((cell) => escapeCsvCell(cell, resolved)).join(resolved.delimiter);
}

/** Options for {@link parseCsv}. */
export interface ParseCsvOptions {
  /** Single-character field delimiter. Defaults to `","`. */
  delimiter?: string;
  /** When `true`, uses the first row as keys and returns plain objects safely via `Object.defineProperty`. Defaults to `false`. */
  headers?: boolean;
  /** Strips a leading UTF-8 BOM (`\uFEFF`) if present. Defaults to `true`. */
  stripBom?: boolean;
  /** Skips unquoted blank lines. Defaults to `false`. */
  skipEmptyLines?: boolean;
  /** Maximum UTF-8 byte length accepted (DoS guard). Defaults to `1_048_576` (1 MiB). */
  maxBytes?: number;
  /** Maximum number of parsed rows accepted (including header row). Defaults to `100_000`. */
  maxRows?: number;
}

const DEFAULT_CSV_MAX_BYTES = 1_048_576;
const DEFAULT_CSV_MAX_ROWS = 100_000;

/**
 * Parses an RFC 4180 CSV string in a single O(n) pass with bounded memory/row DoS guards
 * and prototype-pollution-safe header object mapping.
 * @example parseCsv("name,amount\nAlice,10.50", { headers: true }) // [{ name: "Alice", amount: "10.50" }]
 */
export function parseCsv(input: string, options: ParseCsvOptions & { headers: true }): Record<string, string>[];
export function parseCsv(input: string, options?: ParseCsvOptions & { headers?: false }): string[][];
export function parseCsv(input: string, options?: ParseCsvOptions): string[][] | Record<string, string>[];
export function parseCsv(input: string, options: ParseCsvOptions = {}): string[][] | Record<string, string>[] {
  if (typeof input !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `input must be a string, received ${describeValue(input)}`);
  }
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }

  const {
    delimiter = ",",
    headers = false,
    stripBom = true,
    skipEmptyLines = false,
    maxBytes = DEFAULT_CSV_MAX_BYTES,
    maxRows = DEFAULT_CSV_MAX_ROWS,
  } = options;

  if (typeof delimiter !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.delimiter must be a string, received ${describeValue(delimiter)}`);
  }
  if (delimiter.length !== 1 || delimiter === "\n" || delimiter === "\r" || delimiter === '"') {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.delimiter must be a single non-quote, non-newline character, received ${describeValue(delimiter)}`);
  }
  if (typeof headers !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.headers must be a boolean, received ${describeValue(headers)}`);
  }
  if (typeof stripBom !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.stripBom must be a boolean, received ${describeValue(stripBom)}`);
  }
  if (typeof skipEmptyLines !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.skipEmptyLines must be a boolean, received ${describeValue(skipEmptyLines)}`);
  }
  assertInteger(maxBytes, "options.maxBytes");
  if (maxBytes < 1 || maxBytes > Number.MAX_SAFE_INTEGER) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxBytes must be between 1 and ${Number.MAX_SAFE_INTEGER}, received ${describeValue(maxBytes)}`);
  }
  assertInteger(maxRows, "options.maxRows");
  if (maxRows < 1 || maxRows > Number.MAX_SAFE_INTEGER) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxRows must be between 1 and ${Number.MAX_SAFE_INTEGER}, received ${describeValue(maxRows)}`);
  }

  const byteLength = utf8ByteLength(input);
  if (byteLength > maxBytes) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `input exceeds options.maxBytes (${byteLength} > ${maxBytes})`);
  }

  const text = stripBom && input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const len = text.length;
  if (len === 0) {
    return [];
  }

  const delimCode = delimiter.charCodeAt(0);
  const rows: string[][] = [];
  let row: string[] = [];
  let rowHadQuotes = false;

  const commitRow = (): void => {
    const isEmptyLine = !rowHadQuotes && row.length === 1 && row[0] === "";
    if (!skipEmptyLines || !isEmptyLine) {
      if (rows.length >= maxRows) {
        throw codedRangeError("ERR_OUT_OF_RANGE", `input exceeds options.maxRows (${maxRows})`);
      }
      rows.push(row);
    }
    row = [];
    rowHadQuotes = false;
  };

  let i = 0;
  let expectField = true;
  while (i < len) {
    const firstCode = text.charCodeAt(i);
    if (firstCode === 34) {
      // Quoted RFC 4180 field
      rowHadQuotes = true;
      i++;
      let chunkStart = i;
      let field = "";
      let closed = false;
      while (i < len) {
        const quoteIdx = text.indexOf('"', i);
        if (quoteIdx === -1) {
          throw codedTypeError("ERR_INVALID_FORMAT", "Unterminated quoted CSV field");
        }
        if (quoteIdx + 1 < len && text.charCodeAt(quoteIdx + 1) === 34) {
          field += text.slice(chunkStart, quoteIdx) + '"';
          i = quoteIdx + 2;
          chunkStart = i;
        } else {
          field = field.length === 0 ? text.slice(chunkStart, quoteIdx) : field + text.slice(chunkStart, quoteIdx);
          i = quoteIdx + 1;
          closed = true;
          break;
        }
      }
      if (!closed) {
        throw codedTypeError("ERR_INVALID_FORMAT", "Unterminated quoted CSV field");
      }
      row.push(field);
      if (i >= len) {
        expectField = false;
        commitRow();
        break;
      }
      const nextCode = text.charCodeAt(i);
      if (nextCode === delimCode) {
        i++;
        expectField = true;
      } else if (nextCode === 13) {
        i += i + 1 < len && text.charCodeAt(i + 1) === 10 ? 2 : 1;
        expectField = false;
        commitRow();
      } else if (nextCode === 10) {
        i++;
        expectField = false;
        commitRow();
      } else {
        throw codedTypeError("ERR_INVALID_FORMAT", `Unexpected character ${JSON.stringify(text[i])} after closing CSV quote at index ${i}`);
      }
    } else {
      // Unquoted field fast-path using slice
      const fieldStart = i;
      while (i < len) {
        const code = text.charCodeAt(i);
        if (code === delimCode || code === 10 || code === 13) break;
        if (code === 34) {
          throw codedTypeError("ERR_INVALID_FORMAT", `Unexpected quote inside unquoted CSV field at index ${i}`);
        }
        i++;
      }
      row.push(text.slice(fieldStart, i));
      if (i >= len) {
        expectField = false;
        commitRow();
        break;
      }
      const sepCode = text.charCodeAt(i);
      if (sepCode === delimCode) {
        i++;
        expectField = true;
      } else if (sepCode === 13) {
        i += i + 1 < len && text.charCodeAt(i + 1) === 10 ? 2 : 1;
        expectField = false;
        commitRow();
      } else {
        i++;
        expectField = false;
        commitRow();
      }
    }
  }

  // Trailing delimiter at EOF (e.g. "a,b,") emits a final empty cell.
  if (expectField && row.length > 0) {
    row.push("");
    commitRow();
  }

  if (!headers) {
    return rows;
  }

  if (rows.length === 0) {
    return [];
  }

  const headerRow = rows[0]!;
  const headerLen = headerRow.length;
  const records: Record<string, string>[] = new Array(rows.length - 1);
  for (let r = 1; r < rows.length; r++) {
    const current = rows[r]!;
    const record: Record<string, string> = {};
    for (let c = 0; c < headerLen; c++) {
      const key = headerRow[c]!;
      const value = current[c] ?? "";
      if (key === "__proto__") {
        Object.defineProperty(record, key, {
          value,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      } else {
        record[key] = value;
      }
    }
    records[r - 1] = record;
  }
  return records;
}
