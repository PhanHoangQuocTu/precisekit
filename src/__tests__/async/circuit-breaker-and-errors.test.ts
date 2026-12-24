import Decimal from "decimal.js";
import {
  NumericRangeError,
  NumericTypeError,
  calculateTax,
  createCircuitBreaker,
  createMoneyHelper,
  getAbortError,
  getErrorCode,
  hasErrorCode,
  percentToRate,
  rateToPercent,
  serializeError,
  withRetry,
} from "../../index";
import type {
  CircuitBreakerState,
  WithRetryOptions,
  WithRetryParameters,
} from "../../index";

describe("v1.1.0 features & DX polish", () => {
  describe("cross-entry & cross-realm instanceof on NumericTypeError / NumericRangeError", () => {
    test("matches native instances and tagged cross-entry/cross-realm error objects", () => {
      const rangeErr = new NumericRangeError("ERR_OVERFLOW", "overflow");
      const typeErr = new NumericTypeError("ERR_INVALID_NUMBER", "bad");

      expect(rangeErr instanceof NumericRangeError).toBe(true);
      expect(rangeErr instanceof RangeError).toBe(true);
      expect(rangeErr instanceof NumericTypeError).toBe(false);
      expect(typeErr instanceof NumericTypeError).toBe(true);
      expect(typeErr instanceof TypeError).toBe(true);
      expect(typeErr instanceof NumericRangeError).toBe(false);

      // Symbol tags are non-enumerable and do not pollute Object.keys or serializeError
      expect(Object.keys(rangeErr)).toContain("code");
      expect(Object.prototype.propertyIsEnumerable.call(rangeErr, Symbol.for("@fatdevcon/precisekit/NumericRangeError"))).toBe(false);
      expect(Object.getOwnPropertyDescriptor(rangeErr, Symbol.for("@fatdevcon/precisekit/NumericRangeError"))?.enumerable).toBe(false);
      expect(serializeError(rangeErr).code).toBe("ERR_OVERFLOW");

      // Simulated error constructed by another bundle/realm carrying the global symbol tag
      const foreignRange = Object.assign(new RangeError("foreign"), { code: "ERR_OVERFLOW" });
      Object.defineProperty(foreignRange, Symbol.for("@fatdevcon/precisekit/NumericRangeError"), { value: true });
      const foreignType = Object.assign(new TypeError("foreign"), { code: "ERR_INVALID_NUMBER" });
      Object.defineProperty(foreignType, Symbol.for("@fatdevcon/precisekit/NumericTypeError"), { value: true });

      expect(foreignRange instanceof NumericRangeError).toBe(true);
      expect(foreignRange instanceof NumericTypeError).toBe(false);
      expect(foreignType instanceof NumericTypeError).toBe(true);
      expect(foreignType instanceof NumericRangeError).toBe(false);
    });

    test("safely returns false for primitives, null, plain objects and throwing proxies", () => {
      expect((null as unknown) instanceof NumericRangeError).toBe(false);
      expect((undefined as unknown) instanceof NumericTypeError).toBe(false);
      expect(("ERR_OVERFLOW" as unknown) instanceof NumericRangeError).toBe(false);
      expect(({} as unknown) instanceof NumericRangeError).toBe(false);

      const hostile = new Proxy(
        {},
        {
          get() {
            throw new Error("proxy trap");
          },
        },
      );
      expect(hostile instanceof NumericRangeError).toBe(false);
      expect(hostile instanceof NumericTypeError).toBe(false);
    });
  });

  describe("createCircuitBreaker", () => {
    test("transitions closed -> open -> half-open -> closed with deterministic clock", async () => {
      let nowMs = 1_000;
      const transitions: Array<{ from: CircuitBreakerState; to: CircuitBreakerState; timestamp: number }> = [];
      const breaker = createCircuitBreaker({
        failureThreshold: 2,
        resetTimeoutMs: 5_000,
        successThreshold: 2,
        halfOpenMaxCalls: 1,
        now: () => nowMs,
        onStateChange: (event) => transitions.push(event),
      });

      expect(breaker.state).toBe("closed");
      expect(breaker.failureCount).toBe(0);
      expect(await breaker(() => "ok")).toBe("ok");

      // First failure keeps circuit closed; subsequent success resets consecutive failure count
      await expect(breaker(() => Promise.reject(new Error("boom-1")))).rejects.toThrow("boom-1");
      expect(breaker.state).toBe("closed");
      expect(breaker.failureCount).toBe(1);
      expect(await breaker(() => "recovered")).toBe("recovered");
      expect(breaker.failureCount).toBe(0);

      // Two consecutive failures (including synchronous throw) open the circuit
      await expect(
        breaker(() => {
          throw new Error("sync-fail");
        }),
      ).rejects.toThrow("sync-fail");
      await expect(breaker(async () => {
        throw new Error("async-fail");
      })).rejects.toThrow("async-fail");

      expect(breaker.state).toBe("open");
      expect(breaker.getSnapshot()).toEqual({
        state: "open",
        failureCount: 2,
        successCount: 0,
        nextAttemptAt: 6_000,
      });

      // Fast-fail while open without calling fn
      let invokedWhileOpen = false;
      const openErr = await breaker(() => {
        invokedWhileOpen = true;
        return "never";
      }).catch((e: unknown) => e);
      expect(invokedWhileOpen).toBe(false);
      expect(hasErrorCode(openErr, "ERR_CIRCUIT_OPEN")).toBe(true);
      expect((openErr as Error).name).toBe("CircuitOpenError");

      // Advance clock past cooldown -> transitions to half-open
      nowMs = 6_000;
      expect(breaker.state).toBe("half-open");

      // Probe 1 succeeds -> still half-open (successThreshold = 2)
      expect(await breaker(async () => "probe-1")).toBe("probe-1");
      expect(breaker.state).toBe("half-open");
      expect(breaker.getSnapshot().successCount).toBe(1);

      // Probe 2 succeeds -> closes circuit and resets failureCount
      expect(await breaker(async () => "probe-2")).toBe("probe-2");
      expect(breaker.state).toBe("closed");
      expect(breaker.failureCount).toBe(0);
      expect(transitions).toEqual([
        { from: "closed", to: "open", timestamp: 1_000 },
        { from: "open", to: "half-open", timestamp: 6_000 },
        { from: "half-open", to: "closed", timestamp: 6_000 },
      ]);
    });

    test("caps concurrent half-open probes and re-opens immediately on probe failure", async () => {
      let nowMs = 10_000;
      const breaker = createCircuitBreaker({
        failureThreshold: 1,
        resetTimeoutMs: 1_000,
        halfOpenMaxCalls: 1,
        now: () => nowMs,
      });

      await expect(breaker(() => Promise.reject(new Error("down")))).rejects.toThrow("down");
      expect(breaker.state).toBe("open");

      nowMs = 11_000;
      let releaseProbe!: (err: Error) => void;
      const probePromise = breaker(
        () =>
          new Promise<string>((_resolve, reject) => {
            releaseProbe = reject;
          }),
      );

      // Wait one microtask so the probe enters fn and sets releaseProbe
      await Promise.resolve();

      // Second concurrent call in half-open is rejected immediately with ERR_CIRCUIT_OPEN
      const overflowErr = await breaker(() => "second").catch((e: unknown) => e);
      expect(hasErrorCode(overflowErr, "ERR_CIRCUIT_OPEN")).toBe(true);

      // Failing the probe re-opens the circuit with a fresh cooldown
      nowMs = 11_200;
      releaseProbe(new Error("still-down"));
      await expect(probePromise).rejects.toThrow("still-down");
      expect(breaker.state).toBe("open");
      expect(breaker.getSnapshot().nextAttemptAt).toBe(12_200);
    });

    test("ignores AbortError by default and respects pre-aborted signals & custom shouldRecordFailure", async () => {
      let nowMs = 5_000;
      const breaker = createCircuitBreaker({ failureThreshold: 1, resetTimeoutMs: 1_000, now: () => nowMs });

      const controller = new AbortController();
      controller.abort();
      let called = false;
      await expect(
        breaker(
          () => {
            called = true;
            return "nope";
          },
          { signal: controller.signal },
        ),
      ).rejects.toMatchObject({ name: "AbortError" });
      expect(called).toBe(false);
      expect(breaker.state).toBe("closed");
      expect(breaker.failureCount).toBe(0);

      // AbortError thrown inside fn does not trip the circuit by default
      await expect(breaker(() => Promise.reject(getAbortError()))).rejects.toMatchObject({ name: "AbortError" });
      expect(breaker.state).toBe("closed");
      expect(breaker.failureCount).toBe(0);

      // Custom predicate can ignore 4xx client errors while tripping on 5xx
      const httpBreaker = createCircuitBreaker({
        failureThreshold: 1,
        shouldRecordFailure: (err) => (err as { status?: number })?.status === 503,
        now: () => nowMs,
      });
      await expect(httpBreaker(() => Promise.reject({ status: 404 }))).rejects.toEqual({ status: 404 });
      expect(httpBreaker.state).toBe("closed");
      await expect(httpBreaker(() => Promise.reject({ status: 503 }))).rejects.toEqual({ status: 503 });
      expect(httpBreaker.state).toBe("open");
    });

    test("supports reset(), trip(), and epoch isolation for stale in-flight promises", async () => {
      let nowMs = 1_000;
      const breaker = createCircuitBreaker({ failureThreshold: 1, resetTimeoutMs: 5_000, now: () => nowMs });

      let failStale!: (err: Error) => void;
      const stale = breaker(
        () =>
          new Promise<string>((_resolve, reject) => {
            failStale = reject;
          }),
      );

      // Wait one microtask so fn starts in-flight before trip()/reset()
      await Promise.resolve();

      // Manual trip & reset bumps epoch so stale rejection does not re-open circuit
      breaker.trip();
      expect(breaker.state).toBe("open");
      breaker.reset();
      expect(breaker.state).toBe("closed");
      expect(breaker.failureCount).toBe(0);

      failStale(new Error("stale-failure"));
      await expect(stale).rejects.toThrow("stale-failure");
      expect(breaker.state).toBe("closed");
      expect(breaker.failureCount).toBe(0);
    });

    test("validates options and call arguments with stable PreciseKit error codes", async () => {
      const expectCode = (fn: () => unknown, code: string) => {
        let caught: unknown;
        try {
          fn();
        } catch (err) {
          caught = err;
        }
        expect(getErrorCode(caught)).toBe(code);
      };

      expectCode(() => createCircuitBreaker(null as never), "ERR_INVALID_ARG_TYPE");
      expectCode(() => createCircuitBreaker([] as never), "ERR_INVALID_ARG_TYPE");
      expectCode(() => createCircuitBreaker({ failureThreshold: 0 }), "ERR_OUT_OF_RANGE");
      expectCode(() => createCircuitBreaker({ failureThreshold: 1.5 }), "ERR_NOT_INTEGER");
      expectCode(() => createCircuitBreaker({ resetTimeoutMs: 0 }), "ERR_OUT_OF_RANGE");
      expectCode(() => createCircuitBreaker({ resetTimeoutMs: Number.NaN }), "ERR_INVALID_NUMBER");
      expectCode(() => createCircuitBreaker({ successThreshold: 0 }), "ERR_OUT_OF_RANGE");
      expectCode(() => createCircuitBreaker({ halfOpenMaxCalls: 0 }), "ERR_OUT_OF_RANGE");
      expectCode(() => createCircuitBreaker({ shouldRecordFailure: "bad" as never }), "ERR_INVALID_ARG_TYPE");
      expectCode(() => createCircuitBreaker({ onStateChange: 123 as never }), "ERR_INVALID_ARG_TYPE");
      expectCode(() => createCircuitBreaker({ now: null as never }), "ERR_INVALID_ARG_TYPE");

      const breaker = createCircuitBreaker();
      await expect(breaker("not-fn" as never)).rejects.toMatchObject({ code: "ERR_INVALID_ARG_TYPE" });
      await expect(breaker(() => 1, null as never)).rejects.toMatchObject({ code: "ERR_INVALID_ARG_TYPE" });
      await expect(breaker(() => 1, [] as never)).rejects.toMatchObject({ code: "ERR_INVALID_ARG_TYPE" });
    });
  });

  describe("percentToRate & rateToPercent", () => {
    test("converts exact percentages and rates without IEEE-754 floating-point drift", () => {
      expect(percentToRate("8.25")).toBe("0.0825");
      expect(percentToRate(15)).toBe("0.15");
      expect(percentToRate(0)).toBe("0");
      expect(percentToRate(-0)).toBe("0");
      expect(percentToRate("-2.5")).toBe("-0.025");
      expect(percentToRate(100n)).toBe("1");
      expect(percentToRate("12345678901234567890.5")).toBe("123456789012345678.905");

      // Classic binary float drift traps (0.29 * 100 === 28.999999999999996 in JS)
      expect(rateToPercent(0.29)).toBe("29");
      expect(rateToPercent(0.14)).toBe("14");
      expect(rateToPercent(1.005)).toBe("100.5");
      expect(rateToPercent("0.0825")).toBe("8.25");
      expect(rateToPercent(0)).toBe("0");
      expect(rateToPercent(-0)).toBe("0");
      expect(rateToPercent("-0.025")).toBe("-2.5");
      expect(rateToPercent(2n)).toBe("200");

      // Clean bridge into calculateTax
      expect(calculateTax("100.00", percentToRate("8.25"), { currency: "USD", mode: "exclusive" })).toEqual({
        subtotal: "100.00",
        tax: "8.25",
        total: "108.25",
      });
    });

    test("matches decimal.js oracle across representative inputs and rejects invalid numbers", () => {
      const HighPrecisionDecimal = Decimal.clone({ precision: 60 });
      const samples = ["0", "0.001", "0.14", "0.29", "1.005", "8.25", "100", "-12.345", "1e-6", "999999999999999999.1234"];
      for (const value of samples) {
        expect(percentToRate(value)).toBe(new HighPrecisionDecimal(value).div(100).toFixed());
        expect(rateToPercent(value)).toBe(new HighPrecisionDecimal(value).mul(100).toFixed());
      }

      for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, "abc", "", null, {}]) {
        expect(() => percentToRate(bad as never)).toThrow(NumericTypeError);
        expect(() => rateToPercent(bad as never)).toThrow(NumericTypeError);
      }
    });
  });

  describe("MoneyHelper.convert & WithRetryOptions alias", () => {
    test("MoneyHelper.convert pre-binds source currency, fractionDigits and roundingMode", () => {
      const usd = createMoneyHelper({ currency: "USD", locale: "en-US" });
      expect(usd.convert("100.00", "25450", "VND")).toBe("2545000");
      expect(usd.convert("10.00", "0.923", "EUR")).toBe("9.23");
      expect(usd.convert("10.00", "0.9235", "EUR", { roundingMode: "half-up" })).toBe("9.24");

      const points = createMoneyHelper({ currency: "PTS", fractionDigits: 3, roundingMode: "half-up" });
      expect(points.convert("10.000", "0.5", "USD")).toBe("5.00");
      expect(points.convert("1.000", "2.5", "TOK", { toFractionDigits: 4 })).toBe("2.5000");
    });

    test("WithRetryOptions is assignable to WithRetryParameters and works with withRetry", async () => {
      const opts: WithRetryOptions = { retryCount: 1, delay: 1 };
      const params: WithRetryParameters = opts;
      let attempts = 0;
      const result = await withRetry(async () => {
        attempts++;
        if (attempts === 1) throw new Error("once");
        return "ok";
      }, params);
      expect(result).toBe("ok");
      expect(attempts).toBe(2);
    });
  });
});
