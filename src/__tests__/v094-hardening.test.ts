import {
  addBusinessDays,
  averageBig,
  averageValueInArray,
  batchAsync,
  binarySearch,
  chunk,
  createConcurrencyLimiter,
  debounce,
  deepMerge,
  differenceInBusinessDays,
  divide,
  endOfDayInTimeZone,
  endOfWeek,
  filterBy,
  findIndexes,
  firstChar,
  formatBytes,
  formatCompactNumber,
  formatCurrency,
  formatDate,
  formatDuration,
  formatNumber,
  formatPercent,
  formatRelativeTime,
  formatUnit,
  getCurrencyName,
  getCurrencySymbol,
  getErrorArgument,
  groupBy,
  hasErrorCode,
  isBusinessDay,
  isServer,
  isToday,
  isTomorrow,
  isUrl,
  isYesterday,
  listBusinessDays,
  mapConcurrent,
  mapSettledConcurrent,
  maxMoney,
  median,
  minMoney,
  nextBusinessDay,
  omit,
  parseBytes,
  percentage,
  pick,
  power,
  previousBusinessDay,
  quickSort,
  radixSort,
  randomInt,
  retry,
  sample,
  shuffle,
  sqrt,
  startOfDayInTimeZone,
  startOfWeek,
  strip,
  sumBy,
  sumValueInArray,
  throttle,
  unique,
  wait,
  withRetry,
} from "../index";
import { Decimal, ROUND_CEIL, ROUND_DOWN, ROUND_FLOOR, ROUND_HALF_DOWN, ROUND_HALF_EVEN, ROUND_HALF_UP, ROUND_UP } from "../utils/decimal";

const expectOptionsError = (fn: () => unknown): void => {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(TypeError);
  expect(hasErrorCode(caught, "ERR_INVALID_ARG_TYPE")).toBe(true);
  expect(getErrorArgument(caught)).toBe("options");
};

const expectAsyncOptionsError = async (fn: () => Promise<unknown>): Promise<void> => {
  let caught: unknown;
  try {
    await fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(TypeError);
  expect(hasErrorCode(caught, "ERR_INVALID_ARG_TYPE")).toBe(true);
  expect(getErrorArgument(caught)).toBe("options");
};

describe("v0.9.4 correctness bugfixes", () => {
  describe("endOfDayInTimeZone historical and extreme years", () => {
    it("handles years 0000–0099 without the Date.UTC 1900 shift", () => {
      expect(endOfDayInTimeZone("0050-06-15T12:00:00Z", "UTC").toISOString()).toBe("0050-06-15T23:59:59.999Z");
      expect(endOfDayInTimeZone("0000-01-01T00:00:00Z", "UTC").toISOString()).toBe("0000-01-01T23:59:59.999Z");
      // Proleptic Gregorian year 0000 is a leap year.
      expect(endOfDayInTimeZone("0000-02-28T10:00:00Z", "UTC").toISOString()).toBe("0000-02-28T23:59:59.999Z");
      expect(endOfDayInTimeZone("0000-02-29T10:00:00Z", "UTC").toISOString()).toBe("0000-02-29T23:59:59.999Z");
      // Crossing 0099-12-31 -> 0100-01-01 stays contiguous.
      const end99 = endOfDayInTimeZone("0099-12-31T12:00:00Z", "UTC");
      const start100 = startOfDayInTimeZone("0100-01-01T05:00:00Z", "UTC");
      expect(end99.toISOString()).toBe("0099-12-31T23:59:59.999Z");
      expect(end99.getTime() + 1).toBe(start100.getTime());
    });

    it("handles the upper boundary 9999-12-31 cleanly", () => {
      expect(endOfDayInTimeZone("9999-12-31T12:00:00Z", "UTC").toISOString()).toBe("9999-12-31T23:59:59.999Z");
    });
  });

  describe("sumBy single-element validation and canonicalization", () => {
    it("rejects invalid single-element inputs instead of returning them unvalidated", () => {
      for (const bad of [NaN, Infinity, -Infinity, "abc", "", {} as never]) {
        let caught: unknown;
        try {
          sumBy([bad], (x) => x);
        } catch (error) {
          caught = error;
        }
        expect(caught).toBeInstanceOf(TypeError);
        expect(hasErrorCode(caught, "ERR_INVALID_NUMBER")).toBe(true);
      }

      let overflow: unknown;
      try {
        sumBy([1n << 1_000_000n], (x) => x);
      } catch (error) {
        overflow = error;
      }
      expect(overflow).toBeInstanceOf(RangeError);
      expect(hasErrorCode(overflow, "ERR_OVERFLOW")).toBe(true);
    });

    it("canonicalizes single-element numbers, bigints and decimal strings", () => {
      expect(sumBy([], (x: number) => x)).toBe(0);
      expect(Object.is(sumBy([-0], (x) => x), 0)).toBe(true);
      expect(sumBy([42], (x) => x)).toBe(42);
      expect(sumBy([42n], (x) => x)).toBe(42n);
      expect(sumBy(["0.10"], (x) => x)).toBe("0.1");
      expect(sumBy(["-0.00"], (x) => x)).toBe("0");
      expect(sumBy(["1e2"], (x) => x)).toBe("100");
    });
  });

  describe("deepMerge circular reference protection and DAG sharing", () => {
    it("throws coded ERR_INVALID_ARG_VALUE on cyclic target or source objects", () => {
      const cyclicTarget: Record<string, unknown> = { a: 1 };
      cyclicTarget.self = cyclicTarget;

      let caught: unknown;
      try {
        deepMerge(cyclicTarget, { b: 2 });
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(RangeError);
      expect(hasErrorCode(caught, "ERR_INVALID_ARG_VALUE")).toBe(true);

      const cyclicSource: Record<string, unknown> = { nested: {} };
      (cyclicSource.nested as Record<string, unknown>).loop = cyclicSource;
      expect(() => deepMerge({ a: 1 }, cyclicSource)).toThrow(RangeError);
    });

    it("allows shared non-circular DAG references", () => {
      const shared = { x: 1, y: 2 };
      const merged = deepMerge({ a: shared, b: shared }, { b: { y: 3 } });
      expect(merged).toEqual({ a: { x: 1, y: 2 }, b: { x: 1, y: 3 } });
      expect(shared).toEqual({ x: 1, y: 2 });
    });
  });

  describe("minMoney and maxMoney sparse-slot parity", () => {
    it("rejects sparse arrays at index 0 and later indices with ERR_INVALID_ARG_TYPE", () => {
      const sparseFirst = new Array<string>(2);
      sparseFirst[1] = "1.00";
      const sparseLater = ["1.00", , "2.00"] as unknown as string[];

      for (const fn of [minMoney, maxMoney]) {
        for (const arr of [sparseFirst, sparseLater]) {
          let caught: unknown;
          try {
            fn(arr, { currency: "USD" });
          } catch (error) {
            caught = error;
          }
          expect(caught).toBeInstanceOf(TypeError);
          expect(hasErrorCode(caught, "ERR_INVALID_ARG_TYPE")).toBe(true);
          expect(getErrorArgument(caught)).toBe("amounts");
        }
      }
    });
  });
});

describe("v0.9.4 options validation and cleaning diagnostics", () => {
  const invalidOptions = [[null], ["bad"], [42], [[]]] as const;

  it.each(invalidOptions)("rejects %p options with coded ERR_INVALID_ARG_TYPE across sync APIs", (badOpt) => {
    const opt = badOpt as never;
    expectOptionsError(() => startOfWeek("2026-01-15", opt));
    expectOptionsError(() => endOfWeek("2026-01-15", opt));
    expectOptionsError(() => isToday("2026-01-15", opt));
    expectOptionsError(() => isYesterday("2026-01-15", opt));
    expectOptionsError(() => isTomorrow("2026-01-15", opt));
    expectOptionsError(() => isBusinessDay("2026-01-15", opt));
    expectOptionsError(() => addBusinessDays("2026-01-15", 1, opt));
    expectOptionsError(() => differenceInBusinessDays("2026-01-15", "2026-01-16", opt));
    expectOptionsError(() => nextBusinessDay("2026-01-15", opt));
    expectOptionsError(() => previousBusinessDay("2026-01-15", opt));
    expectOptionsError(() => listBusinessDays("2026-01-15", "2026-01-16", opt));
    expectOptionsError(() => formatDate("2026-01-15", "yyyy", opt));
    expectOptionsError(() => formatRelativeTime("2026-01-15", opt));
    expectOptionsError(() => formatDuration(1000, opt));
    expectOptionsError(() => formatNumber(1, "en-US", opt));
    expectOptionsError(() => formatCompactNumber(1, "en-US", opt));
    expectOptionsError(() => formatPercent(0.5, "en-US", opt));
    expectOptionsError(() => formatCurrency(1, "USD", "en-US", opt));
    expectOptionsError(() => formatUnit(1, "meter", "en-US", opt));
    expectOptionsError(() => formatBytes(1000, opt));
    expectOptionsError(() => parseBytes("1 KB", opt));
    expectOptionsError(() => divide(1, 2, opt));
    expectOptionsError(() => power(2, 3, opt));
    expectOptionsError(() => percentage(1, 2, opt));
    expectOptionsError(() => sqrt(4, opt));
    expectOptionsError(() => averageValueInArray([1, 2], opt));
    expectOptionsError(() => averageBig([1, 2], opt));
    expectOptionsError(() => debounce(() => {}, 10, opt));
    expectOptionsError(() => throttle(() => {}, 10, opt));
    expectOptionsError(() => mapConcurrent([1], (x) => x, opt));
    expectOptionsError(() => mapSettledConcurrent([1], (x) => x, opt));
    expectOptionsError(() => batchAsync([1], (b) => b.length, opt));
  });

  it.each(invalidOptions)("rejects %p options with coded ERR_INVALID_ARG_TYPE across async APIs", async (badOpt) => {
    const opt = badOpt as never;
    await expectAsyncOptionsError(() => wait(1, opt));
    await expectAsyncOptionsError(() => retry(() => 1, opt));
    expectOptionsError(() => withRetry(async () => 1, opt));
  });

  it("keeps isUrl non-throwing for malformed options", () => {
    expect(isUrl("https://example.com", null as never)).toBe(false);
    expect(isUrl("https://example.com", [] as never)).toBe(false);
    expect(isUrl("https://example.com", { protocols: "http:" as never })).toBe(false);
  });

  it("includes received value in cleaning assertText diagnostics", () => {
    let caught: unknown;
    try {
      strip(123 as never);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(TypeError);
    expect(hasErrorCode(caught, "ERR_INVALID_ARG_TYPE")).toBe(true);
    expect(getErrorArgument(caught)).toBe("text");
    expect((caught as Error).message).toContain("received 123");
    expect(firstChar("abc")).toBe("a");
  });
});

describe("v0.9.4 readonly parameter ergonomics", () => {
  it("works seamlessly with readonly tuples and arrays without mutating inputs", () => {
    const nums = [3, 1, 2, 1] as const;
    expect(unique(nums)).toEqual([3, 1, 2]);
    expect(chunk(nums, 2)).toEqual([[3, 1], [2, 1]]);
    expect(groupBy(nums, (n) => (n % 2 === 0 ? "even" : "odd"))).toEqual({ odd: [3, 1, 1], even: [2] });
    expect(filterBy(nums, (n, _i, arr) => n < arr.length)).toEqual([3, 1, 2, 1]);
    expect(findIndexes(nums, (n, _i, arr) => n === arr[0])).toEqual([0]);
    expect(sumValueInArray(nums)).toBe(7);
    expect(averageValueInArray(nums)).toBe(1.75);
    expect(median(nums)).toBe(1.5);
    expect(quickSort(nums)).toEqual([1, 1, 2, 3]);
    expect(radixSort(nums)).toEqual([1, 1, 2, 3]);
    expect(binarySearch([1, 2, 3] as const, 2)).toBe(1);
    expect(shuffle(nums, () => 0)).toEqual([1, 2, 1, 3]);
    expect(sample(nums, () => 0)).toBe(3);

    const keys = ["a", "c"] as const;
    expect(pick({ a: 1, b: 2, c: 3 }, keys)).toEqual({ a: 1, c: 3 });
    expect(omit({ a: 1, b: 2, c: 3 }, keys)).toEqual({ b: 2 });
  });
});

describe("v0.9.4 branch coverage hardening", () => {
  it("covers runtime isServer fallback via globalThis.Bun when process is absent", () => {
    const g = globalThis as Record<string, unknown>;
    const processDesc = Object.getOwnPropertyDescriptor(g, "process");
    const bunDesc = Object.getOwnPropertyDescriptor(g, "Bun");
    try {
      Object.defineProperty(g, "process", { configurable: true, writable: true, value: undefined });
      if (!bunDesc || bunDesc.configurable) {
        Object.defineProperty(g, "Bun", { configurable: true, writable: true, value: null });
        expect(isServer()).toBe(false);
        Object.defineProperty(g, "Bun", { configurable: true, writable: true, value: { version: "1.0.0" } });
        expect(isServer()).toBe(true);
      } else {
        // Real Bun runtime: Bun global is non-configurable and keeps isServer() true without process.
        expect(isServer()).toBe(true);
      }
    } finally {
      if (processDesc) Object.defineProperty(g, "process", processDesc);
      else delete g.process;
      if (!bunDesc || bunDesc.configurable) {
        if (bunDesc) Object.defineProperty(g, "Bun", bunDesc);
        else delete g.Bun;
      }
    }
  });

  it("covers currency symbol and display-name fallbacks for unassigned codes", () => {
    expect(getCurrencySymbol("XZZ", "en-US")).toBe("XZZ");
    expect(getCurrencyName("XZZ", "en-US")).toBe("XZZ");
  });

  it("covers random() bounds validation errors", () => {
    for (const badRandom of [() => -0.1, () => 1, () => NaN, () => "0.5" as never]) {
      let caught: unknown;
      try {
        randomInt(1, 5, badRandom);
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(RangeError);
      expect(hasErrorCode(caught, "ERR_OUT_OF_RANGE")).toBe(true);
    }
  });

  it("covers concurrent abort and synchronous-throw edge branches", async () => {
    // All tasks throw synchronously in settled mode -> hits post-loop completion launch()
    const settled = await mapSettledConcurrent(
      [1, 2],
      () => {
        throw new Error("sync");
      },
      { concurrency: 2 },
    );
    expect(settled.every((r) => r.status === "rejected")).toBe(true);

    // Abort while in-flight task is still running + second abort/rejection ignored cleanly
    const controller = new AbortController();
    let releaseTask!: () => void;
    const p = mapConcurrent(
      [1, 2],
      () =>
        new Promise<number>((resolve) => {
          releaseTask = () => resolve(1);
        }),
      { concurrency: 1, signal: controller.signal },
    );
    controller.abort(new Error("stop-now"));
    await expect(p).rejects.toThrow("stop-now");
    releaseTask();

    // createConcurrencyLimiter: task aborted while queued and task failing synchronously
    const limit = createConcurrencyLimiter(1);
    let unlock!: () => void;
    const holder = limit(() => new Promise<string>((r) => { unlock = () => r("held"); }));
    const queuedController = new AbortController();
    const abortedQueued = limit(() => "never", { signal: queuedController.signal });
    const syncFail = limit(() => { throw new Error("boom"); }).catch((err: unknown) => err);
    queuedController.abort(new Error("cancel-queued"));
    await expect(abortedQueued).rejects.toThrow("cancel-queued");
    unlock();
    await expect(holder).resolves.toBe("held");
    const syncError = await syncFail;
    expect(syncError).toBeInstanceOf(Error);
    expect((syncError as Error).message).toBe("boom");
  });

  it("covers Decimal non-finite, signed-zero, comparison and rounding edge branches", () => {
    const posInf = Decimal.nonFinite(false);
    const negInf = Decimal.nonFinite(true);
    const negZero = new Decimal(-0);
    const posZero = new Decimal(0);
    const two = new Decimal(2);

    // Copy constructor & non-finite number constructor
    expect(new Decimal(two).toFixed()).toBe("2");
    expect(new Decimal(Infinity).isFinite()).toBe(false);
    expect(new Decimal(-Infinity).isNeg()).toBe(true);

    // Zero + signed zero add/sub edge branches
    expect(negZero.add(negZero).isNeg()).toBe(true);
    expect(negZero.add(posZero).isNeg()).toBe(false);
    expect(negZero.sub(posZero).isNeg()).toBe(true);
    expect(negZero.sub(negZero).isNeg()).toBe(false);
    expect(posZero.sub(two).toFixed()).toBe("-2");
    expect(two.sub(posZero).toFixed()).toBe("2");

    // Non-finite arithmetic, cmp, toFixed, toNumber, toBigInt, sqrt, pow, mod, div
    expect(posInf.add(1).isFinite()).toBe(false);
    expect(posInf.sub(1).isFinite()).toBe(false);
    expect(posInf.mul(-2).isNeg()).toBe(true);
    expect(posInf.div(2, 10).isFinite()).toBe(false);
    expect(posZero.div(2, 10).isZero()).toBe(true);
    expect(posInf.mod(2).isFinite()).toBe(false);
    expect(posZero.mod(2).isZero()).toBe(true);
    expect(posInf.pow(2).isFinite()).toBe(false);
    expect(posInf.sqrt(10).isFinite()).toBe(false);
    expect(posZero.sqrt(10).isZero()).toBe(true);
    expect(posInf.abs().isFinite()).toBe(false);
    expect(negInf.abs().isNeg()).toBe(false);
    expect(posInf.negated().isNeg()).toBe(true);
    expect(posInf.toFixed()).toBe("Infinity");
    expect(negInf.toFixed()).toBe("-Infinity");
    expect(posInf.toNumber()).toBe(Infinity);
    expect(negInf.toNumber()).toBe(-Infinity);
    expect(Object.is(negZero.toNumber(), -0)).toBe(true);
    expect(() => posInf.toBigInt()).toThrow(RangeError);
    expect(posInf.isInteger()).toBe(false);
    expect(posInf.decimalPlaces()).toBe(0);

    // Non-finite comparisons
    expect(two.cmp(posInf)).toBe(-1);
    expect(two.cmp(negInf)).toBe(1);
    expect(posInf.cmp(two)).toBe(1);
    expect(negInf.cmp(two)).toBe(-1);
    expect(posInf.cmp(posInf)).toBe(0);
    expect(negInf.cmp(posInf)).toBe(-1);
    expect(posInf.cmp(negInf)).toBe(1);

    // Directed div rounding modes & tiny toDecimalPlaces underflow branch
    expect(new Decimal(1).div(3, 4, ROUND_UP).toFixed()).toBe("0.3334");
    expect(new Decimal(1).div(3, 4, ROUND_DOWN).toFixed()).toBe("0.3333");
    expect(new Decimal(1).div(3, 4, ROUND_CEIL).toFixed()).toBe("0.3334");
    expect(new Decimal(-1).div(3, 4, ROUND_FLOOR).toFixed()).toBe("-0.3334");
    expect(new Decimal(1).div(2, 1, ROUND_HALF_DOWN).toFixed()).toBe("0.5");
    expect(new Decimal(5).div(2, 1, ROUND_HALF_EVEN).toFixed()).toBe("2");
    expect(new Decimal(5).div(2, 1, ROUND_HALF_UP).toFixed()).toBe("3");
    expect(new Decimal("0.00001").toDecimalPlaces(1, ROUND_UP).toFixed()).toBe("0.1");
    expect(new Decimal("-0.00001").toDecimalPlaces(1, ROUND_FLOOR).toFixed()).toBe("-0.1");
    expect(new Decimal("0.00001").toDecimalPlaces(1, ROUND_DOWN).toFixed()).toBe("0");
    expect(new Decimal("1e200000").pow(3, 10).isFinite()).toBe(false);
  });
});
