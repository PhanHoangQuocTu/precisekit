import { codedRangeError, codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import { UNSAFE_KEYS, hasOwn, isPlainObject } from "./internal";

type ObjectPath = string | readonly (string | number)[];

const parsePath = (path: ObjectPath): string[] => {
  if (Array.isArray(path)) return path.map(String);
  if (typeof path !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `path must be a string or an array, received ${describeValue(path)}`);
  return path.split(/[.[\]]+/).filter(Boolean);
};

/** Most empty slots one write may add to an array, so an untrusted path cannot allocate gigabytes. */
const MAX_ARRAY_GAP = 10_000;

const assertArrayGrowth = (length: number, key: string, value: unknown, isLeaf: boolean): void => {
  const next = key === "length" && isLeaf ? Number(value) : /^(?:0|[1-9]\d*)$/.test(key) ? Number(key) : 0;
  if (next > length + MAX_ARRAY_GAP) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `path must not extend an array by more than ${MAX_ARRAY_GAP} empty slots`);
  }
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
 * Throws `ERR_UNSAFE_KEY` for `__proto__`, `constructor` and `prototype`, `ERR_INVALID_ARG_TYPE` when crossing
 * a Map, Date or class instance, and `ERR_OUT_OF_RANGE` when extending an array by more than 10,000 empty slots
 * (including via `length`).
 */
const setByPath = <T extends object>(obj: T, path: ObjectPath, value: unknown): T => {
  if (typeof obj !== "object" || obj === null) throw codedTypeError("ERR_INVALID_ARG_TYPE", `obj must be an object or an array, received ${describeValue(obj)}`);
  const keys = parsePath(path);
  if (keys.length === 0) throw codedRangeError("ERR_INVALID_ARG_VALUE", "path must contain at least one key");
  const unsafe = keys.find((key) => UNSAFE_KEYS.has(key));
  if (unsafe !== undefined) throw codedTypeError("ERR_UNSAFE_KEY", `path must not contain the unsafe key "${unsafe}"`);
  const write = (node: unknown, depth: number): unknown => {
    const key = keys[depth] as string;
    const isLeaf = depth === keys.length - 1;
    let copy: Record<string, unknown>;
    if (Array.isArray(node)) {
      assertArrayGrowth(node.length, key, value, isLeaf);
      copy = [...node] as unknown as Record<string, unknown>;
    } else if (isPlainObject(node)) {
      copy = { ...node };
    } else if (node === null || typeof node !== "object") {
      const isIndex = /^(?:0|[1-9]\d*)$/.test(key);
      if (isIndex) assertArrayGrowth(0, key, value, isLeaf);
      copy = (isIndex ? [] : {}) as Record<string, unknown>;
    } else {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `path crosses a non-plain object at "${keys.slice(0, depth).join(".") || "(root)"}"`);
    }
    copy[key] = isLeaf ? value : write(hasOwn(copy, key) ? copy[key] : undefined, depth + 1);
    return copy;
  };
  return write(obj, 0) as T;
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

export { getByPath, hasByPath, setByPath, deleteByPath };
