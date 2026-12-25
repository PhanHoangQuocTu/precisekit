import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { REQUIRED_MEMORY_WORKLOADS, compare, summarize, validateMemoryReport } from "./benchmark-memory-contract.mjs";

const makeReport = (rows, overrides = {}) => ({
  artifact: "a".repeat(64),
  environment: { node: process.version, arch: process.arch, platform: process.platform, gc: true },
  rows,
  ...overrides,
});

const validSample = (retained = 0) => ({
  ms: 1.5,
  heapDelta: 1024,
  retained,
  external: 100,
  arrayBuffers: 0,
  rss: 50_000_000,
  peakRss: 55_000_000,
});

test("retained allocation in a disposable process triggers investigation", () => {
  const run = spawnSync(process.execPath, ["--expose-gc", "-e", `
    global.gc();
    const before = process.memoryUsage().heapUsed;
    globalThis.retained = Array(500000).fill(42);
    global.gc();
    console.log(process.memoryUsage().heapUsed - before);
  `], { encoding: "utf8" });
  assert.equal(run.status, 0);
  const base = makeReport({ test: Array(5).fill(validSample(0)) });
  const leaked = makeReport({ test: Array(5).fill(validSample(Number(run.stdout))) });
  const clean = makeReport({ test: Array(5).fill(validSample(100)) });

  assert.equal(compare(base, leaked, ["test"])[0].investigate, true);
  assert.equal(compare(base, clean, ["test"])[0].investigate, false);
});

test("memory contract rejects missing workloads, duplicates, bad environment, missing GC, and invalid metrics", () => {
  const base = makeReport({ test: Array(5).fill(validSample(0)) });

  assert.throws(() => compare(base, makeReport({ test: Array(5).fill(validSample(0)) }, { environment: { node: process.version, arch: "arm64", platform: process.platform, gc: true } }), ["test"]));
  assert.throws(() => compare(base, makeReport({ test: Array(5).fill(validSample(0)) }, { environment: { node: process.version, gc: false } }), ["test"]));
  assert.throws(() => compare(base, makeReport({ test: Array(5).fill(validSample(0)) }, { artifact: "" }), ["test"]));
  assert.throws(() => compare(base, base, ["missing"]));
  assert.throws(() => compare(undefined, base, ["test"]));
  assert.throws(() => validateMemoryReport(makeReport({ test: Array(5).fill(validSample(0)) }, { workloadIds: ["test", "test"] }), ["test"]));
  assert.throws(() => validateMemoryReport(base, REQUIRED_MEMORY_WORKLOADS));
  assert.throws(() => summarize([]));
  assert.throws(() => summarize(Array(4).fill(validSample(0))));
  assert.throws(() => summarize(Array(5).fill({ ...validSample(0), retained: Number.NaN })));
  assert.throws(() => summarize(Array(5).fill({ ...validSample(0), ms: 0 })));
  assert.throws(() => summarize(Array(5).fill({ ...validSample(0), peakRss: -1 })));
});

test("isolated worker-one executes a single workload and rejects unknown IDs", () => {
  const ok = spawnSync(process.execPath, ["--expose-gc", "scripts/benchmark-memory.mjs", "--worker-one", "dist/index.mjs", "array.chunk"], {
    encoding: "utf8",
  });
  assert.equal(ok.status, 0, ok.stderr);
  const parsed = JSON.parse(ok.stdout);
  assert.equal(parsed.id, "array.chunk");
  assert.equal(parsed.samples.length, 5);
  assert.ok(parsed.processOverhead.startupPeakRss > 0);
  summarize(parsed.samples);

  const bad = spawnSync(process.execPath, ["--expose-gc", "scripts/benchmark-memory.mjs", "--worker-one", "dist/index.mjs", "unknown.id"], {
    encoding: "utf8",
  });
  assert.notEqual(bad.status, 0);
});
