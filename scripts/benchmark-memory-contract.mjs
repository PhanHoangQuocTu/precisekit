import assert from "node:assert/strict";

export const metrics = ["ms", "heapDelta", "retained", "external", "arrayBuffers", "rss", "peakRss"];
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

export function summarize(samples) {
  assert.equal(samples.length, 5);
  return Object.fromEntries(metrics.map(key => {
    const values = samples.map(sample => sample[key]);
    assert.ok(values.every(Number.isFinite), key);
    if (["ms", "rss", "peakRss"].includes(key)) assert.ok(values.every(v => v > 0), key);
    const value = median(values);
    return [key, { value, mad: median(values.map(v => Math.abs(v - value))) }];
  }));
}

export function compare(base, current, ids) {
  assert.ok(base?.artifact && current?.artifact && base.environment?.node && base.environment.gc);
  assert.deepEqual(base.environment, current.environment);
  for (const report of [base, current]) assert.deepEqual(Object.keys(report.rows), ids);
  return ids.map(id => {
    const a = summarize(base.rows[id]);
    const b = summarize(current.rows[id]);
    const delta = b.retained.value - a.retained.value;
    // Diagnostic only. Require a large absolute signal well outside both observed dispersions.
    const investigate = delta > Math.max(1048576, Math.abs(a.retained.value) * 0.3, 6 * (a.retained.mad + b.retained.mad));
    return { id, ms: b.ms.value, retained: b.retained.value, delta, investigate };
  });
}
