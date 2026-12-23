import { codedRangeError, codedTypeError } from "../../utils/errors";
import {
  assertFiniteNumber,
  assertFunction,
  assertInteger,
  describeValue,
} from "../../utils/validate";
import { getAbortError } from "./index";

/** Options for {@link mapAsyncIterable}. */
export interface MapAsyncIterableOptions {
  /** Maximum number of concurrent mapper executions in flight. Default: `1`. */
  concurrency?: number;
  /** Preserve input order in yielded values. Default: `true`. */
  ordered?: boolean;
  /** Optional AbortSignal to stop pulling and reject cleanly. */
  signal?: AbortSignal;
}

/** Options for {@link batchAsyncIterable}. */
export interface BatchAsyncIterableOptions {
  /** Number of items per emitted batch (positive safe integer). */
  batchSize: number;
  /** Optional AbortSignal to stop pulling and reject cleanly. */
  signal?: AbortSignal;
}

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

function getAsyncOrSyncIterator<T>(source: AsyncIterable<T> | Iterable<T>): AsyncIterator<T> | Iterator<T> {
  if (source === null || (typeof source !== "object" && typeof source !== "string")) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `source must be an Iterable or AsyncIterable, received ${describeValue(source)}`);
  }
  const asyncMethod = (source as AsyncIterable<T>)[Symbol.asyncIterator];
  if (typeof asyncMethod === "function") return asyncMethod.call(source);
  const syncMethod = (source as Iterable<T>)[Symbol.iterator];
  if (typeof syncMethod === "function") return syncMethod.call(source);
  throw codedTypeError("ERR_INVALID_ARG_TYPE", `source must be an Iterable or AsyncIterable, received ${describeValue(source)}`);
}

function validateSignal(signal: unknown): AbortSignal | undefined {
  if (signal === undefined) return undefined;
  if (!signal || typeof signal !== "object" || typeof (signal as AbortSignal).aborted !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.signal must be an AbortSignal, received ${describeValue(signal)}`);
  }
  return signal as AbortSignal;
}

/**
 * Lazily maps an `AsyncIterable` or `Iterable` with bounded concurrency and true pull-based backpressure.
 * Pulls at most `concurrency` items ahead, preserves input order by default (`ordered: true`),
 * and cleanly closes the upstream iterator on error, abort, or early consumer `break`.
 * @example for await (const out of mapAsyncIterable(stream, async (x) => x * 2, { concurrency: 4 })) {}
 */
export function mapAsyncIterable<T, R>(
  source: AsyncIterable<T> | Iterable<T>,
  mapper: (item: T, index: number) => R | PromiseLike<R>,
  options: MapAsyncIterableOptions = {},
): AsyncGenerator<R, void, undefined> {
  const iterator = getAsyncOrSyncIterator(source);
  assertFunction(mapper, "mapper");
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { concurrency = 1, ordered = true } = options;
  assertInteger(concurrency, "options.concurrency");
  if (concurrency < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.concurrency must be a positive integer, received ${describeValue(concurrency)}`);
  }
  if (typeof ordered !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.ordered must be a boolean, received ${describeValue(ordered)}`);
  }
  const signal = validateSignal(options.signal);

  return (async function* (): AsyncGenerator<R, void, undefined> {
    if (signal?.aborted) {
      await iterator.return?.();
      throw signal.reason ?? getAbortError();
    }

    let sourceDone = false;
    let closed = false;
    let pulling = false;
    let nextInputIndex = 0;
    let nextYieldIndex = 0;
    let inFlight = 0;
    let fatalError: { value: unknown } | undefined;

    const orderedBuffer = new Map<number, R>();
    const unorderedQueue: R[] = [];
    let notifyWaiter: (() => void) | undefined;

    const wake = (): void => {
      const fn = notifyWaiter;
      notifyWaiter = undefined;
      fn?.();
    };

    const waitForEvent = (): Promise<void> =>
      new Promise<void>((resolve) => {
        notifyWaiter = resolve;
      });

    const onAbort = (): void => {
      if (!fatalError) fatalError = { value: signal?.reason ?? getAbortError() };
      wake();
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    const pump = (): void => {
      if (closed || pulling || sourceDone || fatalError) return;
      if (inFlight + orderedBuffer.size + unorderedQueue.length >= concurrency) return;
      pulling = true;
      void (async () => {
        try {
          while (!closed && !sourceDone && !fatalError && inFlight + orderedBuffer.size + unorderedQueue.length < concurrency) {
            const step = await iterator.next();
            if (closed || fatalError) break;
            if (step.done) {
              sourceDone = true;
              wake();
              break;
            }
            const idx = nextInputIndex++;
            inFlight++;
            Promise.resolve()
              .then(() => mapper(step.value, idx))
              .then(
                (result) => {
                  inFlight--;
                  if (!closed && !fatalError) {
                    if (ordered) orderedBuffer.set(idx, result);
                    else unorderedQueue.push(result);
                  }
                  wake();
                },
                (err: unknown) => {
                  inFlight--;
                  if (!closed && !fatalError) fatalError = { value: err };
                  wake();
                },
              );
          }
        } catch (err) {
          if (!closed && !fatalError) fatalError = { value: err };
          wake();
        } finally {
          pulling = false;
          if (!closed && !sourceDone && !fatalError && inFlight + orderedBuffer.size + unorderedQueue.length < concurrency) {
            pump();
          }
        }
      })();
    };

    try {
      while (true) {
        if (fatalError) throw fatalError.value;
        pump();

        if (ordered && orderedBuffer.has(nextYieldIndex)) {
          const val = orderedBuffer.get(nextYieldIndex)!;
          orderedBuffer.delete(nextYieldIndex);
          nextYieldIndex++;
          yield val;
          continue;
        }
        if (!ordered && unorderedQueue.length > 0) {
          yield unorderedQueue.shift()!;
          continue;
        }
        if (sourceDone && inFlight === 0 && !pulling) {
          break;
        }
        await waitForEvent();
      }
    } finally {
      closed = true;
      signal?.removeEventListener("abort", onAbort);
      if (!sourceDone && typeof iterator.return === "function") {
        if (signal?.aborted) {
          // Do not deadlock awaiting iterator.return() if an async generator's next() is stuck pending.
          Promise.resolve().then(() => iterator.return!()).catch(() => {});
        } else {
          try {
            await iterator.return();
          } catch {
            // Preserve original error or early consumer break.
          }
        }
      }
    }
  })();
}

/**
 * Groups items from an `AsyncIterable` or `Iterable` into contiguous arrays of `batchSize`,
 * flushing the final partial batch on completion and closing the upstream iterator on abort or early `break`.
 * @example for await (const batch of batchAsyncIterable(stream, { batchSize: 100 })) {}
 */
export function batchAsyncIterable<T>(
  source: AsyncIterable<T> | Iterable<T>,
  options: BatchAsyncIterableOptions,
): AsyncGenerator<T[], void, undefined> {
  const iterator = getAsyncOrSyncIterator(source);
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { batchSize } = options;
  assertInteger(batchSize, "options.batchSize");
  if (batchSize < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.batchSize must be a positive integer, received ${describeValue(batchSize)}`);
  }
  const signal = validateSignal(options.signal);

  return (async function* (): AsyncGenerator<T[], void, undefined> {
    if (signal?.aborted) {
      await iterator.return?.();
      throw signal.reason ?? getAbortError();
    }
    let done = false;
    let batch: T[] = [];
    let abortReject: ((reason: unknown) => void) | undefined;
    const onAbort = (): void => {
      abortReject?.(signal?.reason ?? getAbortError());
    };
    const abortPromise = signal
      ? new Promise<never>((_resolve, reject) => {
          abortReject = reject;
          signal.addEventListener("abort", onAbort, { once: true });
        })
      : undefined;
    // Prevent unhandled rejection if abortPromise rejects after loop exits.
    abortPromise?.catch(() => {});

    try {
      while (true) {
        if (signal?.aborted) throw signal.reason ?? getAbortError();
        const nextPromise = Promise.resolve(iterator.next());
        const step = abortPromise ? await Promise.race([nextPromise, abortPromise]) : await nextPromise;
        if (signal?.aborted) throw signal.reason ?? getAbortError();
        if (step.done) {
          done = true;
          break;
        }
        batch.push(step.value);
        if (batch.length >= batchSize) {
          const ready = batch;
          batch = [];
          yield ready;
        }
      }
      if (batch.length > 0) {
        const finalBatch = batch;
        batch = [];
        yield finalBatch;
      }
    } finally {
      signal?.removeEventListener("abort", onAbort);
      if (!done && typeof iterator.return === "function") {
        if (signal?.aborted) {
          // Do not deadlock awaiting iterator.return() behind a stuck pending iterator.next().
          Promise.resolve().then(() => iterator.return!()).catch(() => {});
        } else {
          try {
            await iterator.return();
          } catch {
            // Preserve original error or early consumer break.
          }
        }
      }
    }
  })();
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
    const signal = validateSignal(callOptions.signal);
    if (signal?.aborted) {
      return Promise.reject(signal.reason ?? getAbortError());
    }

    refill();
    if (pendingInQueue() === 0 && tokens + 1e-12 >= cost) {
      tokens = Math.max(0, tokens - cost);
      return Promise.resolve().then(() => fn());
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
        Promise.resolve().then(() => fn()).then(resolve, reject);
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
