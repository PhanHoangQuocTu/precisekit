import { batchAsyncIterable, createRateLimiter, createTokenBucket, mapAsyncIterable } from "../../index";

async function guarded<T>(pending: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([pending, new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error("Lost wake-up")), 500);
    })]);
  } finally {
    clearTimeout(timer);
  }
}

for (const ordered of [true, false]) {
  for (const concurrency of [1, 2, 5]) {
    const options = { ordered, concurrency };
    test(`synchronous generator failure ${ordered}/${concurrency}`, async () => {
      const failure = new Error("Upstream failed");
      function* source(): Generator<number> { throw failure; }
      await expect(guarded(mapAsyncIterable(source(), x => x * 2, options).next())).rejects.toBe(failure);
      for (const reason of [undefined, null, false, 0, "", failure]) {
        for (const count of [0, 1, 3]) {
          let pulls = 0;
          let closed = 0;
          let started = 0;
          const iterable: Iterable<number> = {
            [Symbol.iterator]() {
              return {
                next() {
                  if (pulls++ === count) throw reason;
                  return { value: pulls, done: false };
                },
                return() { closed++; throw new Error("secondary"); },
              };
            },
          };
          const stream = mapAsyncIterable(iterable, x => { started++; return x; }, options);
          await expect(guarded((async () => {
            for await (const value of stream) expect(value).toBeGreaterThan(0);
          })())).rejects.toBe(reason);
          expect([pulls, closed]).toEqual([count + 1, 1]);
          if (count < concurrency) expect(started).toBe(0);
          expect((await stream.next()).done).toBe(true);
        }
      }
      expect((await mapAsyncIterable([], x => x, options).next()).done).toBe(true);
    });
    test(`abort before mapper execution ${ordered}/${concurrency}`, async () => {
      for (const source of [[1, 2], (async function* () { yield 1; })()]) {
        for (const reason of [false, 0, "", new Error("abort")]) {
          const c = new AbortController();
          let calls = 0;
          const stream = mapAsyncIterable(source, async x => { calls++; return x; }, { ...options, signal: c.signal });
          const pending = stream.next();
          c.abort(reason);
          await expect(guarded(pending)).rejects.toBe(reason);
          expect(calls).toBe(0);
        }
      }
    });
  }
  test(`abort between mappers preserves first failure ${ordered}`, async () => {
    const c = new AbortController();
    const seen: number[] = [];
    const stream = mapAsyncIterable([1, 2], x => {
      seen.push(x);
      c.abort(0);
      return Promise.reject(new Error("late"));
    }, { signal: c.signal, ordered, concurrency: 2 });
    await expect(guarded(stream.next())).rejects.toBe(0);
    expect(seen).toEqual([1]);
  });
}

test("cleanup accessors cannot mask a failed pull", async () => {
  const failure = new Error("pull");
  const source: AsyncIterable<number> = {
    [Symbol.asyncIterator]() {
      return {
        next: async () => { throw failure; },
        get return(): never { throw new Error("cleanup"); },
      };
    },
  };
  await expect(mapAsyncIterable(source, x => x).next()).rejects.toBe(failure);
  await expect(batchAsyncIterable(source, { batchSize: 2 }).next()).rejects.toBe(failure);
});

test("immediate abort before rate-limited callbacks", async () => {
  for (const limit of [createRateLimiter({ limit: 1, windowMs: 10 }),
    createTokenBucket({ capacity: 1, refillTokens: 1, refillIntervalMs: 10 })]) {
    const c = new AbortController();
    let calls = 0;
    const pending = limit(() => ++calls, { signal: c.signal });
    c.abort(false);
    await expect(pending).rejects.toBe(false);
    expect(calls).toBe(0);
  }
});

test("abort during iterator value access cannot start work or yield a batch", async () => {
  for (const batch of [true, false]) {
    const c = new AbortController();
    let calls = 0;
    const source: Iterable<number> = {
      [Symbol.iterator]() {
        return { next: () => ({ done: false, get value() { c.abort(false); return 1; } }) };
      },
    };
    const stream = batch
      ? batchAsyncIterable(source, { batchSize: 1, signal: c.signal })
      : mapAsyncIterable(source, () => ++calls, { signal: c.signal });
    const pending = stream.next();
    await expect(pending).rejects.toBe(false);
    expect(calls).toBe(0);
  }
});

test("explicit null abort reason is preserved on supported signals", async () => {
  const c = new AbortController();
  c.abort(null);
  await expect(mapAsyncIterable([1], x => x, { signal: c.signal }).next()).rejects.toBe(c.signal.reason);
  await expect(batchAsyncIterable([1], { signal: c.signal, batchSize: 1 }).next()).rejects.toBe(c.signal.reason);
});

test("suppressed abort notification still stops upcoming stream pulls", async () => {
  const c = new AbortController();
  c.signal.addEventListener("abort", event => event.stopImmediatePropagation());
  let pulls = 0;
  function* source() {
    for (let i = 0; i < 4; i++) { pulls++; yield i; }
  }
  const pending = mapAsyncIterable(source(), n => n, { signal: c.signal }).next();
  c.abort("stop");
  await expect(guarded(pending)).rejects.toBe("stop");
  expect(pulls).toBe(1);
});

test("batch abort during async next registration or completion closes once", async () => {
  for (const atEnd of [false, true]) {
    const c = new AbortController();
    let closed = 0;
    const source: AsyncIterable<number> = {
      [Symbol.asyncIterator]() {
        return {
          next() {
            if (!atEnd) {
              c.abort("cancel");
              return new Promise<IteratorResult<number>>(() => {});
            }
            return Promise.resolve({ get done(): true { c.abort("cancel"); return true; }, value: undefined });
          },
          async return() { closed++; return { done: true, value: undefined }; },
        };
      },
    };
    await expect(guarded(batchAsyncIterable(source, { batchSize: 1, signal: c.signal }).next())).rejects.toBe("cancel");
    expect(closed).toBe(1);
  }
});
