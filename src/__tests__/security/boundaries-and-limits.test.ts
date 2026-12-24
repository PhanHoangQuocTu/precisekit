import {
  addBusinessDays,
  amortizeLoan,
  batchAsyncIterable,
  compoundInterest,
  createConcurrencyLimiter,
  createRateLimiter,
  createTokenBucket,
  getErrorCode,
  hasErrorCode,
  isAbortError,
  mapAsyncIterable,
  parseCsv,
  redactSensitiveFields,
  safeJsonParse,
  sanitizeUrlForLogging,
  serializeError,
  splitMoney,
} from "../../index";

describe("PK08: Security boundaries, resource limits, error codes & no-secret-leakage", () => {
  it("enforces money and financial resource limits before large allocations with stable error codes", () => {
    const cases: Array<[string, () => unknown, string]> = [
      ["splitMoney parts > 1_000_000", () => splitMoney("100.00", 1_000_001, { currency: "USD" }), "ERR_OUT_OF_RANGE"],
      ["splitMoney parts = 0", () => splitMoney("100.00", 0, { currency: "USD" }), "ERR_OUT_OF_RANGE"],
      ["amortizeLoan months > 1200", () => amortizeLoan("100.00", "0.05", 1201, { currency: "USD" }), "ERR_OUT_OF_RANGE"],
      ["amortizeLoan huge exponent", () => amortizeLoan("100.00", "1e200000", 12, { currency: "USD" }), "ERR_OVERFLOW"],
      ["compoundInterest periods > 10000", () => compoundInterest("100.00", "0.05", 100, { currency: "USD", compoundsPerYear: 101 }), "ERR_OUT_OF_RANGE"],
      ["compoundInterest huge exponent", () => compoundInterest("100.00", "1e200000", 2, { currency: "USD" }), "ERR_OVERFLOW"],
      ["compoundInterest non-integer periods", () => compoundInterest("100.00", "0.05", "0.5", { currency: "USD", compoundsPerYear: 1 }), "ERR_NOT_INTEGER"],
    ];

    for (const [label, run, expectedCode] of cases) {
      let caught: unknown;
      try {
        run();
      } catch (err) {
        caught = err;
      }
      expect({ label, code: getErrorCode(caught) }).toEqual({ label, code: expectedCode });
    }
  });

  it("enforces calendar date bounds (0000-01-01..9999-12-31) with stable error codes", () => {
    expect(() => addBusinessDays("9999-12-31", 1)).toThrow(RangeError);
    expect(() => addBusinessDays("0000-01-01", -1)).toThrow(RangeError);
    try {
      addBusinessDays("9999-12-31", 10);
      throw new Error("expected throw");
    } catch (err) {
      expect(hasErrorCode(err, "ERR_OUT_OF_RANGE")).toBe(true);
    }
  });

  it("enforces stream and limiter bounds and preserves AbortError semantics", async () => {
    expect(() => mapAsyncIterable([1], (x) => x, { concurrency: 0 })).toThrow(RangeError);
    expect(() => batchAsyncIterable([1], { batchSize: 0 })).toThrow(RangeError);
    expect(() => createConcurrencyLimiter(0)).toThrow(RangeError);
    expect(() => createRateLimiter({ limit: 0, windowMs: 100 })).toThrow(RangeError);
    expect(() => createTokenBucket({ capacity: 0, refillTokens: 1, refillIntervalMs: 100 })).toThrow(RangeError);

    // maxQueue enforcement on TokenBucket and RateLimiter
    const bucket = createTokenBucket({ capacity: 1, refillTokens: 1, refillIntervalMs: 60_000, maxQueue: 0 });
    expect(bucket.tryAcquire(1)).toBe(true);
    await expect(bucket(() => "queued")).rejects.toMatchObject({ code: "ERR_OUT_OF_RANGE" });
    bucket.clear();

    const rate = createRateLimiter({ limit: 1, windowMs: 60_000, maxQueue: 0 });
    await rate(() => "first");
    await expect(rate(() => "second")).rejects.toMatchObject({ code: "ERR_OUT_OF_RANGE" });
    rate.clear();

    // Default AbortError preserved across stream & limiters
    const ac = new AbortController();
    ac.abort();
    const limiter = createConcurrencyLimiter(1);
    for (const run of [
      async () => {
        for await (const v of mapAsyncIterable([1], (x) => x, { signal: ac.signal })) void v;
      },
      async () => {
        for await (const b of batchAsyncIterable([1], { batchSize: 1, signal: ac.signal })) void b;
      },
      () => limiter(() => 1, { signal: ac.signal }),
      () => bucket(() => 1, { signal: ac.signal }),
      () => rate(() => 1, { signal: ac.signal }),
    ]) {
      let caught: unknown;
      try {
        await run();
      } catch (err) {
        caught = err;
      }
      expect(isAbortError(caught)).toBe(true);
    }
  });

  it("enforces parser limits and never leaks raw secrets in error messages", () => {
    const secret = "sk_live_SUPER_SECRET_TOKEN_99999";

    // safeJsonParse maxBytes & maxDepth & prototype protection
    const oversizedJson = safeJsonParse(`{"secret":"${secret}"}`, { maxBytes: 10 });
    expect(oversizedJson.ok).toBe(false);
    if (!oversizedJson.ok) {
      expect(hasErrorCode(oversizedJson.error, "ERR_OUT_OF_RANGE")).toBe(true);
      const errMsg = oversizedJson.error instanceof Error ? oversizedJson.error.message : String(oversizedJson.error);
      expect(errMsg).not.toContain(secret);
    }

    const protoJson = safeJsonParse('{"__proto__":{"polluted":true}}', { protoPolicy: "reject" });
    expect(protoJson.ok).toBe(false);
    if (!protoJson.ok) {
      expect(hasErrorCode(protoJson.error, "ERR_UNSAFE_KEY")).toBe(true);
    }
    expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();

    // parseCsv maxBytes & maxRows
    let csvErr: unknown;
    try {
      parseCsv(`token\n${secret}`, { maxBytes: 8 });
    } catch (err) {
      csvErr = err;
    }
    expect(hasErrorCode(csvErr, "ERR_OUT_OF_RANGE")).toBe(true);
    expect((csvErr as Error).message).not.toContain(secret);

    // redactSensitiveFields fails closed without leaking secret value when encountering hostile getter
    const hostile: Record<string, unknown> = { apiKey: secret };
    Object.defineProperty(hostile, "boom", {
      enumerable: true,
      get() {
        throw new Error(secret);
      },
    });
    let redactErr: unknown;
    try {
      redactSensitiveFields(hostile, { keys: ["apiKey"] });
    } catch (err) {
      redactErr = err;
    }
    expect(redactErr).toBeInstanceOf(Error);
    expect((redactErr as Error).message).not.toContain(secret);

    // sanitizeUrlForLogging strips credentials & sensitive query parameters
    const safeUrl = sanitizeUrlForLogging(`https://user:${secret}@api.example.com/v1?api_key=${secret}&page=2#frag`);
    expect(safeUrl).not.toContain(secret);
    expect(safeUrl).toContain("page=2");

    // serializeError omits stack traces by default
    const serialized = serializeError(new Error("failure"));
    expect(serialized.stack).toBeUndefined();
  });
});
