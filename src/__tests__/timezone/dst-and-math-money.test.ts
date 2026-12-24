import DecimalOracle from "decimal.js";
import { runInNewContext } from "node:vm";
import { hasErrorCode, maxBig, minBig, sign, sqrt } from "../../modules/math";
import { formatMoney, roundMoney } from "../../modules/money";
import { utcToZonedParts, zonedTimeToUtc } from "../../modules/timezone";

describe("v0.7.0 DST-safe timezone conversions", () => {
  test("utcToZonedParts extracts exact parts, milliseconds and offset including historical years", () => {
    expect(utcToZonedParts("2026-01-15T17:30:05.250Z", "Asia/Ho_Chi_Minh")).toEqual({
      year: 2026,
      month: 1,
      day: 16,
      hour: 0,
      minute: 30,
      second: 5,
      millisecond: 250,
      offsetSeconds: 25200,
      timeZone: "Asia/Ho_Chi_Minh",
    });

    // Pre-1970 negative timestamp preserves positive millisecond (0..999)
    expect(utcToZonedParts(new Date(-1), "UTC")).toEqual({
      year: 1969,
      month: 12,
      day: 31,
      hour: 23,
      minute: 59,
      second: 59,
      millisecond: 999,
      offsetSeconds: 0,
      timeZone: "UTC",
    });

    // Historical year < 100
    const historic = new Date(0);
    historic.setUTCFullYear(50, 5, 15);
    historic.setUTCHours(12, 0, 0, 123);
    expect(utcToZonedParts(historic, "UTC")).toEqual({
      year: 50,
      month: 6,
      day: 15,
      hour: 12,
      minute: 0,
      second: 0,
      millisecond: 123,
      offsetSeconds: 0,
      timeZone: "UTC",
    });
  });

  test("zonedTimeToUtc round-trips regular wall times from string and object inputs", () => {
    expect(zonedTimeToUtc("2026-01-16T00:30:05.25", "Asia/Ho_Chi_Minh").toISOString()).toBe("2026-01-15T17:30:05.250Z");
    expect(zonedTimeToUtc("2026-01-16 00:30", "Asia/Ho_Chi_Minh").toISOString()).toBe("2026-01-15T17:30:00.000Z");
    expect(zonedTimeToUtc("2026-01-16", "Asia/Ho_Chi_Minh").toISOString()).toBe("2026-01-15T17:00:00.000Z");
    expect(
      zonedTimeToUtc({ year: 2026, month: 1, day: 16, hour: 0, minute: 30, second: 5, millisecond: 250 }, "Asia/Ho_Chi_Minh").toISOString(),
    ).toBe("2026-01-15T17:30:05.250Z");

    // Historical year 0050
    expect(zonedTimeToUtc({ year: 50, month: 6, day: 15, hour: 12 }, "UTC").toISOString()).toBe("0050-06-15T12:00:00.000Z");
  });

  test("zonedTimeToUtc resolves DST fall-back fold across all disambiguation modes", () => {
    // America/New_York: 2026-11-01 01:30 occurs twice: EDT (-04:00 -> 05:30Z) and EST (-05:00 -> 06:30Z)
    const wall = "2026-11-01T01:30:00";
    expect(zonedTimeToUtc(wall, "America/New_York").toISOString()).toBe("2026-11-01T05:30:00.000Z");
    expect(zonedTimeToUtc(wall, "America/New_York", { disambiguation: "compatible" }).toISOString()).toBe("2026-11-01T05:30:00.000Z");
    expect(zonedTimeToUtc(wall, "America/New_York", { disambiguation: "earlier" }).toISOString()).toBe("2026-11-01T05:30:00.000Z");
    expect(zonedTimeToUtc(wall, "America/New_York", { disambiguation: "later" }).toISOString()).toBe("2026-11-01T06:30:00.000Z");
    try {
      zonedTimeToUtc(wall, "America/New_York", { disambiguation: "reject" });
      throw new Error("Expected ambiguous time rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(RangeError);
      expect(hasErrorCode(error, "ERR_AMBIGUOUS_TIME")).toBe(true);
    }
  });

  test("zonedTimeToUtc resolves DST spring-forward gap across all disambiguation modes including 30-min DST", () => {
    // America/New_York: 2026-03-08 clocks jump 02:00 EST -> 03:00 EDT
    // 02:30 does not exist: compatible/later -> 03:30 EDT (07:30Z), earlier -> 01:30 EST (06:30Z)
    const wall = "2026-03-08T02:30:00";
    expect(zonedTimeToUtc(wall, "America/New_York").toISOString()).toBe("2026-03-08T07:30:00.000Z");
    expect(zonedTimeToUtc(wall, "America/New_York", { disambiguation: "compatible" }).toISOString()).toBe("2026-03-08T07:30:00.000Z");
    expect(zonedTimeToUtc(wall, "America/New_York", { disambiguation: "later" }).toISOString()).toBe("2026-03-08T07:30:00.000Z");
    expect(zonedTimeToUtc(wall, "America/New_York", { disambiguation: "earlier" }).toISOString()).toBe("2026-03-08T06:30:00.000Z");
    try {
      zonedTimeToUtc(wall, "America/New_York", { disambiguation: "reject" });
      throw new Error("Expected nonexistent time rejection");
    } catch (error) {
      expect(error).toBeInstanceOf(RangeError);
      expect(hasErrorCode(error, "ERR_NONEXISTENT_TIME")).toBe(true);
    }

    // Australia/Lord_Howe: 30-minute DST shift (+10:30 -> +11:00 on 2026-10-04 02:00)
    const lordHoweGap = "2026-10-04T02:15:00";
    const resolved = zonedTimeToUtc(lordHoweGap, "Australia/Lord_Howe", { disambiguation: "compatible" });
    expect(utcToZonedParts(resolved, "Australia/Lord_Howe")).toMatchObject({
      year: 2026,
      month: 10,
      day: 4,
      hour: 2,
      minute: 45,
      offsetSeconds: 39600,
    });
  });

  test("zonedTimeToUtc validates wall-clock input, rejects offset strings and invalid zones", () => {
    expect(() => zonedTimeToUtc("2026-01-15T12:00:00Z", "UTC")).toThrow(RangeError);
    expect(() => zonedTimeToUtc("2026-01-15T12:00:00+07:00", "UTC")).toThrow(RangeError);
    expect(() => zonedTimeToUtc("2026-02-29T12:00:00", "UTC")).toThrow(RangeError);
    expect(() => zonedTimeToUtc(new Date() as unknown as string, "UTC")).toThrow(TypeError);
    expect(() => zonedTimeToUtc("2026-01-15", "Invalid/Zone")).toThrow(RangeError);
    expect(() => zonedTimeToUtc("2026-01-15", "UTC", { disambiguation: "bad" as "compatible" })).toThrow(RangeError);
  });
});

describe("v0.7.0 exact math (sqrt, sign, minBig, maxBig) vs decimal.js oracle", () => {
  test("sqrt matches decimal.js oracle across exact squares, irrationals, exponents and precisions", () => {
    expect(sqrt(0)).toBe(0);
    expect(sqrt(-0)).toBe(0);
    expect(sqrt(0n)).toBe("0");
    expect(sqrt("0.00")).toBe("0");
    expect(sqrt(9)).toBe(3);
    expect(sqrt(2)).toBe(Math.sqrt(2));
    expect(sqrt(9n)).toBe("3");

    const samples = [
      "1",
      "2",
      "3",
      "4",
      "5",
      "6",
      "10",
      "99.99",
      "0.0001",
      "0.0000000002",
      "123456789012345678901234567890",
      "1e200",
      "1e-200",
      "999999999999999999999999999999999999999999999999",
    ];
    for (const precision of [1, 2, 5, 10, 40, 80]) {
      const Oracle = DecimalOracle.clone({ precision, rounding: DecimalOracle.ROUND_HALF_UP });
      for (const value of samples) {
        const expected = new Oracle(value).sqrt().toFixed();
        expect(sqrt(value, { precision })).toBe(expected);
      }
    }

    try {
      sqrt(-1);
      throw new Error("Expected negative sqrt to throw");
    } catch (error) {
      expect(hasErrorCode(error, "ERR_OUT_OF_RANGE")).toBe(true);
    }
    expect(() => sqrt("-0.0001")).toThrow(RangeError);
    expect(() => sqrt(NaN)).toThrow(TypeError);
  });

  test("sign, minBig and maxBig preserve exact decimal semantics", () => {
    expect(sign(-10)).toBe(-1);
    expect(sign("-0.000000000000000000000001")).toBe(-1);
    expect(sign(-(10n ** 50n))).toBe(-1);
    expect(sign(0)).toBe(0);
    expect(sign(-0)).toBe(0);
    expect(sign(0n)).toBe(0);
    expect(sign("-0.00")).toBe(0);
    expect(sign(10n ** 50n)).toBe(1);
    expect(sign("0.000000000000000000000001")).toBe(1);
    expect(() => sign(Infinity)).toThrow(TypeError);

    expect(minBig([])).toBeUndefined();
    expect(maxBig([])).toBeUndefined();
    expect(minBig([10, "9.99999999999999999999", 10n, "-1e30"])).toBe("-1000000000000000000000000000000");
    expect(maxBig(["100000000000000000000000000000", 10n ** 30n, "1000000000000000000000000000001"])).toBe(
      "1000000000000000000000000000001",
    );
    expect(() => minBig(Array(2) as number[])).toThrow(TypeError);
    expect(() => maxBig("bad" as unknown as number[])).toThrow(TypeError);
  });
});

describe("v0.7.0 money (roundMoney, formatMoney) and unified hasErrorCode", () => {
  test("roundMoney and formatMoney enforce strict currency precision", () => {
    expect(roundMoney("1.005", { currency: "USD", roundingMode: "half-even" })).toBe("1.00");
    expect(roundMoney("1.005", { currency: "USD", roundingMode: "half-up" })).toBe("1.01");
    expect(roundMoney("1234.6", { currency: "VND", roundingMode: "half-up" })).toBe("1235");
    expect(() => roundMoney("1.00", { currency: "USD" } as unknown as { currency: string; roundingMode: "half-even" })).toThrow(RangeError);

    expect(formatMoney("1234.50", { currency: "USD", locale: "en-US" })).toBe("$1,234.50");
    expect(formatMoney("12345678901234567890.12", { currency: "USD", locale: "en-US" })).toBe("$12,345,678,901,234,567,890.12");
    expect(formatMoney("1.005", { currency: "USD", locale: "en-US", roundingMode: "half-up" })).toBe("$1.01");
    expect(formatMoney("1234.50", { currency: "USD", locale: "en-US", useGrouping: false, currencyDisplay: "code" })).toContain("1234.50");
    expect(() => formatMoney("1.005", { currency: "USD", locale: "en-US" })).toThrow(RangeError);
    expect(() => formatMoney("10", { currency: "ZZZ" })).toThrow(RangeError);
  });

  test("hasErrorCode works across realms and handles non-errors safely", () => {
    const vmError: unknown = runInNewContext('Object.assign(new RangeError("boom"), { code: "ERR_OVERFLOW" })');
    expect(hasErrorCode(vmError)).toBe(true);
    expect(hasErrorCode(vmError, "ERR_OVERFLOW")).toBe(true);
    expect(hasErrorCode(vmError, "ERR_UNDERFLOW")).toBe(false);
    expect(hasErrorCode(new Error("no code"))).toBe(false);
    expect(hasErrorCode({ code: "" })).toBe(false);
    expect(hasErrorCode(null)).toBe(false);
    expect(hasErrorCode("ERR_OVERFLOW")).toBe(false);
    const throwingGetter = Object.defineProperty({}, "code", { get() { throw new Error("trap"); } });
    expect(hasErrorCode(throwingGetter)).toBe(false);
  });
});
