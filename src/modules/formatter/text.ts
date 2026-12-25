import { codedTypeError, codedRangeError } from "../../utils/errors";
import { getGraphemeSegmenter, splitGraphemes } from "../../utils/segmenter";
import { describeValue } from "../../utils/validate";

const PRINTABLE_ASCII = /^[\x20-\x7E]*$/;

function assertText(value: unknown, name = "text"): asserts value is string {
  if (typeof value !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a string, received ${describeValue(value)}`);
}
function graphemes(text: string, name = "text"): string[] {
  assertText(text, name);
  if (text.length === 0) return [];
  if (PRINTABLE_ASCII.test(text)) return text.split("");
  return splitGraphemes(text);
}
function assertLength(value: number, name: string): void {
  if (!Number.isSafeInteger(value)) throw codedTypeError("ERR_INVALID_ARG_TYPE", `${name} must be a safe integer, received ${describeValue(value)}`);
  if (value < 0) throw codedRangeError("ERR_OUT_OF_RANGE", `${name} must be non-negative, received ${describeValue(value)}`);
}
function assertOptions(options: unknown): void {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
}

/** Options for {@link truncateText}. */
export interface TruncateTextOptions {
  ellipsis?: string;
  /** Avoid splitting the last whitespace-delimited word where possible. */
  preserveWords?: boolean;
}

/** maxLength includes the ellipsis and counts user-perceived characters. */
export function truncateText(text: string, maxLength: number, options: TruncateTextOptions = {}): string {
  const chars = graphemes(text);
  assertLength(maxLength, "maxLength");
  assertOptions(options);
  const { ellipsis = "...", preserveWords = false } = options;
  const marker = graphemes(ellipsis, "options.ellipsis");
  if (chars.length <= maxLength) return text;
  if (marker.length >= maxLength) return marker.slice(0, maxLength).join("");
  const length = maxLength - marker.length;
  let prefix = chars.slice(0, length).join("");
  if (preserveWords && !/\s/u.test(chars[length] ?? "")) {
    let end = prefix.length;
    while (end > 0 && !/\s/u.test(prefix.charAt(end - 1))) end--;
    if (end > 0) prefix = prefix.slice(0, end);
  }
  return (preserveWords ? prefix.trimEnd() : prefix) + ellipsis;
}

/** Options for {@link shortenString}, configuring kept prefix/suffix grapheme counts and separator. */
export interface ShortenStringOptions {
  startLength?: number;
  endLength?: number;
  separator?: string;
}

/** Keep both ends of an identifier. Does not expand an already short string. */
export function shortenString(text: string, options: ShortenStringOptions = {}): string {
  const chars = graphemes(text);
  assertOptions(options);
  const { startLength = 4, endLength = 4, separator = "..." } = options;
  assertLength(startLength, "startLength");
  assertLength(endLength, "endLength");
  const marker = graphemes(separator, "options.separator");
  if (chars.length <= startLength + endLength + marker.length) return text;
  return chars.slice(0, startLength).join("") + separator
    + (endLength === 0 ? "" : chars.slice(-endLength).join(""));
}

/**
 * Trims `text` and collapses every run of Unicode whitespace into one space.
 * Throws `TypeError` when `text` is not a string.
 * @example normalizeWhitespace("  a \n\t b  ") // "a b"
 */
export function normalizeWhitespace(text: string): string {
  assertText(text);
  return text.trim().replace(/\s+/gu, " ");
}

// Combining marks used by Latin, Greek and Cyrillic diacritics. Marks from
// other scripts (Devanagari, Thai, Arabic...) are vowel signs, not accents.
const LATIN_MARKS = /[\u0300-\u036f\u1ab0-\u1aff\u1dc0-\u1dff\u20d0-\u20ff\ufe20-\ufe2f]/g;
// Letters with strokes or ligatures that do not decompose under NFD.
const TRANSLITERATIONS: Record<string, string> = {
  "đ": "d", "Đ": "D", "ð": "d", "Ð": "D", "ø": "o", "Ø": "O", "ł": "l", "Ł": "L",
  "ħ": "h", "Ħ": "H", "ı": "i", "ß": "ss", "ẞ": "SS", "æ": "ae", "Æ": "AE",
  "œ": "oe", "Œ": "OE", "þ": "th", "Þ": "Th",
};
const TRANSLITERATION_PATTERN = /[đĐðÐøØłŁħĦıßẞæÆœŒþÞ]/g;

/** Strips Latin-style accents and transliterates letters such as đ, ø, ł and ß. Other scripts are left intact. */
export function removeDiacritics(text: string): string {
  assertText(text);
  return text
    .normalize("NFD")
    .replace(LATIN_MARKS, "")
    .normalize("NFC")
    .replace(TRANSLITERATION_PATTERN, char => TRANSLITERATIONS[char] ?? char);
}

/** Unicode slug: retains letters, marks and numbers from non-Latin scripts. */
export function slugify(text: string): string {
  const slug = removeDiacritics(text).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-");
  const start = slug.charCodeAt(0) === 45 ? 1 : 0;
  const end = slug.length > start && slug.charCodeAt(slug.length - 1) === 45 ? slug.length - 1 : slug.length;
  return start === 0 && end === slug.length ? slug : slug.slice(start, end);
}

/** Uppercase the first grapheme; leave the remaining text unchanged. */
export function capitalize(text: string, locale?: Intl.LocalesArgument): string {
  assertText(text);
  if (!text) return "";
  if (locale === undefined) {
    const c0 = text.charCodeAt(0);
    if (c0 >= 0x20 && c0 <= 0x7e && c0 !== 105 && (text.length === 1 || (text.charCodeAt(1) >= 0x20 && text.charCodeAt(1) <= 0x7e))) {
      return c0 >= 97 && c0 <= 122 ? text.charAt(0).toUpperCase() + text.slice(1) : text;
    }
  }
  const first = getGraphemeSegmenter().segment(text).containing(0)!.segment;
  return first.toLocaleUpperCase(locale) + text.slice(first.length);
}

/** Options for {@link maskString}, configuring visible prefix/suffix grapheme counts and mask character. */
export interface MaskStringOptions {
  visibleStart?: number;
  visibleEnd?: number;
  mask?: string;
}

/** Presentation helper, not encryption or secure redaction. */
export function maskString(text: string, options: MaskStringOptions = {}): string {
  const chars = graphemes(text);
  assertOptions(options);
  const { visibleStart = 0, visibleEnd = 4, mask = "*" } = options;
  assertLength(visibleStart, "visibleStart");
  assertLength(visibleEnd, "visibleEnd");
  if (graphemes(mask, "options.mask").length !== 1) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.mask must contain exactly one grapheme, received ${describeValue(mask)}`);
  }
  return chars.map((char, index) =>
    index < visibleStart || index >= chars.length - visibleEnd ? char : mask
  ).join("");
}
/** Escape every character with a special meaning in a regular expression, so `text` matches literally: `new RegExp(escapeRegExp("a.b*"))`. Safe inside character classes and with the `u` flag. */
export function escapeRegExp(text: string): string {
  assertText(text);
  return text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&").replace(/-/g, "\\x2d");
}
