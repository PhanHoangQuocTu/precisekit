import { codedRangeError, codedTypeError } from "../../utils/errors";
import { assertObject } from "../../utils/validate";
import { CROCKFORD, MAX_ID_TIMESTAMP, assertText, getWebCrypto, resolveIdTimestamp } from "./internal";

/** Options for {@link generateUlid}. */
export interface UlidOptions {
  /** Unix milliseconds or a valid Date. Passing it makes the call stateless. Default: the current time. */
  timestamp?: number | Date;
}

const MAX_BACKWARD_DRIFT_MS = 10_000;
/** 2^80, written as a literal so bundlers can drop it when unused. */
const RANDOM_LIMIT = 1_208_925_819_614_629_174_706_176n;
const ULID_RE = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/i;

let lastMs = -1;
let lastRandom = 0n;

const randomBits = (): bigint => {
  const bytes = new Uint8Array(10);
  getWebCrypto().getRandomValues(bytes);
  let value = 0n;
  for (const byte of bytes) value = (value << 8n) | BigInt(byte);
  return value;
};

const render = (ms: number, random: bigint): string => {
  let value = (BigInt(ms) << 80n) | random;
  let out = "";
  for (let i = 0; i < 26; i++) {
    out = CROCKFORD[Number(value & 31n)]! + out;
    value >>= 5n;
  }
  return out;
};

/**
 * Generates a canonical uppercase ULID: a 48-bit Unix millisecond timestamp followed by 80 bits from Web Crypto.
 *
 * Without `options.timestamp`, IDs from one loaded copy of this module are strictly increasing: within a millisecond, or
 * while the clock is up to 10 s behind, the random part is incremented by one; if it overflows, the ID moves to the next
 * millisecond. A larger backward clock change restarts from the current time, so order is not kept across it. Other
 * processes, workers and separately bundled copies are not ordered against each other.
 * With `options.timestamp`, the call neither reads nor changes that state; its random part is still random.
 * @example generateUlid() // "01JFV3M8Q2D4W6X8Z0A1B2C3D4"
 */
export function generateUlid(options: UlidOptions = {}): string {
  assertObject(options, "options");
  if (options.timestamp !== undefined) return render(resolveIdTimestamp(options.timestamp), randomBits());
  const now = resolveIdTimestamp(Date.now());
  if (now > lastMs || lastMs - now > MAX_BACKWARD_DRIFT_MS) {
    const random = randomBits();
    lastMs = now;
    lastRandom = random;
  } else if (lastRandom + 1n < RANDOM_LIMIT) {
    lastRandom++;
  } else {
    if (lastMs >= MAX_ID_TIMESTAMP) {
      throw codedRangeError("ERR_OUT_OF_RANGE", "ULID space for the largest supported timestamp is exhausted");
    }
    const random = randomBits();
    lastMs++;
    lastRandom = random;
  }
  return render(lastMs, lastRandom);
}

/**
 * Reads the Unix millisecond timestamp of a ULID in either letter case. Text that is not a canonical 26-character ULID
 * (including the ambiguous letters I, L, O, U and values above 48 timestamp bits) throws `ERR_INVALID_FORMAT`.
 * @example extractUlidTimestamp("01ARZ3NDEKTSV4RRFFQ69G5FAV") // 1469922850259
 */
export function extractUlidTimestamp(ulid: string): number {
  assertText(ulid, "ulid");
  if (ulid.length !== 26 || !ULID_RE.test(ulid)) {
    throw codedTypeError("ERR_INVALID_FORMAT", "ulid must be a 26-character Crockford Base32 ULID");
  }
  let ms = 0;
  for (let i = 0; i < 10; i++) ms = ms * 32 + CROCKFORD.indexOf(ulid[i]!.toUpperCase());
  return ms;
}
