import { countWords } from "../../index";
import { splitGraphemes, wordChunks } from "../../utils/segmenter";

const graphemeOracle = (text: string): string[] => Array.from(new Intl.Segmenter("en", { granularity: "grapheme" }).segment(text), (part) => part.segment);
const wordOracle = (text: string): number => Array.from(new Intl.Segmenter("en", { granularity: "word" }).segment(text)).filter((part) => part.isWordLike).length;

const units = [
  "a", " ", "\n", "\r\n", "\r", "é", "e\u0301", "Đ", "\u0301", "\u200d", "👍", "👍🏻", "🇻🇳", "🇻", "👨\u200d👩\u200d👧", "각", "\u1100\u1161\u11a8",
  "क्षि", "ไทย", "日本語", "\ud83d", "\udc4d", "#\ufe0f\u20e3", "can't", "3.14", "-", "🏴\u{e0067}\u{e0062}\u{e007f}",
];
let seed = 20261224;
const random = (limit: number): number => {
  seed = (seed * 1103515245 + 12345) % 2147483648;
  return Math.floor((seed / 2147483648) * limit);
};

describe("chunked segmentation", () => {
  test("graphemes match a single pass wherever a chunk ends", () => {
    for (const unit of units) {
      // Shift the unit across the 1,024-unit chunk border one code unit at a time.
      for (let lead = 1000; lead <= 1026; lead++) {
        const text = "x".repeat(lead) + unit.repeat(20) + "y";
        expect(splitGraphemes(text)).toEqual(graphemeOracle(text));
      }
    }
  });

  test("graphemes and word counts match on random mixed text", () => {
    for (let round = 0; round < 300; round++) {
      const text = Array.from({ length: 1 + random(1500) }, () => units[random(units.length)]).join("");
      expect(splitGraphemes(text)).toEqual(graphemeOracle(text));
      expect(countWords(text)).toBe(wordOracle(text));
      expect([...wordChunks(text)].join("")).toBe(text);
    }
  });

  test("handles empty text and one grapheme longer than many chunks", () => {
    expect(splitGraphemes("")).toEqual([]);
    const cluster = "e" + "\u0301".repeat(50_000);
    expect(splitGraphemes(cluster)).toEqual([cluster]);
    expect(splitGraphemes(`${cluster}a`)).toEqual([cluster, "a"]);
    expect(countWords("")).toBe(0);
  });
});
