let cachedEncoder: TextEncoder | undefined;

/** Encodes a string into UTF-8 bytes without import-time work; falls back to pure JS when TextEncoder is absent. */
export function encodeUtf8(value: string): Uint8Array {
  if (typeof TextEncoder === "function") {
    cachedEncoder ??= new TextEncoder();
    return cachedEncoder.encode(value);
  }
  const bytes: number[] = [];
  for (const character of value) {
    let code = character.codePointAt(0)!;
    if (code >= 0xd800 && code <= 0xdfff) code = 0xfffd; // iteration only yields a surrogate when it is unpaired
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

const NON_ASCII = /[^\x00-\x7f]/;

/**
 * Returns the exact UTF-8 byte length of a string without import-time work or buffer allocation.
 * Short strings run a direct code-unit loop; longer strings take a fast ASCII regex check before
 * falling back to exact UTF-16 surrogate-aware byte counting (matching `TextEncoder`).
 */
export function utf8ByteLength(value: string): number {
  const len = value.length;
  if (len >= 128 && !NON_ASCII.test(value)) return len;
  let bytes = 0;
  for (let i = 0; i < len; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x80) {
      bytes += 1;
    } else if (code < 0x800) {
      bytes += 2;
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < len) {
      const next = value.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        bytes += 4;
        i++;
      } else {
        bytes += 3;
      }
    } else {
      bytes += 3;
    }
  }
  return bytes;
}
