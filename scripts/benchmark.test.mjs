import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import {
  compareBenchmarkReports,
  computeStats,
  confirmBlockedRows,
  HARNESS_VERSION,
} from "./benchmark.mjs";

import { baseline, isCandidateOnly, policy, workloads } from "./benchmark-contract.mjs";
import { createV140Operations } from "./benchmark-v140.mjs";

const latency = { ...workloads[0], id: "lat.op", direction: "lower-is-better", unit: "us/op" };

function makeRow(overrides = {}) {
  const spec = overrides.id === latency.id ? latency : workloads.find(w => w.id === (overrides.id ?? "math.summary")) ?? workloads[0];
  const value = overrides.value ?? 100;
  const samples = Array(5).fill(value);
  return { ...spec, samples, ...computeStats([100, 100, 100, 100, 100]), median: value, value, ...overrides };
}

function makeReport(rows) {
  return {
    harnessVersion: HARNESS_VERSION, schemaVersion: 1, name: "@fatdevcon/precisekit",
    version: baseline.version, commit: baseline.commit, artifact: "b".repeat(64), mode: "interleaved",
    node: process.version, platform: process.platform, arch: process.arch, cpuModel: "fixture",
    rows: rows[0]?.id === latency.id ? rows : [...rows, ...workloads
      .filter(w => w.id !== "math.summary" && !rows.some(row => row.id === w.id)).map(makeRow)],
  };
}

test("mandatory metadata is authoritative on both sides", () => {
  const valid = makeReport([makeRow()]);
  for (const change of [{ required: false }, { required: "true" }, { category: "control" }, { category: "invalid" },
    { direction: "lower-is-better" }, { name: "different" }, { iterations: 0 }, { unit: "ms" },
    { median: 0 }, { mad: -1 }, { madPct: NaN }, { madPct: Infinity }, { madPct: 70 }]) {
    const candidate = makeReport([makeRow({ value: 50, ...change })]);
    assert.throws(() => compareBenchmarkReports(candidate, valid), /INVALID/);
    assert.throws(() => compareBenchmarkReports(candidate, candidate), /INVALID/);
  }
  for (const change of [{ rows: [] }, { rows: valid.rows.slice(1) }, { node: undefined }, { schemaVersion: 0 },
    { harnessVersion: 0 }, { mode: "single" }, { arch: "other" }, { version: "" }, { commit: "" }, { cpuModel: "" }]) {
    assert.throws(() => compareBenchmarkReports({ ...valid, ...change }, valid), /INVALID/);
  }
});

function noisy(mad, extra = []) {
  const samples = [100 - mad, 100 - mad, 100, 100 + mad, 100 + mad, ...extra];
  return makeReport([makeRow({ ...computeStats(samples), samples })]);
}

test("both dispersions block above 15 percent, including after pooled confirmation", () => {
  for (const [a, b] of [[1, 1], [1, 14], [1, 15], [1, 16], [20, 1], [20, 20], [70, 70]]) {
    const result = compareBenchmarkReports(noisy(b), noisy(a));
    assert.equal(result.comparisons[0].decision, Math.max(a, b) > 15 ? "INCONCLUSIVE" : "PASS");
    assert.equal(result.passed, Math.max(a, b) <= 15);
  }
  assert.equal(compareBenchmarkReports(noisy(70, [30, 30, 100, 170, 170]), noisy(1)).passed, false);
  assert.equal(compareBenchmarkReports(noisy(70, Array(5).fill(100)), noisy(1)).passed, true);
  assert.equal(compareBenchmarkReports(makeReport([makeRow({ value: 50 })]), noisy(20)).comparisons[0].decision, "INCONCLUSIVE");
});

const simulateRounds = async (rounds) => {
  let round = 0;
  const base = makeReport([makeRow({ value: 100 })]);
  const measured = [];
  const outcome = await confirmBlockedRows(
    () => compareBenchmarkReports(makeReport([makeRow(rounds[Math.min(round, rounds.length - 1)])]), base),
    async (id) => { measured.push(id); round++; },
    7,
  );
  return { ...outcome, measured };
};
const NOISY = [30, 30, 100, 170, 170];
const noisyRow = { ...computeStats(NOISY), samples: NOISY };

test("noise that settles within the bounded rounds passes, and every round is recorded", async () => {
  const { result, confirmations } = await simulateRounds([noisyRow, noisyRow, { value: 100 }]);
  assert.equal(result.passed, true);
  assert.deepEqual(confirmations.map(({ round, reason, additionalSamples }) => [round, reason, additionalSamples]),
    [[1, "INCONCLUSIVE", 7], [2, "INCONCLUSIVE", 7]]);
});

test("persistent noise still blocks after the last round", async () => {
  const { result, measured } = await simulateRounds([noisyRow]);
  assert.equal(result.passed, false);
  assert.deepEqual(result.failures.map((row) => row.decision), ["INCONCLUSIVE"]);
  assert.equal(measured.length, policy.confirmations);
});

test("a regression is final after one round, also when noise hid it at first", async () => {
  const slow = await simulateRounds([{ value: 70 }, { value: 70 }, { value: 100 }]);
  assert.deepEqual(slow.result.failures.map((row) => row.decision), ["FAIL"]);
  assert.equal(slow.measured.length, 1);
  const hidden = await simulateRounds([noisyRow, noisyRow, { value: 70 }, { value: 100 }]);
  assert.deepEqual(hidden.result.failures.map((row) => row.decision), ["FAIL"]);
  assert.equal(hidden.measured.length, 2);
  const clean = await simulateRounds([{ value: 100 }]);
  assert.equal(clean.measured.length, 0);
});

test("threshold boundaries: baseline 100 -> 90 WARN, 80 exact boundary WARN (no block), 79 FAIL, 110 PASS", () => {
  const baseline = makeReport([makeRow({ value: 100 })]);

  const at90 = compareBenchmarkReports(makeReport([makeRow({ value: 90 })]), baseline, {
    warnRegressionPct: 10,
    maxRegressionPct: 20,
  });
  assert.equal(at90.passed, true);
  assert.equal(at90.comparisons[0].decision, "WARN");
  assert.equal(at90.warnings.length, 1);

  const at80 = compareBenchmarkReports(makeReport([makeRow({ value: 80 })]), baseline, {
    warnRegressionPct: 10,
    maxRegressionPct: 20,
  });
  assert.equal(at80.passed, true);
  assert.equal(at80.comparisons[0].decision, "WARN");
  assert.equal(at80.failures.length, 0);

  const at79 = compareBenchmarkReports(makeReport([makeRow({ value: 79 })]), baseline, {
    warnRegressionPct: 10,
    maxRegressionPct: 20,
  });
  assert.equal(at79.passed, false);
  assert.equal(at79.comparisons[0].decision, "FAIL");
  assert.equal(at79.failures.length, 1);

  const at110 = compareBenchmarkReports(makeReport([makeRow({ value: 110 })]), baseline, {
    warnRegressionPct: 10,
    maxRegressionPct: 20,
  });
  assert.equal(at110.passed, true);
  assert.equal(at110.comparisons[0].decision, "PASS");
  assert.equal(at110.warnings.length, 0);
});

test("latency direction (lower-is-better) detects slowdowns correctly", () => {
  const baseline = makeReport([makeRow({ id: "lat.op", direction: "lower-is-better", unit: "us/op", value: 100 })]);
  // 125 us/op is 25% slower -> FAIL
  const slow = compareBenchmarkReports(
    makeReport([makeRow({ id: "lat.op", direction: "lower-is-better", unit: "us/op", value: 125 })]),
    baseline, {}, [latency],
  );
  assert.equal(slow.passed, false);
  assert.equal(slow.comparisons[0].decision, "FAIL");

  // 80 us/op is 20% faster -> PASS
  const fast = compareBenchmarkReports(
    makeReport([makeRow({ id: "lat.op", direction: "lower-is-better", unit: "us/op", value: 80 })]),
    baseline, {}, [latency],
  );
  assert.equal(fast.passed, true);
  assert.equal(fast.comparisons[0].decision, "PASS");
});

test("control-only slowdown never fails PreciseKit gate", () => {
  const baseline = makeReport([
    makeRow({ id: "math.summary", category: "precisekit", required: true, value: 100 }),
    makeRow({ id: "control.decimaljs.add", category: "control", required: false, value: 100 }),
  ]);
  const candidate = makeReport([
    makeRow({ id: "math.summary", category: "precisekit", required: true, value: 102 }),
    makeRow({ id: "control.decimaljs.add", category: "control", required: false, value: 20 }),
  ]);
  const res = compareBenchmarkReports(candidate, baseline);
  assert.equal(res.passed, true);
  assert.equal(res.comparisons.find(row => row.id === "control.decimaljs.add").decision, "CONTROL");
});

test("workloads newer than the baseline are measured but cannot hide an existing one", async () => {
  // A future release keeps this independent of the baseline that is reviewed at the moment.
  const contract = workloads.map(workload => workload.since ? { ...workload, since: "9.0.0" } : workload);
  const added = contract.filter(workload => isCandidateOnly(workload));
  assert.ok(added.length > 0);
  const compare = (current, base) => compareBenchmarkReports(current, base, {}, contract);
  const report = makeReport([makeRow()]);
  const full = { ...report, rows: report.rows.map(row => row.since ? { ...row, since: "9.0.0" } : row) };
  const base = { ...full, rows: full.rows.filter(row => !added.some(({ id }) => id === row.id)) };
  const result = compare(full, base);
  assert.equal(result.passed, true);
  assert.deepEqual(result.additions.map(({ id, decision }) => [id, decision]), added.map(({ id }) => [id, "NEW"]));
  assert.equal(result.comparisons.length + added.length, workloads.length);

  // A new workload still needs a valid row, and an existing one is still required on both sides.
  const without = (report, id) => ({ ...report, rows: report.rows.filter(row => row.id !== id) });
  for (const { id } of added) assert.throws(() => compare(without(full, id), base), /Missing required benchmark row/);
  for (const { id } of contract.filter(workload => !isCandidateOnly(workload))) {
    assert.throws(() => compare(full, without(base, id)), /Missing required benchmark row/);
    assert.throws(() => compare(without(full, id), base), /Missing required benchmark row/);
  }
  const relabelled = { ...full, rows: full.rows.map(row => row.id === "math.summary" ? { ...row, since: "9.0.0" } : row) };
  assert.equal(compare(relabelled, base).comparisons[0].id, "math.summary");

  // The status ends when the baseline release contains the workload.
  for (const workload of added) assert.equal(isCandidateOnly(workload, workload.since), false);
  assert.equal(isCandidateOnly({ since: "1.4.0" }, "1.3.99"), true);
  assert.equal(isCandidateOnly(workloads[0]), false);

  const operations = await createV140Operations(await import("../dist/index.mjs"));
  assert.deepEqual(Object.keys(operations).sort(), added.map(({ id }) => id).sort());
  for (const [id, run] of Object.entries(operations)) assert.notEqual(await run(), undefined, id);
  assert.equal(operations["crypto.base58.oversized"](), "ERR_OUT_OF_RANGE");
  assert.equal((await operations["crypto.verifyJwtHs256"]()).valid, true);
});

test("noisy outlier handling via median + MAD ignores a single spike", () => {
  const stats = computeStats([100, 101, 99, 100, 5000]);
  assert.equal(stats.median, 100);
  assert.equal(stats.mad, 1);
  assert.equal(stats.madPct, 1);
});

test("rejects missing required rows, duplicate IDs, invalid values, workload mismatch, and bad thresholds", () => {
  const valid = makeReport([makeRow()]);
  assert.throws(
    () => compareBenchmarkReports(makeReport([makeRow({ id: "other.id" })]), valid),
    /Missing required benchmark row/,
  );
  assert.throws(
    () => compareBenchmarkReports(makeReport([makeRow(), makeRow()]), valid),
    /duplicate benchmark id/,
  );
  assert.throws(
    () => compareBenchmarkReports(makeReport([makeRow({ value: 0 })]), valid),
    /positive finite/,
  );
  assert.throws(
    () => compareBenchmarkReports(makeReport([makeRow({ value: Number.NaN })]), valid),
    /positive finite/,
  );
  assert.throws(
    () => compareBenchmarkReports(makeReport([makeRow({ value: Number.POSITIVE_INFINITY })]), valid),
    /positive finite/,
  );
  assert.throws(
    () => compareBenchmarkReports(makeReport([makeRow({ samplesCount: 3 })]), valid),
    /at least 5 samples/,
  );
  assert.throws(
    () => compareBenchmarkReports(makeReport([makeRow({ unit: "us/op" })]), valid),
    /Incompatible workload/,
  );
  assert.throws(
    () => compareBenchmarkReports(valid, valid, { warnRegressionPct: 25, maxRegressionPct: 20 }),
    /cannot exceed/,
  );
  assert.throws(
    () => compareBenchmarkReports(valid, valid, { maxRegressionPct: -5 }),
    /Invalid maxRegressionPct/,
  );
});

test("end-to-end CLI negative tests: invalid JSON, missing baseline, and artificial slowdown exit non-zero", () => {
  const tmp = mkdtempSync(resolve(tmpdir(), "precisekit-bench-test-"));
  try {
    // 1. Missing baseline
    const missing = spawnSync(
      process.execPath,
      ["scripts/benchmark.mjs", "--compare", resolve(tmp, "nope.json"), "--only", "math.summary"],
      { encoding: "utf8" },
    );
    assert.notEqual(missing.status, 0);

    // 2. Malformed JSON baseline
    const badJson = resolve(tmp, "bad.json");
    writeFileSync(badJson, "{not-valid-json", "utf8");
    const badRun = spawnSync(
      process.execPath,
      ["scripts/benchmark.mjs", "--compare", badJson, "--only", "math.summary"],
      { encoding: "utf8" },
    );
    assert.notEqual(badRun.status, 0);

    // 3. Artificial slowdown on a temporary wrapper around dist/index.mjs
    const baselinePath = resolve(tmp, "fast-baseline.json");
    const genFast = spawnSync(
      process.execPath,
      [
        "scripts/benchmark.mjs",
        "--only",
        "math.summary",
        "--update-baseline",
        baselinePath,
      ],
      { encoding: "utf8" },
    );
    assert.equal(genFast.status, 0, genFast.stderr);
    const fixture = JSON.parse(readFileSync(baselinePath));
    writeFileSync(baselinePath, JSON.stringify({ ...fixture, ...baseline }));

    const slowEntry = resolve(tmp, "slow-entry.mjs");
    const distUrl = new URL("../dist/index.mjs", import.meta.url).href;
    writeFileSync(
      slowEntry,
      `export * from ${JSON.stringify(distUrl)};
import { summary as realSummary } from ${JSON.stringify(distUrl)};
export function summary(a, b) {
  let out = 0;
  for (let i = 0; i < 8; i++) out = realSummary(a, b);
  return out;
}
`,
      "utf8",
    );

    const slowRun = spawnSync(
      process.execPath,
      [
        "scripts/benchmark.mjs",
        "--entry",
        slowEntry,
        "--only",
        "math.summary",
        "--compare",
        baselinePath,
        "--warn-regression",
        "10",
        "--max-regression",
        "20",
      ],
      { encoding: "utf8" },
    );
    assert.notEqual(slowRun.status, 0, "Expected artificial slowdown to fail benchmark gate");
    assert.match(slowRun.stderr, /Benchmark regression gate failed/);

    // 4. Interleaved A/B mode (--compare-entry) also blocks artificial slowdown with zero baseline file
    const interleavedSlow = spawnSync(
      process.execPath,
      [
        "scripts/benchmark.mjs",
        "--base-version", baseline.version, "--base-revision", baseline.commit,
        "--compare-entry",
        resolve("dist/index.mjs"),
        "--entry",
        slowEntry,
        "--only",
        "math.summary",
        "--warn-regression",
        "10",
        "--max-regression",
        "20",
      ],
      { encoding: "utf8" },
    );
    assert.notEqual(interleavedSlow.status, 0, "Expected interleaved A/B mode to fail on artificial slowdown");
    assert.match(interleavedSlow.stderr, /Benchmark regression gate failed/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("reject a plausible but unrelated release SHA", () => {
  const valid = makeReport([makeRow()]);
  assert.throws(() => compareBenchmarkReports(valid, { ...valid, commit: "d".repeat(40) }), /unexpected release baseline/);
});
