import { codedRangeError, codedTypeError } from "../../utils/errors";
import { getGraphemeSegmenter } from "../../utils/segmenter";
import { assertObject, describeValue } from "../../utils/validate";
import { resolveIntegerOption } from "./internal";

/** Options for {@link shortenAddress}. */
export interface ShortenAddressOptions {
  /** Characters kept at the start, 0 to 256. Default: 6 (`0x` plus four digits). */
  prefixLength?: number;
  /** Characters kept at the end, 0 to 256. Default: 4. */
  suffixLength?: number;
  /** Text between both parts, at most 16 UTF-16 units. Default: `"…"`. */
  ellipsis?: string;
}

const HEX_ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;
const ASCII_RE = /^[\x20-\x7e]*$/;

/**
 * True when `value` has the shape of an EVM address: lowercase `0x` and exactly 40 hexadecimal digits.
 * This is a shape check only. It does not verify an EIP-55 checksum, and says nothing about whether the account exists,
 * who controls it, or whether sending to it is safe.
 * @example isHexAddress("0x52908400098527886E0F7030069857D2E4169EE7") // true
 */
export function isHexAddress(value: unknown): value is string {
  return typeof value === "string" && value.length === 42 && HEX_ADDRESS_RE.test(value);
}

/**
 * Shortens an address for display, for example `0x5290…9EE7`. The input is returned unchanged when shortening would not
 * make it shorter. Counts user-perceived characters, so emoji and combining marks are never split.
 * Never compare or validate shortened text: different addresses can share it.
 * @example shortenAddress("0x52908400098527886E0F7030069857D2E4169EE7") // "0x5290…9EE7"
 */
export function shortenAddress(address: string, options: ShortenAddressOptions = {}): string {
  if (typeof address !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `address must be a string, received ${describeValue(address)}`);
  }
  assertObject(options, "options");
  const prefix = resolveIntegerOption(options.prefixLength, "options.prefixLength", 6, 0, 256);
  const suffix = resolveIntegerOption(options.suffixLength, "options.suffixLength", 4, 0, 256);
  const ellipsis = options.ellipsis === undefined ? "…" : options.ellipsis;
  if (typeof ellipsis !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.ellipsis must be a string, received ${describeValue(ellipsis)}`);
  }
  if (ellipsis.length > 16) throw codedRangeError("ERR_OUT_OF_RANGE", "options.ellipsis must be at most 16 UTF-16 units long");
  const split = (text: string): string[] =>
    ASCII_RE.test(text) ? text.split("") : Array.from(getGraphemeSegmenter().segment(text), (part) => part.segment);
  const characters = split(address);
  if (characters.length <= prefix + suffix + split(ellipsis).length) return address;
  return characters.slice(0, prefix).join("") + ellipsis + characters.slice(characters.length - suffix).join("");
}
