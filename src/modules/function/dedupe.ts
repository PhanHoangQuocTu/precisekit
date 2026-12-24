import { codedRangeError, codedTypeError } from "../../utils/errors";
import { assertFiniteNumber, assertFunction, describeValue } from "../../utils/validate";

const NO_ARG_KEY = Symbol("precisekit.noArgKey");

/** Options for {@link dedupeAsync}. */
export interface DedupeAsyncOptions<Args extends unknown[]> {
  /** Derive the deduplication key from call arguments. Defaults to the first argument. */
  key?: (...args: Args) => unknown;
}

/** Single-flight deduplicated async function returned by {@link dedupeAsync}. */
export type DedupedAsync<Args extends unknown[], R> = ((...args: Args) => Promise<R>) & {
  /** Number of currently pending in-flight calls tracked by this wrapper. */
  readonly inFlightCount: number;
  /** Clears the in-flight tracking table without cancelling running promises. */
  clear(): void;
};

/**
 * Deduplicates concurrent in-flight async calls sharing the same key (single-flight).
 * While a call for a key is pending, subsequent calls with that key receive the same promise;
 * once settled (resolved or rejected), the key is evicted automatically.
 */
export function dedupeAsync<Args extends unknown[], R>(
  fn: (...args: Args) => Promise<R> | R,
  options: DedupeAsyncOptions<Args> = {},
): DedupedAsync<Args, R> {
  assertFunction(fn, "fn");
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { key: keyFn } = options;
  if (keyFn !== undefined) assertFunction(keyFn, "options.key");

  const inFlight = new Map<unknown, Promise<R>>();
  const wrapped = function (this: unknown, ...args: Args): Promise<R> {
    const key = keyFn ? keyFn(...args) : args.length > 0 ? args[0] : NO_ARG_KEY;
    const existing = inFlight.get(key);
    if (existing !== undefined) return existing;

    const promise = Promise.resolve().then(() => fn.apply(this, args));
    inFlight.set(key, promise);
    const cleanup = () => {
      if (inFlight.get(key) === promise) inFlight.delete(key);
    };
    promise.then(cleanup, cleanup);
    return promise;
  } as DedupedAsync<Args, R>;

  Object.defineProperty(wrapped, "inFlightCount", {
    get: () => inFlight.size,
    enumerable: true,
  });
  wrapped.clear = () => inFlight.clear();
  return wrapped;
}

/** Options for {@link memoizeAsync}. */
export interface MemoizeAsyncOptions<Args extends unknown[]> {
  /** Cache key derived from call arguments. Defaults to the first argument. */
  resolver?: (...args: Args) => unknown;
  /** Maximum number of cached entries (LRU eviction). Default: Infinity. */
  maxSize?: number;
  /** Time-to-live in milliseconds for cached entries. Default: Infinity. */
  ttlMs?: number;
}

/** LRU + TTL memoized async function returned by {@link memoizeAsync}. */
export type MemoizedAsync<Args extends unknown[], R> = ((...args: Args) => Promise<R>) & {
  /** Current number of entries in the cache. */
  readonly size: number;
  /** Remove a single entry by resolved key. */
  delete(key: unknown): boolean;
  /** Clear all cached entries. */
  clear(): void;
};

/**
 * Memoizes an async function with LRU eviction, optional TTL, in-flight deduplication,
 * and automatic cache eviction when a promise rejects (preventing sticky failed caches).
 */
export function memoizeAsync<Args extends unknown[], R>(
  fn: (...args: Args) => Promise<R> | R,
  options: MemoizeAsyncOptions<Args> = {},
): MemoizedAsync<Args, R> {
  assertFunction(fn, "fn");
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { resolver, maxSize = Infinity, ttlMs = Infinity } = options;
  if (resolver !== undefined) assertFunction(resolver, "options.resolver");
  if (maxSize !== Infinity && (!Number.isInteger(maxSize) || maxSize < 1)) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxSize must be a positive integer, received ${describeValue(maxSize)}`);
  }
  if (ttlMs !== Infinity) {
    assertFiniteNumber(ttlMs, "options.ttlMs");
    if (ttlMs <= 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `options.ttlMs must be greater than 0, received ${describeValue(ttlMs)}`);
    }
  }

  const cache = new Map<unknown, { promise: Promise<R>; expiresAt: number }>();

  const wrapped = function (this: unknown, ...args: Args): Promise<R> {
    const key = resolver ? resolver(...args) : args.length > 0 ? args[0] : NO_ARG_KEY;
    const now = Date.now();
    const existing = cache.get(key);
    if (existing !== undefined) {
      if (now < existing.expiresAt) {
        cache.delete(key);
        cache.set(key, existing);
        return existing.promise;
      }
      cache.delete(key);
    }

    const promise = Promise.resolve().then(() => fn.apply(this, args));
    const expiresAt = ttlMs === Infinity ? Infinity : now + ttlMs;
    const entry = { promise, expiresAt };
    cache.set(key, entry);
    if (cache.size > maxSize) {
      const oldestKey = cache.keys().next().value;
      cache.delete(oldestKey);
    }

    promise.then(undefined, () => {
      if (cache.get(key) === entry) cache.delete(key);
    });
    return promise;
  } as MemoizedAsync<Args, R>;

  Object.defineProperty(wrapped, "size", {
    get: () => cache.size,
    enumerable: true,
  });
  wrapped.delete = (key: unknown) => cache.delete(key);
  wrapped.clear = () => cache.clear();
  return wrapped;
}
