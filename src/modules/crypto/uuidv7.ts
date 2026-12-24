import { codedRangeError, codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import { MAX_ID_TIMESTAMP, assertText, bytesToHex, getWebCrypto, resolveIdTimestamp } from "./internal";

/** Options for {@link generateUuidV7}. */
export interface UuidV7Options {
  /** Unix epoch timestamp in milliseconds or a valid Date. Default: `Date.now()`. */
  timestamp?: number | Date;
}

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
  let ms = resolveIdTimestamp(hasExplicitTimestamp ? options.timestamp : Date.now());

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
        if (lastUuidV7Ms >= MAX_ID_TIMESTAMP) {
          lastUuidV7Seq = 0x0fff;
          throw codedRangeError("ERR_OUT_OF_RANGE", `options.timestamp must be between 0 and ${MAX_ID_TIMESTAMP}, received ${describeValue(lastUuidV7Ms + 1)}`);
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

const UUIDV7_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/**
 * Reads the Unix millisecond timestamp of an RFC 9562 UUIDv7 in either letter case. Any other version, variant or layout
 * throws `ERR_INVALID_FORMAT`.
 * @example extractUuidV7Timestamp("017f22e2-79b0-7cc3-98c4-dc0c0c07398f") // 1645557742000
 */
export function extractUuidV7Timestamp(uuid: string): number {
  assertText(uuid, "uuid");
  if (uuid.length !== 36 || !UUIDV7_RE.test(uuid)) {
    throw codedTypeError("ERR_INVALID_FORMAT", "uuid must be an RFC 9562 version 7 UUID");
  }
  return Number.parseInt(uuid.slice(0, 8) + uuid.slice(9, 13), 16);
}
