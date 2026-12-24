import { matchesCron, nextCronDate, nextCronOccurrences } from "../../modules/date/cron";
import type { NextCronOptions } from "../../modules/date/cron";
import { createSeededRng } from "../_helpers/money-oracle";
import { codeOf } from "../_helpers/code";

const iso = (dates: Date[]): string[] => dates.map((date) => date.toISOString().replace(":00.000Z", "Z"));
const next = (cron: string, from: string, options: NextCronOptions = {}): string => iso([nextCronDate(cron, { from: new Date(from), ...options })])[0]!;

describe("search in UTC", () => {
  test("results are strictly after `from` and minute-aligned", () => {
    expect(next("0 9 * * *", "2026-01-05T08:59:59.999Z")).toBe("2026-01-05T09:00Z");
    expect(next("0 9 * * *", "2026-01-05T09:00:00.000Z")).toBe("2026-01-06T09:00Z");
    expect(next("* * * * *", "2026-01-05T09:00:00.001Z")).toBe("2026-01-05T09:01Z");
    expect(next("*/15 9-17 * * MON-FRI", "2026-01-09T17:45:00Z")).toBe("2026-01-12T09:00Z");
  });

  test("leap days and century rules", () => {
    expect(iso(nextCronOccurrences("0 0 29 2 *", 3, { from: Date.UTC(2092, 1, 29), maxYears: 20 }))).toEqual(["2096-02-29T00:00Z", "2104-02-29T00:00Z", "2108-02-29T00:00Z"]);
    expect(next("0 0 29 2 *", "1999-01-01T00:00:00Z")).toBe("2000-02-29T00:00Z");
    expect(next("0 0 29 2 */6", "2026-01-01T00:00:00Z", { maxYears: 100 })).toBe("2032-02-29T00:00Z");
  });

  test("the horizon is a search limit, reported as such", () => {
    const from = "2096-02-29T00:00:00Z";
    expect(codeOf(() => next("0 0 29 2 *", from, { maxYears: 7 }))).toBe("ERR_OUT_OF_RANGE");
    expect(next("0 0 29 2 *", from)).toBe("2104-02-29T00:00Z");
    expect(() => next("0 0 29 2 *", from, { maxYears: 1 })).toThrow(/found 0 of 1 .* later ones may exist/);
    expect(codeOf(() => nextCronOccurrences("@yearly", 9, { from: Date.UTC(2026, 0, 1) }))).toBe("ERR_OUT_OF_RANGE");
    expect(nextCronOccurrences("@yearly", 8, { from: Date.UTC(2026, 0, 1) })).toHaveLength(8);
  });

  test("ends cleanly at the last representable date", () => {
    expect(nextCronDate("* * * * *", { from: 8.64e15 - 60_000 }).getTime()).toBe(8.64e15);
    expect(codeOf(() => nextCronDate("* * * * *", { from: 8.64e15 }))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => nextCronDate("* * * * *", { from: 8.64e15, timeZone: "Europe/London" }))).toBe("ERR_OUT_OF_RANGE");
    expect(nextCronDate("0 0 * * *", { from: -8.64e15 }).getTime()).toBe(-8.64e15 + 86_400_000);
  });

  test("10,000 occurrences of dense and sparse schedules finish within the search bounds", () => {
    expect(nextCronOccurrences("* * * * *", 10_000, { from: 0 })[9_999]!.getTime()).toBe(10_000 * 60_000);
    expect(nextCronOccurrences("0 0 * * *", 10_000, { from: 0, maxYears: 30 })[9_999]!.getTime()).toBe(10_000 * 86_400_000);
    expect(nextCronOccurrences("0 0 29 2 *", 24, { from: Date.UTC(2000, 1, 28), maxYears: 100 })).toHaveLength(24);
  });
});

describe("DST", () => {
  const zone = (timeZone: string, fold?: NextCronOptions["fold"]): NextCronOptions => (fold ? { timeZone, fold } : { timeZone });

  test("New York gap: 02:30 is skipped on the transition day", () => {
    expect(next("30 2 * * *", "2026-03-07T12:00:00Z", zone("America/New_York"))).toBe("2026-03-09T06:30Z");
    expect(next("0,30 1-3 * * *", "2026-03-08T06:30:00Z", zone("America/New_York"))).toBe("2026-03-08T07:00Z");
  });

  test("New York fold: both, earlier or later, also when starting between them", () => {
    const from = new Date("2026-11-01T00:00:00Z");
    const run = (fold?: NextCronOptions["fold"]): string[] => iso(nextCronOccurrences("30 1 * * *", 2, { from, ...zone("America/New_York", fold) }));
    expect(run()).toEqual(["2026-11-01T05:30Z", "2026-11-01T06:30Z"]);
    expect(run("earlier")).toEqual(["2026-11-01T05:30Z", "2026-11-02T06:30Z"]);
    expect(run("later")).toEqual(["2026-11-01T06:30Z", "2026-11-02T06:30Z"]);
    expect(next("30 1 * * *", "2026-11-01T05:30:00Z", zone("America/New_York"))).toBe("2026-11-01T06:30Z");
    expect(next("30 1 * * *", "2026-11-01T05:30:00Z", zone("America/New_York", "earlier"))).toBe("2026-11-02T06:30Z");
  });

  test("Lord Howe moves by 30 minutes", () => {
    const options = zone("Australia/Lord_Howe");
    // Forward 2026-10-04 02:00 -> 02:30, back 2026-04-05 02:00 -> 01:30.
    expect(next("15 2 * * *", "2026-10-03T00:00:00Z", options)).toBe("2026-10-04T15:15Z");
    expect(iso(nextCronOccurrences("45 1 * * *", 2, { from: new Date("2026-04-04T00:00:00Z"), ...options }))).toEqual(["2026-04-04T14:45Z", "2026-04-04T15:15Z"]);
  });

  test("a fold across midnight keeps instants ordered across civil days", () => {
    // St. John's went back at 00:01 on 2010-11-07, so 23:01-23:59 on the 6th happened again after midnight.
    const times = iso(nextCronOccurrences("0,30 0,23 * * *", 5, { from: new Date("2010-11-07T01:00:00Z"), ...zone("America/St_Johns") }));
    expect(times).toEqual(["2010-11-07T01:30Z", "2010-11-07T02:00Z", "2010-11-07T02:30Z", "2010-11-07T03:00Z", "2010-11-07T03:30Z"]);
  });

  test("a civil date removed by a zone change never occurs", () => {
    // Samoa skipped 2011-12-30.
    expect(iso(nextCronOccurrences("0 12 * * *", 2, { from: new Date("2011-12-29T00:00:00Z"), ...zone("Pacific/Apia") }))).toEqual(["2011-12-29T22:00Z", "2011-12-30T22:00Z"]);
    expect(codeOf(() => nextCronDate("0 12 30 12 *", { from: new Date("2011-12-01T00:00:00Z"), timeZone: "Pacific/Apia", maxYears: 1 }))).toBe("ERR_OUT_OF_RANGE");
  });
});

/**
 * Independent reference: labels every UTC minute of a window with its own Intl formatter and filters by plain field sets.
 * It shares no code with the search and knows nothing about offsets, gaps or folds.
 */
interface Minute { time: number; wall: string; minute: number; hour: number; day: number; month: number; weekday: number }
const scan = (timeZone: string, start: number, days: number): Minute[] => {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", weekday: "short", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric",
  });
  const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  return Array.from({ length: days * 1440 }, (_, i) => {
    const time = start + i * 60_000;
    const part = Object.fromEntries(formatter.formatToParts(time).map(({ type, value }) => [type, value])) as Record<string, string>;
    return {
      time, wall: `${part["year"]}-${part["month"]}-${part["day"]} ${part["hour"]}:${part["minute"]}`, minute: Number(part["minute"]), hour: Number(part["hour"]) % 24,
      day: Number(part["day"]), month: Number(part["month"]), weekday: names.indexOf(part["weekday"]!),
    };
  });
};

describe("search agrees with a minute-by-minute scan of runtime zone data", () => {
  const random = createSeededRng(140_012);
  const int = (max: number): number => Math.floor(random() * max);
  /** A random field as text plus the set it must mean, built together without parsing. */
  const field = (min: number, max: number, dense: boolean): { text: string; set: Set<number>; star: boolean } => {
    const all = Array.from({ length: max - min + 1 }, (_, i) => min + i);
    const kind = int(5);
    if (kind === 0 || (dense && kind === 1)) return { text: "*", set: new Set(all), star: true };
    if (kind === 1) {
      const step = 1 + int(Math.min(max, 20));
      return { text: `*/${step}`, set: new Set(all.filter((value) => (value - min) % step === 0)), star: true };
    }
    if (kind === 2) {
      const low = min + int(max - min + 1);
      const high = low + int(max - low + 1);
      const step = 1 + int(3);
      return { text: `${low}-${high}/${step}`, set: new Set(all.filter((value) => value >= low && value <= high && (value - low) % step === 0)), star: false };
    }
    const values = Array.from({ length: kind === 3 ? 1 : 3 }, () => min + int(max - min + 1));
    return { text: values.join(","), set: new Set(values), star: false };
  };

  const windows: [string, string][] = [
    ["UTC", "2026-02-24"], ["Asia/Ho_Chi_Minh", "2026-02-24"], ["America/New_York", "2026-03-05"], ["America/New_York", "2026-10-29"],
    ["Europe/London", "2026-03-26"], ["Europe/London", "2026-10-22"], ["Australia/Sydney", "2026-04-02"], ["Australia/Sydney", "2026-10-01"],
    ["Australia/Lord_Howe", "2026-04-02"], ["Australia/Lord_Howe", "2026-10-01"], ["America/St_Johns", "2010-11-04"], ["Pacific/Apia", "2011-12-27"],
  ];

  test.each(windows)("%s around %s", (timeZone, start) => {
    const days = 7;
    const begin = Date.parse(`${start}T00:00:00Z`);
    const minutes = scan(timeZone, begin, days);
    let compared = 0;
    for (let attempt = 0; compared < 450; attempt++) {
      const parts = [field(0, 59, false), field(0, 23, true), field(1, 31, true), field(1, 12, true), field(0, 6, true)] as const;
      const [minute, hour, day, month, weekday] = parts;
      const expression = parts.map(({ text }) => text).join(" ");
      const matching = minutes.filter((item) => {
        if (!minute.set.has(item.minute) || !hour.set.has(item.hour) || !month.set.has(item.month)) return false;
        const inMonth = day.set.has(item.day);
        const inWeek = weekday.set.has(item.weekday);
        return !day.star && !weekday.star ? inMonth || inWeek : inMonth && inWeek;
      });
      if (attempt > 20_000) throw new Error("expect(enough expressions)");
      if (matching.length === 0) continue;
      for (const fold of ["both", "earlier", "later"] as const) {
        const kept = new Map<string, number>();
        if (fold !== "both") for (const { wall, time } of matching) if (fold === "later" || !kept.has(wall)) kept.set(wall, time);
        const expected = fold === "both" ? matching.map(({ time }) => time) : [...kept.values()].sort((a, b) => a - b);
        const from = int(4) === 0 ? expected[int(expected.length)]! : begin + int(days * 86_400_000);
        const wanted = expected.filter((time) => time > from).slice(0, 1 + int(40));
        if (wanted.length === 0) continue;
        const actual = nextCronOccurrences(expression, wanted.length, { from, timeZone, fold }).map((date) => date.getTime());
        if (actual.join() !== wanted.join()) expect({ expression, timeZone, fold, from: new Date(from), actual }).toBe(wanted.join());
        if (!matchesCron(expression, actual[0]! + 59_999, { timeZone })) expect(expression).toBe("matched by its own result");
        compared++;
      }
      const probe = minutes[int(minutes.length)]!;
      if (matchesCron(expression, probe.time, { timeZone }) !== matching.includes(probe)) expect({ expression, probe }).toBe("matched alike");
    }
    expect(compared).toBeGreaterThanOrEqual(450);
  });
});

describe("options and errors", () => {
  test("zones are explicit: UTC by default, offsets accepted, unknown names refused", () => {
    expect(matchesCron("0 9 * * *", new Date("2026-01-05T09:00:59.999Z"))).toBe(true);
    expect(matchesCron("0 9 * * *", new Date("2026-01-05T02:00:00Z"), { timeZone: "+07:00" })).toBe(true);
    expect(next("0 9 * * *", "2026-01-05T00:00:00Z", { timeZone: "Asia/Ho_Chi_Minh" })).toBe("2026-01-05T02:00Z");
    for (const timeZone of ["Mars/Base", "", "local"]) {
      expect(codeOf(() => matchesCron("* * * * *", 0, { timeZone }))).toBe("ERR_INVALID_ARG_VALUE");
      expect(codeOf(() => nextCronDate("* * * * *", { timeZone }))).toBe("ERR_INVALID_ARG_VALUE");
    }
    for (const timeZone of [null, 5]) {
      expect(codeOf(() => matchesCron("* * * * *", 0, { timeZone: timeZone as never }))).toBe("ERR_INVALID_ARG_TYPE");
      expect(codeOf(() => nextCronDate("* * * * *", { timeZone: timeZone as never }))).toBe("ERR_INVALID_ARG_TYPE");
    }
  });

  test("limits and types", () => {
    for (const count of [0, -1, 10_001, 2 ** 53]) expect(codeOf(() => nextCronOccurrences("* * * * *", count))).toBe("ERR_OUT_OF_RANGE");
    for (const count of [1.5, Number.NaN, Infinity, "1"]) expect(codeOf(() => nextCronOccurrences("* * * * *", count as number))).toBe("ERR_NOT_INTEGER");
    for (const maxYears of [0, 101, -1]) expect(codeOf(() => nextCronDate("* * * * *", { maxYears }))).toBe("ERR_OUT_OF_RANGE");
    for (const maxYears of [1.5, Number.NaN]) expect(codeOf(() => nextCronDate("* * * * *", { maxYears }))).toBe("ERR_NOT_INTEGER");
    expect(codeOf(() => nextCronDate("* * * * *", { fold: "first" as never }))).toBe("ERR_INVALID_ARG_VALUE");
    expect(codeOf(() => nextCronDate("* * * * *", null as never))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => matchesCron("* * * * *", 0, [] as never))).toBe("ERR_INVALID_ARG_TYPE");
    for (const date of [new Date(Number.NaN), Number.NaN, 8.7e15]) {
      expect(codeOf(() => matchesCron("* * * * *", date))).toBe("ERR_INVALID_ARG_VALUE");
      expect(codeOf(() => nextCronDate("* * * * *", { from: date }))).toBe("ERR_INVALID_ARG_VALUE");
    }
    expect(codeOf(() => matchesCron("* * * * *", "2026-01-01" as never))).toBe("ERR_INVALID_ARG_TYPE");
  });

  test("`from` defaults to now and is never changed", () => {
    const before = Date.now();
    const result = nextCronDate("* * * * *").getTime();
    expect(result).toBeGreaterThan(before);
    expect(result - before).toBeLessThanOrEqual(120_000);
    const from = new Date(1000);
    nextCronDate("* * * * *", { from });
    expect(from.getTime()).toBe(1000);
  });
});

test("inclusive deadline and strict fold boundary", () => {
  expect(() => nextCronDate("@yearly", { from: Date.UTC(2025, 0, 1), maxYears: 1 })).not.toThrow();
  expect(nextCronDate("@yearly", { from: Date.UTC(2025, 0, 1), maxYears: 1 }).getTime()).toBe(Date.UTC(2026, 0, 1));
  const from = Date.UTC(2026, 10, 1, 5, 30);
  expect(iso(nextCronOccurrences("0,30 1 * * *", 2, { timeZone: "America/New_York", from })))
    .toEqual(["2026-11-01T06:00Z", "2026-11-01T06:30Z"]);
});

test("the first minute outside the horizon is excluded", () => {
  const from = Date.UTC(2023, 1, 28, 23, 59);
  expect(codeOf(() => nextCronDate("0 0 29 2 *", { from, maxYears: 1 }))).toBe("ERR_OUT_OF_RANGE");
});
