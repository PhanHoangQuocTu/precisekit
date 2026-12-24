import { codedTypeError } from "../../utils/errors";
import { encodeUtf8 } from "../../utils/utf8";

/**
 * Runtime-neutral constant-time comparison for two strings (UTF-8 encoded) or two `Uint8Array` buffers.
 * Avoids short-circuiting on the first differing byte; throws `TypeError` on invalid or mismatched input types.
 * @param a First secret string or byte buffer.
 * @param b Second secret string or byte buffer (must match `a`'s type).
 * @returns True if both inputs have identical byte contents.
 * @throws {TypeError} If arguments are not both strings or both Uint8Arrays.
 * @example constantTimeEqual("sig_abc", "sig_abc") // true
 */
export function constantTimeEqual(a: string | Uint8Array, b: string | Uint8Array): boolean {
  let left: Uint8Array;
  let right: Uint8Array;
  if (typeof a === "string" && typeof b === "string") {
    left = encodeUtf8(a);
    right = encodeUtf8(b);
  } else if (a instanceof Uint8Array && b instanceof Uint8Array) {
    left = a;
    right = b;
  } else {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", "constantTimeEqual requires two strings or two Uint8Arrays");
  }
  const maxLength = Math.max(left.length, right.length);
  let diff = left.length ^ right.length;
  for (let i = 0; i < maxLength; i++) {
    diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  }
  return diff === 0;
}
