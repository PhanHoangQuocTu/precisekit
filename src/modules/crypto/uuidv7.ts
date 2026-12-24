import { codedRangeError, codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import { bytesToHex, getWebCrypto } from "./internal";

/** Options for {@link generateUuidV7}. */
export interface UuidV7Options {
  /** Unix epoch timestamp in milliseconds or a valid Date. Default: `Date.now()`. */
  timestamp?: number | Date;
}

const MAX_UUIDV7_TIMESTAMP = 0xffff_ffff_ffff;
const MAX_UUIDV7_BACKWARD_DRIFT_MS = 10_000;
let lastUuidV7Ms = -1;
let lastUuidV7Seq = 0;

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
