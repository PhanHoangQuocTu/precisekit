import { codedRangeError, codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import { constantTimeEqual } from "../security/constant-time";
import { bytesToHex, getWebCrypto, resolveEncoding, toOwnedBytes } from "./internal";
import type { BinaryEncoding } from "./internal";
import { encodeBase64Url } from "./base64url";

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

function toLowerAscii(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : value[i]!;
  }
  return out;
}

function getSubtleCrypto(): SubtleCrypto {
  const webCrypto = getWebCrypto();
  if (!webCrypto.subtle || typeof webCrypto.subtle.digest !== "function" || typeof webCrypto.subtle.sign !== "function") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "Web Crypto SubtleCrypto (globalThis.crypto.subtle) is unavailable in this runtime");
  }
  return webCrypto.subtle;
}

/**
 * Computes a SHA-256 digest using standard Web Crypto (`crypto.subtle.digest`).
 * Returns lowercase hex (default, 64 chars) or unpadded Base64URL (43 chars).
 * @example await sha256("precisekit")
 */
export async function sha256(input: string | Uint8Array, options: DigestOptions = {}): Promise<string> {
  const bytes = toOwnedBytes(input, "input");
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const encoding = resolveEncoding(options.encoding, "hex");
  const digestBuffer = await getSubtleCrypto().digest("SHA-256", bytes);
  const digest = new Uint8Array(digestBuffer);
  return encoding === "hex" ? bytesToHex(digest) : encodeBase64Url(digest);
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
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const encoding = resolveEncoding(options.encoding, "hex");
  const subtle = getSubtleCrypto();
  const key = await subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signatureBuffer = await subtle.sign("HMAC", key, msgBytes);
  const signature = new Uint8Array(signatureBuffer);
  return encoding === "hex" ? bytesToHex(signature) : encodeBase64Url(signature);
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
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const encoding = resolveEncoding(options.encoding, "hex");
  const prefix = options.prefix ?? "";
  if (typeof prefix !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.prefix must be a string, received ${describeValue(prefix)}`);
  }
  const expected = await hmacSha256(secret, message, { encoding });
  if (typeof signature !== "string") return false;
  if (prefix.length > 0 && !signature.startsWith(prefix)) return false;
  const candidate = prefix.length > 0 ? signature.slice(prefix.length) : signature;
  const normalizedCandidate = encoding === "hex" ? toLowerAscii(candidate) : candidate;
  return constantTimeEqual(expected, normalizedCandidate);
}
