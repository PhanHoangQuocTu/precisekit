import {
  formatInTimeZone, getTimeZoneName, getTimeZoneOffset, isTimeZone, nextCronDate, toCalendarDateInTimeZone, utcToZonedParts, zonedTimeToUtc,
} from "../../index";
import { codeOf } from "../_helpers/code";

const NativeFormat = Intl.DateTimeFormat;
const supportsOffsets = (() => {
  try {
    new NativeFormat("en-US", { timeZone: "+05:30" });
    return true;
  } catch {
    return false;
  }
})();

/** Runs `check` with an `Intl` that rejects numeric offset zones, as Node.js 20 does. */
function withoutOffsetZones<T>(check: () => T): T {
  const limited = function (locale?: Intl.LocalesArgument, options?: Intl.DateTimeFormatOptions) {
    if (/^[+-]/.test(options?.timeZone ?? "")) throw new RangeError(`Invalid time zone specified: ${options?.timeZone}`);
    return new NativeFormat(locale, options);
  };
  Intl.DateTimeFormat = Object.assign(limited, NativeFormat) as unknown as typeof Intl.DateTimeFormat;
  try {
    return check();
  } finally {
    Intl.DateTimeFormat = NativeFormat;
  }
}

const instant = "2026-01-15T12:34:56Z";

describe("numeric UTC offset zones", () => {
  test("work the same on a runtime whose Intl rejects them", () => {
    withoutOffsetZones(() => {
      // Locale options unused elsewhere keep these calls away from formatters cached by other tests.
      expect(isTimeZone("+05:30")).toBe(true);
      expect(formatInTimeZone(instant, "+05:30", "en-GB", { dateStyle: "short", timeStyle: "short" })).toBe("15/01/2026, 18:04");
      expect(formatInTimeZone(instant, "-03:30", "en-GB", { dateStyle: "short", timeStyle: "medium" })).toBe("15/01/2026, 09:04:56");
      expect(formatInTimeZone(instant, "+07:00", "en-GB", { hour: "2-digit", minute: "2-digit", timeZoneName: "short" })).toBe("19:34 GMT+7");
      expect(formatInTimeZone(instant, "+00:00", "en-GB", { hour: "2-digit", minute: "2-digit" })).toBe("12:34");
      expect(getTimeZoneName(instant, "+05:30", "en-GB", "short")).toBe("GMT+5:30");
      expect(getTimeZoneName(instant, "-09:45", "en-GB", "longOffset")).toBe("GMT-09:45");
      expect(getTimeZoneName(instant, "+23:59", "en-GB", "long")).toBe("GMT+23:59");
      expect(getTimeZoneName(instant, "-08:00", "en-GB", "short")).toBe("GMT-8");
    });
  });

  test("accept the hour-only and compact ISO forms", () => {
    withoutOffsetZones(() => {
      for (const zone of ["+0530", "+05:30"]) {
        expect(isTimeZone(zone)).toBe(true);
        expect(getTimeZoneOffset(instant, zone)).toBe(330);
        expect(utcToZonedParts(instant, zone)).toMatchObject({ hour: 18, minute: 4, timeZone: zone });
      }
      expect(getTimeZoneOffset(instant, "-08")).toBe(-480);
      expect(zonedTimeToUtc("2026-01-15T12:00", "-08").toISOString()).toBe("2026-01-15T20:00:00.000Z");
      expect(toCalendarDateInTimeZone("2026-01-15T20:00:00Z", "+0530")).toBe("2026-01-16");
      expect(nextCronDate("0 9 * * *", { from: new Date(instant), timeZone: "+0530" }).toISOString()).toBe("2026-01-16T03:30:00.000Z");
    });
  });

  test("still reject malformed zones, locales and options with the usual errors", () => {
    withoutOffsetZones(() => {
      for (const zone of ["+24:00", "+05:60", "+5:30", "05:30", "+05:3", "+05:30:00", "Mars/Base", ""]) {
        expect(isTimeZone(zone)).toBe(false);
        expect(codeOf(() => formatInTimeZone(instant, zone))).toBe("ERR_INVALID_ARG_VALUE");
        expect(codeOf(() => getTimeZoneName(instant, zone))).toBe("ERR_INVALID_ARG_VALUE");
      }
      expect(isTimeZone(330)).toBe(false);
      expect(() => formatInTimeZone(instant, "+05:30", "not a locale")).toThrow(RangeError);
      expect(() => formatInTimeZone(instant, "+07:00", "en-GB", { hour: "bad" as "numeric" })).toThrow(RangeError);
      expect(() => formatInTimeZone("nonsense", "+05:30")).toThrow();
    });
  });

  // The runtime's own support is the oracle where it exists.
  test("match native output across locales, numbering systems and styles", () => {
    const locales = ["en-US", "en-GB", "fr-FR", "de-DE", "vi-VN", "ar-EG", "fa-IR", "hi-IN", "bn-BD", "ja-JP", "fi-FI", "sv-SE", "he-IL", "th-TH", "en-u-nu-mathsans"];
    const zones = ["+05:30", "-03:30", "+05:45", "-09:45", "+12:45", "+14:30", "+23:59", "-23:00", "-00:30", "+07:00", "-12:00", "+14:00"];
    const styles: Intl.DateTimeFormatOptions[] = [
      { dateStyle: "medium", timeStyle: "medium" }, { dateStyle: "full", timeStyle: "full" }, { timeStyle: "long" },
      { year: "numeric", month: "long", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "longOffset" },
    ];
    if (!supportsOffsets) {
      expect(() => new NativeFormat("en", { timeZone: "+05:30" })).toThrow(RangeError);
      for (const locale of locales) {
        for (const zone of zones) {
          const minutes = (Number(zone.slice(1, 3)) * 60 + Number(zone.slice(4))) * (zone.startsWith("-") ? -1 : 1);
          const expected = new NativeFormat(locale, { ...styles[0], timeZone: "UTC" }).format(Date.parse(instant) + minutes * 60000);
          expect(formatInTimeZone(instant, zone, locale, styles[0])).toBe(expected);
        }
      }
      return;
    }
    const names = ["short", "long", "shortOffset", "longOffset", "shortGeneric", "longGeneric"] as const;
    const differences: string[] = [];
    for (const locale of locales) {
      for (const zone of zones) {
        // An Intl.Locale is never cached, so the limited run cannot reuse a formatter created natively.
        const uncached = new Intl.Locale(locale);
        for (const style of styles) {
          const expected = new NativeFormat(locale, { ...style, timeZone: zone }).format(new Date(instant));
          const actual = withoutOffsetZones(() => formatInTimeZone(instant, zone, uncached, style));
          if (actual !== expected) differences.push(`${locale} ${zone} ${JSON.stringify(style)}: ${actual} != ${expected}`);
        }
        for (const name of names) {
          const expected = new NativeFormat(locale, { timeZone: zone, timeZoneName: name }).formatToParts(new Date(instant)).find((part) => part.type === "timeZoneName")?.value;
          const actual = withoutOffsetZones(() => getTimeZoneName(instant, zone, uncached, name));
          if (actual !== expected) differences.push(`${locale} ${zone} ${name}: ${actual} != ${expected}`);
        }
      }
    }
    expect(differences).toEqual([]);
  });
});
