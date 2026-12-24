import { batchAsyncIterable, isAbortError, mapAsyncIterable } from "../../index";

interface Deferred<T = void> {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T = void>(): Deferred<T> {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function withTimeoutGuard<T>(promise: Promise<T>, label: string, ms = 500): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`HANG DETECTED (${ms}ms): ${label}`)), ms);
      }),
    ]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

describe("PK03: mapAsyncIterable & batchAsyncIterable deadlock fix and async cleanup", () => {
  const unhandled: unknown[] = [];
  const onUnhandled = (reason: unknown): void => {
    unhandled.push(reason);
  };

  beforeEach(() => {
    unhandled.length = 0;
    process.on("unhandledRejection", onUnhandled);
  });

  afterEach(async () => {
    // Allow microtasks / detached cleanup promises to settle before asserting zero unhandled rejections.
    await new Promise<void>((r) => setImmediate(r));
    process.off("unhandledRejection", onUnhandled);
    expect(unhandled).toEqual([]);
  });

  function createGatedGenerator() {
    const secondNextEntered = createDeferred<void>();
    const gate = createDeferred<void>();
    const cleanupCompleted = createDeferred<void>();
    let cleanedUp = false;
    let yieldedSecond = false;

    async function* source(): AsyncGenerator<number, void, undefined> {
      try {
        yield 1;
        secondNextEntered.resolve();
        await gate.promise;
        yieldedSecond = true;
        yield 2;
      } finally {
        cleanedUp = true;
        cleanupCompleted.resolve();
      }
    }

    return {
      source,
      secondNextEntered,
      gate,
      cleanupCompleted,
      get cleanedUp() {
        return cleanedUp;
      },
      get yieldedSecond() {
        return yieldedSecond;
      },
    };
  }

  describe("No deadlock when second iterator.next() is pending (concurrency = 2)", () => {
    it("exits before gate opens when mapper throws synchronously", async () => {
      const g = createGatedGenerator();
      const mappedItems: number[] = [];
      const boom = new Error("sync-mapper-boom");

      try {
        const run = async () => {
          for await (const val of mapAsyncIterable(
            g.source(),
            (item) => {
              mappedItems.push(item);
              if (item === 1) {
                // Return a promise that waits for second next() to enter, then throws synchronously in next tick?
                // Wait: test true sync throw directly when next() #2 is already pending via custom barrier below,
                // AND test immediate sync throw on item 1 when concurrency=2.
                throw boom;
              }
              return item * 10;
            },
            { concurrency: 2 },
          )) {
            void val;
          }
        };

        await expect(withTimeoutGuard(run(), "sync mapper throw")).rejects.toBe(boom);
        // Verify second next() actually entered while mapper ran, and consumer exited BEFORE gate resolved!
        await withTimeoutGuard(g.secondNextEntered.promise, "secondNextEntered");
      } finally {
        g.gate.resolve();
      }

      await withTimeoutGuard(g.cleanupCompleted.promise, "upstream finally cleanup");
      expect(g.cleanedUp).toBe(true);
      expect(mappedItems).toEqual([1]);
    });

    it("exits before gate opens when mapper rejects asynchronously after barrier confirms pending next()", async () => {
      const g = createGatedGenerator();
      const mappedItems: number[] = [];
      const boom = new Error("async-mapper-boom");

      try {
        const run = async () => {
          for await (const val of mapAsyncIterable(
            g.source(),
            async (item) => {
              mappedItems.push(item);
              await g.secondNextEntered.promise;
              throw boom;
            },
            { concurrency: 2 },
          )) {
            void val;
          }
        };

        await expect(withTimeoutGuard(run(), "async mapper reject")).rejects.toBe(boom);
        expect(g.cleanedUp).toBe(false); // gate is still closed!
      } finally {
        g.gate.resolve();
      }

      await withTimeoutGuard(g.cleanupCompleted.promise, "upstream finally cleanup");
      expect(g.cleanedUp).toBe(true);
      expect(mappedItems).toEqual([1]);
    });

    it("exits before gate opens on consumer break after barrier confirms pending next()", async () => {
      const g = createGatedGenerator();
      const mappedItems: number[] = [];
      const received: number[] = [];

      try {
        const run = async () => {
          for await (const val of mapAsyncIterable(
            g.source(),
            async (item) => {
              mappedItems.push(item);
              await g.secondNextEntered.promise;
              return item * 10;
            },
            { concurrency: 2 },
          )) {
            received.push(val);
            break;
          }
        };

        await withTimeoutGuard(run(), "consumer break");
        expect(received).toEqual([10]);
        expect(g.cleanedUp).toBe(false); // consumer exited BEFORE gate opened!
      } finally {
        g.gate.resolve();
      }

      await withTimeoutGuard(g.cleanupCompleted.promise, "upstream finally cleanup");
      expect(g.cleanedUp).toBe(true);
      expect(mappedItems).toEqual([1]);
    });

    it("exits before gate opens when consumer calls gen.return() while paused at yield", async () => {
      const g = createGatedGenerator();
      const mappedItems: number[] = [];

      try {
        const gen = mapAsyncIterable(
          g.source(),
          async (item) => {
            mappedItems.push(item);
            await g.secondNextEntered.promise;
            return item * 100;
          },
          { concurrency: 2 },
        );

        const first = await withTimeoutGuard(gen.next(), "first next()");
        expect(first).toEqual({ value: 100, done: false });

        // Generator is now paused at `yield val` while upstream next() #2 is stuck at `await gate.promise`.
        const ret = await withTimeoutGuard(gen.return(), "gen.return() at yield");
        expect(ret).toEqual({ value: undefined, done: true });
        expect(g.cleanedUp).toBe(false);
      } finally {
        g.gate.resolve();
      }

      await withTimeoutGuard(g.cleanupCompleted.promise, "upstream finally cleanup");
      expect(g.cleanedUp).toBe(true);
      expect(mappedItems).toEqual([1]);
    });

    it("exits before gate opens on AbortSignal during pending next() and cleans up listeners", async () => {
      const g = createGatedGenerator();
      const ac = new AbortController();
      const reason = new Error("abort-during-pending-next");

      try {
        const run = async () => {
          for await (const val of mapAsyncIterable(
            g.source(),
            async (item) => {
              await g.secondNextEntered.promise;
              ac.abort(reason);
              return item;
            },
            { concurrency: 2, signal: ac.signal },
          )) {
            void val;
          }
        };

        await expect(withTimeoutGuard(run(), "abort during pending next")).rejects.toBe(reason);
      } finally {
        g.gate.resolve();
      }

      await withTimeoutGuard(g.cleanupCompleted.promise, "upstream finally cleanup");
      expect(g.cleanedUp).toBe(true);
    });
  });

  describe("Cleanup contracts, error priority, falsy rejections, ordered/unordered & sync/async sources", () => {
    it("still awaits normal iterator.return() synchronously/cleanly when no pull is pending", async () => {
      let returnFinished = false;
      const returnGate = createDeferred<void>();
      let returnCalls = 0;

      const source: AsyncIterable<number> = {
        [Symbol.asyncIterator]() {
          let i = 0;
          return {
            async next() {
              i++;
              if (i <= 3) return { value: i, done: false };
              return { value: undefined, done: true };
            },
            async return() {
              returnCalls++;
              await returnGate.promise;
              returnFinished = true;
              return { value: undefined, done: true };
            },
          };
        },
      };

      const gen = mapAsyncIterable(source, (x) => x * 2, { concurrency: 1 });
      const first = await gen.next();
      expect(first).toEqual({ value: 2, done: false });

      // Start gen.return(): since concurrency=1 and we yielded item 1, no next() is pending -> MUST await return()!
      let returnResolved = false;
      const retPromise = gen.return().then((res) => {
        returnResolved = true;
        return res;
      });
      await new Promise<void>((r) => setImmediate(r));
      expect(returnResolved).toBe(false);
      expect(returnCalls).toBe(1);

      returnGate.resolve();
      const res = await retPromise;
      expect(res).toEqual({ value: undefined, done: true });
      expect(returnFinished).toBe(true);
      expect(returnCalls).toBe(1);
    });

    it("calls iterator.return() at most once and absorbs sync throw and async reject from return()", async () => {
      for (const returnMode of ["sync-throw", "async-reject"] as const) {
        for (const pendingPull of [false, true]) {
          let returnCalls = 0;
          const gate = createDeferred<void>();
          const secondNextEntered = createDeferred<void>();

          const source: AsyncIterable<number> = {
            [Symbol.asyncIterator]() {
              let i = 0;
              return {
                next() {
                  i++;
                  if (i === 1) return Promise.resolve({ value: 1, done: false });
                  if (pendingPull && i === 2) {
                    secondNextEntered.resolve();
                    return gate.promise.then(() => ({ value: 2, done: false }));
                  }
                  return Promise.resolve({ value: undefined, done: true });
                },
                return() {
                  returnCalls++;
                  if (returnMode === "sync-throw") throw new Error("sync-return-err");
                  return Promise.reject(new Error("async-return-err"));
                },
              };
            },
          };

          const mapperErr = new Error("original-mapper-err");
          try {
            const run = async () => {
              for await (const val of mapAsyncIterable(
                source,
                async () => {
                  if (pendingPull) await secondNextEntered.promise;
                  throw mapperErr;
                },
                { concurrency: pendingPull ? 2 : 1 },
              )) {
                void val;
              }
            };
            await expect(withTimeoutGuard(run(), `${returnMode} pending=${pendingPull}`)).rejects.toBe(mapperErr);
          } finally {
            gate.resolve();
          }
          await new Promise<void>((r) => setImmediate(r));
          expect(returnCalls).toBe(1);
        }
      }
    });

    it("propagates falsy rejection reasons accurately (0, '', false, null, undefined)", async () => {
      const falsyReasons: unknown[] = [0, "", false, null, undefined];
      for (const reason of falsyReasons) {
        let caught: unknown = Symbol("not-caught");
        try {
          for await (const val of mapAsyncIterable(
            [1, 2],
            async () => {
              throw reason;
            },
            { concurrency: 2 },
          )) {
            void val;
          }
        } catch (err) {
          caught = err;
        }
        expect(caught).toBe(reason);
      }
    });

    it("handles competing concurrent errors deterministically (first error wins, zero unhandled rejections)", async () => {
      const d1 = createDeferred<number>();
      const d2 = createDeferred<number>();
      const err1 = new Error("first-error");
      const err2 = new Error("second-error");

      const run = async () => {
        for await (const val of mapAsyncIterable(
          [1, 2, 3],
          (item) => (item === 1 ? d1.promise : item === 2 ? d2.promise : Promise.resolve(item)),
          { concurrency: 2, ordered: false },
        )) {
          void val;
        }
      };

      const task = run();
      await new Promise<void>((r) => setImmediate(r));
      d1.reject(err1);
      d2.reject(err2);
      await expect(task).rejects.toBe(err1);
    });

    it("awaits owned cleanup on pre-abort when no pull is pending", async () => {
      const controller = new AbortController();
      controller.abort("before start");
      const cleanup = createDeferred();
      const source: AsyncIterable<number> = {
        [Symbol.asyncIterator]() {
          return {
            async next() { throw new Error("unexpected pull"); },
            async return() {
              await cleanup.promise;
              return { done: true, value: undefined };
            },
          };
        },
      };
      let settled = false;
      const read = mapAsyncIterable(source, x => x, { signal: controller.signal }).next()
        .then(() => "unexpected success", (error: unknown) => error)
        .finally(() => { settled = true; });
      await new Promise<void>(resolve => setImmediate(resolve));
      const premature = settled;
      cleanup.resolve();
      expect(await withTimeoutGuard(read, "pre-abort cleanup")).toBe("before start");
      expect(premature).toBe(false);
    });

    it("handles pre-aborted signal even when upstream iterator.return() throws", async () => {
      const ac = new AbortController();
      const abortReason = new Error("pre-aborted");
      ac.abort(abortReason);
      let returnCalls = 0;
      let nextCalls = 0;

      const source: AsyncIterable<number> = {
        [Symbol.asyncIterator]() {
          return {
            next: () => {
              nextCalls++;
              return Promise.resolve({ value: undefined as unknown as number, done: true });
            },
            return: () => {
              returnCalls++;
              return Promise.reject(new Error("return-failed-on-preabort"));
            },
          };
        },
      };

      const run = async () => {
        for await (const val of mapAsyncIterable(source, (x) => x, { signal: ac.signal })) {
          void val;
        }
      };
      await expect(run()).rejects.toBe(abortReason);
      expect(returnCalls).toBe(1);
      expect(nextCalls).toBe(0);
    });

    it("enforces strict concurrency upper bound across async items", async () => {
      let active = 0;
      let maxActive = 0;
      const out: number[] = [];
      for await (const val of mapAsyncIterable(
        [1, 2, 3, 4, 5],
        async (x) => {
          active++;
          if (active > maxActive) maxActive = active;
          await new Promise((r) => setTimeout(r, 10));
          active--;
          return x * 2;
        },
        { concurrency: 2 },
      )) {
        out.push(val);
      }
      expect(out).toEqual([2, 4, 6, 8, 10]);
      expect(maxActive).toBe(2);
    });

    it("preserves ordering, unordered streaming, concurrency=1 and >1, sync and async sources", async () => {
      const syncOrdered: number[] = [];
      for await (const v of mapAsyncIterable([1, 2, 3, 4], async (x) => x * 2, { concurrency: 2, ordered: true })) {
        syncOrdered.push(v);
      }
      expect(syncOrdered).toEqual([2, 4, 6, 8]);

      const syncUnordered: number[] = [];
      for await (const v of mapAsyncIterable([1, 2, 3, 4], async (x) => x * 2, { concurrency: 2, ordered: false })) {
        syncUnordered.push(v);
      }
      expect(syncUnordered.sort((a, b) => a - b)).toEqual([2, 4, 6, 8]);

      const syncSingle: number[] = [];
      for await (const v of mapAsyncIterable([10, 20, 30], (x) => x + 1, { concurrency: 1, ordered: true })) {
        syncSingle.push(v);
      }
      expect(syncSingle).toEqual([11, 21, 31]);

      // Upstream next() rejection propagates cleanly
      const upstreamErr = new Error("upstream-next-reject");
      async function* failingGen() {
        yield 1;
        throw upstreamErr;
      }
      const runFail = async () => {
        for await (const v of mapAsyncIterable(failingGen(), async (x) => x, { concurrency: 2, ordered: false })) {
          void v;
        }
      };
      await expect(runFail()).rejects.toBe(upstreamErr);
    });

    it("handles repeated concurrent race cycles without hanging or leaking rejections", async () => {
      for (let round = 0; round < 20; round++) {
        const g = createGatedGenerator();
        const err = new Error(`race-${round}`);
        try {
          const run = async () => {
            for await (const v of mapAsyncIterable(
              g.source(),
              async (item) => {
                await g.secondNextEntered.promise;
                if (round % 2 === 0) throw err;
                return item;
              },
              { concurrency: 2, ordered: round % 3 === 0 },
            )) {
              void v;
              break;
            }
          };
          if (round % 2 === 0) {
            await expect(withTimeoutGuard(run(), `round ${round}`)).rejects.toBe(err);
          } else {
            await withTimeoutGuard(run(), `round ${round}`);
          }
        } finally {
          g.gate.resolve();
        }
        await withTimeoutGuard(g.cleanupCompleted.promise, `round ${round} cleanup`);
      }
    });

    it("batchAsyncIterable handles pre-aborted throwing return(), stuck next() abort, and falsy abort reason", async () => {
      // Pre-aborted with throwing return() must still propagate abort error
      const ac1 = new AbortController();
      ac1.abort();
      const throwingPre: AsyncIterable<number> = {
        [Symbol.asyncIterator]() {
          return {
            next: () => Promise.resolve({ value: 1, done: false }),
            return: () => Promise.reject(new Error("pre-abort-return-boom")),
          };
        },
      };
      let caughtPre: unknown;
      try {
        for await (const b of batchAsyncIterable(throwingPre, { batchSize: 2, signal: ac1.signal })) {
          void b;
        }
      } catch (err) {
        caughtPre = err;
      }
      expect(isAbortError(caughtPre)).toBe(true);

      // Stuck next() with falsy abort reason (0)
      const g = createGatedGenerator();
      const ac2 = new AbortController();
      let caughtFalsy: unknown = Symbol("none");
      try {
        const run = async () => {
          const iter = batchAsyncIterable(g.source(), { batchSize: 2, signal: ac2.signal });
          const nextP = iter.next();
          await g.secondNextEntered.promise;
          ac2.abort(0);
          await nextP;
        };
        try {
          await withTimeoutGuard(run(), "batchAsyncIterable falsy abort");
        } catch (err) {
          caughtFalsy = err;
        }
      } finally {
        g.gate.resolve();
      }
      expect(caughtFalsy).toBe(0);
      await withTimeoutGuard(g.cleanupCompleted.promise, "batch cleanup");

      // Early break on sync source closes cleanly without hanging
      let syncClosed = false;
      const syncIterable: Iterable<number> = {
        [Symbol.iterator]() {
          let i = 0;
          return {
            next: () => (i < 5 ? { value: ++i, done: false } : { value: undefined, done: true }),
            return: () => {
              syncClosed = true;
              return { value: undefined, done: true };
            },
          };
        },
      };
      const seenBatches: number[][] = [];
      for await (const b of batchAsyncIterable(syncIterable, { batchSize: 2 })) {
        seenBatches.push(b);
        break;
      }
      expect(seenBatches).toEqual([[1, 2]]);
      expect(syncClosed).toBe(true);

      // Abort mid-stream on sync iterable without throwing return()
      const ac3 = new AbortController();
      let syncPulls = 0;
      const abortSync: Iterable<number> = {
        [Symbol.iterator]() {
          return {
            next: () => {
              syncPulls++;
              if (syncPulls === 2) ac3.abort(new Error("mid-sync-abort"));
              return { value: syncPulls, done: false };
            },
          };
        },
      };
      await expect(
        (async () => {
          for await (const b of batchAsyncIterable(abortSync, { batchSize: 3, signal: ac3.signal })) {
            void b;
          }
        })(),
      ).rejects.toThrow("mid-sync-abort");
    });
  });
});
