import { codedRangeError, codedTypeError } from "../../utils/errors";
import type { PreciseKitErrorCode } from "../../utils/errors";
import { startTimer } from "../../utils/timer";
import { assertFiniteNumber, assertFunction, assertInteger, describeValue } from "../../utils/validate";
import { getAbortError, wait } from "./index";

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

  const runAttempt = (context: PollContext, remaining: number): Promise<T> => {
    const promise = Promise.resolve().then(() => {
      if (signal?.aborted) throw getAbortError(signal);
      return fn(context);
    });
    if (remaining === Infinity && !signal) return promise;
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const cleanup = () => {
        cancel?.();
        signal?.removeEventListener("abort", onAbort);
      };
      const onAbort = () => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(getAbortError(signal));
      };
      const cancel = remaining === Infinity ? undefined : startTimer(() => {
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
    const remaining = deadline - Date.now();
    if (remaining <= 0) {
      throw createTimeoutError(`Polling timed out after ${timeoutMs}ms`);
    }

    const context: PollContext = signal !== undefined ? { attempt, signal } : { attempt };
    const result = await runAttempt(context, remaining);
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
