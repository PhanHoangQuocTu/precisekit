import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { createCompetitiveWorkloads, deepValuesEqual, verifyEquivalence, verifyPinnedVersions } from "../contract.mjs";

test("deepValuesEqual distinguishes NaN, -0, sparse holes, undefined, and null prototypes", () => {
  assert.equal(deepValuesEqual(NaN, NaN), true);
  assert.equal(deepValuesEqual(-0, 0), false);
  assert.equal(deepValuesEqual({ a: undefined }, {}), false);
  const nullProto = Object.assign(Object.create(null), { a: [1] });
  assert.equal(deepValuesEqual(nullProto, { a: [1] }), false);
  assert.equal(deepValuesEqual(nullProto, { a: [1] }, { ignoreNullPrototype: true }), true);
});

test("verifyEquivalence classifies semantic mismatches and missing comparators accurately", () => {
  const workloads = createCompetitiveWorkloads();
  const unicode = workloads.find((w) => w.id === "camelCase.unicode");
  const status = verifyEquivalence(unicode, {
    precisekit: "crèmeBrûléeDéjàVu",
    lodash: "cremeBruleeDejaVu",
    missingLib: undefined,
  });
  assert.equal(status.precisekit, "EQUIVALENT");
  assert.equal(status.lodash, "NON_EQUIVALENT");
  assert.equal(status.missingLib, "MISSING");
});

test("verifyPinnedVersions rejects unpinned or missing competitor installations", () => {
  const tmp = mkdtempSync(resolve(tmpdir(), "pk-comp-neg-"));
  try {
    writeFileSync(resolve(tmp, "package.json"), JSON.stringify({ private: true, dependencies: { lodash: "4.17.21" } }));
    assert.throws(() => verifyPinnedVersions(tmp), /must pin lodash@4\.18\.1/);

    writeFileSync(resolve(tmp, "package.json"), JSON.stringify({
      private: false,
      dependencies: { lodash: "4.18.1", "lodash-es": "4.18.1", "es-toolkit": "1.54.0", remeda: "2.62.4", esbuild: "0.28.2" },
    }));
    assert.throws(() => verifyPinnedVersions(tmp), /must be private/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
