import { codedTypeError } from "../../utils/errors";
import { assertObject } from "../../utils/validate";
import {
  CROCKFORD,
  DEFAULT_DECODED_BYTES,
  MAX_DECODED_BYTES,
  assertDecodedSize,
  assertText,
  resolveChoice,
  resolveFlag,
  resolveIntegerOption,
  toBytes,
} from "./internal";

/** `"rfc4648"` is `A-Z2-7`; `"crockford"` is `0-9A-Z` without `I`, `L`, `O` and `U`. */
export type Base32Alphabet = "rfc4648" | "crockford";

/** Options for {@link encodeBase32}. */
export interface EncodeBase32Options {
  /** Default: `"rfc4648"`. */
  alphabet?: Base32Alphabet;
  /** Pad with `=` to a multiple of 8 characters. Default: `true` for `"rfc4648"`, `false` for `"crockford"`. */
  padding?: boolean;
}

/** Options for {@link decodeBase32}. */
export interface DecodeBase32Options {
  /** Default: `"rfc4648"`. The alphabet is never guessed from the input. */
  alphabet?: Base32Alphabet;
  /** Largest decoded size in bytes (up to 64 MiB). Default: 1,048,576. */
  maxBytes?: number;
}

const RFC4648 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const ALPHABETS: readonly Base32Alphabet[] = ["rfc4648", "crockford"];

/**
 * Encodes bytes (or the UTF-8 bytes of a string) as uppercase Base32.
 * @example encodeBase32("foobar") // "MZXW6YTBOI======"
 */
export function encodeBase32(input: string | Uint8Array, options: EncodeBase32Options = {}): string {
  assertObject(options, "options");
  const alphabet = resolveChoice(options.alphabet, "options.alphabet", "rfc4648", ALPHABETS);
  const padding = resolveFlag(options.padding, "options.padding", alphabet === "rfc4648");
  const symbols = alphabet === "rfc4648" ? RFC4648 : CROCKFORD;
  const bytes = toBytes(input);
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < bytes.length; i++) {
    buffer = ((buffer << 8) | bytes[i]!) & 0xfff;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += symbols[(buffer >>> bits) & 31]!;
    }
  }
  if (bits > 0) out += symbols[(buffer << (5 - bits)) & 31]!;
  return padding ? out.padEnd(Math.ceil(out.length / 8) * 8, "=") : out;
}

/**
 * Strictly decodes Base32 in either letter case. Input may carry complete `=` padding or none. Wrong padding, impossible
 * lengths, foreign characters and non-zero trailing bits throw `ERR_INVALID_FORMAT`. With `"crockford"`, `I` and `L` read
 * as `1` and `O` as `0`, as that specification requires; hyphens and check symbols are not supported.
 * @example decodeBase32("MZXW6===") // UTF-8 bytes of "foo"
 */
export function decodeBase32(input: string, options: DecodeBase32Options = {}): Uint8Array {
  assertText(input, "input");
  assertObject(options, "options");
  const alphabet = resolveChoice(options.alphabet, "options.alphabet", "rfc4648", ALPHABETS);
  const maxBytes = resolveIntegerOption(options.maxBytes, "options.maxBytes", DEFAULT_DECODED_BYTES, 1, MAX_DECODED_BYTES);
  let length = input.length;
  while (length > 0 && input.length - length < 7 && input.charCodeAt(length - 1) === 61) length--;
  const tail = length % 8;
  const padded = length !== input.length;
  if ((padded && (input.length % 8 !== 0 || tail === 0)) || tail === 1 || tail === 3 || tail === 6) {
    throw codedTypeError("ERR_INVALID_FORMAT", "input must have a valid Base32 length and either complete padding or none");
  }
  const size = Math.floor((length * 5) / 8);
  assertDecodedSize(size, maxBytes);
  const symbols = alphabet === "rfc4648" ? RFC4648 : CROCKFORD;
  const lookup = new Int8Array(128).fill(-1);
  for (let i = 0; i < 32; i++) {
    lookup[symbols.charCodeAt(i)] = i;
    lookup[symbols.charCodeAt(i) | 32] = i;
  }
  if (alphabet === "crockford") {
    for (const alias of "IiLl") lookup[alias.charCodeAt(0)] = 1;
    for (const alias of "Oo") lookup[alias.charCodeAt(0)] = 0;
  }
  const out = new Uint8Array(size);
  let buffer = 0;
  let bits = 0;
  let written = 0;
  for (let i = 0; i < length; i++) {
    const value = lookup[input.charCodeAt(i)] ?? -1;
    if (value < 0) throw codedTypeError("ERR_INVALID_FORMAT", `input must contain only Base32 characters; invalid character at index ${i}`);
    buffer = ((buffer << 5) | value) & 0xfff;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out[written++] = (buffer >>> bits) & 255;
    }
  }
  if ((buffer & ((1 << bits) - 1)) !== 0) {
    throw codedTypeError("ERR_INVALID_FORMAT", "input must not have non-zero trailing bits");
  }
  return out;
}
