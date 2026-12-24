import { codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
import { getAbortError } from "./index";

/** @internal A supplied null reason is distinct from a missing reason. */
export function streamAbortReason(signal: AbortSignal | undefined): unknown {
  const reason = signal?.reason;
  return reason === undefined ? getAbortError() : reason;
}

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
      if (returnCalled) return;
      returnCalled = true;
      try {
        const close: (() => IteratorResult<T> | Promise<IteratorResult<T>>) | undefined = iterator.return;
        if (typeof close !== "function") return;
        const result = close.call(iterator);
        if (detach) void Promise.resolve(result).catch(() => {});
        else await result;
      } catch {
        // Even a throwing return accessor must preserve the primary failure or break.
      }
    },
  };
}
