import { countWords } from "../../index";
import { wordChunks } from "../../utils/segmenter";

test("separator chunks preserve native English word segmentation", () => {
  const segmenter = new Intl.Segmenter("en", { granularity: "word" });
  for (const part of ["Tiếng Việt", "ภาษาไทย", "漢字日本語한글", "é👩‍🔧", "ABC", "12,345.67"]) {
    for (const separator of ["/", "\t", "\u00a0", ",", ""]) {
      const text = (part + separator).repeat(400);
      const expected = Array.from(segmenter.segment(text)).filter(segment => segment.isWordLike).length;
      expect(countWords(text)).toBe(expected);
    }
  }
  for (const separator of ["/", "\t", "\u00a0", ","]) {
    expect([...wordChunks(("abc" + separator).repeat(1000))].every(chunk => chunk.length <= 1028)).toBe(true);
  }
});
