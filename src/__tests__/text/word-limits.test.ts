import { countWords } from "../../index";
import { wordChunks } from "../../utils/segmenter";

test("separator chunks preserve native English word segmentation", () => {
  const segmenter = new Intl.Segmenter("en", { granularity: "word" });
  for (const part of ["Tiếng Việt", "ภาษาไทย", "漢字日本語한글", "é👩‍🔧", "ABC", "12,345.67"]) {
    for (const separator of ["/", "\t", "\u00a0", ",", "\u3000", "「", "」", "（", "）", "【", "】", "《", "》", ""]) {
      const text = (part + separator).repeat(400);
      const expected = Array.from(segmenter.segment(text)).filter(segment => segment.isWordLike).length;
      expect(countWords(text)).toBe(expected);
    }
  }
  for (const separator of ["/", "\t", "\u00a0", ",", "\u3000", "「", "」", "（", "）", "【", "】", "《", "》"]) {
    expect([...wordChunks(("abc" + separator).repeat(1000))].every(chunk => chunk.length <= 1028)).toBe(true);
  }
});

test("countWords ASCII fast path matches native Intl.Segmenter across edge cases and 10,000 random inputs", () => {
  const segmenter = new Intl.Segmenter("en", { granularity: "word" });
  const nativeCount = (s: string): number => {
    let n = 0;
    for (const seg of segmenter.segment(s)) {
      if (seg.isWordLike) n++;
    }
    return n;
  };

  const cases = [
    "",
    "   \t\r\n  ",
    "hello",
    "Hello, world!",
    "don't can't 'quoted' rock'n'roll ''a''",
    "3.14 1,000.50 v1.4.7 foo.bar..baz .5 5.",
    "foo_bar _leading trailing_ ___ a_1_b",
    "well-known co-op -- -a- a-b",
    "http://example.com:8080/a/b?c=1&d=2",
    "a:b a::b 1:2 12:34:56",
    "a;b 1;2",
    "user@example.com #tag $100 50%",
    "Crème brûlée déjà vu",
    "日本語　テスト「括弧」（丸括弧）【隅付き】",
  ];
  for (const text of cases) {
    expect(countWords(text)).toBe(nativeCount(text));
  }

  let state = 0x147003;
  const rand = (): number => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
  const asciiPool = "abAB09 _'.,:;/-!?@#$%^&*()+=[]{}\"\n\t";
  for (let i = 0; i < 10_000; i++) {
    const len = Math.floor(rand() * 36);
    let text = "";
    for (let j = 0; j < len; j++) {
      text += asciiPool[Math.floor(rand() * asciiPool.length)]!;
    }
    expect(countWords(text)).toBe(nativeCount(text));
  }
});
