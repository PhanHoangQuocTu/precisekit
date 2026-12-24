import { codedRangeError, codedTypeError } from "../../utils/errors";
import { utf8ByteLength } from "../../utils/utf8";
import { assertObject } from "../../utils/validate";
import { decodeBase64Url, encodeBase64Url } from "./base64url";
import { assertText, getSubtleCrypto, resolveIntegerOption, toOwnedBytes } from "./internal";
import { assertSeconds, findClaimFailure, hasValidClaimTypes, own, resolveClaimPolicy, resolveNow } from "./jwt-claims";
import { copyJsonObject, parseJsonObject } from "./jwt-json";
import type {
  DecodeJwtOptions,
  DecodedJwt,
  JwtFailureReason,
  JwtHeader,
  JwtPayload,
  SignJwtOptions,
  VerifyJwtOptions,
  VerifyJwtResult,
} from "./jwt-types";

const DEFAULT_MAX_BYTES = 16_384;
const MAX_BYTES = 65_536;
const MIN_SECRET_BYTES = 32;
const HMAC = { name: "HMAC", hash: "SHA-256" } as const;
/** Header parameters that change how a token is processed or select a key from the token itself. */
const REFUSED_HEADERS = ["crit", "b64", "jku", "jwk", "x5u", "x5c"] as const;

const resolveMaxBytes = (value: unknown): number =>
  resolveIntegerOption(value, "options.maxBytes", DEFAULT_MAX_BYTES, 1, MAX_BYTES);

/** Owned key bytes. Messages never describe the value. */
const resolveSecret = (secret: unknown): Uint8Array<ArrayBuffer> => {
  if (typeof secret !== "string" && !(secret instanceof Uint8Array)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", "secret must be a string or Uint8Array");
  }
  const bytes = toOwnedBytes(secret, "secret");
  if (bytes.byteLength < MIN_SECRET_BYTES) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `secret must be at least ${MIN_SECRET_BYTES} bytes long for HS256`);
  }
  return bytes;
};

const importKey = async (secret: Uint8Array<ArrayBuffer>, usage: "sign" | "verify"): Promise<CryptoKey> => {
  try {
    return await getSubtleCrypto().importKey("raw", secret, HMAC, false, [usage]);
  } finally {
    secret.fill(0);
  }
};

interface CompactToken {
  header: JwtHeader;
  payload: Uint8Array;
  signature: Uint8Array;
  signingInput: string;
}

const decodeSegment = (segment: string): Uint8Array | undefined => {
  try {
    return decodeBase64Url(segment);
  } catch {
    return undefined;
  }
};

/** Splits and decodes a compact token and enforces the header profile. The payload stays undecoded JSON bytes. */
const readCompact = (token: string, maxBytes: number): CompactToken | JwtFailureReason => {
  // UTF-8 length is never below the UTF-16 length, so this check avoids encoding oversized text.
  if (token.length > maxBytes || utf8ByteLength(token) > maxBytes) return "token_too_large";
  const segments = token.split(".");
  const [headerText, payloadText, signatureText] = segments;
  if (segments.length !== 3 || !headerText || !payloadText) return "malformed";
  const headerBytes = decodeSegment(headerText);
  const payload = decodeSegment(payloadText);
  const signature = decodeSegment(signatureText!);
  const header = headerBytes && parseJsonObject(headerBytes);
  if (!header || !payload || !signature) return "malformed";
  if (own(header, "alg") !== "HS256") return "unsupported_algorithm";
  const typ = own(header, "typ");
  const kid = own(header, "kid");
  if (REFUSED_HEADERS.some((name) => own(header, name) !== undefined)
    || (typ !== undefined && (typeof typ !== "string" || typ.toUpperCase() !== "JWT"))
    || (kid !== undefined && typeof kid !== "string")) {
    return "unsupported_header";
  }
  if (signature.length !== 32) return "malformed";
  return {
    header: header as unknown as JwtHeader,
    payload,
    signature,
    signingInput: `${headerText}.${payloadText}`,
  };
};

/**
 * Signs `payload` as a compact JWT with HMAC-SHA256 through Web Crypto.
 *
 * `secret` needs at least 32 bytes (strings count as UTF-8); use random bytes, not a password. `iat` defaults to `now`.
 * A claim set both in `payload` and through an option throws `ERR_INVALID_ARG_VALUE`. The payload is copied without running
 * getters or `toJSON`; values JSON cannot represent exactly, such as `undefined`, BigInt and class instances, are rejected.
 * The payload is signed, not encrypted: anyone holding the token can read it.
 * @throws TypeError `ERR_INVALID_ARG_TYPE` for wrong types; RangeError for a short secret, conflicting claims or exceeded limits.
 * @example await signJwtHs256({ sub: "user_1" }, secret, { expiresInSec: 900 })
 */
export async function signJwtHs256(
  payload: JwtPayload,
  secret: string | Uint8Array,
  options: SignJwtOptions = {},
): Promise<string> {
  assertObject(options, "options");
  const { expiresInSec, notBeforeSec, issuedAt, kid } = options;
  const now = resolveNow(options.now);
  const maxBytes = resolveMaxBytes(options.maxBytes);
  const claims = copyJsonObject(payload);
  const setClaim = (name: string, value: number, option: string): void => {
    if (name in claims) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", `${option} must not be combined with a payload that already has "${name}"`);
    }
    claims[name] = value;
  };
  if (issuedAt === false) {
    if ("iat" in claims) throw codedRangeError("ERR_INVALID_ARG_VALUE", 'options.issuedAt must not be false when the payload has "iat"');
  } else if (issuedAt !== undefined) {
    setClaim("iat", assertSeconds(issuedAt, "options.issuedAt"), "options.issuedAt");
  } else if (!("iat" in claims)) {
    claims["iat"] = now;
  }
  if (notBeforeSec !== undefined) {
    setClaim("nbf", now + resolveIntegerOption(notBeforeSec, "options.notBeforeSec", 0, 0, Number.MAX_SAFE_INTEGER), "options.notBeforeSec");
  }
  if (expiresInSec !== undefined) {
    setClaim("exp", now + resolveIntegerOption(expiresInSec, "options.expiresInSec", 0, 1, Number.MAX_SAFE_INTEGER), "options.expiresInSec");
  }
  if (!hasValidClaimTypes(claims)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "payload must use RFC 7519 types for iss, sub, aud, exp, nbf, iat and jti, with nbf before exp");
  }
  const header: { alg: string; typ: string; kid?: string } = { alg: "HS256", typ: "JWT" };
  if (kid !== undefined) {
    if (typeof kid !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", "options.kid must be a string");
    if (kid.length < 1 || kid.length > 256) throw codedRangeError("ERR_OUT_OF_RANGE", "options.kid must be 1 to 256 UTF-16 units long");
    header.kid = kid;
  }
  const keyBytes = resolveSecret(secret);
  const signingInput = `${encodeBase64Url(JSON.stringify(header))}.${encodeBase64Url(JSON.stringify(claims))}`;
  // An HS256 signature is always 43 characters after its dot.
  if (signingInput.length + 44 > maxBytes) {
    keyBytes.fill(0);
    throw codedRangeError("ERR_OUT_OF_RANGE", `payload must fit in a token of at most ${maxBytes} bytes`);
  }
  const key = await importKey(keyBytes, "sign");
  const signature = await getSubtleCrypto().sign("HMAC", key, toOwnedBytes(signingInput, "token"));
  return `${signingInput}.${encodeBase64Url(new Uint8Array(signature))}`;
}

/**
 * Verifies a compact HS256 JWT and its claims. Only `alg: "HS256"` is ever accepted, whatever the token says.
 *
 * An unacceptable token resolves to `{ valid: false, reason }`. Caller mistakes (short secret, invalid or `undefined`
 * expectations, non-string token) and unavailable or failing Web Crypto reject instead, so they cannot be mistaken for a bad
 * token. The signature is checked over the original text before the payload is parsed. Tokens carrying `crit`, `b64`, embedded
 * keys or key URLs, duplicate JSON keys or non-canonical Base64URL are refused.
 * `exp` is optional unless listed in `requiredClaims`. There is no revocation check.
 * @example
 * const result = await verifyJwtHs256(token, secret, { issuer: "api", requiredClaims: ["exp"] });
 * if (result.valid) console.log(result.payload.sub); else console.warn(result.reason);
 */
export async function verifyJwtHs256(
  token: string,
  secret: string | Uint8Array,
  options: VerifyJwtOptions = {},
): Promise<VerifyJwtResult> {
  assertObject(options, "options");
  const policy = resolveClaimPolicy(options);
  const maxBytes = resolveMaxBytes(options.maxBytes);
  assertText(token, "token");
  const keyBytes = resolveSecret(secret);
  const compact = readCompact(token, maxBytes);
  if (typeof compact === "string") {
    keyBytes.fill(0);
    return { valid: false, reason: compact };
  }
  const key = await importKey(keyBytes, "verify");
  const authentic = await getSubtleCrypto().verify(
    "HMAC",
    key,
    toOwnedBytes(compact.signature, "signature"),
    toOwnedBytes(compact.signingInput, "token"),
  );
  if (!authentic) return { valid: false, reason: "invalid_signature" };
  const payload = parseJsonObject(compact.payload);
  if (!payload) return { valid: false, reason: "malformed" };
  const reason = findClaimFailure(payload, policy);
  return reason === undefined ? { valid: true, header: compact.header, payload } : { valid: false, reason };
}

/**
 * Reads a compact HS256 JWT **without verifying it**. Nothing in the result is authenticated: anyone can write any header and
 * claims. Use it for diagnostics or to pick a key by `kid`, never for access decisions; use {@link verifyJwtHs256} for those.
 * It accepts the same token profile as verification but checks neither the signature nor the claims.
 * @throws TypeError `ERR_INVALID_FORMAT` for unsupported or malformed tokens; RangeError `ERR_OUT_OF_RANGE` above `maxBytes`.
 * @example decodeJwt(token).header.kid // untrusted
 */
export function decodeJwt(token: string, options: DecodeJwtOptions = {}): DecodedJwt {
  assertText(token, "token");
  assertObject(options, "options");
  const maxBytes = resolveMaxBytes(options.maxBytes);
  const compact = readCompact(token, maxBytes);
  if (compact === "token_too_large") throw codedRangeError("ERR_OUT_OF_RANGE", `token must be at most ${maxBytes} bytes long`);
  const payload = typeof compact === "string" ? undefined : parseJsonObject(compact.payload);
  if (typeof compact === "string" || !payload) {
    throw codedTypeError("ERR_INVALID_FORMAT", `token must be a compact HS256 JWT (${typeof compact === "string" ? compact : "malformed"})`);
  }
  return { header: compact.header, payload };
}
