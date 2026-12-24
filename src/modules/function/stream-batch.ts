import { codedRangeError, codedTypeError } from "../../utils/errors";
import { assertInteger, describeValue } from "../../utils/validate";
import {
  createIteratorCloser,
  getAsyncOrSyncIterator,
  isPromiseLike,
  streamAbortReason,
  validateStreamSignal,
} from "./stream-internal";

/** Options for {@link batchAsyncIterable}. */
export interface BatchAsyncIterableOptions {
  /** Number of items per emitted batch (positive safe integer). */
  batchSize: number;
  /** Optional AbortSignal to stop pulling and reject cleanly. */
  signal?: AbortSignal;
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
  const signal = validateStreamSignal(options.signal);
  const closer = createIteratorCloser(iterator);

  return (async function* (): AsyncGenerator<T[], void, undefined> {
    if (signal?.aborted) {
      await closer.close(false);
      throw streamAbortReason(signal);
    }
    let done = false;
    let pullPending = false;
    let batch: T[] = [];
    let abortReject: ((reason: unknown) => void) | undefined;
    const onAbort = (): void => {
      abortReject?.(streamAbortReason(signal));
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    try {
      while (true) {
        if (signal?.aborted) throw streamAbortReason(signal);
        const rawNext = iterator.next();
        let step: IteratorResult<T>;
        if (isPromiseLike<IteratorResult<T>>(rawNext)) {
          pullPending = true;
          const trackedNext = Promise.resolve(rawNext).finally(() => {
            pullPending = false;
          });
          // A fresh cancellation promise avoids retaining every past race on a long stream.
          if (signal) {
            const cancelled = new Promise<never>((_, reject) => {
              abortReject = reject;
              if (signal.aborted) onAbort();
            });
            step = await Promise.race([trackedNext, cancelled]);
            abortReject = undefined;
          } else {
            step = await trackedNext;
          }
        } else {
          step = rawNext;
        }
        if (signal?.aborted) throw streamAbortReason(signal);
        const finished = step.done;
        if (finished) {
          if (signal?.aborted) throw streamAbortReason(signal);
          done = true;
          break;
        }
        batch.push(step.value);
        if (signal?.aborted) throw streamAbortReason(signal);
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
      if (!done) {
        await closer.close(pullPending || Boolean(signal?.aborted));
      }
    }
  })();
}
