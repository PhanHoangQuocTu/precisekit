import { codedTypeError } from "../../utils/errors";
import { assertObject } from "../../utils/validate";
import {
  DEFAULT_DECODED_BYTES,
  MAX_DECODED_BYTES,
  assertDecodedSize,
  assertText,
  bytesToHex,
  resolveChoice,
  resolveFlag,
  resolveIntegerOption,
  toBytes,
} from "./internal";

/** Options for {@link encodeHex}. */
export interface EncodeHexOptions {
  /** Prepend `0x`. Default: `false`. */
  prefix?: boolean;
}

/** Options for {@link decodeHex}. */
export interface DecodeHexOptions {
  /** Whether a lowercase `0x` prefix is accepted, demanded or refused. Default: `"optional"`. */
  prefix?: "optional" | "required" | "forbidden";
  /** Largest decoded size in bytes (up to 64 MiB). Default: 1,048,576. */
  maxBytes?: number;
}

const nibble = (code: number): number => {
  if (code >= 48 && code <= 57) return code - 48;
  const lower = code | 32;
  return lower >= 97 && lower <= 102 ? lower - 87 : -1;
};

/**
 * Encodes bytes (or the UTF-8 bytes of a string) as lowercase hexadecimal text.
 * @example encodeHex(new Uint8Array([222, 173]), { prefix: true }) // "0xdead"
 */
export function encodeHex(input: string | Uint8Array, options: EncodeHexOptions = {}): string {
  assertObject(options, "options");
  const prefix = resolveFlag(options.prefix, "options.prefix", false);
  return (prefix ? "0x" : "") + bytesToHex(toBytes(input));
}

/**
 * Strictly decodes hexadecimal text in either letter case. Odd lengths, whitespace, `0X` and other characters throw
 * `ERR_INVALID_FORMAT`; input larger than `maxBytes` throws `ERR_OUT_OF_RANGE` before any allocation.
 * @example decodeHex("0xDEad") // Uint8Array [222, 173]
 */
export function decodeHex(input: string, options: DecodeHexOptions = {}): Uint8Array {
  assertText(input, "input");
  assertObject(options, "options");
  const prefix = resolveChoice(options.prefix, "options.prefix", "optional", ["optional", "required", "forbidden"]);
  const maxBytes = resolveIntegerOption(options.maxBytes, "options.maxBytes", DEFAULT_DECODED_BYTES, 1, MAX_DECODED_BYTES);
  const prefixed = input.startsWith("0x");
  if (prefix === "required" && !prefixed) throw codedTypeError("ERR_INVALID_FORMAT", 'input must start with "0x"');
  if (prefix === "forbidden" && prefixed) throw codedTypeError("ERR_INVALID_FORMAT", 'input must not start with "0x"');
  const start = prefixed ? 2 : 0;
  const digits = input.length - start;
  if (digits % 2 !== 0) throw codedTypeError("ERR_INVALID_FORMAT", "input must contain an even number of hexadecimal digits");
  assertDecodedSize(digits / 2, maxBytes);
  const out = new Uint8Array(digits / 2);
  for (let i = 0; i < out.length; i++) {
    const high = nibble(input.charCodeAt(start + 2 * i));
    const low = nibble(input.charCodeAt(start + 2 * i + 1));
    if (high < 0 || low < 0) {
      throw codedTypeError("ERR_INVALID_FORMAT", `input must contain only hexadecimal digits; invalid character near index ${start + 2 * i}`);
    }
    out[i] = (high << 4) | low;
  }
  return out;
}
