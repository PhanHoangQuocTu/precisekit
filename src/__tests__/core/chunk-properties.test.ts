import { chunk, groupBy } from "../../modules/array/manipulation";
import { createSeededRng } from "../_helpers/money-oracle";
import { codeOf } from "../_helpers/code";

describe("PK145-006: chunk boundaries and properties", () => {
  const lengths = [0, 1, 2, 3, 10, 31, 32, 33, 100, 1_000, 10_000, 100_000];
  const sizes = [1, 2, 3, 4, 8, 16, 25, 32, 100];

  test("handles boundary array lengths and chunk sizes accurately", () => {
    for (const len of lengths) {
      const input = Array.from({ length: len }, (_, i) => i);
      const testSizes = len >= 10_000 ? [25, 100, len, len + 5] : [...sizes, Math.max(1, len), len + 5];
      for (const size of testSizes) {
        const out = chunk(input, size);
        const expectedChunks = len === 0 ? 0 : Math.ceil(len / size);
        expect(out.length).toBe(expectedChunks);
        let seen = 0;
        for (let c = 0; c < out.length; c++) {
          const part = out[c]!;
          const expectedLen = c === out.length - 1 ? len - c * size : size;
          expect(part.length).toBe(expectedLen);
          for (let j = 0; j < part.length; j++) {
            if (part[j] !== seen++) throw new Error(`Element mismatch at chunk ${c}[${j}]`);
          }
        }
        expect(seen).toBe(len);
      }
    }
  });

  test("preserves element identity, special values, frozen/sparse arrays, and immutability", () => {
    const objA = { id: 1 };
    const objB = { id: 2 };
    const nested = [[1], [2]];
    const mixed = Object.freeze([objA, "s", undefined, NaN, -0, objB, nested]);
    const out = chunk(mixed, 3);
    expect(out.length).toBe(3);
    expect(out[0]![0]).toBe(objA);
    expect(out[0]![2]).toBeUndefined();
    expect(Number.isNaN(out[1]![0])).toBe(true);
    expect(Object.is(out[1]![1], -0)).toBe(true);
    expect(out[1]![2]).toBe(objB);
    expect(out[2]![0]).toBe(nested);
    out[0]!.push("mutated" as never);
    expect(mixed.length).toBe(7);

    // Sparse array semantics match Array.prototype.slice
    const sparse = [1, , 3, , 5];
    const sparseOut = chunk(sparse, 2);
    expect(sparseOut.length).toBe(3);
    expect(0 in sparseOut[0]!).toBe(true);
    expect(1 in sparseOut[0]!).toBe(false);
    expect(0 in sparseOut[1]!).toBe(true);
    expect(1 in sparseOut[1]!).toBe(false);
    expect(sparseOut[2]).toEqual([5]);

    // Safe integer upper size
    expect(chunk([1, 2, 3], Number.MAX_SAFE_INTEGER)).toEqual([[1, 2, 3]]);
  });

  test("rejects invalid inputs and sizes with documented error codes", () => {
    expect(codeOf(() => chunk("abc" as unknown as number[], 2))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => chunk(null as unknown as number[], 2))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => chunk([1, 2], 0))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => chunk([1, 2], -3))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => chunk([1, 2], 1.5))).toBe("ERR_NOT_INTEGER");
    expect(codeOf(() => chunk([1, 2], Number.NaN))).toBe("ERR_NOT_INTEGER");
    expect(codeOf(() => chunk([1, 2], Number.POSITIVE_INFINITY))).toBe("ERR_NOT_INTEGER");
  });

  test("5,000 deterministic seeded chunk property cases", () => {
    const rand = createSeededRng(145006);
    for (let i = 0; i < 5_000; i++) {
      const len = Math.floor(rand() * 65);
      const size = 1 + Math.floor(rand() * 35);
      const input = Array.from({ length: len }, (_, k) => ({ k, v: Math.floor(rand() * 1000) }));
      const snapshot = input.slice();
      const chunks = chunk(input, size);

      expect(input).toEqual(snapshot);
      expect(chunks.length).toBe(len === 0 ? 0 : Math.ceil(len / size));
      const flattened = chunks.flat();
      expect(flattened.length).toBe(len);
      for (let k = 0; k < len; k++) {
        if (flattened[k] !== input[k]) throw new Error(`Identity mismatch at index ${k}`);
      }
      for (let c = 0; c < chunks.length - 1; c++) {
        expect(chunks[c]!.length).toBe(size);
      }
      if (chunks.length > 0) {
        const lastLen = chunks[chunks.length - 1]!.length;
        expect(lastLen).toBeGreaterThanOrEqual(1);
        expect(lastLen).toBeLessThanOrEqual(size);
      }
    }
  });

  test("groupBy preserves null-prototype keys and skips sparse array holes", () => {
    const sparse = ["a", , "b", , "a"];
    const grouped = groupBy(sparse, (x) => x);
    expect(Object.getPrototypeOf(grouped)).toBeNull();
    expect(grouped).toEqual({ a: ["a", "a"], b: ["b"] });

    const protoSafe = groupBy(["__proto__", "constructor", "toString", "__proto__"], (x) => x);
    expect(Object.getPrototypeOf(protoSafe)).toBeNull();
    expect(protoSafe["__proto__"]).toEqual(["__proto__", "__proto__"]);
    expect(protoSafe["constructor"]).toEqual(["constructor"]);
    expect(protoSafe["toString"]).toEqual(["toString"]);
  });
});
