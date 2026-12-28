import { assertFunction, assertObject } from "../../utils/validate";
import { isAbortError } from "./index";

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
  assertObject(options, "options");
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
