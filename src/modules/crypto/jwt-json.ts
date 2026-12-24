import { codedRangeError, codedTypeError } from "../../utils/errors";

const MAX_DEPTH = 32;
const MAX_MEMBERS = 1000;

/**
 * Checks nesting depth, total member count and duplicate object keys in one linear pass. It does not check the grammar:
 * callers run `JSON.parse` afterwards, and for every text that `JSON.parse` accepts this scan sees the same structure.
 */
const hasSafeStructure = (text: string): boolean => {
  const stack: (Set<string> | null)[] = [];
  let expectKey = false;
  let members = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      const start = i++;
      while (i < text.length && text[i] !== '"') i += text[i] === "\\" ? 2 : 1;
      if (!expectKey) continue;
      expectKey = false;
      const keys = stack[stack.length - 1];
      const key = JSON.parse(text.slice(start, i + 1)) as string;
      if (!keys || keys.has(key) || ++members > MAX_MEMBERS) return false;
      keys.add(key);
    } else if (char === "{" || char === "[") {
      if (stack.length >= MAX_DEPTH) return false;
      stack.push(char === "{" ? new Set() : null);
      expectKey = char === "{";
    } else if (char === "}" || char === "]") {
      stack.pop();
      expectKey = false;
    } else if (char === ",") {
      expectKey = Boolean(stack[stack.length - 1]);
      if (!expectKey && ++members > MAX_MEMBERS) return false;
    }
  }
  return true;
};

/** Decodes UTF-8 JSON bytes into an object, or returns `undefined` for anything malformed, ambiguous or oversized. */
export function parseJsonObject(bytes: Uint8Array): Record<string, unknown> | undefined {
  try {
    const text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
    if (!hasSafeStructure(text)) return undefined;
    const value: unknown = JSON.parse(text);
    return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
  } catch {
    return undefined;
  }
}

const unsupported = (what: string) =>
  codedTypeError("ERR_INVALID_ARG_TYPE", `payload must contain only JSON values; found ${what}`);

/**
 * Copies `payload` into fresh null-prototype objects, reading data properties through their descriptors so that no getter or
 * `toJSON` runs. Values that `JSON.stringify` would drop or change are rejected.
 */
export function copyJsonObject(payload: unknown): Record<string, unknown> {
  let members = 0;
  const ancestors = new Set<object>();
  const copy = (value: unknown): unknown => {
    if (value === null || typeof value === "string" || typeof value === "boolean") return value;
    if (typeof value === "number") {
      if (!Number.isFinite(value)) throw unsupported("a non-finite number");
      return value;
    }
    if (typeof value !== "object") throw unsupported(typeof value);
    if (ancestors.has(value)) throw unsupported("a circular reference");
    if (ancestors.size >= MAX_DEPTH) throw codedRangeError("ERR_OUT_OF_RANGE", `payload must not be nested deeper than ${MAX_DEPTH} levels`);
    const isArray = Array.isArray(value);
    const prototype: unknown = Object.getPrototypeOf(value);
    if (!isArray && prototype !== null && Object.getPrototypeOf(prototype) !== null) throw unsupported("a class instance");
    ancestors.add(value);
    const read = (key: PropertyKey): unknown => {
      if (++members > MAX_MEMBERS) throw codedRangeError("ERR_OUT_OF_RANGE", `payload must not have more than ${MAX_MEMBERS} members`);
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor) throw unsupported("an array hole");
      if (!("value" in descriptor)) throw unsupported("an accessor property");
      return copy(descriptor.value);
    };
    let result: unknown;
    if (isArray) {
      const items: unknown[] = [];
      for (let i = 0; i < value.length; i++) items.push(read(i));
      result = items;
    } else {
      const record = Object.create(null) as Record<string, unknown>;
      for (const key of Reflect.ownKeys(value)) {
        if (!Object.prototype.propertyIsEnumerable.call(value, key)) continue;
        if (typeof key === "symbol") throw unsupported("a symbol key");
        record[key] = read(key);
      }
      result = record;
    }
    ancestors.delete(value);
    return result;
  };
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", "payload must be a plain object");
  }
  return copy(payload) as Record<string, unknown>;
}
