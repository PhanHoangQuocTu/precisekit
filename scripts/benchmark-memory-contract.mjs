import assert from "node:assert/strict";

export const metrics = ["ms", "heapDelta", "retained", "external", "arrayBuffers", "rss", "peakRss"];

/** Authoritative isolated memory workloads (independent of candidate report output). */
export const REQUIRED_MEMORY_WORKLOADS = [
  "csv.parse.tinyAscii",
  "csv.parse.largeAscii",
  "csv.parse.largeUnicode",
  "csv.parse.manySmall",
  "csv.stringify.objects1000",
  "csv.stringify.nearLimit",
  "utf8.longAscii",
  "array.chunk",
  "array.groupBy",
  "array.unique",
  "text.camelCase",
  "object.deepClone",
  "object.deepEqual",
  "text.countWords.ja",
  "text.countWords.th",
  "date.cron.fold",
  "money.parseMax",
  "money.netPresentValue.13",
  "async.cancel",
];

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
};

export function summarize(samples) {
  assert.ok(Array.isArray(samples) && samples.length === 5, "Expected exactly 5 memory samples");
  return Object.fromEntries(metrics.map((key) => {
    const values = samples.map((sample) => sample?.[key]);
    assert.ok(values.every((v) => typeof v === "number" && Number.isFinite(v)), `Non-finite metric ${key}`);
    if (["ms", "rss", "peakRss"].includes(key)) {
      assert.ok(values.every((v) => v > 0), `Metric ${key} must be positive`);
    }
    const value = median(values);
    return [key, { value, mad: median(values.map((v) => Math.abs(v - value))) }];
  }));
}

export function validateMemoryReport(report, requiredIds = REQUIRED_MEMORY_WORKLOADS) {
  assert.ok(report && typeof report === "object", "Memory report must be an object");
  assert.ok(typeof report.artifact === "string" && report.artifact.length > 0, "Memory report requires artifact identity");
  assert.ok(report.environment && typeof report.environment === "object", "Memory report requires environment metadata");
  assert.ok(typeof report.environment.node === "string" && report.environment.node.length > 0, "Memory report requires Node version");
  assert.equal(report.environment.gc, true, "Memory report requires explicit --expose-gc metadata");
  assert.ok(report.rows && typeof report.rows === "object" && !Array.isArray(report.rows), "Memory report requires rows object");
  if (Array.isArray(report.workloadIds)) {
    assert.equal(new Set(report.workloadIds).size, report.workloadIds.length, "Duplicate memory workload ID detected");
  }
  for (const id of requiredIds) {
    assert.ok(Object.prototype.hasOwnProperty.call(report.rows, id), `Missing required memory workload: ${id}`);
    summarize(report.rows[id]);
  }
}

export function compare(base, current, ids = REQUIRED_MEMORY_WORKLOADS) {
  validateMemoryReport(base, ids);
  validateMemoryReport(current, ids);
  assert.deepEqual(base.environment, current.environment, "Memory benchmark environment mismatch");
  for (const report of [base, current]) {
    assert.deepEqual(Object.keys(report.rows).sort(), [...ids].sort(), "Memory report workload keys must match contract");
  }
  return ids.map((id) => {
    const a = summarize(base.rows[id]);
    const b = summarize(current.rows[id]);
    const delta = b.retained.value - a.retained.value;
    // Diagnostic signal: require >= 1 MiB absolute growth and > 30% relative / 6x combined MAD.
    const investigate = delta > Math.max(1_048_576, Math.abs(a.retained.value) * 0.3, 6 * (a.retained.mad + b.retained.mad));
    return {
      id,
      ms: b.ms.value,
      heapDelta: b.heapDelta.value,
      retained: b.retained.value,
      delta,
      peakRss: b.peakRss.value,
      madRetained: b.retained.mad,
      investigate,
      classification: "informational",
    };
  });
}
