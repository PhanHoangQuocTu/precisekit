import { parseCsv, stringifyCsv } from "../../modules/security";
import { utf8ByteLength } from "../../utils/utf8";
import { createSeededRng } from "../_helpers/money-oracle";
import { codeOf } from "../_helpers/code";

const encoder = new TextEncoder();
const exactUtf8Bytes = (text: string): number => encoder.encode(text).byteLength;

describe("PK145-001: CSV BOM and byte-budget boundaries", () => {
  test("empty input with and without BOM enforces maxBytes strictly", () => {
    expect(stringifyCsv([], { includeBom: false, maxBytes: 1 })).toBe("");
    expect(codeOf(() => stringifyCsv([], { includeBom: true, maxBytes: 1 }))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => stringifyCsv([], { includeBom: true, maxBytes: 2 }))).toBe("ERR_OUT_OF_RANGE");
    const bomOnly = stringifyCsv([], { includeBom: true, maxBytes: 3 });
    expect(bomOnly).toBe("\uFEFF");
    expect(exactUtf8Bytes(bomOnly)).toBe(3);
    expect(stringifyCsv([], { includeBom: true, maxBytes: 4 })).toBe("\uFEFF");
  });

  test("empty input with explicit headers, with and without BOM, enforces exact boundaries", () => {
    const plain = stringifyCsv([], { headers: ["a", "b"] });
    expect(plain).toBe("a,b");
    expect(exactUtf8Bytes(plain)).toBe(3);
    expect(stringifyCsv([], { headers: ["a", "b"], maxBytes: 3 })).toBe("a,b");
    expect(codeOf(() => stringifyCsv([], { headers: ["a", "b"], maxBytes: 2 }))).toBe("ERR_OUT_OF_RANGE");

    const withBom = stringifyCsv([], { headers: ["a", "b"], includeBom: true });
    expect(exactUtf8Bytes(withBom)).toBe(6);
    expect(stringifyCsv([], { headers: ["a", "b"], includeBom: true, maxBytes: 6 })).toBe(withBom);
    expect(codeOf(() => stringifyCsv([], { headers: ["a", "b"], includeBom: true, maxBytes: 5 }))).toBe("ERR_OUT_OF_RANGE");
    expect(stringifyCsv([], { headers: ["a", "b"], includeBom: true, maxBytes: 7 })).toBe(withBom);
  });

  test("covers empty fields, quotes, nullish, multilingual, surrogates, delimiters, CRLF, and formulas at exact byte boundaries", () => {
    const cases: Array<{ rows: readonly (readonly unknown[])[] | readonly Record<string, unknown>[]; options?: Parameters<typeof stringifyCsv>[1] }> = [
      { rows: [[""]] },
      { rows: [["", ""]] },
      { rows: [['""', ""]] },
      { rows: [[null, undefined, "x"]] },
      { rows: [["Tiếng Việt", "Hà Nội", "1.000₫"]] },
      { rows: [["日本語", "東京", "大阪"]] },
      { rows: [["🚀", "👨‍👩‍👧‍👦", "𝄞"]] },
      { rows: [["\uD800", "\uDC00", "a\uD800b"]] },
      { rows: [["a", "b"], ["c", "d"]], options: { delimiter: "€" } },
      { rows: [["a", "b"], ["c", "d"]], options: { newline: "\n" } },
      { rows: [["a", "b"], ["c", "d"]], options: { newline: "\r\n" } },
      { rows: [{ "=hdr": "=SUM(A1)", safe: "+1" }], options: { includeBom: true, newline: "\r\n" } },
      { rows: [["a"], ["", ""]], options: { newline: "\n" } },
    ];

    for (const { rows, options = {} } of cases) {
      const full = stringifyCsv(rows, options);
      const exact = exactUtf8Bytes(full);
      expect(stringifyCsv(rows, { ...options, maxBytes: exact })).toBe(full);
      expect(stringifyCsv(rows, { ...options, maxBytes: exact + 1 })).toBe(full);
      if (exact > 1) {
        expect(codeOf(() => stringifyCsv(rows, { ...options, maxBytes: exact - 1 }))).toBe("ERR_OUT_OF_RANGE");
      }
    }
  });

  test("parseCsv enforces maxBytes around exact UTF-8 boundaries including long ASCII and multibyte inputs", () => {
    const longAscii = "a".repeat(256);
    expect(parseCsv(longAscii, { maxBytes: 256 })).toEqual([[longAscii]]);
    expect(codeOf(() => parseCsv(longAscii, { maxBytes: 255 }))).toBe("ERR_OUT_OF_RANGE");

    // 3-byte UTF-8 characters where length * 3 === maxBytes (exact boundary) and +1 fails
    const vn = "ế".repeat(100); // 300 UTF-8 bytes
    expect(parseCsv(vn, { maxBytes: 300 })).toEqual([[vn]]);
    expect(codeOf(() => parseCsv(vn, { maxBytes: 299 }))).toBe("ERR_OUT_OF_RANGE");

    // 2-byte UTF-8 characters where length * 2 <= maxBytes < length * 3
    const latin = "é".repeat(100); // 200 UTF-8 bytes, 100 chars
    expect(parseCsv(latin, { maxBytes: 200 })).toEqual([[latin]]);
    expect(codeOf(() => parseCsv(latin, { maxBytes: 199 }))).toBe("ERR_OUT_OF_RANGE");
  });
});

describe("PK145-002 / differential verification: UTF-8 and CSV property matrices", () => {
  test("10,000 deterministic generated UTF-8 byte-count comparisons against TextEncoder", () => {
    const rand = createSeededRng(145002);
    const alphabet = [
      "a", "Z", "0", ",", "\n", "\x00", "\x7f",
      "é", "£", "ñ", "\u0080", "\u07ff",
      "ế", "₫", "中", "東", "ก", "\u0800", "\uffff",
      "🚀", "𝄞", "😀",
      "\uD800", "\uDBFF", "\uDC00", "\uDFFF",
    ];
    for (let i = 0; i < 10_000; i++) {
      let s: string;
      if (i % 5 === 0) {
        // Pure ASCII above and below the 128-char fast-path threshold
        const len = i % 10 === 0 ? 128 + Math.floor(rand() * 192) : Math.floor(rand() * 140);
        s = "a".repeat(len);
      } else {
        const len = Math.floor(rand() * 32);
        let out = "";
        for (let j = 0; j < len; j++) {
          out += alphabet[Math.floor(rand() * alphabet.length)]!;
        }
        // Occasionally prefix with >= 128 ASCII chars followed by non-ASCII to test regex miss path
        if (i % 17 === 0) out = "x".repeat(130) + out;
        s = out;
      }
      expect(utf8ByteLength(s)).toBe(exactUtf8Bytes(s));
    }
  });

  test("5,000 deterministic CSV serialization and exact byte-budget comparisons", () => {
    const rand = createSeededRng(145001);
    const cells = ["", "abc", "a,b", 'a"b', "a\nb", "=1+1", "+cmd", "Việt", "東京", "🚀", "\uD800", "123.45"];
    for (let i = 0; i < 5_000; i++) {
      const includeBom = rand() < 0.4;
      const newline = rand() < 0.5 ? "\n" : "\r\n";
      const delimiter = rand() < 0.8 ? "," : ";";
      const protectFormulas = rand() < 0.7;
      const rowCount = Math.floor(rand() * 4);
      const colCount = 1 + Math.floor(rand() * 3);
      const rows: string[][] = [];
      for (let r = 0; r < rowCount; r++) {
        const row: string[] = [];
        for (let c = 0; c < colCount; c++) row.push(cells[Math.floor(rand() * cells.length)]!);
        rows.push(row);
      }
      const opts = { includeBom, newline, delimiter, protectFormulas } as const;
      const out = stringifyCsv(rows, opts);
      const bytes = exactUtf8Bytes(out);
      if (bytes > 0) {
        expect(stringifyCsv(rows, { ...opts, maxBytes: bytes })).toBe(out);
        if (bytes > 1) {
          expect(codeOf(() => stringifyCsv(rows, { ...opts, maxBytes: bytes - 1 }))).toBe("ERR_OUT_OF_RANGE");
        }
      } else {
        expect(stringifyCsv(rows, { ...opts, maxBytes: 1 })).toBe("");
      }
    }
  });

  test("2,000 deterministic normalized CSV stringify -> parseCsv round-trips", () => {
    const rand = createSeededRng(145003);
    const cells = ["", "plain", "has,comma", 'has"quote', "line1\nline2", "Tiếng Việt", "日本語", "🚀", " leading ", "trailing "];
    for (let i = 0; i < 2_000; i++) {
      const includeBom = rand() < 0.3;
      const newline = rand() < 0.5 ? "\n" : "\r\n";
      const delimiter = rand() < 0.8 ? "," : ";";
      const rowCount = 1 + Math.floor(rand() * 5);
      const colCount = 1 + Math.floor(rand() * 4);
      const rows: string[][] = [];
      for (let r = 0; r < rowCount; r++) {
        const row: string[] = [];
        for (let c = 0; c < colCount; c++) row.push(cells[Math.floor(rand() * cells.length)]!);
        rows.push(row);
      }
      const csv = stringifyCsv(rows, { includeBom, newline, delimiter, protectFormulas: false });
      expect(parseCsv(csv, { delimiter, stripBom: true })).toEqual(rows);
    }
  });
});
