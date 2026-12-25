import { camelCase, countWords, kebabCase, pascalCase, snakeCase, titleCase } from "../../modules/formatter/case";
import { wordChunks } from "../../utils/segmenter";
import { createSeededRng } from "../_helpers/money-oracle";

/** Exact reference specification from v1.4.4 splitWords for differential verification. */
const refSplitWords = (text: string): string[] =>
  text
    .replace(/(\p{Ll}|\p{N})(\p{Lu})/gu, "$1 $2")
    .replace(/(\p{Lu})(?=\p{Lu}\p{Ll})/gu, "$1 ")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);

const refUpperFirst = (word: string): string => {
  const [first = "", ...rest] = Array.from(word);
  return first.toLocaleUpperCase() + rest.join("");
};

const refCamel = (t: string): string =>
  refSplitWords(t).map((w, i) => (i === 0 ? w.toLowerCase() : refUpperFirst(w.toLowerCase()))).join("");
const refPascal = (t: string): string =>
  refSplitWords(t).map((w) => refUpperFirst(w.toLowerCase())).join("");
const refKebab = (t: string): string =>
  refSplitWords(t).map((w) => w.toLowerCase()).join("-");
const refSnake = (t: string): string =>
  refSplitWords(t).map((w) => w.toLowerCase()).join("_");
const refTitle = (t: string): string =>
  refSplitWords(t).map((w) => refUpperFirst(w.toLowerCase())).join(" ");

describe("PK145-007: Case-helper compatibility and Unicode preservation", () => {
  test("preserves exact Unicode, Vietnamese, diacritics, acronyms, and edge cases", () => {
    expect(camelCase("Crème brûlée déjà vu")).toBe("crèmeBrûléeDéjàVu");
    expect(camelCase("Xin chào Việt Nam")).toBe("xinChàoViệtNam");
    expect(pascalCase("HTTPServerResponse")).toBe("HttpServerResponse");
    expect(camelCase("HTTPServerResponse")).toBe("httpServerResponse");
    expect(kebabCase("HTTPServerResponse")).toBe("http-server-response");
    expect(snakeCase("HTTPServerResponse")).toBe("http_server_response");
    expect(titleCase("HTTPServerResponse")).toBe("Http Server Response");
    expect(camelCase("parseURL2ID")).toBe("parseUrl2Id");
    expect(camelCase("aBCd")).toBe("aBCd");
    expect(camelCase("")).toBe("");
    expect(camelCase("___---   ")).toBe("");
    expect(camelCase("A".repeat(4096) + "b")).toBe("a".repeat(4095) + "Ab");
    // Non-ASCII character immediately after uppercase acronym or lowercase word triggers Unicode fallback cleanly
    expect(camelCase("HTTPÉclair")).toBe(refCamel("HTTPÉclair"));
    expect(camelCase("FOOé")).toBe(refCamel("FOOé"));
    expect(camelCase("fooé")).toBe(refCamel("fooé"));
    expect(pascalCase("123")).toBe("123");
    expect(camelCase("hello_world_🚀_test")).toBe(refCamel("hello_world_🚀_test"));
  });

  test("10,000 deterministic generated inputs match v1.4.4 specification across all 5 case helpers", () => {
    const rand = createSeededRng(145007);
    const asciiTokens = [
      "a", "z", "A", "Z", "0", "9", "_", "-", " ", ".", "/", ":", "!",
      "hello", "World", "HTTP", "Server", "URL", "ID", "2D", "v2", "FOO", "bar", "aBCd",
    ];
    const unicodeTokens = [
      "Crème", "brûlée", "Việt", "Nam", "đồng", "Éclair", "ß", "Ångström", "東京", "e\u0301", "🚀",
    ];
    for (let i = 0; i < 10_000; i++) {
      const useUnicode = i % 5 === 0;
      const parts = 1 + Math.floor(rand() * 6);
      let input = "";
      for (let p = 0; p < parts; p++) {
        const pool = useUnicode && rand() < 0.5 ? unicodeTokens : asciiTokens;
        input += pool[Math.floor(rand() * pool.length)]!;
      }
      expect(camelCase(input)).toBe(refCamel(input));
      expect(pascalCase(input)).toBe(refPascal(input));
      expect(kebabCase(input)).toBe(refKebab(input));
      expect(snakeCase(input)).toBe(refSnake(input));
      expect(titleCase(input)).toBe(refTitle(input));
    }
  });
});

describe("PK145-009: countWords native Intl.Segmenter equivalence", () => {
  const nativeWordCount = (text: string): number => {
    let n = 0;
    for (const seg of new Intl.Segmenter("en", { granularity: "word" }).segment(text)) {
      if (seg.isWordLike) n++;
    }
    return n;
  };

  test("matches native Intl.Segmenter across CJK punctuation, ASCII separators, Vietnamese, and mixed scripts", () => {
    const fixtures = [
      "日本語の文章解析。精度確認、テスト！質問？".repeat(120),
      "中文自然语言处理，测试文本；验证！确认？".repeat(120),
      "alpha;beta|gamma!delta?epsilon\rzeta".repeat(250),
      "Xin chào Việt Nam; hôm nay trời đẹp! Phải không?".repeat(100),
      "don't split 3.14 or a_b, but split a-b; c|d! e?f".repeat(100),
      "日本語の文章解析精度確認".repeat(200),
      "ภาษาไทยการตัดคำอัตโนมัติ".repeat(150),
      "👩‍🔧é combining e\u0301 test ".repeat(120),
    ];
    for (const text of fixtures) {
      expect(countWords(text)).toBe(nativeWordCount(text));
    }
    // Verify CJK sentence stops actually partition long text into multiple chunks (avoiding Node 20 quadratic stalls)
    expect(Array.from(wordChunks("日本語の文章解析。".repeat(300))).length).toBeGreaterThan(1);
    expect(Array.from(wordChunks("alpha;beta|gamma!delta?epsilon".repeat(80))).length).toBeGreaterThan(1);
  });
});
