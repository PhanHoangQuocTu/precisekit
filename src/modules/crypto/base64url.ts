import { codedTypeError } from "../../utils/errors";
import { encodeUtf8 } from "../../utils/utf8";
import { describeValue } from "../../utils/validate";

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
