import type { Comparator } from "../../types";

/** @internal Read an element at a proven in-bounds index (supports generic `T` that may itself include `undefined`). */
const getInBounds = <T>(arr: readonly T[], index: number): T => arr[index] as T;

/** @internal Swap two proven in-bounds positions in place. */
const swapInBounds = <T>(arr: T[], a: number, b: number): void => {
  const temp = getInBounds(arr, a);
  arr[a] = getInBounds(arr, b);
  arr[b] = temp;
};

/**
 * Merges two arrays that are each sorted by `compareFn` into a new sorted array, O(n).
 * Stable: on ties, items from `left` come first. Inputs are not mutated and are not validated.
 * @example merge([1, 4], [2, 3], (a, b) => a - b) // [1, 2, 3, 4]
 */
const merge = <T>(left: readonly T[], right: readonly T[], compareFn: Comparator<T>): T[] => {
  const result: T[] = [];
  let leftIndex = 0;
  let rightIndex = 0;

  while (leftIndex < left.length && rightIndex < right.length) {
    const leftVal = getInBounds(left, leftIndex);
    const rightVal = getInBounds(right, rightIndex);
    if (compareFn(leftVal, rightVal) <= 0) {
      result.push(leftVal);
      leftIndex++;
    } else {
      result.push(rightVal);
      rightIndex++;
    }
  }

  return [...result, ...left.slice(leftIndex), ...right.slice(rightIndex)];
};

/**
 * Sifts the item at index `i` down within the first `n` items so the subtree is a max-heap by `compareFn`.
 * Internal helper behind `heapSort`; mutates `arr` in place.
 */
const heapify = <T>(
  arr: T[],
  n: number,
  i: number,
  compareFn: Comparator<T>
): void => {
  let largest = i;
  const left = 2 * i + 1;
  const right = 2 * i + 2;

  if (left < n && compareFn(getInBounds(arr, left), getInBounds(arr, largest)) > 0) {
    largest = left;
  }

  if (right < n && compareFn(getInBounds(arr, right), getInBounds(arr, largest)) > 0) {
    largest = right;
  }

  if (largest !== i) {
    swapInBounds(arr, i, largest);
    heapify(arr, n, largest, compareFn);
  }
};

export { merge, heapify, getInBounds, swapInBounds };
