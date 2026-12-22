import type { Comparator } from "../../types";
import { assertArray } from "../../utils/validate";
import { defaultCompare } from "../../utils/compare";

export { sumValueInArray, averageValueInArray } from "../math/aggregate";

/**
 * Smallest item by `compareFn` (default ordering when omitted); O(n), input is not mutated.
 * Returns `undefined` for an empty array. For ties the first item wins.
 * @throws {TypeError} If `arr` is not an array.
 * @example findMin([3, 1, 2]) // 1
 */
const findMin = <T>(
  arr: readonly T[],
  compareFn: Comparator<T> = defaultCompare
): T | undefined => {
  assertArray(arr, "arr");
  if (arr.length === 0) return undefined;

  return arr.reduce((min, current) =>
    compareFn(current, min) < 0 ? current : min
  );
};

/**
 * Largest item by `compareFn` (default ordering when omitted); O(n), input is not mutated.
 * Returns `undefined` for an empty array. For ties the first item wins.
 * @throws {TypeError} If `arr` is not an array.
 * @example findMax([3, 1, 2]) // 3
 */
const findMax = <T>(
  arr: readonly T[],
  compareFn: Comparator<T> = defaultCompare
): T | undefined => {
  assertArray(arr, "arr");
  if (arr.length === 0) return undefined;

  return arr.reduce((max, current) =>
    compareFn(current, max) > 0 ? current : max
  );
};

export { findMin, findMax };
export { sort, enumerate, take, drop, first, last, minBy, maxBy, sumBy } from "./python";
