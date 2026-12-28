import { isValidLuhn, quickSort } from "../../index";

function createPrng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function luhnReference(value: unknown): boolean {
  if (typeof value !== "string" || value.length < 2 || value.length > 128) return false;
  const digits: number[] = [];
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c >= 48 && c <= 57) {
      digits.push(c - 48);
      if (digits.length > 64) return false;
    } else if (c !== 32 && c !== 45) {
      return false;
    }
  }
  if (digits.length < 2) return false;
  let sum = 0;
  let dbl = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits[i]!;
    if (dbl) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    dbl = !dbl;
  }
  return sum % 10 === 0;
}

describe("v1.4.7: iterative quickSort stack safety & parity", () => {
  test("does not mutate frozen inputs and matches Array#sort across random distributions", () => {
    const rand = createPrng(0x147001);
    for (let trial = 0; trial < 200; trial++) {
      const len = Math.floor(rand() * 80);
      const distinct = trial % 3 === 0 ? 3 : 1000;
      const input = Object.freeze(Array.from({ length: len }, () => Math.floor(rand() * distinct) - 500));
      const expected = [...input].sort((a, b) => a - b);
      expect(quickSort(input)).toEqual(expected);
      expect(quickSort(input, (a, b) => b - a)).toEqual([...expected].reverse());
    }
  });

  test("handles 50,000-element adversarial middle-pivot killer input without stack overflow", () => {
    // Classic anti-quicksort middle-pivot killer construction
    const n = 50_000;
    const killer = new Array<number>(n);
    for (let i = 0; i < n; i++) killer[i] = i;
    for (let i = 2; i < n; i++) {
      const mid = i >> 1;
      const tmp = killer[i]!;
      killer[i] = killer[mid]!;
      killer[mid] = tmp;
    }
    const sorted = quickSort(killer);
    expect(sorted.length).toBe(n);
    expect(sorted[0]).toBe(0);
    expect(sorted[n - 1]).toBe(n - 1);
    for (let i = 1; i < n; i++) {
      if (sorted[i - 1]! > sorted[i]!) expect(sorted[i - 1]).toBeLessThanOrEqual(sorted[i]!);
    }
  });

  test("handles all-equal, sorted, reverse-sorted, and tiny arrays", () => {
    expect(quickSort([])).toEqual([]);
    expect(quickSort([1])).toEqual([1]);
    expect(quickSort([2, 1])).toEqual([1, 2]);
    expect(quickSort(new Array(2000).fill(7))).toEqual(new Array(2000).fill(7));
    const asc = Array.from({ length: 1000 }, (_, i) => i);
    const desc = [...asc].reverse();
    expect(quickSort(asc)).toEqual(asc);
    expect(quickSort(desc)).toEqual(asc);
  });
});

describe("v1.4.7: zero-allocation isValidLuhn differential & boundary suite", () => {
  test("matches reference implementation across 5,000 generated strings and edge boundaries", () => {
    const rand = createPrng(0x147002);
    const alphabet = "0123456789 -a!é";
    for (let i = 0; i < 5_000; i++) {
      const len = i % 20 === 0 ? 128 + (i % 3) : Math.floor(rand() * 75);
      let s = "";
      const pure = i % 2 === 0;
      for (let j = 0; j < len; j++) {
        const pool = pure ? "0123456789 -" : alphabet;
        s += pool[Math.floor(rand() * pool.length)]!;
      }
      expect(isValidLuhn(s)).toBe(luhnReference(s));
    }

    // Exact digit-count boundaries: 1, 2, 64, 65 digits; length 128, 129
    expect(isValidLuhn("0")).toBe(false);
    expect(isValidLuhn("00")).toBe(true);
    expect(isValidLuhn(" 0 - 0 ")).toBe(true);
    expect(isValidLuhn("0".repeat(64))).toBe(true);
    expect(isValidLuhn("0".repeat(65))).toBe(false);
    expect(isValidLuhn("0 ".repeat(64))).toBe(true); // 128 chars, 64 digits
    expect(isValidLuhn("0 ".repeat(64) + " ")).toBe(false); // 129 chars
    expect(isValidLuhn("   -  ")).toBe(false);
    expect(isValidLuhn(null)).toBe(false);
    expect(isValidLuhn(1234567890)).toBe(false);
  });
});
