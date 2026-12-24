import { runInNewContext } from "node:vm";
import {
  addBusinessDays,
  addCalendarYears,
  createConcurrencyLimiter,
  createMoneyHelper,
  createRateLimiter,
  getErrorArgument,
  getErrorCode,
  hasErrorCode,
  isAbortError,
  isNegativeMoney,
  isPositiveMoney,
  NumericRangeError,
  parseLocalizedCurrency,
  safeJsonStringify,
  subCalendarMonths,
  subCalendarYears,
  toCalendarDateInTimeZone,
} from "../../index";
import * as textEntry from "../../entries/text";
import * as errorsEntry from "../../entries/errors";
import * as dateEntry from "../../entries/date";
import * as securityEntry from "../../entries/security";
import * as asyncEntry from "../../entries/async";
import * as normalizationEntry from "../../entries/normalization";
import * as runtimeEntry from "../../modules/runtime";

describe("v0.10.0 features and subpath parity", () => {
  describe("Pillar 1: Subpath exports parity", () => {
    it("exposes expected domain exports from new and synced entry barrels", () => {
      expect(textEntry.slugify("Đặng Văn Lâm")).toBe("dang-van-lam");
      expect(textEntry.strip("  hi  ")).toBe("hi");
      expect(textEntry.camelCase("hello world")).toBe("helloWorld");

      expect(errorsEntry.getErrorCode(new errorsEntry.NumericRangeError("ERR_OVERFLOW", "overflow"))).toBe("ERR_OVERFLOW");
      expect(errorsEntry.trySync(() => 42)).toEqual({ ok: true, value: 42 });
      expect(errorsEntry.serializeError(new TypeError("bad")).name).toBe("TypeError");

      expect(typeof runtimeEntry.isNode).toBe("function");
      expect(runtimeEntry.isNode()).toBe(true);

      expect(dateEntry.isValidDate(new Date())).toBe(true);
      expect(dateEntry.formatDate("2026-01-15", "yyyy-MM-dd")).toBe("2026-01-15");
      expect(typeof dateEntry.formatRelativeTime).toBe("function");
      expect(dateEntry.hasErrorCode(new NumericRangeError("ERR_OUT_OF_RANGE", "x"), "ERR_OUT_OF_RANGE")).toBe(true);

      expect(securityEntry.safeJsonStringify({ a: 1 })).toEqual({ ok: true, value: '{"a":1}' });
      expect(securityEntry.buildQueryString({ a: "1" })).toBe("a=1");
      expect(securityEntry.parseQueryString("a=1")).toEqual({ a: "1" });

      expect(typeof asyncEntry.tryAsync).toBe("function");
      expect(typeof asyncEntry.getErrorCode).toBe("function");

      expect(normalizationEntry.toNumber("42")).toBe(42);
      expect(normalizationEntry.toBoolean("true")).toBe(true);
      expect(normalizationEntry.toArray("x")).toEqual(["x"]);
      expect(normalizationEntry.toString({ a: 1 })).toBe('{"a":1}');
    });
  });

  describe("Pillar 2: Civil date & timezone bridges", () => {
    it("converts UTC instants to YYYY-MM-DD in an IANA time zone", () => {
      expect(toCalendarDateInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh")).toBe("2026-01-16");
      expect(toCalendarDateInTimeZone("2026-01-15T16:59:59.999Z", "Asia/Ho_Chi_Minh")).toBe("2026-01-15");
      expect(toCalendarDateInTimeZone("2026-03-08T06:30:00Z", "America/New_York")).toBe("2026-03-08");
      expect(toCalendarDateInTimeZone("0000-01-01T12:00:00Z", "UTC")).toBe("0000-01-01");
      expect(toCalendarDateInTimeZone("0050-06-15T12:00:00Z", "UTC")).toBe("0050-06-15");
      expect(toCalendarDateInTimeZone("9999-12-31T12:00:00Z", "UTC")).toBe("9999-12-31");

      // Direct bridge into business calendar
      const vnDate = toCalendarDateInTimeZone("2026-12-24T10:00:00Z", "Asia/Ho_Chi_Minh");
      expect(addBusinessDays(vnDate, 1, { holidays: ["2026-12-25"] })).toBe("2026-12-28");

      // BCE dates outside 0000..9999 reject cleanly
      let outOfRange: unknown;
      try {
        toCalendarDateInTimeZone("-000001-06-15T12:00:00Z", "UTC");
      } catch (error) {
        outOfRange = error;
      }
      expect(outOfRange).toBeInstanceOf(RangeError);
      expect(hasErrorCode(outOfRange, "ERR_OUT_OF_RANGE")).toBe(true);
    });

    it("supports subCalendarMonths, addCalendarYears and subCalendarYears with clamping", () => {
      expect(subCalendarMonths("2026-03-31", 1)).toBe("2026-02-28");
      expect(subCalendarMonths("2024-03-31", 1)).toBe("2024-02-29");
      expect(subCalendarMonths("2026-01-15", -2)).toBe("2026-03-15");

      expect(addCalendarYears("2024-02-29", 1)).toBe("2025-02-28");
      expect(addCalendarYears("2024-02-29", 4)).toBe("2028-02-29");
      expect(addCalendarYears("2024-02-29", -1)).toBe("2023-02-28");
      expect(addCalendarYears("0000-01-01", 9999)).toBe("9999-01-01");

      expect(subCalendarYears("2024-02-29", 1)).toBe("2023-02-28");
      expect(subCalendarYears("2024-02-29", 4)).toBe("2020-02-29");
      expect(subCalendarYears("2025-01-01", -1)).toBe("2026-01-01");

      // Bounds & validation
      for (const fn of [subCalendarMonths, addCalendarYears, subCalendarYears]) {
        expect(() => fn("2026-01-01", 1.5)).toThrow(RangeError);
        expect(() => fn("2026-01-01", Number.MIN_SAFE_INTEGER)).toThrow(RangeError);
      }
      expect(() => addCalendarYears("9999-01-01", 1)).toThrow(RangeError);
      expect(() => subCalendarYears("0000-01-01", 1)).toThrow(RangeError);
    });
  });

  describe("Pillar 3: Money predicates & custom currency locale parsing", () => {
    it("evaluates isPositiveMoney and isNegativeMoney across standard and custom currencies", () => {
      const usd = { currency: "USD" };
      expect(isPositiveMoney("0.01", usd)).toBe(true);
      expect(isPositiveMoney("0.00", usd)).toBe(false);
      expect(isPositiveMoney("-0.01", usd)).toBe(false);

      expect(isNegativeMoney("-0.01", usd)).toBe(true);
      expect(isNegativeMoney("-0.00", usd)).toBe(false);
      expect(isNegativeMoney("0.01", usd)).toBe(false);

      const pts = createMoneyHelper({ currency: "PTS", fractionDigits: 3 });
      expect(pts.isPositive("0.001")).toBe(true);
      expect(pts.isPositive("0.000")).toBe(false);
      expect(pts.isNegative("-0.001")).toBe(true);
      expect(pts.isNegative("0.000")).toBe(false);

      // Still enforces excess-precision guard
      expect(() => isPositiveMoney("0.001", usd)).toThrow(RangeError);
      expect(isPositiveMoney("0.006", { currency: "USD", roundingMode: "half-up" })).toBe(true);
    });

    it("supports allowCustomCurrency in parseLocalizedCurrency while preserving strict defaults", () => {
      // Default rejects custom currency
      expect(() => parseLocalizedCurrency("PTS\u00a01,234.56", { locale: "en-US", currency: "PTS" })).toThrow(RangeError);

      // Opt-in accepts valid 3-letter custom currency codes
      expect(
        parseLocalizedCurrency("PTS\u00a01,234.56", {
          locale: "en-US",
          currency: "PTS",
          allowCustomCurrency: true,
        }),
      ).toBe("1234.56");
      expect(
        parseLocalizedCurrency("-PTS\u00a01,234.56", {
          locale: "en-US",
          currency: "PTS",
          allowCustomCurrency: true,
        }),
      ).toBe("-1234.56");
      expect(
        parseLocalizedCurrency("1.234,56\u00a0PTS", {
          locale: "de-DE",
          currency: "PTS",
          allowCustomCurrency: true,
        }),
      ).toBe("1234.56");

      // Rejects invalid code syntax even when allowCustomCurrency is true
      let badCode: unknown;
      try {
        parseLocalizedCurrency("USDT 10", { locale: "en-US", currency: "USDT", allowCustomCurrency: true });
      } catch (error) {
        badCode = error;
      }
      expect(badCode).toBeInstanceOf(RangeError);
      expect(hasErrorCode(badCode, "ERR_INVALID_ARG_VALUE")).toBe(true);

      // Rejects non-boolean allowCustomCurrency and null options
      let badFlag: unknown;
      try {
        parseLocalizedCurrency("$10", { locale: "en-US", currency: "USD", allowCustomCurrency: "yes" as never });
      } catch (error) {
        badFlag = error;
      }
      expect(badFlag).toBeInstanceOf(TypeError);
      expect(hasErrorCode(badFlag, "ERR_INVALID_ARG_TYPE")).toBe(true);
      expect(getErrorArgument(badFlag)).toBe("options.allowCustomCurrency");

      let nullOpt: unknown;
      try {
        parseLocalizedCurrency("$10", null as never);
      } catch (error) {
        nullOpt = error;
      }
      expect(nullOpt).toBeInstanceOf(TypeError);
      expect(hasErrorCode(nullOpt, "ERR_INVALID_ARG_TYPE")).toBe(true);
      expect(getErrorArgument(nullOpt)).toBe("options");
    });
  });

  describe("Pillar 4: Async limiter graceful shutdown (.clear)", () => {
    it("clears queued tasks on ConcurrencyLimiter without interrupting active work", async () => {
      const limit = createConcurrencyLimiter(1);
      expect(limit.clear()).toBe(0);

      let releaseFirst!: () => void;
      const first = limit(() => new Promise<string>((resolve) => { releaseFirst = () => resolve("first"); }));
      const second = limit(() => "second").catch((e: unknown) => e);
      const third = limit(() => "third").catch((e: unknown) => e);

      expect(limit.activeCount).toBe(1);
      expect(limit.pendingCount).toBe(2);

      const cleared = limit.clear();
      expect(cleared).toBe(2);
      expect(limit.pendingCount).toBe(0);
      expect(limit.activeCount).toBe(1);

      const [err2, err3] = await Promise.all([second, third]);
      expect(isAbortError(err2)).toBe(true);
      expect(isAbortError(err3)).toBe(true);

      releaseFirst();
      await expect(first).resolves.toBe("first");

      // Limiter remains usable after clear()
      await expect(limit(() => "after-clear")).resolves.toBe("after-clear");

      // Custom reason is forwarded directly
      let releaseHold!: () => void;
      const hold = limit(() => new Promise<void>((r) => { releaseHold = r; }));
      const customPending = limit(() => "never").catch((e: unknown) => e);
      const shutdown = new Error("shutting down");
      expect(limit.clear(shutdown)).toBe(1);
      expect(await customPending).toBe(shutdown);
      releaseHold();
      await hold;
    });

    it("clears queued tasks and timers on RateLimiter while preserving window usage", async () => {
      const limiter = createRateLimiter({ limit: 1, windowMs: 10_000 });
      expect(limiter.clear()).toBe(0);

      await expect(limiter(() => "ok")).resolves.toBe("ok");
      expect(limiter.remainingCount).toBe(0);

      const q1 = limiter(() => "q1").catch((e: unknown) => e);
      const q2 = limiter(() => "q2").catch((e: unknown) => e);
      expect(limiter.pendingCount).toBe(2);

      const customReason = new Error("drain");
      expect(limiter.clear(customReason)).toBe(2);
      expect(limiter.pendingCount).toBe(0);
      // Window usage is preserved (cannot bypass rate limit by calling clear)
      expect(limiter.remainingCount).toBe(0);

      expect(await q1).toBe(customReason);
      expect(await q2).toBe(customReason);

      // Default clear() rejects with AbortError
      const q3 = limiter(() => "q3").catch((e: unknown) => e);
      expect(limiter.clear()).toBe(1);
      expect(isAbortError(await q3)).toBe(true);
    });
  });

  describe("Pillar 5: getErrorCode & safeJsonStringify options", () => {
    it("reads error codes safely across realms and hostile objects", () => {
      expect(getErrorCode(new NumericRangeError("ERR_DIVISION_BY_ZERO", "Division by zero"))).toBe("ERR_DIVISION_BY_ZERO");
      expect(getErrorCode(new Error("plain"))).toBeUndefined();
      expect(getErrorCode(null)).toBeUndefined();
      expect(getErrorCode("ERR_OVERFLOW")).toBeUndefined();
      expect(getErrorCode({ code: "" })).toBeUndefined();
      expect(getErrorCode({ code: 123 })).toBeUndefined();

      const hostile = {
        get code(): string {
          throw new Error("getter exploded");
        },
      };
      expect(getErrorCode(hostile)).toBeUndefined();

      const foreign = runInNewContext('Object.assign(new Error("vm"), { code: "ERR_VM" })');
      expect(getErrorCode(foreign)).toBe("ERR_VM");
    });

    it("supports space and maxBytes options in safeJsonStringify", () => {
      expect(safeJsonStringify({ a: 1 }, { space: 2 })).toEqual({ ok: true, value: '{\n  "a": 1\n}' });
      expect(safeJsonStringify({ a: 1 }, { space: "\t" })).toEqual({ ok: true, value: '{\n\t"a": 1\n}' });
      expect(safeJsonStringify(undefined, { maxBytes: 1 })).toEqual({ ok: true, value: undefined });

      // Multibyte UTF-8 length check ("é" is 2 bytes, quotes are 2 -> 4 bytes total)
      expect(safeJsonStringify("é", { maxBytes: 4 })).toEqual({ ok: true, value: '"é"' });
      const tooLarge = safeJsonStringify("é", { maxBytes: 3 });
      expect(tooLarge.ok).toBe(false);
      if (!tooLarge.ok) {
        expect(tooLarge.error).toBeInstanceOf(RangeError);
        expect(hasErrorCode(tooLarge.error, "ERR_OUT_OF_RANGE")).toBe(true);
      }

      // Eager option validation
      for (const bad of [null, [], "bad"]) {
        let caught: unknown;
        try {
          safeJsonStringify({}, bad as never);
        } catch (error) {
          caught = error;
        }
        expect(caught).toBeInstanceOf(TypeError);
        expect(hasErrorCode(caught, "ERR_INVALID_ARG_TYPE")).toBe(true);
        expect(getErrorArgument(caught)).toBe("options");
      }
      expect(() => safeJsonStringify({}, { space: NaN })).toThrow(TypeError);
      expect(() => safeJsonStringify({}, { maxBytes: 0 })).toThrow(RangeError);
      expect(() => safeJsonStringify({}, { maxBytes: 1.5 })).toThrow(RangeError);
    });
  });
});
