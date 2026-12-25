import { codedRangeError, codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import { UNSAFE_KEYS, hasOwn, isPlainObject, setOwn } from "./internal";

/**
 * Structural equality using SameValueZero for primitives (NaN equals NaN).
 * Handles arrays, plain objects, Date, RegExp, Map, Set and circular references, at any nesting depth.
 */
const deepEqual = (a: unknown, b: unknown): boolean => {
  // Pairs are assumed equal until a difference is found. Remembering every partner of a left-hand object, not only the
  // latest, ends cycles even when the two sides repeat with different lengths. The Set is needed only from the second partner on.
  const firstPartner = new WeakMap<object, object>();
  const morePartners = new Map<object, Set<object>>();
  const pending: [object, object][] = [];
  /** Decides primitives at once and queues objects; false means a difference was found. */
  const compare = (x: unknown, y: unknown): boolean => {
    if (x === y || (x !== x && y !== y)) return true;
    if (typeof x !== "object" || typeof y !== "object" || x === null || y === null) return false;
    pending.push([x, y]);
    return true;
  };
  const compareObjects = (x: object, y: object): boolean => {
    if (Object.getPrototypeOf(x) !== Object.getPrototypeOf(y)) return false;
    const first = firstPartner.get(x);
    if (first === y) return true;
    if (first === undefined) {
      firstPartner.set(x, y);
    } else {
      const partners = morePartners.get(x);
      if (partners?.has(y)) return true;
      if (partners) partners.add(y);
      else morePartners.set(x, new Set([y]));
    }
    if (x instanceof Date) {
      const tx = x.getTime();
      const ty = (y as Date).getTime();
      return tx === ty || (Number.isNaN(tx) && Number.isNaN(ty));
    }
    if (x instanceof RegExp) return String(x) === String(y);
    if (x instanceof Map) {
      const other = y as Map<unknown, unknown>;
      return x.size === other.size && [...x].every(([k, v]) => other.has(k) && compare(v, other.get(k)));
    }
    if (x instanceof Set) {
      const other = y as Set<unknown>;
      return x.size === other.size && [...x].every((v) => other.has(v));
    }
    if (Array.isArray(x) || Array.isArray(y)) {
      if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length) return false;
      for (let i = x.length - 1; i >= 0; i--) {
        if ((i in x) !== (i in y) || !compare(x[i], y[i])) return false;
      }
      return true;
    }
    const keysX = Object.keys(x);
    if (keysX.length !== Object.keys(y).length) return false;
    const left = x as Record<string, unknown>;
    const right = y as Record<string, unknown>;
    for (let i = keysX.length - 1; i >= 0; i--) {
      const key = keysX[i] as string;
      if (!hasOwn(y, key) || !compare(left[key], right[key])) return false;
    }
    return true;
  };
  if (!compare(a, b)) return false;
  for (let pair = pending.pop(); pair !== undefined; pair = pending.pop()) {
    if (!compareObjects(pair[0], pair[1])) return false;
  }
  return true;
};

/** True for null/undefined, "", [], empty Map/Set and plain objects with no keys; false for every other value. */
const isEmpty = (value: unknown): boolean => {
  if (value === null || value === undefined) return true;
  if (typeof value === "string" || Array.isArray(value)) return value.length === 0;
  if (value instanceof Map || value instanceof Set) return value.size === 0;
  if (isPlainObject(value)) return Object.keys(value).length === 0;
  return false;
};

export interface FlattenObjectOptions {
  /** Key delimiter between nested segments. Default: `"."`. */
  delimiter?: string;
  /** Maximum nesting depth (1 through 100). Default: `32`. */
  maxDepth?: number;
  /** Also flatten arrays by numeric index. Default: `false` (arrays stay leaf values). */
  flattenArrays?: boolean;
}

/**
 * Flattens a nested plain object into a single-level plain object with delimited keys.
 * Skips unsafe keys (`__proto__`, `constructor`, `prototype`), guards against circular references,
 * and preserves empty nested objects as leaf values.
 * @example flattenObject({ user: { name: "An" } }) // { "user.name": "An" }
 */
const flattenObject = (
  obj: Record<string, unknown>,
  options: FlattenObjectOptions = {},
): Record<string, unknown> => {
  if (!isPlainObject(obj)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `obj must be a plain object, received ${describeValue(obj)}`);
  }
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { delimiter = ".", maxDepth = 32, flattenArrays = false } = options;
  if (typeof delimiter !== "string" || delimiter.length === 0) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.delimiter must be a non-empty string, received ${describeValue(delimiter)}`);
  }
  if (typeof maxDepth !== "number" || !Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 100) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxDepth must be an integer from 1 through 100, received ${describeValue(maxDepth)}`);
  }
  if (typeof flattenArrays !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.flattenArrays must be a boolean, received ${describeValue(flattenArrays)}`);
  }

  const result: Record<string, unknown> = {};
  const seen = new WeakSet<object>();

  const visit = (node: unknown, prefix: string, depth: number): void => {
    if (seen.has(node as object)) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", "obj must not contain circular references");
    }
    seen.add(node as object);
    try {
      if (Array.isArray(node)) {
        if (node.length === 0 || depth >= maxDepth) {
          setOwn(result, prefix, node);
          return;
        }
        for (let i = 0; i < node.length; i++) {
          const nextKey = prefix ? `${prefix}${delimiter}${i}` : String(i);
          const value = node[i];
          if (depth < maxDepth && (isPlainObject(value) || (flattenArrays && Array.isArray(value)))) {
            visit(value, nextKey, depth + 1);
          } else {
            setOwn(result, nextKey, value);
          }
        }
        return;
      }

      const keys = Object.keys(node as Record<string, unknown>);
      if (keys.length === 0 && prefix !== "") {
        setOwn(result, prefix, {});
        return;
      }
      for (const key of keys) {
        if (UNSAFE_KEYS.has(key)) continue;
        const nextKey = prefix ? `${prefix}${delimiter}${key}` : key;
        const value = (node as Record<string, unknown>)[key];
        if (depth < maxDepth && (isPlainObject(value) || (flattenArrays && Array.isArray(value)))) {
          visit(value, nextKey, depth + 1);
        } else {
          setOwn(result, nextKey, value);
        }
      }
    } finally {
      seen.delete(node as object);
    }
  };

  visit(obj, "", 0);
  return result;
};

export interface UnflattenObjectOptions {
  /** Key delimiter between nested segments. Default: `"."`. */
  delimiter?: string;
  /** Maximum nesting depth (1 through 100). Default: `32`. */
  maxDepth?: number;
}

/**
 * Expands a flat object with delimited keys back into a nested plain object.
 * Rejects unsafe keys (`__proto__`, `constructor`, `prototype`) with `ERR_UNSAFE_KEY`
 * and conflicting primitive/object key paths with `ERR_INVALID_ARG_VALUE`.
 * @example unflattenObject({ "user.name": "An" }) // { user: { name: "An" } }
 */
const unflattenObject = (
  obj: Record<string, unknown>,
  options: UnflattenObjectOptions = {},
): Record<string, unknown> => {
  if (!isPlainObject(obj)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `obj must be a plain object, received ${describeValue(obj)}`);
  }
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { delimiter = ".", maxDepth = 32 } = options;
  if (typeof delimiter !== "string" || delimiter.length === 0) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.delimiter must be a non-empty string, received ${describeValue(delimiter)}`);
  }
  if (typeof maxDepth !== "number" || !Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 100) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxDepth must be an integer from 1 through 100, received ${describeValue(maxDepth)}`);
  }

  const root: Record<string, unknown> = {};
  for (const fullKey of Object.keys(obj)) {
    const parts = fullKey.split(delimiter);
    if (parts.length > maxDepth + 1) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `key "${fullKey}" exceeds maxDepth ${maxDepth}`);
    }
    const unsafe = parts.find((part) => UNSAFE_KEYS.has(part));
    if (unsafe !== undefined) {
      throw codedTypeError("ERR_UNSAFE_KEY", `key "${fullKey}" must not contain the unsafe segment "${unsafe}"`);
    }
    let cursor = root;
    for (let i = 0; i < parts.length - 1; i++) {
      const segment = parts[i] as string;
      if (!hasOwn(cursor, segment)) {
        const next: Record<string, unknown> = {};
        setOwn(cursor, segment, next);
        cursor = next;
      } else {
        const existing = cursor[segment];
        if (!isPlainObject(existing)) {
          throw codedRangeError("ERR_INVALID_ARG_VALUE", `conflicting path at "${parts.slice(0, i + 1).join(delimiter)}"`);
        }
        cursor = existing;
      }
    }
    const leaf = parts[parts.length - 1] as string;
    if (hasOwn(cursor, leaf) && isPlainObject(cursor[leaf])) {
      throw codedRangeError("ERR_INVALID_ARG_VALUE", `conflicting path at "${fullKey}"`);
    }
    setOwn(cursor, leaf, obj[fullKey]);
  }
  return root;
};

export interface ObjectDiffEntry {
  path: string;
  kind: "added" | "removed" | "changed";
  before?: unknown;
  after?: unknown;
}

export interface DiffObjectsOptions {
  /** Key delimiter for reported paths. Default: `"."`. */
  delimiter?: string;
  /** Maximum recursion depth for nested plain objects (1 through 100). Default: `32`. */
  maxDepth?: number;
}

/**
 * Computes deterministic structural differences between two plain objects (`before` and `after`).
 * Nested plain objects are compared recursively; leaves (including arrays, Dates, Maps, Sets) use `deepEqual`.
 * @example diffObjects({ a: 1, b: 2 }, { a: 1, b: 3, c: 4 }) // [{ path: "b", kind: "changed", before: 2, after: 3 }, { path: "c", kind: "added", after: 4 }]
 */
const diffObjects = (
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  options: DiffObjectsOptions = {},
): ObjectDiffEntry[] => {
  if (!isPlainObject(before)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `before must be a plain object, received ${describeValue(before)}`);
  }
  if (!isPlainObject(after)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `after must be a plain object, received ${describeValue(after)}`);
  }
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { delimiter = ".", maxDepth = 32 } = options;
  if (typeof delimiter !== "string" || delimiter.length === 0) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.delimiter must be a non-empty string, received ${describeValue(delimiter)}`);
  }
  if (typeof maxDepth !== "number" || !Number.isInteger(maxDepth) || maxDepth < 1 || maxDepth > 100) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxDepth must be an integer from 1 through 100, received ${describeValue(maxDepth)}`);
  }

  const diffs: ObjectDiffEntry[] = [];
  const seen = new WeakMap<object, WeakSet<object>>();

  const walk = (left: Record<string, unknown>, right: Record<string, unknown>, prefix: string, depth: number): void => {
    if (left === right) return;
    let seenRight = seen.get(left);
    if (seenRight?.has(right)) return;
    if (!seenRight) {
      seenRight = new WeakSet<object>();
      seen.set(left, seenRight);
    }
    seenRight.add(right);

    const isEnumOwn = (obj: object, key: string): boolean => Object.prototype.propertyIsEnumerable.call(obj, key);
    const allKeys: string[] = [];
    for (const key of Object.keys(left)) {
      if (!UNSAFE_KEYS.has(key)) allKeys.push(key);
    }
    for (const key of Object.keys(right)) {
      if (!UNSAFE_KEYS.has(key) && !isEnumOwn(left, key)) allKeys.push(key);
    }
    allKeys.sort();

    for (const key of allKeys) {
      const path = prefix ? `${prefix}${delimiter}${key}` : key;
      const inLeft = isEnumOwn(left, key);
      const inRight = isEnumOwn(right, key);
      if (!inLeft && inRight) {
        diffs.push({ path, kind: "added", after: right[key] });
      } else if (inLeft && !inRight) {
        diffs.push({ path, kind: "removed", before: left[key] });
      } else {
        const lVal = left[key];
        const rVal = right[key];
        if (depth < maxDepth && isPlainObject(lVal) && isPlainObject(rVal)) {
          walk(lVal, rVal, path, depth + 1);
        } else if (!deepEqual(lVal, rVal)) {
          diffs.push({ path, kind: "changed", before: lVal, after: rVal });
        }
      }
    }
  };

  walk(before, after, "", 0);
  return diffs;
};

export { deepEqual, isEmpty, flattenObject, unflattenObject, diffObjects };
