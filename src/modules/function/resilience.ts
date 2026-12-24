export { dedupeAsync, memoizeAsync } from "./dedupe";
export type {
  DedupeAsyncOptions,
  DedupedAsync,
  MemoizeAsyncOptions,
  MemoizedAsync,
} from "./dedupe";

export { createRateLimiter } from "./rate-limiter";
export type {
  RateLimiterOptions,
  RateLimitCallOptions,
  RateLimiter,
} from "./rate-limiter";

export { pollUntil } from "./polling";
export type { PollContext, PollUntilOptions } from "./polling";

export { createCircuitBreaker } from "./circuit-breaker";
export type {
  CircuitBreakerState,
  CircuitBreakerOptions,
  CircuitBreakerCallOptions,
  CircuitBreakerSnapshot,
  CircuitBreaker,
} from "./circuit-breaker";

export { withFallback } from "./fallback";
export type { WithFallbackOptions } from "./fallback";
