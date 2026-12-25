import { describeValue } from "../../utils/validate";
import { codedTypeError } from "../../utils/errors";
import { getWordSegmenter, splitGraphemes, wordChunks } from "../../utils/segmenter";

function assertText(value: unknown): asserts value is string {
  if (typeof value !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `text must be a string, received ${describeValue(value)}`);
}

/** Split on separators and camelCase / acronym boundaries, keeping Unicode letters. */
function splitWords(text: string): string[] {
  assertText(text);
  return text
    .replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, "$1 $2")
    .replace(/(\p{Lu})(?=\p{Lu}\p{Ll})/gu, "$1 ") // no \p{Lu}+ here: it is quadratic on long uppercase text
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}

const upperFirst = (word: string): string => {
  const [first = "", ...rest] = Array.from(word);
  return first.toLocaleUpperCase() + rest.join("");
};

/**
 * Single-pass O(n) ASCII case transformer matching `splitWords` word boundaries exactly.
 * Returns `undefined` if any non-ASCII code unit (>= 128) is encountered so the caller
 * falls back to full Unicode `splitWords` (preserving accents, Vietnamese, combining marks, etc.).
 */
function transformAsciiCase(
  text: string,
  separator: string,
  capitalizeFirst: boolean,
  capitalizeRest: boolean,
): string | undefined {
  const len = text.length;
  let out = "";
  let hasWord = false;
  let i = 0;

  while (i < len) {
    const first = text.charCodeAt(i);
    if (first >= 128) return undefined;
    const firstIsUpper = first >= 65 && first <= 90;
    const firstIsLower = first >= 97 && first <= 122;
    const firstIsDigit = first >= 48 && first <= 57;
    if (!firstIsUpper && !firstIsLower && !firstIsDigit) {
      i++;
      continue;
    }

    const start = i;
    let prevIsUpper = firstIsUpper;
    let prevIsLowerOrDigit = firstIsLower || firstIsDigit;
    let hasUpperAfterFirst = false;
    i++;

    while (i < len) {
      const code = text.charCodeAt(i);
      if (code >= 128) return undefined;
      const isUpper = code >= 65 && code <= 90;
      const isLower = code >= 97 && code <= 122;
      const isDigit = code >= 48 && code <= 57;
      if (!isUpper && !isLower && !isDigit) break;
      if (isUpper) {
        if (prevIsLowerOrDigit) break;
        if (prevIsUpper && i + 1 < len) {
          const next = text.charCodeAt(i + 1);
          if (next >= 128) return undefined;
          if (next >= 97 && next <= 122) break;
        }
        hasUpperAfterFirst = true;
      }
      prevIsUpper = isUpper;
      prevIsLowerOrDigit = isLower || isDigit;
      i++;
    }

    if (hasWord && separator.length > 0) out += separator;
    const wantUpper = hasWord ? capitalizeRest : capitalizeFirst;
    if (wantUpper || firstIsUpper) {
      const head = wantUpper
        ? (firstIsLower ? String.fromCharCode(first - 32) : String.fromCharCode(first))
        : String.fromCharCode(first + 32);
      const rest = hasUpperAfterFirst ? text.slice(start + 1, i).toLowerCase() : text.slice(start + 1, i);
      out += head + rest;
    } else {
      out += text.slice(start, i);
    }
    hasWord = true;
  }

  return out;
}

function applyCase(text: string, separator: string, capitalizeFirst: boolean, capitalizeRest: boolean): string {
  assertText(text);
  const ascii = transformAsciiCase(text, separator, capitalizeFirst, capitalizeRest);
  if (ascii !== undefined) return ascii;
  return splitWords(text)
    .map((word, index) => {
      const lower = word.toLowerCase();
      return (index === 0 ? capitalizeFirst : capitalizeRest) ? upperFirst(lower) : lower;
    })
    .join(separator);
}

/** "hello world" -> "helloWorld" */
export function camelCase(text: string): string {
  return applyCase(text, "", false, true);
}

/** "hello world" -> "HelloWorld" */
export function pascalCase(text: string): string {
  return applyCase(text, "", true, true);
}

/** "Hello World" -> "hello-world" */
export function kebabCase(text: string): string {
  return applyCase(text, "-", false, false);
}

/** "Hello World" -> "hello_world" */
export function snakeCase(text: string): string {
  return applyCase(text, "_", false, false);
}

/** "hello-world" -> "Hello World" */
export function titleCase(text: string): string {
  return applyCase(text, " ", true, true);
}

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
};
const HTML_UNESCAPES: Record<string, string> = {
  "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&#x27;": "'",
};

/** Escapes & < > " ' so text can be placed inside HTML content or attributes. */
export function escapeHtml(text: string): string {
  assertText(text);
  return text.replace(/[&<>"']/g, char => HTML_ESCAPES[char] ?? char);
}

/** Reverses escapeHtml in a single pass, so "&amp;lt;" becomes "&lt;", not "<". */
export function unescapeHtml(text: string): string {
  assertText(text);
  return text.replace(/&(?:amp|lt|gt|quot|#39|#x27);/g, entity => HTML_UNESCAPES[entity] ?? entity);
}

/**
 * Counts words by Unicode word boundaries, so punctuation and emoji are ignored.
 * On Node.js 20 very long text without any space or line feed takes quadratic time in `Intl.Segmenter`; limit its length first.
 */
export function countWords(text: string): number {
  assertText(text);
  let count = 0;
  for (const chunk of wordChunks(text)) {
    for (const segment of getWordSegmenter().segment(chunk)) {
      if (segment.isWordLike) count++;
    }
  }
  return count;
}

const PRINTABLE_ASCII = /^[\x20-\x7E]*$/;

/** Reverses by user-perceived character, so emoji and accents stay intact. */
export function reverseText(text: string): string {
  assertText(text);
  if (text.length <= 1) return text;
  if (PRINTABLE_ASCII.test(text)) {
    let out = "";
    for (let i = text.length - 1; i >= 0; i--) out += text[i];
    return out;
  }
  return splitGraphemes(text).reverse().join("");
}
