import {
  createRateLimiter,
  debounce,
  pollUntil,
  throttle,
  wait,
  withRetry,
  withTimeout,
} from "../../index";

const M = 2_147_483_647;
const LONG_DELAYS = [M + 5, 2 * M + 5];

/** Flushes pending microtasks before and after advancing fake timers portably across Jest and Bun. */
const flushMicrotasks = async (): Promise<void> => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};
const advance = async (ms: number): Promise<void> => {
  await flushMicrotasks();
  jest.advanceTimersByTime(ms);
  await flushMicrotasks();
};

describe("long timers beyond 32-bit signed int limit (PK148-003)", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });

  test("delay equal to MAX_TIMER_DELAY schedules setTimeout exactly once", async () => {
    const spy = jest.spyOn(globalThis, "setTimeout");
    let done = false;
    const promise = wait(M).then(() => {
      done = true;
    });
    expect(spy).toHaveBeenCalledTimes(1);
    await advance(M - 1);
    expect(done).toBe(false);
    await advance(1);
    await promise;
    expect(done).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  test.each(LONG_DELAYS)("wait(%d) resolves at exact delay", async (delay) => {
    const spy = jest.spyOn(globalThis, "setTimeout");
    let resolved = 0;
    const promise = wait(delay).then(() => {
      resolved += 1;
    });
    await advance(100);
    expect(resolved).toBe(0);
    await advance(delay - 101);
    expect(resolved).toBe(0);
    await advance(1);
    await promise;
    expect(resolved).toBe(1);
    expect(spy.mock.calls.every(([, ms]) => (ms ?? 0) <= M)).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  test.each(LONG_DELAYS)("withRetry delay %d waits full duration before retrying", async (delay) => {
    let attempts = 0;
    const promise = withRetry(
      async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("transient");
        return "ok";
      },
      { delay, retryCount: 1 },
    );
    await Promise.resolve();
    expect(attempts).toBe(1);
    await advance(100);
    expect(attempts).toBe(1);
    await advance(delay - 101);
    expect(attempts).toBe(1);
    await advance(1);
    await expect(promise).resolves.toBe("ok");
    expect(attempts).toBe(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  test.each(LONG_DELAYS)("withTimeout(%d) rejects at exact timeout", async (delay) => {
    let rejected = 0;
    let errCode: string | undefined;
    const never = new Promise<void>(() => {});
    const promise = withTimeout(never, delay).catch((error: { code?: string }) => {
      rejected += 1;
      errCode = error.code;
    });
    await advance(100);
    expect(rejected).toBe(0);
    await advance(delay - 101);
    expect(rejected).toBe(0);
    await advance(1);
    await promise;
    expect(rejected).toBe(1);
    expect(errCode).toBe("ERR_TIMEOUT");
    expect(jest.getTimerCount()).toBe(0);
  });

  test.each(LONG_DELAYS)("debounce(%d) invokes trailing callback at exact delay", async (delay) => {
    const fn = jest.fn((value: string) => value.toUpperCase());
    const debounced = debounce(fn, delay);
    debounced("hi");
    await advance(100);
    expect(fn).not.toHaveBeenCalled();
    await advance(delay - 101);
    expect(fn).not.toHaveBeenCalled();
    await advance(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("hi");
    expect(jest.getTimerCount()).toBe(0);
  });

  test.each(LONG_DELAYS)("throttle(%d) invokes trailing call at exact delay", async (delay) => {
    const fn = jest.fn((value: number) => value);
    const throttled = throttle(fn, delay);
    expect(throttled(1)).toBe(1);
    throttled(2);
    expect(fn).toHaveBeenCalledTimes(1);
    await advance(100);
    expect(fn).toHaveBeenCalledTimes(1);
    await advance(delay - 101);
    expect(fn).toHaveBeenCalledTimes(1);
    await advance(1);
    expect(fn).toHaveBeenCalledTimes(2);
    expect(fn).toHaveBeenLastCalledWith(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  test.each(LONG_DELAYS)("pollUntil timeoutMs %d times out at exact deadline during long attempt", async (delay) => {
    let timedOut = 0;
    let errCode: string | undefined;
    const promise = pollUntil(() => new Promise<boolean>(() => {}), { timeoutMs: delay }).catch(
      (error: { code?: string }) => {
        timedOut += 1;
        errCode = error.code;
      },
    );
    await advance(100);
    expect(timedOut).toBe(0);
    await advance(delay - 101);
    expect(timedOut).toBe(0);
    await advance(1);
    await promise;
    expect(timedOut).toBe(1);
    expect(errCode).toBe("ERR_TIMEOUT");
    expect(jest.getTimerCount()).toBe(0);
  });

  test.each(LONG_DELAYS)("pollUntil intervalMs %d waits full interval between attempts", async (delay) => {
    let attempts = 0;
    const promise = pollUntil(
      () => {
        attempts += 1;
        return attempts === 2 ? "done" : "";
      },
      { intervalMs: delay },
    );
    await Promise.resolve();
    expect(attempts).toBe(1);
    await advance(100);
    expect(attempts).toBe(1);
    await advance(delay - 101);
    expect(attempts).toBe(1);
    await advance(1);
    await expect(promise).resolves.toBe("done");
    expect(attempts).toBe(2);
    expect(jest.getTimerCount()).toBe(0);
  });

  test.each(LONG_DELAYS)("createRateLimiter windowMs %d runs queued task at exact window boundary", async (delay) => {
    const spy = jest.spyOn(globalThis, "setTimeout");
    const limiter = createRateLimiter({ limit: 1, windowMs: delay });
    await expect(limiter(() => 1)).resolves.toBe(1);
    let secondRan = 0;
    const second = limiter(() => {
      secondRan += 1;
      return 2;
    });
    await advance(100);
    expect(secondRan).toBe(0);
    expect(spy).toHaveBeenCalledTimes(1);
    await advance(delay - 101);
    expect(secondRan).toBe(0);
    await advance(1);
    await expect(second).resolves.toBe(2);
    expect(secondRan).toBe(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  test("aborting or cancelling during the second chunk cleans up all timers", async () => {
    const delay = M + 100;

    // wait abort in chunk 2
    const waitCtrl = new AbortController();
    const waitPromise = wait(delay, { signal: waitCtrl.signal });
    await advance(100);
    expect(jest.getTimerCount()).toBe(1);
    await advance(M - 90);
    expect(jest.getTimerCount()).toBe(1);
    waitCtrl.abort("stop-wait");
    await expect(waitPromise).rejects.toBe("stop-wait");
    expect(jest.getTimerCount()).toBe(0);

    // withRetry abort in chunk 2
    const retryCtrl = new AbortController();
    const retryFn = jest.fn(async () => {
      throw new Error("fail");
    });
    const retryPromise = withRetry(retryFn, { delay, retryCount: 2, signal: retryCtrl.signal });
    await Promise.resolve();
    await advance(M + 10);
    retryCtrl.abort("stop-retry");
    await expect(retryPromise).rejects.toBe("stop-retry");
    expect(retryFn).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);

    // withTimeout abort in chunk 2
    const timeoutCtrl = new AbortController();
    const timeoutPromise = withTimeout(new Promise<void>(() => {}), delay, {
      signal: timeoutCtrl.signal,
    });
    await advance(M + 10);
    timeoutCtrl.abort("stop-timeout");
    await expect(timeoutPromise).rejects.toBe("stop-timeout");
    expect(jest.getTimerCount()).toBe(0);

    // withTimeout early settle in chunk 2
    let resolveWork!: (v: string) => void;
    const settledPromise = withTimeout(
      new Promise<string>((r) => {
        resolveWork = r;
      }),
      delay,
    );
    await advance(M + 10);
    resolveWork("finished");
    await expect(settledPromise).resolves.toBe("finished");
    expect(jest.getTimerCount()).toBe(0);

    // debounce cancel in chunk 2
    const debouncedFn = jest.fn();
    const debounced = debounce(debouncedFn, delay);
    debounced();
    await advance(M + 10);
    debounced.cancel();
    await advance(200);
    expect(debouncedFn).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);

    // throttle cancel in chunk 2
    const throttledFn = jest.fn();
    const throttled = throttle(throttledFn, delay);
    throttled();
    throttled();
    expect(throttledFn).toHaveBeenCalledTimes(1);
    await advance(M + 10);
    throttled.cancel();
    await advance(200);
    expect(throttledFn).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);

    // pollUntil abort in chunk 2
    const pollCtrl = new AbortController();
    const pollPromise = pollUntil(() => new Promise<boolean>(() => {}), {
      timeoutMs: delay,
      signal: pollCtrl.signal,
    });
    await advance(M + 10);
    pollCtrl.abort("stop-poll");
    await expect(pollPromise).rejects.toBe("stop-poll");
    expect(jest.getTimerCount()).toBe(0);

    // createRateLimiter clear in chunk 2
    const limiter = createRateLimiter({ limit: 1, windowMs: delay });
    await limiter(() => 1);
    const queued = limiter(() => 2);
    await advance(M + 10);
    expect(limiter.clear("stop-rl")).toBe(1);
    await expect(queued).rejects.toBe("stop-rl");
    expect(jest.getTimerCount()).toBe(0);
  });

  test("debounce.flush() in the second chunk runs callback exactly once and clears timers", async () => {
    const fn = jest.fn((x: number) => x * 2);
    const debounced = debounce(fn, M + 100);
    debounced(21);
    await advance(M + 10);
    expect(fn).not.toHaveBeenCalled();
    expect(debounced.flush()).toBe(42);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
    await advance(500);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  test("createRateLimiter with windowMs = 2 * M schedules only a small constant number of timers", async () => {
    const spy = jest.spyOn(globalThis, "setTimeout");
    const limiter = createRateLimiter({ limit: 1, windowMs: 2 * M });
    await limiter(() => 1);
    const queued = limiter(() => 2);
    await advance(100);
    expect(spy).toHaveBeenCalledTimes(1);
    await advance(2 * M - 100);
    await expect(queued).resolves.toBe(2);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(4);
    expect(jest.getTimerCount()).toBe(0);
  });

  test("pollUntil with intervalMs exceeding long timeoutMs waits full timeout before ERR_TIMEOUT", async () => {
    let timedOut = false;
    let errCode: string | undefined;
    const promise = pollUntil(() => false, { timeoutMs: M + 5, intervalMs: 2 * M }).catch(
      (error: { code?: string }) => {
        timedOut = true;
        errCode = error.code;
      },
    );
    await advance(100);
    expect(timedOut).toBe(false);
    await advance(M - 96);
    expect(timedOut).toBe(false);
    await advance(1);
    await promise;
    expect(timedOut).toBe(true);
    expect(errCode).toBe("ERR_TIMEOUT");
    expect(jest.getTimerCount()).toBe(0);
  });

  test("throttle leading: false and multi-queued rate limiter abort in chunk 2 behave cleanly", async () => {
    const fn = jest.fn((v: string) => v);
    const throttled = throttle(fn, M + 5, { leading: false, trailing: true });
    throttled("a");
    throttled("b");
    expect(fn).not.toHaveBeenCalled();
    await advance(M + 4);
    expect(fn).not.toHaveBeenCalled();
    await advance(1);
    expect(fn).toHaveBeenCalledTimes(1);
    expect(fn).toHaveBeenCalledWith("b");
    expect(jest.getTimerCount()).toBe(0);

    const limiter = createRateLimiter({ limit: 1, windowMs: M + 100 });
    await limiter(() => 0);
    const ctrl1 = new AbortController();
    const ctrl2 = new AbortController();
    const q1 = limiter(() => 1, { signal: ctrl1.signal });
    const q2 = limiter(() => 2, { signal: ctrl2.signal });
    await advance(M + 10);
    ctrl1.abort("drop-first");
    await expect(q1).rejects.toBe("drop-first");
    expect(jest.getTimerCount()).toBe(1);
    await advance(90);
    await expect(q2).resolves.toBe(2);
    expect(jest.getTimerCount()).toBe(0);

    // Aborting the last queued task in chunk 2 removes the scheduled timer completely.
    const ctrl3 = new AbortController();
    const q3 = limiter(() => 3, { signal: ctrl3.signal });
    await advance(M + 10);
    ctrl3.abort("drop-last");
    await expect(q3).rejects.toBe("drop-last");
    expect(jest.getTimerCount()).toBe(0);
  });

  test("wait handles fractional delays above MAX_TIMER_DELAY", async () => {
    let resolved = false;
    const promise = wait(M + 0.5).then(() => {
      resolved = true;
    });
    await advance(M);
    expect(resolved).toBe(false);
    await advance(1);
    await promise;
    expect(resolved).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });
});
