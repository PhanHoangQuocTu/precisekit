import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import * as kit from "../../index";

const {
  batchAsync, chunk, hasErrorCode, mapConcurrent, parseQueryString, safeJsonParse,
  setByPath, toNumber, withRetry, zonedTimeToUtc,
} = kit;

type Case = [string, () => unknown, ErrorConstructor, string];
const T = TypeError, R = RangeError;
const bad = (v: unknown) => v as never;

const cases: Case[] = [
  ["mapConcurrent items", () => mapConcurrent(bad("x"), async (v) => v, { concurrency: 1 }), T, "ERR_INVALID_ARG_TYPE"],
  ["batchAsync processor", () => batchAsync([1], bad(1), { batchSize: 1 }), T, "ERR_INVALID_ARG_TYPE"],
  ["mapConcurrent concurrency", () => mapConcurrent([1], async (v) => v, { concurrency: 0 }), R, "ERR_OUT_OF_RANGE"],
  ["chunk size", () => chunk([1], 0), R, "ERR_OUT_OF_RANGE"],
  ["normalizeCurrency type", () => kit.formatCurrency(1, bad(1)), T, "ERR_INVALID_ARG_TYPE"],
  ["normalizeCurrency value", () => kit.formatCurrency(1, "USDT"), R, "ERR_INVALID_ARG_VALUE"],
  ["toNumber", () => toNumber(bad(Infinity)), T, "ERR_INVALID_ARG_TYPE"],
  ["setByPath unsafe key", () => setByPath({}, "__proto__.x", 1), T, "ERR_UNSAFE_KEY"],
  ["parseQueryString unsafe key", () => parseQueryString("__proto__=1"), T, "ERR_UNSAFE_KEY"],
  ["zonedTimeToUtc zone", () => zonedTimeToUtc("2026-01-01T00:00:00", "Not/AZone"), R, "ERR_INVALID_ARG_VALUE"],
  ["zonedTimeToUtc options", () => zonedTimeToUtc("2026-01-01T00:00:00", "UTC", bad(null)), T, "ERR_INVALID_ARG_TYPE"],
  ["zonedTimeToUtc gap", () => zonedTimeToUtc("2026-03-08T02:30:00", "America/New_York", { disambiguation: "reject" }), R, "ERR_NONEXISTENT_TIME"],
];

describe("v0.8.0 error codes on validation errors", () => {
  it.each(cases)("%s keeps class, name and gains a code", (_name, run, ctor, code) => {
    let caught: unknown;
    try { run(); } catch (error) { caught = error; }
    expect(caught).toBeInstanceOf(ctor);
    expect((caught as Error).name).toBe(ctor.name);
    expect(hasErrorCode(caught, code)).toBe(true);
  });

  it("returns coded errors from safeJsonParse", () => {
    const result = safeJsonParse('{"a":{"b":{}}}', { maxDepth: 1 });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(hasErrorCode(result.error, "ERR_OUT_OF_RANGE")).toBe(true);
  });

  it("does not add a code to errors it does not own", async () => {
    const original = new Error("boom");
    await expect(withRetry(() => Promise.reject(original), { retryCount: 0 })).rejects.toBe(original);
    expect(hasErrorCode(original)).toBe(false);
    expect(() => kit.formatUnit(1, "not-a-unit")).toThrow(RangeError);
    try { kit.formatUnit(1, "not-a-unit"); } catch (error) { expect(hasErrorCode(error)).toBe(false); }
  });

  it("builds every message-bearing validation error with a coded helper", () => {
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir)) {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) { if (entry !== "__tests__") walk(path); }
        else if (path.endsWith(".ts") && !path.endsWith(join("utils", "errors.ts"))) files.push(path);
      }
    };
    walk(join(__dirname, "..", ".."));
    const offenders = files.flatMap((file) => readFileSync(file, "utf8").split("\n")
      .map((line, index) => ({ file, line: index + 1, text: line }))
      .filter(({ text }) => /new (?:Type|Range)Error\((?!\))/.test(text)));
    expect(offenders).toEqual([]);
  });
});
