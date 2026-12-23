/**
 * Edge-safe, AbortSignal-aware async concurrency, streaming backpressure, token bucket,
 * sliding-window rate limiter, timer-free circuit breaker, fallback, single-flight dedupe,
 * LRU+TTL memoization, retries with jittered backoff, and timeouts.
 *
 * @module async
 */
export * from "../modules/function";
export * from "../modules/function/concurrent";
export * from "../modules/function/resilience";
export * from "../modules/function/stream";
export { tryAsync } from "../modules/helper/result";
export type { TryResult } from "../modules/helper/result";
export { hasErrorCode, getErrorCode, getErrorArgument } from "../utils/errors";
export type { PreciseKitErrorCode } from "../utils/errors";
