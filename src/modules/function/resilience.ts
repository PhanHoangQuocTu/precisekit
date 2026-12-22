import { codedRangeError, codedTypeError } from "../../utils/errors";
import type { PreciseKitErrorCode } from "../../utils/errors";
import { assertFiniteNumber, assertFunction, assertInteger, describeValue } from "../../utils/validate";
import { getAbortError, wait } from "./index";

const NO_ARG_KEY = Symbol("precisekit.noArgKey");

export interface DedupeAsyncOptions<Args extends unknown[]> {
  /** Derive the deduplication key from call arguments. Defaults to the first argument. */
  key?: (...args: Args) => unknown;
}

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
    const key = keyFn ? keyFn(...args) : (args.length > 0 ? args[0] : NO_ARG_KEY);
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

export interface RateLimiterOptions {
  /** Maximum number of executions allowed per sliding window. Must be a positive integer. */
  limit: number;
  /** Sliding window duration in milliseconds. Must be a positive finite number. */
  windowMs: number;
  /** Optional maximum number of queued tasks waiting for capacity. */
  maxQueue?: number;
}

export interface RateLimitCallOptions {
  /** Optional AbortSignal to cancel waiting in the queue before execution starts. */
  signal?: AbortSignal;
}

export type RateLimiter = (<T>(
  fn: () => T | PromiseLike<T>,
  options?: RateLimitCallOptions,
) => Promise<T>) & {
  /** Number of tasks currently waiting in the queue. */
  readonly pendingCount: number;
  /** Number of calls that can start immediately within the current window. */
  readonly remainingCount: number;
  /** Cancel all pending queued tasks, clear any scheduled timer, and return the number cancelled. */
  clear(reason?: unknown): number;
};

/**
 * Creates a sliding-window async rate limiter allowing at most `limit` executions per `windowMs`.
 * Supports `AbortSignal` cancellation for queued tasks and cleans up internal timers when idle.
 */
export function createRateLimiter(options: RateLimiterOptions): RateLimiter {
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { limit, windowMs, maxQueue } = options;
  assertInteger(limit, "options.limit");
  if (limit < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.limit must be a positive integer, received ${describeValue(limit)}`);
  }
  assertFiniteNumber(windowMs, "options.windowMs");
  if (windowMs <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.windowMs must be greater than 0, received ${describeValue(windowMs)}`);
  }
  if (maxQueue !== undefined) {
    assertInteger(maxQueue, "options.maxQueue");
    if (maxQueue < 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxQueue must be a non-negative integer, received ${describeValue(maxQueue)}`);
    }
  }

  const timestamps: number[] = [];
  let tsHead = 0;
  const queue: Array<{ run: () => void; cancel: (reason: unknown) => void } | undefined> = [];
  let qHead = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const activeInWindow = (): number => timestamps.length - tsHead;
  const pendingInQueue = (): number => queue.length - qHead;

  const prune = (now: number): void => {
    const cutoff = now - windowMs;
    while (tsHead < timestamps.length && timestamps[tsHead] <= cutoff) {
      tsHead++;
    }
    if (tsHead === timestamps.length && tsHead > 0) {
      timestamps.length = 0;
      tsHead = 0;
    } else if (tsHead >= 64 && tsHead * 2 >= timestamps.length) {
      timestamps.splice(0, tsHead);
      tsHead = 0;
    }
  };

  const compactQueue = (): void => {
    if (qHead >= 64 && qHead * 2 >= queue.length) {
      queue.splice(0, qHead);
      qHead = 0;
    } else if (qHead === queue.length && qHead > 0) {
      queue.length = 0;
      qHead = 0;
    }
  };

  const clearTimer = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const schedule = (): void => {
    if (pendingInQueue() === 0) {
      compactQueue();
      clearTimer();
      return;
    }
    const now = Date.now();
    prune(now);
    while (pendingInQueue() > 0 && activeInWindow() < limit) {
      const nextTask = queue[qHead]!;
      queue[qHead] = undefined;
      qHead++;
      nextTask.run();
    }
    compactQueue();
    if (pendingInQueue() === 0) {
      clearTimer();
      return;
    }
    if (timer === undefined) {
      const waitMs = Math.max(0, timestamps[tsHead] + windowMs - Date.now());
      timer = setTimeout(() => {
        timer = undefined;
        schedule();
      }, waitMs);
    }
  };

  const limiter = (<T>(
    fn: () => T | PromiseLike<T>,
    callOptions: RateLimitCallOptions = {},
  ): Promise<T> => {
    assertFunction(fn, "fn");
    if (!callOptions || typeof callOptions !== "object") {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(callOptions)}`);
    }
    const { signal } = callOptions;
    if (signal?.aborted) return Promise.reject(getAbortError(signal));

    const now = Date.now();
    prune(now);
    if (pendingInQueue() === 0 && activeInWindow() < limit) {
      timestamps.push(now);
      return Promise.resolve().then(fn);
    }

    if (maxQueue !== undefined && pendingInQueue() >= maxQueue) {
      return Promise.reject(
        codedRangeError("ERR_OUT_OF_RANGE", `maxQueue limit (${maxQueue}) exceeded`),
      );
    }

    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const cleanup = () => signal?.removeEventListener("abort", onAbort);
      const cancel = (reason: unknown) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(reason);
      };
      const onAbort = () => {
        if (settled) return;
        const idx = queue.indexOf(entry, qHead);
        if (idx >= qHead) queue.splice(idx, 1);
        compactQueue();
        if (pendingInQueue() === 0) clearTimer();
        cancel(getAbortError(signal));
      };
      const run = () => {
        if (settled) return;
        if (signal?.aborted) {
          onAbort();
          return;
        }
        settled = true;
        cleanup();
        timestamps.push(Date.now());
        Promise.resolve().then(fn).then(resolve, reject);
      };

      const entry = { run, cancel };
      signal?.addEventListener("abort", onAbort, { once: true });
      queue.push(entry);
      schedule();
    });
  }) as RateLimiter;

  limiter.clear = (reason?: unknown): number => {
    const count = pendingInQueue();
    if (count === 0) {
      clearTimer();
      return 0;
    }
    const pending = queue.slice(qHead);
    queue.length = 0;
    qHead = 0;
    clearTimer();
    const error = reason !== undefined ? reason : getAbortError();
    for (let i = 0; i < pending.length; i++) {
      pending[i]?.cancel(error);
    }
    return count;
  };

  Object.defineProperties(limiter, {
    pendingCount: { get: () => pendingInQueue(), enumerable: true },
    remainingCount: {
      get: () => {
        prune(Date.now());
        return Math.max(0, limit - activeInWindow());
      },
      enumerable: true,
    },
  });

  return limiter;
}

export interface MemoizeAsyncOptions<Args extends unknown[]> {
  /** Cache key derived from call arguments. Defaults to the first argument. */
  resolver?: (...args: Args) => unknown;
  /** Maximum number of cached entries (LRU eviction). Default: Infinity. */
  maxSize?: number;
  /** Time-to-live in milliseconds for cached entries. Default: Infinity. */
  ttlMs?: number;
}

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
    const key = resolver ? resolver(...args) : (args.length > 0 ? args[0] : NO_ARG_KEY);
    const now = Date.now();
    const existing = cache.get(key);
    if (existing !== undefined) {
      if (now < existing.expiresAt) {
        // Refresh LRU recency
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

export interface PollContext {
  /** Zero-based attempt number (0 for the first call). */
  attempt: number;
  /** Optional AbortSignal passed into `pollUntil`. */
  signal?: AbortSignal;
}

export interface PollUntilOptions<T> {
  /** Predicate deciding whether a returned value satisfies the condition. Default: `Boolean`. */
  validate?: (value: T) => boolean;
  /** Delay between attempts in ms, or a function computing delay from `{ attempt }`. Default: 100. */
  intervalMs?: number | ((context: { attempt: number }) => number);
  /** Optional overall timeout in ms. Rejects with `TimeoutError` (`ERR_TIMEOUT`) when exceeded. */
  timeoutMs?: number;
  /** Optional maximum number of attempts. Rejects with `RangeError` (`ERR_OUT_OF_RANGE`) when exhausted. */
  maxAttempts?: number;
  /** Optional AbortSignal to cancel polling. */
  signal?: AbortSignal;
}

const createTimeoutError = (message: string): Error & { code: PreciseKitErrorCode } => {
  const error = new Error(message) as Error & { code: PreciseKitErrorCode };
  error.name = "TimeoutError";
  error.code = "ERR_TIMEOUT";
  return error;
};

/**
 * Repeatedly calls `fn` until `validate(value)` returns true, with configurable interval/backoff,
 * overall timeout (`ERR_TIMEOUT`), attempt limit (`ERR_OUT_OF_RANGE`) and `AbortSignal` cancellation.
 */
export async function pollUntil<T>(
  fn: (context: PollContext) => T | PromiseLike<T>,
  options: PollUntilOptions<T> = {},
): Promise<T> {
  assertFunction(fn, "fn");
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const {
    validate = (value: T) => Boolean(value),
    intervalMs = 100,
    timeoutMs,
    maxAttempts,
    signal,
  } = options;

  assertFunction(validate, "options.validate");
  if (typeof intervalMs !== "function") {
    assertFiniteNumber(intervalMs, "options.intervalMs");
    if (intervalMs < 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `options.intervalMs must be non-negative, received ${describeValue(intervalMs)}`);
    }
  }
  if (timeoutMs !== undefined) {
    assertFiniteNumber(timeoutMs, "options.timeoutMs");
    if (timeoutMs <= 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `options.timeoutMs must be greater than 0, received ${describeValue(timeoutMs)}`);
    }
  }
  if (maxAttempts !== undefined) {
    assertInteger(maxAttempts, "options.maxAttempts");
    if (maxAttempts < 1) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxAttempts must be a positive integer, received ${describeValue(maxAttempts)}`);
    }
  }

  const deadline = timeoutMs !== undefined ? Date.now() + timeoutMs : Infinity;

  const raceTimeout = async <R>(promise: Promise<R>): Promise<R> => {
    if (deadline === Infinity) return promise;
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      promise.then(() => {}, () => {});
      throw createTimeoutError(`Polling timed out after ${timeoutMs}ms`);
    }
    return new Promise<R>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
      };
      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(getAbortError(signal));
      };
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(createTimeoutError(`Polling timed out after ${timeoutMs}ms`));
      }, remaining);
      signal?.addEventListener("abort", onAbort, { once: true });
      promise.then(
        (value) => {
          if (settled) return;
          settled = true;
          cleanup();
          resolve(value);
        },
        (error) => {
          if (settled) return;
          settled = true;
          cleanup();
          reject(error);
        },
      );
    });
  };

  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw getAbortError(signal);
    if (deadline !== Infinity && Date.now() >= deadline) {
      throw createTimeoutError(`Polling timed out after ${timeoutMs}ms`);
    }

    const result = await raceTimeout(Promise.resolve().then(() => fn({ attempt, signal })));
    if (validate(result)) return result;

    if (maxAttempts !== undefined && attempt + 1 >= maxAttempts) {
      throw codedRangeError(
        "ERR_OUT_OF_RANGE",
        `options.maxAttempts (${maxAttempts}) exceeded before condition was met`,
      );
    }

    const rawDelay = typeof intervalMs === "function" ? intervalMs({ attempt }) : intervalMs;
    assertFiniteNumber(rawDelay, "intervalMs");
    if (rawDelay < 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `intervalMs must be non-negative, received ${describeValue(rawDelay)}`);
    }

    if (deadline !== Infinity) {
      const remaining = deadline - Date.now();
      if (remaining <= 0 || rawDelay >= remaining) {
        if (remaining > 0) await wait(remaining, { signal });
        throw createTimeoutError(`Polling timed out after ${timeoutMs}ms`);
      }
    }

    if (rawDelay > 0) {
      await wait(rawDelay, { signal });
    }
  }
}
