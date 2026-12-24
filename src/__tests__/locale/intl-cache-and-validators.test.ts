import { format as oracleFormat } from "date-fns";
import {
  formatCurrency, formatDate, formatInTimeZone, getCurrencySymbol, fromMinorUnits, getTimeZoneName, isEmail, isTimeZone, isUrl, isUuid,
  toMinorUnits,
} from "../../index";
import { getDateTimeFormat, getNumberFormat } from "../../utils/intl-cache";

describe("v0.5.5 Intl formatter reuse", () => {
  const instant = new Date(Date.UTC(2024, 2, 10, 7, 30, 0));

  test("reuses one instance for equal locale and options, and separates different ones", () => {
    const a = getDateTimeFormat("en-US", { timeZone: "UTC", month: "long" });
    expect(getDateTimeFormat("en-US", { timeZone: "UTC", month: "long" })).toBe(a);
    expect(getDateTimeFormat("de-DE", { timeZone: "UTC", month: "long" })).not.toBe(a);
    expect(getDateTimeFormat("en-US", { timeZone: "UTC", month: "short" })).not.toBe(a);
    const n = getNumberFormat("en-US", { style: "percent" });
    expect(getNumberFormat("en-US", { style: "percent" })).toBe(n);
  });

  test("does not cache Intl.Locale objects and never caches a failed construction", () => {
    const locale = new Intl.Locale("fr-FR");
    expect(getDateTimeFormat(locale, { timeZone: "UTC" })).not.toBe(getDateTimeFormat(locale, { timeZone: "UTC" }));
    expect(() => getDateTimeFormat("en-US", { timeZone: "Not/AZone" })).toThrow(RangeError);
    expect(() => getDateTimeFormat("en-US", { timeZone: "Not/AZone" })).toThrow(RangeError);
  });

  test("stays bounded under many distinct option sets and keeps results correct", () => {
    for (let i = 0; i < 300; i += 1) {
      const text = getNumberFormat("en-US", { minimumFractionDigits: i % 10, maximumFractionDigits: 10 + (i % 5) }).format(1);
      expect(text).toBe(1 .toFixed(i % 10));
    }
  });

  test("timezone helpers give the same answers on repeated calls", () => {
    const first = formatInTimeZone(instant, "America/New_York", "en-US", { timeStyle: "short", dateStyle: "short" });
    expect(formatInTimeZone(instant, "America/New_York", "en-US", { timeStyle: "short", dateStyle: "short" })).toBe(first);
    expect(first).toBe("3/10/24, 3:30 AM");
    expect(getTimeZoneName(instant, "America/New_York", "en-US", "short")).toBe("EDT");
    expect(getTimeZoneName(instant, "America/New_York", "en-US", "short")).toBe("EDT");
    expect(getTimeZoneName(instant, "America/New_York", "en-US", "long")).toBe("Eastern Daylight Time");
  });

  test("isTimeZone keeps its contract", () => {
    expect(isTimeZone("Asia/Ho_Chi_Minh")).toBe(true);
    expect(isTimeZone("asia/ho_chi_minh")).toBe(true);
    expect(isTimeZone("Nope/Zone")).toBe(false);
    expect(isTimeZone("Nope/Zone")).toBe(false);
    expect(isTimeZone(undefined)).toBe(false);
    expect(isTimeZone(7)).toBe(false);
  });

  test("localized date names match date-fns English output across calls", () => {
    const date = new Date(2024, 1, 29, 13, 45, 12);
    for (let i = 0; i < 3; i += 1) expect(formatDate(date, "EEEE, MMMM do yyyy")).toBe(oracleFormat(date, "EEEE, MMMM do yyyy"));
    expect(formatDate(date, "EEEE", { locale: "de-DE" })).toBe("Donnerstag");
    expect(formatDate(date, "EEEE", { locale: "de-DE" })).toBe("Donnerstag");
  });

  test("currency helpers stay exact with cached scale and symbol", () => {
    expect(getCurrencySymbol("USD")).toBe("$");
    expect(getCurrencySymbol("USD")).toBe("$");
    expect(getCurrencySymbol("USD", "en-US", "narrowSymbol")).toBe("$");
    expect(formatCurrency("1234.5", "JPY", "en-US").replace(/\u00a5|\uffe5/, "¥")).toBe("¥1,235");
    expect(toMinorUnits("1.005", { currency: "USD", roundingMode: "half-up" })).toBe(101n);
    expect(toMinorUnits("1.005", { currency: "USD", roundingMode: "half-up" })).toBe(101n);
    expect(toMinorUnits("1234.5", { currency: "JPY", roundingMode: "half-even" })).toBe(1234n);
    expect(fromMinorUnits(1234n, { currency: "USD" })).toBe("12.34");
    expect(() => toMinorUnits("1", { currency: "ZZZ" })).toThrow(RangeError);
  });
});

describe("v0.5.5 validator regression: bounded time on hostile input", () => {
  const budgetMs = 1500;
  const timed = (fn: () => unknown) => { const t = Date.now(); fn(); return Date.now() - t; };

  test.each([
    ["isEmail", (s: string) => isEmail(s), "a".repeat(200_000) + "@"],
    ["isEmail dots", (s: string) => isEmail(s), "a.".repeat(100_000) + "@x"],
    ["isUrl", (s: string) => isUrl(s), "http://" + "a.".repeat(100_000)],
    ["isUuid", (s: string) => isUuid(s), "0".repeat(200_000)],
  ])("%s stays linear", (_name, fn, input) => {
    expect(timed(() => fn(input))).toBeLessThan(budgetMs);
  });
});
