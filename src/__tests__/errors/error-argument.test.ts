import { chunk, clamp, divide, getErrorArgument, hasErrorCode, mapConcurrent, parseQueryString, round, summary, toNumber } from "../../index";

const caught = (run: () => unknown): unknown => {
  try { run(); } catch (error) { return error; }
  return undefined;
};

describe("v0.8.4 error.argument", () => {
  it.each([
    ["chunk size", () => chunk([1], 0), "size"],
    ["clamp min", () => clamp(1, 5, 2), "min"],
    ["toNumber value", () => toNumber(Infinity), "value"],
    ["mapConcurrent concurrency", () => mapConcurrent([1], async (v) => v, { concurrency: 0 }), "concurrency"],
    ["parseQueryString query", () => parseQueryString(5 as never), "query"],
    ["summary operand", () => summary("a", 1), "a"],
    ["round decimals", () => round(1, -1), "decimals"],
  ])("names the argument for %s", (_label, run, argument) => {
    const error = caught(run);
    expect(hasErrorCode(error)).toBe(true);
    expect(getErrorArgument(error)).toBe(argument);
    expect((error as { argument?: string }).argument).toBe(argument);
  });

  it("returns undefined when no argument is named", () => {
    const divisionByZero = caught(() => divide(1, 0));
    expect(hasErrorCode(divisionByZero, "ERR_DIVISION_BY_ZERO")).toBe(true);
    expect(getErrorArgument(divisionByZero)).toBeUndefined();
    expect(getErrorArgument(new Error("boom"))).toBeUndefined();
    expect(getErrorArgument(null)).toBeUndefined();
    expect(getErrorArgument("size")).toBeUndefined();
  });

  it("never throws, even for hostile objects", () => {
    const hostile = { get argument(): string { throw new Error("getter"); } };
    expect(getErrorArgument(hostile)).toBeUndefined();
    expect(getErrorArgument({ argument: 7 })).toBeUndefined();
    expect(getErrorArgument({ argument: "" })).toBeUndefined();
    expect(getErrorArgument({ argument: "size" })).toBe("size");
  });

  it("keeps class, name and message unchanged", () => {
    const error = caught(() => chunk([1], 0)) as RangeError;
    expect(error).toBeInstanceOf(RangeError);
    expect(error.name).toBe("RangeError");
    expect(error.message).toBe("size must be a positive integer");
  });
});
