import {
  capitalize,
  createRateLimiter,
  diffObjects,
  formatMoney,
  getErrorArgument,
  hasErrorCode,
  maskString,
  memoize,
  parseLocalizedCurrency,
  reverseText,
  setByPath,
  shortenString,
  summary,
  toMinorUnits,
  truncateText,
  wait,
  withTimeout,
} from "../../index";

const expectErrorInfo = (fn: () => unknown, code: string, arg?: string, snippet?: string) => {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(hasErrorCode(caught, code as never)).toBe(true);
  if (arg !== undefined) expect(getErrorArgument(caught)).toBe(arg);
  if (snippet !== undefined) expect((caught as Error).message).toContain(snippet);
};

describe("v0.9.2 performance fast paths & validation message polish", () => {
  describe("checkBigInt & money fast paths", () => {
    test("toMinorUnits fast path matches general decimal path across signs, scales and edge inputs", () => {
      const usd = { currency: "USD" };
      expect(toMinorUnits("1234.50", usd)).toBe(123450n);
      expect(toMinorUnits("+12.3", usd)).toBe(1230n);
      expect(toMinorUnits("-12.3", usd)).toBe(-1230n);
      expect(toMinorUnits("0", usd)).toBe(0n);
      expect(toMinorUnits("-0.00", usd)).toBe(0n);
      expect(toMinorUnits("+0.0", usd)).toBe(0n);
      expect(toMinorUnits("1.2300", usd)).toBe(123n);
      expect(toMinorUnits("1.23e2", usd)).toBe(12300n);
      expect(toMinorUnits("50000", { currency: "VND" })).toBe(50000n);
      expect(toMinorUnits("1.123456789012345678", { currency: "WEI", fractionDigits: 18 })).toBe(
        1123456789012345678n,
      );
      expectErrorInfo(() => toMinorUnits("1.234", usd), "ERR_OUT_OF_RANGE");

      // Huge BigInt limits still enforce both positive and negative overflow bounds
      const over = 1n << 996_578n;
      expectErrorInfo(() => summary(over, 0n), "ERR_OVERFLOW");
      expectErrorInfo(() => summary(-over, 0n), "ERR_OVERFLOW");
    });

    test("formatMoney fast LRU cache handles recency updates, >64 evictions and custom Intl options", () => {
      expect(formatMoney("1234.50", { currency: "USD", locale: "en-US" })).toBe("$1,234.50");
      expect(formatMoney("1234.50", { currency: "USD", locale: "en-US" })).toBe("$1,234.50");
      expect(formatMoney("1234.50", { currency: "EUR", locale: "de-DE" }).replace(/\s/g, " ")).toBe("1.234,50 €");
      // Touch en-US/USD again to exercise non-tail recency move
      expect(formatMoney("99.95", { currency: "USD", locale: "en-US" })).toBe("$99.95");

      // Overflow the 64-entry fast cache with custom codes; prefixes ZXA..ZZZ are not ISO 4217 codes.
      const prefixes = ["ZX", "ZY", "ZZ"];
      for (let i = 0; i < 78; i++) {
        const code = `${prefixes[Math.floor(i / 26)]}${String.fromCharCode(65 + (i % 26))}`;
        const out = formatMoney("10", { currency: code, fractionDigits: 2, locale: "en-US" });
        expect(out).toContain("10.00");
      }
      // Entries evicted from the cache must still format identically when rebuilt.
      expect(formatMoney("10", { currency: "ZXA", fractionDigits: 2, locale: "en-US" })).toContain("10.00");

      // Custom formatting options bypass fast key and use full Intl options accurately
      expect(
        formatMoney("-1234.50", {
          currency: "USD",
          locale: "en-US",
          currencySign: "accounting",
          useGrouping: false,
        }),
      ).toBe("($1234.50)");
    });
  });

  describe("ASCII text fast paths & Unicode parity", () => {
    test("truncateText, shortenString, maskString, capitalize and reverseText preserve exact Unicode & ASCII behavior", () => {
      expect(reverseText("")).toBe("");
      expect(reverseText("a")).toBe("a");
      expect(reverseText("PreciseKit")).toBe("tiKesicerP");
      expect(reverseText("a\r\nb")).toBe("b\r\na");
      expect(reverseText("👨‍👩‍👧‍👦🇻🇳e\u0301")).toBe("e\u0301🇻🇳👨‍👩‍👧‍👦");

      expect(capitalize("")).toBe("");
      expect(capitalize("a")).toBe("A");
      expect(capitalize("Already")).toBe("Already");
      expect(capitalize("123abc")).toBe("123abc");
      expect(capitalize("istanbul")).toBe("i".toLocaleUpperCase() + "stanbul");
      expect(capitalize("preciseKit")).toBe("PreciseKit");
      expect(capitalize("e\u0301cole")).toBe("E\u0301cole");
      expect(capitalize("istanbul", "tr-TR")).toBe("İstanbul");

      expect(truncateText("hello world", 8)).toBe("hello...");
      expect(shortenString("abcdefghijkl", { startLength: 3, endLength: 3 })).toBe("abc...jkl");
      expect(maskString("4111222233334444")).toBe("************4444");
    });

    test("polished validation messages include argument names and received values", () => {
      expectErrorInfo(() => truncateText(123 as never, 2, null as never), "ERR_INVALID_ARG_TYPE", "text", "received 123");
      expectErrorInfo(() => truncateText("abc", -1, null as never), "ERR_OUT_OF_RANGE", "maxLength", "received -1");
      expectErrorInfo(() => shortenString(123 as never, null as never), "ERR_INVALID_ARG_TYPE", "text", "received 123");
      expectErrorInfo(() => maskString(123 as never, null as never), "ERR_INVALID_ARG_TYPE", "text", "received 123");
      expectErrorInfo(() => truncateText("abc", 2, null as never), "ERR_INVALID_ARG_TYPE", "options", "received null");
      expectErrorInfo(() => shortenString("abc", [] as never), "ERR_INVALID_ARG_TYPE", "options", "received an array");
      expectErrorInfo(() => maskString("abc", "bad" as never), "ERR_INVALID_ARG_TYPE", "options", 'received "bad"');
      expectErrorInfo(() => truncateText("abc", 2, { ellipsis: 123 as never }), "ERR_INVALID_ARG_TYPE", "options.ellipsis", "received 123");
      expectErrorInfo(() => maskString("abc", { mask: "**" }), "ERR_INVALID_ARG_VALUE", "options.mask", 'received "**"');

      expectErrorInfo(() => memoize(() => 1, null as never), "ERR_INVALID_ARG_TYPE", "options", "received null");
      expectErrorInfo(() => memoize(() => 1, [] as never), "ERR_INVALID_ARG_TYPE", "options", "received an array");
      expectErrorInfo(() => memoize(() => 1, { maxSize: 0 }), "ERR_OUT_OF_RANGE", "maxSize", "received 0");
      expectErrorInfo(() => withTimeout(Promise.resolve(1), 10, 123 as never), "ERR_INVALID_ARG_TYPE", "options", "received 123");
      expectErrorInfo(() => withTimeout(Promise.resolve(1), 10, [] as never), "ERR_INVALID_ARG_TYPE", "options", "received an array");
      expectErrorInfo(() => withTimeout(Promise.resolve(1), 10, { message: 99 as never }), "ERR_INVALID_ARG_TYPE", "options.message", "received 99");

      expectErrorInfo(
        () => parseLocalizedCurrency("$10", { locale: "en-US", currency: "ZZZ" }),
        "ERR_OUT_OF_RANGE",
        undefined,
        '"ZZZ"',
      );
      expectErrorInfo(
        () => parseLocalizedCurrency("$10", { locale: "en-US", currency: "USD", currencyDisplay: "bad" as never }),
        "ERR_OUT_OF_RANGE",
        "options.currencyDisplay",
        '"bad"',
      );
      expectErrorInfo(
        () => parseLocalizedCurrency("$10", { locale: "en-US", currency: "USD", currencySign: "bad" as never }),
        "ERR_OUT_OF_RANGE",
        "options.currencySign",
        '"bad"',
      );
    });

    test("wait negative time reports received value", async () => {
      let caught: unknown;
      try {
        await wait(-5);
      } catch (e) {
        caught = e;
      }
      expect(hasErrorCode(caught, "ERR_OUT_OF_RANGE")).toBe(true);
      expect(getErrorArgument(caught)).toBe("time");
      expect((caught as Error).message).toContain("-5");
    });
  });

  describe("createRateLimiter O(1) cursor compaction & diffObjects reference fast path", () => {
    test("createRateLimiter compacts timestamp and queue cursors cleanly across >64 items", async () => {
      const limiter = createRateLimiter({ limit: 70, windowMs: 25 });
      const results = await Promise.all(
        Array.from({ length: 145 }, (_, index) => limiter(() => index)),
      );
      expect(results).toHaveLength(145);
      expect(results[0]).toBe(0);
      expect(results[144]).toBe(144);
      expect(limiter.pendingCount).toBe(0);
      await wait(35);
      expect(limiter.remainingCount).toBe(70);

      // Trigger partial timestamp compaction (tsHead >= 64 while newer entries remain active)
      const partialLimiter = createRateLimiter({ limit: 80, windowMs: 80 });
      await Promise.all(Array.from({ length: 66 }, (_, i) => partialLimiter(() => i)));
      await wait(45);
      await Promise.all(Array.from({ length: 5 }, (_, i) => partialLimiter(() => i)));
      await wait(45);
      expect(partialLimiter.remainingCount).toBe(75);
    });

    test("diffObjects skips identical object references in O(1) and ignores non-enumerable own keys", () => {
      const bigShared = Object.fromEntries(Array.from({ length: 200 }, (_, i) => [`k${i}`, { nested: i }]));
      const before = { shared: bigShared, meta: { version: 1 } };
      const after = setByPath(before, "meta.version", 2);
      expect(before.shared).toBe(after.shared);
      expect(diffObjects(before, before)).toEqual([]);
      expect(diffObjects(before, after)).toEqual([
        { path: "meta.version", kind: "changed", before: 1, after: 2 },
      ]);

      const withHiddenBefore: Record<string, unknown> = { a: 1 };
      Object.defineProperty(withHiddenBefore, "secret", { value: 10, enumerable: false });
      expect(diffObjects(withHiddenBefore, { a: 1, secret: 20 })).toEqual([
        { path: "secret", kind: "added", after: 20 },
      ]);

      const withHiddenAfter: Record<string, unknown> = { a: 1 };
      Object.defineProperty(withHiddenAfter, "secret", { value: 20, enumerable: false });
      expect(diffObjects({ a: 1, secret: 10 }, withHiddenAfter)).toEqual([
        { path: "secret", kind: "removed", before: 10 },
      ]);
    });
  });
});
