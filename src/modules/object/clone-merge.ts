import { codedRangeError } from "../../utils/errors";
import { assertObject } from "../../utils/validate";
import { UNSAFE_KEYS, guardDepth, isPlainObject } from "./internal";

/**
 * Deep copy through `structuredClone`: keeps Date, Map, Set, BigInt and circular references, and throws for functions.
 * @throws RangeError `ERR_OUT_OF_RANGE` when `obj` is nested deeper than the runtime call stack allows.
 */
const deepClone = <T>(obj: T): T => {
  // structuredClone preserves Date, Map, Set, undefined, NaN, BigInt and
  // circular references; it throws DataCloneError for functions/symbols.
  return guardDepth("obj", () => structuredClone(obj));
};

const mergeObjects = <T extends object, U extends object>(
  target: T,
  source: U
): T & U => {
  assertObject(target, "target");
  assertObject(source, "source");
  return { ...target, ...source };
};

const mergePlainObjects = (
  target: Record<string, unknown>,
  source: Record<string, unknown>,
  seen: WeakSet<object>,
): Record<string, unknown> => {
  const result: Record<string, unknown> = {};
  const assign = (from: Record<string, unknown>): void => {
    if (seen.has(from)) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", "deepMerge inputs must not contain circular references");
    }
    seen.add(from);
    try {
      for (const key of Object.keys(from)) {
        if (UNSAFE_KEYS.has(key)) continue;
        const value = from[key];
        const existing = result[key];
        result[key] = isPlainObject(value)
          ? mergePlainObjects(isPlainObject(existing) ? existing : {}, value, seen)
          : value;
      }
    } finally {
      seen.delete(from);
    }
  };
  assign(target);
  assign(source);
  return result;
};

/**
 * Recursively merges plain objects into a new object; `source` wins and arrays
 * are replaced, not concatenated. Non-plain values (arrays, `Date`, `Map`, `Set`,
 * class instances) are copied by reference and shared with the inputs; wrap with
 * `deepClone(deepMerge(a, b))` when a detached copy is needed (note `deepClone`
 * throws for functions). Never writes `__proto__`, `constructor` or `prototype`
 * keys and rejects circular plain-object references. Input nested deeper than
 * the runtime call stack allows throws `ERR_OUT_OF_RANGE`.
 */
const deepMerge = <T extends object, U extends object>(target: T, source: U): T & U => {
  assertObject(target, "target");
  assertObject(source, "source");
  return guardDepth("deepMerge inputs", () => mergePlainObjects(
    target as Record<string, unknown>,
    source as Record<string, unknown>,
    new WeakSet<object>(),
  )) as T & U;
};

export { deepClone, mergeObjects, deepMerge };
