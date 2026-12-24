import {
  addMoney,
  amortizeLoan,
  compoundInterest,
  createConcurrencyLimiter,
  createTokenBucket,
  fromMinorUnits,
  getCurrencyName,
  mapAsyncIterable,
  sumMoney,
} from "../../index";

describe("v1.3.3 Performance Optimizations & Async Branch Hardening", () => {
  describe("amortizeLoan, compoundInterest & render fast-path parity", () => {
    it("produces exact 0%, standard, and 360-month mortgage schedules with zero residual balance", () => {
      // Standard 12-month USD loan at 6% APR
      const loan12 = amortizeLoan("1000.00", "0.06", 12, { currency: "USD" });
      expect(loan12.principal).toBe("1000.00");
      expect(loan12.monthlyPayment).toBe("86.07");
      expect(loan12.schedule).toHaveLength(12);
      expect(loan12.schedule[11]!.balance).toBe("0.00");
      expect(sumMoney(loan12.schedule.map((e) => e.principal), { currency: "USD" })).toBe("1000.00");
      expect(sumMoney(loan12.schedule.map((e) => e.interest), { currency: "USD" })).toBe(loan12.totalInterest);
      expect(addMoney(loan12.principal, loan12.totalInterest, { currency: "USD" })).toBe(loan12.totalPayment);

      // 360-month (30-year) mortgage at 6.5% APR
      const mortgage = amortizeLoan("300000.00", "0.065", 360, { currency: "USD" });
      expect(mortgage.schedule).toHaveLength(360);
      expect(mortgage.schedule[359]!.balance).toBe("0.00");
      expect(sumMoney(mortgage.schedule.map((e) => e.principal), { currency: "USD" })).toBe("300000.00");
      expect(addMoney(mortgage.principal, mortgage.totalInterest, { currency: "USD" })).toBe(mortgage.totalPayment);

      // 0-decimal currency (VND) & 3-decimal currency (KWD) & custom 6-decimal token
      const vndLoan = amortizeLoan("12000000", "0.12", 12, { currency: "VND" });
      expect(vndLoan.schedule[11]!.balance).toBe("0");
      expect(sumMoney(vndLoan.schedule.map((e) => e.principal), { currency: "VND" })).toBe("12000000");

      const kwdLoan = amortizeLoan("1000.000", "0.05", 6, { currency: "KWD" });
      expect(kwdLoan.schedule[5]!.balance).toBe("0.000");
      expect(sumMoney(kwdLoan.schedule.map((e) => e.principal), { currency: "KWD" })).toBe("1000.000");

      // Compound interest parity across integer-exponent & fractional-exponent cases
      const ci = compoundInterest("10000.00", "0.05", 10, { currency: "USD", compoundsPerYear: 12 });
      expect(ci.total).toBe("16470.09");
      expect(ci.interest).toBe("6470.09");

      // Exact integer-rate compound growth (shift >= 0 in decimalToMinorUnits)
      const doubleRate = compoundInterest("100.00", "1", 3, { currency: "USD", compoundsPerYear: 1 });
      expect(doubleRate.total).toBe("800.00");
      expect(doubleRate.interest).toBe("700.00");

      // render() fast-path boundaries for digits === 2 and digits === 0 vs negative & huge BigInt
      expect(fromMinorUnits(0n, { currency: "USD" })).toBe("0.00");
      expect(fromMinorUnits(5n, { currency: "USD" })).toBe("0.05");
      expect(fromMinorUnits(99n, { currency: "USD" })).toBe("0.99");
      expect(fromMinorUnits(100n, { currency: "USD" })).toBe("1.00");
      expect(fromMinorUnits(-105n, { currency: "USD" })).toBe("-1.05");
      expect(fromMinorUnits(9007199254740991n, { currency: "USD" })).toBe("90071992547409.91");
      expect(fromMinorUnits(9007199254740992n, { currency: "USD" })).toBe("90071992547409.92");
      expect(fromMinorUnits(0n, { currency: "JPY" })).toBe("0");
      expect(fromMinorUnits(12345n, { currency: "JPY" })).toBe("12345");
      expect(fromMinorUnits(-12345n, { currency: "JPY" })).toBe("-12345");
    });

    it("handles extreme scientific-notation rates (1e-200000 and 1e200000) in sub-millisecond time without false overflow", () => {
      const t0 = Date.now();
      const tinyLoan = amortizeLoan("100.00", "1e-200000", 12, { currency: "USD" });
      expect(tinyLoan.totalPayment).toBe("100.00");
      expect(tinyLoan.totalInterest).toBe("0.00");
      expect(tinyLoan.schedule[11]!.balance).toBe("0.00");

      const tinyLoanUp = amortizeLoan("100.00", "1e-200000", 3, { currency: "USD", roundingMode: "up" });
      expect(tinyLoanUp.totalInterest).toBe("0.03");
      expect(tinyLoanUp.totalPayment).toBe("100.03");
      expect(tinyLoanUp.schedule[2]!.balance).toBe("0.00");

      const tinyCi = compoundInterest("100.00", "1e-200000", 1, { currency: "USD" });
      expect(tinyCi).toEqual({ principal: "100.00", interest: "0.00", total: "100.00" });

      const tinyCiCeil = compoundInterest("100.00", "1e-200000", 1, { currency: "USD", roundingMode: "ceil" });
      expect(tinyCiCeil).toEqual({ principal: "100.00", interest: "0.01", total: "100.01" });

      expect(() => amortizeLoan("100.00", "1e200000", 12, { currency: "USD" })).toThrow(RangeError);
      expect(() => compoundInterest("100.00", "1e200000", 2, { currency: "USD" })).toThrow(RangeError);
      // All 6 extreme-exponent calls combined must stay fast (no 200k-digit BigInt shift DoS)
      expect(Date.now() - t0).toBeLessThan(100);
    });
  });

  describe("Bounded true-LRU cache for getCurrencyName", () => {
    it("caches localized names, supports LRU promotion, bypasses non-string locales, and ignores invalid locales", () => {
      expect(getCurrencyName("USD", "en-US")).toBe("US Dollar");
      expect(getCurrencyName("usd", "en-US")).toBe("US Dollar");
      expect(getCurrencyName("EUR", ["de-DE", "en-US"])).toBe("Euro");
      expect(() => getCurrencyName("USD", "invalid_locale_tag!!")).toThrow(RangeError);

      const codes = ["USD", "EUR", "GBP", "JPY", "VND", "AUD", "CAD", "CHF", "CNY", "KRW", "INR", "SGD"];
      const locales = ["en-US", "de-DE", "fr-FR", "vi-VN", "ja-JP", "en-GB"];
      for (const locale of locales) {
        for (const code of codes) {
          expect(typeof getCurrencyName(code, locale)).toBe("string");
          // Promote hot entry across >64 eviction waves
          expect(getCurrencyName("USD", "en-US")).toBe("US Dollar");
        }
      }
    });
  });

  describe("Async concurrency & stream defensive branches", () => {
    it("covers createConcurrencyLimiter clear(), sync throw, pre-aborted signal, and argument guards", async () => {
      const limit = createConcurrencyLimiter(1);
      expect(limit.clear()).toBe(0);
      expect(() => limit("not-a-fn" as unknown as () => void)).toThrow(TypeError);
      expect(() => limit(() => 1, null as unknown as { signal?: AbortSignal })).toThrow(TypeError);

      const preAborted = new AbortController();
      preAborted.abort(new Error("already-aborted"));
      await expect(limit(() => 1, { signal: preAborted.signal })).rejects.toThrow("already-aborted");

      // Sync throw releases slot so subsequent work runs immediately
      await expect(
        limit(() => {
          throw new Error("sync-boom");
        }),
      ).rejects.toThrow("sync-boom");
      expect(limit.activeCount).toBe(0);
      expect(await limit(() => "recovered")).toBe("recovered");

      // Queue two tasks behind an active task and clear() with default + custom reason
      let releaseActive!: () => void;
      const activeTask = limit(() => new Promise<string>((resolve) => { releaseActive = () => resolve("done"); }));
      const queuedDefault = limit(() => "q1");
      expect(limit.pendingCount).toBe(1);
      expect(limit.clear()).toBe(1);
      await expect(queuedDefault).rejects.toThrow();

      const queuedCustom = limit(() => "q2");
      expect(limit.clear(new Error("shutdown"))).toBe(1);
      await expect(queuedCustom).rejects.toThrow("shutdown");

      // Abort a queued task while another remains queued
      const ctrl = new AbortController();
      const queuedAborted = limit(() => "aborted", { signal: ctrl.signal });
      const queuedSurvivor = limit(() => "survived");
      ctrl.abort(new Error("user-cancel"));
      await expect(queuedAborted).rejects.toThrow("user-cancel");

      releaseActive();
      expect(await activeTask).toBe("done");
      expect(await queuedSurvivor).toBe("survived");
      expect(limit.activeCount).toBe(0);
      expect(limit.pendingCount).toBe(0);
    });

    it("covers createTokenBucket tryAcquire failure, abort cleanup, and mapAsyncIterable sync-iterable completion", async () => {
      const bucket = createTokenBucket({ capacity: 2, refillTokens: 1, refillIntervalMs: 50 });
      expect(bucket.tryAcquire(2)).toBe(true);
      expect(bucket.tryAcquire(1)).toBe(false);

      const c1 = new AbortController();
      const p1 = bucket(() => "a", { cost: 2, signal: c1.signal });
      const c2 = new AbortController();
      const p2 = bucket(() => "b", { cost: 1, signal: c2.signal });
      // Aborting first queued waiter while second remains reschedules timer cleanly
      c1.abort(new Error("cancel-1"));
      await expect(p1).rejects.toThrow("cancel-1");
      // Aborting last queued waiter clears timer and resets queue cleanly
      c2.abort(new Error("cancel-2"));
      await expect(p2).rejects.toThrow("cancel-2");
      expect(bucket.pendingCount).toBe(0);

      // Sync iterable + unordered mode + early break on mapAsyncIterable
      const seen: number[] = [];
      for await (const val of mapAsyncIterable([1, 2, 3, 4], async (n) => n * 10, { concurrency: 2, ordered: false })) {
        seen.push(val);
        if (seen.length === 2) break;
      }
      expect(seen).toHaveLength(2);
    });
  });
});
