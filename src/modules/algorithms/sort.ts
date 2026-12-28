import type { Comparator } from "../../types";
import { assertArray, describeValue } from "../../utils/validate";
import { invalidNumber, outOfRange } from "../../utils/numeric";
import { defaultCompare } from "../../utils/compare";
import { getInBounds, heapify, merge, swapInBounds } from "./helpers";

// Widest value range (max - min) counting sort will allocate counters for
const MAX_COUNTING_SORT_RANGE = 10_000_000;

const assertSafeIntegers = (arr: readonly unknown[]): void => {
  assertArray(arr, "arr");
  for (let i = 0; i < arr.length; i++) {
    const num = arr[i];
    if (typeof num !== "number" || !Number.isFinite(num)) throw invalidNumber(`arr[${i}]`, num);
    if (!Number.isSafeInteger(num)) {
      throw outOfRange(`Only safe integers are supported, received ${describeValue(num)} at index ${i}`);
    }
  }
};

const QUICKSORT_INSERTION_CUTOFF = 16;

/**
 * Immutable iterative quick sort using median-of-three pivot selection, three-way Dutch National Flag
 * partitioning, an insertion-sort cutoff for tiny subarrays, and O(log n) bounded stack depth
 * (pushing the larger partition first so adversarial inputs never overflow the call stack).
 */
const quickSort = <T>(
  arr: readonly T[],
  compareFn: Comparator<T> = defaultCompare
): T[] => {
  assertArray(arr, "arr");
  const n = arr.length;
  if (n <= 1) return [...arr];

  const result = [...arr];
  const stack: number[] = [0, n - 1];

  while (stack.length > 0) {
    let hi = stack.pop()!;
    let lo = stack.pop()!;

    while (hi - lo > QUICKSORT_INSERTION_CUTOFF) {
      const mid = (lo + hi) >>> 1;
      const a = result[lo]!;
      const b = result[mid]!;
      const c = result[hi]!;
      const pivot = compareFn(a, b) < 0
        ? (compareFn(b, c) < 0 ? b : compareFn(a, c) < 0 ? c : a)
        : (compareFn(a, c) < 0 ? a : compareFn(b, c) < 0 ? c : b);

      let lt = lo;
      let i = lo;
      let gt = hi;
      while (i <= gt) {
        const item = result[i]!;
        const cmp = compareFn(item, pivot);
        if (cmp < 0) {
          result[i] = result[lt]!;
          result[lt] = item;
          lt++;
          i++;
        } else if (cmp > 0) {
          result[i] = result[gt]!;
          result[gt] = item;
          gt--;
        } else {
          i++;
        }
      }

      const leftSize = lt - lo;
      const rightSize = hi - gt;
      if (leftSize > rightSize) {
        if (leftSize > 1) stack.push(lo, lt - 1);
        lo = gt + 1;
      } else {
        if (rightSize > 1) stack.push(gt + 1, hi);
        hi = lt - 1;
      }
    }

    for (let i = lo + 1; i <= hi; i++) {
      const current = result[i]!;
      let j = i - 1;
      while (j >= lo && compareFn(result[j]!, current) > 0) {
        result[j + 1] = result[j]!;
        j--;
      }
      result[j + 1] = current;
    }
  }

  return result;
};

// O(n log n) - Merge sort
const mergeSort = <T>(
  arr: readonly T[],
  compareFn: Comparator<T> = defaultCompare
): T[] => {
  assertArray(arr, "arr");
  if (arr.length <= 1) return [...arr];

  const mid = Math.floor(arr.length / 2);
  const left = mergeSort(arr.slice(0, mid), compareFn);
  const right = mergeSort(arr.slice(mid), compareFn);

  return merge(left, right, compareFn);
};

/** Sorts a copy of `arr` using insertion sort (`O(n²)` worst-case, `O(n)` nearly sorted; stable). */
export const insertionSort = <T>(
  arr: readonly T[],
  compareFn: Comparator<T> = defaultCompare
): T[] => {
  assertArray(arr, "arr");
  const result = [...arr];
  for (let i = 1; i < result.length; i++) {
    const current = getInBounds(result, i);
    let j = i - 1;
    while (j >= 0 && compareFn(getInBounds(result, j), current) > 0) {
      result[j + 1] = getInBounds(result, j);
      j--;
    }
    result[j + 1] = current;
  }
  return result;
};

/** Sorts a copy of `arr` using selection sort (`O(n²)` comparisons with minimal swaps). */
export const selectionSort = <T>(
  arr: readonly T[],
  compareFn: Comparator<T> = defaultCompare
): T[] => {
  assertArray(arr, "arr");
  const result = [...arr];
  for (let i = 0; i < result.length - 1; i++) {
    let minIndex = i;
    for (let j = i + 1; j < result.length; j++) {
      if (compareFn(getInBounds(result, j), getInBounds(result, minIndex)) < 0) {
        minIndex = j;
      }
    }
    if (minIndex !== i) {
      swapInBounds(result, i, minIndex);
    }
  }
  return result;
};

/** Sorts a copy of `arr` using bubble sort with early exit (`O(n)` when already sorted; stable). */
export const bubbleSort = <T>(
  arr: readonly T[],
  compareFn: Comparator<T> = defaultCompare
): T[] => {
  assertArray(arr, "arr");
  const result = [...arr];
  let swapped: boolean;

  for (let i = 0; i < result.length - 1; i++) {
    swapped = false;
    for (let j = 0; j < result.length - i - 1; j++) {
      if (compareFn(getInBounds(result, j), getInBounds(result, j + 1)) > 0) {
        swapInBounds(result, j, j + 1);
        swapped = true;
      }
    }
    if (!swapped) break; // Early exit if no swaps
  }

  return result;
};

/** Sorts a copy of `arr` using binary heap sort (`O(n log n)` guaranteed worst-case). */
export const heapSort = <T>(
  arr: readonly T[],
  compareFn: Comparator<T> = defaultCompare
): T[] => {
  assertArray(arr, "arr");
  const result = [...arr];
  const n = result.length;

  // Build max heap
  for (let i = Math.floor(n / 2) - 1; i >= 0; i--) {
    heapify(result, n, i, compareFn);
  }

  // Extract elements from heap one by one
  for (let i = n - 1; i > 0; i--) {
    swapInBounds(result, 0, i);
    heapify(result, i, 0, compareFn);
  }

  return result;
};

const u32At = (arr: Uint32Array, index: number): number => arr[index] as number;
const f64At = (arr: Float64Array, index: number): number => arr[index] as number;

/** Stable linear-time `O(n + k)` counting sort for safe integers (including negatives) within bounded range. */
export const countingSort = (arr: readonly number[]): number[] => {
  assertSafeIntegers(arr);
  if (arr.length <= 1) return [...arr];

  let min = arr[0] as number;
  let max = min;
  for (const num of arr) {
    if (num < min) min = num;
    if (num > max) max = num;
  }
  const range = max - min;
  if (range > MAX_COUNTING_SORT_RANGE) {
    throw outOfRange(
      `Value range ${range} exceeds counting sort limit of ${MAX_COUNTING_SORT_RANGE}; use radixSort or mergeSort`
    );
  }

  const count = new Uint32Array(range + 1);
  for (const num of arr) {
    const bucket = num - min;
    count[bucket] = u32At(count, bucket) + 1;
  }
  for (let i = 1; i <= range; i++) {
    count[i] = u32At(count, i) + u32At(count, i - 1);
  }

  // Walk backwards so equal values keep their relative order
  const result = new Array<number>(arr.length);
  for (let i = arr.length - 1; i >= 0; i--) {
    const value = arr[i] as number;
    const bucket = value - min;
    const slot = u32At(count, bucket) - 1;
    count[bucket] = slot;
    result[slot] = value;
  }
  return result;
};

// LSD radix sort on non-negative safe integers, one byte per pass
const radixSortMagnitudes = (values: Float64Array): Float64Array => {
  let max = 0;
  for (const v of values) if (v > max) max = v;
  let source: Float64Array = values;
  let target: Float64Array = new Float64Array(values.length);
  const count = new Uint32Array(256);
  for (let divisor = 1; divisor <= max; divisor *= 256) {
    count.fill(0);
    for (let i = 0; i < source.length; i++) {
      const byte = Math.floor(f64At(source, i) / divisor) % 256;
      count[byte] = u32At(count, byte) + 1;
    }
    for (let i = 1; i < 256; i++) {
      count[i] = u32At(count, i) + u32At(count, i - 1);
    }
    for (let i = source.length - 1; i >= 0; i--) {
      const value = f64At(source, i);
      const byte = Math.floor(value / divisor) % 256;
      const slot = u32At(count, byte) - 1;
      count[byte] = slot;
      target[slot] = value;
    }
    [source, target] = [target, source];
  }
  return source;
};

// LSD radix sort on non-negative bigints, 16 bits per pass
const radixSortBigMagnitudes = (values: bigint[]): bigint[] => {
  let max = 0n;
  for (const v of values) if (v > max) max = v;
  let source = values;
  let target = new Array<bigint>(values.length);
  const count = new Uint32Array(65536);
  for (let shift = 0n; max >> shift > 0n; shift += 16n) {
    count.fill(0);
    for (const v of source) {
      const chunk = Number((v >> shift) & 0xffffn);
      count[chunk] = u32At(count, chunk) + 1;
    }
    for (let i = 1; i < 65536; i++) {
      count[i] = u32At(count, i) + u32At(count, i - 1);
    }
    for (let i = source.length - 1; i >= 0; i--) {
      const value = source[i] as bigint;
      const chunk = Number((value >> shift) & 0xffffn);
      const slot = u32At(count, chunk) - 1;
      count[chunk] = slot;
      target[slot] = value;
    }
    [source, target] = [target, source];
  }
  return source;
};

/**
 * Stable LSD radix sort (`O(d * n)`) for safe integers or `bigint` arrays (including negative values).
 * Rejects mixed number/bigint arrays or non-integer inputs.
 */
export function radixSort(arr: readonly number[]): number[];
export function radixSort(arr: readonly bigint[]): bigint[];
export function radixSort(arr: readonly (number | bigint)[]): (number | bigint)[] {
  assertArray(arr, "arr");
  if (arr.length > 0 && typeof arr[0] === "bigint") {
    for (let i = 0; i < arr.length; i++) {
      if (typeof arr[i] !== "bigint") throw invalidNumber(`arr[${i}]`, arr[i]);
    }
    const items = arr as readonly bigint[];
    const negatives = radixSortBigMagnitudes(items.filter((v) => v < 0n).map((v) => -v)).reverse().map((v) => -v);
    return negatives.concat(radixSortBigMagnitudes(items.filter((v) => v >= 0n)));
  }
  assertSafeIntegers(arr);
  if (arr.length <= 1) return [...arr];
  const numbers = arr as readonly number[];
  const negatives: number[] = [];
  const positives: number[] = [];
  for (const v of numbers) (v < 0 ? negatives : positives).push(v < 0 ? -v : v);
  const sortedNegatives = Array.from(radixSortMagnitudes(Float64Array.from(negatives)), (v) => -v).reverse();
  return sortedNegatives.concat(Array.from(radixSortMagnitudes(Float64Array.from(positives))));
}

export { quickSort, mergeSort };
