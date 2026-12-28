// Lazy, fixed-size caches: constructing ICU segmenters on every call roughly
// doubled repeated legacy text-operation time in benchmark-cleaning.mjs.
// No text or user options are retained, and importing does not require Intl.
let graphemeSegmenter: Intl.Segmenter | undefined;
let wordSegmenter: Intl.Segmenter | undefined;

export function getGraphemeSegmenter(): Intl.Segmenter {
  return graphemeSegmenter ??= new Intl.Segmenter("en", { granularity: "grapheme" });
}

export function getWordSegmenter(): Intl.Segmenter {
  return wordSegmenter ??= new Intl.Segmenter("en", { granularity: "word" });
}

const CHUNK = 1024;

/**
 * Splits text into graphemes. Node.js 20 needs quadratic time to iterate one long segmentation, so the text is segmented in
 * bounded chunks. Every chunk starts at a grapheme boundary, never splits a surrogate pair, and leaves its last, possibly
 * incomplete grapheme to the next one, which gives the same boundaries as a single pass.
 */
export function splitGraphemes(text: string): string[] {
  const segmenter = getGraphemeSegmenter();
  const graphemes: string[] = [];
  let start = 0;
  let size = CHUNK;
  while (start < text.length) {
    let end = Math.min(start + size, text.length);
    if (end < text.length && (text.charCodeAt(end - 1) & 0xfc00) === 0xd800) end++;
    const parts = Array.from(segmenter.segment(text.slice(start, end)), (part) => part.segment);
    if (end < text.length) {
      const last = parts.pop() as string;
      if (parts.length === 0) {
        size *= 2; // one grapheme longer than the chunk
        continue;
      }
      end -= last.length;
    }
    for (const part of parts) graphemes.push(part);
    start = end;
    size = CHUNK;
  }
  return graphemes;
}

const isExtraHardWordSeparator = (code: number): boolean =>
  code === 0x0d || code === 0x21 || code === 0x3b || code === 0x3f || code === 0x7c ||
  code === 0x3000 || code === 0x3001 || code === 0x3002 ||
  (code >= 0x3008 && code <= 0x3011) ||
  code === 0xff01 || code === 0xff08 || code === 0xff09 || code === 0xff0c || code === 0xff1b || code === 0xff1f;

/** Yields consecutive pieces of about one chunk that end after a hard word separator, where no word can continue. */
export function* wordChunks(text: string): Generator<string> {
  let start = 0;
  for (let i = CHUNK; i < text.length; i++) {
    const code = text.charCodeAt(i);
    // A comma may join digits, but cannot join two ASCII letters under English word rules.
    const comma = code === 44 && /[A-Za-z]/.test(text.charAt(i - 1)) && /[A-Za-z]/.test(text.charAt(i + 1));
    if (!comma && code !== 0x20 && code !== 0x0a && code !== 9 && code !== 0xa0 && code !== 47 && !isExtraHardWordSeparator(code)) continue;
    yield text.slice(start, i + 1);
    start = i + 1;
    i += CHUNK;
  }
  yield text.slice(start);
}
