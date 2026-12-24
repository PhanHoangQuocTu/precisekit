import { codedRangeError, codedTypeError } from "../../utils/errors";
import type { PreciseKitErrorCode } from "../../utils/errors";
import { assertFiniteNumber, assertFunction, assertInteger, describeValue } from "../../utils/validate";
import { getAbortError, isAbortError } from "./index";

/** Lifecycle state of a {@link CircuitBreaker}. */
export type CircuitBreakerState = "closed" | "open" | "half-open";

/** Configuration options for {@link createCircuitBreaker}. */
export interface CircuitBreakerOptions {
  /** Consecutive recorded failures required to open the circuit. Must be a positive integer. Default: 5. */
  failureThreshold?: number;
  /** Cooldown in milliseconds before transitioning from `"open"` to `"half-open"`. Must be a positive finite number. Default: 30_000. */
  resetTimeoutMs?: number;
  /** Consecutive probe successes in `"half-open"` required to close the circuit. Must be a positive integer. Default: 1. */
  successThreshold?: number;
  /** Maximum concurrent probe calls allowed while `"half-open"`. Must be a positive integer. Default: 1. */
  halfOpenMaxCalls?: number;
  /** Predicate deciding whether a thrown error counts as a circuit failure. Defaults to all non-AbortError errors. */
  shouldRecordFailure?: (error: unknown) => boolean;
  /** Optional observer invoked whenever the circuit transitions between distinct states. */
  onStateChange?: (event: { from: CircuitBreakerState; to: CircuitBreakerState; timestamp: number }) => void;
  /** Optional clock returning current epoch milliseconds (for deterministic tests). Default: `Date.now`. */
  now?: () => number;
}

/** Per-call options for a {@link CircuitBreaker}. */
export interface CircuitBreakerCallOptions {
  /** Optional AbortSignal. If already aborted before execution starts, rejects with AbortError without recording a failure. */
  signal?: AbortSignal;
}

/** Immutable point-in-time state snapshot returned by `CircuitBreaker.getSnapshot()`. */
export interface CircuitBreakerSnapshot {
  readonly state: CircuitBreakerState;
  readonly failureCount: number;
  readonly successCount: number;
  readonly nextAttemptAt: number | null;
}

/** Callable timer-free circuit breaker returned by {@link createCircuitBreaker}. */
export type CircuitBreaker = (<T>(
  fn: () => T | PromiseLike<T>,
  options?: CircuitBreakerCallOptions,
) => Promise<T>) & {
  /** Current circuit state (`"closed"`, `"open"`, or `"half-open"`). */
  readonly state: CircuitBreakerState;
  /** Current consecutive failure count. */
  readonly failureCount: number;
  /** Return an immutable snapshot of current circuit state, counters, and next probe timestamp. */
  getSnapshot(): CircuitBreakerSnapshot;
  /** Forcibly reset the circuit to `"closed"` and clear failure/success counters. */
  reset(): void;
  /** Forcibly open the circuit for `resetTimeoutMs` (useful for manual kill-switches or health probes). */
  trip(): void;
};

function createCircuitOpenError(message = "Circuit breaker is open"): Error & { code: PreciseKitErrorCode } {
  const error = new Error(message) as Error & { code: PreciseKitErrorCode };
  error.name = "CircuitOpenError";
  error.code = "ERR_CIRCUIT_OPEN";
  return error;
}

/**
 * Creates a timer-free async circuit breaker (`"closed"` → `"open"` → `"half-open"`).
 * Rejects fast with `ERR_CIRCUIT_OPEN` when open, caps concurrent half-open probes,
 * ignores `AbortError` by default so caller cancellations do not false-trip the breaker,
 * and leaves zero lingering timers (safe for Edge/serverless runtimes).
 * @example const breaker = createCircuitBreaker({ failureThreshold: 3, resetTimeoutMs: 10_000 });
 */
export function createCircuitBreaker(options: CircuitBreakerOptions = {}): CircuitBreaker {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const {
    failureThreshold = 5,
    resetTimeoutMs = 30_000,
    successThreshold = 1,
    halfOpenMaxCalls = 1,
    shouldRecordFailure = (error: unknown) => !isAbortError(error),
    onStateChange,
    now = Date.now,
  } = options;

  assertInteger(failureThreshold, "options.failureThreshold");
  if (failureThreshold < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.failureThreshold must be a positive integer, received ${describeValue(failureThreshold)}`);
  }
  assertFiniteNumber(resetTimeoutMs, "options.resetTimeoutMs");
  if (resetTimeoutMs <= 0) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.resetTimeoutMs must be greater than 0, received ${describeValue(resetTimeoutMs)}`);
  }
  assertInteger(successThreshold, "options.successThreshold");
  if (successThreshold < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.successThreshold must be a positive integer, received ${describeValue(successThreshold)}`);
  }
  assertInteger(halfOpenMaxCalls, "options.halfOpenMaxCalls");
  if (halfOpenMaxCalls < 1) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.halfOpenMaxCalls must be a positive integer, received ${describeValue(halfOpenMaxCalls)}`);
  }
  assertFunction(shouldRecordFailure, "options.shouldRecordFailure");
  if (onStateChange !== undefined) assertFunction(onStateChange, "options.onStateChange");
  assertFunction(now, "options.now");

  let state: CircuitBreakerState = "closed";
  let failureCount = 0;
  let successCount = 0;
  let nextAttemptAt: number | null = null;
  let halfOpenInFlight = 0;
  let epoch = 0;

  const readNow = (): number => {
    const ts = now();
    assertFiniteNumber(ts, "options.now()");
    return ts;
  };

  const transition = (to: CircuitBreakerState, timestamp: number): void => {
    if (state === to) return;
    const from = state;
    state = to;
    onStateChange?.({ from, to, timestamp });
  };

  const syncCooldown = (timestamp: number): void => {
    if (state === "open" && nextAttemptAt !== null && timestamp >= nextAttemptAt) {
      nextAttemptAt = null;
      successCount = 0;
      halfOpenInFlight = 0;
      transition("half-open", timestamp);
    }
  };

  const openCircuit = (timestamp: number): void => {
    epoch++;
    nextAttemptAt = timestamp + resetTimeoutMs;
    successCount = 0;
    halfOpenInFlight = 0;
    transition("open", timestamp);
  };

  const closeCircuit = (timestamp: number): void => {
    epoch++;
    failureCount = 0;
    successCount = 0;
    nextAttemptAt = null;
    halfOpenInFlight = 0;
    transition("closed", timestamp);
  };

  const execute = (async <T>(
    fn: () => T | PromiseLike<T>,
    callOptions: CircuitBreakerCallOptions = {},
  ): Promise<T> => {
    assertFunction(fn, "fn");
    if (!callOptions || typeof callOptions !== "object" || Array.isArray(callOptions)) {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(callOptions)}`);
    }
    const { signal } = callOptions;
    if (signal?.aborted) {
      throw getAbortError(signal);
    }

    const startTs = readNow();
    syncCooldown(startTs);

    if (state === "open") {
      throw createCircuitOpenError();
    }

    const isHalfOpenProbe = state === "half-open";
    if (isHalfOpenProbe) {
      if (halfOpenInFlight >= halfOpenMaxCalls) {
        throw createCircuitOpenError("Circuit breaker half-open probe limit reached");
      }
      halfOpenInFlight++;
    }
    const callEpoch = epoch;

    try {
      const value = await Promise.resolve().then(() => fn());
      if (callEpoch === epoch) {
        if (isHalfOpenProbe) {
          halfOpenInFlight = Math.max(0, halfOpenInFlight - 1);
          successCount++;
          if (successCount >= successThreshold) {
            closeCircuit(readNow());
          }
        } else if (state === "closed") {
          failureCount = 0;
        }
      }
      return value;
    } catch (error) {
      if (callEpoch === epoch) {
        if (isHalfOpenProbe) {
          halfOpenInFlight = Math.max(0, halfOpenInFlight - 1);
        }
        if (shouldRecordFailure(error)) {
          failureCount++;
          if (isHalfOpenProbe || failureCount >= failureThreshold) {
            openCircuit(readNow());
          }
        }
      }
      throw error;
    }
  }) as CircuitBreaker;

  Object.defineProperty(execute, "state", {
    get: () => {
      syncCooldown(readNow());
      return state;
    },
    enumerable: true,
  });

  Object.defineProperty(execute, "failureCount", {
    get: () => failureCount,
    enumerable: true,
  });

  execute.getSnapshot = (): CircuitBreakerSnapshot => {
    syncCooldown(readNow());
    return Object.freeze({ state, failureCount, successCount, nextAttemptAt });
  };

  execute.reset = (): void => {
    closeCircuit(readNow());
  };

  execute.trip = (): void => {
    openCircuit(readNow());
  };

  return execute;
}
