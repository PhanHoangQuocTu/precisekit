import {
  addDays,
  camelCase,
  createBackoffDelay,
  createConcurrencyLimiter,
  differenceInDays,
  differenceInMonths,
  differenceInYears,
  getAbortError,
  getCountryCurrencies,
  getCurrencyName,
  getCurrencySymbol,
  hasErrorCode,
  isAbortError,
  isNil,
  isPromiseLike,
  isToday,
  isTomorrow,
  isWithinInterval,
  isYesterday,
  parseLocalizedCurrency,
  parseLocalizedNumber,
  pascalCase,
  subDays,
  titleCase,
  withRetry,
  withTimeout,
} from "../../index";
import { merge } from "../../modules/algorithms/helpers";
import * as arrayEntry from "../../entries/array";
import * as asyncEntry from "../../entries/async";
import * as dateEntry from "../../entries/date";
import * as normalizationEntry from "../../entries/normalization";
import * as securityEntry from "../../entries/security";

const expectCode = (fn: () => unknown, code: string) => {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(hasErrorCode(caught, code as never)).toBe(true);
};

describe("v0.8.5 hardening & branch coverage", () => {
  describe("subpath entry barrels", () => {
    test("re-export expected domain surfaces", () => {
      expect(typeof arrayEntry.chunk).toBe("function");
      expect(typeof arrayEntry.compactNullish).toBe("function");
      expect(typeof arrayEntry.groupBy).toBe("function");

      expect(typeof asyncEntry.withRetry).toBe("function");
      expect(typeof asyncEntry.mapConcurrent).toBe("function");
      expect(typeof asyncEntry.createConcurrencyLimiter).toBe("function");

      expect(typeof dateEntry.addDays).toBe("function");
      expect(typeof dateEntry.addBusinessDays).toBe("function");
      expect(typeof dateEntry.addCalendarMonths).toBe("function");

      expect(typeof normalizationEntry.normalizeRecord).toBe("function");
      expect(typeof normalizationEntry.safeToBigInt).toBe("function");
      expect(typeof normalizationEntry.safeToBoolean).toBe("function");
      expect(typeof normalizationEntry.safeToCalendarDate).toBe("function");
      expect(typeof normalizationEntry.safeToDecimalString).toBe("function");
      expect(typeof normalizationEntry.safeToInteger).toBe("function");
      expect(typeof normalizationEntry.safeToNumber).toBe("function");
      expect(typeof normalizationEntry.safeToString).toBe("function");

      expect(typeof securityEntry.constantTimeEqual).toBe("function");
      expect(typeof securityEntry.safeJsonParse).toBe("function");
      expect(typeof securityEntry.hasErrorCode).toBe("function");
    });

    test("merge stably combines two sorted arrays without mutating inputs", () => {
      const left = [{ k: 1, tag: "L1" }, { k: 2, tag: "L2" }];
      const right = [{ k: 1, tag: "R1" }, { k: 3, tag: "R3" }];
      const merged = merge(left, right, (a, b) => a.k - b.k);
      expect(merged.map((item) => item.tag)).toEqual(["L1", "R1", "L2", "R3"]);
      expect(left).toHaveLength(2);
      expect(right).toHaveLength(2);
    });
  });

  describe("date edge branches", () => {
    test("isToday, isYesterday and isTomorrow work with default now and explicit now", () => {
      const now = new Date();
      expect(isToday(now)).toBe(true);
      expect(isYesterday(subDays(now, 1))).toBe(true);
      expect(isTomorrow(addDays(now, 1))).toBe(true);

      const fixed = new Date(2026, 5, 15, 12, 0, 0);
      expect(isToday(new Date(2026, 5, 15, 23, 59, 59), { now: fixed })).toBe(true);
      expect(isYesterday(new Date(2026, 5, 14, 0, 0, 0), { now: fixed })).toBe(true);
      expect(isTomorrow(new Date(2026, 5, 16, 8, 30, 0), { now: fixed })).toBe(true);
    });

    test("isWithinInterval validates interval object and ordering", () => {
      expectCode(() => isWithinInterval(new Date(), null as never), "ERR_INVALID_ARG_TYPE");
      expectCode(() => isWithinInterval(new Date(), "bad" as never), "ERR_INVALID_ARG_TYPE");
      expectCode(
        () =>
          isWithinInterval("2026-01-10", {
            start: new Date(2026, 0, 20),
            end: new Date(2026, 0, 10),
          }),
        "ERR_INVALID_ARG_VALUE",
      );
      expect(
        isWithinInterval(new Date(2026, 0, 15), {
          start: new Date(2026, 0, 10),
          end: new Date(2026, 0, 20),
        }),
      ).toBe(true);
    });

    test("differenceInDays, differenceInMonths and differenceInYears cover zero, partial and negative directions", () => {
      const base = new Date(2026, 5, 15, 12, 0, 0);
      expect(Object.is(differenceInDays(base, base), 0)).toBe(true);
      expect(Object.is(differenceInDays(new Date(2026, 5, 15, 11, 0, 0), base), 0)).toBe(true);
      expect(differenceInDays(new Date(2026, 5, 13, 13, 0, 0), base)).toBe(-1);
      expect(differenceInDays(new Date(2026, 5, 13, 12, 0, 0), base)).toBe(-2);
      expect(differenceInDays(new Date(2026, 5, 17, 11, 0, 0), base)).toBe(1);

      expect(Object.is(differenceInMonths(new Date(2026, 5, 20), base), 0)).toBe(true);
      expect(Object.is(differenceInMonths(new Date(2026, 4, 20), base), 0)).toBe(true);
      expect(differenceInMonths(new Date(2026, 4, 15, 12, 0, 0), base)).toBe(-1);
      expect(differenceInMonths(new Date(2026, 4, 16, 12, 0, 0), base)).toBe(0);
      expect(differenceInMonths(new Date(2026, 7, 10), base)).toBe(1);

      expect(Object.is(differenceInYears(new Date(2026, 11, 31), base), 0)).toBe(true);
      expect(Object.is(differenceInYears(new Date(2025, 6, 1), base), 0)).toBe(true);
      expect(differenceInYears(new Date(2024, 5, 15, 12, 0, 0), base)).toBe(-2);
      expect(differenceInYears(new Date(2024, 5, 16, 12, 0, 0), base)).toBe(-1);
      expect(differenceInYears(new Date(2028, 5, 14), base)).toBe(1);
    });
  });

  describe("async & function edge branches", () => {
    test("getAbortError falls back to Error when DOMException is unavailable", () => {
      const original = globalThis.DOMException;
      try {
        (globalThis as { DOMException?: unknown }).DOMException = undefined;
        const err = getAbortError();
        expect(err).toBeInstanceOf(Error);
        expect(err.name).toBe("AbortError");
        expect(isAbortError(err)).toBe(true);
      } finally {
        (globalThis as { DOMException?: unknown }).DOMException = original;
      }
    });

    test("withRetry handles pre-aborted signal, mid-attempt abort, AbortError throw, zero delay and retry exhaustion", async () => {
      const preAborted = new AbortController();
      preAborted.abort(new Error("already aborted"));
      await expect(
        withRetry(async () => "ok", { signal: preAborted.signal }),
      ).rejects.toThrow("already aborted");

      const midController = new AbortController();
      let midCalls = 0;
      await expect(
        withRetry(
          async () => {
            midCalls++;
            midController.abort(new Error("aborted in fn"));
            throw new Error("boom");
          },
          { signal: midController.signal, retryCount: 3, delay: 0 },
        ),
      ).rejects.toThrow("aborted in fn");
      expect(midCalls).toBe(1);

      let abortThrowCalls = 0;
      const abortErr = getAbortError();
      await expect(
        withRetry(
          async () => {
            abortThrowCalls++;
            throw abortErr;
          },
          { retryCount: 3, delay: 0 },
        ),
      ).rejects.toBe(abortErr);
      expect(abortThrowCalls).toBe(1);

      let attempts = 0;
      const value = await withRetry(
        async () => {
          attempts++;
          if (attempts < 3) throw new Error("transient");
          return "recovered";
        },
        { retryCount: 3, delay: 0 },
      );
      expect(value).toBe("recovered");
      expect(attempts).toBe(3);

      let exhausted = 0;
      await expect(
        withRetry(
          async () => {
            exhausted++;
            throw new Error("permanent");
          },
          { retryCount: 1, delay: ({ count }) => count * 0, shouldRetry: () => true },
        ),
      ).rejects.toThrow("permanent");
      expect(exhausted).toBe(2);
    });

    test("createBackoffDelay validates options, jitter, random samples and overflow capping", () => {
      expectCode(() => createBackoffDelay(null as never), "ERR_INVALID_ARG_TYPE");
      expectCode(() => createBackoffDelay({ jitter: "weird" as never }), "ERR_INVALID_ARG_VALUE");
      expectCode(() => createBackoffDelay({ random: "nope" as never }), "ERR_INVALID_ARG_TYPE");

      const badRandomLow = createBackoffDelay({ jitter: "full", random: () => -0.1 });
      expectCode(() => badRandomLow({ count: 0 }), "ERR_INVALID_ARG_VALUE");

      const badRandomHigh = createBackoffDelay({ jitter: "equal", random: () => 1 });
      expectCode(() => badRandomHigh({ count: 0 }), "ERR_INVALID_ARG_VALUE");

      const badRandomNaN = createBackoffDelay({ jitter: "full", random: () => Number.NaN });
      expectCode(() => badRandomNaN({ count: 0 }), "ERR_INVALID_ARG_VALUE");

      const overflowCapped = createBackoffDelay({ baseMs: 100, factor: 10, maxMs: 5000 });
      expect(overflowCapped({ count: 1000 })).toBe(5000);
      expectCode(() => overflowCapped({ count: -1 }), "ERR_OUT_OF_RANGE");

      const equalJitter = createBackoffDelay({
        baseMs: 100,
        factor: 2,
        maxMs: 1000,
        jitter: "equal",
        random: () => 0.5,
      });
      expect(equalJitter({ count: 1 })).toBe(150);
    });

    test("withTimeout validates options and handles pre-aborted signals cleanly", async () => {
      expectCode(() => withTimeout(Promise.resolve(1), 50, null as never), "ERR_INVALID_ARG_TYPE");
      expectCode(() => withTimeout(Promise.resolve(1), 50, 123 as never), "ERR_INVALID_ARG_TYPE");
      expectCode(
        () => withTimeout(Promise.resolve(1), 50, { message: 42 as never }),
        "ERR_INVALID_ARG_TYPE",
      );

      const aborted = new AbortController();
      aborted.abort(new Error("pre-aborted"));
      const rejectedSource = Promise.reject(new Error("ignored source rejection"));
      await expect(
        withTimeout(rejectedSource, 50, { signal: aborted.signal }),
      ).rejects.toThrow("pre-aborted");
    });

    test("createConcurrencyLimiter drains queue on sync throws, async rejections and queued aborts", async () => {
      const limiter = createConcurrencyLimiter(1);
      expectCode(() => limiter("not-fn" as never), "ERR_INVALID_ARG_TYPE");
      expectCode(() => limiter(() => 1, null as never), "ERR_INVALID_ARG_TYPE");

      await expect(
        limiter(() => {
          throw new Error("sync failure");
        }),
      ).rejects.toThrow("sync failure");
      expect(limiter.activeCount).toBe(0);

      let releaseFirst!: () => void;
      const first = limiter(
        () =>
          new Promise<string>((resolve) => {
            releaseFirst = () => resolve("first");
          }),
      );
      const second = limiter(async () => {
        throw new Error("async failure");
      });
      const queuedAbort = new AbortController();
      const third = limiter(() => "never runs", { signal: queuedAbort.signal });
      const fourth = limiter(() => "fourth");

      expect(limiter.activeCount).toBe(1);
      expect(limiter.pendingCount).toBe(3);

      const thirdError = third.then(
        () => new Error("expected rejection"),
        (err: unknown) => err,
      );
      const secondError = second.then(
        () => new Error("expected rejection"),
        (err: unknown) => err,
      );

      queuedAbort.abort(new Error("cancelled in queue"));
      const thirdErr = await thirdError;
      expect(thirdErr).toBeInstanceOf(Error);
      expect((thirdErr as Error).message).toBe("cancelled in queue");
      expect(limiter.pendingCount).toBe(2);

      releaseFirst();
      await expect(first).resolves.toBe("first");
      const secondErr = await secondError;
      expect(secondErr).toBeInstanceOf(Error);
      expect((secondErr as Error).message).toBe("async failure");
      await expect(fourth).resolves.toBe("fourth");
      expect(limiter.activeCount).toBe(0);
      expect(limiter.pendingCount).toBe(0);
    });
  });

  describe("locale, validator and formatter edge branches", () => {
    test("locale parsing rejects invalid types, oversized input and invalid currency options", () => {
      expectCode(() => parseLocalizedNumber(123 as never, { locale: "en-US" }), "ERR_INVALID_ARG_TYPE");
      expectCode(() => parseLocalizedNumber("10", { locale: "" }), "ERR_INVALID_ARG_TYPE");
      expectCode(() => parseLocalizedNumber("1".repeat(600_200), { locale: "en-US" }), "ERR_OUT_OF_RANGE");
      expectCode(() => parseLocalizedNumber("1.2.3", { locale: "en-US" }), "ERR_OUT_OF_RANGE");
      expectCode(() => parseLocalizedNumber(".5", { locale: "en-US" }), "ERR_OUT_OF_RANGE");
      expectCode(() => parseLocalizedNumber("1,", { locale: "en-US" }), "ERR_OUT_OF_RANGE");
      expectCode(() => parseLocalizedNumber("1,,000", { locale: "en-US" }), "ERR_OUT_OF_RANGE");

      expectCode(
        () => parseLocalizedCurrency("$10", { locale: "en-US", currency: 123 as never }),
        "ERR_INVALID_ARG_TYPE",
      );
      expectCode(
        () => parseLocalizedCurrency("$10", { locale: "en-US", currency: "ZZZ" }),
        "ERR_OUT_OF_RANGE",
      );
      expectCode(
        () =>
          parseLocalizedCurrency("$10", {
            locale: "en-US",
            currency: "USD",
            currencyDisplay: "name" as never,
          }),
        "ERR_OUT_OF_RANGE",
      );
      expectCode(
        () =>
          parseLocalizedCurrency("$10", {
            locale: "en-US",
            currency: "USD",
            currencySign: "weird" as never,
          }),
        "ERR_OUT_OF_RANGE",
      );
    });

    test("validator guards handle nil, function-thenables and throwing getters", () => {
      expect(isNil(null)).toBe(true);
      expect(isNil(undefined)).toBe(true);
      expect(isNil(0)).toBe(false);
      expect(isNil("")).toBe(false);

      expect(isPromiseLike(null)).toBe(false);
      expect(isPromiseLike(42)).toBe(false);
      const fnThenable = Object.assign(() => undefined, { then: () => undefined });
      expect(isPromiseLike(fnThenable)).toBe(true);
      expect(isPromiseLike({})).toBe(false);

      const hostile = {};
      Object.defineProperty(hostile, "then", {
        get() {
          throw new Error("hostile getter");
        },
      });
      expect(isPromiseLike(hostile)).toBe(false);
    });

    test("currency and case formatter defaults and unknown region/code fallbacks", () => {
      expect(getCountryCurrencies("ZZ")).toEqual([]);
      expectCode(() => getCountryCurrencies(123 as never), "ERR_INVALID_ARG_TYPE");
      expectCode(() => getCountryCurrencies("USA"), "ERR_INVALID_ARG_VALUE");

      expect(getCurrencySymbol("USD")).toBe("$");
      expect(getCurrencySymbol("USD", "en-US", "narrowSymbol")).toBe("$");
      expect(getCurrencyName("USD")).toBe("US Dollar");
      expect(getCurrencyName("XYZ")).toBe("XYZ");

      expect(camelCase("")).toBe("");
      expect(pascalCase("---")).toBe("");
      expect(titleCase("   ")).toBe("");
    });
  });
});
