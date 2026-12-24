import { codedRangeError, codedTypeError } from "../../utils/errors";
import { assertObject, describeValue } from "../../utils/validate";
import { constantTimeEqual } from "../security/constant-time";
import { getSubtleCrypto, resolveEncoding, toOwnedBytes } from "./internal";
import type { BinaryEncoding } from "./internal";
import { encodeBinary, importHmacKey } from "./hmac";

/** Options for {@link sha256} and {@link hmacSha256}. */
export interface DigestOptions {
  /** Output encoding. Default: `"hex"`. */
  encoding?: BinaryEncoding;
}

/** Options for {@link verifyHmacSha256}. */
export interface VerifyHmacOptions extends DigestOptions {
  /** Optional signature prefix (for example `"sha256="` for GitHub webhooks). */
  prefix?: string;
}

/**
 * Computes a SHA-256 digest using standard Web Crypto (`crypto.subtle.digest`).
 * Returns lowercase hex (default, 64 chars) or unpadded Base64URL (43 chars).
 * @example await sha256("precisekit")
 */
export async function sha256(input: string | Uint8Array, options: DigestOptions = {}): Promise<string> {
  const bytes = toOwnedBytes(input, "input");
  assertObject(options, "options");
  const encoding = resolveEncoding(options.encoding, "hex");
  return encodeBinary(new Uint8Array(await getSubtleCrypto().digest("SHA-256", bytes)), encoding);
}

/**
 * Computes an HMAC-SHA256 message authentication code using standard Web Crypto (`crypto.subtle`).
 * Ideal for signing webhooks (Stripe, GitHub, Shopify, VNPay, MoMo) across Edge, Deno, Bun, Node and browsers.
 * Rejects empty secrets with `ERR_INVALID_ARG_VALUE`.
 * @example await hmacSha256("whsec_test", "{\"event\":\"paid\"}")
 */
export async function hmacSha256(
  secret: string | Uint8Array,
  message: string | Uint8Array,
  options: DigestOptions = {},
): Promise<string> {
  const keyBytes = toOwnedBytes(secret, "secret");
  if (keyBytes.byteLength === 0) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "secret must not be empty");
  }
  const msgBytes = toOwnedBytes(message, "message");
  assertObject(options, "options");
  const encoding = resolveEncoding(options.encoding, "hex");
  const key = await importHmacKey(keyBytes, "sign");
  return encodeBinary(new Uint8Array(await getSubtleCrypto().sign("HMAC", key, msgBytes)), encoding);
}

/**
 * Verifies an HMAC-SHA256 signature in constant time using `constantTimeEqual`.
 * Supports optional signature prefixes (for example `{ prefix: "sha256=" }` for GitHub webhooks).
 * Returns `false` on mismatched prefix, encoding or digest without throwing; throws only on invalid `secret`, `message`, or `options`.
 * @example await verifyHmacSha256("whsec_test", payload, header, { prefix: "sha256=" })
 */
export async function verifyHmacSha256(
  secret: string | Uint8Array,
  message: string | Uint8Array,
  signature: string,
  options: VerifyHmacOptions = {},
): Promise<boolean> {
  assertObject(options, "options");
  const encoding = resolveEncoding(options.encoding, "hex");
  const prefix = options.prefix ?? "";
  if (typeof prefix !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.prefix must be a string, received ${describeValue(prefix)}`);
  }
  const expected = await hmacSha256(secret, message, { encoding });
  if (typeof signature !== "string") return false;
  if (prefix.length > 0 && !signature.startsWith(prefix)) return false;
  const candidate = prefix.length > 0 ? signature.slice(prefix.length) : signature;
  // Only A to F lower-case to hexadecimal letters, so no other character can start to match.
  return constantTimeEqual(expected, encoding === "hex" ? candidate.toLowerCase() : candidate);
}
