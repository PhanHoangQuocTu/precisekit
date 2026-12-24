import * as kit from "../../index";

/**
 * Text helpers must stay near linear on long hostile input. At this length the quadratic word split of 1.4.0 needed
 * about half a minute, while a linear pass needs milliseconds, so the limit separates the two even on a slow CI runner.
 */
const LENGTH = 200_000;
const LIMIT_MS = 5_000;

const inputs: Record<string, string> = Object.fromEntries(
  ["A", "a", "1", " ", "_", "-", ".", "'", "\"", "&", "%", "/", "\\", "[", "(", "=", "@", ",", "\n", "\u0301", "Đ", "Đ ", "👍", "🇻🇳", "👨\u200d👩\u200d👧 ", "Aa", "aA", "A1", " .", "a'", "a ", "1,", "&a", "0."]
    .map((unit) => [JSON.stringify(unit), unit.repeat(LENGTH / unit.length)]),
);

const helpers: Record<string, (text: string) => unknown> = {
  camelCase: kit.camelCase, pascalCase: kit.pascalCase, kebabCase: kit.kebabCase, snakeCase: kit.snakeCase, titleCase: kit.titleCase,
  capitalize: kit.capitalize, slugify: kit.slugify, removeDiacritics: kit.removeDiacritics, normalizeWhitespace: kit.normalizeWhitespace,
  escapeHtml: kit.escapeHtml, unescapeHtml: kit.unescapeHtml, escapeRegExp: kit.escapeRegExp,
  truncateText: (text) => kit.truncateText(text, 50), truncateWords: (text) => kit.truncateText(text, LENGTH - 1, { preserveWords: true }),
  maskString: kit.maskString, shortenString: kit.shortenString, shortenAddress: kit.shortenAddress, reverseText: kit.reverseText,
  // Text without a single space cannot be split safely (Thai, Japanese), so on Node.js 20 only spaced text is linear.
  countWords: (text) => kit.countWords(text.replace(/.{100}/gsu, "$& ")), isEmail: kit.isEmail, parseBytes: kit.parseBytes, parseDuration: kit.parseDuration,
  parseLocalizedNumber: (text) => kit.parseLocalizedNumber(text, { locale: "en-US" }),
  sanitizeFilename: kit.sanitizeFilename, parseCsv: kit.parseCsv, escapeCsvCell: kit.escapeCsvCell, safeJsonParse: kit.safeJsonParse,
  parseCron: kit.parseCron, parseTokenUnits: (text) => kit.parseTokenUnits(text, 18), toDecimalString: kit.toDecimalString,
  isTimeZone: kit.isTimeZone, decodeBase58: kit.decodeBase58, decodeBase32: kit.decodeBase32,
};

describe("long text input", () => {
  test.each(Object.keys(helpers))("%s stays fast", (name) => {
    for (const [label, text] of Object.entries(inputs)) {
      const started = performance.now();
      try {
        helpers[name]!(text);
      } catch (error) {
        // Rejecting malformed text is fine as long as it is fast and deliberate.
        expect({ label, code: kit.getErrorCode(error) }).toEqual({ label, code: expect.stringMatching(/^ERR_/) });
      }
      const elapsed = performance.now() - started;
      expect({ label, fast: elapsed < LIMIT_MS, elapsed: elapsed < LIMIT_MS ? 0 : elapsed }).toEqual({ label, fast: true, elapsed: 0 });
    }
  });

  test("case helpers keep splitting acronyms as before", () => {
    // The word split of 1.4.0, correct but quadratic, is the oracle for short text.
    const reference = (text: string): string => text
      .replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, "$1 $2")
      .replace(/(\p{Lu}+)(\p{Lu}\p{Ll})/gu, "$1 $2")
      .split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean).map((word) => word.toLowerCase()).join("-");
    const alphabet = ["A", "B", "Đ", "a", "đ", "1", "_"];
    let words = [""];
    let compared = 0;
    const differences: string[] = [];
    for (let length = 1; length <= 6; length++) {
      words = words.flatMap((word) => alphabet.map((letter) => word + letter));
      for (const word of words) {
        if (kit.kebabCase(word) !== reference(word)) differences.push(word);
        compared++;
      }
    }
    expect(differences).toEqual([]);
    expect(compared).toBe(137_256);
    expect(kit.camelCase("XMLHttpRequest")).toBe("xmlHttpRequest");
    expect(kit.snakeCase("parseHTTPSUrl2JSON")).toBe("parse_https_url2_json");
  });
});
