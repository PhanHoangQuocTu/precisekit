import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import * as array from "../../entries/array";
import * as async from "../../entries/async";
import * as date from "../../entries/date";
import * as errors from "../../entries/errors";
import * as normalization from "../../entries/normalization";
import * as security from "../../entries/security";
import * as text from "../../entries/text";
import * as root from "../../index";
import * as helper from "../../modules/helper";
import * as money from "../../modules/money";
import { codeOf } from "../_helpers/code";

const rootExports = root as unknown as Record<string, unknown>;
const entries: Record<string, Record<string, unknown>> = { array, async, date, errors, normalization, security, text };

/** Names whose value differs from the root export; reading each property also resolves every re-export. */
const differing = (module: Record<string, unknown>): string[] =>
  Object.keys(module).filter((name) => name in rootExports && module[name] !== rootExports[name]);

describe("entry points share one implementation", () => {
  test("every entry file is covered here", () => {
    const files = readdirSync(resolve(__dirname, "../../entries")).map((file) => file.replace(/\.ts$/, ""));
    expect(files.sort()).toEqual(Object.keys(entries).sort());
  });

  test.each(Object.entries(entries))("entries/%s", (_name, entry) => {
    const names = Object.keys(entry).filter((name) => name !== "default" && name !== "__esModule");
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => !(name in rootExports))).toEqual([]);
    expect(differing(entry)).toEqual([]);
  });

  test("domain barrels", () => {
    expect(differing(helper as unknown as Record<string, unknown>)).toEqual([]);
    expect(differing(money as unknown as Record<string, unknown>)).toEqual([]);
  });
});

describe("input boundaries of existing helpers", () => {
  test("withTimeout rejects an aborted signal without leaking the promise's own rejection", async () => {
    const reason = new Error("stopped");
    const signal = AbortSignal.abort(reason);
    await expect(root.withTimeout(Promise.resolve(1), 10, { signal })).rejects.toBe(reason);
    await expect(root.withTimeout(Promise.reject(new Error("late")), 10, { signal })).rejects.toBe(reason);
  });

  test("strict conversions", () => {
    expect(helper.toString(new Date(Number.NaN))).toBe("Invalid Date");
    expect(codeOf(() => helper.toNumber("1e999"))).toBe("ERR_INVALID_ARG_VALUE");
    expect(codeOf(() => helper.toNumber("9007199254740993"))).toBe("ERR_OUT_OF_RANGE");
  });

  test("query strings", () => {
    expect(codeOf(() => root.parseQueryString("__proto__=1"))).toBe("ERR_UNSAFE_KEY");
    expect(codeOf(() => root.parseQueryString(1 as unknown as string))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => root.buildQueryString(JSON.parse('{"__proto__":"x"}') as Record<string, string>))).toBe("ERR_UNSAFE_KEY");
  });

  test("tokens, factorials and paths", () => {
    expect(codeOf(() => root.generateToken(Number.NaN))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => root.factorial(-1n))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => root.addBusinessDays("9999-12-30", 100))).toBe("ERR_OUT_OF_RANGE");
    expect(root.addCalendarMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(root.addCalendarMonths("2023-01-31", 1)).toBe("2023-02-28");
    expect(root.isUrl("https://example.com", { protocols: "https:" as unknown as string[] })).toBe(false);
  });

  test("ranges, durations and flattening", () => {
    expect(codeOf(() => root.range(0, 1e9))).toBe("ERR_OUT_OF_RANGE");
    expect(root.range(5, 1, 1)).toEqual([]);
    expect(codeOf(() => root.parseIsoDuration("PT1HT2M"))).toBe("ERR_INVALID_FORMAT");
    expect(codeOf(() => root.parseIsoDuration("P1.5"))).toBe("ERR_INVALID_FORMAT");
    expect(codeOf(() => root.parseIsoDuration("PT1D"))).toBe("ERR_INVALID_FORMAT");
    expect(codeOf(() => root.parseIsoDuration("PT"))).toBe("ERR_INVALID_FORMAT");
    expect(root.flattenObject(JSON.parse('{"a":{"__proto__":{"x":1},"b":2}}') as Record<string, unknown>)).toEqual({ "a.b": 2 });
  });

  test("a queued limiter task is dropped once when its signal aborts", async () => {
    const limiter = root.createConcurrencyLimiter(1);
    let release: () => void = () => undefined;
    const first = limiter(() => new Promise<void>((resolve) => { release = resolve; }));
    const controller = new AbortController();
    const task = jest.fn();
    const queued = limiter(task, { signal: controller.signal });
    controller.abort(new Error("cancelled"));
    limiter.clear();
    await expect(queued).rejects.toThrow("cancelled");
    release();
    await first;
    expect(task).not.toHaveBeenCalled();
  });
});
