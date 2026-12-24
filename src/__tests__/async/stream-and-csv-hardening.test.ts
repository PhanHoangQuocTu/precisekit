import {
  batchAsyncIterable,
  createTokenBucket,
  hasErrorCode,
  isAbortError,
  mapAsyncIterable,
  parseCsv,
} from "../../index";

describe("v1.3.1 Hardening: stream.ts branch coverage & fast-path parseCsv", () => {
  describe("mapAsyncIterable defensive branches", () => {
    it("validates source, options, ordered, and signal arguments", () => {
      expect(() => mapAsyncIterable({} as never, (x) => x)).toThrow(TypeError);
      expect(() => mapAsyncIterable([1], (x) => x, null as never)).toThrow(TypeError);
      expect(() => mapAsyncIterable([1], (x) => x, { ordered: "yes" as never })).toThrow(TypeError);
      expect(() => mapAsyncIterable([1], (x) => x, { signal: {} as never })).toThrow(TypeError);
    });

    it("propagates upstream source.next() errors and handles mid-flight abort + failing iterator.return()", async () => {
      async function* failingSource() {
        yield 1;
        throw new Error("source-failed");
      }
      const consumeFail = async () => {
        for await (const item of mapAsyncIterable(failingSource(), (x) => x, { concurrency: 2 })) {
          void item;
        }
      };
      await expect(consumeFail()).rejects.toThrow("source-failed");

      // Mid-flight abort while mapper is pending
      const ac = new AbortController();
      setTimeout(() => ac.abort(new Error("custom-abort")), 10);
      let caughtAbort: unknown;
      try {
        for await (const item of mapAsyncIterable(
          [1, 2, 3],
          async (x) => {
            await new Promise((r) => setTimeout(r, 40));
            return x;
          },
          { concurrency: 2, signal: ac.signal },
        )) {
          void item;
        }
      } catch (err) {
        caughtAbort = err;
      }
      expect((caughtAbort as Error).message).toBe("custom-abort");

      // Early break when upstream iterator.return() throws must still exit cleanly
      const throwingReturnSource: AsyncIterable<number> = {
        [Symbol.asyncIterator]() {
          let i = 0;
          return {
            next: () => Promise.resolve({ value: ++i, done: false }),
            return: () => Promise.reject(new Error("return-error")),
          };
        },
      };
      const got: number[] = [];
      for await (const v of mapAsyncIterable(throwingReturnSource, (x) => x, { concurrency: 1 })) {
        got.push(v);
        if (got.length === 1) break;
      }
      expect(got).toEqual([1]);
    });
  });

  describe("batchAsyncIterable defensive branches", () => {
    it("validates options, handles pre-aborted signal, early break with throwing return(), and source errors", async () => {
      expect(() => batchAsyncIterable([1], null as never)).toThrow(TypeError);
      expect(() => batchAsyncIterable([1], { batchSize: 2, signal: 123 as never })).toThrow(TypeError);

      // Pre-aborted signal
      let closedPre = false;
      async function* preSource() {
        try {
          yield 1;
        } finally {
          closedPre = true;
        }
      }
      const ac = new AbortController();
      ac.abort();
      let preErr: unknown;
      try {
        for await (const batch of batchAsyncIterable(preSource(), { batchSize: 2, signal: ac.signal })) {
          void batch;
        }
      } catch (err) {
        preErr = err;
      }
      expect(isAbortError(preErr)).toBe(true);
      expect(closedPre).toBe(false); // generator never started so return() is a no-op

      // Early break when return() throws
      const throwingReturn: AsyncIterable<number> = {
        [Symbol.asyncIterator]() {
          let i = 0;
          return {
            next: () => Promise.resolve({ value: ++i, done: false }),
            return: () => Promise.reject(new Error("cleanup-boom")),
          };
        },
      };
      const out: number[][] = [];
      for await (const b of batchAsyncIterable(throwingReturn, { batchSize: 2 })) {
        out.push(b);
        break;
      }
      expect(out).toEqual([[1, 2]]);

      // Empty iterable yields zero batches
      const empty: number[][] = [];
      for await (const b of batchAsyncIterable([], { batchSize: 3 })) empty.push(b);
      expect(empty).toEqual([]);
    });
  });

  describe("createTokenBucket defensive branches & queue compaction", () => {
    it("validates call options, handles pre-aborted signal, custom clear(reason), and >64 queue compaction", async () => {
      expect(() => createTokenBucket(null as never)).toThrow(TypeError);
      expect(() => createTokenBucket({ capacity: 1, refillTokens: 1, refillIntervalMs: 10, now: "bad" as never })).toThrow(TypeError);

      let nowMs = 0;
      const bucket = createTokenBucket({
        capacity: 100,
        initialTokens: 0,
        refillTokens: 100,
        refillIntervalMs: 5,
        now: () => nowMs,
      });

      expect(() => bucket(() => 1, null as never)).toThrow(TypeError);
      const preAc = new AbortController();
      preAc.abort();
      const preErr = await bucket(() => "no", { signal: preAc.signal }).catch((e) => e);
      expect(isAbortError(preErr)).toBe(true);

      // Custom clear reason
      const customReason = new Error("shutdown-now");
      const queued = bucket(() => "later");
      expect(bucket.clear(customReason)).toBe(1);
      await expect(queued).rejects.toBe(customReason);

      // Queue > 64 entries to exercise head-compaction branch cleanly
      const live = createTokenBucket({
        capacity: 1,
        initialTokens: 0,
        refillTokens: 100,
        refillIntervalMs: 5,
      });
      const tasks = Array.from({ length: 70 }, (_, i) => live(() => i));
      const results = await Promise.all(tasks);
      expect(results).toHaveLength(70);
      expect(results[0]).toBe(0);
      expect(results[69]).toBe(69);
    });
  });

  describe("fast-path parseCsv edge parity", () => {
    it("handles escaped quotes, CRLF/CR/LF after quotes, quoted empty fields, and malformed edges identically", () => {
      expect(parseCsv('"a""b",c\r\n"d\ne","f""g"\r"h","i"')).toEqual([
        ['a"b', "c"],
        ["d\ne", 'f"g'],
        ["h", "i"],
      ]);
      expect(parseCsv('"a",')).toEqual([["a", ""]]);
      expect(parseCsv(',"b"')).toEqual([["", "b"]]);
      expect(parseCsv('"""",""')).toEqual([['"', ""]]);
      expect(parseCsv("a,b\n\n\nc,d", { skipEmptyLines: true })).toEqual([
        ["a", "b"],
        ["c", "d"],
      ]);
      expect(parseCsv("a,b\n\"\"\nc,d", { skipEmptyLines: true })).toEqual([
        ["a", "b"],
        [""],
        ["c", "d"],
      ]);
      try {
        parseCsv('"abc""');
        throw new Error("expected unterminated");
      } catch (err) {
        expect(err).toBeInstanceOf(TypeError);
        expect(hasErrorCode(err, "ERR_INVALID_FORMAT")).toBe(true);
      }
      const polluted = parseCsv("__proto__,constructor,prototype\n1,2,3", { headers: true });
      expect(Object.getPrototypeOf(polluted[0])).toBe(Object.prototype);
      expect(Object.prototype.hasOwnProperty.call(polluted[0], "__proto__")).toBe(true);
      expect(polluted[0]!["constructor"]).toBe("2");
      expect(polluted[0]!["prototype"]).toBe("3");
    });
  });
});
