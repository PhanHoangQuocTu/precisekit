/**
 * Prototype-pollution-safe immutable object utilities: nested path CRUD, pick/omit,
 * deep clone/merge/equal, flatten/unflatten, and structural object diffing.
 *
 * @module object
 */
import { codedTypeError, codedRangeError } from "../../utils/errors";
import { assertArray, assertFunction, assertObject, describeValue } from "../../utils/validate";

/* Object utilities */
const deepClone = <T>(obj: T): T => {
  // structuredClone preserves Date, Map, Set, undefined, NaN, BigInt and
  // circular references; it throws DataCloneError for functions/symbols.
  return structuredClone(obj);
};

const mergeObjects = <T extends object, U extends object>(
  target: T,
  source: U
): T & U => {
  assertObject(target, "target");
  assertObject(source, "source");
  return { ...target, ...source };
};

// Keys that would let a merge or path write reach Object.prototype
const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

const hasOwn = (obj: object, key: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key);

/** Define an own data property without invoking Object.prototype's __proto__ setter. */
const setOwn = (obj: object, key: PropertyKey, value: unknown): void => {
  Object.defineProperty(obj, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });
};

/** True for object literals, `Object.create(null)` and `new Object()`; false for arrays, Dates, Maps and class instances. */
const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/** Copy of `obj` with only the listed own keys. */
const pick = <T extends object, K extends keyof T>(obj: T, keys: readonly K[]): Pick<T, K> => {
  assertObject(obj, "obj");
  assertArray(keys, "keys");
  const result = {} as Pick<T, K>;
  for (const key of keys) {
    if (hasOwn(obj, key)) setOwn(result, key, obj[key]);
  }
  return result;
};

type PickByKey = string | symbol;

/**
 * Copy of `obj` with the own enumerable string and symbol properties for which `predicate(value, key, obj)` is truthy.
 * Keys follow `Reflect.ownKeys` order, so integer-like keys come first. Values are read like `Object.entries`
 * does, which runs own getters; the copy stores plain data properties and does not touch `Object.prototype`.
 * A type-guard predicate (declared, or inferred by TypeScript 5.5+) narrows each property to `T[K] & S`.
 */
function pickBy<T extends object, S extends T[keyof T]>(
  obj: T,
  predicate: (value: T[keyof T], key: PickByKey, obj: T) => value is S
): { [K in keyof T]?: T[K] & S };
function pickBy<T extends object>(
  obj: T,
  predicate: (value: T[keyof T], key: PickByKey, obj: T) => unknown
): Partial<T>;
function pickBy<T extends object>(
  obj: T,
  predicate: (value: T[keyof T], key: PickByKey, obj: T) => unknown
): Partial<T> {
  assertObject(obj, "obj");
  assertFunction(predicate, "predicate");
  const result = {} as Partial<T>;
  for (const key of Reflect.ownKeys(obj)) {
    if (!Object.prototype.propertyIsEnumerable.call(obj, key)) continue;
    const value = (obj as Record<PickByKey, unknown>)[key] as T[keyof T];
    if (predicate(value, key, obj)) setOwn(result, key, value);
  }
  return result;
}

/**
 * Copy of `obj` without the own enumerable string and symbol properties for which `predicate(value, key, obj)` is
 * truthy: the complement of `pickBy`, with the same key order, getter and prototype behavior. A type-guard predicate
 * narrows each property to `Exclude<T[K], S>`.
 */
function omitBy<T extends object, S extends T[keyof T]>(
  obj: T,
  predicate: (value: T[keyof T], key: PickByKey, obj: T) => value is S
): { [K in keyof T]?: Exclude<T[K], S> };
function omitBy<T extends object>(
  obj: T,
  predicate: (value: T[keyof T], key: PickByKey, obj: T) => unknown
): Partial<T>;
function omitBy<T extends object>(
  obj: T,
  predicate: (value: T[keyof T], key: PickByKey, obj: T) => unknown
): Partial<T> {
  assertObject(obj, "obj");
  assertFunction(predicate, "predicate");
  return pickBy(obj, (value, key, source) => !predicate(value, key, source));
}

/** Copy of `obj` without the listed keys. */
const omit = <T extends object, K extends keyof T>(obj: T, keys: readonly K[]): Omit<T, K> => {
  assertObject(obj, "obj");
  assertArray(keys, "keys");
  const excluded = new Set<PropertyKey>(keys);
  const result: Record<string, unknown> = {};
  for (const key of Object.keys(obj)) {
    if (!excluded.has(key)) setOwn(result, key, (obj as Record<string, unknown>)[key]);
  }
  return result as Omit<T, K>;
};

/** Same keys, transformed values. */
const mapValues = <T, R>(
  obj: Record<string, T>,
  fn: (value: T, key: string) => R
): Record<string, R> => {
  assertObject(obj, "obj");
  assertFunction(fn, "fn");
  const result: Record<string, R> = {};
  for (const key of Object.keys(obj)) {
    if (!UNSAFE_KEYS.has(key)) result[key] = fn(obj[key] as T, key);
  }
  return result;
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
 * are replaced, not concatenated. Never writes `__proto__`, `constructor` or
 * `prototype` keys and rejects circular plain-object references.
 */
const deepMerge = <T extends object, U extends object>(target: T, source: U): T & U => {
  assertObject(target, "target");
  assertObject(source, "source");
  return mergePlainObjects(
    target as Record<string, unknown>,
    source as Record<string, unknown>,
    new WeakSet<object>(),
  ) as T & U;
};

type ObjectPath = string | readonly (string | number)[];

const parsePath = (path: ObjectPath): string[] => {
  if (Array.isArray(path)) return path.map(String);
  if (typeof path !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `path must be a string or an array, received ${describeValue(path)}`);
  return path.split(/[.[\]]+/).filter(Boolean);
};

/** Safe deep read: getByPath(user, "address.lines[0]", "n/a"). Only own properties are followed. */
const getByPath = (
  obj: unknown,
  path: ObjectPath,
  defaultValue?: unknown
): unknown => {
  let current: unknown = obj;
  for (const key of parsePath(path)) {
    if (current === null || current === undefined) return defaultValue;
    const target = Object(current);
    if (!hasOwn(target, key)) return defaultValue;
    current = target[key];
  }
  return current === undefined ? defaultValue : current;
};

/**
 * True when every key of `path` is an own property, so `undefined` values count and inherited keys do not.
 * Accepts the `getByPath` syntax. Never runs getters: an own accessor counts as present but cannot be followed.
 * Primitives, `null`, array holes and empty paths return false; a path that is neither a string nor an array throws a `TypeError`.
 */
const hasByPath = (obj: unknown, path: ObjectPath): boolean => {
  const keys = parsePath(path);
  if (keys.length === 0) return false;
  let current: unknown = obj;
  for (let depth = 0; depth < keys.length; depth++) {
    if ((typeof current !== "object" && typeof current !== "function") || current === null) return false;
    const key = keys[depth];
    if (key === undefined) return false;
    const descriptor = Object.getOwnPropertyDescriptor(current, key);
    if (descriptor === undefined) return false;
    if (depth === keys.length - 1) return true;
    if (!("value" in descriptor)) return false;
    current = descriptor.value;
  }
  return true;
};

/**
 * Immutable deep write: returns a copy of `obj` with `value` at `path`, sharing everything it did not touch.
 * Missing or primitive intermediates become arrays when the next key is an index, otherwise objects.
 * Throws for `__proto__`, `constructor` and `prototype` keys, and when the path crosses a Map, Date or class instance.
 */
const setByPath = <T extends object>(obj: T, path: ObjectPath, value: unknown): T => {
  if (typeof obj !== "object" || obj === null) throw codedTypeError("ERR_INVALID_ARG_TYPE", `obj must be an object or an array, received ${describeValue(obj)}`);
  const keys = parsePath(path);
  if (keys.length === 0) throw codedRangeError("ERR_INVALID_ARG_VALUE", "path must contain at least one key");
  const unsafe = keys.find((key) => UNSAFE_KEYS.has(key));
  if (unsafe !== undefined) throw codedTypeError("ERR_UNSAFE_KEY", `path must not contain the unsafe key "${unsafe}"`);
  const write = (node: unknown, depth: number): unknown => {
    const key = keys[depth] as string;
    let copy: Record<string, unknown>;
    if (Array.isArray(node)) copy = [...node] as unknown as Record<string, unknown>;
    else if (isPlainObject(node)) copy = { ...node };
    else if (node === null || typeof node !== "object") copy = (/^(?:0|[1-9]\d*)$/.test(key) ? [] : {}) as Record<string, unknown>;
    else throw codedTypeError("ERR_INVALID_ARG_TYPE", `path crosses a non-plain object at "${keys.slice(0, depth).join(".") || "(root)"}"`);
    copy[key] = depth === keys.length - 1 ? value : write(hasOwn(copy, key) ? copy[key] : undefined, depth + 1);
    return copy;
  };
  return write(obj, 0) as T;
};

/**
 * Structural equality using SameValueZero for primitives (NaN equals NaN).
 * Handles arrays, plain objects, Date, RegExp, Map, Set and circular references.
 */
const deepEqual = (a: unknown, b: unknown): boolean => {
  const seen = new WeakMap<object, object>();
  const compare = (x: unknown, y: unknown): boolean => {
    if (x === y || (x !== x && y !== y)) return true;
    if (typeof x !== "object" || typeof y !== "object" || x === null || y === null) return false;
    if (Object.getPrototypeOf(x) !== Object.getPrototypeOf(y)) return false;
    if (seen.get(x) === y) return true;
    seen.set(x, y);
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
    const keysX = Object.keys(x);
    const left = x as Record<string, unknown>;
    const right = y as Record<string, unknown>;
    return (
      keysX.length === Object.keys(y).length &&
      keysX.every((key) => hasOwn(y, key) && compare(left[key], right[key]))
    );
  };
  return compare(a, b);
};

/** True for null/undefined, "", [], empty Map/Set and plain objects with no keys; false for every other value. */
const isEmpty = (value: unknown): boolean => {
  if (value === null || value === undefined) return true;
  if (typeof value === "string" || Array.isArray(value)) return value.length === 0;
  if (value instanceof Map || value instanceof Set) return value.size === 0;
  if (isPlainObject(value)) return Object.keys(value).length === 0;
  return false;
};

/**
 * Immutable deep delete: returns a copy of `obj` with the property or array element at `path` removed,
 * sharing untouched branches. Rejects `__proto__`, `constructor` and `prototype` with `ERR_UNSAFE_KEY`.
 * If the path does not exist, returns a shallow copy without mutating `obj`.
 */
const deleteByPath = <T extends object>(obj: T, path: ObjectPath): T => {
  if (typeof obj !== "object" || obj === null) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `obj must be an object or an array, received ${describeValue(obj)}`);
  }
  const keys = parsePath(path);
  if (keys.length === 0) throw codedRangeError("ERR_INVALID_ARG_VALUE", "path must contain at least one key");
  const unsafe = keys.find((key) => UNSAFE_KEYS.has(key));
  if (unsafe !== undefined) throw codedTypeError("ERR_UNSAFE_KEY", `path must not contain the unsafe key "${unsafe}"`);

  const remove = (node: unknown, depth: number): unknown => {
    const key = keys[depth] as string;
    let copy: Record<string, unknown>;
    if (Array.isArray(node)) copy = [...node] as unknown as Record<string, unknown>;
    else if (isPlainObject(node)) copy = { ...node };
    else throw codedTypeError("ERR_INVALID_ARG_TYPE", `path crosses a non-plain object at "${keys.slice(0, depth).join(".") || "(root)"}"`);

    if (!hasOwn(copy, key)) return copy;

    if (depth === keys.length - 1) {
      if (Array.isArray(copy) && /^(?:0|[1-9]\d*)$/.test(key)) {
        const index = Number(key);
        if (index < copy.length) copy.splice(index, 1);
      } else {
        delete copy[key];
      }
      return copy;
    }

    const next = copy[key];
    if (next === null || typeof next !== "object") return copy;
    copy[key] = remove(next, depth + 1);
    return copy;
  };

  return remove(obj, 0) as T;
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

export {
  deepClone,
  mergeObjects,
  deepMerge,
  deepEqual,
  isPlainObject,
  isEmpty,
  pick,
  pickBy,
  omitBy,
  omit,
  mapValues,
  getByPath,
  hasByPath,
  setByPath,
  deleteByPath,
  flattenObject,
  unflattenObject,
  diffObjects,
};
