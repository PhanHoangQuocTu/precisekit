// Lightweight reproducible benchmark against built dist/index.mjs and dev-only decimal.js.
// Usage:
//   npm run bench
//   node scripts/benchmark.mjs --json > bench-baseline.json
//   node scripts/benchmark.mjs --compare bench-baseline.json
import { readFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import Decimal from "decimal.js";
import {
  addBusinessDays,
  amortizeLoan,
  constantTimeEqual,
  createCircuitBreaker,
  createRecordNormalizer,
  diffObjects,
  encodeBase64Url,
  escapeCsvCell,
  formatMoney,
  getCurrencyName,
  getCurrencySymbol,
  isBusinessDay,
  isValidLuhn,
  multiply,
  parseCsv,
  reverseText,
  safeJsonParse,
  safeToInteger,
  sanitizeFilename,
  splitMoney,
  sqrt,
  strip,
  summary,
  toMinorUnits,
  truncateText,
  utcToZonedParts,
} from "../dist/index.mjs";

function bench(name, iterations, fn) {
  // Warmup
  for (let i = 0; i < Math.min(500, iterations); i++) fn(i);
  const start = performance.now();
  for (let i = 0; i < iterations; i++) fn(i);
  const elapsedMs = performance.now() - start;
  const opsPerSec = Math.round((iterations / elapsedMs) * 1000);
  const usPerOp = (elapsedMs * 1000) / iterations;
  return { name, iterations, elapsedMs: Number(elapsedMs.toFixed(2)), opsPerSec, usPerOp: Number(usPerOp.toFixed(3)) };
}

const recordNorm = createRecordNormalizer({ name: strip, age: safeToInteger });
const jsonSample = '{"user":{"name":"Minh","role":"admin"},"items":[1,2,3]}';
const instant = new Date("2026-01-15T17:30:00.250Z");
const sharedBranch = { permissions: ["read", "write"], profile: { city: "Hanoi", country: "VN" } };
const stateBefore = { user: { id: 1, age: 25 }, shared: sharedBranch };
const stateAfter = { user: { id: 1, age: 26 }, shared: sharedBranch };
const closedBreaker = createCircuitBreaker({ failureThreshold: 5, resetTimeoutMs: 30_000 });

const rows = [
  bench("precisekit summary(0.1, 0.2)", 50_000, () => summary(0.1, 0.2)),
  bench("decimal.js add(0.1, 0.2)", 50_000, () => new Decimal(0.1).add(0.2).toNumber()),
  bench("precisekit multiply('12345.6789', '9876.54321')", 20_000, () => multiply("12345.6789", "9876.54321")),
  bench("decimal.js mul('12345.6789', '9876.54321')", 20_000, () => new Decimal("12345.6789").mul("9876.54321").toFixed()),
  bench("precisekit sqrt('2', { precision: 40 })", 5_000, () => sqrt("2", { precision: 40 })),
  bench("decimal.js sqrt('2') (40 digits)", 5_000, () => new Decimal("2").sqrt().toSignificantDigits(40).toFixed()),
  bench("isBusinessDay (default fast path)", 50_000, () => isBusinessDay("2026-12-24")),
  bench("addBusinessDays (default fast path)", 20_000, () => addBusinessDays("2026-12-24", 10)),
  bench("formatMoney (cached Intl)", 20_000, () => formatMoney("1234.50", { currency: "USD", locale: "en-US" })),
  bench("getCurrencyName (cached DisplayNames)", 20_000, () => getCurrencyName("USD", "en-US")),
  bench("getCurrencySymbol (cached symbol)", 50_000, () => getCurrencySymbol("USD", "en-US")),
  bench("utcToZonedParts (cached zone LRU)", 20_000, () => utcToZonedParts(instant, "Asia/Ho_Chi_Minh")),
  bench("utcToZonedParts (UTC fast path)", 50_000, () => utcToZonedParts(instant, "UTC")),
  bench("createCircuitBreaker (state snapshot)", 50_000, () => closedBreaker.getSnapshot()),
  bench("createRecordNormalizer (hot call)", 50_000, () => recordNorm({ name: "  Minh  ", age: "21" })),
  bench("safeJsonParse (protoPolicy: strip)", 20_000, () => safeJsonParse(jsonSample, { protoPolicy: "strip", maxDepth: 10 })),
  bench("constantTimeEqual (32-char token)", 50_000, () => constantTimeEqual("tok_1234567890abcdef1234567890ab", "tok_1234567890abcdef1234567890ab")),
  bench("toMinorUnits('1234.50', USD)", 50_000, () => toMinorUnits("1234.50", { currency: "USD" })),
  bench("splitMoney('100.00', 3, USD)", 20_000, () => splitMoney("100.00", 3, { currency: "USD" })),
  bench("diffObjects (shared immutable branch)", 20_000, () => diffObjects(stateBefore, stateAfter)),
  bench("sanitizeFilename (untrusted upload)", 20_000, () => sanitizeFilename("../invoice:2026*.pdf")),
  bench("escapeCsvCell (formula guard)", 50_000, () => escapeCsvCell("=SUM(A1:A10)")),
  bench("parseCsv (RFC 4180 headers)", 20_000, () => parseCsv("name,amount\nAlice,10.50\nBob,20.00", { headers: true })),
  bench("encodeBase64Url (32-byte UTF-8)", 50_000, () => encodeBase64Url("precisekit_v130_edge_web_crypto!")),
  bench("amortizeLoan (12-month USD)", 2_000, () => amortizeLoan("10000.00", "0.06", 12, { currency: "USD" })),
  bench("isValidLuhn (16-digit card)", 50_000, () => isValidLuhn("4532 0151 1283 0366")),
  bench("truncateText + reverseText (ASCII fast)", 50_000, () => reverseText(truncateText("PreciseKit exact TypeScript utilities", 20))),
];

const args = process.argv.slice(2);
const asJson = args.includes("--json");
const compareIndex = args.indexOf("--compare");
const comparePath = compareIndex >= 0 ? args[compareIndex + 1] : undefined;
if (compareIndex >= 0 && (!comparePath || comparePath.startsWith("--"))) {
  console.error("ERROR: --compare requires a baseline JSON file path.");
  process.exit(1);
}
const maxRegIndex = args.indexOf("--max-regression");
const maxRegressionPct = maxRegIndex >= 0 ? Number(args[maxRegIndex + 1]) : undefined;
if (maxRegIndex >= 0 && (!Number.isFinite(maxRegressionPct) || maxRegressionPct <= 0)) {
  console.error("ERROR: --max-regression requires a positive number (percent).");
  process.exit(1);
}
const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));

let outputRows = rows;
let baselineVersion;
const regressions = [];
if (comparePath) {
  const baseline = JSON.parse(readFileSync(comparePath, "utf8"));
  baselineVersion = baseline.version ?? "baseline";
  const byName = new Map((baseline.rows ?? []).map((entry) => [entry.name, entry]));
  outputRows = rows.map((row) => {
    const prev = byName.get(row.name);
    if (!prev || !prev.opsPerSec) return { ...row, baselineOps: "n/a", delta: "n/a" };
    const pct = ((row.opsPerSec - prev.opsPerSec) / prev.opsPerSec) * 100;
    const sign = pct >= 0 ? "+" : "";
    if (maxRegressionPct !== undefined && pct < -maxRegressionPct) {
      regressions.push(`${row.name}: ${pct.toFixed(1)}% (threshold -${maxRegressionPct}%)`);
    }
    return { ...row, baselineOps: prev.opsPerSec, delta: `${sign}${pct.toFixed(1)}%` };
  });
}

if (asJson) {
  console.log(JSON.stringify({ name: pkg.name, version: pkg.version, node: process.version, baselineVersion, rows: outputRows }, null, 2));
} else {
  const suffix = baselineVersion ? ` vs ${baselineVersion}` : "";
  console.log(`PreciseKit ${pkg.version} benchmark (Node ${process.version}${suffix})`);
  console.table(outputRows);
}
if (regressions.length > 0) {
  console.error(`Benchmark regressions exceeded -${maxRegressionPct}%:\n- ${regressions.join("\n- ")}`);
  process.exit(1);
}
