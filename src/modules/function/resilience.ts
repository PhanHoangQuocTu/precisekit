import { codedRangeError, codedTypeError } from "../../utils/errors";
import type { PreciseKitErrorCode } from "../../utils/errors";
import { assertFiniteNumber, assertFunction, assertInteger, describeValue } from "../../utils/validate";
import { getAbortError, isAbortError, wait } from "./index";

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

/** Options for {@link createRateLimiter}. */
export interface RateLimiterOptions {
  /** Maximum number of executions allowed per sliding window. Must be a positive integer. */
  limit: number;
  /** Sliding window duration in milliseconds. Must be a positive finite number. */
  windowMs: number;
  /** Optional maximum number of queued tasks waiting for capacity. */
  maxQueue?: number;
}

/** Per-call options for a {@link RateLimiter}. */
export interface RateLimitCallOptions {
  /** Optional AbortSignal to cancel waiting in the queue before execution starts. */
  signal?: AbortSignal;
}

/** Callable sliding-window rate limiter returned by {@link createRateLimiter}. */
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

/** Attempt metadata passed to the {@link pollUntil} callback. */
export interface PollContext {
  /** Zero-based attempt number (0 for the first call). */
  attempt: number;
  /** Optional AbortSignal passed into `pollUntil`. */
  signal?: AbortSignal;
}

/** Options for {@link pollUntil}. */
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

/** Lifecycle state of a {@link CircuitBreaker}. */
export type CircuitBreakerState = "closed" | "open" | "half-open";

/** Configuration options for {@link createCircuitBreaker}. */
export interface CircuitBreakerOptions {
  /** Consecutive recorded failures required to open the circuit. Must be a positive integer. Default: 5. */
  failureThreshold?: number;
  /** Cooldown in milliseconds before transitioning from `"open"` to `"half-open"`. Must be a positive finite number. Default: 30_000. */
  resetTimeoutMs?: number;
  /** Consecutive probe successes in `"half-open"` required to close the circuit. Must be a positive integer. Default: 1. */
  successThreshold?: number;
  /** Maximum concurrent probe calls allowed while `"half-open"`. Must be a positive integer. Default: 1. */
  halfOpenMaxCalls?: number;
  /** Predicate deciding whether a thrown error counts as a circuit failure. Defaults to all non-AbortError errors. */
  shouldRecordFailure?: (error: unknown) => boolean;
  /** Optional observer invoked whenever the circuit transitions between distinct states. */
  onStateChange?: (event: { from: CircuitBreakerState; to: CircuitBreakerState; timestamp: number }) => void;
  /** Optional clock returning current epoch milliseconds (for deterministic tests). Default: `Date.now`. */
  now?: () => number;
}

/** Per-call options for a {@link CircuitBreaker}. */
export interface CircuitBreakerCallOptions {
  /** Optional AbortSignal. If already aborted before execution starts, rejects with AbortError without recording a failure. */
  signal?: AbortSignal;
}

/** Immutable point-in-time state snapshot returned by `CircuitBreaker.getSnapshot()`. */
export interface CircuitBreakerSnapshot {
  readonly state: CircuitBreakerState;
  readonly failureCount: number;
  readonly successCount: number;
  readonly nextAttemptAt: number | null;
}

/** Callable timer-free circuit breaker returned by {@link createCircuitBreaker}. */
export type CircuitBreaker = (<T>(
  fn: () => T | PromiseLike<T>,
  options?: CircuitBreakerCallOptions,
) => Promise<T>) & {
  /** Current circuit state (`"closed"`, `"open"`, or `"half-open"`). */
  readonly state: CircuitBreakerState;
  /** Current consecutive failure count. */
  readonly failureCount: number;
  /** Return an immutable snapshot of current circuit state, counters, and next probe timestamp. */
  getSnapshot(): CircuitBreakerSnapshot;
  /** Forcibly reset the circuit to `"closed"` and clear failure/success counters. */
  reset(): void;
  /** Forcibly open the circuit for `resetTimeoutMs` (useful for manual kill-switches or health probes). */
  trip(): void;
};

function createCircuitOpenError(message = "Circuit breaker is open"): Error & { code: PreciseKitErrorCode } {
  const error = new Error(message) as Error & { code: PreciseKitErrorCode };
  error.name = "CircuitOpenError";
  error.code = "ERR_CIRCUIT_OPEN";
  return error;
}

/**
 * Creates a timer-free async circuit breaker (`"closed"` → `"open"` → `"half-open"`).
 * Rejects fast with `ERR_CIRCUIT_OPEN` when open, caps concurrent half-open probes,
 * ignores `AbortError` by default so caller cancellations do not false-trip the breaker,
 * and leaves zero lingering timers (safe for Edge/serverless runtimes).
 * @example const breaker = createCircuitBreaker({ failureThreshold: 3, resetTimeoutMs: 10_000 });
 */
export function createCircuitBreaker(options: CircuitBreakerOptions = {}): CircuitBreaker {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const {
    failureThreshold = 5,
    resetTimeoutMs = 30_000,
    successThreshold = 1,
    halfOpenMaxCalls = 1,
    shouldRecordFailure = (error: unknown) => !isAbortError(error),
    onStateChange,
    now = Date.now,
  } = options;

  assertInteger(failureThreshold, "options.failureThreshold");
  if (failureThreshold < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.failureThreshold must be a positive integer, received ${describeValue(failureThreshold)}`);
  }
  assertFiniteNumber(resetTimeoutMs, "options.resetTimeoutMs");
  if (resetTimeoutMs <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.resetTimeoutMs must be greater than 0, received ${describeValue(resetTimeoutMs)}`);
  }
  assertInteger(successThreshold, "options.successThreshold");
  if (successThreshold < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.successThreshold must be a positive integer, received ${describeValue(successThreshold)}`);
  }
  assertInteger(halfOpenMaxCalls, "options.halfOpenMaxCalls");
  if (halfOpenMaxCalls < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.halfOpenMaxCalls must be a positive integer, received ${describeValue(halfOpenMaxCalls)}`);
  }
  assertFunction(shouldRecordFailure, "options.shouldRecordFailure");
  if (onStateChange !== undefined) assertFunction(onStateChange, "options.onStateChange");
  assertFunction(now, "options.now");

  let state: CircuitBreakerState = "closed";
  let failureCount = 0;
  let successCount = 0;
  let nextAttemptAt: number | null = null;
  let halfOpenInFlight = 0;
  let epoch = 0;

  const readNow = (): number => {
    const ts = now();
    assertFiniteNumber(ts, "options.now()");
    return ts;
  };

  const transition = (to: CircuitBreakerState, timestamp: number): void => {
    if (state === to) return;
    const from = state;
    state = to;
    onStateChange?.({ from, to, timestamp });
  };

  const syncCooldown = (timestamp: number): void => {
    if (state === "open" && nextAttemptAt !== null && timestamp >= nextAttemptAt) {
      nextAttemptAt = null;
      successCount = 0;
      halfOpenInFlight = 0;
      transition("half-open", timestamp);
    }
  };

  const openCircuit = (timestamp: number): void => {
    epoch++;
    nextAttemptAt = timestamp + resetTimeoutMs;
    successCount = 0;
    halfOpenInFlight = 0;
    transition("open", timestamp);
  };

  const closeCircuit = (timestamp: number): void => {
    epoch++;
    failureCount = 0;
    successCount = 0;
    nextAttemptAt = null;
    halfOpenInFlight = 0;
    transition("closed", timestamp);
  };

  const execute = (async <T>(
    fn: () => T | PromiseLike<T>,
    callOptions: CircuitBreakerCallOptions = {},
  ): Promise<T> => {
    assertFunction(fn, "fn");
    if (!callOptions || typeof callOptions !== "object" || Array.isArray(callOptions)) {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(callOptions)}`);
    }
    const { signal } = callOptions;
    if (signal?.aborted) {
      throw getAbortError(signal);
    }

    const startTs = readNow();
    syncCooldown(startTs);

    if (state === "open") {
      throw createCircuitOpenError();
    }

    const isHalfOpenProbe = state === "half-open";
    if (isHalfOpenProbe) {
      if (halfOpenInFlight >= halfOpenMaxCalls) {
        throw createCircuitOpenError("Circuit breaker half-open probe limit reached");
      }
      halfOpenInFlight++;
    }
    const callEpoch = epoch;

    try {
      const value = await Promise.resolve().then(() => fn());
      if (callEpoch === epoch) {
        if (isHalfOpenProbe) {
          halfOpenInFlight = Math.max(0, halfOpenInFlight - 1);
          successCount++;
          if (successCount >= successThreshold) {
            closeCircuit(readNow());
          }
        } else if (state === "closed") {
          failureCount = 0;
        }
      }
      return value;
    } catch (error) {
      if (callEpoch === epoch) {
        if (isHalfOpenProbe) {
          halfOpenInFlight = Math.max(0, halfOpenInFlight - 1);
        }
        if (shouldRecordFailure(error)) {
          failureCount++;
          if (isHalfOpenProbe || failureCount >= failureThreshold) {
            openCircuit(readNow());
          }
        }
      }
      throw error;
    }
  }) as CircuitBreaker;

  Object.defineProperty(execute, "state", {
    get: () => {
      syncCooldown(readNow());
      return state;
    },
    enumerable: true,
  });

  Object.defineProperty(execute, "failureCount", {
    get: () => failureCount,
    enumerable: true,
  });

  execute.getSnapshot = (): CircuitBreakerSnapshot => {
    syncCooldown(readNow());
    return Object.freeze({ state, failureCount, successCount, nextAttemptAt });
  };

  execute.reset = (): void => {
    closeCircuit(readNow());
  };

  execute.trip = (): void => {
    openCircuit(readNow());
  };

  return execute;
}

/** Options for {@link withFallback}. */
export interface WithFallbackOptions {
  /** Decide whether an error should trigger the fallback. Defaults to all non-AbortError errors so caller cancellations propagate. */
  shouldFallback?: (error: unknown) => boolean;
  /** Optional observer invoked before returning or evaluating the fallback. */
  onFallback?: (error: unknown) => void;
}

/**
 * Executes an async or sync producer `fn` and returns `fallback` (either a static value or a sync/async function
 * receiving the thrown error) when `fn` fails and `shouldFallback(error)` returns true.
 * Ignores `AbortError` by default so caller cancellations are never masked by stale fallback values.
 * Pairs naturally with `createCircuitBreaker` and `withTimeout`.
 * @example await withFallback(() => breaker(() => fetchRates()), () => cachedRates)
 */
export async function withFallback<T, F = T>(
  fn: () => T | PromiseLike<T>,
  fallback: F | ((error: unknown) => F | PromiseLike<F>),
  options: WithFallbackOptions = {},
): Promise<T | F> {
  assertFunction(fn, "fn");
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const {
    shouldFallback = (error: unknown) => !isAbortError(error),
    onFallback,
  } = options;
  assertFunction(shouldFallback, "options.shouldFallback");
  if (onFallback !== undefined) assertFunction(onFallback, "options.onFallback");

  try {
    return await Promise.resolve().then(() => fn());
  } catch (error) {
    if (!shouldFallback(error)) throw error;
    onFallback?.(error);
    return typeof fallback === "function"
      ? await Promise.resolve().then(() => (fallback as (err: unknown) => F | PromiseLike<F>)(error))
      : fallback;
  }
}
