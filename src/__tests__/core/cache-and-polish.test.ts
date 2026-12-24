import { getCurrencyName } from "../../modules/formatter/currency";
import { maxBig, minBig } from "../../modules/math/aggregate";
import { formatMoney, roundMoney } from "../../modules/money";
import { deepEqual } from "../../modules/object";
import { isTimeZone, zonedTimeToUtc } from "../../modules/timezone";
import { getDisplayNames } from "../../utils/intl-cache";
import { getOffsetFormatter } from "../../utils/zone";

describe("v0.7.1 polish, cache bounds and edge-case coverage", () => {
  test("getOffsetFormatter normalizes case and enforces bounded LRU size", () => {
    const a = getOffsetFormatter("America/New_York");
    const b = getOffsetFormatter("america/new_york");
    const c = getOffsetFormatter("AMERICA/NEW_YORK");
    expect(a).toBe(b);
    expect(b).toBe(c);

    // Flood with >64 valid IANA timezones to confirm LRU eviction never breaks lookups
    const zones = [
      "UTC", "Etc/GMT+1", "Etc/GMT+2", "Etc/GMT+3", "Etc/GMT+4", "Etc/GMT+5", "Etc/GMT+6", "Etc/GMT+7", "Etc/GMT+8", "Etc/GMT+9",
      "Etc/GMT+10", "Etc/GMT+11", "Etc/GMT+12", "Etc/GMT-1", "Etc/GMT-2", "Etc/GMT-3", "Etc/GMT-4", "Etc/GMT-5", "Etc/GMT-6", "Etc/GMT-7",
      "Etc/GMT-8", "Etc/GMT-9", "Etc/GMT-10", "Etc/GMT-11", "Etc/GMT-12", "Etc/GMT-13", "Etc/GMT-14",
      "Africa/Cairo", "Africa/Johannesburg", "Africa/Lagos", "Africa/Nairobi",
      "America/Anchorage", "America/Argentina/Buenos_Aires", "America/Bogota", "America/Chicago", "America/Denver",
      "America/Halifax", "America/Lima", "America/Los_Angeles", "America/Mexico_City", "America/Phoenix", "America/Santiago",
      "America/Sao_Paulo", "America/Toronto", "America/Vancouver",
      "Asia/Bangkok", "Asia/Colombo", "Asia/Dhaka", "Asia/Dubai", "Asia/Ho_Chi_Minh", "Asia/Hong_Kong", "Asia/Jakarta",
      "Asia/Karachi", "Asia/Kathmandu", "Asia/Kolkata", "Asia/Manila", "Asia/Seoul", "Asia/Shanghai", "Asia/Singapore",
      "Asia/Taipei", "Asia/Tehran", "Asia/Tokyo",
      "Australia/Adelaide", "Australia/Brisbane", "Australia/Darwin", "Australia/Lord_Howe", "Australia/Melbourne", "Australia/Perth", "Australia/Sydney",
      "Europe/Amsterdam", "Europe/Athens", "Europe/Berlin", "Europe/Dublin", "Europe/Istanbul", "Europe/London", "Europe/Madrid", "Europe/Paris",
    ];
    for (const tz of zones) {
      expect(isTimeZone(tz)).toBe(true);
      getOffsetFormatter(tz); // isTimeZone answers fixed offsets without a formatter
    }
    // Original zone was evicted after >64 distinct entries, so constructing again returns a fresh instance
    const afterEvict = getOffsetFormatter("America/New_York");
    expect(afterEvict).not.toBe(a);
  });

  test("getCurrencyName reuses bounded Intl.DisplayNames cache", () => {
    const d1 = getDisplayNames("en-US", { type: "currency" });
    const d2 = getDisplayNames("en-US", { type: "currency" });
    expect(d1).toBe(d2);
    expect(getCurrencyName("USD", "en-US")).toBe("US Dollar");
    expect(getCurrencyName("VND", "en-US")).toContain("Vietnamese");
  });

  test("deepEqual treats Invalid Date pairs consistently with NaN equality", () => {
    expect(deepEqual(new Date(NaN), new Date(NaN))).toBe(true);
    expect(deepEqual(new Date(NaN), new Date(0))).toBe(false);
    expect(deepEqual({ a: new Date(NaN) }, { a: new Date("not-a-date") })).toBe(true);
  });

  test("branch coverage for timezone, money and aggregate option validation", () => {
    expect(() => zonedTimeToUtc({ year: 2026.5, month: 1, day: 1 }, "UTC")).toThrow(TypeError);
    expect(() => zonedTimeToUtc({ year: 2026, month: 13, day: 1 }, "UTC")).toThrow(RangeError);
    expect(() => zonedTimeToUtc("2026-01-15", "UTC", null as unknown as Record<string, never>)).toThrow(TypeError);
    expect(() => roundMoney("1.00", null as unknown as { currency: string; roundingMode: "half-even" })).toThrow(TypeError);
    expect(() => formatMoney("1.00", null as unknown as { currency: string })).toThrow(TypeError);
    expect(formatMoney("-10.00", { currency: "USD", locale: "en-US", currencySign: "accounting" })).toContain("10.00");
    expect(() => maxBig(Array(2) as number[])).toThrow(TypeError);
    expect(() => minBig([1, undefined as unknown as number])).toThrow(TypeError);
    expect(() => maxBig([1, undefined as unknown as number])).toThrow(TypeError);
  });
});
