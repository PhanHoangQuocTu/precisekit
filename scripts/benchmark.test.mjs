import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import {
  compareBenchmarkReports,
  computeStats,
  HARNESS_VERSION,
} from "./benchmark.mjs";

function makeRow(overrides = {}) {
  return {
    id: "math.summary",
    name: "summary",
    category: "precisekit",
    required: true,
    direction: "higher-is-better",
    unit: "ops/sec",
    iterations: 1000,
    samplesCount: 5,
    value: 100,
    madPct: 1.5,
    ...overrides,
  };
}

function makeReport(rows) {
  return {
    harnessVersion: HARNESS_VERSION,
    version: "1.3.4",
    rows,
  };
}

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
    baseline,
  );
  assert.equal(slow.passed, false);
  assert.equal(slow.comparisons[0].decision, "FAIL");

  // 80 us/op is 20% faster -> PASS
  const fast = compareBenchmarkReports(
    makeReport([makeRow({ id: "lat.op", direction: "lower-is-better", unit: "us/op", value: 80 })]),
    baseline,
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
  assert.equal(res.comparisons[1].decision, "CONTROL");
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
