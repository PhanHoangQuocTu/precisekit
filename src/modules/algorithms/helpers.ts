import type { Comparator } from "../../types";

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
    if (compareFn(left[leftIndex], right[rightIndex]) <= 0) {
      result.push(left[leftIndex]);
      leftIndex++;
    } else {
      result.push(right[rightIndex]);
      rightIndex++;
    }
  }

  return [...result, ...left.slice(leftIndex), ...right.slice(rightIndex)];
};

/**
 * One radix-sort pass: stable counting sort of non-negative integers by the decimal digit at `exp`
 * (1, 10, 100...). Returns a new array; inputs are not validated.
 * @example countingSortByDigit([21, 12, 31], 1) // [21, 31, 12]
 */
const countingSortByDigit = (arr: readonly number[], exp: number): number[] => {
  const count = new Array(10).fill(0);
  const result = new Array(arr.length);

  // Count occurrences of each digit
  for (const num of arr) {
    const digit = ((num - (num % exp)) / exp) % 10; // exact: no float division rounding
    count[digit]++;
  }

  // Calculate cumulative count
  for (let i = 1; i < 10; i++) {
    count[i] += count[i - 1];
  }

  // Build the result array
  for (let i = arr.length - 1; i >= 0; i--) {
    const digit = ((arr[i] - (arr[i] % exp)) / exp) % 10;
    result[count[digit] - 1] = arr[i];
    count[digit]--;
  }

  return result;
};

/**
 * Sifts the item at index `i` down within the first `n` items so the subtree is a max-heap by `compareFn`.
 * Mutates `arr` in place; inputs are not validated.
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

  if (left < n && compareFn(arr[left], arr[largest]) > 0) {
    largest = left;
  }

  if (right < n && compareFn(arr[right], arr[largest]) > 0) {
    largest = right;
  }

  if (largest !== i) {
    [arr[i], arr[largest]] = [arr[largest], arr[i]];
    heapify(arr, n, largest, compareFn);
  }
};

export { merge, countingSortByDigit, heapify };
