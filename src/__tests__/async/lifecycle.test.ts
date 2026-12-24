import {
  batchAsync, batchAsyncIterable, createConcurrencyLimiter, createRateLimiter,
  createTokenBucket, mapAsyncIterable, pollUntil,
} from "../../index";

test("poll cancellation interrupts a blocked callback without a deadline", async () => {
  const c = new AbortController();
  let rejectWork: (reason: unknown) => void = () => {};
  const pending = pollUntil(() => new Promise<number>((_, reject) => {
    rejectWork = reject;
    c.abort(0);
  }), { signal: c.signal });
  await Promise.resolve();
  rejectWork(new Error("late rejection"));
  await expect(pending).rejects.toBe(0);
});

test("poll skips a reserved callback on immediate abort", async () => {
  const c = new AbortController();
  let calls = 0;
  const pending = pollUntil(() => ++calls, { signal: c.signal });
  c.abort(false);
  await expect(pending).rejects.toBe(false);
  expect(calls).toBe(0);
});

test("poll handles a late success, predicate errors and dynamic delays", async () => {
  const c = new AbortController();
  const failure = new Error("predicate");
  await expect(pollUntil(() => 1, { validate() { throw failure; } })).rejects.toBe(failure);
  await expect(pollUntil(() => 0, { intervalMs: () => -1 })).rejects.toThrow(RangeError);
  await expect(pollUntil(({ attempt }) => attempt, { intervalMs: () => 0, timeoutMs: 500 })).resolves.toBe(1);
  await expect(pollUntil(() => { c.abort(failure); return true; }, { signal: c.signal, timeoutMs: 500 })).rejects.toBe(failure);
  await expect(pollUntil(() => false, { intervalMs: 200, timeoutMs: 5 })).rejects.toMatchObject({ code: "ERR_TIMEOUT" });
});

test("cancellation observed before dequeue even when event delivery is suppressed", async () => {
  for (const limit of [createConcurrencyLimiter(1), createRateLimiter({ limit: 1, windowMs: 10 }),
    createTokenBucket({ capacity: 1, refillTokens: 1, refillIntervalMs: 10 })]) {
    const c = new AbortController();
    c.signal.addEventListener("abort", event => event.stopImmediatePropagation());
    let calls = 0;
    const active = limit(() => 1);
    const queued = limit(() => ++calls, { signal: c.signal }).then(
      () => ({ completed: true }), (reason: unknown) => ({ reason }),
    );
    c.abort("cancel");
    await expect(active).resolves.toBe(1);
    expect(await queued).toEqual({ reason: "cancel" });
    expect([calls, limit.pendingCount]).toEqual([0, 0]);
  }
});

test("fractional refill and cancellation preserve capacity and clear timers", async () => {
  let time = 0;
  const bucket = createTokenBucket({ capacity: 2, initialTokens: 0, refillTokens: 1, refillIntervalMs: 1000, now: () => time });
  expect(bucket.tryAcquire()).toBe(false);
  time = 500;
  expect(bucket.tryAcquire(0.5)).toBe(true);
  expect(bucket.availableTokens).toBe(0);
  expect(() => bucket(() => 0, { signal: Object.create(null) })).toThrow(TypeError);
  const c = new AbortController();
  const waiting = bucket(() => 0, { signal: c.signal });
  c.abort(null);
  await expect(waiting).rejects.toBeDefined();
  expect(bucket.pendingCount).toBe(0);
  await expect(bucket(() => 0, { signal: c.signal })).rejects.toBeDefined();
  time = 4000;
  expect(bucket.availableTokens).toBe(2);
});

test("batch abort during a synchronous pull or between yields closes once", async () => {
  for (const duringPull of [true, false]) {
    const c = new AbortController();
    let closed = 0;
    function* source() {
      try {
        if (duringPull) c.abort(0);
        yield 1;
        yield 2;
      } finally { closed++; }
    }
    const stream = batchAsyncIterable(source(), { signal: c.signal, batchSize: 1 });
    if (!duringPull) {
      expect((await stream.next()).value).toEqual([1]);
      c.abort(0);
    }
    await expect(stream.next()).rejects.toBe(0);
    expect(closed).toBe(1);
    await expect(batchAsync([1, 2], x => x, { batchSize: 1, signal: c.signal })).rejects.toBe(0);
  }
});


test("batch and map pre-abort use default errors when the signal lacks a reason", async () => {
  const signal = Object.assign(Object.create(null), { aborted: true });
  await expect(batchAsyncIterable([], { batchSize: 1, signal }).next()).rejects.toMatchObject({ name: "AbortError" });
  await expect(mapAsyncIterable([], x => x, { signal }).next()).rejects.toMatchObject({ name: "AbortError" });
});
