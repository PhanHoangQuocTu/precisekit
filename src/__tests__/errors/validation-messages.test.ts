import {
  batchAsync, convertMoney, createBackoffDelay, formatMoney, getSafeRedirectTarget, mapConcurrent,
  mapSettledConcurrent, normalizeArray, redactSensitiveFields, roundMoney, safeJsonParse, zonedTimeToUtc,
} from "../../index";

const bad = (value: unknown) => value as never;

describe("v0.7.2 specific validation messages", () => {
  it("names the invalid concurrency argument and the received value", () => {
    expect(() => mapConcurrent(bad("x"), async (v) => v, { concurrency: 1 })).toThrow('items must be an array, received "x"');
    expect(() => mapConcurrent([1], bad(1), { concurrency: 1 })).toThrow("mapper must be a function, received 1");
    expect(() => mapSettledConcurrent([1], bad(null), { concurrency: 1 })).toThrow("mapper must be a function, received null");
    expect(() => batchAsync([1], bad({}), { batchSize: 1 })).toThrow("processor must be a function, received an object");
  });

  it("includes the received options value", () => {
    expect(() => createBackoffDelay(bad(null))).toThrow("createBackoffDelay options must be an object, received null");
    expect(() => convertMoney("1", "1", bad(null))).toThrow("convertMoney options must be an object, received null");
    expect(() => roundMoney("1", bad(null))).toThrow("roundMoney options must be an object, received null");
    expect(() => formatMoney("1", bad(null))).toThrow("formatMoney options must be an object, received null");
    expect(() => zonedTimeToUtc("2026-01-01T00:00:00", "UTC", bad(null))).toThrow("options must be an object, received null");
    expect(() => safeJsonParse("{}", bad(null))).toThrow("options must be an object, received null");
  });

  it("explains security and normalization failures while keeping the old prefix", () => {
    expect(() => getSafeRedirectTarget("/", { fallback: "//evil.example" })).toThrow(/^Invalid redirect fallback: .*safe redirect target/);
    expect(() => redactSensitiveFields({}, { keys: [], replacement: bad({}) })).toThrow(/^Unsupported value for redaction: .*plain data/);
    expect(() => normalizeArray([], (v) => v as never, { onError: bad("skip") }))
      .toThrow('onError must be "collect" or "fail-fast", received "skip"');
  });
});
