import { codedTypeError } from "../../utils/errors";

const DEFAULT_SENSITIVE_QUERY_KEYS = [
  "token", "access_token", "refresh_token", "id_token", "auth_token", "csrf_token", "jwt", "authorization", "auth", "code", "code_verifier",
  "password", "passwd", "pwd", "secret", "client_secret", "client_assertion", "assertion", "private_key", "api_key", "api-key", "apikey", "x-api-key",
  "session", "session_id", "sessionid", "sid", "signature", "sig", "x-amz-signature", "x-amz-credential", "x-amz-security-token",
  "x-goog-signature", "x-goog-credential",
] as const;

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
 * value (case-insensitive) matching the built-in default list (tokens, secrets,
 * OAuth `code`, cloud signatures, session IDs, API keys). Passing `options.sensitiveQueryKeys`
 * replaces the default list; generic keys such as `key` and `state` are not redacted by
 * default and must be listed explicitly when used for secrets. WHATWG URL canonicalizes
 * encoding. Malformed or non-HTTP(S) URLs return "[INVALID_URL]", never the original input.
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
    const keys = new Set((options.sensitiveQueryKeys ?? DEFAULT_SENSITIVE_QUERY_KEYS).map(key => options.caseSensitive ? key : key.toLowerCase()));
    const params = new URLSearchParams();
    url.searchParams.forEach((entry, key) => params.append(key, keys.has(options.caseSensitive ? key : key.toLowerCase()) ? options.replacement ?? "[REDACTED]" : entry));
    url.search = params.toString();
    return url.href;
  } catch { return "[INVALID_URL]"; }
}
