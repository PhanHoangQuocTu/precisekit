import { codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";

/** @internal */
export function getAsyncOrSyncIterator<T>(source: AsyncIterable<T> | Iterable<T>): AsyncIterator<T> | Iterator<T> {
  if (source === null || (typeof source !== "object" && typeof source !== "string")) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `source must be an Iterable or AsyncIterable, received ${describeValue(source)}`);
  }
  const asyncMethod = (source as AsyncIterable<T>)[Symbol.asyncIterator];
  if (typeof asyncMethod === "function") return asyncMethod.call(source);
  const syncMethod = (source as Iterable<T>)[Symbol.iterator];
  if (typeof syncMethod === "function") return syncMethod.call(source);
  throw codedTypeError("ERR_INVALID_ARG_TYPE", `source must be an Iterable or AsyncIterable, received ${describeValue(source)}`);
}

/** @internal */
export function validateStreamSignal(signal: unknown): AbortSignal | undefined {
  if (signal === undefined) return undefined;
  if (!signal || typeof signal !== "object" || typeof (signal as AbortSignal).aborted !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.signal must be an AbortSignal, received ${describeValue(signal)}`);
  }
  return signal as AbortSignal;
}

/** @internal */
export function isPromiseLike<T>(value: unknown): value is PromiseLike<T> {
  return (
    value !== null &&
    (typeof value === "object" || typeof value === "function") &&
    typeof (value as PromiseLike<T>).then === "function"
  );
}

/** @internal */
export interface IteratorCloser {
  close(detach: boolean): Promise<void>;
}

/** @internal Calls `iterator.return()` at most once, detaching safely when a pull is pending. */
export function createIteratorCloser<T>(iterator: AsyncIterator<T> | Iterator<T>): IteratorCloser {
  let returnCalled = false;
  return {
    async close(detach: boolean): Promise<void> {
      if (returnCalled || typeof iterator.return !== "function") return;
      returnCalled = true;
      if (detach) {
        try {
          const res = iterator.return();
          if (isPromiseLike(res)) {
            Promise.resolve(res).catch(() => {});
          }
        } catch {
          // Swallow sync throw from detached cleanup to preserve original error/exit.
        }
        return;
      }
      try {
        await iterator.return();
      } catch {
        // Preserve original error or early consumer break.
      }
    },
  };
}
