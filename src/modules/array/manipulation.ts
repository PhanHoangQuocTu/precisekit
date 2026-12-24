import { codedRangeError } from "../../utils/errors";
import type { Comparator, KeySelector } from "../../types";
import { defaultCompare } from "../../utils/compare";
import { assertArray, assertFunction, assertInteger, describeValue } from "../../utils/validate";

// O(n) - Get unique values in array
const unique = <T>(arr: readonly T[], keySelector?: KeySelector<T>): T[] => {
  assertArray(arr, "arr");
  if (!keySelector) {
    return [...new Set(arr)];
  }
  assertFunction(keySelector, "keySelector");

  const seen = new Set();
  return arr.filter((item) => {
    const key = keySelector(item);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

// O(n) - Filter array by predicate
const filterBy = <T, A extends readonly T[]>(
  arr: A,
  predicate: (item: T, index: number, array: A) => boolean
): T[] => {
  assertArray(arr, "arr");
  assertFunction(predicate, "predicate");
  return arr.filter((item, index) => predicate(item, index, arr));
};

// O(n log n) - Sort array by key
const sortBy = <T>(
  arr: readonly T[],
  keySelector: KeySelector<T>,
  order: "asc" | "desc" = "asc"
): T[] => {
  assertArray(arr, "arr");
  assertFunction(keySelector, "keySelector");
  if (order !== "asc" && order !== "desc") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `order must be "asc" or "desc", received ${describeValue(order)}`);
  }
  const compareFn: Comparator<T> = (a, b) => {
    const cmp = defaultCompare(keySelector(a), keySelector(b));
    return order === "asc" ? cmp : -cmp;
  };

  return [...arr].sort(compareFn);
};

// O(n) - Chunk array into smaller arrays
const chunk = <T>(arr: readonly T[], size: number): T[][] => {
  assertArray(arr, "arr");
  assertInteger(size, "size");
  if (size < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "size must be a positive integer");
  }
  return Array.from({ length: Math.ceil(arr.length / size) }, (_, i) =>
    arr.slice(i * size, i * size + size)
  );
};

// O(n) - Flatten array of arrays
const flatten = <T>(arr: readonly (readonly T[])[]): T[] => {
  assertArray(arr, "arr");
  return arr.flat() as T[];
};

// O(n) - Find indexes of matching elements
const findIndexes = <T, A extends readonly T[]>(
  arr: A,
  predicate: (item: T, index: number, array: A) => boolean
): number[] => {
  assertArray(arr, "arr");
  assertFunction(predicate, "predicate");
  return arr.reduce((indexes, item, index) => {
    if (predicate(item, index, arr)) {
      indexes.push(index);
    }
    return indexes;
  }, [] as number[]);
};

// O(n) - Group array by key
const groupBy = <T>(
  arr: readonly T[],
  keySelector: KeySelector<T>
): Record<string, T[]> => {
  assertArray(arr, "arr");
  assertFunction(keySelector, "keySelector");
  // Null-prototype object so keys like "__proto__" are treated as plain keys
  return arr.reduce((result, item) => {
    const key = String(keySelector(item));
    let bucket = Object.prototype.hasOwnProperty.call(result, key) ? result[key] : undefined;
    if (bucket === undefined) {
      bucket = [];
      result[key] = bucket;
    }
    bucket.push(item);
    return result;
  }, Object.create(null) as Record<string, T[]>);
};

export { unique, filterBy, sortBy, chunk, flatten, findIndexes, groupBy };
