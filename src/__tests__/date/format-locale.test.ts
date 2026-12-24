import { format } from "date-fns";
import { fr, enUS } from "date-fns/locale";
import { formatDate, parseISO } from "../../index";
import { codeOf } from "../_helpers/code";

const inUtc = (iso: string, pattern: string, options: object = {}): string => formatDate(new Date(iso), pattern, { timeZone: "UTC", ...options });

describe("formatDate names from runtime locale data", () => {
  const date = "2026-10-03T15:04:05.678Z"; // Saturday

  test("every width, era, day period and ordinal", () => {
    expect(inUtc(date, "MMMM|MMMMM|LLLL|EEE|EEEE|EEEEE|EEEEEE", { locale: "de" })).toBe("Oktober|O|Oktober|Sa|Samstag|S|Sa");
    expect(inUtc(date, "G|GGGG|do|QQQ|QQQQ|a|B", { locale: "de" })).toBe("n. Chr.|n. Chr.|3|Q4|4th quarter|PM|in the afternoon");
    expect(inUtc(date, "a", { locale: "ja" })).toBe("午後");
    expect(inUtc("2026-10-03T01:00:00Z", "a", { locale: "ja" })).toBe("午前");
    expect(inUtc(date, "EEEE", { locale: new Intl.Locale("fr") })).toBe("samedi");
    expect(inUtc(date, "PPPP", { locale: "fr" })).toBe("samedi, octobre 3, 2026");
  });

  test("English eras, week rules and flexible day periods", () => {
    expect(inUtc("-000043-03-15T00:00:00Z", "y G|GGGG|GGGGG|u|yyyy|YYYY", { useAdditionalWeekYearTokens: true })).toBe("44 BC|Before Christ|B|-43|0044|0044");
    expect(inUtc(date, "G|GGGG|GGGGG|EEEEEE|QQQQQ|qqqq|bbbb")).toBe("AD|Anno Domini|A|Sa|4|4th quarter|p.m.");
    expect(["00", "02", "05", "12", "13", "18"].map((hour) => inUtc(`2026-01-01T${hour}:00:00Z`, "b, B"))).toEqual([
      "midnight, at night", "AM, at night", "AM, in the morning", "noon, in the afternoon", "PM, in the afternoon", "PM, in the evening",
    ]);
    expect(inUtc("2026-01-01T00:00:00Z", "w yo Mo qo Io ho Ho Ko ko mo so Do", { locale: "de", useAdditionalDayOfYearTokens: true })).toBe("1 2026 1 1 1 12 0 0 24 0 0 1");
    expect(inUtc("2026-01-04T00:00:00Z", "w e", { locale: "de" })).toBe("1 7");
    expect(inUtc("2026-01-04T00:00:00Z", "w e", { locale: "en-US" })).toBe("2 1");
  });

  test("partial date-fns style locales fall back for what they lack", () => {
    expect(inUtc(date, "EEEE", { locale: { code: "fr" } })).toBe("samedi");
    expect(inUtc(date, "EEEE P", { locale: {} })).toBe("Saturday 10/03/2026");
    const { localize } = enUS;
    expect(inUtc(date, "EEEE P", { locale: { localize } })).toBe("Saturday 10/03/2026");
  });

  test("a locale preprocessor sees the same wall time as in date-fns", () => {
    for (const day of [1, 2]) {
      const local = new Date(2026, 4, day, 10, 20);
      for (const pattern of ["d MMMM yyyy", "do MMM", "PPPP p", "G GGGG Qo QQQQ bbbb"]) expect(formatDate(local, pattern, { locale: fr as never })).toBe(format(local, pattern, { locale: fr }));
    }
  });

  test("runtimes without week data keep the English week rules", () => {
    const real = Intl.Locale;
    Object.defineProperty(Intl, "Locale", { configurable: true, writable: true, value: function Locale() { throw new RangeError("unavailable"); } });
    try {
      expect(inUtc("2026-01-04T00:00:00Z", "w e", { locale: "de" })).toBe("2 1");
    } finally {
      Object.defineProperty(Intl, "Locale", { configurable: true, writable: true, value: real });
    }
  });

  test("literals, line breaks and invalid patterns", () => {
    expect(inUtc(date, "'o''clock' ''yyyy'' 'open")).toBe("o'clock '2026' open");
    expect(inUtc(date, "yyyy\nMM")).toBe("202610");
    for (const pattern of ["n", "YYYY", "D"]) expect(codeOf(() => inUtc(date, pattern))).toBe("ERR_INVALID_ARG_VALUE");
    expect(codeOf(() => inUtc(date, "w", { weekStartsOn: 7 }))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => inUtc(date, "w", { firstWeekContainsDate: 0 }))).toBe("ERR_OUT_OF_RANGE");
  });
});

describe("parseISO edge forms", () => {
  test.each([
    ["2026-10-03T10:00+07", "2026-10-03T03:00:00.000Z"], ["2026-10-03 10:00Z", "2026-10-03T10:00:00.000Z"], ["2026-10-03T10:30-0330", "2026-10-03T14:00:00.000Z"],
    ["2026-W40-6T00Z", "2026-10-03T00:00:00.000Z"], ["2026-276T00Z", "2026-10-03T00:00:00.000Z"], ["2026-10-03T24:00Z", "2026-10-04T00:00:00.000Z"], ["20T00Z", "2000-01-01T00:00:00.000Z"],
  ])("%s", (text, expected) => {
    expect(parseISO(text).toISOString()).toBe(expected);
  });

  test.each(["", "T10:00", "10:00", "2026-10-03T10:00+07:60", "2026-10-03T25:00Z", "2026-10-03T10:00:00 x y", "2026-02-30", "2026-W54", "2026-366", "abc"])("%j is invalid", (text) => {
    expect(Number.isNaN(parseISO(text).getTime())).toBe(true);
  });
});
