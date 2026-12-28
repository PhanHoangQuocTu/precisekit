import {
  addCalendarDays,
  addCalendarMonths,
  addCalendarYears,
  getCurrencyName,
  getCurrencySymbol,
  subCalendarDays,
  subCalendarMonths,
  subCalendarYears,
} from "../../index";
import { codeOf } from "../_helpers/code";

describe("v1.4.7: calendar, currency, and limiter branch hardening", () => {
  test("calendar arithmetic validates non-safe integers, year bounds, and leap/30-day clamping", () => {
    expect(addCalendarMonths("2023-03-31", 11)).toBe("2024-02-29");
    expect(addCalendarMonths("2026-01-31", 3)).toBe("2026-04-30");
    expect(addCalendarMonths("2026-01-31", 2)).toBe("2026-03-31");
    expect(subCalendarDays("2026-03-01", 1)).toBe("2026-02-28");
    expect(subCalendarMonths("2026-03-31", 1)).toBe("2026-02-28");
    expect(subCalendarYears("2024-02-29", 1)).toBe("2023-02-28");

    expect(codeOf(() => addCalendarDays("2026-01-01", Number.MAX_SAFE_INTEGER))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => addCalendarDays("2026-01-01", 1.5))).toBe("ERR_INVALID_ARG_VALUE");
    expect(codeOf(() => addCalendarMonths("2026-01-01", 1.5))).toBe("ERR_INVALID_ARG_VALUE");
    expect(codeOf(() => addCalendarMonths("9999-12-01", 1))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => addCalendarYears("2026-01-01", 1.5))).toBe("ERR_INVALID_ARG_VALUE");
    expect(codeOf(() => addCalendarYears("9999-01-01", 1))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => subCalendarDays("2026-01-01", 1.5))).toBe("ERR_INVALID_ARG_VALUE");
    expect(codeOf(() => subCalendarMonths("2026-01-01", 1.5))).toBe("ERR_INVALID_ARG_VALUE");
    expect(codeOf(() => subCalendarYears("2026-01-01", 1.5))).toBe("ERR_INVALID_ARG_VALUE");
  });

  test("getCurrencySymbol and getCurrencyName handle non-string locales and LRU eviction", () => {
    expect(getCurrencySymbol("USD", ["en-US"])).toBe("$");
    expect(getCurrencySymbol("USD", ["en-US"], "narrowSymbol")).toBe("$");
    expect(getCurrencyName("USD", ["en-US"])).toBe("US Dollar");

    // Fill >64 distinct string-locale cache keys to exercise LRU eviction cleanly
    const locales = ["en-US", "en-GB", "fr-FR", "de-DE", "es-ES", "it-IT", "pt-BR", "ja-JP", "ko-KR", "vi-VN"];
    const currencies = ["USD", "EUR", "GBP", "JPY", "AUD", "CAD", "CHF", "CNY"];
    for (const loc of locales) {
      for (const cur of currencies) {
        expect(getCurrencySymbol(cur, loc).length).toBeGreaterThan(0);
        expect(getCurrencyName(cur, loc).length).toBeGreaterThan(0);
      }
    }
  });
});
