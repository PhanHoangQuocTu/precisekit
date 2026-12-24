// WinterCG / Edge-like runtime smoke test (no Node globals, no DOM, no Bun/Deno globals).
// Bundles dist/index.mjs with esbuild (already installed via tsup) and executes it inside a clean VM realm
// exposing only standard Web/ECMAScript globals found in Cloudflare Workers / Vercel Edge runtimes.
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { build } from "esbuild";
import { smokeV140 } from "./smoke-v140.mjs";

const entry = resolve("dist/index.mjs");
const bundle = await build({
  stdin: {
    contents: `import * as api from ${JSON.stringify(entry)}; globalThis.__precisekit = api;`,
    resolveDir: process.cwd(),
  },
  bundle: true,
  write: false,
  platform: "neutral",
  mainFields: ["module", "main"],
  format: "iife",
  target: "es2020",
  treeShaking: true,
  metafile: true,
});

assert.deepEqual(bundle.warnings, [], "edge bundle must produce zero esbuild warnings");
assert.deepEqual(bundle.metafile.outputs["stdin.js"].imports, [], "edge bundle must be 100% self-contained");

const edgeContext = {
  Intl,
  URL,
  URLSearchParams,
  TextEncoder,
  TextDecoder,
  AbortController,
  AbortSignal,
  DOMException,
  setTimeout,
  clearTimeout,
  structuredClone,
  crypto: globalThis.crypto,
  console,
};
edgeContext.globalThis = edgeContext;

runInNewContext(Buffer.from(bundle.outputFiles[0].contents).toString("utf8"), edgeContext, { timeout: 5000 });
const k = edgeContext.__precisekit;
assert.ok(k && typeof k === "object", "edge bundle must expose library exports");

// Runtime classification in an Edge / WinterCG realm (neither Node/Bun nor Browser/Worker)
assert.equal(k.isNode(), false);
assert.equal(k.isBrowser(), false);
assert.equal(k.isWebWorker(), false);
assert.equal(k.hasDOM(), false);
assert.equal(k.isServer(), false);
assert.equal(k.isClient(), false);

// Core domain smoke checks in Edge realm
assert.equal(k.summary(0.1, 0.2), 0.3);
assert.equal(k.round(1.005, 2), 1.01);
assert.equal(k.toMinorUnits("12.34", { currency: "USD" }), 1234n);
assert.equal(k.isPositiveMoney("0.01", { currency: "USD" }), true);
assert.equal(k.formatMoney("1234.50", { currency: "USD", locale: "en-US" }), "$1,234.50");
assert.equal(k.parseLocalizedCurrency("PTS\u00a01,234.56", { locale: "en-US", currency: "PTS", allowCustomCurrency: true }), "1234.56");
assert.equal(k.toCalendarDateInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh"), "2026-01-16");
assert.equal(k.addBusinessDays("2026-12-24", 1, { holidays: ["2026-12-25"] }), "2026-12-28");
assert.equal(k.formatDate("2026-01-15", "yyyy-MM-dd"), "2026-01-15");
assert.equal(k.slugify("Đặng Văn Lâm"), "dang-van-lam");
assert.equal(k.truncateText("👨‍👩‍👧‍👦🇻🇳abcd", 3, { ellipsis: "…" }), "👨‍👩‍👧‍👦🇻🇳…");
assert.equal(k.constantTimeEqual("tok_abc", "tok_abc"), true);
assert.equal(k.sanitizeFilename("../invoice\u202E.pdf"), "_invoice.pdf");
assert.equal(k.escapeCsvCell("=SUM(A1)"), "'=SUM(A1)");
const parsed = k.safeJsonParse('{"__proto__":{"a":1},"ok":true}', { protoPolicy: "strip" });
assert.equal(parsed.ok, true);
assert.equal(parsed.value.ok, true);
assert.equal(Object.prototype.hasOwnProperty.call(parsed.value, "__proto__"), false);
assert.deepEqual(structuredClone(parsed), { ok: true, value: { ok: true } });
assert.equal(k.safeJsonStringify({ a: 1 }, { maxBytes: 10 }).ok, true);
assert.equal(k.getErrorCode(new k.NumericRangeError("ERR_OVERFLOW", "overflow")), "ERR_OVERFLOW");
assert.equal(k.serializeError(new TypeError("edge")).name, "TypeError");

// Async helpers inside Edge realm
const mapped = await k.mapConcurrent([1, 2, 3], async (n) => n * 2, { concurrency: 2 });
assert.deepEqual(Array.from(mapped), [2, 4, 6]);
const limiter = k.createRateLimiter({ limit: 1, windowMs: 10_000 });
assert.equal(await limiter(() => "ok"), "ok");
const pending = limiter(() => "later").catch((e) => e);
assert.equal(limiter.clear(), 1);
assert.equal(k.isAbortError(await pending), true);

// v1.1.0 checks inside Edge realm (timer-free circuit breaker, exact percent/rate, MoneyHelper.convert)
assert.equal(k.percentToRate("8.25"), "0.0825");
assert.equal(k.rateToPercent(0.29), "29");
assert.equal(k.createMoneyHelper({ currency: "USD" }).convert("100.00", "25450", "VND"), "2545000");
const breaker = k.createCircuitBreaker({ failureThreshold: 1, resetTimeoutMs: 5_000 });
assert.equal(await breaker(() => "healthy"), "healthy");
const tripped = await breaker(() => Promise.reject(new Error("down"))).catch((e) => e);
assert.equal(tripped.message, "down");
const blocked = await breaker(() => "nope").catch((e) => e);
assert.equal(k.hasErrorCode(blocked, "ERR_CIRCUIT_OPEN"), true);

// v1.2.0 checks inside Edge realm (withFallback + UTC/fixed-offset fast-path)
assert.equal(await k.withFallback(() => breaker(() => "live"), () => "fallback", { shouldFallback: (e) => k.hasErrorCode(e, "ERR_CIRCUIT_OPEN") }), "fallback");
assert.equal(k.utcToZonedParts("2026-01-15T17:30:00.250Z", "UTC").hour, 17);
assert.equal(k.zonedTimeToUtc("2026-01-16T00:30:00", "Etc/GMT-7").toISOString(), "2026-01-15T17:30:00.000Z");

// v1.3.0 checks inside Edge realm (Web Crypto, Fintech, CSV, ISO Duration, Streaming, Token Bucket)
assert.match(k.generateUuidV7(), /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
assert.equal(k.generateToken(16, { encoding: "hex" }).length, 32);
assert.equal(new TextDecoder().decode(k.decodeBase64Url(k.encodeBase64Url("Edge"))), "Edge");
assert.equal(await k.sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
const edgeSig = await k.hmacSha256("whsec", "body");
assert.equal(await k.verifyHmacSha256("whsec", "body", `sha256=${edgeSig}`, { prefix: "sha256=" }), true);
assert.equal(k.basisPointsToRate(50), "0.005");
assert.equal(k.amortizeLoan("100.00", "0", 3, { currency: "USD" }).schedule[2].balance, "0.00");
assert.equal(k.isValidLuhn("79927398713"), true);
assert.deepEqual(structuredClone(k.parseCsv("a,b\n1,2")), [["a", "b"], ["1", "2"]]);
assert.equal(k.formatIsoDuration(k.parseIsoDuration("PT1H30M")), "PT1H30M");
const edgeStream = [];
for await (const v of k.mapAsyncIterable([1, 2], async (x) => x * 3, { concurrency: 2 })) edgeStream.push(v);
assert.deepEqual(edgeStream, [3, 6]);
const edgeBucket = k.createTokenBucket({ capacity: 1, refillTokens: 1, refillIntervalMs: 1000 });
assert.equal(edgeBucket.tryAcquire(), true);
assert.equal(edgeBucket.tryAcquire(), false);

// v1.4.0 checks, evaluated inside the realm so that no outer global can leak in.
const v140 = await runInNewContext(`(${smokeV140})(globalThis.__precisekit)`, edgeContext, { timeout: 5000 });
assert.deepEqual(Array.from(v140), []);

console.log("Edge / WinterCG smoke verified: core checks and the v1.4.0 suite passed with zero Node/DOM globals.");
