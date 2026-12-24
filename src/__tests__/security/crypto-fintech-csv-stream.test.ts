import {
  amortizeLoan,
  basisPointsToRate,
  batchAsyncIterable,
  compoundInterest,
  createTokenBucket,
  decodeBase64Url,
  encodeBase64Url,
  formatCsvRow,
  formatIsoDuration,
  generateToken,
  generateUuidV7,
  hasErrorCode,
  hmacSha256,
  isAbortError,
  isValidLuhn,
  mapAsyncIterable,
  parseCsv,
  parseIsoDuration,
  percentageChange,
  rateToBasisPoints,
  sha256,
  sumMoney,
  addMoney,
  verifyHmacSha256,
} from "../../index";

describe("v1.3.0 Pillar 1: Web Crypto & Identifiers", () => {
  describe("encodeBase64Url / decodeBase64Url", () => {
    it("encodes and decodes RFC 4648 vectors and UTF-8 strings without padding", () => {
      expect(encodeBase64Url("")).toBe("");
      expect(encodeBase64Url("f")).toBe("Zg");
      expect(encodeBase64Url("fo")).toBe("Zm8");
      expect(encodeBase64Url("foo")).toBe("Zm9v");
      expect(encodeBase64Url("foobar")).toBe("Zm9vYmFy");
      expect(encodeBase64Url(new Uint8Array([0xfb, 0xff, 0xfe]))).toBe("-__-");

      const decoded = decodeBase64Url("-__-");
      expect(Array.from(decoded)).toEqual([0xfb, 0xff, 0xfe]);

      const phrase = "Phan Hoàng Quốc Tú 🚀";
      const encoded = encodeBase64Url(phrase);
      expect(encoded).not.toMatch(/[+/=]/);
      expect(new TextDecoder().decode(decodeBase64Url(encoded))).toBe(phrase);
    });

    it("rejects non-alphabet characters, invalid length, padding, and non-canonical trailing bits", () => {
      expect(() => decodeBase64Url("Zm9v=")).toThrow();
      expect(() => decodeBase64Url("a+b/")).toThrow();
      expect(() => decodeBase64Url("Zm9 v")).toThrow();
      expect(() => decodeBase64Url("A")).toThrow();
      // 'B' in second char of 2-char group has non-zero lower 4 bits
      try {
        decodeBase64Url("AB");
        throw new Error("expected failure");
      } catch (err) {
        expect(hasErrorCode(err, "ERR_INVALID_FORMAT")).toBe(true);
      }
      // 3-char group with non-zero lower 2 bits ('B' = 1)
      try {
        decodeBase64Url("AAB");
        throw new Error("expected failure");
      } catch (err) {
        expect(hasErrorCode(err, "ERR_INVALID_FORMAT")).toBe(true);
      }
    });
  });

  describe("generateUuidV7", () => {
    it("produces canonical RFC 9562 UUIDv7 strings sorted by timestamp", () => {
      const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
      const a = generateUuidV7({ timestamp: 1_700_000_000_000 });
      const b = generateUuidV7({ timestamp: new Date(1_700_000_000_001) });
      const live = generateUuidV7();

      expect(a).toMatch(uuidPattern);
      expect(b).toMatch(uuidPattern);
      expect(live).toMatch(uuidPattern);
      expect(a < b).toBe(true);
      // 1_700_000_000_000 = 0x018bcfe56800
      expect(a.slice(0, 13)).toBe("018bcfe5-6800");
    });

    it("rejects negative, overflowing, or invalid timestamps", () => {
      try {
        generateUuidV7({ timestamp: -1 });
        throw new Error("expected failure");
      } catch (err) {
        expect(hasErrorCode(err, "ERR_OUT_OF_RANGE")).toBe(true);
      }
      try {
        generateUuidV7({ timestamp: 0x1_0000_0000_0000 });
        throw new Error("expected failure");
      } catch (err) {
        expect(hasErrorCode(err, "ERR_OUT_OF_RANGE")).toBe(true);
      }
      try {
        generateUuidV7({ timestamp: new Date("invalid") });
        throw new Error("expected failure");
      } catch (err) {
        expect(hasErrorCode(err, "ERR_INVALID_ARG_VALUE")).toBe(true);
      }
    });
  });

  describe("generateToken", () => {
    it("generates CSPRNG tokens in base64url and hex encodings", () => {
      const b64 = generateToken();
      expect(b64).toMatch(/^[A-Za-z0-9_-]{43}$/);
      const hex = generateToken(16, { encoding: "hex" });
      expect(hex).toMatch(/^[0-9a-f]{32}$/);
      expect(generateToken(32)).not.toBe(generateToken(32));
    });

    it("rejects out-of-range byteLength and invalid encoding", () => {
      expect(() => generateToken(0)).toThrow();
      expect(() => generateToken(1025)).toThrow();
      expect(() => generateToken(16, { encoding: "utf8" as never })).toThrow();
    });
  });

  describe("sha256 / hmacSha256 / verifyHmacSha256", () => {
    it("matches NIST SHA-256 and RFC 4231 HMAC-SHA256 test vectors", async () => {
      expect(await sha256("")).toBe("e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
      expect(await sha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
      const b64Hash = await sha256("abc", { encoding: "base64url" });
      expect(b64Hash).toBe("ungWv48Bz-pBQUDeXa4iI7ADYaOWF3qctBD_YfIAFa0");

      // RFC 4231 Test Case 2: Key = "Jefe", Data = "what do ya want for nothing?"
      const mac = await hmacSha256("Jefe", "what do ya want for nothing?");
      expect(mac).toBe("5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843");

      const macB64 = await hmacSha256("Jefe", "what do ya want for nothing?", { encoding: "base64url" });
      expect(macB64).toBe("W9zBRr9gdU5qBCQmCJV1x1oAPwidJzmDnexYuWTsOEM");
    });

    it("verifies webhook signatures in constant time with optional prefix", async () => {
      const secret = "whsec_live_123";
      const payload = '{"event":"invoice.paid","amount":"100.00"}';
      const sig = await hmacSha256(secret, payload);

      expect(await verifyHmacSha256(secret, payload, sig)).toBe(true);
      expect(await verifyHmacSha256(secret, payload, sig.toUpperCase())).toBe(true);
      expect(await verifyHmacSha256(secret, payload, `sha256=${sig}`, { prefix: "sha256=" })).toBe(true);
      expect(await verifyHmacSha256(secret, payload, `sha1=${sig}`, { prefix: "sha256=" })).toBe(false);
      expect(await verifyHmacSha256(secret, payload, sig.slice(0, -1) + (sig.endsWith("0") ? "1" : "0"))).toBe(false);
      expect(await verifyHmacSha256(secret, payload, "short")).toBe(false);
      expect(await verifyHmacSha256(secret, payload, 123 as never)).toBe(false);

      const sigB64 = await hmacSha256(secret, payload, { encoding: "base64url" });
      expect(await verifyHmacSha256(secret, payload, sigB64, { encoding: "base64url" })).toBe(true);
      // Base64URL is case-sensitive
      expect(await verifyHmacSha256(secret, payload, sigB64.toUpperCase(), { encoding: "base64url" })).toBe(false);
    });

    it("rejects empty HMAC secret with ERR_INVALID_ARG_VALUE", async () => {
      await expect(hmacSha256("", "msg")).rejects.toMatchObject({ code: "ERR_INVALID_ARG_VALUE" });
      await expect(hmacSha256(new Uint8Array(0), "msg")).rejects.toMatchObject({ code: "ERR_INVALID_ARG_VALUE" });
    });
  });
});

describe("v1.3.0 Pillar 2: Fintech & Ledger Precision", () => {
  it("converts basis points and computes exact percentageChange", () => {
    expect(basisPointsToRate(50)).toBe("0.005");
    expect(basisPointsToRate("12.5")).toBe("0.00125");
    expect(basisPointsToRate(0)).toBe("0");
    expect(rateToBasisPoints(0.005)).toBe("50");
    expect(rateToBasisPoints("0.00125")).toBe("12.5");
    expect(percentageChange(100, 125)).toBe("25");
    expect(percentageChange(100, 75)).toBe("-25");
    expect(percentageChange(-100, -50)).toBe("50");
    expect(percentageChange("0.1", "0.3")).toBe("200");
    expect(() => percentageChange(0, 10)).toThrow();
  });

  it("computes exact compoundInterest with principal + interest === total", () => {
    const res = compoundInterest("1000.00", "0.05", 2, { currency: "USD", compoundsPerYear: 12 });
    expect(res.principal).toBe("1000.00");
    expect(res.total).toBe("1104.94");
    expect(res.interest).toBe("104.94");
    expect(addMoney(res.principal, res.interest, { currency: "USD" })).toBe(res.total);

    const zeroRate = compoundInterest("500.00", "0", 5, { currency: "USD" });
    expect(zeroRate).toEqual({ principal: "500.00", interest: "0.00", total: "500.00" });

    const jpy = compoundInterest("100000", "0.03", 1, { currency: "JPY", compoundsPerYear: 1 });
    expect(jpy).toEqual({ principal: "100000", interest: "3000", total: "103000" });

    expect(() => compoundInterest("-10", "0.05", 1, { currency: "USD" })).toThrow();
    expect(() => compoundInterest("10", "0.05", 0.5, { currency: "USD", compoundsPerYear: 1 })).toThrow();
  });

  it("generates balanced amortizeLoan schedules for 0% BNPL and interest-bearing loans", () => {
    const bnpl = amortizeLoan("100.00", "0", 3, { currency: "USD" });
    expect(bnpl.schedule).toHaveLength(3);
    expect(bnpl.totalInterest).toBe("0.00");
    expect(bnpl.totalPayment).toBe("100.00");
    expect(bnpl.schedule[2]!.balance).toBe("0.00");
    expect(sumMoney(bnpl.schedule.map((e) => e.principal), { currency: "USD" })).toBe("100.00");

    const loan = amortizeLoan("10000.00", "0.06", 12, { currency: "USD" });
    expect(loan.schedule).toHaveLength(12);
    expect(loan.monthlyPayment).toBe("860.66");
    expect(loan.schedule[11]!.balance).toBe("0.00");
    expect(sumMoney(loan.schedule.map((e) => e.principal), { currency: "USD" })).toBe("10000.00");
    expect(sumMoney(loan.schedule.map((e) => e.interest), { currency: "USD" })).toBe(loan.totalInterest);
    expect(sumMoney(loan.schedule.map((e) => e.payment), { currency: "USD" })).toBe(loan.totalPayment);
    expect(addMoney(loan.principal, loan.totalInterest, { currency: "USD" })).toBe(loan.totalPayment);

    const vnd = amortizeLoan("10000000", "0.12", 6, { currency: "VND" });
    expect(vnd.schedule[5]!.balance).toBe("0");
    expect(sumMoney(vnd.schedule.map((e) => e.principal), { currency: "VND" })).toBe("10000000");

    expect(() => amortizeLoan("1000", "0.05", 0, { currency: "USD" })).toThrow();
    expect(() => amortizeLoan("1000", "0.05", 1201, { currency: "USD" })).toThrow();
  });

  it("validates Luhn checksums safely without throwing or backtracking", () => {
    expect(isValidLuhn("79927398713")).toBe(true);
    expect(isValidLuhn("7992-7398-713")).toBe(true);
    expect(isValidLuhn("4532 0151 1283 0366")).toBe(true);
    expect(isValidLuhn("79927398714")).toBe(false);
    expect(isValidLuhn("0")).toBe(false);
    expect(isValidLuhn("abc")).toBe(false);
    expect(isValidLuhn("")).toBe(false);
    expect(isValidLuhn(null)).toBe(false);
    expect(isValidLuhn("0".repeat(65))).toBe(false);
  });
});

describe("v1.3.0 Pillar 3: RFC 4180 CSV & ISO 8601 Duration", () => {
  describe("parseCsv", () => {
    it("parses RFC 4180 CSV with quotes, multiline cells, BOM, CRLF, and headers", () => {
      const csv = '\uFEFFname,note,amount\r\n"Alice ""A""", "line1\nline2"'.replace(', "', ',"') + ",10.50\r\nBob,ok,20.00\r\n";
      const rows = parseCsv(csv);
      expect(rows).toEqual([
        ["name", "note", "amount"],
        ['Alice "A"', "line1\nline2", "10.50"],
        ["Bob", "ok", "20.00"],
      ]);

      const objects = parseCsv(csv, { headers: true });
      expect(objects).toEqual([
        { name: 'Alice "A"', note: "line1\nline2", amount: "10.50" },
        { name: "Bob", note: "ok", amount: "20.00" },
      ]);

      expect(parseCsv("a;b\n\n1;2", { delimiter: ";", skipEmptyLines: true })).toEqual([
        ["a", "b"],
        ["1", "2"],
      ]);
      expect(parseCsv("")).toEqual([]);
      expect(parseCsv("\uFEFFa,b", { stripBom: false })).toEqual([["\uFEFFa", "b"]]);

      // Round-trip with formatCsvRow
      const encoded = formatCsvRow(['hello, "world"', "line1\nline2", "plain"], { protectFormulas: false });
      expect(parseCsv(encoded)).toEqual([['hello, "world"', "line1\nline2", "plain"]]);
    });

    it("prevents prototype pollution on __proto__ headers and enforces DoS/syntax limits", () => {
      const records = parseCsv("__proto__,name\npolluted,Alice", { headers: true });
      expect(records).toHaveLength(1);
      expect(Object.getPrototypeOf(records[0])).toBe(Object.prototype);
      expect(Object.prototype.hasOwnProperty.call(records[0], "__proto__")).toBe(true);
      expect(({} as Record<string, unknown>)["polluted"]).toBeUndefined();

      try {
        parseCsv("a,b\n1,2\n3,4", { maxRows: 2 });
        throw new Error("expected maxRows error");
      } catch (err) {
        expect(hasErrorCode(err, "ERR_OUT_OF_RANGE")).toBe(true);
      }

      try {
        parseCsv("abcdef", { maxBytes: 4 });
        throw new Error("expected maxBytes error");
      } catch (err) {
        expect(hasErrorCode(err, "ERR_OUT_OF_RANGE")).toBe(true);
      }

      for (const bad of ['"unterminated', 'a"b,c', '"ok"trailing,b']) {
        try {
          parseCsv(bad);
          throw new Error(`expected format error for ${bad}`);
        } catch (err) {
          expect(hasErrorCode(err, "ERR_INVALID_FORMAT")).toBe(true);
        }
      }
    });
  });

  describe("parseIsoDuration / formatIsoDuration", () => {
    it("parses and formats canonical ISO 8601 durations including negative and fractional values", () => {
      const parsed = parseIsoDuration("P1Y2M3DT4H5M6.5S");
      expect(parsed).toEqual({
        sign: 1,
        years: 1,
        months: 2,
        weeks: 0,
        days: 3,
        hours: 4,
        minutes: 5,
        seconds: 6.5,
      });
      expect(formatIsoDuration(parsed)).toBe("P1Y2M3DT4H5M6.5S");

      expect(parseIsoDuration("-PT1H30M")).toEqual({
        sign: -1,
        years: 0,
        months: 0,
        weeks: 0,
        days: 0,
        hours: 1,
        minutes: 30,
        seconds: 0,
      });
      expect(formatIsoDuration({ sign: -1, hours: 1, minutes: 30 })).toBe("-PT1H30M");
      expect(parseIsoDuration("P2W").weeks).toBe(2);
      expect(parseIsoDuration("PT0,25S").seconds).toBe(0.25);
      expect(formatIsoDuration({})).toBe("PT0S");
    });

    it("rejects malformed ISO 8601 duration strings", () => {
      for (const bad of ["", "P", "PT", "1H", "P1D2Y", "P1.5Y2M", "P1YT"]) {
        try {
          parseIsoDuration(bad);
          throw new Error(`expected format error for ${bad}`);
        } catch (err) {
          expect(hasErrorCode(err, "ERR_INVALID_FORMAT")).toBe(true);
        }
      }
    });
  });
});

describe("v1.3.0 Pillar 4: Async Streaming & Token Bucket", () => {
  describe("mapAsyncIterable", () => {
    it("preserves order by default with bounded concurrency and supports unordered mode", async () => {
      let active = 0;
      let peak = 0;
      const out: number[] = [];
      for await (const val of mapAsyncIterable(
        [30, 5, 20, 1],
        async (ms) => {
          active++;
          peak = Math.max(peak, active);
          await new Promise((r) => setTimeout(r, ms));
          active--;
          return ms * 2;
        },
        { concurrency: 2 },
      )) {
        out.push(val);
      }
      expect(peak).toBeLessThanOrEqual(2);
      expect(out).toEqual([60, 10, 40, 2]);

      const unordered: number[] = [];
      for await (const val of mapAsyncIterable(
        [30, 1],
        async (ms) => {
          await new Promise((r) => setTimeout(r, ms));
          return ms;
        },
        { concurrency: 2, ordered: false },
      )) {
        unordered.push(val);
      }
      expect(unordered).toEqual([1, 30]);
    });

    it("closes upstream async iterator on early break and AbortSignal", async () => {
      let closed = false;
      async function* source() {
        try {
          for (let i = 0; i < 10; i++) yield i;
        } finally {
          closed = true;
        }
      }

      const collected: number[] = [];
      for await (const value of mapAsyncIterable(source(), async (x) => x * 10, { concurrency: 2 })) {
        collected.push(value);
        if (collected.length === 2) break;
      }
      expect(collected).toEqual([0, 10]);
      expect(closed).toBe(true);

      const controller = new AbortController();
      controller.abort();
      let abortErr: unknown;
      try {
        for await (const item of mapAsyncIterable([1, 2], (x) => x, { signal: controller.signal })) {
          void item;
        }
      } catch (err) {
        abortErr = err;
      }
      expect(isAbortError(abortErr)).toBe(true);
    });
  });

  describe("batchAsyncIterable", () => {
    it("yields fixed batches plus partial trailing batch and honors early break", async () => {
      async function* nums() {
        for (const n of [1, 2, 3, 4, 5]) yield n;
      }
      const batches: number[][] = [];
      for await (const batch of batchAsyncIterable(nums(), { batchSize: 2 })) {
        batches.push(batch);
      }
      expect(batches).toEqual([[1, 2], [3, 4], [5]]);
    });
  });

  describe("createTokenBucket", () => {
    it("supports burst capacity, synchronous tryAcquire, clock refill, queueing, abort, and clear", async () => {
      let currentMs = 0;
      const bucket = createTokenBucket({
        capacity: 3,
        refillTokens: 1,
        refillIntervalMs: 100,
        now: () => currentMs,
      });

      expect(bucket.availableTokens).toBe(3);
      expect(bucket.tryAcquire(2)).toBe(true);
      expect(bucket.availableTokens).toBe(1);
      expect(bucket.tryAcquire(2)).toBe(false);

      currentMs += 150;
      expect(bucket.availableTokens).toBe(2.5);
      expect(await bucket(() => "burst-ok", { cost: 2 })).toBe("burst-ok");
      expect(bucket.availableTokens).toBe(0.5);

      // Queue with AbortSignal cancellation
      const ac = new AbortController();
      const aborted = bucket(() => "never", { signal: ac.signal });
      expect(bucket.pendingCount).toBe(1);
      ac.abort();
      const abortErr = await aborted.catch((err) => err);
      expect(isAbortError(abortErr)).toBe(true);
      expect(bucket.pendingCount).toBe(0);

      // Queue + clear()
      const queued = bucket(() => "cleared");
      expect(bucket.pendingCount).toBe(1);
      expect(bucket.clear()).toBe(1);
      const clearErr = await queued.catch((err) => err);
      expect(isAbortError(clearErr)).toBe(true);
      expect(bucket.pendingCount).toBe(0);

      // Real timer refill check
      const liveBucket = createTokenBucket({
        capacity: 1,
        initialTokens: 0,
        refillTokens: 1,
        refillIntervalMs: 15,
      });
      expect(await liveBucket(() => "refilled")).toBe("refilled");

      // Cost > capacity rejected
      expect(() => bucket.tryAcquire(4)).toThrow();
    });

    it("unblocks low-cost queued waiter immediately when high-cost head waiter aborts, and enforces maxQueue", async () => {
      let currentMs = 0;
      const bucket = createTokenBucket({
        capacity: 5,
        initialTokens: 2,
        refillTokens: 1,
        refillIntervalMs: 1000,
        maxQueue: 2,
        now: () => currentMs,
      });

      const headAc = new AbortController();
      const headTask = bucket(() => "head", { cost: 4, signal: headAc.signal });
      const tailTask = bucket(() => "tail-unblocked", { cost: 2 });
      // Queue is now at maxQueue = 2
      await expect(bucket(() => "overflow")).rejects.toMatchObject({ code: "ERR_OUT_OF_RANGE" });

      headAc.abort();
      const headErr = await headTask.catch((err) => err);
      expect(isAbortError(headErr)).toBe(true);
      // Tail needed only 2 tokens and bucket had 2 tokens -> must run immediately without waiting!
      expect(await tailTask).toBe("tail-unblocked");
      expect(bucket.clear()).toBe(0);
    });
  });

  describe("v1.3.0 Hardening & Edge-Case Matrix", () => {
    it("enforces TypeError on ERR_INVALID_FORMAT in parseCsv and covers CR, trailing commas, and invalid options", () => {
      for (const bad of ['"unterminated', 'a"b,c', '"ok"trailing,b']) {
        try {
          parseCsv(bad);
          throw new Error("expected failure");
        } catch (err) {
          expect(err).toBeInstanceOf(TypeError);
          expect(hasErrorCode(err, "ERR_INVALID_FORMAT")).toBe(true);
        }
      }
      expect(parseCsv("a,b\r1,2\r")).toEqual([["a", "b"], ["1", "2"]]);
      expect(parseCsv("a,b,")).toEqual([["a", "b", ""]]);
      expect(parseCsv('""')).toEqual([[""]]);
      expect(parseCsv("a,b\n", { headers: true })).toEqual([]);
      expect(parseCsv("k,k\n1,2", { headers: true })).toEqual([{ k: "2" }]);
      expect(parseCsv("a,b\n1", { headers: true })).toEqual([{ a: "1", b: "" }]);
      expect(() => parseCsv(123 as never)).toThrow(TypeError);
      expect(() => parseCsv("a,b", null as never)).toThrow(TypeError);
      expect(() => parseCsv("a,b", { delimiter: '"' })).toThrow(RangeError);
      expect(() => parseCsv("a,b", { delimiter: "\n" })).toThrow(RangeError);
      expect(() => parseCsv("a,b", { headers: "yes" as never })).toThrow(TypeError);
      expect(() => parseCsv("a,b", { stripBom: "yes" as never })).toThrow(TypeError);
      expect(() => parseCsv("a,b", { skipEmptyLines: 1 as never })).toThrow(TypeError);
      expect(() => parseCsv("a,b", { maxBytes: 0 })).toThrow(RangeError);
      expect(() => parseCsv("a,b", { maxRows: 0 })).toThrow(RangeError);
    });

    it("covers crypto binary inputs, option guards, and Unicode hex edge cases", async () => {
      const raw = new Uint8Array([1, 2, 3, 4]);
      expect(await sha256(raw)).toHaveLength(64);
      const mac = await hmacSha256(raw, raw);
      expect(await verifyHmacSha256(raw, raw, mac)).toBe(true);
      // Turkish dotted I (\u0130) must not crash or match
      expect(await verifyHmacSha256(raw, raw, "\u0130".repeat(64))).toBe(false);
      expect(() => encodeBase64Url(123 as never)).toThrow(TypeError);
      expect(() => decodeBase64Url(123 as never)).toThrow(TypeError);
      expect(() => generateUuidV7(null as never)).toThrow(TypeError);
      expect(() => generateUuidV7({ timestamp: 1.5 })).toThrow(TypeError);
      expect(() => generateUuidV7({ timestamp: "now" as never })).toThrow(TypeError);
      expect(() => generateToken(1.5)).toThrow(TypeError);
      expect(() => generateToken(16, null as never)).toThrow(TypeError);
      await expect(sha256("a", null as never)).rejects.toThrow(TypeError);
      await expect(hmacSha256("k", "m", null as never)).rejects.toThrow(TypeError);
      await expect(verifyHmacSha256("k", "m", "00", null as never)).rejects.toThrow(TypeError);
      await expect(verifyHmacSha256("k", "m", "00", { prefix: 123 as never })).rejects.toThrow(TypeError);
    });

    it("covers fintech overflow, zero-principal, tiny-principal, and option guards", () => {
      expect(amortizeLoan("0", "0.05", 3, { currency: "USD" }).totalPayment).toBe("0.00");
      const tiny = amortizeLoan("0.01", "0", 3, { currency: "USD" });
      expect(tiny.schedule[2]!.balance).toBe("0.00");
      expect(sumMoney(tiny.schedule.map((e) => e.principal), { currency: "USD" })).toBe("0.01");

      try {
        compoundInterest("100", "1e1000", 1000, { currency: "USD" });
        throw new Error("expected overflow");
      } catch (err) {
        expect(hasErrorCode(err, "ERR_OVERFLOW")).toBe(true);
      }
      try {
        amortizeLoan("100", "1e1000", 600, { currency: "USD" });
        throw new Error("expected overflow");
      } catch (err) {
        expect(hasErrorCode(err, "ERR_OVERFLOW")).toBe(true);
      }

      expect(() => compoundInterest("100", "-0.01", 1, { currency: "USD" })).toThrow(RangeError);
      expect(() => compoundInterest("100", "0.05", -1, { currency: "USD" })).toThrow(RangeError);
      expect(() => compoundInterest("100", "0.05", 1, { currency: "USD", compoundsPerYear: 400 })).toThrow(RangeError);
      expect(() => compoundInterest("100", "0.05", 1000, { currency: "USD", compoundsPerYear: 12 })).toThrow(RangeError);
      expect(() => amortizeLoan("-100", "0.05", 12, { currency: "USD" })).toThrow(RangeError);
      expect(() => amortizeLoan("100", "-0.05", 12, { currency: "USD" })).toThrow(RangeError);
      expect(() => amortizeLoan("100", "0.05", 1.5, { currency: "USD" })).toThrow(TypeError);
    });

    it("covers ISO duration validation edges and stuck-stream AbortSignal in batchAsyncIterable", async () => {
      expect(parseIsoDuration("+P1Y").years).toBe(1);
      expect(() => parseIsoDuration(123 as never)).toThrow(TypeError);
      expect(() => parseIsoDuration(`P${"9".repeat(400)}S`)).toThrow(RangeError);
      expect(() => formatIsoDuration(null as never)).toThrow(TypeError);
      expect(() => formatIsoDuration({ sign: 2 as never })).toThrow(RangeError);
      expect(() => formatIsoDuration({ hours: -1 })).toThrow(RangeError);
      expect(() => formatIsoDuration({ hours: Number.NaN })).toThrow(TypeError);
      expect(() => formatIsoDuration({ hours: 1.5, minutes: 30 })).toThrow(RangeError);

      // batchAsyncIterable must wake immediately when signal aborts during a hanging iterator.next() (no deadlock!)
      let upstreamClosed = false;
      const hangingStream: AsyncIterable<number> = {
        [Symbol.asyncIterator]() {
          let count = 0;
          return {
            next() {
              count++;
              if (count === 1) return Promise.resolve({ value: 1, done: false });
              return new Promise<IteratorResult<number>>(() => {});
            },
            return() {
              upstreamClosed = true;
              return Promise.resolve({ value: undefined, done: true });
            },
          };
        },
      };
      const ac = new AbortController();
      const got: number[][] = [];
      let caught: unknown;
      setTimeout(() => ac.abort(), 15);
      try {
        for await (const b of batchAsyncIterable(hangingStream, { batchSize: 2, signal: ac.signal })) {
          got.push(b);
        }
      } catch (err) {
        caught = err;
      }
      await new Promise((r) => setTimeout(r, 5));
      expect(isAbortError(caught)).toBe(true);
      expect(upstreamClosed).toBe(true);
      expect(got).toEqual([]);

      // Even a native async generator stuck forever inside next() must not deadlock on AbortSignal
      async function* stuckGenerator(): AsyncGenerator<number> {
        yield 1;
        await new Promise<void>(() => {});
      }
      const ac2 = new AbortController();
      setTimeout(() => ac2.abort(), 15);
      let stuckErr: unknown;
      try {
        for await (const b of batchAsyncIterable(stuckGenerator(), { batchSize: 2, signal: ac2.signal })) {
          void b;
        }
      } catch (err) {
        stuckErr = err;
      }
      expect(isAbortError(stuckErr)).toBe(true);

      // mapAsyncIterable stops pumping immediately on early break with slow source & error propagation
      let pulled = 0;
      async function* slowSource() {
        for (let i = 0; i < 20; i++) {
          pulled++;
          await new Promise((r) => setTimeout(r, 5));
          yield i;
        }
      }
      const firstTwo: number[] = [];
      for await (const v of mapAsyncIterable(slowSource(), async (x) => x, { concurrency: 2 })) {
        firstTwo.push(v);
        if (firstTwo.length === 2) break;
      }
      await new Promise((r) => setTimeout(r, 30));
      expect(firstTwo).toEqual([0, 1]);
      expect(pulled).toBeLessThan(8);

      // Mapper error rejects cleanly and closes source
      let errSourceClosed = false;
      async function* errSource() {
        try {
          yield 1;
          yield 2;
        } finally {
          errSourceClosed = true;
        }
      }
      const runErr = async () => {
        for await (const item of mapAsyncIterable(errSource(), async () => { throw new Error("boom"); }, { concurrency: 2 })) {
          void item;
        }
      };
      await expect(runErr()).rejects.toThrow("boom");
      expect(errSourceClosed).toBe(true);

      // Option guards for stream/bucket
      expect(() => mapAsyncIterable(null as never, (x) => x)).toThrow(TypeError);
      expect(() => mapAsyncIterable([1], (x) => x, { concurrency: 0 })).toThrow(RangeError);
      expect(() => batchAsyncIterable([1], { batchSize: 0 })).toThrow(RangeError);
      expect(() => createTokenBucket({ capacity: 0, refillTokens: 1, refillIntervalMs: 100 })).toThrow(RangeError);
      expect(() => createTokenBucket({ capacity: 1, refillTokens: 0, refillIntervalMs: 100 })).toThrow(RangeError);
      expect(() => createTokenBucket({ capacity: 1, refillTokens: 1, refillIntervalMs: 0 })).toThrow(RangeError);
      expect(() => createTokenBucket({ capacity: 1, initialTokens: 2, refillTokens: 1, refillIntervalMs: 100 })).toThrow(RangeError);
      expect(() => createTokenBucket({ capacity: 1, maxQueue: -1, refillTokens: 1, refillIntervalMs: 100 })).toThrow(RangeError);
    });
  });
});
