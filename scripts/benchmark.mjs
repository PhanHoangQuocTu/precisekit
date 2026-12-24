// Reproducible statistical benchmark suite and regression gate (PK07).
//
// Usage:
//   npm run bench
//   npm run bench:ci
//   node scripts/benchmark.mjs --json [--entry <path>]
//   node scripts/benchmark.mjs --update-baseline scripts/benchmark-baseline.json [--entry <path>]
//   node scripts/benchmark.mjs --compare scripts/benchmark-baseline.json --warn-regression 10 --max-regression 20
//   node scripts/benchmark.mjs --compare-entry <baseEntry.mjs> [--entry <candEntry.mjs>] --warn-regression 10 --max-regression 20
import { readFileSync, writeFileSync } from "node:fs";
import { execSync } from "node:child_process";
import os from "node:os";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import Decimal from "decimal.js";

export const HARNESS_VERSION = 2;
export const MIN_SAMPLES = 5;
export const DEFAULT_WARN_REGRESSION_PCT = 10;
export const DEFAULT_MAX_REGRESSION_PCT = 20;
export const HIGH_NOISE_MAD_PCT = 15;

const ROOT = resolve(fileURLToPath(new URL("../", import.meta.url)));

export function median(values) {
  if (!Array.isArray(values) || values.length === 0) {
    throw new Error("median requires a non-empty numeric array");
  }
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function computeStats(samples) {
  if (!Array.isArray(samples) || samples.length < MIN_SAMPLES) {
    throw new Error(`Expected at least ${MIN_SAMPLES} numeric samples, received ${Array.isArray(samples) ? samples.length : typeof samples}`);
  }
  for (const s of samples) {
    if (typeof s !== "number" || !Number.isFinite(s) || s <= 0) {
      throw new Error(`Invalid benchmark sample value: ${String(s)}`);
    }
  }
  const med = median(samples);
  const deviations = samples.map((s) => Math.abs(s - med));
  const mad = median(deviations);
  const madPct = med > 0 ? Number(((mad / med) * 100).toFixed(2)) : 0;
  return {
    samplesCount: samples.length,
    median: Number(med.toFixed(3)),
    mad: Number(mad.toFixed(3)),
    madPct,
    min: Number(Math.min(...samples).toFixed(3)),
    max: Number(Math.max(...samples).toFixed(3)),
  };
}

function validatePositiveFinite(value, label) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    throw new Error(`Invalid ${label}: expected positive finite number, received ${String(value)}`);
  }
}

export function validateReport(report, label) {
  if (!report || typeof report !== "object" || Array.isArray(report)) {
    throw new Error(`Invalid ${label}: expected JSON object.`);
  }
  if (!Array.isArray(report.rows) || report.rows.length === 0) {
    throw new Error(`Invalid ${label}: rows must be a non-empty array.`);
  }
  const seen = new Set();
  for (const row of report.rows) {
    if (!row || typeof row !== "object") {
      throw new Error(`Invalid ${label}: row must be an object.`);
    }
    if (typeof row.id !== "string" || row.id.trim() === "") {
      throw new Error(`Invalid ${label}: every row must have a non-empty string id.`);
    }
    if (seen.has(row.id)) {
      throw new Error(`Invalid ${label}: duplicate benchmark id "${row.id}".`);
    }
    seen.add(row.id);
    if (row.category !== "precisekit" && row.category !== "control") {
      throw new Error(`Invalid ${label}: row "${row.id}" has invalid category "${String(row.category)}".`);
    }
    if (row.direction !== "higher-is-better" && row.direction !== "lower-is-better") {
      throw new Error(`Invalid ${label}: row "${row.id}" has invalid direction "${String(row.direction)}".`);
    }
    if (typeof row.unit !== "string" || row.unit.trim() === "") {
      throw new Error(`Invalid ${label}: row "${row.id}" must declare a unit.`);
    }
    validatePositiveFinite(row.value, `${label} row "${row.id}" value`);
    validatePositiveFinite(row.iterations, `${label} row "${row.id}" iterations`);
    if (typeof row.samplesCount !== "number" || !Number.isInteger(row.samplesCount) || row.samplesCount < MIN_SAMPLES) {
      throw new Error(`Invalid ${label}: row "${row.id}" must have at least ${MIN_SAMPLES} samples (got ${String(row.samplesCount)}).`);
    }
    if (typeof row.madPct !== "number" || !Number.isFinite(row.madPct) || row.madPct < 0) {
      throw new Error(`Invalid ${label}: row "${row.id}" has invalid madPct (${String(row.madPct)}).`);
    }
  }
}

/**
 * Pure regression comparison engine.
 * Positive deltaPct means improvement; negative deltaPct means regression.
 * - `higher-is-better` (throughput ops/sec): deltaPct = ((current - base) / base) * 100
 * - `lower-is-better`  (latency us/op):      deltaPct = ((base - current) / base) * 100
 *
 * Decision rules for required PreciseKit rows:
 * - deltaPct < -maxRegressionPct  => FAIL (blocks CI)
 * - deltaPct <= -warnRegressionPct => WARN (non-blocking)
 * - otherwise                      => PASS
 * Control rows (`category: "control"`) are reported as CONTROL and never fail the PreciseKit gate.
 */
export function compareBenchmarkReports(currentReport, baselineReport, options = {}) {
  const warnRegressionPct = options.warnRegressionPct ?? DEFAULT_WARN_REGRESSION_PCT;
  const maxRegressionPct = options.maxRegressionPct ?? DEFAULT_MAX_REGRESSION_PCT;

  if (typeof warnRegressionPct !== "number" || !Number.isFinite(warnRegressionPct) || warnRegressionPct <= 0) {
    throw new Error(`Invalid warnRegressionPct: expected positive number, got ${String(warnRegressionPct)}`);
  }
  if (typeof maxRegressionPct !== "number" || !Number.isFinite(maxRegressionPct) || maxRegressionPct <= 0) {
    throw new Error(`Invalid maxRegressionPct: expected positive number, got ${String(maxRegressionPct)}`);
  }
  if (warnRegressionPct > maxRegressionPct) {
    throw new Error(`Invalid thresholds: warnRegressionPct (${warnRegressionPct}) cannot exceed maxRegressionPct (${maxRegressionPct})`);
  }

  validateReport(baselineReport, "baseline");
  validateReport(currentReport, "candidate");

  const baseById = new Map(baselineReport.rows.map((r) => [r.id, r]));
  const currentById = new Map(currentReport.rows.map((r) => [r.id, r]));

  // Verify every required row in baseline exists in candidate, and every required row in candidate exists in baseline.
  for (const baseRow of baselineReport.rows) {
    if (baseRow.required && !currentById.has(baseRow.id)) {
      throw new Error(`Missing required benchmark row "${baseRow.id}" in candidate results.`);
    }
  }
  for (const curRow of currentReport.rows) {
    if (curRow.required && !baseById.has(curRow.id)) {
      throw new Error(`Missing required benchmark row "${curRow.id}" in baseline.`);
    }
  }

  const comparisons = [];
  const warnings = [];
  const failures = [];

  for (const cur of currentReport.rows) {
    const base = baseById.get(cur.id);
    if (!base) {
      comparisons.push({
        id: cur.id,
        name: cur.name,
        category: cur.category,
        unit: cur.unit,
        base: null,
        current: cur.value,
        deltaPct: null,
        madPct: cur.madPct,
        threshold: cur.category === "precisekit" && cur.required ? `-${maxRegressionPct}%` : "n/a",
        decision: cur.category === "control" ? "CONTROL" : "INFO",
      });
      continue;
    }

    if (base.direction !== cur.direction || base.unit !== cur.unit || base.iterations !== cur.iterations) {
      throw new Error(
        `Incompatible workload for "${cur.id}": baseline (${base.direction}, ${base.unit}, ${base.iterations} iters) vs candidate (${cur.direction}, ${cur.unit}, ${cur.iterations} iters).`,
      );
    }

    const rawDelta =
      cur.direction === "higher-is-better"
        ? ((cur.value - base.value) / base.value) * 100
        : ((base.value - cur.value) / base.value) * 100;
    const deltaPct = Number(rawDelta.toFixed(2));

    let decision = "PASS";
    if (cur.category === "control") {
      decision = "CONTROL";
    } else if (cur.required) {
      if (rawDelta < -maxRegressionPct) {
        decision = "FAIL";
        failures.push(
          `${cur.id}: ${deltaPct.toFixed(1)}% (base=${base.value}, current=${cur.value} ${cur.unit}, threshold=-${maxRegressionPct}%, MAD=${cur.madPct}%)`,
        );
      } else if (rawDelta <= -warnRegressionPct) {
        decision = "WARN";
        warnings.push(
          `${cur.id}: ${deltaPct.toFixed(1)}% (base=${base.value}, current=${cur.value} ${cur.unit}, warn=-${warnRegressionPct}%, MAD=${cur.madPct}%)`,
        );
      }
    } else {
      decision = "INFO";
    }

    comparisons.push({
      id: cur.id,
      name: cur.name,
      category: cur.category,
      unit: cur.unit,
      base: base.value,
      current: cur.value,
      deltaPct,
      madPct: cur.madPct,
      threshold: cur.category === "precisekit" && cur.required ? `-${maxRegressionPct}%` : "n/a",
      decision,
    });
  }

  return {
    passed: failures.length === 0,
    warnRegressionPct,
    maxRegressionPct,
    warnings,
    failures,
    comparisons,
  };
}

async function sampleSync(fn, iterations, sampleCount) {
  // Warmup enough iterations so V8 TurboFan finishes tiering up before measurement.
  const warmupIters = Math.min(5_000, Math.max(50, Math.floor(iterations / 4)));
  let sink;
  for (let i = 0; i < warmupIters; i++) sink = fn(i);
  void sink;

  const opsSamples = [];
  for (let s = 0; s < sampleCount; s++) {
    const start = performance.now();
    for (let i = 0; i < iterations; i++) sink = fn(i);
    const elapsedMs = Math.max(performance.now() - start, 0.001);
    opsSamples.push((iterations / elapsedMs) * 1000);
  }
  void sink;
  return opsSamples;
}

async function sampleAsync(fn, iterations, sampleCount) {
  const warmupIters = Math.min(10, Math.max(2, Math.floor(iterations / 10)));
  let sink;
  for (let i = 0; i < warmupIters; i++) sink = await fn(i);
  void sink;

  const opsSamples = [];
  for (let s = 0; s < sampleCount; s++) {
    const start = performance.now();
    for (let i = 0; i < iterations; i++) sink = await fn(i);
    const elapsedMs = Math.max(performance.now() - start, 0.001);
    opsSamples.push((iterations / elapsedMs) * 1000);
  }
  void sink;
  return opsSamples;
}

function buildRow(spec, opsSamples) {
  const stats = computeStats(opsSamples);
  const opsPerSec = Math.round(stats.median);
  const usPerOp = Number((1_000_000 / stats.median).toFixed(3));
  return {
    id: spec.id,
    name: spec.name,
    category: spec.category,
    required: spec.required,
    direction: "higher-is-better",
    unit: "ops/sec",
    iterations: spec.iterations,
    samplesCount: stats.samplesCount,
    value: opsPerSec,
    opsPerSec,
    usPerOp,
    madOps: Math.round(stats.mad),
    madPct: stats.madPct,
    _samples: opsSamples,
  };
}

function createSpecs(api) {
  const recordNorm = api.createRecordNormalizer({ name: api.strip, age: api.safeToInteger });
  const jsonSample = '{"user":{"name":"Minh","role":"admin"},"items":[1,2,3]}';
  const instant = new Date("2026-01-15T17:30:00.250Z");
  const sharedBranch = { permissions: ["read", "write"], profile: { city: "Hanoi", country: "VN" } };
  const stateBefore = { user: { id: 1, age: 25 }, shared: sharedBranch };
  const stateAfter = { user: { id: 1, age: 26 }, shared: sharedBranch };
  const closedBreaker = api.createCircuitBreaker({ failureThreshold: 5, resetTimeoutMs: 30_000 });
  const tokenBucket = api.createTokenBucket({ capacity: 1_000_000, refillTokens: 1_000_000, refillIntervalMs: 1000 });
  const asyncInputs = Array.from({ length: 20 }, (_, i) => i + 1);

  return [
    { id: "math.summary", name: "precisekit summary(0.1, 0.2)", category: "precisekit", required: true, iterations: 50_000, fn: () => api.summary(0.1, 0.2) },
    { id: "control.decimaljs.add", name: "decimal.js add(0.1, 0.2)", category: "control", required: false, iterations: 50_000, fn: () => new Decimal(0.1).add(0.2).toNumber() },
    { id: "math.multiply", name: "precisekit multiply('12345.6789', '9876.54321')", category: "precisekit", required: true, iterations: 20_000, fn: () => api.multiply("12345.6789", "9876.54321") },
    { id: "control.decimaljs.mul", name: "decimal.js mul('12345.6789', '9876.54321')", category: "control", required: false, iterations: 20_000, fn: () => new Decimal("12345.6789").mul("9876.54321").toFixed() },
    { id: "math.sqrt", name: "precisekit sqrt('2', { precision: 40 })", category: "precisekit", required: true, iterations: 4_000, fn: () => api.sqrt("2", { precision: 40 }) },
    { id: "control.decimaljs.sqrt", name: "decimal.js sqrt('2') (40 digits)", category: "control", required: false, iterations: 4_000, fn: () => new Decimal("2").sqrt().toSignificantDigits(40).toFixed() },
    { id: "date.isBusinessDay", name: "isBusinessDay (default fast path)", category: "precisekit", required: true, iterations: 50_000, fn: () => api.isBusinessDay("2026-12-24") },
    { id: "date.addBusinessDays", name: "addBusinessDays (default fast path)", category: "precisekit", required: true, iterations: 20_000, fn: () => api.addBusinessDays("2026-12-24", 10) },
    { id: "money.format", name: "formatMoney (cached Intl)", category: "precisekit", required: true, iterations: 20_000, fn: () => api.formatMoney("1234.50", { currency: "USD", locale: "en-US" }) },
    { id: "currency.getName", name: "getCurrencyName (cached DisplayNames)", category: "precisekit", required: true, iterations: 200_000, fn: () => api.getCurrencyName("USD", "en-US") },
    { id: "currency.getSymbol", name: "getCurrencySymbol (cached symbol)", category: "precisekit", required: true, iterations: 150_000, fn: () => api.getCurrencySymbol("USD", "en-US") },
    { id: "timezone.utcToZonedParts.cached", name: "utcToZonedParts (cached zone LRU)", category: "precisekit", required: true, iterations: 10_000, fn: () => api.utcToZonedParts(instant, "Asia/Ho_Chi_Minh") },
    { id: "timezone.utcToZonedParts.utcFast", name: "utcToZonedParts (UTC fast path)", category: "precisekit", required: true, iterations: 150_000, fn: () => api.utcToZonedParts(instant, "UTC") },
    { id: "async.circuitBreaker.snapshot", name: "createCircuitBreaker (state snapshot)", category: "precisekit", required: true, iterations: 250_000, fn: () => closedBreaker.getSnapshot() },
    { id: "async.tokenBucket.tryAcquire", name: "createTokenBucket (tryAcquire hot path)", category: "precisekit", required: true, iterations: 300_000, fn: () => tokenBucket.tryAcquire(0.0001) },
    {
      id: "async.mapAsyncIterable",
      name: "mapAsyncIterable (20 items, concurrency 4)",
      category: "precisekit",
      required: true,
      async: true,
      iterations: 250,
      fn: async () => {
        let sum = 0;
        for await (const val of api.mapAsyncIterable(asyncInputs, async (x) => x * 2, { concurrency: 4 })) {
          sum += val;
        }
        return sum;
      },
    },
    { id: "object.createRecordNormalizer", name: "createRecordNormalizer (hot call)", category: "precisekit", required: true, iterations: 40_000, fn: () => recordNorm({ name: "  Minh  ", age: "21" }) },
    { id: "helper.safeJsonParse", name: "safeJsonParse (protoPolicy: strip)", category: "precisekit", required: true, iterations: 20_000, fn: () => api.safeJsonParse(jsonSample, { protoPolicy: "strip", maxDepth: 10 }) },
    { id: "security.constantTimeEqual", name: "constantTimeEqual (32-char token)", category: "precisekit", required: true, iterations: 100_000, fn: () => api.constantTimeEqual("tok_1234567890abcdef1234567890ab", "tok_1234567890abcdef1234567890ab") },
    { id: "money.toMinorUnits", name: "toMinorUnits('1234.50', USD)", category: "precisekit", required: true, iterations: 150_000, fn: () => api.toMinorUnits("1234.50", { currency: "USD" }) },
    { id: "money.allocate", name: "allocateMoney('100.00', [1,2,3], USD)", category: "precisekit", required: true, iterations: 15_000, fn: () => api.allocateMoney("100.00", [1, 2, 3], { currency: "USD" }) },
    { id: "money.split", name: "splitMoney('100.00', 3, USD)", category: "precisekit", required: true, iterations: 20_000, fn: () => api.splitMoney("100.00", 3, { currency: "USD" }) },
    { id: "money.compoundInterest", name: "compoundInterest (10y monthly USD)", category: "precisekit", required: true, iterations: 2_500, fn: () => api.compoundInterest("10000.00", "0.05", 10, { currency: "USD", compoundsPerYear: 12 }) },
    { id: "money.amortizeLoan.12m", name: "amortizeLoan (12-month USD)", category: "precisekit", required: true, iterations: 1_500, fn: () => api.amortizeLoan("10000.00", "0.06", 12, { currency: "USD" }) },
    { id: "money.amortizeLoan.360m", name: "amortizeLoan (360-month USD)", category: "precisekit", required: true, iterations: 100, fn: () => api.amortizeLoan("300000.00", "0.065", 360, { currency: "USD" }) },
    { id: "money.amortizeLoan.1200m", name: "amortizeLoan (1200-month USD)", category: "precisekit", required: true, iterations: 30, fn: () => api.amortizeLoan("300000.00", "0.065", 1200, { currency: "USD" }) },
    { id: "object.diffObjects", name: "diffObjects (shared immutable branch)", category: "precisekit", required: true, iterations: 20_000, fn: () => api.diffObjects(stateBefore, stateAfter) },
    { id: "security.sanitizeFilename", name: "sanitizeFilename (untrusted upload)", category: "precisekit", required: true, iterations: 20_000, fn: () => api.sanitizeFilename("../invoice:2026*.pdf") },
    { id: "security.escapeCsvCell", name: "escapeCsvCell (formula guard)", category: "precisekit", required: true, iterations: 250_000, fn: () => api.escapeCsvCell("=SUM(A1:A10)") },
    { id: "security.parseCsv", name: "parseCsv (RFC 4180 headers)", category: "precisekit", required: true, iterations: 20_000, fn: () => api.parseCsv("name,amount\nAlice,10.50\nBob,20.00", { headers: true }) },
    { id: "crypto.encodeBase64Url", name: "encodeBase64Url (32-byte UTF-8)", category: "precisekit", required: true, iterations: 50_000, fn: () => api.encodeBase64Url("precisekit_v130_edge_web_crypto!") },
    { id: "validator.isValidLuhn", name: "isValidLuhn (16-digit card)", category: "precisekit", required: true, iterations: 250_000, fn: () => api.isValidLuhn("4532 0151 1283 0366") },
    { id: "text.truncateReverseAscii", name: "truncateText + reverseText (ASCII fast)", category: "precisekit", required: true, iterations: 50_000, fn: () => api.reverseText(api.truncateText("PreciseKit exact TypeScript utilities", 20)) },
  ];
}

function getGitHead() {
  try {
    return execSync("git rev-parse HEAD", { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "unknown";
  }
}

function stripInternalSamples(rows) {
  return rows.map(({ _samples, ...rest }) => rest);
}

async function runSuite(entryPath, sampleCount, filterIds) {
  const api = await import(pathToFileURL(resolve(entryPath)).href);
  const allSpecs = createSpecs(api);
  const specs = filterIds ? allSpecs.filter((s) => filterIds.has(s.id)) : allSpecs;
  const specMap = new Map(specs.map((s) => [s.id, s]));
  const rows = [];
  for (const spec of specs) {
    const samples = spec.async
      ? await sampleAsync(spec.fn, spec.iterations, sampleCount)
      : await sampleSync(spec.fn, spec.iterations, sampleCount);
    rows.push(buildRow(spec, samples));
  }
  return { rows, specMap };
}

async function sampleOnce(spec) {
  let sink;
  if (spec.async) {
    const start = performance.now();
    for (let i = 0; i < spec.iterations; i++) sink = await spec.fn(i);
    const elapsedMs = Math.max(performance.now() - start, 0.001);
    void sink;
    return (spec.iterations / elapsedMs) * 1000;
  }
  const start = performance.now();
  for (let i = 0; i < spec.iterations; i++) sink = spec.fn(i);
  const elapsedMs = Math.max(performance.now() - start, 0.001);
  void sink;
  return (spec.iterations / elapsedMs) * 1000;
}

async function warmupSpec(spec) {
  let sink;
  if (spec.async) {
    const warmupIters = Math.min(10, Math.max(2, Math.floor(spec.iterations / 10)));
    for (let i = 0; i < warmupIters; i++) sink = await spec.fn(i);
  } else {
    const warmupIters = Math.min(5_000, Math.max(50, Math.floor(spec.iterations / 4)));
    for (let i = 0; i < warmupIters; i++) sink = spec.fn(i);
  }
  void sink;
}

async function runInterleavedSuite(baseEntryPath, candEntryPath, sampleCount, filterIds) {
  const baseApi = await import(pathToFileURL(resolve(baseEntryPath)).href);
  const candApi = await import(pathToFileURL(resolve(candEntryPath)).href);
  const baseSpecsAll = createSpecs(baseApi);
  const candSpecsAll = createSpecs(candApi);
  const baseSpecs = filterIds ? baseSpecsAll.filter((s) => filterIds.has(s.id)) : baseSpecsAll;
  const candMap = new Map(candSpecsAll.map((s) => [s.id, s]));
  const baseMap = new Map(baseSpecs.map((s) => [s.id, s]));

  const baseRows = [];
  const candRows = [];
  for (const baseSpec of baseSpecs) {
    const candSpec = candMap.get(baseSpec.id);
    await warmupSpec(baseSpec);
    await warmupSpec(candSpec);
    const baseSamples = [];
    const candSamples = [];
    for (let s = 0; s < sampleCount; s++) {
      if (s % 2 === 0) {
        baseSamples.push(await sampleOnce(baseSpec));
        candSamples.push(await sampleOnce(candSpec));
      } else {
        candSamples.push(await sampleOnce(candSpec));
        baseSamples.push(await sampleOnce(baseSpec));
      }
    }
    baseRows.push(buildRow(baseSpec, baseSamples));
    candRows.push(buildRow(candSpec, candSamples));
  }
  return { baseRows, candRows, baseMap, candMap };
}

function parseArgValue(args, flag) {
  const idx = args.indexOf(flag);
  if (idx === -1) return undefined;
  const val = args[idx + 1];
  if (!val || val.startsWith("--")) {
    throw new Error(`${flag} requires a value.`);
  }
  return val;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const args = process.argv.slice(2);
    const asJson = args.includes("--json");
    const entryArg = parseArgValue(args, "--entry") ?? resolve(ROOT, "dist/index.mjs");
    const comparePath = parseArgValue(args, "--compare");
    const compareEntryPath = parseArgValue(args, "--compare-entry");
    const updateBaselinePath = parseArgValue(args, "--update-baseline");
    if (comparePath && compareEntryPath) {
      throw new Error("--compare and --compare-entry are mutually exclusive.");
    }
    const outputPath = parseArgValue(args, "--output");
    const versionOverride = parseArgValue(args, "--version");
    const samplesArg = parseArgValue(args, "--samples");
    const sampleCount = samplesArg !== undefined ? Number(samplesArg) : MIN_SAMPLES;
    if (!Number.isInteger(sampleCount) || sampleCount < MIN_SAMPLES) {
      throw new Error(`--samples must be an integer >= ${MIN_SAMPLES}, received ${String(samplesArg)}`);
    }

    const warnArg = parseArgValue(args, "--warn-regression");
    const maxArg = parseArgValue(args, "--max-regression");
    const warnRegressionPct = warnArg !== undefined ? Number(warnArg) : DEFAULT_WARN_REGRESSION_PCT;
    const maxRegressionPct = maxArg !== undefined ? Number(maxArg) : DEFAULT_MAX_REGRESSION_PCT;

    const filterArg = parseArgValue(args, "--only");
    const filterIds = filterArg ? new Set(filterArg.split(",").map((s) => s.trim()).filter(Boolean)) : undefined;

    const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
    const cpus = os.cpus();

    const buildMetadataReport = (rows, ver = versionOverride ?? pkg.version) => ({
      harnessVersion: HARNESS_VERSION,
      name: pkg.name,
      version: ver,
      commit: getGitHead(),
      node: process.version,
      platform: `${process.platform}-${process.arch}`,
      cpuModel: cpus[0]?.model ?? "unknown",
      samples: sampleCount,
      measuredAt: new Date().toISOString(),
      rows: stripInternalSamples(rows),
    });

    if (compareEntryPath) {
      let { baseRows, candRows, baseMap, candMap } = await runInterleavedSuite(
        compareEntryPath,
        entryArg,
        sampleCount,
        filterIds,
      );
      let baseReport = buildMetadataReport(baseRows, "base");
      let candReport = buildMetadataReport(candRows);
      let comparison = compareBenchmarkReports(candReport, baseReport, { warnRegressionPct, maxRegressionPct });

      const needsConfirm = new Set(
        comparison.comparisons
          .filter((c) => c.category === "precisekit" && (c.decision === "FAIL" || c.madPct > HIGH_NOISE_MAD_PCT))
          .map((c) => c.id),
      );
      if (needsConfirm.size > 0) {
        const nextBaseRows = [];
        const nextCandRows = [];
        for (let i = 0; i < candRows.length; i++) {
          const bRow = baseRows[i];
          const cRow = candRows[i];
          if (!needsConfirm.has(cRow.id)) {
            nextBaseRows.push(bRow);
            nextCandRows.push(cRow);
            continue;
          }
          const bSpec = baseMap.get(bRow.id);
          const cSpec = candMap.get(cRow.id);
          const extraBase = [];
          const extraCand = [];
          for (let s = 0; s < sampleCount; s++) {
            if (s % 2 === 0) {
              extraBase.push(await sampleOnce(bSpec));
              extraCand.push(await sampleOnce(cSpec));
            } else {
              extraCand.push(await sampleOnce(cSpec));
              extraBase.push(await sampleOnce(bSpec));
            }
          }
          nextBaseRows.push(buildRow(bSpec, [...bRow._samples, ...extraBase]));
          nextCandRows.push(buildRow(cSpec, [...cRow._samples, ...extraCand]));
        }
        baseRows = nextBaseRows;
        candRows = nextCandRows;
        baseReport = buildMetadataReport(baseRows, "base");
        candReport = buildMetadataReport(candRows);
        comparison = compareBenchmarkReports(candReport, baseReport, { warnRegressionPct, maxRegressionPct });
      }

      const payload = { ...candReport, comparison };
      if (outputPath) {
        writeFileSync(resolve(outputPath), JSON.stringify(payload, null, 2) + "\n", "utf8");
      }
      if (asJson) {
        console.log(JSON.stringify(payload, null, 2));
      } else {
        console.log(
          `PreciseKit ${candReport.version} interleaved A/B benchmark (Node ${candReport.node}, samples>=${sampleCount}, warn=-${warnRegressionPct}%, fail=-${maxRegressionPct}%)`,
        );
        console.table(
          comparison.comparisons.map((c) => ({
            id: c.id,
            category: c.category,
            base: c.base ?? "n/a",
            current: c.current,
            delta: c.deltaPct === null ? "n/a" : `${c.deltaPct >= 0 ? "+" : ""}${c.deltaPct.toFixed(1)}%`,
            madPct: `${c.madPct}%`,
            threshold: c.threshold,
            decision: c.decision,
          })),
        );
        if (comparison.warnings.length > 0) {
          console.warn(`Benchmark warnings (>= -${warnRegressionPct}%):\n- ${comparison.warnings.join("\n- ")}`);
        }
      }
      if (!comparison.passed) {
        console.error(`FAIL: Benchmark regression gate failed (> -${maxRegressionPct}%):\n- ${comparison.failures.join("\n- ")}`);
        process.exit(1);
      }
      process.exit(0);
    }

    const { rows: measuredRows, specMap } = await runSuite(entryArg, sampleCount, filterIds);

    if (updateBaselinePath) {
      const report = buildMetadataReport(measuredRows);
      validateReport(report, "new-baseline");
      writeFileSync(resolve(updateBaselinePath), JSON.stringify(report, null, 2) + "\n", "utf8");
      console.log(`Saved benchmark baseline (${report.rows.length} rows, ${sampleCount} samples/row) to ${updateBaselinePath}`);
      process.exit(0);
    }

    let report = buildMetadataReport(measuredRows);
    let comparison;

    if (comparePath) {
      let baseline;
      try {
        baseline = JSON.parse(readFileSync(resolve(comparePath), "utf8"));
      } catch (err) {
        throw new Error(`Failed to read baseline JSON at "${comparePath}": ${err instanceof Error ? err.message : String(err)}`);
      }
      comparison = compareBenchmarkReports(report, baseline, { warnRegressionPct, maxRegressionPct });

      // Confirmation round (at most ONE) for any required row that failed or showed high noise (>15% MAD).
      const needsConfirm = new Set(
        comparison.comparisons
          .filter((c) => c.category === "precisekit" && (c.decision === "FAIL" || c.madPct > HIGH_NOISE_MAD_PCT))
          .map((c) => c.id),
      );
      if (needsConfirm.size > 0) {
        const updatedRows = [];
        for (const row of measuredRows) {
          if (!needsConfirm.has(row.id)) {
            updatedRows.push(row);
            continue;
          }
          const spec = specMap.get(row.id);
          const extraSamples = spec.async
            ? await sampleAsync(spec.fn, spec.iterations, sampleCount)
            : await sampleSync(spec.fn, spec.iterations, sampleCount);
          const combined = [...row._samples, ...extraSamples];
          updatedRows.push(buildRow(spec, combined));
        }
        report = buildMetadataReport(updatedRows);
        comparison = compareBenchmarkReports(report, baseline, { warnRegressionPct, maxRegressionPct });
      }
    }

    const payload = comparison ? { ...report, comparison } : report;
    if (outputPath) {
      writeFileSync(resolve(outputPath), JSON.stringify(payload, null, 2) + "\n", "utf8");
    }

    if (asJson) {
      console.log(JSON.stringify(payload, null, 2));
    } else if (comparison) {
      console.log(
        `PreciseKit ${report.version} benchmark compare (Node ${report.node}, samples>=${sampleCount}, warn=-${warnRegressionPct}%, fail=-${maxRegressionPct}%)`,
      );
      console.table(
        comparison.comparisons.map((c) => ({
          id: c.id,
          category: c.category,
          base: c.base ?? "n/a",
          current: c.current,
          delta: c.deltaPct === null ? "n/a" : `${c.deltaPct >= 0 ? "+" : ""}${c.deltaPct.toFixed(1)}%`,
          madPct: `${c.madPct}%`,
          threshold: c.threshold,
          decision: c.decision,
        })),
      );
      if (comparison.warnings.length > 0) {
        console.warn(`Benchmark warnings (>= -${warnRegressionPct}%):\n- ${comparison.warnings.join("\n- ")}`);
      }
    } else {
      console.log(`PreciseKit ${report.version} benchmark (Node ${report.node}, ${sampleCount} samples/row, median + MAD)`);
      console.table(
        report.rows.map((r) => ({
          id: r.id,
          category: r.category,
          opsPerSec: r.opsPerSec,
          usPerOp: r.usPerOp,
          madPct: `${r.madPct}%`,
          samples: r.samplesCount,
        })),
      );
    }

    if (comparison && !comparison.passed) {
      console.error(`FAIL: Benchmark regression gate failed (> -${maxRegressionPct}%):\n- ${comparison.failures.join("\n- ")}`);
      process.exit(1);
    }
  } catch (err) {
    console.error(`ERROR: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
