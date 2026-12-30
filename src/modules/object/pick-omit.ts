import { assertArray, assertFunction, assertObject } from "../../utils/validate";
import { hasOwn, setOwn } from "./internal";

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

/**
 * Copy of `obj` without the listed keys, preserving remaining own enumerable string and symbol keys
 * in `Reflect.ownKeys` order without invoking getters on omitted or non-enumerable properties.
 */
const omit = <T extends object, K extends keyof T>(obj: T, keys: readonly K[]): Omit<T, K> => {
  assertObject(obj, "obj");
  assertArray(keys, "keys");
  const excluded = new Set<PropertyKey>();
  for (const key of keys) excluded.add(typeof key === "symbol" ? key : String(key));
  const result: Record<PropertyKey, unknown> = {};
  for (const key of Reflect.ownKeys(obj)) {
    if (!excluded.has(key) && Object.prototype.propertyIsEnumerable.call(obj, key)) {
      setOwn(result, key, (obj as Record<PropertyKey, unknown>)[key]);
    }
  }
  return result as Omit<T, K>;
};

/**
 * Same own enumerable string keys (including `constructor`, `prototype`, and own `__proto__`), transformed values.
 * Defines own data properties safely without mutating `Object.prototype`.
 */
const mapValues = <T, R>(
  obj: Record<string, T>,
  fn: (value: T, key: string) => R
): Record<string, R> => {
  assertObject(obj, "obj");
  assertFunction(fn, "fn");
  const result: Record<string, R> = {};
  for (const key of Object.keys(obj)) {
    setOwn(result, key, fn(obj[key] as T, key));
  }
  return result;
};

export { pick, pickBy, omitBy, omit, mapValues };
