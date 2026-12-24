import { getCountryCurrencies, getCurrencyName, getCurrencySymbol } from "../../modules/formatter/currency";
import { createConcurrencyLimiter } from "../../modules/function/concurrent";
import { createArrayNormalizer, createRecordNormalizer, normalizeRecord } from "../../modules/normalization";
import { hasErrorCode } from "../../utils/errors";

describe("v1.2.2 branch coverage hardening", () => {
  describe("formatter/currency edge branches", () => {
    it("covers default locale/display parameters and unknown region fallback", () => {
      expect(getCurrencySymbol("usd")).toBe("$");
      expect(getCurrencySymbol("usd", "en-US", "narrowSymbol")).toBe("$");
      expect(getCurrencyName("usd")).toBe("US Dollar");
      expect(getCountryCurrencies("zz")).toEqual([]);
      expect(() => getCountryCurrencies(123 as unknown as string)).toThrow(TypeError);
      expect(() => getCountryCurrencies("USA")).toThrow(RangeError);
    });
  });

  describe("function/concurrent createConcurrencyLimiter edge branches", () => {
    it("handles sync throw, empty clear, queued clear, and queued abort cleanly", async () => {
      const limiter = createConcurrencyLimiter(1);
      expect(limiter.clear()).toBe(0);
      expect(limiter.activeCount).toBe(0);
      expect(limiter.pendingCount).toBe(0);

      // Sync throw releases the active slot immediately for subsequent work.
      await expect(
        limiter(() => {
          throw new Error("sync boom");
        }),
      ).rejects.toThrow("sync boom");
      expect(limiter.activeCount).toBe(0);

      // Pre-aborted signal rejects immediately without scheduling.
      const preAborted = new AbortController();
      preAborted.abort(new Error("already aborted"));
      await expect(limiter(() => "never", { signal: preAborted.signal })).rejects.toThrow("already aborted");

      // Queue two tasks behind a blocker; abort one and clear the other.
      let releaseBlocker!: () => void;
      const blockerDone = limiter(
        () =>
          new Promise<string>((resolve) => {
            releaseBlocker = () => resolve("first");
          }),
      );

      const abortQueued = new AbortController();
      const queuedAborted = limiter(() => "second", { signal: abortQueued.signal });
      const queuedCleared = limiter(() => "third");
      expect(limiter.activeCount).toBe(1);
      expect(limiter.pendingCount).toBe(2);

      abortQueued.abort(new Error("cancelled while queued"));
      await expect(queuedAborted).rejects.toThrow("cancelled while queued");
      expect(limiter.pendingCount).toBe(1);

      expect(limiter.clear(new Error("shutdown"))).toBe(1);
      await expect(queuedCleared).rejects.toThrow("shutdown");
      expect(limiter.pendingCount).toBe(0);

      // clear() without custom reason rejects queued tasks with an AbortError.
      const queuedDefaultAbort = limiter(() => "fourth");
      expect(limiter.clear()).toBe(1);
      await expect(queuedDefaultAbort).rejects.toMatchObject({ name: "AbortError" });

      releaseBlocker();
      await expect(blockerDone).resolves.toBe("first");
      expect(limiter.activeCount).toBe(0);
    });

    it("rejects invalid limiter options with coded ERR_INVALID_ARG_TYPE", () => {
      const limiter = createConcurrencyLimiter(1);
      expect(() => limiter(() => 1, null as unknown as { signal?: AbortSignal })).toThrow(TypeError);
      try {
        limiter(() => 1, [] as unknown as { signal?: AbortSignal });
      } catch (error) {
        expect(hasErrorCode(error, "ERR_INVALID_ARG_TYPE")).toBe(true);
      }
    });
  });

  describe("normalization compiled schema & defensive branches", () => {
    it("handles optional, nullable, nested errorless failure, accessors, symbol keys and proxy throws", () => {
      const normalizeChild = createRecordNormalizer({
        code: (v: unknown) => (typeof v === "string" && v.length > 0 ? v : null),
      });
      const normalizeUser = createRecordNormalizer(
        {
          nickname: { normalize: (v: unknown) => String(v), optional: true },
          deletedAt: { normalize: (v: unknown) => String(v), nullable: true },
          child: normalizeChild,
        },
        { unknownKeys: "reject" },
      );

      // Optional undefined + nullable null succeed cleanly.
      const ok = normalizeUser({ nickname: undefined, deletedAt: null, child: { code: "A1" } });
      expect(ok).toEqual({
        success: true,
        data: { nickname: undefined, deletedAt: null, child: { code: "A1" } },
      });

      // Accessor property and unknown symbol key are reported safely without invoking getter.
      let getterCalled = false;
      const sym = Symbol("extra");
      const hostile: Record<PropertyKey, unknown> = {
        nickname: undefined,
        deletedAt: null,
        child: { code: "A1" },
        [sym]: 1,
      };
      Object.defineProperty(hostile, "trap", {
        enumerable: true,
        get() {
          getterCalled = true;
          return "secret";
        },
      });
      const rejected = normalizeUser(hostile);
      expect(getterCalled).toBe(false);
      expect(rejected.success).toBe(false);
      if (!rejected.success) {
        expect(rejected.errors.some((e) => e.code === "ACCESSOR")).toBe(true);
        expect(rejected.errors.some((e) => e.code === "UNKNOWN_FIELD")).toBe(true);
      }

      // Proxy throwing inside Reflect.ownKeys produces INVALID_RECORD without leaking exception.
      const throwingProxy = new Proxy(
        { nickname: undefined, deletedAt: null, child: { code: "A1" } },
        {
          ownKeys() {
            throw new Error("proxy boom");
          },
        },
      );
      const proxyRes = normalizeUser(throwingProxy);
      expect(proxyRes.success).toBe(false);
      if (!proxyRes.success) {
        expect(proxyRes.errors[0]?.code).toBe("INVALID_RECORD");
      }
    });

    it("falls back cleanly when schema cannot be pre-compiled and handles nested array errors", () => {
      const badSchema = { bad: 123 } as unknown as Parameters<typeof createRecordNormalizer>[0];
      const fallbackNormalizer = createRecordNormalizer(badSchema);
      const res = fallbackNormalizer({ bad: "x" });
      expect(res.success).toBe(false);

      // Proxy throwing inside tryCompileRecordSchema falls back safely to normalizeRecord.
      const throwingSchema = new Proxy({}, { ownKeys() { throw new Error("schema trap"); } }) as Parameters<typeof createRecordNormalizer>[0];
      expect(createRecordNormalizer(throwingSchema)({}).success).toBe(false);

      // Nested array normalizer preserves numeric element index in error path.
      const emptyFailChild = createArrayNormalizer((v: unknown) =>
        normalizeRecord(v, { id: (x: unknown) => (typeof x === "number" ? x : null) }),
      );
      const nestedRes = createRecordNormalizer({ items: emptyFailChild })({ items: [{ id: "nope" }] });
      expect(nestedRes.success).toBe(false);
      if (!nestedRes.success) {
        expect(nestedRes.errors[0]?.path).toEqual(["items", 0, "id"]);
      }
    });
  });
});
