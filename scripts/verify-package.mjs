import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { smokeV140 } from "./smoke-v140.mjs";

const require = createRequire(import.meta.url);
const metadataUrl = process.argv[2]
  ? pathToFileURL(resolve(process.argv[2]))
  : new URL("../package.json", import.meta.url);
const metadata = JSON.parse(await readFile(metadataUrl, "utf8"));
assert.equal(metadata.name, "@fatdevcon/precisekit", "package identity must match the PreciseKit release");
assert.match(metadata.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, "package version must be a valid SemVer release");
assert.equal(metadata.dependencies, undefined, "the package must have no runtime dependencies");
assert.equal(metadata.peerDependencies, undefined);
assert.equal(metadata.optionalDependencies, undefined);
assert.equal(metadata.publishConfig?.provenance, true, "publishConfig.provenance must be explicitly enabled");
for (const [scriptName, scriptCmd] of Object.entries(metadata.scripts ?? {})) {
  assert.equal(/\bnode\s+-e\b/.test(String(scriptCmd)), false, `package.json script "${scriptName}" must not embed inline node -e`);
}
const distDir = resolve(dirname(fileURLToPath(metadataUrl)), "dist");
for (const file of await readdir(distDir)) {
  if (!file.endsWith(".mjs") && !file.endsWith(".js")) continue;
  const content = await readFile(resolve(distDir, file), "utf8");
  const longRun = content.match(/\S{257,}/);
  assert.equal(longRun, null, `dist/${file} must not contain whitespace-free literals > 256 chars (found ${longRun?.[0].length ?? 0})`);
}
const esm = await import(metadata.name);
const cjs = require(metadata.name);
assert.equal(typeof Intl.Segmenter, "function");
for (const api of [esm, cjs]) {
  assert.equal(api.formatCompactNumber(12500), "12.5K");
  assert.equal(api.formatCurrency(1234.5, "USD"), "$1,234.50");
  assert.equal(api.formatPercent(0.125), "12.5%");
  assert.equal(api.formatBytes(1536, { base: 1024 }), "1.5 KiB");
  assert.deepEqual(api.getCountryCurrencies("VN"), ["VND"]);
  assert.equal(api.shortenString("abcdefghijklxyzc"), "abcd...xyzc");
  assert.equal(api.truncateText("👨‍👩‍👧‍👦🇻🇳abcd", 3, { ellipsis: "…" }), "👨‍👩‍👧‍👦🇻🇳…");
  assert.equal(api.slugify("Đặng Thị Tú"), "dang-thi-tu");
  assert.equal(api.summary(0.1, 0.2), 0.3);
  assert.equal(api.formatDate(new Date(2026, 9, 3), "yyyy-MM-dd"), "2026-10-03");
  assert.equal(api.formatDate("2026-10-03", "yyyy-MM-dd"), "2026-10-03");
  assert.equal(api.kebabCase("helloWorld"), "hello-world");
  assert.equal(api.formatDuration(3723000), "1h 2m 3s");
  assert.deepEqual(api.difference([1, 2, 3], [2]), [1, 3]);
  assert.deepEqual(api.deepMerge({ a: { b: 1 } }, { a: { c: 2 } }), { a: { b: 1, c: 2 } });
  assert.equal(api.isEmail("user@example.com"), true);
  assert.equal(typeof api.debounce, "function");
  assert.equal(typeof api.withRetry, "function");
  assert.equal(typeof api.wait, "function");
  assert.equal(api.getTimeZoneOffset(new Date("2026-01-15T12:00:00Z"), "Asia/Ho_Chi_Minh"), 420);
  assert.equal(api.getTimeZoneOffset(new Date("2026-01-15T12:00:00Z"), "Asia/Ho_Chi_Minh", { unit: "hours" }), 7);
  assert.equal(typeof api.formatInTimeZone, "function");
  assert.equal(api.formatDate(new Date("2026-01-15T17:30:00Z"), "yyyy-MM-dd HH:mm xxx", { timeZone: "Asia/Ho_Chi_Minh" }), "2026-01-16 00:30 +07:00");
  assert.equal(api.formatDate("2026-01-15", "EEEE, do MMMM yyyy"), "Thursday, 15th January 2026");
  assert.equal(api.parseISO("2026-10-03T10:30:15.250+07:00").toISOString(), "2026-10-03T03:30:15.250Z");
  assert.equal(api.formatDate(api.addMonths("2026-01-31", 1), "yyyy-MM-dd"), "2026-02-28");
  assert.equal(api.differenceInCalendarDays("2026-01-01", "2025-01-01"), 365);
  assert.equal(api.formatDate(api.addYears("2024-02-29", 1), "yyyy-MM-dd"), "2025-02-28");
  assert.equal(api.isWithinInterval(2, { start: 1, end: 2 }), true);
  assert.deepEqual(api.enumerate(["a", "b"], 1), [[1, "a"], [2, "b"]]);
  assert.equal(api.sumBy([{ amount: "0.1" }, { amount: "0.2" }], (item) => item.amount), "0.3");
  assert.equal(api.isNode(), true);
  assert.equal(api.safeJsonParse("{\"ok\":true}").ok, true);
  assert.equal(api.buildQueryString({ tag: ["a", "b"] }), "tag=a&tag=b");
  assert.equal(api.parseDuration("1h 2m 3s"), 3723000);
  assert.equal(api.parseBytes("1.5 GB"), 1500000000);
  assert.equal(api.parseBytes("1.5 QB", { bigint: true }), 1500000000000000000000000000000n);
  assert.deepEqual(api.setByPath({ a: 1 }, "b.c[0]", true), { a: 1, b: { c: [true] } });
  assert.equal(api.escapeRegExp("a.b*"), "a\\.b\\*");
  assert.equal(api.strip("  nguyen van an  "), "nguyen van an");
  assert.equal(api.lstrip("🌍hello🌍", "🌍"), "hello🌍");
  assert.equal(api.rstrip("🌍hello🌍", "🌍"), "🌍hello");
  assert.equal(api.title(" đẶNG vĂN lÂM-o'CONNOR "), " Đặng Văn Lâm-O'connor ");
  assert.equal(api.firstChar("👨‍👩‍👧‍👦hello"), "👨‍👩‍👧‍👦");
  assert.equal(api.lastChar("hello👍🏽"), "👍🏽");
  assert.equal(api.capitalize("hELLO WORLD"), "HELLO WORLD");
  assert.equal(api.safeToNumber(" 1e3 "), 1000);
  assert.equal(api.safeToNumber("9007199254740993"), null);
  assert.equal(api.safeToNumber("1e-999"), null);
  assert.equal(api.safeToInteger("1.00000000000000001"), null);
  assert.equal(api.safeToInteger(" -123 "), -123);
  assert.equal(api.safeToBigInt("9007199254740993"), 9007199254740993n);
  assert.equal(api.safeToBigInt(9007199254740992), null);
  assert.equal(api.safeToBoolean(" FALSE "), false);
  assert.equal(api.safeToString({ a: 1 }), '{"a":1}');
  assert.equal(api.safeToString({ toJSON() { throw new Error("bad data"); } }), null);
  assert.equal(api.round(1.005, 2), 1.01);
  assert.equal(api.summary("100000000000000000000000000000", "1"), "100000000000000000000000000001");
  assert.equal(api.multiply(2n ** 64n, 2n ** 64n), 2n ** 128n);
  assert.equal(api.factorial(25n), 15511210043330985984000000n);
  assert.equal(api.isPrime(2n ** 127n - 1n), true);
  assert.equal(api.formatBytes("1500000000000000000000000000000"), "1.5 QB");
  assert.throws(() => api.multiply(1e200, 1e200), (error) => error instanceof RangeError && error.code === "ERR_OVERFLOW");
  assert.throws(() => api.summary(NaN, 1), (error) => error instanceof TypeError && error.code === "ERR_INVALID_NUMBER");
  assert.equal(api.toMinorUnits("123.45", { currency: "USD" }), 12345n);
  assert.equal(api.fromMinorUnits(12345n, { currency: "USD" }), "123.45");
  assert.deepEqual(api.allocateMoney("10.00", [1, 1, 1], { currency: "USD" }), ["3.34", "3.33", "3.33"]);
  assert.deepEqual(api.calculateTax("100", "0.08", { currency: "USD", mode: "exclusive" }), { subtotal: "100.00", tax: "8.00", total: "108.00" });
  assert.equal(api.applyDiscount("100", { type: "percentage", value: "15" }, { currency: "USD" }).final, "85.00");
  assert.equal(api.parseLocalizedNumber("1.234,56", { locale: "de-DE" }), "1234.56");
  assert.equal(api.parseLocalizedCurrency("$1,234.56", { locale: "en-US", currency: "USD" }), "1234.56");
  assert.equal(api.parseLocalizedPercent("12.5%", { locale: "en-US" }), "0.125");
  const normalize = input => api.normalizeRecord(input, { name: api.strip, age: api.safeToInteger });
  assert.deepEqual(normalize({ name: " Minh ", age: "21" }), { success: true, data: { name: "Minh", age: 21 } });
  assert.equal(api.normalizeArray([{ name: "Minh", age: "invalid" }], normalize).success, false);
  assert.deepEqual(await api.mapConcurrent([1, 2], async n => n * 2, { concurrency: 1 }), [2, 4]);
  assert.deepEqual(await api.mapSettledConcurrent([1], n => n, { concurrency: 1 }), [{ status: "fulfilled", value: 1 }]);
  assert.deepEqual(await api.batchAsync([1, 2, 3], batch => batch.length, { batchSize: 2 }), [2, 1]);
  assert.equal(api.isBusinessDay("2026-12-25", { holidays: ["2026-12-25"] }), false);
  assert.equal(api.addBusinessDays("2026-12-24", 1, { holidays: ["2026-12-25"] }), "2026-12-28");
  assert.equal(api.differenceInBusinessDays("2026-12-24", "2026-12-29", { holidays: ["2026-12-25"] }), 2);
  assert.equal(api.nextBusinessDay("2026-12-25"), "2026-12-28");
  assert.equal(api.isSafeRedirectUrl("//evil.example"), false);
  assert.equal(api.getSafeRedirectTarget("https://evil.example", { fallback: "/" }), "/");
  assert.deepEqual(api.redactSensitiveFields({ password: "secret" }, { keys: ["password"] }), { password: "[REDACTED]" });
  assert.equal(api.sanitizeUrlForLogging("https://example.com/?token=secret"), "https://example.com/?token=%5BREDACTED%5D");
  assert.deepEqual(api.compactNullish([0, null, "", undefined, false, 1]), [0, "", false, 1]);
  assert.equal(api.hasByPath({ a: { b: undefined } }, "a.b"), true);
  assert.equal(api.hasByPath({}, "toString"), false);
  assert.deepEqual(api.pickBy({ a: 1, b: 2 }, value => value > 1), { b: 2 });
  assert.deepEqual(api.omitBy({ a: 1, b: 2 }, value => value > 1), { a: 1 });
  // v0.6.0 APIs
  assert.equal(api.addMoney("0.10", "0.20", { currency: "USD" }), "0.30");
  assert.equal(api.subtractMoney("10.00", "2.75", { currency: "USD" }), "7.25");
  assert.equal(api.sumMoney(["1.10", "2.20"], { currency: "USD" }), "3.30");
  assert.equal(api.compareMoney("10.00", "10.05", { currency: "USD" }), -1);
  assert.equal(api.multiplyMoney("19.99", "3", { currency: "USD" }), "59.97");
  assert.equal(api.convertMoney("100.00", "25450", { from: "USD", to: "VND" }), "2545000");
  assert.equal(api.previousBusinessDay("2026-12-28", { holidays: ["2026-12-25"] }), "2026-12-24");
  assert.deepEqual(api.listBusinessDays("2026-12-24", "2026-12-28", { holidays: ["2026-12-25"] }), ["2026-12-24", "2026-12-28"]);
  assert.equal(api.isValidCalendarDate("2024-02-29"), true);
  assert.equal(api.compareCalendarDates("2026-01-01", "2026-01-02"), -1);
  assert.equal(api.addCalendarDays("2026-02-28", 1), "2026-03-01");
  assert.equal(api.addCalendarMonths("2026-01-31", 1), "2026-02-28");
  assert.equal(api.safeToDecimalString(" 1.2500 "), "1.25");
  assert.equal(api.safeToCalendarDate("2026-02-28"), "2026-02-28");
  const nestedNorm = api.createRecordNormalizer({ items: api.createArrayNormalizer(api.createRecordNormalizer({ id: api.safeToInteger })) });
  assert.deepEqual(nestedNorm({ items: [{ id: "7" }] }), { success: true, data: { items: [{ id: 7 }] } });
  const limiter = api.createConcurrencyLimiter(2);
  assert.equal(await limiter(() => 42), 42);
  assert.equal(api.createBackoffDelay({ baseMs: 100, factor: 2 })({ count: 2 }), 400);
  assert.equal(api.constantTimeEqual("abc", "abc"), true);
  assert.deepEqual(api.safeJsonParse('{"__proto__":{"a":1},"ok":true}', { protoPolicy: "strip" }), { ok: true, value: { ok: true } });
  // v0.7.0 APIs
  assert.equal(api.utcToZonedParts("2026-01-15T17:30:00.250Z", "Asia/Ho_Chi_Minh").hour, 0);
  assert.equal(api.zonedTimeToUtc("2026-01-16T00:30:00", "Asia/Ho_Chi_Minh").toISOString(), "2026-01-15T17:30:00.000Z");
  assert.equal(api.zonedTimeToUtc("2026-11-01T01:30:00", "America/New_York", { disambiguation: "later" }).toISOString(), "2026-11-01T06:30:00.000Z");
  assert.equal(api.roundMoney("1.005", { currency: "USD", roundingMode: "half-even" }), "1.00");
  assert.equal(api.formatMoney("1234.50", { currency: "USD", locale: "en-US" }), "$1,234.50");
  assert.equal(api.sqrt("2", { precision: 10 }), "1.414213562");
  assert.equal(api.sign("-0.001"), -1);
  assert.equal(api.minBig([10, "9.5", 10n]), "9.5");
  assert.equal(api.maxBig([10, "10.5", 10n]), "10.5");
  assert.equal(api.hasErrorCode(new api.NumericRangeError("ERR_OVERFLOW", "overflow"), "ERR_OVERFLOW"), true);
  // v0.9.0 APIs
  assert.deepEqual(api.splitMoney("10.00", 3, { currency: "USD" }), ["3.34", "3.33", "3.33"]);
  assert.equal(api.prorateMoney("30.00", 10, 30, { currency: "USD" }), "10.00");
  assert.equal(api.createMoneyHelper({ currency: "USD" }).add("0.10", "0.20"), "0.30");
  assert.equal(api.startOfDayInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh").toISOString(), "2026-01-15T17:00:00.000Z");
  assert.equal(api.endOfDayInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh").toISOString(), "2026-01-16T16:59:59.999Z");
  assert.equal(api.areIntervalsOverlapping({ start: 1, end: 5 }, { start: 5, end: 10 }, { inclusive: true }), true);
  assert.equal(api.differenceInCalendarDateDays("2026-03-01", "2026-02-28"), 1);
  assert.equal(api.sanitizeFilename("../invoice\u202E.pdf"), "_invoice.pdf");
  assert.equal(api.isSafeRelativePath("uploads/2026/report.pdf"), true);
  assert.equal(api.escapeCsvCell("=SUM(A1)"), "'=SUM(A1)");
  assert.deepEqual(api.trySync(() => 42), { ok: true, value: 42 });
  assert.equal(api.serializeError(new TypeError("bad")).name, "TypeError");
  assert.deepEqual(api.deleteByPath({ a: { b: 1, c: 2 } }, "a.b"), { a: { c: 2 } });
  assert.deepEqual(api.unflattenObject(api.flattenObject({ a: { b: 1 } })), { a: { b: 1 } });
  assert.equal(api.diffObjects({ a: 1 }, { a: 2 }).length, 1);
  assert.equal(await api.pollUntil(() => "ready", { intervalMs: 1 }), "ready");
  // v0.10.0 APIs
  assert.equal(api.getErrorCode(new api.NumericRangeError("ERR_OVERFLOW", "overflow")), "ERR_OVERFLOW");
  assert.equal(api.isPositiveMoney("0.01", { currency: "USD" }), true);
  assert.equal(api.isNegativeMoney("-0.01", { currency: "USD" }), true);
  assert.equal(api.toCalendarDateInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh"), "2026-01-16");
  assert.equal(api.subCalendarMonths("2026-03-31", 1), "2026-02-28");
  assert.equal(api.addCalendarYears("2024-02-29", 1), "2025-02-28");
  assert.equal(api.subCalendarYears("2024-02-29", 1), "2023-02-28");
  assert.equal(api.parseLocalizedCurrency("PTS\u00a01,234.56", { locale: "en-US", currency: "PTS", allowCustomCurrency: true }), "1234.56");
  assert.equal(api.safeJsonStringify({ a: 1 }, { space: 2, maxBytes: 100 }).ok, true);
  // v1.1.0 APIs
  assert.equal(api.percentToRate("8.25"), "0.0825");
  assert.equal(api.rateToPercent(0.29), "29");
  assert.equal(api.createMoneyHelper({ currency: "USD" }).convert("100.00", "25450", "VND"), "2545000");
  const breaker = api.createCircuitBreaker({ failureThreshold: 1, resetTimeoutMs: 5000 });
  assert.equal(await breaker(() => "ok"), "ok");
  await assert.rejects(() => breaker(() => Promise.reject(new Error("boom"))), /boom/);
  await assert.rejects(() => breaker(() => "blocked"), (err) => api.hasErrorCode(err, "ERR_CIRCUIT_OPEN"));
  breaker.reset();
  assert.equal(breaker.state, "closed");
  // v1.2.0 APIs
  assert.equal(await api.withFallback(() => Promise.reject(new Error("down")), () => "cached"), "cached");
  assert.equal(api.utcToZonedParts("2026-01-15T17:30:00.250Z", "UTC").hour, 17);
  assert.equal(api.zonedTimeToUtc("2026-01-16T00:30:00", "+07:00").toISOString(), "2026-01-15T17:30:00.000Z");
  // v1.3.0 APIs
  assert.match(api.generateUuidV7(), /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.equal(api.generateToken(16, { encoding: "hex" }).length, 32);
  assert.equal(new TextDecoder().decode(api.decodeBase64Url(api.encodeBase64Url("PreciseKit"))), "PreciseKit");
  assert.equal(await api.sha256("abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  const sig = await api.hmacSha256("secret", "payload");
  assert.equal(await api.verifyHmacSha256("secret", "payload", `sha256=${sig}`, { prefix: "sha256=" }), true);
  assert.equal(api.basisPointsToRate(50), "0.005");
  assert.equal(api.rateToBasisPoints("0.005"), "50");
  assert.equal(api.percentageChange(100, 125), "25");
  assert.equal(api.compoundInterest("1000", "0.05", 2, { currency: "USD", compoundsPerYear: 12 }).total, "1104.94");
  assert.equal(api.amortizeLoan("100.00", "0", 3, { currency: "USD" }).schedule[2].balance, "0.00");
  assert.equal(api.isValidLuhn("79927398713"), true);
  assert.deepEqual(api.parseCsv("a,b\n1,2", { headers: true }), [{ a: "1", b: "2" }]);
  assert.equal(api.formatIsoDuration(api.parseIsoDuration("PT1H30M")), "PT1H30M");
  const streamed = [];
  for await (const x of api.mapAsyncIterable([1, 2, 3], async (n) => n * 2, { concurrency: 2 })) streamed.push(x);
  assert.deepEqual(streamed, [2, 4, 6]);
  const batches = [];
  for await (const b of api.batchAsyncIterable([1, 2, 3], { batchSize: 2 })) batches.push(b);
  assert.deepEqual(batches, [[1, 2], [3]]);
  const bucket = api.createTokenBucket({ capacity: 2, refillTokens: 1, refillIntervalMs: 1000 });
  assert.equal(bucket.tryAcquire(2), true);
  assert.equal(bucket.tryAcquire(1), false);
  // v1.4.0 APIs
  assert.deepEqual(await smokeV140(api), []);
}
assert.deepEqual(Object.keys(esm).filter(key => key !== "default").sort(), Object.keys(cjs).sort());
const subpaths = [
  ["money", "isPositiveMoney"],
  ["math", "summary"],
  ["locale", "parseLocalizedNumber"],
  ["date", "formatDate"],
  ["timezone", "toCalendarDateInTimeZone"],
  ["normalization", "createRecordNormalizer"],
  ["security", "safeJsonStringify"],
  ["crypto", "generateUuidV7"],
  ["async", "createConcurrencyLimiter"],
  ["object", "omitBy"],
  ["array", "compactNullish"],
  ["formatter", "formatCurrency"],
  ["text", "slugify"],
  ["validator", "isEmail"],
  ["errors", "getErrorCode"],
  ["runtime", "isNode"],
];
for (const [subpath, sampleExport] of subpaths) {
  const subEsm = await import(`${metadata.name}/${subpath}`);
  const subCjs = require(`${metadata.name}/${subpath}`);
  for (const api of [subEsm, subCjs]) {
    if (subpath === "async") {
      const failure = new Error("upstream");
      function* broken() { throw failure; }
      const stream = api.mapAsyncIterable(broken(), n => n, { concurrency: 2 });
      await assert.rejects(stream.next(), error => error === failure);
      const c = new AbortController();
      let calls = 0;
      const pending = api.mapAsyncIterable([1, 2], () => ++calls, { signal: c.signal, concurrency: 2 }).next();
      c.abort(failure);
      await assert.rejects(pending, error => error === failure);
      assert.equal(calls, 0);
    }
    if (subpath === "money") {
      assert.equal(api.amortizeLoan("3.00", "0.10", 1, { currency: "USD" }).totalPayment, "3.02");
      assert.equal(api.compoundInterest("0.09", "0.09", "0.9", { currency: "USD", compoundsPerYear: 10 }).total, "0.10");
    }
    if (subpath === "crypto") assert.equal(api.encodeBase64Url("hello"), "aGVsbG8");
    if (subpath === "security") assert.equal(api.isSafeRedirectUrl("//external.org"), false);
    if (subpath === "object") assert.deepEqual(api.setByPath({}, "a.b", 1), { a: { b: 1 } });
  }
  assert.equal(typeof subEsm[sampleExport], "function", `${subpath} ESM missing ${sampleExport}`);
  assert.equal(typeof subCjs[sampleExport], "function", `${subpath} CJS missing ${sampleExport}`);
  assert.deepEqual(Object.keys(subEsm).filter(key => key !== "default").sort(), Object.keys(subCjs).sort(), `${subpath} ESM/CJS export mismatch`);
}
// v1.4.0 functions work from the subpaths that document them, in both module formats.
const v140Subpaths = ["crypto", "money", "date", "security"];
assert.deepEqual(await smokeV140(Object.assign({}, ...await Promise.all(v140Subpaths.map(name => import(`${metadata.name}/${name}`))))), []);
assert.deepEqual(await smokeV140(Object.assign({}, ...v140Subpaths.map(name => require(`${metadata.name}/${name}`)))), []);
// v1.1.0 cross-entry instanceof verification (root <-> subpath, ESM <-> CJS)
const mathSubEsm = await import(`${metadata.name}/math`);
const errorsSubEsm = await import(`${metadata.name}/errors`);
const mathSubCjs = require(`${metadata.name}/math`);
let subDivErr;
try { mathSubEsm.divide(1, 0); } catch (e) { subDivErr = e; }
assert.equal(subDivErr instanceof esm.NumericRangeError, true, "subpath error must match root ESM NumericRangeError");
assert.equal(subDivErr instanceof cjs.NumericRangeError, true, "subpath error must match root CJS NumericRangeError");
assert.equal(subDivErr instanceof errorsSubEsm.NumericRangeError, true, "subpath error must match errors subpath NumericRangeError");
let subNaNErr;
try { mathSubCjs.summary(Number.NaN, 1); } catch (e) { subNaNErr = e; }
assert.equal(subNaNErr instanceof esm.NumericTypeError, true, "CJS subpath error must match root ESM NumericTypeError");
console.log(`Package exports verified (ESM + CommonJS + ${subpaths.length} subpaths + cross-entry instanceof) on ${globalThis.Bun ? "Bun " + Bun.version : "Node " + process.version}.`);
