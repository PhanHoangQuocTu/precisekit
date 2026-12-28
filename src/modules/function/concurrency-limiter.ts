import { codedRangeError, codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import { getAbortError } from "./index";

/** Options for scheduling a task through a concurrency limiter. */
export interface ConcurrencyLimitOptions {
  signal?: AbortSignal;
}

/** A reusable FIFO concurrency limiter exposing live active and queued task counts. */
export interface ConcurrencyLimiter {
  <T>(fn: () => T | PromiseLike<T>, options?: ConcurrencyLimitOptions): Promise<T>;
  readonly activeCount: number;
  readonly pendingCount: number;
  /** Cancel all pending queued tasks (leaving active tasks running) and return the number cancelled. */
  clear(reason?: unknown): number;
}

function assertPositiveConcurrency(value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", "concurrency must be a positive safe integer");
  }
}

/**
 * Create a reusable FIFO concurrency limiter (semaphore) with optional per-task AbortSignal cancellation.
 * Tasks aborted before starting are removed from the queue and reject with the signal reason without running.
 * @param concurrency Maximum number of tasks allowed to run simultaneously.
 * @returns Callable limiter function with readonly `activeCount` and `pendingCount` properties and `clear()`.
 * @throws {RangeError} If concurrency is not a positive safe integer.
 * @example const limit = createConcurrencyLimiter(2); await limit(() => fetchData());
 */
export function createConcurrencyLimiter(concurrency: number): ConcurrencyLimiter {
  assertPositiveConcurrency(concurrency);
  let active = 0;
  const queue: { run: () => void; cancel: (reason: unknown) => void }[] = [];

  const next = () => {
    while (active < concurrency && queue.length > 0) {
      const entry = queue.shift();
      entry?.run();
    }
  };

  const limiter = (<T>(
    fn: () => T | PromiseLike<T>,
    options: ConcurrencyLimitOptions = {},
  ): Promise<T> => {
    if (typeof fn !== "function") {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `fn must be a function, received ${describeValue(fn)}`);
    }
    if (!options || typeof options !== "object") {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
    }
    const { signal } = options;
    if (signal?.aborted) return Promise.reject(getAbortError(signal));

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
        const index = queue.indexOf(entry);
        if (index >= 0) queue.splice(index, 1);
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
        active++;
        let result: T | PromiseLike<T>;
        try {
          result = fn();
        } catch (error) {
          active--;
          reject(error);
          next();
          return;
        }
        Promise.resolve(result).then(
          (value) => {
            active--;
            resolve(value);
            next();
          },
          (error: unknown) => {
            active--;
            reject(error);
            next();
          },
        );
      };

      const entry = { run, cancel };
      if (active < concurrency) {
        run();
      } else {
        signal?.addEventListener("abort", onAbort, { once: true });
        queue.push(entry);
      }
    });
  }) as ConcurrencyLimiter;

  limiter.clear = (reason?: unknown): number => {
    const count = queue.length;
    if (count === 0) return 0;
    const pending = queue.splice(0, count);
    const error = reason !== undefined ? reason : getAbortError();
    for (let i = 0; i < pending.length; i++) {
      pending[i]!.cancel(error);
    }
    return count;
  };

  Object.defineProperties(limiter, {
    activeCount: { get: () => active, enumerable: true },
    pendingCount: { get: () => queue.length, enumerable: true },
  });
  return limiter;
}
