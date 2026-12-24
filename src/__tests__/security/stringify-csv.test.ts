import { parseCsv, stringifyCsv } from "../../modules/security";
import type { StringifyCsvOptions } from "../../modules/security";
import { createSeededRng } from "../_helpers/money-oracle";
import { codeOf } from "../_helpers/code";

const RAW = { protectFormulas: false };

describe("array rows", () => {
  test("quoting, types and separators", () => {
    expect(stringifyCsv([["a,b", 'say "hi"', "line\nbreak", "cr\rhere"], [1, -2.5, 3n, true], [null, undefined, "", new Date(0)]]))
      .toBe('"a,b","say ""hi""","line\nbreak","cr\rhere"\n1,-2.5,3,true\n,,,1970-01-01T00:00:00.000Z');
    expect(stringifyCsv([["a", "b"], ["c;d", "Tiếng Việt 👋"]], { delimiter: ";", newline: "\r\n" })).toBe('a;b\r\n"c;d";Tiếng Việt 👋');
    expect(stringifyCsv([["a", ""]])).toBe("a,");
  });

  test("empty input, blank records and rows without columns", () => {
    expect(stringifyCsv([])).toBe("");
    expect(stringifyCsv([[""]])).toBe('""');
    expect(stringifyCsv([[null], ["a"], [undefined]])).toBe('""\na\n""');
    expect(stringifyCsv([["", ""]])).toBe(",");
    expect(codeOf(() => stringifyCsv([[]]))).toBe("ERR_INVALID_ARG_VALUE");
    expect(codeOf(() => stringifyCsv([["a"], []]))).toBe("ERR_INVALID_ARG_VALUE");
  });

  test("header list", () => {
    expect(stringifyCsv([[1, 2]], { headers: ["a", "=b"] })).toBe("a,'=b\n1,2");
    expect(stringifyCsv([], { headers: ["a", "b"] })).toBe("a,b");
    expect(stringifyCsv([[1], [2, 3]], { headers: false })).toBe("1\n2,3");
    expect(codeOf(() => stringifyCsv([[1]], { headers: ["a", "b"] }))).toBe("ERR_INVALID_ARG_VALUE");
    expect(codeOf(() => stringifyCsv([[1]], { headers: true }))).toBe("ERR_INVALID_ARG_VALUE");
  });

  test("byte order mark", () => {
    expect(stringifyCsv([["a"]], { includeBom: true })).toBe("\uFEFFa");
    expect(stringifyCsv([["\uFEFFa"], ["\uFEFFb"]])).toBe('"\uFEFFa"\n\uFEFFb');
    for (const includeBom of [false, true]) expect(parseCsv(stringifyCsv([["\uFEFFa", "b"]], { includeBom }))).toEqual([["\uFEFFa", "b"]]);
  });
});

describe("object rows", () => {
  test("columns come from the first row, or from the header list", () => {
    const rows = [{ name: "An", age: 5 }, { age: 6, name: "Bình" }, { name: "Chi" }];
    expect(stringifyCsv(rows)).toBe("name,age\nAn,5\nBình,6\nChi,");
    expect(stringifyCsv(rows, { headers: true })).toBe(stringifyCsv(rows));
    expect(stringifyCsv(rows, { headers: false })).toBe("An,5\nBình,6\nChi,");
    expect(stringifyCsv(rows, { headers: ["age", "missing"] })).toBe("age,missing\n5,\n6,\n,");
    expect(stringifyCsv([{ a: "" }])).toBe('a\n""');
  });

  test("unexpected later keys are refused unless fields are selected", () => {
    const rows = [{ a: 1 }, { a: 2, b: 3 }];
    expect(codeOf(() => stringifyCsv(rows))).toBe("ERR_INVALID_ARG_VALUE");
    expect(codeOf(() => stringifyCsv(rows, { headers: false }))).toBe("ERR_INVALID_ARG_VALUE");
    expect(stringifyCsv(rows, { headers: ["a"] })).toBe("a\n1\n2");
    expect(codeOf(() => stringifyCsv([{}]))).toBe("ERR_INVALID_ARG_VALUE");
    expect(stringifyCsv([{}], { headers: ["a"] })).toBe('a\n""');
  });

  test("inherited, hidden, accessor and dangerous properties", () => {
    let calls = 0;
    const getter = { get a() { calls++; return 1; } };
    expect(codeOf(() => stringifyCsv([getter]))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => stringifyCsv([getter], { headers: ["a"] }))).toBe("ERR_INVALID_ARG_TYPE");
    expect(calls).toBe(0);
    expect(stringifyCsv([{ a: 1 }], { headers: ["a", "toString", "constructor", "__proto__"] })).toBe("a,toString,constructor,__proto__\n1,,,");
    expect(stringifyCsv([JSON.parse('{"__proto__":"x","a":1}') as Record<string, unknown>])).toBe("__proto__,a\nx,1");
    expect(stringifyCsv([Object.defineProperty({ a: 1 }, "hidden", { value: 2 })], { headers: ["a", "hidden"] })).toBe("a,hidden\n1,");
    expect(stringifyCsv([Object.assign(Object.create(null) as Record<string, unknown>, { a: 1 })])).toBe("a\n1");
  });

  test("mixed or unsupported rows are refused", () => {
    class Row { a = 1; }
    for (const rows of [[["a"], { a: 1 }], [{ a: 1 }, ["a"]], ["a"], [null], [["a"], null], [new Date()], [new Map()], [new Row()], [Object.create({ a: 1 })], [["a"], , ["b"]]]) {
      expect(codeOf(() => stringifyCsv(rows as never))).toBe("ERR_INVALID_ARG_TYPE");
    }
  });
});

describe("formula protection", () => {
  test("applies to data and header cells, not to numbers", () => {
    for (const text of ["=1+1", "+1", "-1", "@x", "\tx", " =1", "\uFEFF=1", "\n=1"]) {
      expect(parseCsv(stringifyCsv([["x", text]]))).toEqual([["x", `'${text}`]]);
      expect(parseCsv(stringifyCsv([{ x: 1, [text]: text }]))).toEqual([["x", `'${text}`], ["1", `'${text}`]]);
      expect(parseCsv(stringifyCsv([["x", text]], RAW))).toEqual([["x", text]]);
    }
    expect(stringifyCsv([["\r=1"]])).toBe('"\'\r=1"');
    expect(stringifyCsv([[-5, -5n, "-5"]])).toBe("-5,-5,'-5");
  });
});

describe("round trip", () => {
  test("3,000 generated string matrices survive parseCsv", () => {
    const random = createSeededRng(140_017);
    const int = (max: number): number => Math.floor(random() * max);
    const pieces = ["", "a", ",", ";", '"', '""', "\n", "\r", "\r\n", " ", "'", "=", "\uFEFF", "đ", "👋🏽", "\t", "0"];
    for (let i = 0; i < 3000; i++) {
      const rows = Array.from({ length: 1 + int(5) }, () =>
        Array.from({ length: 1 + int(4) }, () => Array.from({ length: int(4) }, () => pieces[int(pieces.length)]).join("")));
      const options: StringifyCsvOptions = { ...RAW, delimiter: [",", ";", "\t", "|"][int(4)]!, newline: int(2) ? "\n" : "\r\n", includeBom: int(2) === 0 };
      const text = stringifyCsv(rows, options);
      const parsed = parseCsv(text, { delimiter: options.delimiter! });
      if (JSON.stringify(parsed) !== JSON.stringify(rows)) expect({ rows, options, text }).toBe("equal after parsing");
    }
    expect(parseCsv(stringifyCsv([{ a: "1", b: "" }]), { headers: true })).toEqual([{ a: "1", b: "" }]);
  });
});

describe("limits", () => {
  test("bytes are counted in UTF-8 with quotes, separators, newlines and mark", () => {
    const rows = [["é,", 'a"b'], ["👋", ""]];
    for (const options of [{}, { includeBom: true }, { newline: "\r\n" as const }, { delimiter: "ż" }, { headers: ["ü", "v"] }]) {
      const size = Buffer.byteLength(stringifyCsv(rows, options), "utf8");
      expect(stringifyCsv(rows, { ...options, maxBytes: size })).toBe(stringifyCsv(rows, options));
      expect(codeOf(() => stringifyCsv(rows, { ...options, maxBytes: size - 1 }))).toBe("ERR_OUT_OF_RANGE");
    }
  });

  test("rows, columns and cells at their boundaries", () => {
    const rows = [["a", "b"], ["c", "d"]];
    expect(stringifyCsv(rows, { maxRows: 2, maxColumns: 2, maxCells: 4 })).toBe("a,b\nc,d");
    for (const options of [{ maxRows: 1 }, { maxColumns: 1 }, { maxCells: 3 }, { maxCells: 5, headers: ["x", "y"] }]) {
      expect(codeOf(() => stringifyCsv(rows, options))).toBe("ERR_OUT_OF_RANGE");
    }
    expect(stringifyCsv([Array(1024).fill(1)]).length).toBe(2047);
    expect(codeOf(() => stringifyCsv([Array(1025).fill(1)]))).toBe("ERR_OUT_OF_RANGE");
    expect(stringifyCsv(Array(100_000).fill(["x"]))).toHaveLength(199_999);
    expect(codeOf(() => stringifyCsv(Array(100_001).fill(["x"])))).toBe("ERR_OUT_OF_RANGE");
  });

  test("stops at the first cell over the byte limit instead of building the output", () => {
    let reads = 0;
    const cell = { toString: () => { reads++; return "x".repeat(1000); } };
    expect(codeOf(() => stringifyCsv(Array(50_000).fill([cell]), { maxBytes: 10_000 }))).toBe("ERR_OUT_OF_RANGE");
    expect(reads).toBeLessThanOrEqual(10);
    expect(codeOf(() => stringifyCsv([["x".repeat(1_048_577)]]))).toBe("ERR_OUT_OF_RANGE");
    expect(stringifyCsv([["x".repeat(1_048_576)]])).toHaveLength(1_048_576);
  });
});

describe("option validation", () => {
  test.each<[unknown, string]>([
    [null, "ERR_INVALID_ARG_TYPE"], [[], "ERR_INVALID_ARG_TYPE"], [{ delimiter: ",," }, "ERR_INVALID_ARG_VALUE"], [{ delimiter: '"' }, "ERR_INVALID_ARG_VALUE"],
    [{ protectFormulas: 1 }, "ERR_INVALID_ARG_TYPE"], [{ newline: "\r" }, "ERR_INVALID_ARG_VALUE"], [{ includeBom: "yes" }, "ERR_INVALID_ARG_TYPE"],
    [{ headers: "a" }, "ERR_INVALID_ARG_TYPE"], [{ headers: null }, "ERR_INVALID_ARG_TYPE"], [{ headers: [1] }, "ERR_INVALID_ARG_TYPE"], [{ headers: [, "a"] }, "ERR_INVALID_ARG_TYPE"],
    [{ headers: [] }, "ERR_INVALID_ARG_VALUE"], [{ headers: ["a", "a"] }, "ERR_INVALID_ARG_VALUE"],
    ...["maxRows", "maxBytes", "maxColumns", "maxCells"].flatMap((name): [unknown, string][] => [
      [{ [name]: 0 }, "ERR_OUT_OF_RANGE"], [{ [name]: -1 }, "ERR_OUT_OF_RANGE"], [{ [name]: 2 ** 53 }, "ERR_OUT_OF_RANGE"],
      [{ [name]: 1.5 }, "ERR_NOT_INTEGER"], [{ [name]: Number.NaN }, "ERR_NOT_INTEGER"], [{ [name]: Infinity }, "ERR_NOT_INTEGER"], [{ [name]: "5" }, "ERR_NOT_INTEGER"],
    ]),
  ])("%j", (options, code) => {
    expect(codeOf(() => stringifyCsv([["a"]], options as StringifyCsvOptions))).toBe(code);
  });

  test("rows must be an array and is never changed", () => {
    for (const rows of [null, undefined, "a", {}]) expect(codeOf(() => stringifyCsv(rows as never))).toBe("ERR_INVALID_ARG_TYPE");
    const rows = Object.freeze([Object.freeze(["a", "=b"])]);
    stringifyCsv(rows, { headers: Object.freeze(["x", "y"]) });
    expect(rows).toEqual([["a", "=b"]]);
  });
});
