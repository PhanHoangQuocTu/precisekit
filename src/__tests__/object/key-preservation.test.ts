import { deepClone, deepMerge, mapValues, omit } from "../../index";

describe("mapValues key preservation (PK148-004)", () => {
  test("preserves constructor, prototype and own __proto__ keys without prototype pollution", () => {
    expect(mapValues({ constructor: 1, prototype: 2, a: 3 }, (v) => v * 10)).toEqual({
      constructor: 10,
      prototype: 20,
      a: 30,
    });

    const parsed = JSON.parse('{"__proto__":1,"constructor":2,"a":3}') as Record<string, number>;
    const seenKeys: string[] = [];
    const mapped = mapValues(parsed, (v, key) => {
      seenKeys.push(key);
      return key === "__proto__" ? { polluted: true, value: v + 10 } : v + 10;
    });

    expect(seenKeys).toEqual(["__proto__", "constructor", "a"]);
    expect(Object.getOwnPropertyNames(mapped)).toEqual(["__proto__", "constructor", "a"]);
    expect(Object.getPrototypeOf(mapped)).toBe(Object.prototype);
    expect(Object.prototype.hasOwnProperty.call(mapped, "__proto__")).toBe(true);
    expect(Object.getOwnPropertyDescriptor(mapped, "__proto__")?.value).toEqual({
      polluted: true,
      value: 11,
    });
    expect(mapped["constructor"]).toBe(12);
    expect(mapped["a"]).toBe(13);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });

  test("continues to ignore symbol keys and accepts null-prototype objects safely", () => {
    const sym = Symbol("ignored");
    const source = { a: 1, [sym]: 2 };
    const result = mapValues(source, (v) => v * 2);
    expect(result).toEqual({ a: 2 });
    expect(Object.getOwnPropertySymbols(result)).toEqual([]);

    const nullProto = Object.assign(Object.create(null), { constructor: 2, a: 3 }) as Record<string, number>;
    Object.defineProperty(nullProto, "__proto__", { value: 1, enumerable: true, configurable: true, writable: true });
    const mapped = mapValues(nullProto, (v) => v * 5);
    expect(Object.getPrototypeOf(mapped)).toBe(Object.prototype);
    expect(Object.getOwnPropertyNames(mapped)).toEqual(["constructor", "a", "__proto__"]);
    expect(Object.getOwnPropertyDescriptor(mapped, "__proto__")?.value).toBe(5);
  });
});

describe("omit symbol and key preservation (PK148-005)", () => {
  test("preserves own enumerable symbol keys and allows omitting symbol keys", () => {
    const s1 = Symbol("s1");
    const s2 = Symbol("s2");
    const source = { [s1]: 1, [s2]: 2, a: 3, b: 4 };

    const keptSymbols = omit(source, ["a"]);
    expect(Reflect.ownKeys(keptSymbols)).toEqual(["b", s1, s2]);
    expect(keptSymbols[s1]).toBe(1);
    expect(keptSymbols[s2]).toBe(2);
    expect(keptSymbols.b).toBe(4);

    const omittedSymbol = omit(source, [s1, "b"]);
    expect(Reflect.ownKeys(omittedSymbol)).toEqual(["a", s2]);
    expect(omittedSymbol[s2]).toBe(2);
    expect(omittedSymbol.a).toBe(3);

    const numericSource = { 1: "one", 2: "two", a: "a" };
    expect(omit(numericSource, [1])).toEqual({ 2: "two", a: "a" });
  });

  test("follows Reflect.ownKeys order, skips non-enumerable keys, and evaluates getters safely", () => {
    const sKeep = Symbol("keep");
    const sDrop = Symbol("drop");
    const sHidden = Symbol("hidden");
    let keptStringReads = 0;
    let keptSymbolReads = 0;
    let droppedStringReads = 0;
    let droppedSymbolReads = 0;
    let hiddenReads = 0;

    const source: Record<PropertyKey, unknown> = { 2: "two", z: 1, 1: "one" };
    Object.defineProperties(source, {
      keepGetter: {
        enumerable: true,
        get() {
          keptStringReads += 1;
          return "kept";
        },
      },
      dropGetter: {
        enumerable: true,
        get() {
          droppedStringReads += 1;
          return "dropped";
        },
      },
      hiddenString: {
        enumerable: false,
        get() {
          hiddenReads += 1;
          return "secret";
        },
      },
      [sKeep]: {
        enumerable: true,
        get() {
          keptSymbolReads += 1;
          return "sym-kept";
        },
      },
      [sDrop]: {
        enumerable: true,
        get() {
          droppedSymbolReads += 1;
          return "sym-dropped";
        },
      },
      [sHidden]: {
        enumerable: false,
        get() {
          hiddenReads += 1;
          return "sym-secret";
        },
      },
    });

    const result = omit(source, ["z", "dropGetter", sDrop]);
    expect(Reflect.ownKeys(result)).toEqual(["1", "2", "keepGetter", sKeep]);
    expect(result["keepGetter"]).toBe("kept");
    expect(result[sKeep]).toBe("sym-kept");
    expect(keptStringReads).toBe(1);
    expect(keptSymbolReads).toBe(1);
    expect(droppedStringReads).toBe(0);
    expect(droppedSymbolReads).toBe(0);
    expect(hiddenReads).toBe(0);
  });

  test("preserves own __proto__ key without polluting Object.prototype", () => {
    const source = JSON.parse('{"__proto__":{"polluted":true},"a":1}') as Record<string, unknown>;
    const result = omit(source, ["a"]);
    expect(Object.getOwnPropertyNames(result)).toEqual(["__proto__"]);
    expect(Object.getPrototypeOf(result)).toBe(Object.prototype);
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();
  });
});

describe("deepMerge reference-sharing contract (PK148-006)", () => {
  test("shares references for non-plain values while cloning via deepClone detaches them", () => {
    const source = { list: [{ x: 1 }], created: new Date(1000) };
    const merged = deepMerge({}, source);
    expect(merged.list).toBe(source.list);
    expect(merged.created).toBe(source.created);

    merged.list[0]!.x = 9;
    expect(source.list[0]!.x).toBe(9);

    const detached = deepClone(deepMerge({}, source));
    detached.list[0]!.x = 42;
    expect(source.list[0]!.x).toBe(9);
  });
});
