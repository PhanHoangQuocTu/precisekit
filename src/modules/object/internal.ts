import { codedRangeError } from "../../utils/errors";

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

/** Runs a recursive operation and reports an exhausted call stack as a coded `RangeError`; other errors pass through. */
export const guardDepth = <T>(name: string, run: () => T): T => {
  try {
    return run();
  } catch (error) {
    // V8 and JavaScriptCore: "Maximum call stack size exceeded"; SpiderMonkey: "too much recursion". The message is the only
    // portable signal, and `instanceof` would miss errors that structuredClone raises in another realm.
    if (/call stack size exceeded|too much recursion/i.test(String((error as { message?: unknown } | undefined)?.message))) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `${name} must not be nested deeper than the runtime call stack allows`);
    }
    throw error;
  }
};
