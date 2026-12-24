import { isValidCron, matchesCron, nextCronDate, parseCron } from "../../modules/date/cron";
import type { ParsedCron } from "../../modules/date/cron";
import { codeOf } from "../_helpers/code";

const range = (from: number, to: number, step = 1): number[] =>
  Array.from({ length: Math.floor((to - from) / step) + 1 }, (_, i) => from + i * step);

describe("parseCron", () => {
  test("normalizes every field", () => {
    expect(parseCron(" */15\t0,12  1-10/3 jan,Mar-MAY MON-FRI ")).toEqual({
      expression: "*/15\t0,12  1-10/3 jan,Mar-MAY MON-FRI", minutes: [0, 15, 30, 45], hours: [0, 12], daysOfMonth: [1, 4, 7, 10],
      months: [1, 3, 4, 5], daysOfWeek: [1, 2, 3, 4, 5], dayOfMonthRestricted: true, dayOfWeekRestricted: true,
    });
    expect(parseCron("* * * * *")).toEqual({
      expression: "* * * * *", minutes: range(0, 59), hours: range(0, 23), daysOfMonth: range(1, 31), months: range(1, 12), daysOfWeek: range(0, 6),
      dayOfMonthRestricted: false, dayOfWeekRestricted: false,
    });
  });

  test.each([
    ["@yearly", "0 0 1 1 *"], ["@annually", "0 0 1 1 *"], ["@monthly", "0 0 1 * *"], ["@weekly", "0 0 * * 0"],
    ["@daily", "0 0 * * *"], ["@midnight", "0 0 * * *"], ["@hourly", "0 * * * *"], ["@HOURLY", "0 * * * *"],
  ])("%s means %s", (macro, text) => {
    expect(parseCron(macro)).toEqual({ ...parseCron(text), expression: macro });
  });

  test("weekday 7 is Sunday, alone and in ranges, and names cover every value", () => {
    expect(parseCron("0 0 * * 7").daysOfWeek).toEqual([0]);
    expect(parseCron("0 0 * * 0,7").daysOfWeek).toEqual([0]);
    expect(parseCron("0 0 * * 5-7").daysOfWeek).toEqual([0, 5, 6]);
    expect(parseCron("0 0 * * 0-7").daysOfWeek).toEqual(range(0, 6));
    expect(parseCron("0 0 * * */2").daysOfWeek).toEqual([0, 2, 4, 6]);
    expect(parseCron("0 0 * * SUN,MON,TUE,WED,THU,FRI,SAT").daysOfWeek).toEqual(range(0, 6));
    expect(parseCron("0 0 1 JAN,FEB,MAR,APR,MAY,JUN,JUL,AUG,SEP,OCT,NOV,DEC *").months).toEqual(range(1, 12));
  });

  test("accepts each field's limits and rejects their neighbours", () => {
    const fields: [number, number, number][] = [[0, 0, 59], [1, 0, 23], [2, 1, 31], [3, 1, 12], [4, 0, 7]];
    for (const [index, min, max] of fields) {
      const at = (value: string): string => ["0", "0", "1", "1", "*"].map((field, i) => (i === index ? value : field)).join(" ");
      for (const value of [`${min}`, `${max}`, `${min}-${max}`, `*/${max}`, `0${Math.max(min, 1)}`]) expect([value, isValidCron(at(value))]).toEqual([value, true]);
      for (const value of [`${min - 1}`, `${max + 1}`, `${min}-${max + 1}`, `*/${max + 1}`, "*/0", "*/-1", "001"]) {
        expect([index, value, codeOf(() => parseCron(at(value)))]).toEqual([index, value, "ERR_INVALID_FORMAT"]);
      }
    }
  });

  test.each([
    "", " ", "* * * *", "* * * * * *", "0 0 1 1 * 2026", "0 0 0 1 1 * 2026", "@reboot", "@every 5m", "@", "0 0 L * *", "0 0 15W * *", "0 0 * * 5#2", "0 0 ? * 1",
    "0 0 * * 5L", "10-5 * * * *", "0 0 * * FRI-SUN", ",1 * * * *", "1, * * * *", "1,,2 * * * *", "5/10 * * * *", "1-2-3 * * * *", "1-/2 * * * *", "-5 * * * *",
    "*/ * * * *", "/5 * * * *", "*/5/2 * * * *", "** * * * *", "*-5 * * * *", "1.5 * * * *", "1e1 * * * *", "+1 * * * *", "0x1 * * * *", "١ * * * *",
    "MON * * * *", "0 0 1 MON *", "0 0 1 * JAN", "0 0 1 JANUARY *", "* * * * *\u00a0*", "*\n* * * *",
  ])("rejects %j", (expression) => {
    expect(codeOf(() => parseCron(expression))).toBe("ERR_INVALID_FORMAT");
    expect(isValidCron(expression)).toBe(false);
  });

  test("length and item limits", () => {
    const padded = (length: number): string => "0 0 1 1 *".padEnd(length, " ");
    expect(isValidCron(padded(1024))).toBe(true);
    expect(codeOf(() => parseCron(padded(1025)))).toBe("ERR_OUT_OF_RANGE");
    const listed = (count: number): string => `${Array(count - 4).fill("1").join(",")} * * * *`;
    expect(isValidCron(listed(256))).toBe(true);
    expect(codeOf(() => parseCron(listed(257)))).toBe("ERR_OUT_OF_RANGE");
  });

  test("non-strings", () => {
    for (const value of [undefined, null, 5, {}, ["* * * * *"], new String("* * * * *")]) {
      expect(codeOf(() => parseCron(value as string))).toBe("ERR_INVALID_ARG_TYPE");
      expect(isValidCron(value)).toBe(false);
    }
  });

  test("the result is deeply frozen", () => {
    const parsed = parseCron("0 0 1 1 *");
    expect(Object.isFrozen(parsed)).toBe(true);
    for (const value of Object.values(parsed)) expect(Object.isFrozen(value)).toBe(true);
    expect(() => (parsed.hours as number[]).push(5)).toThrow(TypeError);
  });

  test("hand-made and copied objects are read through their expression only", () => {
    const parsed = parseCron("0 9 * * *");
    const forged = { ...parsed, hours: [99], minutes: range(0, 59) } as ParsedCron;
    expect(nextCronDate(forged, { from: 0 }).toISOString()).toBe("1970-01-01T09:00:00.000Z");
    expect(matchesCron(JSON.parse(JSON.stringify(parsed)) as ParsedCron, 9 * 3_600_000)).toBe(true);
    expect(codeOf(() => nextCronDate({ ...parsed, expression: "bad" }))).toBe("ERR_INVALID_FORMAT");
    for (const value of [null, undefined, 5, {}, { hours: [1] }]) expect(codeOf(() => matchesCron(value as never, 0))).toBe("ERR_INVALID_ARG_TYPE");
  });
});

describe("day semantics", () => {
  const at = (text: string): number => Date.parse(`${text}T00:00:00Z`);

  test("impossible dates are rejected, unless a weekday can match instead", () => {
    for (const expression of ["0 0 31 2 *", "0 0 30 2 *", "0 0 31 4,6,9,11 *", "0 0 30-31 FEB *", "0 0 31 2 */2"]) {
      expect(codeOf(() => parseCron(expression))).toBe("ERR_INVALID_ARG_VALUE");
      expect(isValidCron(expression)).toBe(false);
    }
    for (const expression of ["0 0 31 2 MON", "0 0 29 2 *", "0 0 31 2,3 *", "0 0 31 4 0-6", "0 0 29 2 */6"]) expect(isValidCron(expression)).toBe(true);
    expect([at("2026-02-02"), at("2026-02-03")].map((day) => matchesCron("0 0 31 2 MON", day))).toEqual([true, false]);
  });

  test("both restricted fields combine with OR, otherwise with AND", () => {
    // 2026-01-13 is a Tuesday, 2026-01-16 a Friday, 2026-02-13 a Friday.
    expect([at("2026-01-13"), at("2026-01-16"), at("2026-01-14")].map((day) => matchesCron("0 0 13 * FRI", day))).toEqual([true, true, false]);
    expect([at("2026-01-13"), at("2026-01-16")].map((day) => matchesCron("0 0 * * FRI", day))).toEqual([false, true]);
    expect([at("2026-01-13"), at("2026-01-16")].map((day) => matchesCron("0 0 13 * *", day))).toEqual([true, false]);
  });

  test("a stepped wildcard intersects while an equivalent range is a restriction", () => {
    // 2026-01-02 is an even-numbered Friday, 2026-01-09 an odd-numbered one, 2026-01-07 an odd-numbered Wednesday.
    expect([at("2026-01-02"), at("2026-01-09"), at("2026-01-07")].map((day) => matchesCron("0 0 */2 * FRI", day))).toEqual([false, true, false]);
    expect([at("2026-01-02"), at("2026-01-09"), at("2026-01-07")].map((day) => matchesCron("0 0 1-31/2 * FRI", day))).toEqual([true, true, true]);
    expect(matchesCron("0 0 1-31 * FRI", at("2026-01-07"))).toBe(true);
    expect(matchesCron("0 0 13 * 0-6", at("2026-01-07"))).toBe(true);
    expect(matchesCron("0 0 13 * *", at("2026-01-07"))).toBe(false);
  });

  test("every date falls on every weekday within 400 years, which the feasibility rule relies on", () => {
    const seen = new Set<string>();
    for (let time = at("2000-01-01"); time < at("2400-01-01"); time += 86_400_000) {
      const day = new Date(time);
      seen.add(`${day.getUTCMonth()}-${day.getUTCDate()}-${day.getUTCDay()}`);
    }
    expect(seen.size).toBe(366 * 7);
  });
});
