import { codedRangeError, codedTypeError } from "../../utils/errors";
import type { JwtFailureReason, VerifyJwtOptions } from "./jwt-types";
import { resolveIntegerOption } from "./internal";

export const own = (record: object, key: string): unknown =>
  Object.prototype.hasOwnProperty.call(record, key) ? (record as Record<string, unknown>)[key] : undefined;

/** Seconds since the Unix epoch from `options.now` or the system clock. */
export function resolveNow(now: unknown): number {
  if (now === undefined) return Math.floor(Date.now() / 1000);
  return assertSeconds(now, "options.now");
}

export function assertSeconds(value: unknown, name: string): number {
  if (typeof value !== "number") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a number of seconds, received a value of type ${typeof value}`);
  }
  if (!Number.isFinite(value) || value < 0 || value > Number.MAX_SAFE_INTEGER) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `${name} must be a finite, non-negative number of seconds`);
  }
  return value;
}

/** True when registered claims have their RFC 7519 types and `nbf` precedes `exp`. */
export function hasValidClaimTypes(payload: object): boolean {
  const claim = (name: string): unknown => own(payload, name);
  for (const name of ["iss", "sub", "jti"]) {
    if (claim(name) !== undefined && typeof claim(name) !== "string") return false;
  }
  for (const name of ["exp", "nbf", "iat"]) {
    if (claim(name) !== undefined && !Number.isFinite(claim(name))) return false;
  }
  const aud = claim("aud");
  if (aud !== undefined && typeof aud !== "string") {
    if (!Array.isArray(aud) || aud.length === 0 || !aud.every((value) => typeof value === "string")) return false;
  }
  const exp = claim("exp") as number | undefined;
  const nbf = claim("nbf") as number | undefined;
  return exp === undefined || nbf === undefined || nbf < exp;
}

/** Validated expectations derived from {@link VerifyJwtOptions}. */
export interface ClaimPolicy {
  issuer: string | undefined;
  audience: readonly string[] | undefined;
  subject: string | undefined;
  required: readonly string[];
  maxAge: number | undefined;
  tolerance: number;
  now: number;
}

const expected = (options: VerifyJwtOptions, key: "issuer" | "subject"): string | undefined => {
  if (!(key in options)) return undefined;
  const value: unknown = options[key];
  if (typeof value !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.${key} must be a string when present, received a value of type ${typeof value}`);
  }
  if (value === "") throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.${key} must not be empty`);
  return value;
};

const stringList = (value: unknown, name: string): readonly string[] => {
  if (!Array.isArray(value) || !value.every((item) => typeof item === "string")) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be an array of strings when present`);
  }
  if (value.length === 0 || value.length > 100 || value.includes("")) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `${name} must have 1 to 100 non-empty entries`);
  }
  return [...(value as string[])];
};

/**
 * Validates every expectation before the token is read. A key that is present but `undefined`, typically an unset
 * environment variable, is an error: silently skipping the check would accept tokens the caller meant to refuse.
 */
export function resolveClaimPolicy(options: VerifyJwtOptions): ClaimPolicy {
  const audience: unknown = options.audience;
  if ("maxAgeSec" in options && options.maxAgeSec === undefined) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", "options.maxAgeSec must be a number when present");
  }
  return {
    issuer: expected(options, "issuer"),
    audience: "audience" in options ? stringList(typeof audience === "string" ? [audience] : audience, "options.audience") : undefined,
    subject: expected(options, "subject"),
    required: "requiredClaims" in options ? stringList(options.requiredClaims, "options.requiredClaims") : [],
    maxAge: options.maxAgeSec === undefined ? undefined : assertSeconds(options.maxAgeSec, "options.maxAgeSec"),
    tolerance: resolveIntegerOption(options.clockToleranceSec, "options.clockToleranceSec", 0, 0, 300),
    now: resolveNow(options.now),
  };
}

/** First reason the claims fail `policy`, or `undefined` when they pass. */
export function findClaimFailure(payload: object, policy: ClaimPolicy): JwtFailureReason | undefined {
  if (!hasValidClaimTypes(payload)) return "invalid_claims";
  const { issuer, audience, subject, maxAge, tolerance, now } = policy;
  const required = [...policy.required];
  if (issuer !== undefined) required.push("iss");
  if (audience !== undefined) required.push("aud");
  if (subject !== undefined) required.push("sub");
  if (maxAge !== undefined) required.push("iat");
  if (required.some((name) => own(payload, name) === undefined)) return "missing_claim";

  const exp = own(payload, "exp") as number | undefined;
  const nbf = own(payload, "nbf") as number | undefined;
  const iat = own(payload, "iat") as number | undefined;
  if (exp !== undefined && now >= exp + tolerance) return "expired";
  if (nbf !== undefined && now < nbf - tolerance) return "not_active";
  if (iat !== undefined && iat > now + tolerance) return "invalid_claims";
  if (maxAge !== undefined && now - iat! > maxAge + tolerance) return "max_age_exceeded";
  if (issuer !== undefined && own(payload, "iss") !== issuer) return "issuer_mismatch";
  if (audience !== undefined) {
    const aud = own(payload, "aud") as string | readonly string[];
    const actual = typeof aud === "string" ? [aud] : aud;
    if (!actual.some((value) => audience.includes(value))) return "audience_mismatch";
  }
  if (subject !== undefined && own(payload, "sub") !== subject) return "subject_mismatch";
  return undefined;
}
