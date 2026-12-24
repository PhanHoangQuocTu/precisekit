import { codedRangeError, codedTypeError } from "../../utils/errors";
import {
  assertFiniteNumber,
  assertFunction,
  assertInteger,
  describeValue,
} from "../../utils/validate";
import { getAbortError } from "./index";

/** Configuration options for {@link createTokenBucket}. */
export interface TokenBucketOptions {
  /** Maximum burst capacity of tokens in the bucket (`> 0`). */
  capacity: number;
  /** Tokens added per `refillIntervalMs` (`> 0`). */
  refillTokens: number;
  /** Refill interval in milliseconds (`> 0`). */
  refillIntervalMs: number;
  /** Initial tokens available immediately (`0..capacity`). Default: `capacity`. */
  initialTokens?: number;
  /** Maximum number of queued tasks waiting for tokens. Default: `Infinity`. */
  maxQueue?: number;
  /** Optional clock source in milliseconds for deterministic tests. Default: `Date.now`. */
  now?: () => number;
}

/** Per-call options for a {@link TokenBucket}. */
export interface TokenBucketCallOptions {
  /** Token cost for this invocation (`0 < cost <= capacity`). Default: `1`. */
  cost?: number;
  /** Optional AbortSignal to cancel waiting in the queue. */
  signal?: AbortSignal;
}

/** Callable smooth-refill token-bucket rate limiter returned by {@link createTokenBucket}. */
export type TokenBucket = (<T>(fn: () => Promise<T> | T, options?: TokenBucketCallOptions) => Promise<T>) & {
  /** Synchronously acquires `cost` tokens if available without queueing; returns `false` if rate limited. */
  tryAcquire(cost?: number): boolean;
  /** Current available tokens after applying elapsed refill. */
  readonly availableTokens: number;
  /** Number of tasks currently waiting in the queue. */
  readonly pendingCount: number;
  /** Rejects all queued tasks, clears internal timers, and returns how many queued tasks were cancelled. */
  clear(reason?: unknown): number;
};

function validateBucketSignal(signal: unknown): AbortSignal | undefined {
  if (signal === undefined) return undefined;
  if (!signal || typeof signal !== "object" || typeof (signal as AbortSignal).aborted !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.signal must be an AbortSignal, received ${describeValue(signal)}`);
  }
  return signal as AbortSignal;
}

/**
 * Creates a burst-friendly Token Bucket rate limiter supporting both synchronous `tryAcquire(cost?)`
 * (ideal for Edge/HTTP 429 middleware) and queued async execution with `AbortSignal` and `clear(reason?)`.
 * @example const bucket = createTokenBucket({ capacity: 10, refillTokens: 2, refillIntervalMs: 1000 });
 */
export function createTokenBucket(options: TokenBucketOptions): TokenBucket {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const {
    capacity,
    refillTokens,
    refillIntervalMs,
    initialTokens = capacity,
    maxQueue = Infinity,
    now = Date.now,
  } = options;

  assertFiniteNumber(capacity, "options.capacity");
  if (capacity <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.capacity must be greater than 0, received ${describeValue(capacity)}`);
  }
  assertFiniteNumber(refillTokens, "options.refillTokens");
  if (refillTokens <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.refillTokens must be greater than 0, received ${describeValue(refillTokens)}`);
  }
  assertFiniteNumber(refillIntervalMs, "options.refillIntervalMs");
  if (refillIntervalMs <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.refillIntervalMs must be greater than 0, received ${describeValue(refillIntervalMs)}`);
  }
  assertFiniteNumber(initialTokens, "options.initialTokens");
  if (initialTokens < 0 || initialTokens > capacity) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.initialTokens must be between 0 and options.capacity, received ${describeValue(initialTokens)}`);
  }
  if (maxQueue !== Infinity) {
    assertInteger(maxQueue, "options.maxQueue");
    if (maxQueue < 0) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxQueue must be a non-negative integer, received ${describeValue(maxQueue)}`);
    }
  }
  assertFunction(now, "options.now");

  const readNow = (): number => {
    const ts = now();
    assertFiniteNumber(ts, "options.now()");
    return ts;
  };

  let tokens = initialTokens;
  let lastRefillAt = readNow();
  let timer: ReturnType<typeof setTimeout> | undefined;

  type QueueEntry = {
    cost: number;
    run: () => void;
    cancel: (reason: unknown) => void;
  };
  const queue: QueueEntry[] = [];
  let qHead = 0;

  const pendingInQueue = (): number => queue.length - qHead;

  const refill = (): void => {
    const current = readNow();
    const elapsed = current - lastRefillAt;
    if (elapsed > 0) {
      tokens = Math.min(capacity, tokens + (elapsed / refillIntervalMs) * refillTokens);
      lastRefillAt = current;
    }
  };

  const clearTimer = (): void => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  const validateCost = (cost: unknown): number => {
    const value = cost === undefined ? 1 : cost;
    assertFiniteNumber(value, "cost");
    const num = value as number;
    if (num <= 0 || num > capacity) {
      throw codedRangeError("ERR_OUT_OF_RANGE", `cost must be greater than 0 and at most capacity (${capacity}), received ${describeValue(num)}`);
    }
    return num;
  };

  const schedule = (): void => {
    clearTimer();
    refill();
    while (qHead < queue.length) {
      const nextEntry = queue[qHead]!;
      if (tokens + 1e-12 < nextEntry.cost) break;
      tokens = Math.max(0, tokens - nextEntry.cost);
      qHead++;
      if (qHead === queue.length) {
        queue.length = 0;
        qHead = 0;
      } else if (qHead > 64 && qHead * 2 >= queue.length) {
        queue.splice(0, qHead);
        qHead = 0;
      }
      nextEntry.run();
    }
    if (qHead < queue.length) {
      const needed = queue[qHead]!.cost - tokens;
      const waitMs = Math.min(Math.max(1, Math.ceil((needed / refillTokens) * refillIntervalMs)), 2_147_483_647);
      timer = setTimeout(() => {
        timer = undefined;
        schedule();
      }, waitMs);
    }
  };

  const bucket = (<T>(fn: () => Promise<T> | T, callOptions: TokenBucketCallOptions = {}): Promise<T> => {
    assertFunction(fn, "fn");
    if (!callOptions || typeof callOptions !== "object" || Array.isArray(callOptions)) {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(callOptions)}`);
    }
    const cost = validateCost(callOptions.cost);
    const signal = validateBucketSignal(callOptions.signal);
    const invoke = () => {
      if (signal?.aborted) throw signal.reason ?? getAbortError();
      return fn();
    };
    if (signal?.aborted) {
      return Promise.reject(signal.reason ?? getAbortError());
    }

    refill();
    if (pendingInQueue() === 0 && tokens + 1e-12 >= cost) {
      tokens = Math.max(0, tokens - cost);
      return Promise.resolve().then(invoke);
    }

    if (pendingInQueue() >= maxQueue) {
      return Promise.reject(
        codedRangeError("ERR_OUT_OF_RANGE", `Token bucket queue is full (maxQueue: ${maxQueue})`),
      );
    }

    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const cleanup = (): void => signal?.removeEventListener("abort", onAbort);
      const cancel = (reason: unknown): void => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(reason);
      };
      const onAbort = (): void => {
        if (settled) return;
        const idx = queue.indexOf(entry, qHead);
        if (idx >= 0) {
          queue.splice(idx, 1);
          if (pendingInQueue() === 0) {
            queue.length = 0;
            qHead = 0;
            clearTimer();
          } else {
            schedule();
          }
        }
        cancel(signal?.reason ?? getAbortError());
      };
      const run = (): void => {
        if (settled) return;
        if (signal?.aborted) {
          onAbort();
          return;
        }
        settled = true;
        cleanup();
        Promise.resolve().then(invoke).then(resolve, reject);
      };
      const entry: QueueEntry = { cost, run, cancel };
      signal?.addEventListener("abort", onAbort, { once: true });
      queue.push(entry);
      schedule();
    });
  }) as TokenBucket;

  bucket.tryAcquire = (cost = 1): boolean => {
    const validCost = validateCost(cost);
    refill();
    if (pendingInQueue() > 0 || tokens + 1e-12 < validCost) return false;
    tokens = Math.max(0, tokens - validCost);
    return true;
  };

  bucket.clear = (reason?: unknown): number => {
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

  Object.defineProperties(bucket, {
    availableTokens: {
      get: () => {
        refill();
        return tokens;
      },
      enumerable: true,
    },
    pendingCount: {
      get: () => pendingInQueue(),
      enumerable: true,
    },
  });

  return bucket;
}
