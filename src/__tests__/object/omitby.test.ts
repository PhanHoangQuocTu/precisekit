import { omitBy, pickBy } from "../../index";

describe("omitBy", () => {
  test("drops the properties the predicate accepts and keeps the rest", () => {
    expect(omitBy({ a: 1, b: 2, c: 3 }, (value) => value > 1)).toEqual({ a: 1 });
    expect(omitBy({ id: 7, note: null, flag: false }, (value) => value === null)).toEqual({ id: 7, flag: false });
    expect(omitBy({ id: 7, name: "An" }, (_value, key) => key === "name")).toEqual({ id: 7 });
  });

  test("is the exact complement of pickBy, including key order and symbols", () => {
    const sym = Symbol("s");
    const source = { 2: "two", b: 1, 1: "one", a: 2, [sym]: 3 };
    const predicate = (value: unknown) => value === 1 || value === "two";
    const picked = pickBy(source, predicate);
    const omitted = omitBy(source, predicate);
    expect(Reflect.ownKeys(omitted)).toEqual(["1", "a", sym]);
    expect([...Reflect.ownKeys(picked), ...Reflect.ownKeys(omitted)].sort((x, y) => String(x).localeCompare(String(y))))
      .toEqual(Reflect.ownKeys(source).sort((x, y) => String(x).localeCompare(String(y))));
  });

  test("passes value, key and the source object to the predicate", () => {
    const source = { a: 1 };
    const calls: unknown[][] = [];
    omitBy(source, (...args) => (calls.push(args), false));
    expect(calls).toEqual([[1, "a", source]]);
  });

  test("does not mutate the source, skips non-enumerable and inherited properties, and returns a plain copy", () => {
    const base = { inherited: 1 };
    const source = Object.create(base) as Record<string, number>;
    source["own"] = 2;
    Object.defineProperty(source, "hidden", { value: 3, enumerable: false });
    const result = omitBy(source, () => false);
    expect(result).toEqual({ own: 2 });
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(Object.keys(source)).toEqual(["own"]);
  });

  test("copies an own __proto__ key as data and never pollutes prototypes", () => {
    const source = JSON.parse('{"__proto__":{"polluted":true},"keep":1}') as Record<string, unknown>;
    const result = omitBy(source, (_value, key) => key === "keep");
    expect(Object.getOwnPropertyNames(result)).toEqual(["__proto__"]);
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });

  test("runs own getters once per property", () => {
    let reads = 0;
    const source = { get lazy() { reads += 1; return 5; } };
    expect(omitBy(source, () => false)).toEqual({ lazy: 5 });
    expect(reads).toBe(1);
  });

  test("handles empty objects and rejects malformed arguments", () => {
    expect(omitBy({}, () => true)).toEqual({});
    expect(() => omitBy(null as never, () => true)).toThrow(TypeError);
    expect(() => omitBy({}, "x" as never)).toThrow(TypeError);
  });

  test("a throwing predicate propagates and leaves the source untouched", () => {
    const source = { a: 1, b: 2 };
    expect(() => omitBy(source, () => { throw new Error("stop"); })).toThrow("stop");
    expect(source).toEqual({ a: 1, b: 2 });
  });

  test("type guard narrows the kept properties", () => {
    const result: { a?: number; b?: string } = omitBy(
      { a: 1, b: "x" as string | null } as { a: number; b: string | null },
      (value): value is null => value === null
    );
    expect(result).toEqual({ a: 1, b: "x" });
  });
});
