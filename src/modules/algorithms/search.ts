/* Search utilities */

import type { Comparator } from "../../types";
import { assertArray } from "../../utils/validate";
import { defaultCompare } from "../../utils/compare";
import { getInBounds } from "./helpers";

/**
 * Binary search, O(log n). `arr` must already be sorted by the same `compareFn`.
 * Returns an index of a matching item, or -1 when absent; with duplicates any match may be returned.
 * @throws {TypeError} If `arr` is not an array.
 * @example binarySearch([1, 3, 5, 7], 5) // 2
 */
const binarySearch = <T>(
  arr: readonly T[],
  target: T,
  compareFn: Comparator<T> = defaultCompare
): number => {
  assertArray(arr, "arr");
  let left = 0;
  let right = arr.length - 1;

  while (left <= right) {
    const mid = Math.floor((left + right) / 2);
    const comparison = compareFn(getInBounds(arr, mid), target);

    if (comparison === 0) {
      return mid;
    } else if (comparison < 0) {
      left = mid + 1;
    } else {
      right = mid - 1;
    }
  }

  return -1;
};

/**
 * Linear search, O(n); works on unsorted arrays. Returns the first matching index, or -1 when absent.
 * @throws {TypeError} If `arr` is not an array.
 * @example linearSearch(["a", "b", "c"], "c") // 2
 */
const linearSearch = <T>(
  arr: readonly T[],
  target: T,
  compareFn: Comparator<T> = defaultCompare
): number => {
  assertArray(arr, "arr");
  for (let i = 0; i < arr.length; i++) {
    if (compareFn(getInBounds(arr, i), target) === 0) {
      return i;
    }
  }
  return -1;
};

export { binarySearch, linearSearch };
