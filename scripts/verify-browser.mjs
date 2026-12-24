// Loads the built ESM bundle in a real Chromium-based browser (no extra dependencies) and runs a smoke suite.
// The browser executes `dist/index.mjs` through a native <script type="module">, so Node globals are absent
// and `Intl.Segmenter`, `Intl.DisplayNames` and `Intl.NumberFormat` come from the browser, not from Node.
//
// Usage: node scripts/verify-browser.mjs
// Browser lookup: CHROME_PATH, then common Chrome/Chromium locations. If none is found the check reports
// "not run" and exits 0, unless PRECISEKIT_REQUIRE_BROWSER=1 (used by CI), which makes a missing browser fail.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { smokeV140 } from "./smoke-v140.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
const dist = join(root, "dist");
const required = process.env.PRECISEKIT_REQUIRE_BROWSER === "1";

const candidates = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome", "/usr/bin/google-chrome-stable", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
].filter(Boolean);
const browser = candidates.find((path) => existsSync(path));
if (!browser) {
  const message = "No Chrome or Chromium found (set CHROME_PATH).";
  if (required) { console.error(`FAIL: ${message}`); process.exit(1); }
  console.log(`NOT RUN: ${message}`);
  process.exit(0);
}
if (!existsSync(join(dist, "index.mjs"))) {
  console.error("FAIL: dist/index.mjs is missing; run npm run build first.");
  process.exit(1);
}

const page = `<!doctype html><meta charset="utf-8"><title>precisekit</title><pre id="result">pending</pre>
<script type="module">
const out = { env: { process: typeof process, Buffer: typeof Buffer, segmenter: typeof Intl.Segmenter, displayNames: typeof Intl.DisplayNames }, checks: [] };
const smokeV140 = ${smokeV140};
const check = (name, run) => { try { const value = run(); out.checks.push({ name, ok: value === true, value: value === true ? undefined : String(value) }); }
  catch (error) { out.checks.push({ name, ok: false, value: String(error && error.message || error) }); } };
try {
  const k = await import("/dist/index.mjs");
  const money = await import("/dist/subpaths/money.mjs");
  const textSub = await import("/dist/subpaths/text.mjs");
  const errorsSub = await import("/dist/subpaths/errors.mjs");
  const runtimeSub = await import("/dist/subpaths/runtime.mjs");
  const dateSub = await import("/dist/subpaths/date.mjs");
  const cryptoSub = await import("/dist/subpaths/crypto.mjs");
  check("no Node globals", () => typeof process === "undefined" && typeof Buffer === "undefined");
  check("exact addition", () => k.summary(0.1, 0.2) === 0.3 && k.summary("0.1", "0.2") === "0.3");
  check("bigint stays bigint", () => k.summary(2n ** 70n, 1n) === 2n ** 70n + 1n);
  check("round half-up 1.005", () => k.round(1.005, 2) === 1.01);
  check("divide by zero is coded", () => { try { k.divide(1, 0); } catch (e) { return k.hasErrorCode(e, "ERR_DIVISION_BY_ZERO"); } return "did not throw"; });
  check("minor units", () => k.toMinorUnits("12.34", { currency: "USD" }) === 1234n);
  check("custom currency", () => k.toMinorUnits("1.234", { currency: "XYZ", fractionDigits: 3 }) === 1234n);
  check("subpath money matches root", () => money.toMinorUnits("12.34", { currency: "USD" }) === 1234n);
  check("formatMoney en-US", () => k.formatMoney("1234.5", { currency: "USD", locale: "en-US" }) === "$1,234.50");
  check("formatCurrency de-DE", () => k.formatCurrency(1234.5, "EUR", "de-DE").replace(/\\s/g, " ") === "1.234,50 €");
  check("currency name", () => k.getCurrencyName("USD", "en-US") === "US Dollar");
  check("grapheme-safe truncate", () => k.truncateText("👨‍👩‍👧‍👦👨‍👩‍👧‍👦👨‍👩‍👧‍👦", 2, { ellipsis: "" }) === "👨‍👩‍👧‍👦👨‍👩‍👧‍👦");
  check("slugify Vietnamese", () => k.slugify("Đường Nguyễn Trãi") === "duong-nguyen-trai");
  check("time zone conversion", () => k.zonedTimeToUtc("2026-01-16T00:30:00", "Asia/Ho_Chi_Minh").toISOString() === "2026-01-15T17:30:00.000Z");
  check("DST gap rejected", () => { try { k.zonedTimeToUtc("2026-03-08T02:30:00", "America/New_York", { disambiguation: "reject" }); } catch (e) { return k.hasErrorCode(e, "ERR_NONEXISTENT_TIME"); } return "did not throw"; });
  check("safeJsonParse strips __proto__", () => { const r = k.safeJsonParse('{"__proto__":{"a":1},"ok":true}', { protoPolicy: "strip" }); return r.ok && r.value.ok === true && ({}).a === undefined; });
  check("constantTimeEqual", () => k.constantTimeEqual("abc", "abc") === true && k.constantTimeEqual("abc", "abd") === false);
  check("validation error code", () => { try { k.chunk([1], 0); } catch (e) { return e instanceof RangeError && k.hasErrorCode(e, "ERR_OUT_OF_RANGE"); } return "did not throw"; });
  const mapped = await k.mapConcurrent([1, 2, 3], async (v) => v * 2, { concurrency: 2 });
  check("mapConcurrent", () => mapped.join() === "2,4,6");
  const timeout = await k.withTimeout(new Promise(() => {}), 5).catch((e) => e);
  check("withTimeout code", () => timeout.name === "TimeoutError" && k.hasErrorCode(timeout, "ERR_TIMEOUT"));
  check("money billing helper", () => k.splitMoney("10.00", 3, { currency: "USD" }).join() === "3.34,3.33,3.33" && k.createMoneyHelper({ currency: "USD" }).prorate("30.00", 10, 30) === "10.00");
  check("timezone day boundaries", () => k.startOfDayInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh").toISOString() === "2026-01-15T17:00:00.000Z");
  check("security filename and csv", () => k.sanitizeFilename("../a\\u202E.pdf") === "_a.pdf" && k.escapeCsvCell("=SUM(A1)") === "'=SUM(A1)");
  check("object diff and deleteByPath", () => k.diffObjects({ a: 1 }, { a: 2 }).length === 1 && k.deleteByPath({ a: { b: 1, c: 2 } }, "a.b").a.b === undefined);
  check("serializeError JSON-safe", () => JSON.parse(JSON.stringify(k.serializeError(new TypeError("bad")))).name === "TypeError");
  const deduped = k.dedupeAsync(async (n) => n * 2);
  const [d1, d2] = await Promise.all([deduped(21), deduped(21)]);
  check("dedupeAsync in browser", () => d1 === 42 && d2 === 42);
  check("v0.10.0 subpaths in browser", () =>
    textSub.slugify("Đặng Văn Lâm") === "dang-van-lam" &&
    errorsSub.getErrorCode(new errorsSub.NumericRangeError("ERR_OVERFLOW", "overflow")) === "ERR_OVERFLOW" &&
    runtimeSub.isBrowser() === true && runtimeSub.isNode() === false &&
    dateSub.formatDate("2026-01-15", "yyyy-MM-dd") === "2026-01-15" &&
    k.toCalendarDateInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh") === "2026-01-16"
  );
  // v1.1.0 & v1.2.0 checks in real browser: cross-entry instanceof, percent/rate, MoneyHelper.convert, UTC fast-path, circuit breaker + fallback
  check("v1.1.0 cross-entry instanceof in browser", () => {
    try { money.toMinorUnits("bad", { currency: "USD" }); } catch (e) { return e instanceof k.NumericTypeError && e instanceof errorsSub.NumericTypeError; }
    return "did not throw";
  });
  check("v1.1.0 percentToRate, rateToPercent and MoneyHelper.convert", () =>
    k.percentToRate("8.25") === "0.0825" &&
    k.rateToPercent(0.29) === "29" &&
    k.createMoneyHelper({ currency: "USD" }).convert("100.00", "25450", "VND") === "2545000"
  );
  const browserBreaker = k.createCircuitBreaker({ failureThreshold: 1, resetTimeoutMs: 5000 });
  await browserBreaker(() => Promise.reject(new Error("down"))).catch(() => {});
  const browserFallback = await k.withFallback(
    () => browserBreaker(() => "live"),
    () => "cached",
    { shouldFallback: (e) => k.hasErrorCode(e, "ERR_CIRCUIT_OPEN") }
  );
  check("v1.2.0 circuitBreaker, withFallback and UTC fast-path", () =>
    browserFallback === "cached" &&
    k.utcToZonedParts("2026-01-15T17:30:00.250Z", "UTC").hour === 17 &&
    k.zonedTimeToUtc("2026-01-16T00:30:00", "+07:00").toISOString() === "2026-01-15T17:30:00.000Z"
  );
  const browserHmac = await cryptoSub.hmacSha256("secret", "msg");
  const browserVerified = await cryptoSub.verifyHmacSha256("secret", "msg", "sha256=" + browserHmac, { prefix: "sha256=" });
  const browserStreamed = [];
  for await (const v of k.mapAsyncIterable([1, 2], async (x) => x * 10, { concurrency: 2 })) browserStreamed.push(v);
  check("v1.3.0 Web Crypto, fintech, CSV, ISO duration and streaming", () =>
    /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(cryptoSub.generateUuidV7()) &&
    browserVerified === true &&
    k.amortizeLoan("100.00", "0", 3, { currency: "USD" }).schedule[2].balance === "0.00" &&
    k.isValidLuhn("79927398713") === true &&
    k.parseCsv("a,b\\n1,2", { headers: true })[0].b === "2" &&
    k.formatIsoDuration(k.parseIsoDuration("PT1H30M")) === "PT1H30M" &&
    browserStreamed.join() === "10,20"
  );
  const v140 = [...await smokeV140(k), ...await smokeV140({ ...cryptoSub, ...money, ...dateSub, ...await import("/dist/subpaths/security.mjs") })];
  check("v1.4.0 suite through root and subpaths", () => v140.length === 0 || v140.join("; "));
} catch (error) {
  out.checks.push({ name: "import dist/index.mjs", ok: false, value: String(error && error.message || error) });
}
document.getElementById("result").textContent = JSON.stringify(out);
</script>`;

const types = { ".mjs": "text/javascript", ".js": "text/javascript", ".json": "application/json" };
const server = createServer((request, response) => {
  const path = new URL(request.url, "http://127.0.0.1").pathname;
  if (path === "/" || path === "/index.html") {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(page);
    return;
  }
  const file = normalize(join(root, decodeURIComponent(path)));
  if (!file.startsWith(dist + sep) || !existsSync(file)) {
    response.writeHead(404).end("not found");
    return;
  }
  response.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
});
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const { port } = server.address();
const profile = mkdtempSync(join(tmpdir(), "precisekit-browser-"));
try {
  // Asynchronous spawn: this process must keep serving the page while the browser loads it.
  const run = await new Promise((done) => {
    const child = spawn(browser, [
      "--headless=new", "--disable-gpu", "--no-sandbox", "--disable-dev-shm-usage", "--no-first-run",
      `--user-data-dir=${profile}`, "--virtual-time-budget=15000", "--dump-dom", `http://127.0.0.1:${port}/`,
    ], { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "", stderr = "";
    const timer = setTimeout(() => child.kill("SIGKILL"), 60_000);
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-2000); });
    child.on("error", (error) => { clearTimeout(timer); done({ error, stdout, stderr, status: null }); });
    child.on("close", (status) => { clearTimeout(timer); done({ stdout, stderr, status }); });
  });
  if (run.error || run.status !== 0) {
    console.error(`FAIL: browser exited abnormally (${run.error?.message ?? `status ${run.status}`})\n${(run.stderr ?? "").slice(0, 500)}`);
    process.exitCode = 1;
  } else {
    const text = /<pre id="result">([\s\S]*?)<\/pre>/.exec(run.stdout)?.[1]?.replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
    if (!text || text === "pending") throw new Error("the page did not report a result");
    const result = JSON.parse(text);
    const failed = result.checks.filter((entry) => !entry.ok);
    for (const entry of failed) console.error(`FAIL ${entry.name}: ${entry.value}`);
    if (failed.length || result.checks.length === 0) {
      process.exitCode = 1;
    } else {
      const version = /([\d.]+)\s*$/.exec(spawnSync(browser, ["--version"], { encoding: "utf8" }).stdout ?? "")?.[1] ?? "unknown";
      console.log(`Browser smoke verified: ${result.checks.length} checks on Chromium-based browser ${version} (Intl.Segmenter: ${result.env.segmenter}).`);
    }
  }
} finally {
  server.close();
  rmSync(profile, { recursive: true, force: true });
}
