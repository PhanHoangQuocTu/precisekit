import assert from "node:assert/strict";
import { test } from "node:test";
import { releaseState, waitUntilPublished } from "./verify-published.mjs";

const name = "@fatdevcon/precisekit";
const live = (extra = {}, tags = { latest: "1.2.3" }) => ({
  name, "dist-tags": tags, versions: { "1.2.3": { dist: { attestations: { provenance: {} } }, ...extra } },
});
const reply = (status, metadata) => ({ status, json: async () => metadata });

test("waits through 404, network errors and a stale dist-tag", async () => {
  const replies = [
    () => reply(404), () => { throw new Error("network unavailable"); },
    () => reply(200, { name, versions: {}, "dist-tags": { latest: "1.2.2" } }),
    () => reply(200, live({}, { latest: "1.2.2" })), () => reply(200, live()),
  ];
  const waits = [];
  const attempts = await waitUntilPublished(name, "1.2.3", "latest", {
    delayMs: 7, sleep: async ms => { waits.push(ms); },
    fetchMetadata: async (url, options) => {
      assert.equal(url, "https://registry.npmjs.org/%40fatdevcon%2Fprecisekit");
      assert.equal(options.redirect, "error");
      return replies.shift()();
    },
  });
  assert.equal(attempts, 5);
  assert.deepEqual(waits, [7, 7, 7, 7]);
});

test("gives up with a clear message and never suggests publishing again", async () => {
  let calls = 0;
  await assert.rejects(waitUntilPublished(name, "1.2.3", "latest", {
    attempts: 3, sleep: async () => {}, fetchMetadata: async () => { calls++; return reply(404); },
  }), /not visible as "latest" after 3 checks \(last: HTTP 404\).*never publish this version again/);
  assert.equal(calls, 3);
});

test("fails at once when the live release is wrong", async () => {
  assert.equal(releaseState(live(), "1.2.3", "latest"), "published");
  assert.equal(releaseState(live(), "1.2.3", "next"), "pending");
  assert.throws(() => releaseState(live({ dist: {} }), "1.2.3", "latest"), /provenance/);
  assert.throws(() => releaseState(live({ dependencies: { left: "1" } }), "1.2.3", "latest"), /runtime dependencies/);
  let calls = 0;
  await assert.rejects(waitUntilPublished(name, "1.2.3", "latest", {
    sleep: async () => {}, fetchMetadata: async () => { calls++; return reply(200, live({ dist: {} })); },
  }), /provenance/);
  assert.equal(calls, 1);
});
