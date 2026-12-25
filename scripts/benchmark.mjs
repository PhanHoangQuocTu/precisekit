import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import os from "node:os";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import Decimal from "decimal.js";

import { createHash } from "node:crypto";
import { baseline, isCandidateOnly, policy, workloads } from "./benchmark-contract.mjs";
import { createV140Operations } from "./benchmark-v140.mjs";

export const HARNESS_VERSION = policy.harnessVersion;
export const MIN_SAMPLES = policy.minSamples;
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
  const madPct = med > 0 ? 100 * mad / med : 0;
  return {
    samplesCount: samples.length,
    median: med,
    mad: mad,
    madPct,
    min: Number(Math.min(...samples).toFixed(3)),
    max: Number(Math.max(...samples).toFixed(3)),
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
    { id: "math.divide", name: "divide: exact, repeating, financial and high precision", category: "precisekit", required: true, iterations: 3000, fn: () => [
      api.divide("12.50", "0.25"), api.divide("1", "3", { precision: 40 }),
      api.divide("12345.67", "12", { precision: 2 }), api.divide("0.000001", "7", { precision: 120 }),
    ] },
    { id: "math.round", name: "round: below, at and above ties", category: "precisekit", required: true, iterations: 5000, fn: () => [
      api.round("1.0049"), api.round("1.005", 2, "half-even"), api.round("1.005", 2, "half-up"),
      api.round("100.5001", 0), api.round("0.1235", 3, "half-even"),
    ] },
    { id: "money.convert", name: "convertMoney: USD, JPY and KWD", category: "precisekit", required: true, iterations: 3000, fn: () => [
      api.convertMoney("0.01", "150.5", { from: "USD", to: "JPY" }),
      api.convertMoney("1234567.89", "0.3075", { from: "USD", to: "KWD" }),
      api.convertMoney("0.125", "3.24", { from: "KWD", to: "USD" }),
    ] },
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

function parseArgValue(args, flag) {
  const idx = args.indexOf(flag);
  if (idx === -1) return undefined;
  const val = args[idx + 1];
  if (!val || val.startsWith("--")) {
    throw new Error(`${flag} requires a value.`);
  }
  return val;
}

function requireValid(condition, message) {
  if (!condition) throw new Error(`INVALID: ${message}`);
}

export function validateReport(report, contract = workloads) {
  requireValid(report?.schemaVersion === policy.schemaVersion && report.harnessVersion === HARNESS_VERSION, "schema/harness");
  for (const key of ["version", "commit", "artifact", "node"]) {
    requireValid(typeof report[key] === "string", key);
  }
  requireValid(report.name === "@fatdevcon/precisekit" && /^\d+\.\d+\.\d+(-[\w.-]+)?$/.test(report.version)
    && /^[a-f0-9]{40}$/.test(report.commit) && /^[a-f0-9]{64}$/.test(report.artifact), "package/revision");
  requireValid(["single", "interleaved"].includes(report.mode) && /^v\d+\.\d+\.\d+$/.test(report.node), "mode/node");
  for (const key of ["arch", "platform", "cpuModel"]) {
    requireValid(typeof report[key] === "string" && report[key].trim(), key);
  }
  requireValid(Array.isArray(report.rows) && contract.some(w => w.required), "empty contract or missing rows");
  const byId = new Map(report.rows.map(row => [row.id, row]));
  requireValid(byId.size === report.rows.length, "duplicate benchmark id");
  for (const spec of contract) {
    const row = byId.get(spec.id);
    requireValid(row, "Missing required benchmark row " + spec.id);
    for (const [key, value] of Object.entries(spec)) {
      requireValid(row[key] === value, `Incompatible workload ${spec.id}: ${key}`);
    }
    requireValid(Number.isFinite(row.value) && row.value > 0, spec.id + " requires positive finite measurement");
    requireValid(row.samplesCount >= MIN_SAMPLES, spec.id + " needs at least 5 samples");
    const stats = computeStats(row.samples);
    for (const key of ["samplesCount", "median", "mad", "madPct"]) {
      requireValid(Number.isFinite(row[key]) && row[key] === stats[key], spec.id + " invalid " + key);
    }
    requireValid(row.value === row.median, spec.id + " invalid median");
  }
  requireValid(byId.size === contract.length, "unexpected workload");
  return byId;
}

export function compareBenchmarkReports(current, base, options = {}, contract = workloads) {
  const { warnRegressionPct: warn = policy.warn, maxRegressionPct: fail = policy.fail } = options;
  requireValid(Number.isFinite(fail) && fail > 0 && fail <= policy.fail, "Invalid maxRegressionPct");
  requireValid(Number.isFinite(warn) && warn > 0 && warn <= fail && warn <= policy.warn, "warn cannot exceed policy or failure threshold");
  const compared = contract.filter(workload => !isCandidateOnly(workload));
  const added = contract.filter(workload => isCandidateOnly(workload));
  // A baseline report made from a newer build may contain the added workloads; they are never compared.
  const known = { ...base, rows: Array.isArray(base?.rows) ? base.rows.filter(row => !added.some(({ id }) => id === row?.id)) : base?.rows };
  // Only a selection made of new workloads alone (`--only`) has nothing to compare.
  const before = compared.length === 0 && added.length > 0 ? new Map() : validateReport(known, compared);
  requireValid(base.commit === baseline.commit && base.version === baseline.version, "unexpected release baseline");
  const after = validateReport(current, contract);
  for (const key of ["node", "platform", "arch", "cpuModel", "mode"]) {
    requireValid(current[key] === base[key], "environment mismatch: " + key);
  }
  const comparisons = compared.map(({ id, direction, category, required }) => {
    const a = before.get(id);
    const b = after.get(id);
    const deltaPct = (b.value - a.value) * 100 / a.value;
    requireValid(Number.isFinite(deltaPct), id + " invalid delta");
    const loss = direction === "higher-is-better" ? -deltaPct : deltaPct;
    const noisy = a.madPct > policy.noise || b.madPct > policy.noise;
    let decision = "PASS";
    if (category === "control") decision = "CONTROL";
    else if (!required) decision = "INFO";
    else if (noisy) decision = "INCONCLUSIVE";
    else if (loss > fail) decision = "FAIL";
    else if (loss >= warn) decision = "WARN";
    return { id, base: a.value, current: b.value, deltaPct, baseMad: a.madPct, madPct: b.madPct,
      baselineSamples: a.samplesCount, candidateSamples: b.samplesCount, warn, fail, decision };
  });
  const failures = comparisons.filter(c => ["FAIL", "INCONCLUSIVE"].includes(c.decision));
  const additions = added.map(({ id }) => ({ id, current: after.get(id).value, madPct: after.get(id).madPct, decision: "NEW" }));
  return { comparisons, additions, warnings: comparisons.filter(c => c.decision === "WARN"), failures, passed: !failures.length };
}

// Repeat complete iteration blocks for short operations. Alternate order between pairs.
let sink;
async function sample(spec) {
  const start = performance.now();
  let operations = 0;
  do {
    if (spec.inFlight) {
      for (let i = 0; i < spec.iterations; i += spec.inFlight) sink = await Promise.all(Array.from({ length: spec.inFlight }, spec.fn));
    } else if (spec.async) {
      for (let i = 0; i < spec.iterations; i++) sink = await spec.fn();
    } else {
      for (let i = 0; i < spec.iterations; i++) sink = spec.fn();
    }
    operations += spec.iterations;
  } while (performance.now() - start < 35);
  requireValid(sink !== undefined, spec.id + " missing result");
  return operations * 1000 / (performance.now() - start);
}

function record(spec, samples) {
  const { fn, async, ...metadata } = spec;
  const stats = computeStats(samples);
  return { direction: "higher-is-better", unit: "ops/sec", ...metadata, samples, ...stats, value: stats.median };
}

/**
 * Re-measures blocked rows; `measure` pools the new samples with all earlier ones. Every blocked row gets one round. Further
 * rounds, up to `policy.confirmations` in total, go only to rows that are still INCONCLUSIVE. That decision depends on
 * dispersion alone, never on the measured difference, so repeating it cannot favour a pass. A FAIL is final after its round.
 */
export async function confirmBlockedRows(compare, measure, additionalSamples) {
  const confirmations = [];
  let result = compare();
  let blocked = result.failures;
  for (let round = 1; round <= policy.confirmations && blocked.length > 0; round++) {
    for (const { id, decision } of blocked) {
      confirmations.push({ id, round, reason: decision, additionalSamples });
      await measure(id);
    }
    const measured = new Set(blocked.map(({ id }) => id));
    result = compare();
    blocked = result.failures.filter(({ id, decision }) => measured.has(id) && decision === "INCONCLUSIVE");
  }
  return { confirmations, result };
}

async function main(args) {
  const arg = flag => parseArgValue(args, flag);
  const entry = resolve(arg("--entry") ?? "dist/index.mjs");
  const other = arg("--compare-entry");
  const saved = arg("--compare");
  const count = Number(arg("--samples") ?? 7);
  requireValid(Number.isSafeInteger(count) && count >= MIN_SAMPLES && count <= 1000, "invalid samples");
  requireValid(!(other && saved), "choose one comparison mode");
  const ids = arg("--only")?.split(",");
  const contract = ids ? workloads.filter(w => ids.includes(w.id)) : workloads;
  requireValid(!ids || ids.length === contract.length, "unknown workload");
  const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json")));
  const options = {
    warnRegressionPct: Number(arg("--warn-regression") ?? policy.warn),
    maxRegressionPct: Number(arg("--max-regression") ?? policy.fail),
  };
  const revision = arg("--revision") ?? process.env.PRECISEKIT_REVISION ?? execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  const reports = [];
  for (const path of other ? [resolve(other), entry] : [entry]) {
    const isBase = Boolean(other && reports.length === 0);
    const api = await import(pathToFileURL(path).href);
    const specs = createSpecs(api);
    const expected = isBase ? workloads.filter(w => !isCandidateOnly(w)) : workloads;
    const added = expected.filter(w => w.since !== undefined);
    const operations = added.length > 0 ? await createV140Operations(api) : {};
    for (const workload of added) {
      // Awaiting one Web Crypto call at a time mostly measures how fast the system wakes a pool thread, which varies widely
      // on shared CI machines. Several calls in flight keep the pool busy, so the samples reflect the work itself.
      const inFlight = ["crypto.signJwtHs256", "crypto.verifyJwtHs256"].includes(workload.id) ? 8 : undefined;
      specs.push({ ...workload, fn: operations[workload.id], inFlight });
      requireValid(typeof operations[workload.id] === "function", "missing operation " + workload.id);
    }
    requireValid(new Set(specs.map(s => s.id)).size === specs.length && specs.length === expected.length, "workload inventory");
    const report = {
      schemaVersion: policy.schemaVersion, harnessVersion: HARNESS_VERSION, name: pkg.name,
      version: isBase ? arg("--base-version") ?? pkg.version : pkg.version,
      commit: isBase ? arg("--base-revision") ?? revision : revision,
      artifact: createHash("sha256").update(readFileSync(path)).digest("hex"),
      node: process.version, platform: process.platform, arch: process.arch, cpuModel: os.cpus()[0]?.model,
      mode: other ? "interleaved" : "single", measuredAt: new Date().toISOString(), rows: [],
    };
    reports.push({ report, specs: new Map(specs.map(spec => [spec.id, spec])) });
  }

  const current = reports.at(-1).report;
  const base = saved ? JSON.parse(readFileSync(saved)) : other ? reports[0].report : undefined;
  async function measure(id, confirmation) {
    const measured = isCandidateOnly(workloads.find(w => w.id === id)) ? reports.slice(-1) : reports;
    const pair = measured.map(({ report, specs }) => {
      const spec = specs.get(id);
      requireValid(spec, "missing operation " + id);
      const index = report.rows.findIndex(row => row.id === id);
      return { report, spec, index, samples: confirmation ? [...report.rows[index].samples] : [] };
    });
    if (!confirmation) for (const { spec } of pair) await sample(spec);
    for (let i = 0; i < count; i++) {
      for (const item of pair) item.samples.push(await sample(item.spec));
      pair.reverse();
    }
    for (const { report, spec, index, samples } of pair) {
      const row = record(spec, samples);
      if (confirmation) report.rows[index] = row;
      else report.rows.push(row);
    }
  }
  for (const { id } of contract) await measure(id, false);
  validateReport(current, contract);
  const { confirmations, result } = base
    ? await confirmBlockedRows(() => compareBenchmarkReports(current, base, options, contract), id => measure(id, true), count)
    : { confirmations: [], result: undefined };
  const output = { initialSamples: count, confirmations, base, current, result };
  if (arg("--update-baseline")) writeFileSync(arg("--update-baseline"), JSON.stringify(current, null, 2) + "\n", { flag: "wx" });
  if (arg("--output")) writeFileSync(arg("--output"), JSON.stringify(output, null, 2) + "\n");
  if (args.includes("--json")) console.log(JSON.stringify(output));
  else {
    console.log({ initialSamples: count, confirmations, mode: current.mode, revision, artifact: current.artifact });
    console.table(result ? [...result.comparisons, ...result.additions] : current.rows.map(({ id, value, madPct }) => ({ id, value, madPct })));
  }
  if (result && !result.passed) {
    console.error("Benchmark regression gate failed", result.failures);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error("INVALID benchmark:", error.message);
    process.exitCode = 2;
  });
}
