import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { compare, summarize } from "./benchmark-memory-contract.mjs";

test("retained allocation in a disposable process triggers investigation", () => {
  const run = spawnSync(process.execPath, ["--expose-gc", "-e", `
    global.gc();
    const before = process.memoryUsage().heapUsed;
    globalThis.retained = Array(500000).fill(42);
    global.gc();
    console.log(process.memoryUsage().heapUsed - before);
  `], { encoding: "utf8" });
  assert.equal(run.status, 0);
  const fixture = retained => ({ artifact: "fixture", environment: { node: process.version, gc: true },
    rows: { test: Array(5).fill({ ms: 1, retained, rss: 10, peakRss: 20, external: 0, arrayBuffers: 0, heapDelta: 0 }) } });
  const base = fixture(0);
  assert.equal(compare(base, fixture(Number(run.stdout)), ["test"])[0].investigate, true);
  assert.equal(compare(base, fixture(100), ["test"])[0].investigate, false);
  assert.throws(() => compare(base, { ...base, environment: {} }, ["test"]));
  assert.throws(() => compare(base, base, ["missing"]));
  assert.throws(() => compare(undefined, base, ["test"]));
  assert.throws(() => summarize([]));
  assert.throws(() => summarize(fixture(NaN).rows.test));
});
