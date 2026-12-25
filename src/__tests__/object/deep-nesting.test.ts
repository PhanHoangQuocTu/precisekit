import { deepClone, deepEqual, deepMerge, diffObjects } from "../../index";
import { codeOf } from "../_helpers/code";

const nested = (depth: number, leaf: unknown = 1): Record<string, unknown> => {
  let value: Record<string, unknown> = { leaf };
  for (let i = 0; i < depth; i++) value = { child: value };
  return value;
};

/** A ring of `length` objects linked through `next`. */
const ring = (length: number, label: unknown = "x"): Record<string, unknown> => {
  const nodes = Array.from({ length }, (): Record<string, unknown> => ({ label }));
  nodes.forEach((node, i) => { node["next"] = nodes[(i + 1) % length]; });
  return nodes[0]!;
};

describe("deeply nested and cyclic objects", () => {
  test("deepEqual has no depth limit", () => {
    expect(deepEqual(nested(200_000), nested(200_000))).toBe(true);
    expect(deepEqual(nested(200_000), nested(200_000, 2))).toBe(false);
    expect(deepEqual(nested(200_000), nested(199_999))).toBe(false);
    expect(diffObjects({ a: [nested(200_000)] }, { a: [nested(200_000)] })).toEqual([]);
  });

  test("deepEqual ends for cycles of different lengths", () => {
    expect(deepEqual(ring(1), ring(2))).toBe(true);
    expect(deepEqual(ring(2), ring(3))).toBe(true);
    expect(deepEqual(ring(4), ring(6))).toBe(true);
    // A lead-in before the loop makes the left object meet a partner again that was not its first.
    expect(deepEqual(ring(1), { label: "x", next: ring(1) })).toBe(true);
    expect(deepEqual(ring(1), { label: "x", next: ring(3) })).toBe(true);
    expect(deepEqual(ring(2), ring(3, "y"))).toBe(false);
    const broken = ring(3);
    ((broken["next"] as Record<string, unknown>)["next"] as Record<string, unknown>)["label"] = "z";
    expect(deepEqual(ring(2), broken)).toBe(false);
  });

  test("deepEqual stays fast when one object is compared with many partners", () => {
    const shared = { a: 1 };
    const started = performance.now();
    expect(deepEqual(Array(100_000).fill(shared), Array.from({ length: 100_000 }, () => ({ a: 1 })))).toBe(true);
    expect(performance.now() - started).toBeLessThan(5_000);
  });

  test("deepEqual handles array lengths, sparse holes, spoofed Array.prototype, and early/late mismatches", () => {
    expect(deepEqual([1, 2, 3], [1, 2])).toBe(false);
    expect(deepEqual([1, 2, 3], [1, 2, 4])).toBe(false);
    const sparse = [1, , 3];
    expect(deepEqual(sparse, [1, undefined, 3])).toBe(false);
    expect(deepEqual(new Array(2), new Array(3))).toBe(false);
    expect(deepEqual(new Array(2), new Array(2))).toBe(true);
    const spoofed = Object.setPrototypeOf({ 0: 1, length: 1 }, Array.prototype);
    expect(deepEqual([1], spoofed)).toBe(false);
    expect(deepEqual(spoofed, [1])).toBe(false);
    const left = Array.from({ length: 100 }, (_, i) => ({ id: i, nested: { v: i } }));
    const rightEarly = Array.from({ length: 100 }, (_, i) => ({ id: i, nested: { v: i === 0 ? -1 : i } }));
    const rightLate = Array.from({ length: 100 }, (_, i) => ({ id: i, nested: { v: i === 99 ? -1 : i } }));
    expect(deepEqual(left, rightEarly)).toBe(false);
    expect(deepEqual(left, rightLate)).toBe(false);
  });

  test("deepClone and deepMerge report an exhausted call stack with a code", () => {
    // Runtimes differ in how deep they can recurse, so success is also fine; an uncoded error is not.
    for (const run of [() => deepClone(nested(1_000_000)), () => deepMerge(nested(200_000), {}), () => deepMerge({}, nested(200_000))]) {
      let code: string | undefined;
      try {
        run();
        code = "ERR_OUT_OF_RANGE";
      } catch (error) {
        expect((error as Error).name).toBe("RangeError");
        code = (error as { code?: string }).code;
      }
      expect(code).toBe("ERR_OUT_OF_RANGE");
    }
    const original = globalThis.structuredClone;
    for (const message of ["Maximum call stack size exceeded", "too much recursion"]) {
      globalThis.structuredClone = () => { throw new RangeError(message); };
      try {
        expect(codeOf(() => deepClone({}))).toBe("ERR_OUT_OF_RANGE");
      } finally {
        globalThis.structuredClone = original;
      }
    }
  });

  test("errors from the caller's own objects pass through unchanged", () => {
    const failure = new RangeError("getter failed");
    const source = { get broken(): never { throw failure; } };
    for (const run of [() => deepClone(source), () => deepMerge(source, {})]) {
      let thrown: unknown;
      try { run(); } catch (error) { thrown = error; }
      expect(thrown).toBe(failure);
    }
    expect(() => deepClone({ fn: () => 1 })).toThrow();
  });
});
