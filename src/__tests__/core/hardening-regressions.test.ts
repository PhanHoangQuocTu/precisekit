import { encodeUtf8, utf8ByteLength } from "../../utils/utf8";
import { constantTimeEqual } from "../../modules/security";
import { safeJsonParse } from "../../modules/helper/json";
import { createConcurrencyLimiter } from "../../modules/function/concurrent";
import { normalizeRecord } from "../../modules/normalization";
import { strip } from "../../modules/formatter/cleaning";
import { addMoney, compareMoney, convertMoney, subtractMoney, sumMoney } from "../../modules/money";

describe("v0.6.1 hardening regressions", () => {
  test("pure-JS UTF-8 fallback matches TextEncoder byte-for-byte including unpaired surrogates", () => {
    const NativeEncoder = globalThis.TextEncoder;
    const native = new NativeEncoder();
    const samples = [
      "",
      "hello world 123",
      "café naïve",
      "Tiếng Việt có dấu Đặng Thị Tú",
      "日本語テスト",
      "👨‍👩‍👧‍👦🇻🇳🚀",
      "\uD800",
      "\uDC00",
      "a\uD800b\uDC00c",
      "\uD800\uD800",
      "\uD83D\uDE00\uD800",
    ];
    try {
      // Simulate environments without global TextEncoder (e.g. bare vm realms).
      Object.defineProperty(globalThis, "TextEncoder", { value: undefined, configurable: true, writable: true });
      for (const sample of samples) {
        const expected = native.encode(sample);
        const actual = encodeUtf8(sample);
        expect(Array.from(actual)).toEqual(Array.from(expected));
        expect(utf8ByteLength(sample)).toBe(expected.byteLength);
      }
      expect(constantTimeEqual("café🚀", "café🚀")).toBe(true);
      expect(constantTimeEqual("café🚀", "café🛰")).toBe(false);
      expect(safeJsonParse('{"s":"🚀"}', { maxBytes: 12 })).toEqual({ ok: true, value: { s: "🚀" } });
      expect(safeJsonParse('{"s":"🚀"}', { maxBytes: 11 }).ok).toBe(false);
    } finally {
      Object.defineProperty(globalThis, "TextEncoder", { value: NativeEncoder, configurable: true, writable: true });
    }
  });

  test("safeJsonParse handles deep iterative nesting and nested arrays with unsafe keys", () => {
    const depth = 500;
    const deep = "[".repeat(depth) + "1" + "]".repeat(depth);
    expect(safeJsonParse(deep, { maxDepth: depth }).ok).toBe(true);
    expect(safeJsonParse(deep, { maxDepth: depth - 1 }).ok).toBe(false);

    const payload = '[{"__proto__":{"polluted":true},"constructor":"bad","prototype":"x","ok":1}]';
    expect(safeJsonParse(payload, { protoPolicy: "reject" }).ok).toBe(false);
    const stripped = safeJsonParse(payload, { protoPolicy: "strip" });
    expect(stripped).toEqual({ ok: true, value: [{ ok: 1 }] });
    if (stripped.ok) {
      const first = (stripped.value as Record<string, unknown>[])[0];
      expect(Object.getOwnPropertyNames(first)).toEqual(["ok"]);
    }
    expect(Object.prototype).not.toHaveProperty("polluted");
  });

  test("createConcurrencyLimiter validates options and handles pre-aborted signals cleanly", async () => {
    const limit = createConcurrencyLimiter(1);
    expect(() => limit(() => 1, null as unknown as Record<string, never>)).toThrow(TypeError);
    expect(() => limit(() => 1, "bad" as unknown as Record<string, never>)).toThrow(TypeError);

    const aborted = new AbortController();
    aborted.abort("pre-aborted");
    const spy = jest.fn(() => 1);
    await expect(limit(spy, { signal: aborted.signal })).rejects.toBe("pre-aborted");
    expect(spy).not.toHaveBeenCalled();
    expect(limit.activeCount).toBe(0);
    expect(limit.pendingCount).toBe(0);
  });

  test("normalizeRecord rejects non-boolean optional/nullable and nullable getter descriptors", () => {
    expect(normalizeRecord({ a: "x" }, { a: { normalize: strip, optional: "yes" as unknown as boolean } }).success).toBe(false);
    expect(normalizeRecord({ a: "x" }, { a: { normalize: strip, nullable: 1 as unknown as boolean } }).success).toBe(false);
    const get = jest.fn(() => true);
    expect(normalizeRecord({ a: null }, { a: Object.defineProperty({ normalize: strip }, "nullable", { get }) }).success).toBe(false);
    expect(get).not.toHaveBeenCalled();
  });

  test("money v2 mixed numeric kinds, roundingMode and option guards", () => {
    expect(sumMoney([1, 2n, "3.50"], { currency: "USD" })).toBe("6.50");
    expect(addMoney("1.005", "1.005", { currency: "USD", roundingMode: "half-up" })).toBe("2.02");
    expect(subtractMoney("5.005", "1.005", { currency: "USD", roundingMode: "half-even" })).toBe("4.00");
    expect(compareMoney("1.005", "1.00", { currency: "USD", roundingMode: "half-even" })).toBe(0);
    expect(convertMoney("1000000000000000000.00", "25450", { from: "USD", to: "VND" })).toBe("25450000000000000000000");
    expect(() => convertMoney("10", "1", null as unknown as { from: string; to: string })).toThrow(TypeError);
  });
});
