import { codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import { toBytes } from "./internal";

const BASE64URL_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const BASE64URL_DECODE = /* @__PURE__ */ (() => {
  const table = new Int8Array(128).fill(-1);
  for (let i = 0; i < BASE64URL_ALPHABET.length; i++) {
    table[BASE64URL_ALPHABET.charCodeAt(i)] = i;
  }
  return table;
})();

/**
 * Encodes a UTF-8 string or `Uint8Array` into unpadded RFC 4648 §5 Base64URL text (`-` and `_`, no `=`).
 * Pure JavaScript with zero `Buffer` or `btoa` dependencies — identical across Node, Bun, Deno, browsers and Edge.
 * @example encodeBase64Url("hello world") // "aGVsbG8gd29ybGQ"
 */
export function encodeBase64Url(input: string | Uint8Array): string {
  const bytes = toBytes(input);
  const len = bytes.length;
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
  if (rem > 0) {
    const n = (bytes[i]! << 16) | ((bytes[i + 1] ?? 0) << 8);
    out += BASE64URL_ALPHABET[n >>> 18]! + BASE64URL_ALPHABET[(n >>> 12) & 63]!;
    if (rem === 2) out += BASE64URL_ALPHABET[(n >>> 6) & 63]!;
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
  const rem = len & 3;
  if (rem === 1) {
    throw codedTypeError("ERR_INVALID_FORMAT", "input is not valid unpadded base64url text (invalid length)");
  }

  const out = new Uint8Array(Math.floor((len * 3) / 4));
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

  if (rem > 0) {
    const n = (decodeChar(i) << 18) | (decodeChar(i + 1) << 12) | (rem === 3 ? decodeChar(i + 2) << 6 : 0);
    // Bits below the last whole byte must be zero, otherwise several texts would decode to the same bytes.
    if ((n & (rem === 3 ? 0xff : 0xffff)) !== 0) {
      throw codedTypeError("ERR_INVALID_FORMAT", "input has non-canonical trailing base64url bits");
    }
    out[outPos++] = n >>> 16;
    if (rem === 3) out[outPos] = n >>> 8;
  }

  return out;
}
