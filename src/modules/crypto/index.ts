/**
 * Edge-native Web Crypto and identifier utilities: RFC 9562 UUIDv7, CSPRNG tokens,
 * strict RFC 4648 §5 Base64URL encoding/decoding, SHA-256 digests, and constant-time
 * HMAC-SHA256 webhook verification with zero `node:*` or `Buffer` imports.
 *
 * @module crypto
 */
import {
  codedRangeError,
  codedTypeError,
  getErrorArgument,
  getErrorCode,
  hasErrorCode,
} from "../../utils/errors";
import type { PreciseKitErrorCode } from "../../utils/errors";
import { encodeUtf8 } from "../../utils/utf8";
import { describeValue } from "../../utils/validate";
import { constantTimeEqual } from "../security/index";

export { constantTimeEqual, hasErrorCode, getErrorCode, getErrorArgument };
export type { PreciseKitErrorCode };

/** Output text encoding for binary digests, HMAC signatures, and random tokens. */
export type BinaryEncoding = "hex" | "base64url";

/** Options for {@link generateUuidV7}. */
export interface UuidV7Options {
  /** Unix epoch timestamp in milliseconds or a valid Date. Default: `Date.now()`. */
  timestamp?: number | Date;
}

/** Options for {@link generateToken}. */
export interface GenerateTokenOptions {
  /** Output encoding. Default: `"base64url"`. */
  encoding?: BinaryEncoding;
}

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

const MAX_UUIDV7_TIMESTAMP = 0xffff_ffff_ffff;
const MAX_UUIDV7_BACKWARD_DRIFT_MS = 10_000;
let lastUuidV7Ms = -1;
let lastUuidV7Seq = 0;
const BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const BASE64URL_DECODE = /* @__PURE__ */ (() => {
  const table = new Int8Array(128).fill(-1);
  for (let i = 0; i < BASE64URL_ALPHABET.length; i++) {
    table[BASE64URL_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

const HEX_DIGITS = "0123456789abcdef";

function toOwnedBytes(input: string | Uint8Array, argName: string): Uint8Array<ArrayBuffer> {
  if (typeof input === "string") {
    const encoded = encodeUtf8(input);
    const copy = new Uint8Array(encoded.byteLength);
    copy.set(encoded);
    return copy;
  }
  if (input instanceof Uint8Array) {
    const copy = new Uint8Array(input.byteLength);
    copy.set(input);
    return copy;
  }
  throw codedTypeError("ERR_INVALID_ARG_TYPE", `${argName} must be a string or Uint8Array, received ${describeValue(input)}`);
}

function toLowerAscii(value: string): string {
  let out = "";
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    out += code >= 65 && code <= 90 ? String.fromCharCode(code + 32) : value[i]!;
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    out += HEX_DIGITS[b >>> 4]! + HEX_DIGITS[b & 0x0f]!;
  }
  return out;
}

function resolveEncoding(encoding: unknown, defaultEncoding: BinaryEncoding): BinaryEncoding {
  const value = encoding === undefined ? defaultEncoding : encoding;
  if (value !== "hex" && value !== "base64url") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.encoding must be "hex" or "base64url", received ${describeValue(value)}`);
  }
  return value;
}

function getWebCrypto(): Crypto {
  const webCrypto = globalThis.crypto;
  if (!webCrypto || typeof webCrypto.getRandomValues !== "function") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "Web Crypto API (globalThis.crypto) is unavailable in this runtime");
  }
  return webCrypto;
}

function getSubtleCrypto(): SubtleCrypto {
  const webCrypto = getWebCrypto();
  if (!webCrypto.subtle || typeof webCrypto.subtle.digest !== "function" || typeof webCrypto.subtle.sign !== "function") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "Web Crypto SubtleCrypto (globalThis.crypto.subtle) is unavailable in this runtime");
  }
  return webCrypto.subtle;
}

/**
 * Encodes a UTF-8 string or `Uint8Array` into unpadded RFC 4648 §5 Base64URL text (`-` and `_`, no `=`).
 * Pure JavaScript with zero `Buffer` or `btoa` dependencies — identical across Node, Bun, Deno, browsers and Edge.
 * @example encodeBase64Url("hello world") // "aGVsbG8gd29ybGQ"
 */
export function encodeBase64Url(input: string | Uint8Array): string {
  const bytes = typeof input === "string"
    ? encodeUtf8(input)
    : input instanceof Uint8Array
      ? input
      : (() => {
          throw codedTypeError("ERR_INVALID_ARG_TYPE", `input must be a string or Uint8Array, received ${describeValue(input)}`);
        })();

  const len = bytes.length;
  if (len === 0) return "";

  let out = "";
  let i = 0;
  for (; i + 2 < len; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out +=
      BASE64URL_ALPHABET[(n >>> 18) & 63]! +
      BASE64URL_ALPHABET[(n >>> 12) & 63]! +
      BASE64URL_ALPHABET[(n >>> 6) & 63]! +
      BASE64URL_ALPHABET[n & 63]!;
  }
  const rem = len - i;
  if (rem === 1) {
    const n = bytes[i]! << 16;
    out += BASE64URL_ALPHABET[(n >>> 18) & 63]! + BASE64URL_ALPHABET[(n >>> 12) & 63]!;
  } else if (rem === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out +=
      BASE64URL_ALPHABET[(n >>> 18) & 63]! +
      BASE64URL_ALPHABET[(n >>> 12) & 63]! +
      BASE64URL_ALPHABET[(n >>> 6) & 63]!;
  }
  return out;
}

/**
 * Strictly decodes unpadded RFC 4648 §5 Base64URL text into a `Uint8Array`.
 * Rejects whitespace, padding `=`, non-alphabet characters, invalid lengths, and non-canonical trailing bits with `ERR_INVALID_FORMAT`.
 * @example new TextDecoder().decode(decodeBase64Url("aGVsbG8gd29ybGQ")) // "hello world"
 */
export function decodeBase64Url(input: string): Uint8Array {
  if (typeof input !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `input must be a string, received ${describeValue(input)}`);
  }
  const len = input.length;
  if (len === 0) return new Uint8Array(0);
  const rem = len & 3;
  if (rem === 1) {
    throw codedTypeError("ERR_INVALID_FORMAT", "input is not valid unpadded base64url text (invalid length)");
  }

  const outLen = ((len >>> 2) * 3) + (rem === 2 ? 1 : rem === 3 ? 2 : 0);
  const out = new Uint8Array(outLen);
  let outPos = 0;

  const decodeChar = (index: number): number => {
    const code = input.charCodeAt(index);
    const val = code < 128 ? BASE64URL_DECODE[code]! : -1;
    if (val < 0) {
      throw codedTypeError("ERR_INVALID_FORMAT", `input contains invalid base64url character at index ${index}`);
    }
    return val;
  };

  let i = 0;
  const fullLimit = len - rem;
  for (; i < fullLimit; i += 4) {
    const n = (decodeChar(i) << 18) | (decodeChar(i + 1) << 12) | (decodeChar(i + 2) << 6) | decodeChar(i + 3);
    out[outPos++] = (n >>> 16) & 0xff;
    out[outPos++] = (n >>> 8) & 0xff;
    out[outPos++] = n & 0xff;
  }

  if (rem === 2) {
    const c0 = decodeChar(i);
    const c1 = decodeChar(i + 1);
    if ((c1 & 0x0f) !== 0) {
      throw codedTypeError("ERR_INVALID_FORMAT", "input has non-canonical trailing base64url bits");
    }
    out[outPos] = (c0 << 2) | (c1 >>> 4);
  } else if (rem === 3) {
    const c0 = decodeChar(i);
    const c1 = decodeChar(i + 1);
    const c2 = decodeChar(i + 2);
    if ((c2 & 0x03) !== 0) {
      throw codedTypeError("ERR_INVALID_FORMAT", "input has non-canonical trailing base64url bits");
    }
    out[outPos++] = (c0 << 2) | (c1 >>> 4);
    out[outPos] = ((c1 & 0x0f) << 4) | (c2 >>> 2);
  }

  return out;
}

/**
 * Generates an RFC 9562 UUIDv7 string (48-bit Unix millisecond timestamp + version 7 + variant 10xx + 74 bits of randomness/counter).
 * Uses an RFC 9562 §6.2 12-bit monotonic counter (`rand_a`) when `options.timestamp` is omitted so burst calls within
 * the same millisecond remain strictly lexicographically ordered inside a single JS isolate (up to 4,096 IDs/ms, advancing
 * timestamp on overflow, tolerating backward clock drift up to 10s, and resyncing automatically on larger clock resets).
 * Cross-worker uniqueness retains 73 bits of CSPRNG entropy per millisecond (11-bit `rand_a` seed + 62-bit `rand_b`).
 * Passing an explicit `options.timestamp` remains stateless and deterministic.
 * @example generateUuidV7() // "0194..."
 */
export function generateUuidV7(options: UuidV7Options = {}): string {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const hasExplicitTimestamp = options.timestamp !== undefined;
  let ms: number;
  if (!hasExplicitTimestamp) {
    ms = Date.now();
  } else if (options.timestamp instanceof Date) {
    ms = options.timestamp.getTime();
    if (!Number.isFinite(ms)) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", "options.timestamp must be a valid Date");
    }
  } else if (typeof options.timestamp === "number") {
    if (!Number.isInteger(options.timestamp)) {
      throw codedTypeError("ERR_NOT_INTEGER", `options.timestamp must be an integer millisecond timestamp, received ${describeValue(options.timestamp)}`);
    }
    ms = options.timestamp;
  } else {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.timestamp must be a number or Date, received ${describeValue(options.timestamp)}`);
  }

  if (ms < 0 || ms > MAX_UUIDV7_TIMESTAMP) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.timestamp must be between 0 and ${MAX_UUIDV7_TIMESTAMP}, received ${describeValue(ms)}`);
  }

  const bytes = new Uint8Array(16);
  getWebCrypto().getRandomValues(bytes);

  if (!hasExplicitTimestamp) {
    if (ms > lastUuidV7Ms || lastUuidV7Ms - ms > MAX_UUIDV7_BACKWARD_DRIFT_MS) {
      lastUuidV7Ms = ms;
      // 11-bit random seed leaves >= 2,048 monotonic increments before sub-ms rollover (RFC 9562 §6.2).
      lastUuidV7Seq = ((bytes[6]! & 0x07) << 8) | bytes[7]!;
    } else {
      lastUuidV7Seq++;
      if (lastUuidV7Seq > 0x0fff) {
        if (lastUuidV7Ms >= MAX_UUIDV7_TIMESTAMP) {
          lastUuidV7Seq = 0x0fff;
          throw codedRangeError("ERR_OUT_OF_RANGE", `options.timestamp must be between 0 and ${MAX_UUIDV7_TIMESTAMP}, received ${describeValue(lastUuidV7Ms + 1)}`);
        }
        lastUuidV7Ms++;
        lastUuidV7Seq = ((bytes[6]! & 0x07) << 8) | bytes[7]!;
      }
      ms = lastUuidV7Ms;
    }
    bytes[6] = 0x70 | ((lastUuidV7Seq >>> 8) & 0x0f);
    bytes[7] = lastUuidV7Seq & 0xff;
  } else {
    // Version 7 (0111) in top 4 bits of byte 6.
    bytes[6] = (bytes[6]! & 0x0f) | 0x70;
  }

  // Write 48-bit big-endian Unix millisecond timestamp into bytes[0..5].
  const ts = BigInt(ms);
  bytes[0] = Number((ts >> 40n) & 0xffn);
  bytes[1] = Number((ts >> 32n) & 0xffn);
  bytes[2] = Number((ts >> 24n) & 0xffn);
  bytes[3] = Number((ts >> 16n) & 0xffn);
  bytes[4] = Number((ts >> 8n) & 0xffn);
  bytes[5] = Number(ts & 0xffn);

  // RFC 9562 variant (10xx) in top 2 bits of byte 8.
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;

  const hex = bytesToHex(bytes);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Generates a cryptographically strong random token using `crypto.getRandomValues`.
 * Defaults to 32 random bytes (256 bits) encoded as unpadded Base64URL (43 chars).
 * @example generateToken(16, { encoding: "hex" }) // 32 lowercase hex chars
 */
export function generateToken(byteLength = 32, options: GenerateTokenOptions = {}): string {
  if (typeof byteLength !== "number" || !Number.isFinite(byteLength)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `byteLength must be a finite integer, received ${describeValue(byteLength)}`);
  }
  if (!Number.isInteger(byteLength)) {
    throw codedTypeError("ERR_NOT_INTEGER", `byteLength must be an integer, received ${describeValue(byteLength)}`);
  }
  if (byteLength < 1 || byteLength > 1024) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `byteLength must be between 1 and 1024, received ${describeValue(byteLength)}`);
  }
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const encoding = resolveEncoding(options.encoding, "base64url");
  const bytes = new Uint8Array(byteLength);
  getWebCrypto().getRandomValues(bytes);
  return encoding === "hex" ? bytesToHex(bytes) : encodeBase64Url(bytes);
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
