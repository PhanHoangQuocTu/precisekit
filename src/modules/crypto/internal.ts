import { codedRangeError, codedTypeError } from "../../utils/errors";
import { encodeUtf8 } from "../../utils/utf8";
import { describeValue } from "../../utils/validate";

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
