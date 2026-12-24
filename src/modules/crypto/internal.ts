import { codedRangeError, codedTypeError } from "../../utils/errors";
import { encodeUtf8 } from "../../utils/utf8";
import { assertInteger, describeValue } from "../../utils/validate";

/** Output text encoding for binary digests, HMAC signatures, and random tokens. */
export type BinaryEncoding = "hex" | "base64url";

const HEX_DIGITS = "0123456789abcdef";

export function toOwnedBytes(input: string | Uint8Array, argName: string): Uint8Array<ArrayBuffer> {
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

export function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i]!;
    out += HEX_DIGITS[b >>> 4]! + HEX_DIGITS[b & 0x0f]!;
  }
  return out;
}

export function resolveEncoding(encoding: unknown, defaultEncoding: BinaryEncoding): BinaryEncoding {
  const value = encoding === undefined ? defaultEncoding : encoding;
  if (value !== "hex" && value !== "base64url") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.encoding must be "hex" or "base64url", received ${describeValue(value)}`);
  }
  return value;
}

export function getWebCrypto(): Crypto {
  const webCrypto = globalThis.crypto;
  if (!webCrypto || typeof webCrypto.getRandomValues !== "function") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "Web Crypto API (globalThis.crypto) is unavailable in this runtime");
  }
  return webCrypto;
}

/** `length` fresh bytes from the platform CSPRNG. */
export const randomBytes = (length: number): Uint8Array => getWebCrypto().getRandomValues(new Uint8Array(length));

export function getSubtleCrypto(): SubtleCrypto {
  const webCrypto = getWebCrypto();
  if (!webCrypto.subtle || typeof webCrypto.subtle.digest !== "function" || typeof webCrypto.subtle.sign !== "function") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "Web Crypto SubtleCrypto (globalThis.crypto.subtle) is unavailable in this runtime");
  }
  return webCrypto.subtle;
}

/** Canonical bytes for an encoder input: strings are UTF-8 encoded, byte arrays are read without copying. */
export function toBytes(input: string | Uint8Array): Uint8Array {
  if (typeof input === "string") return encodeUtf8(input);
  if (input instanceof Uint8Array) return input;
  throw codedTypeError("ERR_INVALID_ARG_TYPE", `input must be a string or Uint8Array, received ${describeValue(input)}`);
}

/** Validate a decoder's text input. The value itself is never echoed because encoded text may be sensitive. */
export function assertText(input: unknown, name: string): asserts input is string {
  if (typeof input !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a string, received a value of type ${typeof input}`);
  }
}

/** Validate an integer option inside an inclusive range and apply its default. */
export function resolveIntegerOption(value: unknown, name: string, fallback: number, min: number, max: number): number {
  if (value === undefined) return fallback;
  assertInteger(value, name);
  if ((value as number) < min || (value as number) > max) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `${name} must be between ${min} and ${max}, received ${describeValue(value)}`);
  }
  return value as number;
}

/** Validate a string option against its supported values and apply its default. */
export function resolveChoice<T extends string>(value: unknown, name: string, fallback: T, choices: readonly T[]): T {
  if (value === undefined) return fallback;
  if (!choices.includes(value as T)) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `${name} must be one of ${choices.map((c) => `"${c}"`).join(", ")}, received ${describeValue(value)}`);
  }
  return value as T;
}

/** Validate a boolean option and apply its default. */
export function resolveFlag(value: unknown, name: string, fallback: boolean): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a boolean, received ${describeValue(value)}`);
  }
  return value;
}

/** Default decoded-size limit shared by the linear-time binary decoders. */
export const DEFAULT_DECODED_BYTES = 1_048_576;
/** Largest decoded size a caller may opt in to. */
export const MAX_DECODED_BYTES = 67_108_864;

export function assertDecodedSize(size: number, maxBytes: number): void {
  if (size > maxBytes) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `input decodes to ${size} bytes and exceeds the limit of ${maxBytes}`);
  }
}

/** Validated Unix milliseconds for a time-ordered identifier (48-bit). */
export const MAX_ID_TIMESTAMP = 0xffff_ffff_ffff;

export function resolveIdTimestamp(timestamp: unknown): number {
  let ms: number;
  if (timestamp instanceof Date) {
    ms = timestamp.getTime();
    if (!Number.isFinite(ms)) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", "options.timestamp must be a valid Date");
    }
  } else if (typeof timestamp === "number") {
    if (!Number.isInteger(timestamp)) {
      throw codedTypeError("ERR_NOT_INTEGER", `options.timestamp must be an integer millisecond timestamp, received ${describeValue(timestamp)}`);
    }
    ms = timestamp;
  } else {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.timestamp must be a number or Date, received ${describeValue(timestamp)}`);
  }
  if (ms < 0 || ms > MAX_ID_TIMESTAMP) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.timestamp must be between 0 and ${MAX_ID_TIMESTAMP}, received ${describeValue(ms)}`);
  }
  return ms;
}

/** Crockford Base32 symbols, shared by Base32 and ULID. */
export const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
