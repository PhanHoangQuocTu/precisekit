import { codedRangeError, codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import { UNSAFE_KEYS, guardDepth, hasOwn, isPlainObject, setOwn } from "./internal";

type SeenPair = (x: object, y: object) => boolean;

/** Most object pairs compared while matching `Set`/`Map` leftovers, so hostile graphs fail fast instead of hanging. */
const MAX_MATCH_STEPS = 5_000_000;

/** State shared by one `deepEqual` call: pairs proven different without outer assumptions, and the work done so far. */
interface MatchState {
  different?: WeakMap<object, WeakSet<object>>;
  steps: number;
}

const isObject = (value: unknown): value is object => typeof value === "object" && value !== null;

const isEnum = (obj: object, key: PropertyKey): boolean => Object.prototype.propertyIsEnumerable.call(obj, key);

const enumSyms = (obj: object): symbol[] => Object.getOwnPropertySymbols(obj).filter((key) => isEnum(obj, key));

const bytesOf = (value: object): Uint8Array | undefined => {
  const isView = ArrayBuffer.isView(value);
  const bytes = isView
    ? new Uint8Array(value.buffer, value.byteOffset, value.byteLength)
    : new Uint8Array(value as ArrayBufferLike);
  return isView || bytes.buffer === value ? bytes : undefined;
};

const SIGNATURE_FIELDS = 16;

/** Shallow bucket key: equal values always share it (including 0 and -0), while unequal ones may collide. */
const signatureOf = (value: unknown, depth = 0): string => {
  if (!isObject(value)) return typeof value === "function" ? "function" : `${typeof value}:${String(value)}`;
  if (value instanceof Date) return `date:${value.getTime()}`;
  if (depth > 1) return "object";
  const fields = Array.isArray(value)
    ? value.slice(0, SIGNATURE_FIELDS).map((item) => signatureOf(item, depth + 1))
    : ArrayBuffer.isView(value) ? [] : Object.keys(value).sort().slice(0, SIGNATURE_FIELDS)
      .map((key) => `${key}=${signatureOf((value as Record<string, unknown>)[key], depth + 1)}`);
  return `{${fields.join()}}`;
};

const equalPairs = (
  a: unknown,
  b: unknown,
  state: MatchState,
  assumed?: SeenPair,
  onEqual?: (pairs: readonly (readonly [object, object])[]) => void,
): boolean => {
  const visited: [object, object][] = [];
  /** True once the result relied on a pair that an enclosing comparison only assumes to be equal. */
  let provisional = false;
  /** True once a nested step relied on a local assumption of this comparison (e.g. a cycle back to (a, b)). */
  let reliedOnLocal = false;
  // Pairs are assumed equal until a difference is found. Remembering every partner of a left-hand object, not only the
  // latest, ends cycles even when the two sides repeat with different lengths. The Set is needed only from the second partner on.
  const firstPartner = new WeakMap<object, object>();
  const morePartners = new Map<object, Set<object>>();
  const pending: [object, object][] = [];
  const isOuterAssumed: SeenPair = (x, y) => {
    if (assumed?.(x, y) !== true) return false;
    provisional = true;
    return true;
  };
  const isAssumed: SeenPair = (x, y) => {
    if (firstPartner.get(x) === y || morePartners.get(x)?.has(y) === true) {
      reliedOnLocal = true;
      return true;
    }
    return isOuterAssumed(x, y);
  };
  const remember = (x: object, y: object): void => {
    if (!firstPartner.has(x)) {
      firstPartner.set(x, y);
      return;
    }
    const partners = morePartners.get(x);
    if (partners) partners.add(y);
    else morePartners.set(x, new Set([y]));
  };
  const markDifferent = (x: unknown, y: unknown): void => {
    if (!isObject(x) || !isObject(y)) return;
    const different = (state.different ??= new WeakMap());
    const partners = different.get(x);
    if (partners) partners.add(y);
    else different.set(x, new WeakSet([y]));
  };
  /** Decides primitives at once and queues objects; false means a difference was found. */
  const compare = (x: unknown, y: unknown): boolean => {
    if (x === y || (x !== x && y !== y)) return true;
    if (!isObject(x) || !isObject(y)) return false;
    pending.push([x, y]);
    return true;
  };
  const compareIndexed = (x: ArrayLike<number | bigint>, y: ArrayLike<number | bigint>): boolean => {
    if (x.length !== y.length) return false;
    for (let i = 0; i < x.length; i++) if (!compare(x[i], y[i])) return false;
    return true;
  };
  /** Keeps the pairs of a successful trial for as long as this comparison itself holds. */
  const adopt = (pairs: readonly (readonly [object, object])[]): void => {
    for (const [x, y] of pairs) {
      if (firstPartner.get(x) === y || morePartners.get(x)?.has(y)) continue;
      remember(x, y);
      if (assumed) visited.push([x, y]);
    }
  };
  /** Pairs leftovers that have no identical partner; a lone pair is queued, so chains stay iterative. */
  const matchRest = (left: unknown[], right: unknown[]): boolean => {
    if (left.length !== right.length) return false;
    if (left.length === 1) return compare(left[0], right[0]);
    const buckets = new Map<string, unknown[]>();
    for (const item of right) {
      const signature = signatureOf(item);
      const bucket = buckets.get(signature);
      if (bucket) bucket.push(item);
      else buckets.set(signature, [item]);
    }
    return left.every((item) => {
      const bucket = buckets.get(signatureOf(item)) ?? [];
      const index = bucket.findIndex((candidate) => equalPairs(item, candidate, state, isAssumed, adopt));
      if (index < 0) return false;
      bucket.splice(index, 1);
      return true;
    });
  };
  const compareObjects = (x: object, y: object): boolean => {
    const prototype = Object.getPrototypeOf(x);
    if (prototype !== Object.getPrototypeOf(y)) return false;
    if (state.different?.get(x)?.has(y)) return false;
    if (assumed !== undefined && isOuterAssumed(x, y)) return true;
    if (assumed && ++state.steps > MAX_MATCH_STEPS) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `deepEqual inputs must not need more than ${MAX_MATCH_STEPS} Set/Map matching steps`);
    }
    const first = firstPartner.get(x);
    if (first === y) return true;
    if (first === undefined) {
      firstPartner.set(x, y);
    } else {
      const partners = morePartners.get(x);
      if (partners?.has(y)) return true;
      remember(x, y);
    }
    if (assumed) visited.push([x, y]);
    if (Array.isArray(x) || Array.isArray(y)) {
      if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length) return false;
      for (let i = x.length - 1; i >= 0; i--) {
        if ((i in x) !== (i in y) || !compare(x[i], y[i])) return false;
      }
      return true;
    }
    const plain = prototype === Object.prototype || prototype === null;
    let opaque = !plain;
    if (!plain) {
      if (x instanceof Date) {
        if (!compare(x.getTime(), (y as Date).getTime())) return false;
        opaque = false;
      }
      if (x instanceof RegExp) {
        if (String(x) !== String(y)) return false;
        opaque = false;
      }
      if (x instanceof Map) {
        const other = y as Map<unknown, unknown>;
        if (x.size !== other.size) return false;
        const rest: [unknown, unknown][] = [];
        for (const [key, value] of x) {
          if (other.has(key)) {
            if (!compare(value, other.get(key))) return false;
          } else if (isObject(key)) rest.push([key, value]);
          else return false;
        }
        if (rest.length > 0 && !matchRest(rest, [...other].filter(([key]) => !x.has(key)))) return false;
        opaque = false;
      }
      if (x instanceof Set) {
        const other = y as Set<unknown>;
        if (x.size !== other.size) return false;
        const rest: unknown[] = [];
        for (const item of x) {
          if (other.has(item)) continue;
          if (!isObject(item)) return false;
          rest.push(item);
        }
        if (rest.length > 0 && !matchRest(rest, [...other].filter((item) => !x.has(item)))) return false;
        opaque = false;
      }
      const tag = Object.prototype.toString.call(x).slice(8, -1);
      if (ArrayBuffer.isView(x) || /^(?:Shared)?ArrayBuffer$/.test(tag)) {
        try {
          const bx = bytesOf(x);
          const by = bytesOf(y);
          if (bx && by) {
            return ArrayBuffer.isView(x) && !(x instanceof DataView)
              ? compareIndexed(x as unknown as ArrayLike<number | bigint>, y as unknown as ArrayLike<number | bigint>)
              : compareIndexed(bx, by);
          }
        } catch {
          return false;
        }
      }
      if (/^(?:Number|String|Boolean|BigInt|Symbol)$/.test(tag) && !isObject(x.valueOf())) {
        if (!compare(x.valueOf(), y.valueOf())) return false;
        opaque = false;
      }
      if (/^URL(?:SearchParams)?$/.test(tag) && x.toString !== Object.prototype.toString) return String(x) === String(y);
      if (x instanceof Error) {
        opaque = false;
        for (const key of ["name", "message", "cause", "errors"]) {
          if (hasOwn(x, key) !== hasOwn(y, key) || !compare((x as unknown as Record<string, unknown>)[key], (y as unknown as Record<string, unknown>)[key])) return false;
        }
      }
    }
    const keys: PropertyKey[] = Object.keys(x);
    if (keys.length !== Object.keys(y).length) return false;
    if (Object.getOwnPropertySymbols(x).length + Object.getOwnPropertySymbols(y).length > 0) {
      const enumX = enumSyms(x);
      if (enumX.length !== enumSyms(y).length) return false;
      keys.push(...enumX);
    }
    if (opaque && keys.length === 0) return false;
    for (let i = keys.length - 1; i >= 0; i--) {
      const key = keys[i] as PropertyKey;
      if (
        !(typeof key === "symbol" ? isEnum(y, key) : hasOwn(y, key)) ||
        !compare((x as Record<PropertyKey, unknown>)[key], (y as Record<PropertyKey, unknown>)[key])
      ) return false;
    }
    return true;
  };
  if (!compare(a, b)) return false;
  for (let pair = pending.pop(); pair !== undefined; pair = pending.pop()) {
    if (!compareObjects(pair[0], pair[1])) {
      if (assumed && !provisional) {
        if (!reliedOnLocal) markDifferent(pair[0], pair[1]);
        markDifferent(a, b);
      }
      return false;
    }
  }
  onEqual?.(visited);
  return true;
};

/**
 * Structural equality using SameValueZero for primitives (`NaN` equals `NaN`, `0` equals `-0`).
 * Compares arrays and typed arrays by elements (ignoring extra properties such as `match().index`),
 * plain objects, own enumerable string and symbol keys, `Date`, `RegExp` (ignores non-enumerable `lastIndex`),
 * `Error` (`name`, `message`, `cause`, `errors`, and own enumerable keys; ignores `stack`), `ArrayBuffer`,
 * `SharedArrayBuffer`, `DataView`, boxed primitives, `URL`, `URLSearchParams`, circular references, and
 * `Map`/`Set` (including structurally equal distinct object keys/elements). Subclasses of `Date`, `RegExp`,
 * `Map`, `Set`, boxed primitives, and `Error` also compare own enumerable string and symbol keys.
 *
 * Non-plain platform or opaque objects with no observable own enumerable state (`Headers`, `Blob`, `FormData`,
 * `Promise`, `WeakMap`, `WeakSet`, private-field-only classes) compare by reference only. Detached buffers/views
 * never throw and compare by reference only. Class instances with both public and private fields are compared
 * only by observable own enumerable fields because JavaScript cannot inspect private fields externally.
 * Getters may be read more than once during `Set`/`Map` structural bucketing and matching.
 * @throws RangeError `ERR_OUT_OF_RANGE` if `Set`/`Map` structural matching exceeds 5,000,000 pair steps or exhausts the call stack.
 */
const deepEqual = (a: unknown, b: unknown): boolean =>
  guardDepth("deepEqual inputs", () => equalPairs(a, b, { steps: 0 }));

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

    const allKeys: string[] = [];
    for (const key of Object.keys(left)) {
      if (!UNSAFE_KEYS.has(key)) allKeys.push(key);
    }
    for (const key of Object.keys(right)) {
      if (!UNSAFE_KEYS.has(key) && !isEnum(left, key)) allKeys.push(key);
    }
    allKeys.sort();

    for (const key of allKeys) {
      const path = prefix ? `${prefix}${delimiter}${key}` : key;
      const inLeft = isEnum(left, key);
      const inRight = isEnum(right, key);
      if (!inLeft && inRight) {
        diffs.push({ path, kind: "added", after: right[key] });
      } else if (inLeft && !inRight) {
        diffs.push({ path, kind: "removed", before: left[key] });
      } else {
        const lVal = left[key];
        const rVal = right[key];
        if (depth < maxDepth && isPlainObject(lVal) && isPlainObject(rVal)) {
          walk(lVal, rVal, path, depth + 1);
        } else if (lVal !== rVal && !deepEqual(lVal, rVal)) {
          diffs.push({ path, kind: "changed", before: lVal, after: rVal });
        }
      }
    }
  };

  walk(before, after, "", 0);
  return diffs;
};

export { deepEqual, isEmpty, flattenObject, unflattenObject, diffObjects };
