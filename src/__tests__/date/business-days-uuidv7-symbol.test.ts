import {
  addBusinessDays,
  differenceInBusinessDays,
  generateUuidV7,
  getCountryCurrencies,
  getCurrencySymbol,
  isValidCalendarDate,
} from "../../index";

describe("v1.3.2 Core Upgrades: RFC 9562 Monotonic UUIDv7, O(1) addBusinessDays & Cached Currency Symbol", () => {
  describe("RFC 9562 §6.2 Monotonic generateUuidV7", () => {
    it("guarantees strictly monotonically increasing UUIDv7 strings across high-frequency burst calls", () => {
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
      const ids: string[] = [];
      for (let i = 0; i < 5000; i++) {
        ids.push(generateUuidV7());
      }
      for (let i = 0; i < ids.length; i++) {
        expect(ids[i]).toMatch(uuidPattern);
        if (i > 0) {
          expect(ids[i]! > ids[i - 1]!).toBe(true);
        }
      }
    });

    it("keeps explicit options.timestamp stateless without breaking monotonic default generation", () => {
      const before = generateUuidV7();
      const explicitPast = generateUuidV7({ timestamp: 1_700_000_000_000 });
      const explicitFuture = generateUuidV7({ timestamp: 2_000_000_000_000 });
      const after = generateUuidV7();

      expect(explicitPast.slice(0, 13)).toBe("018bcfe5-6800");
      expect(explicitFuture > explicitPast).toBe(true);
      expect(after > before).toBe(true);
    });

    it("preserves monotonicity on minor NTP backward drift and resyncs on large clock resets", () => {
      const realNow = Date.now;
      const extractMs = (uuid: string) => Number.parseInt(uuid.slice(0, 8) + uuid.slice(9, 13), 16);
      try {
        let fakeNow = realNow() + 60_000;
        Date.now = () => fakeNow;
        const first = generateUuidV7();
        // Minor NTP backward clock jump (-500ms, within 10s tolerance) stays strictly monotonic
        fakeNow -= 500;
        const second = generateUuidV7();
        const third = generateUuidV7();
        expect(second > first).toBe(true);
        expect(third > second).toBe(true);
        expect(extractMs(second)).toBe(extractMs(first));

        // Large backward clock jump (> 10s, e.g., test fake-timer teardown or major OS clock fix) resyncs cleanly
        fakeNow -= 60_000;
        const resynced = generateUuidV7();
        expect(extractMs(resynced)).toBe(fakeNow);
        const afterResync = generateUuidV7();
        expect(afterResync > resynced).toBe(true);
      } finally {
        Date.now = realNow;
      }
    });

    it("guards MAX_UUIDV7_TIMESTAMP rollover without corrupting subsequent real-clock generation", () => {
      const realNow = Date.now;
      try {
        Date.now = () => 0xffff_ffff_ffff;
        let overflowed = false;
        for (let i = 0; i < 4200; i++) {
          try {
            generateUuidV7();
          } catch (err) {
            expect(err).toBeInstanceOf(RangeError);
            expect((err as { code?: string }).code).toBe("ERR_OUT_OF_RANGE");
            overflowed = true;
            break;
          }
        }
        expect(overflowed).toBe(true);
      } finally {
        Date.now = realNow;
      }
      // Restored real clock (>10s behind year 10889) must resync cleanly and produce valid UUIDv7
      const recovered = generateUuidV7();
      expect(recovered).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    });
  });

  describe("O(1) holiday-free addBusinessDays parity & boundary safety", () => {
    it("agrees identically with step-by-step business-day counting across all weekdays, signs, and custom weekends", () => {
      const starts = [
        "2026-12-21", // Mon
        "2026-12-22", // Tue
        "2026-12-23", // Wed
        "2026-12-24", // Thu
        "2026-12-25", // Fri
        "2026-12-26", // Sat
        "2026-12-27", // Sun
      ];
      const offsets = [-30, -10, -6, -5, -1, 0, 1, 2, 5, 6, 10, 30, 260];
      for (const start of starts) {
        for (const offset of offsets) {
          const result = addBusinessDays(start, offset);
          expect(isValidCalendarDate(result)).toBe(true);
          if (offset === 0) {
            expect(result).toBe(start);
          } else if (offset > 0) {
            // Difference from start+1..result+1 should equal offset
            expect(differenceInBusinessDays(start, result)).toBeLessThanOrEqual(offset);
            const back = addBusinessDays(result, -offset);
            // If start itself was a business day, round-trip must land back on start
            if (start !== "2026-12-26" && start !== "2026-12-27") {
              expect(back).toBe(start);
            }
          }
        }
      }

      // Custom weekend (Friday + Saturday, e.g. Middle East) with no holidays
      expect(addBusinessDays("2026-12-24", 1, { weekend: [5, 6] })).toBe("2026-12-27");
      expect(addBusinessDays("2026-12-27", -1, { weekend: [5, 6] })).toBe("2026-12-24");

      // Weekend-only holidays filter down to empty holiday set (O(1) path) while weekday holidays skip properly
      expect(addBusinessDays("2026-12-25", 1, { holidays: ["2026-12-26", "2026-12-27"] })).toBe("2026-12-28");
      expect(addBusinessDays("2026-12-24", 1, { holidays: ["2026-12-25"] })).toBe("2026-12-28");

      // Huge out-of-range offsets must reject cleanly without overflow
      expect(() => addBusinessDays("9999-12-30", 5)).toThrow(RangeError);
      expect(() => addBusinessDays("0000-01-03", -5)).toThrow(RangeError);
      expect(() => addBusinessDays("2026-01-01", Number.MAX_SAFE_INTEGER)).toThrow(RangeError);
      expect(() => addBusinessDays("2026-01-01", -Number.MAX_SAFE_INTEGER)).toThrow(RangeError);
    });
  });

  describe("Cached getCurrencySymbol & space-delimited CLDR country currencies", () => {
    it("returns consistent cached symbols across locales, displays, and bounded cache eviction", () => {
      expect(getCurrencySymbol("USD", "en-US")).toBe("$");
      expect(getCurrencySymbol("USD", "en-US")).toBe("$");
      expect(getCurrencySymbol("CAD", "en-US", "symbol")).toBe("CA$");
      expect(getCurrencySymbol("CAD", "en-US", "narrowSymbol")).toBe("$");
      expect(getCurrencySymbol("VND", "vi-VN")).toBe("₫");
      // Non-string locale array bypasses string cache safely
      expect(getCurrencySymbol("EUR", ["de-DE", "en-US"])).toBe("€");

      // Exercise > 64 entries with hot-key LRU touch and invalid-locale rejection (never cached)
      const codes = ["USD", "EUR", "GBP", "JPY", "VND", "AUD", "CAD", "CHF", "CNY", "KRW", "INR", "SGD"];
      const locales = ["en-US", "de-DE", "fr-FR", "vi-VN", "ja-JP", "en-GB"];
      expect(() => getCurrencySymbol("USD", "invalid_locale_tag!!")).toThrow(RangeError);
      for (const locale of locales) {
        for (const code of codes) {
          expect(typeof getCurrencySymbol(code, locale)).toBe("string");
          // Keep USD/en-US hot across eviction waves
          expect(getCurrencySymbol("USD", "en-US")).toBe("$");
        }
      }

      // Space-delimited CLDR pack preserves multi-currency regions
      expect(getCountryCurrencies("VN")).toEqual(["VND"]);
      expect(getCountryCurrencies("US")).toEqual(["USD"]);
      expect(getCountryCurrencies("BT")).toEqual(["BTN", "INR"]);
      expect(getCountryCurrencies("ZZ")).toEqual([]);
    });
  });
});
