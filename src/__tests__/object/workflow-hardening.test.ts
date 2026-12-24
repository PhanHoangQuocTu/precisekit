import {
  addMoney,
  areIntervalsOverlapping,
  clampDate,
  createMoneyHelper,
  createRateLimiter,
  deleteByPath,
  diffObjects,
  eachDayOfInterval,
  escapeCsvCell,
  flattenObject,
  formatMoney,
  hasErrorCode,
  maxMoney,
  memoizeAsync,
  minMoney,
  pollUntil,
  sanitizeFilename,
  serializeError,
  splitMoney,
  toMinorUnits,
  unflattenObject,
  wait,
} from "../../index";

const expectCode = (fn: () => unknown, code: string) => {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(hasErrorCode(caught, code as never)).toBe(true);
};

describe("v0.9.1 bug fixes and edge-branch hardening", () => {
  describe("money custom currency roundingMode validation fix", () => {
    test("rejects invalid roundingMode consistently for both supported and custom currencies", () => {
      const badCustom = { currency: "PTS", fractionDigits: 3, roundingMode: "bogus" as never };
      const badStandard = { currency: "USD", roundingMode: "bogus" as never };

      expectCode(() => toMinorUnits("1.000", badCustom), "ERR_OUT_OF_RANGE");
      expectCode(() => toMinorUnits("1.00", badStandard), "ERR_OUT_OF_RANGE");
      expectCode(() => addMoney("1.000", "2.000", badCustom), "ERR_OUT_OF_RANGE");
      expectCode(() => splitMoney("3.000", 3, badCustom), "ERR_OUT_OF_RANGE");
      expectCode(() => formatMoney("1.000", badCustom), "ERR_OUT_OF_RANGE");
      expectCode(() => createMoneyHelper(badCustom), "ERR_OUT_OF_RANGE");

      // Valid roundingMode on custom currency works as expected
      expect(toMinorUnits("1.2345", { currency: "PTS", fractionDigits: 3, roundingMode: "half-up" })).toBe(1235n);
    });

    test("minMoney, maxMoney and createMoneyHelper edge validation", () => {
      const usd = { currency: "USD" };
      expectCode(() => minMoney("not-array" as never, usd), "ERR_INVALID_ARG_TYPE");
      expectCode(() => maxMoney([], usd), "ERR_OUT_OF_RANGE");

      const helper = createMoneyHelper({ currency: "USD" });
      expect(helper.add("1.005", "1.005", { roundingMode: "half-up" })).toBe("2.02");
      expectCode(() => helper.round("1.005"), "ERR_OUT_OF_RANGE");
    });
  });

  describe("async resilience edge branches", () => {
    test("createRateLimiter handles maxQueue: 0 and cleans up timers when all queued items abort", async () => {
      const zeroQueue = createRateLimiter({ limit: 1, windowMs: 30, maxQueue: 0 });
      expect(await zeroQueue(() => "first")).toBe("first");
      const rejected = zeroQueue(() => "second").then(() => null, (e: unknown) => e);
      expect(hasErrorCode(await rejected, "ERR_OUT_OF_RANGE")).toBe(true);

      const rate = createRateLimiter({ limit: 1, windowMs: 200 });
      expect(await rate(() => "ok")).toBe("ok");
      const ac = new AbortController();
      const queued = rate(() => "never", { signal: ac.signal }).then(() => null, (e: unknown) => e);
      expect(rate.pendingCount).toBe(1);
      ac.abort(new Error("cleared"));
      expect(((await queued) as Error).message).toBe("cleared");
      expect(rate.pendingCount).toBe(0);
    });

    test("memoizeAsync supports 0-arg calls and custom resolvers", async () => {
      let calls = 0;
      const zeroArg = memoizeAsync(async () => ++calls);
      expect(await zeroArg()).toBe(1);
      expect(await zeroArg()).toBe(1);

      const withResolver = memoizeAsync(
        async (a: number, b: number) => a + b + ++calls,
        { resolver: (a, b) => `${a}:${b}` },
      );
      expect(await withResolver(1, 2)).toBe(5);
      expect(await withResolver(1, 2)).toBe(5);
      expect(withResolver.delete("1:2")).toBe(true);
      expect(await withResolver(1, 2)).toBe(6);

      expectCode(() => memoizeAsync(async () => 1, { resolver: "bad" as never }), "ERR_INVALID_ARG_TYPE");
    });

    test("pollUntil handles pre-aborted signal, mid-attempt abort, fn rejection, negative dynamic interval and delay exceeding remaining timeout", async () => {
      const pre = new AbortController();
      pre.abort(new Error("already stopped"));
      await expect(pollUntil(() => true, { signal: pre.signal })).rejects.toThrow("already stopped");

      // Abort while fn is pending inside raceTimeout
      const mid = new AbortController();
      const midPromise = pollUntil(
        async () => {
          await wait(100);
          return false;
        },
        { timeoutMs: 200, intervalMs: 5, signal: mid.signal },
      );
      setTimeout(() => mid.abort(new Error("mid-flight abort")), 10);
      await expect(midPromise).rejects.toThrow("mid-flight abort");

      // Rejection from fn inside raceTimeout propagates cleanly
      await expect(
        pollUntil(
          async () => {
            throw new Error("fn crashed");
          },
          { timeoutMs: 100, intervalMs: 5 },
        ),
      ).rejects.toThrow("fn crashed");

      // Negative interval from dynamic intervalMs function rejects with ERR_OUT_OF_RANGE
      let negErr: unknown;
      try {
        await pollUntil(() => false, { intervalMs: () => -5, maxAttempts: 3 });
      } catch (e) {
        negErr = e;
      }
      expect(hasErrorCode(negErr, "ERR_OUT_OF_RANGE")).toBe(true);

      // Delay larger than remaining timeout times out cleanly with ERR_TIMEOUT
      let delayTimeoutErr: unknown;
      try {
        await pollUntil(() => false, { intervalMs: 500, timeoutMs: 15 });
      } catch (e) {
        delayTimeoutErr = e;
      }
      expect(hasErrorCode(delayTimeoutErr, "ERR_TIMEOUT")).toBe(true);
    });
  });

  describe("serializeError deep & hostile edge branches", () => {
    test("handles non-errors, RegExp, Invalid Date, symbols, nested errors, depth limits, circular causes and hostile getters", () => {
      expect(serializeError(null)).toEqual({ name: "NonError", message: "null" });
      expect(serializeError(undefined)).toEqual({ name: "NonError", message: "undefined" });
      expect(serializeError(Symbol("tag"))).toEqual({ name: "NonError", message: "Symbol(tag)" });
      expect(serializeError({ a: 1, b: [2, 3] })).toEqual({ name: "NonError", message: '{"a":1,"b":[2,3]}' });

      // Hostile object whose name getter throws
      const hostileLike = {};
      Object.defineProperty(hostileLike, "name", {
        enumerable: true,
        get() {
          throw new Error("no name");
        },
      });
      const hostileResult = serializeError(hostileLike);
      expect(hostileResult.name).toBe("NonError");
      expect(hostileResult.message).toContain("[Unreadable]");

      // Rich custom properties: RegExp, Invalid Date, NaN, Infinity, symbol, fn, nested Error, __proto__, maxDepth
      const nestedErr = new RangeError("inner");
      const deepObj: Record<string, unknown> = { l1: { l2: { l3: "deep" } } };
      Object.defineProperty(deepObj, "__proto__", { value: { evil: true }, enumerable: true });
      const err = Object.assign(new Error("outer"), {
        regex: /abc/gi,
        badDate: new Date(Number.NaN),
        notNum: Number.NaN,
        inf: Number.POSITIVE_INFINITY,
        sym: Symbol("s"),
        fn: () => 1,
        list: [1, { nested: "ok" }],
        inner: nestedErr,
        deep: deepObj,
      });

      const out = serializeError(err, { maxDepth: 2 });
      expect(out["regex"]).toBe("/abc/gi");
      expect(out["badDate"]).toBe("Invalid Date");
      expect(out["notNum"]).toBe("NaN");
      expect(out["inf"]).toBe("Infinity");
      expect(out["sym"]).toBe("Symbol(s)");
      expect(typeof out["fn"]).toBe("string");
      expect(out["inner"]).toEqual({ name: "RangeError", message: "inner" });
      expect((out["deep"] as Record<string, unknown>)["l1"]).toBe("[MaxDepth]");
      expect(() => JSON.stringify(out)).not.toThrow();

      // includeCustomProperties: false and maxDepth: 0
      const stripped = serializeError(err, { includeCustomProperties: false });
      expect(stripped["regex"]).toBeUndefined();
      const depth0 = serializeError(new Error("top", { cause: new Error("hidden") }), { maxDepth: 0 });
      expect(depth0.cause).toBeUndefined();

      // Circular cause and hostile cause/errors getters
      const cyclicCause = new Error("loop");
      (cyclicCause as { cause?: unknown }).cause = cyclicCause;
      expect(serializeError(cyclicCause).cause).toBe("[Circular]");

      const hostileMeta = new Error("bad meta");
      Object.defineProperty(hostileMeta, "cause", { get() { throw new Error("boom"); } });
      Object.defineProperty(hostileMeta, "errors", { get() { throw new Error("boom"); } });
      const metaOut = serializeError(hostileMeta);
      expect(metaOut.cause).toBe("[Unreadable]");
      expect(metaOut.errors).toEqual(["[Unreadable]"]);

      expectCode(() => serializeError(new Error("x"), { includeCustomProperties: "no" as never }), "ERR_INVALID_ARG_TYPE");
    });
  });

  describe("object, security and date defensive branches", () => {
    test("flattenObject, unflattenObject, diffObjects and deleteByPath validation and edge cases", () => {
      expectCode(() => flattenObject([] as never), "ERR_INVALID_ARG_TYPE");
      expectCode(() => flattenObject({}, null as never), "ERR_INVALID_ARG_TYPE");
      expectCode(() => flattenObject({}, { delimiter: "" }), "ERR_INVALID_ARG_VALUE");
      expectCode(() => flattenObject({}, { maxDepth: 0 }), "ERR_OUT_OF_RANGE");
      expectCode(() => flattenObject({}, { flattenArrays: "yes" as never }), "ERR_INVALID_ARG_TYPE");

      expect(flattenObject({ emptyArr: [], matrix: [[1, 2]] }, { flattenArrays: true })).toEqual({
        emptyArr: [],
        "matrix.0.0": 1,
        "matrix.0.1": 2,
      });
      expect(flattenObject({ a: { b: { c: 1 } } }, { maxDepth: 1 })).toEqual({
        "a.b": { c: 1 },
      });

      expectCode(() => unflattenObject(null as never), "ERR_INVALID_ARG_TYPE");
      expectCode(() => unflattenObject({}, null as never), "ERR_INVALID_ARG_TYPE");
      expectCode(() => unflattenObject({}, { delimiter: "" }), "ERR_INVALID_ARG_VALUE");
      expectCode(() => unflattenObject({}, { maxDepth: 101 }), "ERR_OUT_OF_RANGE");

      // Circular plain objects in diffObjects terminate safely
      const c1: Record<string, unknown> = { a: 1 };
      c1["self"] = c1;
      const c2: Record<string, unknown> = { a: 2 };
      c2["self"] = c2;
      expect(diffObjects(c1, c2)).toEqual([{ path: "a", kind: "changed", before: 1, after: 2 }]);
      expectCode(() => diffObjects({}, {}, null as never), "ERR_INVALID_ARG_TYPE");

      // deleteByPath on out-of-bounds array index & primitive intermediate
      expect(deleteByPath({ list: [1, 2] }, "list[5]")).toEqual({ list: [1, 2] });
      expect(deleteByPath({ a: 42 }, "a.b")).toEqual({ a: 42 });
    });

    test("security CSV & filename and date interval defensive branches", () => {
      expectCode(() => escapeCsvCell("x", null as never), "ERR_INVALID_ARG_TYPE");
      expect(escapeCsvCell({ toString: () => "=1+1" })).toBe("'=1+1");
      expect(sanitizeFilename("abcdef.verylongextension", { maxLength: 6 })).toBe("abcdef");

      expectCode(() => areIntervalsOverlapping(null as never, { start: 1, end: 2 }), "ERR_INVALID_ARG_TYPE");
      expectCode(() => clampDate(1, null as never), "ERR_INVALID_ARG_TYPE");
      expectCode(
        () => eachDayOfInterval({ start: new Date(1000, 0, 1), end: new Date(5000, 0, 1) }),
        "ERR_OUT_OF_RANGE",
      );
    });
  });
});
