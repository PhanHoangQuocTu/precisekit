// Deno runtime verification against the built ESM root and all 16 curated subpaths.
// Run via: deno run --allow-read scripts/verify-deno.mjs
import * as root from "../dist/index.mjs";
import * as money from "../dist/subpaths/money.mjs";
import * as math from "../dist/subpaths/math.mjs";
import * as locale from "../dist/subpaths/locale.mjs";
import * as date from "../dist/subpaths/date.mjs";
import * as timezone from "../dist/subpaths/timezone.mjs";
import * as normalization from "../dist/subpaths/normalization.mjs";
import * as security from "../dist/subpaths/security.mjs";
import * as cryptoMod from "../dist/subpaths/crypto.mjs";
import * as asyncMod from "../dist/subpaths/async.mjs";
import * as objectMod from "../dist/subpaths/object.mjs";
import * as arrayMod from "../dist/subpaths/array.mjs";
import * as formatter from "../dist/subpaths/formatter.mjs";
import * as text from "../dist/subpaths/text.mjs";
import * as validator from "../dist/subpaths/validator.mjs";
import * as errors from "../dist/subpaths/errors.mjs";
import * as runtime from "../dist/subpaths/runtime.mjs";
import { smokeV140 } from "./smoke-v140.mjs";

function eq(actual, expected, msg = "") {
  if (actual !== expected) {
    throw new Error(`Assertion failed${msg ? ` (${msg})` : ""}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

const subpaths = {
  money, math, locale, date, timezone, normalization, security, crypto: cryptoMod,
  async: asyncMod, object: objectMod, array: arrayMod, formatter, text, validator, errors, runtime,
};
eq(Object.keys(subpaths).length, 16, "subpath count");
for (const [name, mod] of Object.entries(subpaths)) {
  if (Object.keys(mod).length === 0) throw new Error(`Empty subpath: ${name}`);
}

// Runtime classification under Deno (neither browser nor DOM)
eq(runtime.isBrowser(), false, "isBrowser");
eq(runtime.hasDOM(), false, "hasDOM");

// Core domain smoke checks across subpaths
eq(math.summary(0.1, 0.2), 0.3, "summary");
eq(math.percentToRate("8.25"), "0.0825", "percentToRate");
eq(math.rateToPercent(0.29), "29", "rateToPercent");
eq(money.formatMoney("1234.50", { currency: "USD", locale: "en-US" }), "$1,234.50", "formatMoney");
eq(money.createMoneyHelper({ currency: "USD" }).convert("100.00", "25450", "VND"), "2545000", "MoneyHelper.convert");
eq(locale.parseLocalizedCurrency("1.234,56\u00a0€", { locale: "de-DE", currency: "EUR" }), "1234.56", "parseLocalizedCurrency");
eq(date.addBusinessDays("2026-12-24", 1, { holidays: ["2026-12-25"] }), "2026-12-28", "addBusinessDays");
eq(timezone.utcToZonedParts("2026-01-15T17:30:00.250Z", "UTC").hour, 17, "UTC fast-path");
eq(timezone.zonedTimeToUtc("2026-01-16T00:30:00", "+07:00").toISOString(), "2026-01-15T17:30:00.000Z", "zonedTimeToUtc fixed-offset");
eq(security.sanitizeFilename("../invoice\u202E.pdf"), "_invoice.pdf", "sanitizeFilename");
eq(security.escapeCsvCell("=SUM(A1)"), "'=SUM(A1)", "escapeCsvCell");
eq(text.slugify("Đặng Văn Lâm"), "dang-van-lam", "slugify");
eq(validator.isEmail("user@example.com"), true, "isEmail");
eq(formatter.formatBytes(1536, { base: 1024 }), "1.5 KiB", "formatBytes");
eq(arrayMod.compactNullish([0, null, undefined, 1]).length, 2, "compactNullish");
eq(objectMod.hasByPath({ a: { b: 1 } }, "a.b"), true, "hasByPath");
eq(normalization.safeToInteger(" 42 "), 42, "safeToInteger");

// Cross-entry instanceof between subpath and root in Deno
let divErr;
try { math.divide(1, 0); } catch (e) { divErr = e; }
eq(divErr instanceof root.NumericRangeError, true, "cross-entry instanceof root");
eq(divErr instanceof errors.NumericRangeError, true, "cross-entry instanceof errors");
eq(errors.hasErrorCode(divErr, "ERR_DIVISION_BY_ZERO"), true, "hasErrorCode");

// Async circuit breaker + withFallback
const breaker = asyncMod.createCircuitBreaker({ failureThreshold: 1, resetTimeoutMs: 5_000 });
eq(await breaker(() => "ok"), "ok", "breaker closed");
await breaker(() => Promise.reject(new Error("down"))).catch(() => {});
const fallbackVal = await asyncMod.withFallback(
  () => breaker(() => "live"),
  () => "cached",
  { shouldFallback: (err) => errors.hasErrorCode(err, "ERR_CIRCUIT_OPEN") },
);
eq(fallbackVal, "cached", "withFallback on ERR_CIRCUIT_OPEN");

// v1.3.0 Web Crypto, Fintech, CSV, ISO Duration & Streaming checks in Deno
eq(await cryptoMod.sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", "sha256");
const denoSig = await cryptoMod.hmacSha256("k", "v");
eq(await cryptoMod.verifyHmacSha256("k", "v", denoSig), true, "verifyHmacSha256");
eq(money.amortizeLoan("100.00", "0", 3, { currency: "USD" }).schedule[2].balance, "0.00", "amortizeLoan");
eq(validator.isValidLuhn("79927398713"), true, "isValidLuhn");
eq(security.parseCsv("a,b\n1,2", { headers: true })[0].b, "2", "parseCsv");
eq(date.formatIsoDuration(date.parseIsoDuration("PT1H30M")), "PT1H30M", "isoDuration");
const denoBucket = asyncMod.createTokenBucket({ capacity: 1, refillTokens: 1, refillIntervalMs: 1000 });
eq(denoBucket.tryAcquire(), true, "createTokenBucket");

// v1.4.0: the same suite through the root and through the subpaths
eq((await smokeV140(root)).join("; "), "", "v1.4.0 root");
eq((await smokeV140({ ...cryptoMod, ...money, ...date, ...security })).join("; "), "", "v1.4.0 subpaths");

const version = globalThis.Deno?.version?.deno ?? "unknown";
console.log(`Deno ${version} verified: ${Object.keys(root).length} root exports, 16 subpaths, cross-entry instanceof, Web Crypto, fintech, CSV, ISO duration, and async streaming.`);
