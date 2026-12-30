import { codedRangeError, codedTypeError } from "../../utils/errors";
import { MAX_TIMER_DELAY } from "../../utils/timer";
import { assertFiniteNumber, assertFunction, assertInteger, describeValue } from "../../utils/validate";
import { getAbortError } from "./index";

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
    while (tsHead < timestamps.length && timestamps[tsHead]! <= cutoff) {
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
      const waitMs = Math.min(Math.max(0, timestamps[tsHead]! + windowMs - Date.now()), MAX_TIMER_DELAY);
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
    const invoke = () => {
      if (signal?.aborted) throw getAbortError(signal);
      return fn();
    };
    if (signal?.aborted) return Promise.reject(getAbortError(signal));

    const now = Date.now();
    prune(now);
    if (pendingInQueue() === 0 && activeInWindow() < limit) {
      timestamps.push(now);
      return Promise.resolve().then(invoke);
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
        Promise.resolve().then(invoke).then(resolve, reject);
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
