import { codedRangeError, codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import { UNSAFE_KEYS, hasOwn, isPlainObject } from "./internal";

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
