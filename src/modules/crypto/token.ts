import { codedRangeError, codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import type { BinaryEncoding } from "./internal";
import { bytesToHex, getWebCrypto, resolveEncoding } from "./internal";
import { encodeBase64Url } from "./base64url";

/** Options for {@link generateToken}. */
export interface GenerateTokenOptions {
  /** Output encoding. Default: `"base64url"`. */
  encoding?: BinaryEncoding;
}

/**
 * Generates a cryptographically strong random token using `crypto.getRandomValues`.
 * Defaults to 32 random bytes (256 bits) encoded as unpadded Base64URL (43 chars).
 * @example generateToken(16, { encoding: "hex" }) // 32 lowercase hex chars
 */
export function generateToken(byteLength = 32, options: GenerateTokenOptions = {}): string {
  if (typeof byteLength !== "number" || !Number.isFinite(byteLength)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `byteLength must be a finite integer, received ${describeValue(byteLength)}`);
  }
  if (!Number.isInteger(byteLength)) {
    throw codedTypeError("ERR_NOT_INTEGER", `byteLength must be an integer, received ${describeValue(byteLength)}`);
  }
  if (byteLength < 1 || byteLength > 1024) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `byteLength must be between 1 and 1024, received ${describeValue(byteLength)}`);
  }
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const encoding = resolveEncoding(options.encoding, "base64url");
  const bytes = new Uint8Array(byteLength);
  getWebCrypto().getRandomValues(bytes);
  return encoding === "hex" ? bytesToHex(bytes) : encodeBase64Url(bytes);
}
