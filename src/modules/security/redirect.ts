import { codedTypeError } from "../../utils/errors";

/** Options controlling allowed origins and relative paths in {@link isSafeRedirectUrl}. */
export interface SafeRedirectOptions { allowedOrigins?: readonly string[]; allowRelative?: boolean }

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
