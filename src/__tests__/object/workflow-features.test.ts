import {
  absMoney,
  areIntervalsOverlapping,
  clampDate,
  createMoneyHelper,
  createRateLimiter,
  dedupeAsync,
  deleteByPath,
  differenceInCalendarDateDays,
  diffObjects,
  eachDayOfInterval,
  endOfDayInTimeZone,
  escapeCsvCell,
  flattenObject,
  formatCsvRow,
  getErrorArgument,
  hasErrorCode,
  isSafeRelativePath,
  isZeroMoney,
  maxMoney,
  memoizeAsync,
  minMoney,
  negateMoney,
  NumericRangeError,
  percentageOfMoney,
  pollUntil,
  prorateMoney,
  sanitizeFilename,
  serializeError,
  splitMoney,
  startOfDayInTimeZone,
  subCalendarDays,
  tryAsync,
  trySync,
  unflattenObject,
  wait,
} from "../../index";
import * as asyncEntry from "../../entries/async";
import * as securityEntry from "../../entries/security";

const expectCoded = (fn: () => unknown, code: string, arg?: string) => {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(hasErrorCode(caught, code as never)).toBe(true);
  if (arg !== undefined) {
    expect(getErrorArgument(caught)).toBe(arg);
  }
};

describe("v0.9.0 developer workflow features", () => {
  describe("Group A: Async resilience", () => {
    test("dedupeAsync shares in-flight promises per key and evicts on settle", async () => {
      let calls = 0;
      const load = dedupeAsync(async (id: string) => {
        const callId = ++calls;
        await wait(10);
        return `user:${id}:${callId}`;
      });

      const p1 = load("a");
      const p2 = load("a");
      const p3 = load("b");
      expect(p1).toBe(p2);
      expect(p1).not.toBe(p3);
      expect(load.inFlightCount).toBe(2);

      const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
      expect(r1).toBe("user:a:1");
      expect(r2).toBe("user:a:1");
      expect(r3).toBe("user:b:2");
      expect(load.inFlightCount).toBe(0);

      // Fresh call after settlement runs again
      const r4 = await load("a");
      expect(r4).toBe("user:a:3");

      // Rejection also cleans up in-flight tracking
      let failCalls = 0;
      const flaky = dedupeAsync(
        async () => {
          failCalls++;
          if (failCalls === 1) throw new Error("transient");
          return "ok";
        },
        { key: () => "singleton" },
      );
      await expect(flaky()).rejects.toThrow("transient");
      expect(flaky.inFlightCount).toBe(0);
      expect(await flaky()).toBe("ok");

      // clear() drops tracking without crashing settled promises
      const slow = dedupeAsync(async (n: number) => {
        await wait(5);
        return n;
      });
      const first = slow(1);
      expect(slow.inFlightCount).toBe(1);
      slow.clear();
      expect(slow.inFlightCount).toBe(0);
      expect(await first).toBe(1);

      expectCoded(() => dedupeAsync("bad" as never), "ERR_INVALID_ARG_TYPE", "fn");
      expectCoded(() => dedupeAsync(async () => 1, null as never), "ERR_INVALID_ARG_TYPE", "options");
      expectCoded(() => dedupeAsync(async () => 1, { key: 123 as never }), "ERR_INVALID_ARG_TYPE", "options.key");
      expect(typeof asyncEntry.dedupeAsync).toBe("function");
    });

    test("createRateLimiter enforces sliding window, maxQueue and AbortSignal cancellation", async () => {
      const rate = createRateLimiter({ limit: 2, windowMs: 120, maxQueue: 2 });
      expect(rate.remainingCount).toBe(2);
      expect(rate.pendingCount).toBe(0);

      const t0 = Date.now();
      const started: number[] = [];
      const p1 = rate(() => {
        started.push(Date.now());
        return 1;
      });
      const p2 = rate(() => {
        started.push(Date.now());
        return 2;
      });
      expect(rate.remainingCount).toBe(0);

      const abortController = new AbortController();
      const p3 = rate(() => 3, { signal: abortController.signal });
      const p4 = rate(() => {
        started.push(Date.now());
        return 4;
      });
      // Queue is now full (maxQueue = 2), 5th call rejects immediately
      const p5 = rate(() => 5);
      const p5Err = p5.then(() => null, (e: unknown) => e);
      const p3Err = p3.then(() => null, (e: unknown) => e);

      expect(rate.pendingCount).toBe(2);
      abortController.abort(new Error("cancelled"));
      expect(((await p3Err) as Error).message).toBe("cancelled");
      expect(hasErrorCode(await p5Err, "ERR_OUT_OF_RANGE")).toBe(true);

      const [r1, r2, r4] = await Promise.all([p1, p2, p4]);
      expect([r1, r2, r4]).toEqual([1, 2, 4]);
      expect(rate.pendingCount).toBe(0);
      expect(started[2]! - t0).toBeGreaterThanOrEqual(95);

      // Pre-aborted signal rejects immediately
      const pre = new AbortController();
      pre.abort(new Error("pre"));
      await expect(rate(() => 99, { signal: pre.signal })).rejects.toThrow("pre");

      expectCoded(() => createRateLimiter(null as never), "ERR_INVALID_ARG_TYPE", "options");
      expectCoded(() => createRateLimiter({ limit: 0, windowMs: 100 }), "ERR_OUT_OF_RANGE", "options.limit");
      expectCoded(() => createRateLimiter({ limit: 1, windowMs: 0 }), "ERR_OUT_OF_RANGE", "options.windowMs");
      expectCoded(() => createRateLimiter({ limit: 1, windowMs: 10, maxQueue: -1 }), "ERR_OUT_OF_RANGE", "options.maxQueue");
      expectCoded(() => rate("bad" as never), "ERR_INVALID_ARG_TYPE", "fn");
      expectCoded(() => rate(() => 1, null as never), "ERR_INVALID_ARG_TYPE", "options");
    });

    test("memoizeAsync supports LRU eviction, TTL expiry, in-flight dedupe and auto-evicts rejections", async () => {
      let count = 0;
      const cached = memoizeAsync(
        async (key: string) => {
          count++;
          if (key === "fail" && count === 1) throw new Error("boom");
          return `${key}:${count}`;
        },
        { maxSize: 2, ttlMs: 40 },
      );

      // Rejection is NOT stuck in cache
      await expect(cached("fail")).rejects.toThrow("boom");
      expect(cached.size).toBe(0);
      expect(await cached("fail")).toBe("fail:2");
      expect(await cached("fail")).toBe("fail:2");

      // LRU ordering: touch "fail" after adding "b", then add "c" -> "b" is evicted, "fail" stays
      expect(await cached("b")).toBe("b:3");
      expect(await cached("fail")).toBe("fail:2");
      expect(await cached("c")).toBe("c:4");
      expect(cached.size).toBe(2);
      expect(await cached("fail")).toBe("fail:2"); // still cached
      expect(await cached("b")).toBe("b:5"); // was evicted, recomputed

      // TTL expiry
      await wait(50);
      expect(await cached("b")).toBe("b:6");

      expect(cached.delete("b")).toBe(true);
      cached.clear();
      expect(cached.size).toBe(0);

      expectCoded(() => memoizeAsync("bad" as never), "ERR_INVALID_ARG_TYPE", "fn");
      expectCoded(() => memoizeAsync(async () => 1, null as never), "ERR_INVALID_ARG_TYPE", "options");
      expectCoded(() => memoizeAsync(async () => 1, { maxSize: 0 }), "ERR_OUT_OF_RANGE", "options.maxSize");
      expectCoded(() => memoizeAsync(async () => 1, { ttlMs: 0 }), "ERR_OUT_OF_RANGE", "options.ttlMs");
    });

    test("pollUntil resolves on match and enforces maxAttempts, timeoutMs and AbortSignal", async () => {
      let ticks = 0;
      const result = await pollUntil(
        ({ attempt }) => {
          ticks++;
          return attempt >= 2 ? { ready: true, ticks } : { ready: false, ticks };
        },
        {
          validate: (v) => v.ready,
          intervalMs: ({ attempt }) => attempt * 2,
          maxAttempts: 5,
        },
      );
      expect(result).toEqual({ ready: true, ticks: 3 });

      let maxErr: unknown;
      try {
        await pollUntil(() => false, { intervalMs: 1, maxAttempts: 3 });
      } catch (e) {
        maxErr = e;
      }
      expect(hasErrorCode(maxErr, "ERR_OUT_OF_RANGE")).toBe(true);

      let timeoutErr: unknown;
      try {
        await pollUntil(async () => {
          await wait(50);
          return false;
        }, { intervalMs: 5, timeoutMs: 15 });
      } catch (e) {
        timeoutErr = e;
      }
      expect(hasErrorCode(timeoutErr, "ERR_TIMEOUT")).toBe(true);
      expect((timeoutErr as Error).name).toBe("TimeoutError");

      const abort = new AbortController();
      const abortPromise = pollUntil(
        ({ attempt }) => {
          if (attempt === 1) abort.abort(new Error("stop polling"));
          return false;
        },
        { intervalMs: 5, signal: abort.signal },
      );
      await expect(abortPromise).rejects.toThrow("stop polling");

      await expect(pollUntil("bad" as never)).rejects.toThrow(TypeError);
      await expect(pollUntil(() => true, null as never)).rejects.toThrow(TypeError);
      await expect(pollUntil(() => true, { intervalMs: -1 })).rejects.toThrow(RangeError);
      await expect(pollUntil(() => true, { timeoutMs: 0 })).rejects.toThrow(RangeError);
      await expect(pollUntil(() => true, { maxAttempts: 0 })).rejects.toThrow(RangeError);
    });
  });

  describe("Group B: Money & billing ergonomics", () => {
    test("splitMoney conserves totals for positive, negative and custom currencies", () => {
      expect(splitMoney("10.00", 3, { currency: "USD" })).toEqual(["3.34", "3.33", "3.33"]);
      expect(splitMoney("-10.00", 3, { currency: "USD" })).toEqual(["-3.34", "-3.33", "-3.33"]);
      expect(splitMoney("1.000", 3, { currency: "PTS", fractionDigits: 3 })).toEqual(["0.334", "0.333", "0.333"]);
      expect(splitMoney("100", 1, { currency: "JPY" })).toEqual(["100"]);
      expectCoded(() => splitMoney("10.00", 0, { currency: "USD" }), "ERR_OUT_OF_RANGE", "parts");
      expectCoded(() => splitMoney("10.00", 1.5, { currency: "USD" }), "ERR_INVALID_ARG_TYPE", "parts");
    });

    test("prorateMoney, absMoney, negateMoney, minMoney, maxMoney, isZeroMoney, percentageOfMoney", () => {
      const usd = { currency: "USD" };
      expect(prorateMoney("30.00", 10, 30, usd)).toBe("10.00");
      expect(prorateMoney("29.00", 1, 3, usd)).toBe("9.67");
      expect(prorateMoney("29.00", 0, 30, usd)).toBe("0.00");
      expectCoded(() => prorateMoney("30.00", -1, 30, usd), "ERR_OUT_OF_RANGE", "used");
      expectCoded(() => prorateMoney("30.00", 1, 0, usd), "ERR_OUT_OF_RANGE", "total");

      expect(absMoney("-12.50", usd)).toBe("12.50");
      expect(absMoney("0.00", usd)).toBe("0.00");
      expect(negateMoney("12.50", usd)).toBe("-12.50");
      expect(negateMoney("-12.50", usd)).toBe("12.50");
      expect(negateMoney("0.00", usd)).toBe("0.00");

      expect(minMoney(["10.00", "-2.50", "7.25"], usd)).toBe("-2.50");
      expect(maxMoney(["10.00", "-2.50", "7.25"], usd)).toBe("10.00");
      expectCoded(() => minMoney([], usd), "ERR_OUT_OF_RANGE", "amounts");
      expectCoded(() => maxMoney("bad" as never, usd), "ERR_INVALID_ARG_TYPE", "amounts");

      expect(isZeroMoney("0.00", usd)).toBe(true);
      expect(isZeroMoney("-0.00", usd)).toBe(true);
      expect(isZeroMoney("0.01", usd)).toBe(false);

      expect(percentageOfMoney("200.00", "15", usd)).toBe("30.00");
      expect(percentageOfMoney("10.00", "33.333", usd)).toBe("3.33");
    });

    test("createMoneyHelper binds defaults without global state and freezes helper", () => {
      const pts = createMoneyHelper({ currency: "PTS", fractionDigits: 3, locale: "en-US" });
      expect(Object.isFrozen(pts)).toBe(true);
      expect(pts.currency).toBe("PTS");
      expect(pts.fractionDigits).toBe(3);
      expect(pts.add("1.100", "2.250")).toBe("3.350");
      expect(pts.subtract("5.000", "1.250")).toBe("3.750");
      expect(pts.sum(["1.000", "2.000"])).toBe("3.000");
      expect(pts.compare("1.000", "2.000")).toBe(-1);
      expect(pts.multiply("1.500", "2")).toBe("3.000");
      expect(pts.allocate("1.000", [1, 1])).toEqual(["0.500", "0.500"]);
      expect(pts.split("1.000", 3)).toEqual(["0.334", "0.333", "0.333"]);
      expect(pts.prorate("30.000", 10, 30)).toBe("10.000");
      expect(pts.percentageOf("100.000", "12.5")).toBe("12.500");
      expect(pts.calculateTax("100.000", "0.1", "exclusive").total).toBe("110.000");
      expect(pts.applyDiscount("100.000", { type: "fixed", value: "10.000" }).final).toBe("90.000");
      expect(pts.abs("-1.250")).toBe("1.250");
      expect(pts.negate("1.250")).toBe("-1.250");
      expect(pts.min(["2.000", "1.000"])).toBe("1.000");
      expect(pts.max(["2.000", "1.000"])).toBe("2.000");
      expect(pts.isZero("0.000")).toBe(true);
      expect(pts.toMinorUnits("1.234")).toBe(1234n);
      expect(pts.fromMinorUnits(1234n)).toBe("1.234");
      expect(pts.round("1.2345", "half-even")).toBe("1.234");
      expect(pts.format("1234.500")).toContain("1,234.500");

      expectCoded(() => createMoneyHelper(null as never), "ERR_INVALID_ARG_TYPE", "defaults");
      expectCoded(() => createMoneyHelper({ currency: "ZZZ" }), "ERR_OUT_OF_RANGE");
    });
  });

  describe("Group C: Timezone & calendar helpers", () => {
    test("startOfDayInTimeZone and endOfDayInTimeZone form contiguous UTC partitions across DST", () => {
      // Asia/Ho_Chi_Minh (+07:00): 2026-01-15T17:30:00Z is already 2026-01-16 00:30 local
      const startVn = startOfDayInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh");
      const endVn = endOfDayInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh");
      expect(startVn.toISOString()).toBe("2026-01-15T17:00:00.000Z");
      expect(endVn.toISOString()).toBe("2026-01-16T16:59:59.999Z");
      expect(endVn.getTime() - startVn.getTime() + 1).toBe(24 * 60 * 60 * 1000);

      // America/New_York spring forward (2026-03-08 is a 23-hour day)
      const nySpringStart = startOfDayInTimeZone("2026-03-08T12:00:00Z", "America/New_York");
      const nySpringEnd = endOfDayInTimeZone("2026-03-08T12:00:00Z", "America/New_York");
      expect(nySpringEnd.getTime() - nySpringStart.getTime() + 1).toBe(23 * 60 * 60 * 1000);

      // America/New_York fall back (2026-11-01 is a 25-hour day)
      const nyFallStart = startOfDayInTimeZone("2026-11-01T12:00:00Z", "America/New_York");
      const nyFallEnd = endOfDayInTimeZone("2026-11-01T12:00:00Z", "America/New_York");
      expect(nyFallEnd.getTime() - nyFallStart.getTime() + 1).toBe(25 * 60 * 60 * 1000);

      // Contiguous with next day start
      const nextDayStart = startOfDayInTimeZone("2026-11-02T12:00:00Z", "America/New_York");
      expect(nyFallEnd.getTime() + 1).toBe(nextDayStart.getTime());
    });

    test("areIntervalsOverlapping, clampDate, eachDayOfInterval", () => {
      const a = { start: new Date(2026, 0, 1), end: new Date(2026, 0, 5) };
      const touching = { start: new Date(2026, 0, 5), end: new Date(2026, 0, 10) };
      const overlapping = { start: new Date(2026, 0, 4), end: new Date(2026, 0, 10) };
      const disjoint = { start: new Date(2026, 0, 6), end: new Date(2026, 0, 10) };

      expect(areIntervalsOverlapping(a, touching)).toBe(false);
      expect(areIntervalsOverlapping(a, touching, { inclusive: true })).toBe(true);
      expect(areIntervalsOverlapping(a, overlapping)).toBe(true);
      expect(areIntervalsOverlapping(a, disjoint, { inclusive: true })).toBe(false);
      expectCoded(() => areIntervalsOverlapping(a, touching, null as never), "ERR_INVALID_ARG_TYPE", "options");
      expectCoded(() => areIntervalsOverlapping(a, touching, { inclusive: "yes" as never }), "ERR_INVALID_ARG_TYPE", "options.inclusive");
      expectCoded(() => areIntervalsOverlapping({ start: 5, end: 1 }, a), "ERR_INVALID_ARG_VALUE");

      expect(clampDate(0, { start: 2, end: 5 }).getTime()).toBe(2);
      expect(clampDate(3, { start: 2, end: 5 }).getTime()).toBe(3);
      expect(clampDate(10, { start: 2, end: 5 }).getTime()).toBe(5);
      const original = new Date(3);
      const clamped = clampDate(original, { start: 2, end: 5 });
      expect(clamped).not.toBe(original);

      const days = eachDayOfInterval({ start: new Date(2026, 0, 1, 15, 0), end: new Date(2026, 0, 5, 9, 0) }, { step: 2 });
      expect(days.map((d) => d.getDate())).toEqual([1, 3, 5]);
      expectCoded(() => eachDayOfInterval(a, { step: 0 }), "ERR_OUT_OF_RANGE", "options.step");
      expectCoded(() => eachDayOfInterval(a, null as never), "ERR_INVALID_ARG_TYPE", "options");
    });

    test("subCalendarDays and differenceInCalendarDateDays operate purely on YYYY-MM-DD", () => {
      expect(subCalendarDays("2026-03-01", 1)).toBe("2026-02-28");
      expect(subCalendarDays("2024-03-01", 1)).toBe("2024-02-29");
      expect(subCalendarDays("2026-02-28", -1)).toBe("2026-03-01");
      expectCoded(() => subCalendarDays("2026-03-01", 1.5), "ERR_INVALID_ARG_VALUE", "amount");

      expect(differenceInCalendarDateDays("2026-03-01", "2026-02-28")).toBe(1);
      expect(differenceInCalendarDateDays("2026-02-28", "2026-03-01")).toBe(-1);
      expect(Object.is(differenceInCalendarDateDays("2026-03-01", "2026-03-01"), 0)).toBe(true);
      expect(differenceInCalendarDateDays("2025-01-01", "2024-01-01")).toBe(366);
    });
  });

  describe("Group D: Security filename, relative path & CSV", () => {
    test("sanitizeFilename strips bidi spoofing, control chars, traversal, Windows reserved names and caps length", () => {
      expect(sanitizeFilename("../invoice\u202E.pdf")).toBe("_invoice.pdf");
      expect(sanitizeFilename("report:2026/Q1*.csv")).toBe("report_2026_Q1_.csv");
      expect(sanitizeFilename("CON.txt")).toBe("_CON.txt");
      expect(sanitizeFilename("nul")).toBe("_nul");
      expect(sanitizeFilename("   ...   ")).toBe("file");
      expect(sanitizeFilename("...", { fallback: "untitled" })).toBe("untitled");
      expect(sanitizeFilename("very-long-report-name.pdf", { maxLength: 10 })).toBe("very-l.pdf");
      expect(sanitizeFilename("noextensionname", { maxLength: 5 })).toBe("noext");

      expectCoded(() => sanitizeFilename(123 as never), "ERR_INVALID_ARG_TYPE", "filename");
      expectCoded(() => sanitizeFilename("a.txt", null as never), "ERR_INVALID_ARG_TYPE", "options");
      expectCoded(() => sanitizeFilename("a.txt", { replacement: "/" }), "ERR_INVALID_ARG_VALUE", "options.replacement");
      expectCoded(() => sanitizeFilename("a.txt", { fallback: "" }), "ERR_INVALID_ARG_VALUE", "options.fallback");
      expectCoded(() => sanitizeFilename("a.txt", { maxLength: 0 }), "ERR_OUT_OF_RANGE", "options.maxLength");
    });

    test("isSafeRelativePath rejects traversal, absolute, Windows drive, backslashes and bidi controls", () => {
      expect(isSafeRelativePath("uploads/2026/report.pdf")).toBe(true);
      expect(isSafeRelativePath("file.txt")).toBe(true);
      expect(isSafeRelativePath("")).toBe(false);
      expect(isSafeRelativePath(null)).toBe(false);
      expect(isSafeRelativePath("/etc/passwd")).toBe(false);
      expect(isSafeRelativePath("uploads/")).toBe(false);
      expect(isSafeRelativePath("uploads//a.txt")).toBe(false);
      expect(isSafeRelativePath("../secret.txt")).toBe(false);
      expect(isSafeRelativePath("a/./b.txt")).toBe(false);
      expect(isSafeRelativePath("a\\b.txt")).toBe(false);
      expect(isSafeRelativePath("C:file.txt")).toBe(false);
      expect(isSafeRelativePath("a/b\u0000.txt")).toBe(false);
      expect(isSafeRelativePath("a/\u202Etxt.exe")).toBe(false);
    });

    test("escapeCsvCell and formatCsvRow prevent spreadsheet formula injection while keeping numeric literals", () => {
      expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
      expect(escapeCsvCell("  +1+1")).toBe("'  +1+1");
      expect(escapeCsvCell("-1+1")).toBe("'-1+1");
      expect(escapeCsvCell("@SUM(A1:A2)")).toBe("'@SUM(A1:A2)");
      expect(escapeCsvCell("\t=1+1")).toBe("'\t=1+1");
      expect(escapeCsvCell("=SUM(A1)", { protectFormulas: false })).toBe("=SUM(A1)");
      expect(escapeCsvCell(-42.5)).toBe("-42.5");
      expect(escapeCsvCell(-10n)).toBe("-10");
      expect(escapeCsvCell(null)).toBe("");
      expect(escapeCsvCell(undefined)).toBe("");
      expect(escapeCsvCell('a, "b"\nc')).toBe('"a, ""b""\nc"');
      expect(escapeCsvCell(new Date("2026-01-15T00:00:00.000Z"))).toBe("2026-01-15T00:00:00.000Z");
      expect(escapeCsvCell(new Date(Number.NaN))).toBe("");

      expect(formatCsvRow(["Alice", -42.5, "=SUM(A1)", "a,b"])).toBe('Alice,-42.5,\'=SUM(A1),"a,b"');
      expect(formatCsvRow(["a;b", "c"], { delimiter: ";" })).toBe('"a;b";c');

      expectCoded(() => escapeCsvCell("x", { delimiter: '""' }), "ERR_INVALID_ARG_VALUE", "options.delimiter");
      expectCoded(() => escapeCsvCell("x", { delimiter: "\n" }), "ERR_INVALID_ARG_VALUE", "options.delimiter");
      expectCoded(() => escapeCsvCell("x", { protectFormulas: "yes" as never }), "ERR_INVALID_ARG_TYPE", "options.protectFormulas");
      expectCoded(() => formatCsvRow("bad" as never), "ERR_INVALID_ARG_TYPE", "values");
    });
  });

  describe("Group E: Structured errors & result ergonomics", () => {
    test("trySync and tryAsync capture outcomes without swallowing unexpected types", async () => {
      expect(trySync(() => JSON.parse('{"a":1}'))).toEqual({ ok: true, value: { a: 1 } });
      const syncFail = trySync(() => {
        throw new Error("sync boom");
      });
      expect(syncFail.ok).toBe(false);
      if (!syncFail.ok) expect((syncFail.error as Error).message).toBe("sync boom");
      expectCoded(() => trySync("bad" as never), "ERR_INVALID_ARG_TYPE", "fn");

      expect(await tryAsync(async () => 42)).toEqual({ ok: true, value: 42 });
      expect(await tryAsync(Promise.resolve("hi"))).toEqual({ ok: true, value: "hi" });
      const asyncFail = await tryAsync(Promise.reject(new Error("async boom")));
      expect(asyncFail.ok).toBe(false);
      if (!asyncFail.ok) expect((asyncFail.error as Error).message).toBe("async boom");

      let badArgErr: unknown;
      try {
        await tryAsync(123 as never);
      } catch (e) {
        badArgErr = e;
      }
      expect(hasErrorCode(badArgErr, "ERR_INVALID_ARG_TYPE")).toBe(true);
    });

    test("serializeError produces JSON-safe plain objects for coded, nested, circular and hostile errors", () => {
      const rootCause = new NumericRangeError("ERR_OUT_OF_RANGE", "size must be positive");
      const outer = Object.assign(new Error("request failed", { cause: rootCause }), {
        requestId: "req_1",
        big: 42n,
        when: new Date("2026-01-15T00:00:00.000Z"),
      });
      // Circular property
      (outer as unknown as Record<string, unknown>)["self"] = outer;
      // Hostile getter
      Object.defineProperty(outer, "hostile", {
        enumerable: true,
        get() {
          throw new Error("getter crash");
        },
      });

      const serialized = serializeError(outer);
      expect(serialized.name).toBe("Error");
      expect(serialized.message).toBe("request failed");
      expect(serialized.stack).toBeUndefined();
      expect(serialized["requestId"]).toBe("req_1");
      expect(serialized["big"]).toBe("42n");
      expect(serialized["when"]).toBe("2026-01-15T00:00:00.000Z");
      expect(serialized["self"]).toBe("[Circular]");
      expect(serialized["hostile"]).toBe("[Unreadable]");
      expect(serialized.cause).toEqual({
        name: "NumericRangeError",
        message: "size must be positive",
        code: "ERR_OUT_OF_RANGE",
        argument: "size",
      });
      // Must always be JSON.stringify safe
      expect(() => JSON.stringify(serialized)).not.toThrow();

      // Opt-in stack trace
      const withStack = serializeError(new Error("trace"), { includeStack: true });
      expect(typeof withStack.stack).toBe("string");

      // Non-error values
      expect(serializeError("raw failure")).toEqual({ name: "NonError", message: "raw failure" });
      expect(serializeError(123n)).toEqual({ name: "NonError", message: "123n" });

      // AggregateError
      const agg = new AggregateError([new TypeError("first"), "second"], "multiple");
      const serializedAgg = serializeError(agg);
      expect(serializedAgg.name).toBe("AggregateError");
      expect(serializedAgg.errors).toEqual([
        { name: "TypeError", message: "first" },
        "second",
      ]);

      expectCoded(() => serializeError(new Error("x"), null as never), "ERR_INVALID_ARG_TYPE", "options");
      expectCoded(() => serializeError(new Error("x"), { maxDepth: -1 }), "ERR_OUT_OF_RANGE", "options.maxDepth");
      expectCoded(() => serializeError(new Error("x"), { includeStack: "yes" as never }), "ERR_INVALID_ARG_TYPE", "options.includeStack");
      expect(typeof securityEntry.serializeError).toBe("function");
    });
  });

  describe("Group F: Object deleteByPath, flatten/unflatten & diffObjects", () => {
    test("deleteByPath immutably removes nested keys and array elements while rejecting unsafe keys", () => {
      const state = { user: { name: "An", age: 30 }, tags: ["a", "b", "c"], keep: { x: 1 } };
      const withoutAge = deleteByPath(state, "user.age");
      expect(withoutAge).toEqual({ user: { name: "An" }, tags: ["a", "b", "c"], keep: { x: 1 } });
      expect(state.user.age).toBe(30);
      expect(withoutAge.keep).toBe(state.keep);

      const withoutTag = deleteByPath(state, "tags[1]");
      expect(withoutTag.tags).toEqual(["a", "c"]);
      expect(state.tags).toEqual(["a", "b", "c"]);

      // Missing path leaves object intact without mutation
      expect(deleteByPath(state, "user.missing.deep")).toEqual(state);

      expectCoded(() => deleteByPath(null as never, "a"), "ERR_INVALID_ARG_TYPE", "obj");
      expectCoded(() => deleteByPath({}, ""), "ERR_INVALID_ARG_VALUE", "path");
      expectCoded(() => deleteByPath({}, "__proto__.polluted"), "ERR_UNSAFE_KEY", "path");
      expectCoded(() => deleteByPath({ d: new Date() }, "d.x"), "ERR_INVALID_ARG_TYPE");
    });

    test("flattenObject and unflattenObject round-trip cleanly and block prototype pollution", () => {
      const nested = { user: { name: "An", meta: { active: true } }, empty: {}, tags: ["x", "y"] };
      const flat = flattenObject(nested);
      expect(flat).toEqual({
        "user.name": "An",
        "user.meta.active": true,
        empty: {},
        tags: ["x", "y"],
      });
      expect(unflattenObject(flat)).toEqual(nested);

      // flattenArrays option
      expect(flattenObject({ items: [{ id: 1 }, { id: 2 }] }, { flattenArrays: true })).toEqual({
        "items.0.id": 1,
        "items.1.id": 2,
      });

      // Custom delimiter
      expect(flattenObject({ a: { b: 1 } }, { delimiter: "/" })).toEqual({ "a/b": 1 });
      expect(unflattenObject({ "a/b": 1 }, { delimiter: "/" })).toEqual({ a: { b: 1 } });

      // Circular reference detection
      const cyclic: Record<string, unknown> = { a: 1 };
      cyclic["self"] = cyclic;
      expectCoded(() => flattenObject(cyclic), "ERR_INVALID_ARG_VALUE", "obj");

      // Prototype pollution blocked
      expectCoded(() => unflattenObject({ "__proto__.polluted": true }), "ERR_UNSAFE_KEY");
      expectCoded(() => unflattenObject({ "constructor.prototype.x": 1 }), "ERR_UNSAFE_KEY");
      expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();

      // Path conflict rejected
      expectCoded(() => unflattenObject({ a: 1, "a.b": 2 }), "ERR_INVALID_ARG_VALUE");
      expectCoded(() => unflattenObject({ "a.b": 2, a: 1 }), "ERR_INVALID_ARG_VALUE");
      expectCoded(() => unflattenObject({ "a.b.c": 1 }, { maxDepth: 1 }), "ERR_OUT_OF_RANGE");
    });

    test("diffObjects reports added, removed and changed paths deterministically", () => {
      const before = {
        user: { name: "An", age: 25, role: "dev" },
        tags: ["ts"],
        same: { x: 1 },
      };
      const after = {
        user: { name: "An", age: 26, active: true },
        tags: ["ts", "node"],
        same: { x: 1 },
        extra: 42,
      };
      expect(diffObjects(before, after)).toEqual([
        { path: "extra", kind: "added", after: 42 },
        { path: "tags", kind: "changed", before: ["ts"], after: ["ts", "node"] },
        { path: "user.active", kind: "added", after: true },
        { path: "user.age", kind: "changed", before: 25, after: 26 },
        { path: "user.role", kind: "removed", before: "dev" },
      ]);

      expect(diffObjects({ a: Number.NaN }, { a: Number.NaN })).toEqual([]);
      expect(diffObjects({ a: { b: 1 } }, { a: { b: 2 } }, { delimiter: "/" })).toEqual([
        { path: "a/b", kind: "changed", before: 1, after: 2 },
      ]);

      expectCoded(() => diffObjects(null as never, {}), "ERR_INVALID_ARG_TYPE", "before");
      expectCoded(() => diffObjects({}, [] as never), "ERR_INVALID_ARG_TYPE", "after");
      expectCoded(() => diffObjects({}, {}, { delimiter: "" }), "ERR_INVALID_ARG_VALUE", "options.delimiter");
      expectCoded(() => diffObjects({}, {}, { maxDepth: 0 }), "ERR_OUT_OF_RANGE", "options.maxDepth");
    });
  });
});
