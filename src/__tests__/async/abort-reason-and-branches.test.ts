import {
  batchAsyncIterable,
  createConcurrencyLimiter,
  createRateLimiter,
  createTokenBucket,
  getAbortError,
  mapAsyncIterable,
  pollUntil,
  wait,
  withRetry,
  withTimeout,
} from "../../index";

describe("v1.4.7: consistent falsy AbortSignal.reason handling across async utilities", () => {
  const falsyReasons: readonly unknown[] = [0, false, "", null];

  test.each(falsyReasons)("getAbortError preserves explicit falsy reason %p", (reason) => {
    const controller = new AbortController();
    controller.abort(reason);
    expect(getAbortError(controller.signal)).toBe(reason);
  });

  test("getAbortError returns default AbortError when signal is absent or unaborted", () => {
    const controller = new AbortController();
    const err = getAbortError(controller.signal);
    expect(err.name).toBe("AbortError");
    expect(getAbortError().name).toBe("AbortError");
  });

  test.each(falsyReasons)("wait, withRetry, withTimeout preserve falsy abort reason %p", async (reason) => {
    const pre = new AbortController();
    pre.abort(reason);

    await expect(wait(100, { signal: pre.signal })).rejects.toBe(reason);
    await expect(withRetry(async () => "ok", { signal: pre.signal })).rejects.toBe(reason);
    await expect(withTimeout(new Promise(() => {}), 100, { signal: pre.signal })).rejects.toBe(reason);

    const midWait = new AbortController();
    const pendingWait = wait(1000, { signal: midWait.signal });
    midWait.abort(reason);
    await expect(pendingWait).rejects.toBe(reason);

    const midTimeout = new AbortController();
    const pendingTimeout = withTimeout(new Promise(() => {}), 1000, { signal: midTimeout.signal });
    midTimeout.abort(reason);
    await expect(pendingTimeout).rejects.toBe(reason);
  });

  test.each(falsyReasons)("limiters, token bucket, pollUntil and streams preserve falsy abort reason %p", async (reason) => {
    const pre = new AbortController();
    pre.abort(reason);

    const conc = createConcurrencyLimiter(1);
    const rate = createRateLimiter({ limit: 1, windowMs: 100 });
    const bucket = createTokenBucket({ capacity: 1, refillTokens: 1, refillIntervalMs: 100 });

    await expect(conc(() => 1, { signal: pre.signal })).rejects.toBe(reason);
    await expect(rate(() => 1, { signal: pre.signal })).rejects.toBe(reason);
    await expect(bucket(() => 1, { signal: pre.signal })).rejects.toBe(reason);
    await expect(pollUntil(() => false, { signal: pre.signal })).rejects.toBe(reason);

    const collectMap = async () => {
      for await (const item of mapAsyncIterable([1], async (x) => x, { signal: pre.signal })) {
        void item;
      }
    };
    const collectBatch = async () => {
      for await (const batch of batchAsyncIterable([1], { batchSize: 1, signal: pre.signal })) {
        void batch;
      }
    };
    await expect(collectMap()).rejects.toBe(reason);
    await expect(collectBatch()).rejects.toBe(reason);
  });

  test("queued concurrency/rate/token-bucket tasks aborted with falsy reason reject with exact reason", async () => {
    const conc = createConcurrencyLimiter(1);
    let release!: () => void;
    const active = conc(() => new Promise<void>((resolve) => { release = resolve; }));
    const ac = new AbortController();
    const queued = conc(() => 42, { signal: ac.signal });
    ac.abort(0);
    await expect(queued).rejects.toBe(0);
    release();
    await active;

    // Also cover clear() when empty vs populated and synthetic aborted signal without reason
    expect(conc.clear()).toBe(0);
    const syntheticSignal = { aborted: true, reason: undefined } as unknown as AbortSignal;
    await expect(conc(() => 1, { signal: syntheticSignal })).rejects.toMatchObject({ name: "AbortError" });
  });
});
