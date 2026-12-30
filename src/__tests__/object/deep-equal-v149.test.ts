import { deepEqual, diffObjects } from "../../index";
import { codeOf } from "../_helpers/code";

const expectSymmetric = (a: unknown, b: unknown, expected: boolean): void => {
  expect(deepEqual(a, b)).toBe(expected);
  expect(deepEqual(b, a)).toBe(expected);
};

class MoneyNumber extends Number {
  currency: string;
  constructor(v: number, currency: string) {
    super(v);
    this.currency = currency;
  }
}

class TaggedString extends String {
  locale: string;
  constructor(v: string, locale: string) {
    super(v);
    this.locale = locale;
  }
}

class TaggedDate extends Date {
  label: string;
  constructor(ms: number, label: string) {
    super(ms);
    this.label = label;
  }
}

class TaggedRegExp extends RegExp {
  tag: string;
  constructor(pattern: string, flags: string, tag: string) {
    super(pattern, flags);
    this.tag = tag;
  }
}

class TaggedMap<K, V> extends Map<K, V> {
  meta: string;
  constructor(entries: readonly (readonly [K, V])[], meta: string) {
    super(entries);
    this.meta = meta;
  }
}

class TaggedSet<T> extends Set<T> {
  meta: string;
  constructor(values: readonly T[], meta: string) {
    super(values);
    this.meta = meta;
  }
}

describe("PK149-006: deepEqual compares subclass own enumerable fields", () => {
  test("compares extra string and symbol fields on built-in subclasses", () => {
    const sym = Symbol("extra");

    expectSymmetric(new MoneyNumber(1, "USD"), new MoneyNumber(1, "USD"), true);
    expectSymmetric(new MoneyNumber(1, "USD"), new MoneyNumber(1, "VND"), false);
    expect(diffObjects({ m: new MoneyNumber(1, "USD") }, { m: new MoneyNumber(1, "VND") }).length).toBe(1);

    expectSymmetric(new TaggedString("a", "en"), new TaggedString("a", "en"), true);
    expectSymmetric(new TaggedString("a", "en"), new TaggedString("a", "vi"), false);

    expectSymmetric(new TaggedDate(1000, "a"), new TaggedDate(1000, "a"), true);
    expectSymmetric(new TaggedDate(1000, "a"), new TaggedDate(1000, "b"), false);

    expectSymmetric(new TaggedRegExp("abc", "g", "a"), new TaggedRegExp("abc", "g", "a"), true);
    expectSymmetric(new TaggedRegExp("abc", "g", "a"), new TaggedRegExp("abc", "g", "b"), false);

    expectSymmetric(new TaggedMap([[{ a: 1 }, 2]], "m1"), new TaggedMap([[{ a: 1 }, 2]], "m1"), true);
    expectSymmetric(new TaggedMap([[{ a: 1 }, 2]], "m1"), new TaggedMap([[{ a: 1 }, 2]], "m2"), false);

    expectSymmetric(new TaggedSet([{ a: 1 }], "s1"), new TaggedSet([{ a: 1 }], "s1"), true);
    expectSymmetric(new TaggedSet([{ a: 1 }], "s1"), new TaggedSet([{ a: 1 }], "s2"), false);

    const symSetA = Object.assign(new Set([1]), { [sym]: 1 });
    const symSetB = Object.assign(new Set([1]), { [sym]: 2 });
    expectSymmetric(symSetA, symSetB, false);

    // Pure built-ins without extra fields stay equal (not treated as opaque)
    expectSymmetric(new Date(100), new Date(100), true);
    expectSymmetric(/a/g, /a/g, true);
    expectSymmetric(new Number(5), new Number(5), true);
    expectSymmetric(new Map(), new Map(), true);
    expectSymmetric(new Set(), new Set(), true);

    // Custom class spoofing Symbol.toStringTag = "Number" is still compared by fields
    class CustomNumTag {
      v: number;
      constructor(v: number) {
        this.v = v;
      }
      get [Symbol.toStringTag](): string {
        return "Number";
      }
    }
    expectSymmetric(new CustomNumTag(1), new CustomNumTag(1), true);
    expectSymmetric(new CustomNumTag(1), new CustomNumTag(2), false);

    // Arrays ignore extra properties (like RegExp match().index) and RegExp ignores lastIndex
    const m1 = "abc".match(/b/)!;
    const m2 = ["b"];
    expectSymmetric(m1, m2, true);
    const r1 = /a/g;
    const r2 = /a/g;
    r1.lastIndex = 5;
    expectSymmetric(r1, r2, true);
  });
});

describe("PK149-005: deepEqual polynomial Set/Map matching, memoization, and step cap", () => {
  test("handles 200-level shared-child Set/Map DAGs in milliseconds", () => {
    const buildSetDag = (depth: number, leaf: number): Set<unknown> => {
      let s: unknown = { v: leaf };
      for (let i = 0; i < depth; i++) s = new Set([{ a: s }, { b: s }, { a: s }]);
      return s as Set<unknown>;
    };
    const buildMapDag = (depth: number, leaf: number): Map<unknown, unknown> => {
      let m: unknown = { v: leaf };
      for (let i = 0; i < depth; i++) m = new Map([[{ a: m }, 1], [{ b: m }, 2]]);
      return m as Map<unknown, unknown>;
    };

    const t0 = performance.now();
    expectSymmetric(buildSetDag(200, 1), buildSetDag(200, 1), true);
    expectSymmetric(buildSetDag(200, 1), buildSetDag(200, 2), false);
    expectSymmetric(buildMapDag(200, 1), buildMapDag(200, 1), true);
    expectSymmetric(buildMapDag(200, 1), buildMapDag(200, 2), false);
    expect(performance.now() - t0).toBeLessThan(1000);
  });

  test("handles 10,000-element reversed Sets and Maps via shallow signature bucketing", () => {
    const itemsA = Array.from({ length: 10_000 }, (_, i) => ({ id: i, tag: i % 7 }));
    const itemsB = Array.from({ length: 10_000 }, (_, i) => ({ id: 9_999 - i, tag: (9_999 - i) % 7 }));
    const t0 = performance.now();
    expectSymmetric(new Set(itemsA), new Set(itemsB), true);
    expectSymmetric(
      new Map(itemsA.map((item, i) => [item, i])),
      new Map(itemsB.map((item) => [item, item.id])),
      true,
    );
    expect(performance.now() - t0).toBeLessThan(1000);
  });

  test("handles 30-level cyclic Sets without hanging", () => {
    const buildCyclic = (depth: number, leaf: number): Set<unknown> => {
      const root: Set<unknown> = new Set();
      let cur: unknown = { leaf, root };
      for (let i = 0; i < depth; i++) cur = new Set([{ a: cur, root }, { b: cur, root }]);
      root.add(cur);
      return root;
    };
    expectSymmetric(buildCyclic(30, 1), buildCyclic(30, 1), true);
    expectSymmetric(buildCyclic(30, 1), buildCyclic(30, 2), false);
  });

  test("does not poison shared different-cache with provisional cyclic trial failures", () => {
    // 1-level cyclic greedy Set: under false local hypothesis (u1, v1), shared child (boxA, boxB)
    // is evaluated first and fails via greedy matching; (boxA, boxB) must not be cached as globally different.
    const u1: Record<string, unknown> = { box: null, d: { d: { id: 1 } } };
    const u2: Record<string, unknown> = { box: null, d: { d: { id: 2 } } };
    const v1: Record<string, unknown> = { box: null, d: { d: { id: 2 } } };
    const v2: Record<string, unknown> = { box: null, d: { d: { id: 1 } } };
    const boxA = new Set([{ a: { b: { ref: u1 } } }, { a: { b: { ref: u2 } } }]);
    const boxB = new Set([{ a: { b: { ref: v1 } } }, { a: { b: { ref: v2 } } }]);
    u1["box"] = boxA;
    u2["box"] = boxA;
    v1["box"] = boxB;
    v2["box"] = boxB;
    expectSymmetric(new Set([u1, u2]), new Set([v1, v2]), true);

    // 2-level nested cyclic Set: equalPairs(innerA, innerB) runs as a sub-trial under false outer
    // assumption (x1, y1), fails provisionally, and must NOT cache (innerA, innerB) in state.different.
    const x1: Record<string, unknown> = { outer: null, d: { d: { id: 1 } } };
    const x2: Record<string, unknown> = { outer: null, d: { d: { id: 2 } } };
    const y1: Record<string, unknown> = { outer: null, d: { d: { id: 2 } } };
    const y2: Record<string, unknown> = { outer: null, d: { d: { id: 1 } } };
    const innerA = { s: new Set([{ a: { b: { ref: x1 } } }, { a: { b: { ref: x2 } } }]) };
    const innerB = { s: new Set([{ a: { b: { ref: y1 } } }, { a: { b: { ref: y2 } } }]) };
    const outerA = new Set([innerA, { s: new Set([{ a: { b: { ref: 0 } } }]) }]);
    const outerB = new Set([innerB, { s: new Set([{ a: { b: { ref: 0 } } }]) }]);
    x1["outer"] = outerA;
    x2["outer"] = outerA;
    y1["outer"] = outerB;
    y2["outer"] = outerB;
    expectSymmetric(new Set([x1, x2]), new Set([y1, y2]), true);
  });

  test("throws ERR_OUT_OF_RANGE when hostile deep-collision Sets exceed MAX_MATCH_STEPS", () => {
    const makeDeep = (id: number): Record<string, unknown> => {
      let node: Record<string, unknown> = { id };
      for (let d = 0; d < 14; d++) node = { n: node };
      return node;
    };
    const left = new Set(Array.from({ length: 1_000 }, (_, i) => makeDeep(i)));
    const right = new Set(Array.from({ length: 1_000 }, (_, i) => makeDeep(999 - i)));
    expect(codeOf(() => deepEqual(left, right))).toBe("ERR_OUT_OF_RANGE");
  });

  test("does not count regular non-Set/Map comparisons against MAX_MATCH_STEPS", () => {
    const makeArr = (n: number) => Array.from({ length: n }, (_, i) => ({ x: i }));
    expect(deepEqual(makeArr(5_000), makeArr(5_000))).toBe(true);
  });

  test("seeded property test: 5,000 random cyclic graphs preserve symmetry and shuffled Set/Map equality", () => {
    let seed = 0x1490_5eed;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x1_0000_0000;
    };
    const randInt = (n: number): number => Math.floor(rand() * n);
    const shuffle = <T>(items: T[]): T[] => {
      const out = items.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = randInt(i + 1);
        [out[i], out[j]] = [out[j]!, out[i]!];
      }
      return out;
    };

    const makeGraph = (depth: number, pool: object[]): unknown => {
      if (depth <= 0) {
        const pick = randInt(7);
        if (pick === 0) return 0;
        if (pick === 1) return -0;
        if (pick === 2) return NaN;
        if (pick === 3) return randInt(3);
        if (pick === 4) return pick === 4 ? "k" + randInt(3) : true;
        if (pick === 5 && pool.length > 0) return pool[randInt(pool.length)];
        return null;
      }
      const kind = randInt(4);
      if (kind === 0) {
        const obj: Record<string, unknown> = {};
        pool.push(obj);
        const count = randInt(3);
        for (let i = 0; i < count; i++) obj["k" + randInt(3)] = makeGraph(depth - 1, pool);
        return obj;
      }
      if (kind === 1) {
        const arr: unknown[] = [];
        pool.push(arr);
        const count = randInt(3);
        for (let i = 0; i < count; i++) arr.push(makeGraph(depth - 1, pool));
        return arr;
      }
      if (kind === 2) {
        const set = new Set<unknown>();
        pool.push(set);
        const count = randInt(3);
        for (let i = 0; i < count; i++) set.add(makeGraph(depth - 1, pool));
        return set;
      }
      const map = new Map<unknown, unknown>();
      pool.push(map);
      const count = randInt(3);
      for (let i = 0; i < count; i++) map.set(makeGraph(depth - 1, pool), makeGraph(depth - 1, pool));
      return map;
    };

    const cloneShuffled = (value: unknown, map = new Map<object, object>()): unknown => {
      if (typeof value !== "object" || value === null) return value === 0 ? -0 : value;
      if (map.has(value)) return map.get(value);
      if (Array.isArray(value)) {
        const copy: unknown[] = [];
        map.set(value, copy);
        for (const item of value) copy.push(cloneShuffled(item, map));
        return copy;
      }
      if (value instanceof Set) {
        const copy = new Set<unknown>();
        map.set(value, copy);
        for (const item of shuffle([...value])) copy.add(cloneShuffled(item, map));
        return copy;
      }
      if (value instanceof Map) {
        const copy = new Map<unknown, unknown>();
        map.set(value, copy);
        for (const [k, v] of shuffle([...value.entries()])) copy.set(cloneShuffled(k, map), cloneShuffled(v, map));
        return copy;
      }
      const copy: Record<string, unknown> = {};
      map.set(value, copy);
      for (const k of shuffle(Object.keys(value))) copy[k] = cloneShuffled((value as Record<string, unknown>)[k], map);
      return copy;
    };

    for (let i = 0; i < 5_000; i++) {
      const a = makeGraph(3, []);
      const aClone = cloneShuffled(a);
      expect(deepEqual(a, aClone)).toBe(true);
      expect(deepEqual(aClone, a)).toBe(true);

      const b = makeGraph(3, []);
      expect(deepEqual(a, b)).toBe(deepEqual(b, a));
    }
  });
});
