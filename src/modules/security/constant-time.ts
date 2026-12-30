import { codedTypeError } from "../../utils/errors";

/**
 * Runtime-neutral fixed-loop comparison for two strings (compared by UTF-16 code units) or two `Uint8Array` buffers.
 * Avoids short-circuiting on the first differing unit or byte and throws `TypeError` on invalid or mismatched input types.
 * Note: input lengths may leak through loop iteration count, and JavaScript JIT runtimes cannot guarantee strict
 * hardware-level constant-time execution.
 * @param a First secret string or byte buffer.
 * @param b Second secret string or byte buffer (must match `a`'s type).
 * @returns True if both inputs have identical UTF-16 code units or bytes.
 * @throws {TypeError} If arguments are not both strings or both Uint8Arrays.
 * @example constantTimeEqual("sig_abc", "sig_abc") // true
 */
export function constantTimeEqual(a: string | Uint8Array, b: string | Uint8Array): boolean {
  let left: Uint8Array;
  let right: Uint8Array;
  if (typeof a === "string" && typeof b === "string") {
    // Code units, not UTF-8: encoding maps every unpaired surrogate to U+FFFD and would equate different strings.
    const length = Math.max(a.length, b.length);
    let difference = a.length ^ b.length;
    for (let i = 0; i < length; i++) difference |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
    return difference === 0;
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
