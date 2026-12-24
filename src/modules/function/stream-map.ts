import { codedRangeError, codedTypeError } from "../../utils/errors";
import { assertFunction, assertInteger, describeValue } from "../../utils/validate";
import {
  createIteratorCloser,
  getAsyncOrSyncIterator,
  isPromiseLike,
  streamAbortReason,
  validateStreamSignal,
} from "./stream-internal";

/** Options for {@link mapAsyncIterable}. */
export interface MapAsyncIterableOptions {
  /** Maximum number of concurrent mapper executions in flight. Default: `1`. */
  concurrency?: number;
  /** Preserve input order in yielded values. Default: `true`. */
  ordered?: boolean;
  /** Optional AbortSignal to stop pulling and reject cleanly. */
  signal?: AbortSignal;
}

/**
 * Lazily maps an `AsyncIterable` or `Iterable` with bounded concurrency and true pull-based backpressure.
 * Pulls at most `concurrency` items ahead, preserves input order by default (`ordered: true`),
 * and cleanly closes the upstream iterator on error, abort, or early consumer `break`.
 * Abort prevents queued callbacks from starting. Active mappers must cooperate with cancellation.
 * Note: If the upstream iterator is blocked inside a pending `next()` call that does not support
 * cancellation, the consumer exits promptly without deadlocking while the detached `return()`
 * settles once upstream unblocks.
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
  const signal = validateStreamSignal(options.signal);
  const closer = createIteratorCloser(iterator);

  return (async function* (): AsyncGenerator<R, void, undefined> {
    if (signal?.aborted) {
      await closer.close(false);
      throw streamAbortReason(signal);
    }

    let sourceDone = false;
    let closed = false;
    let pulling = false;
    let pullPending = false;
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
      if (fatalError === undefined) fatalError = { value: streamAbortReason(signal) };
      wake();
    };
    signal?.addEventListener("abort", onAbort, { once: true });

    const pump = (): void => {
      if (closed || pulling || sourceDone || fatalError !== undefined) return;
      if (inFlight + orderedBuffer.size + unorderedQueue.length >= concurrency) return;
      pulling = true;
      void (async () => {
        try {
          while (!closed && !sourceDone && fatalError === undefined && inFlight + orderedBuffer.size + unorderedQueue.length < concurrency) {
            const rawNext = iterator.next();
            let step: IteratorResult<T>;
            if (isPromiseLike<IteratorResult<T>>(rawNext)) {
              pullPending = true;
              try {
                step = await rawNext;
              } finally {
                pullPending = false;
              }
            } else {
              step = rawNext;
            }
            if (closed || fatalError !== undefined) break;
            if (step.done) {
              sourceDone = true;
              wake();
              break;
            }
            const idx = nextInputIndex++;
            inFlight++;
            void Promise.resolve().then(async () => {
              try {
                if (closed || fatalError !== undefined || signal?.aborted) return;
                const value = step.value;
                // An iterator result may use an accessor that aborts while read.
                if (signal?.aborted) return;
                const result = await mapper(value, idx);
                if (!closed && fatalError === undefined) {
                  if (ordered) orderedBuffer.set(idx, result);
                  else unorderedQueue.push(result);
                }
              } catch (err) {
                if (!closed && fatalError === undefined) fatalError = { value: err };
              } finally {
                inFlight--;
                wake();
              }
            });
          }
        } catch (err) {
          if (!closed && fatalError === undefined) fatalError = { value: err };
          wake();
        } finally {
          pulling = false;
          if (!closed && !sourceDone && fatalError === undefined && inFlight + orderedBuffer.size + unorderedQueue.length < concurrency) {
            pump();
          }
        }
      })();
    };

    try {
      while (true) {
        if (signal?.aborted) onAbort();
        // pump checks terminal state and may itself fail before a waiter exists.
        pump();
        if (fatalError !== undefined) throw fatalError.value;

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
      if (!sourceDone) {
        await closer.close(pullPending || Boolean(signal?.aborted));
      }
    }
  })();
}
