/** JWT claims. Registered claims have their RFC 7519 types; every other claim is `unknown` and needs its own validation. */
export interface JwtPayload {
  readonly iss?: string;
  readonly sub?: string;
  readonly aud?: string | readonly string[];
  /** Expiration time in seconds since the Unix epoch. */
  readonly exp?: number;
  /** Activation time in seconds since the Unix epoch. */
  readonly nbf?: number;
  /** Issue time in seconds since the Unix epoch. */
  readonly iat?: number;
  readonly jti?: string;
  readonly [claim: string]: unknown;
}

/** Protected header of a supported token. */
export interface JwtHeader {
  readonly alg: "HS256";
  readonly typ?: string;
  readonly kid?: string;
  readonly [parameter: string]: unknown;
}

/** Options for `signJwtHs256`. All times are in seconds. */
export interface SignJwtOptions {
  /** Sets `exp` to `now + expiresInSec`. A positive integer. */
  expiresInSec?: number;
  /** Sets `nbf` to `now + notBeforeSec`. A non-negative integer. */
  notBeforeSec?: number;
  /** Value of `iat`, or `false` to omit it. Default: the payload's own `iat`, otherwise `now`. */
  issuedAt?: number | false;
  /** Current Unix time in seconds, for deterministic output. Default: the system clock, rounded down. */
  now?: number;
  /** Key identifier written to the protected header, 1 to 256 UTF-16 units. */
  kid?: string;
  /** Largest token to produce, 1 to 65,536 bytes. Default: 16,384. */
  maxBytes?: number;
}

/** Options for `verifyJwtHs256`. All times are in seconds. */
export interface VerifyJwtOptions {
  /** Required `iss` value. */
  issuer?: string;
  /** Accepted audiences. The token passes when any of its `aud` values equals any of these. */
  audience?: string | readonly string[];
  /** Required `sub` value. */
  subject?: string;
  /** Claims that must be present, whatever their value. */
  requiredClaims?: readonly string[];
  /** Largest accepted token age, measured from `iat`, which becomes required. */
  maxAgeSec?: number;
  /** Clock difference tolerated by every time check, 0 to 300. Default: 0. */
  clockToleranceSec?: number;
  /** Current Unix time in seconds. Default: the system clock. */
  now?: number;
  /** Largest accepted token, 1 to 65,536 bytes. Default: 16,384. */
  maxBytes?: number;
}

/** Options for `decodeJwt`. */
export interface DecodeJwtOptions {
  /** Largest accepted token, 1 to 65,536 bytes. Default: 16,384. */
  maxBytes?: number;
}

/** Why `verifyJwtHs256` refused a token. */
export type JwtFailureReason =
  | "malformed"
  | "token_too_large"
  | "unsupported_algorithm"
  | "unsupported_header"
  | "invalid_signature"
  | "invalid_claims"
  | "missing_claim"
  | "expired"
  | "not_active"
  | "issuer_mismatch"
  | "audience_mismatch"
  | "subject_mismatch"
  | "max_age_exceeded";

/** Outcome of `verifyJwtHs256`. Claims are only available after checking `valid`. */
export type VerifyJwtResult =
  | { readonly valid: true; readonly header: JwtHeader; readonly payload: JwtPayload }
  | { readonly valid: false; readonly reason: JwtFailureReason };

/** Unauthenticated content returned by `decodeJwt`. */
export interface DecodedJwt {
  readonly header: JwtHeader;
  readonly payload: JwtPayload;
}
