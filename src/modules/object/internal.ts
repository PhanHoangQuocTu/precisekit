
// Keys that would let a merge or path write reach Object.prototype
export const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export const hasOwn = (obj: object, key: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(obj, key);

/** Define an own data property without invoking Object.prototype's __proto__ setter. */
export const setOwn = (obj: object, key: PropertyKey, value: unknown): void => {
  Object.defineProperty(obj, key, {
    configurable: true,
    enumerable: true,
    value,
    writable: true,
  });
};

/** True for object literals, `Object.create(null)` and `new Object()`; false for arrays, Dates, Maps and class instances. */
export const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== "object" || value === null) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};
