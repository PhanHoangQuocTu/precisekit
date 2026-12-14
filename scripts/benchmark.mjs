// Lightweight reproducible benchmark against built dist/index.mjs and dev-only decimal.js.
// Usage: npm run bench
import { performance } from "node:perf_hooks";
import Decimal from "decimal.js";
import {
  addBusinessDays,
  constantTimeEqual,
  createRecordNormalizer,
  formatMoney,
  getCurrencyName,
  isBusinessDay,
  multiply,
  safeJsonParse,
  safeToInteger,
  sqrt,
  strip,
  summary,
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
  bench("utcToZonedParts (cached zone LRU)", 20_000, () => utcToZonedParts(instant, "Asia/Ho_Chi_Minh")),
  bench("createRecordNormalizer (hot call)", 50_000, () => recordNorm({ name: "  Minh  ", age: "21" })),
  bench("safeJsonParse (protoPolicy: strip)", 20_000, () => safeJsonParse(jsonSample, { protoPolicy: "strip", maxDepth: 10 })),
  bench("constantTimeEqual (32-char token)", 50_000, () => constantTimeEqual("tok_1234567890abcdef1234567890ab", "tok_1234567890abcdef1234567890ab")),
];

console.log(`PreciseKit benchmark (Node ${process.version})`);
console.table(rows);
