import { createRecordNormalizer, normalizeArray, normalizeRecord, safeToNumber, serializeError } from "../../index";
import type { NormalizeResult } from "../../index";

const throwing = (): never => { throw new Error("no access"); };

describe("serializeError with hostile values", () => {
  test("unreadable members become markers instead of throwing", () => {
    expect(serializeError(Object.defineProperty(new Error("a"), "cause", { get: throwing }))).toMatchObject({ message: "a", cause: "[Unreadable]" });
    expect(serializeError({ get detail() { return throwing(); }, ok: 1 })).toEqual({ name: "NonError", message: '{"detail":"[Unreadable]","ok":1}' });
    expect(serializeError({ get name() { return throwing(); } }).name).toBe("NonError");
  });

  test("primitives, symbols, functions, dates and patterns", () => {
    expect([undefined, null, 5, 5n, "text", Symbol("s")].map((value) => serializeError(value).message)).toEqual(["undefined", "null", "5", "5n", "text", "Symbol(s)"]);
    const cause = { date: new Date(0), bad: new Date(Number.NaN), pattern: /a/g, nan: Number.NaN, big: 1n, sym: Symbol("x"), none: undefined, list: [new Error("inner")] };
    expect(serializeError(new Error("outer", { cache: 1, cause } as ErrorOptions)).cause).toEqual({
      date: "1970-01-01T00:00:00.000Z", bad: "Invalid Date", pattern: "/a/g", nan: "NaN", big: "1n", sym: "Symbol(x)", none: undefined, list: [{ name: "Error", message: "inner" }],
    });
  });

  test("cycles through causes and aggregate members", () => {
    const loop = new Error("loop") as Error & { cause?: unknown };
    loop.cause = loop;
    expect(serializeError(loop).cause).toBe("[Circular]");
    const group = new AggregateError([1, new Error("x")], "group");
    group.errors.push(group);
    expect(serializeError(group).errors).toEqual([1, { name: "Error", message: "x" }, "[Circular]"]);
  });
});

describe("normalizers with malformed schemas and results", () => {
  const codes = (result: NormalizeResult<unknown>): string[] => (result.success ? [] : result.errors.map(({ code }) => code));
  const run = (field: unknown): string[] => codes(normalizeRecord({ a: "1" }, { a: field } as never));

  test("invalid schema fields are reported, also through a compiled normalizer", () => {
    const accessor = (key: string): object => Object.defineProperty({ normalize: safeToNumber }, key, { enumerable: true, get: () => true });
    const cases: [unknown, string][] = [
      [5, "INVALID_SCHEMA"], [{}, "INVALID_SCHEMA"], [{ normalize: safeToNumber, optional: "yes" }, "INVALID_SCHEMA"], [{ normalize: safeToNumber, nullable: 1 }, "INVALID_SCHEMA"],
      [accessor("optional"), "ACCESSOR"], [accessor("nullable"), "ACCESSOR"],
    ];
    for (const [field, code] of cases) {
      expect(run(field)).toEqual([code]);
      expect(codes(createRecordNormalizer({ a: field } as never)({ a: "1" }))).toEqual([code]);
    }
    expect(run({ normalize: safeToNumber, optional: undefined, nullable: undefined })).toEqual([]);
  });

  test("entry normalizers returning malformed results are reported as invalid entries", () => {
    const issue = { path: ["x"], code: "BAD", message: "" };
    const malformed: unknown[] = [
      null, {}, { success: "yes" }, { success: true }, { success: false }, { success: false, errors: [] }, { success: false, errors: {} }, { success: false, errors: [1] },
      { success: false, errors: [{ path: "x", code: "BAD" }] }, { success: false, errors: [{ path: [], code: 1 }] }, { success: false, errors: [{ path: [1.5], code: "BAD" }] },
      { success: false, errors: [{ path: [, "x"], code: "BAD" }] }, { get success() { return true; } }, { success: true, get data() { return 1; } }, { success: false, get errors() { return [issue]; } },
    ];
    for (const result of malformed) expect(codes(normalizeArray([1], (() => result) as never))).toEqual(["INVALID_ENTRY"]);
    expect(normalizeArray([1], (() => ({ success: false, errors: [issue] })) as never)).toMatchObject({ success: false, errors: [{ path: [0, "x"], code: "BAD" }] });
  });
});
