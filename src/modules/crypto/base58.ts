import { codedRangeError, codedTypeError } from "../../utils/errors";
import { assertObject } from "../../utils/validate";
import { assertDecodedSize, assertText, resolveChoice, resolveIntegerOption, toBytes } from "./internal";

/** Symbol order used by Bitcoin-style or XRP Ledger-style Base58 text. */
export type Base58Alphabet = "bitcoin" | "ripple";

/** Options for {@link encodeBase58} and {@link decodeBase58}. */
export interface Base58Options {
  /** Default: `"bitcoin"`. */
  alphabet?: Base58Alphabet;
  /** Largest binary size in bytes, from 1 to the hard limit of 4,096. Default: 4,096. */
  maxBytes?: number;
}

const BITCOIN = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const RIPPLE = "rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz";
const MAX_BYTES = 4096;
/** Encoded characters per byte, rounded up: log(256) / log(58) = 1.36565... */
const CHARS_PER_BYTE = 1.3657;
const ENCODE_LIMB = 656_356_768; // 58^5
const DECODE_LIMB = 16_777_216; // 2^24

const resolveBase58 = (options: Base58Options): { symbols: string; maxBytes: number } => {
  assertObject(options, "options");
  const alphabet = resolveChoice(options.alphabet, "options.alphabet", "bitcoin", ["bitcoin", "ripple"]);
  return {
    symbols: alphabet === "bitcoin" ? BITCOIN : RIPPLE,
    maxBytes: resolveIntegerOption(options.maxBytes, "options.maxBytes", MAX_BYTES, 1, MAX_BYTES),
  };
};

/** In place: `limbs = limbs * factor + carry`, little-endian in `base`. Products stay below 2^53. */
const multiplyAdd = (limbs: number[], factor: number, carry: number, base: number): void => {
  for (let i = 0; i < limbs.length; i++) {
    const value = limbs[i]! * factor + carry;
    carry = Math.floor(value / base);
    limbs[i] = value - carry * base;
  }
  if (carry > 0) limbs.push(carry);
};

/**
 * Encodes bytes (or the UTF-8 bytes of a string) as Base58, keeping each leading zero byte as the alphabet's first symbol.
 * This is plain Base58 without a checksum. Time is quadratic, so input is limited to 4,096 bytes.
 * @example encodeBase58("Hello World!") // "2NEpo7TZRRrLZSi2U"
 */
export function encodeBase58(input: string | Uint8Array, options: Base58Options = {}): string {
  const { symbols, maxBytes } = resolveBase58(options);
  // UTF-8 is never shorter than UTF-16, so oversized text is refused without encoding it.
  const bytes = typeof input === "string" && input.length > maxBytes ? undefined : toBytes(input);
  if (!bytes || bytes.length > maxBytes) throw codedRangeError("ERR_OUT_OF_RANGE", `input exceeds the limit of ${maxBytes} bytes`);
  let zeros = 0;
  while (zeros < bytes.length && bytes[zeros] === 0) zeros++;
  const limbs: number[] = [];
  for (let i = zeros; i < bytes.length; i++) multiplyAdd(limbs, 256, bytes[i]!, ENCODE_LIMB);
  let digits = "";
  for (let i = 0; i < limbs.length; i++) {
    let limb = limbs[i]!;
    const last = i === limbs.length - 1;
    for (let d = 0; last ? limb > 0 : d < 5; d++) {
      digits = symbols[limb % 58]! + digits;
      limb = Math.floor(limb / 58);
    }
  }
  return symbols[0]!.repeat(zeros) + digits;
}

/**
 * Strictly decodes Base58 text without a checksum. Foreign characters throw `ERR_INVALID_FORMAT`. Oversized input throws
 * `ERR_OUT_OF_RANGE` from a length bound, before the quadratic conversion starts.
 * @example decodeBase58("2NEpo7TZRRrLZSi2U") // UTF-8 bytes of "Hello World!"
 */
export function decodeBase58(input: string, options: Base58Options = {}): Uint8Array {
  assertText(input, "input");
  const { symbols, maxBytes } = resolveBase58(options);
  if (input.length > Math.ceil(maxBytes * CHARS_PER_BYTE)) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `input exceeds the limit of ${maxBytes} decoded bytes`);
  }
  let zeros = 0;
  while (zeros < input.length && input[zeros] === symbols[0]) zeros++;
  const limbs: number[] = [];
  for (let i = zeros; i < input.length; i++) {
    const value = symbols.indexOf(input[i]!);
    if (value < 0) throw codedTypeError("ERR_INVALID_FORMAT", `input must contain only Base58 characters; invalid character at index ${i}`);
    multiplyAdd(limbs, 58, value, DECODE_LIMB);
  }
  const tail: number[] = [];
  for (const limb of limbs) tail.push(limb & 255, (limb >>> 8) & 255, limb >>> 16);
  while (tail.length > 0 && tail[tail.length - 1] === 0) tail.pop();
  assertDecodedSize(zeros + tail.length, maxBytes);
  const out = new Uint8Array(zeros + tail.length);
  for (let i = 0; i < tail.length; i++) out[out.length - 1 - i] = tail[i]!;
  return out;
}
