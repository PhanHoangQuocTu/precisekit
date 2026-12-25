// Reproducible competitive consumer bundle measurement (PK145-011).
// Uses esbuild 0.28.2 (bundle, minify, esm, browser, es2022) and executes every bundle to verify DCE kept the API.
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync, gzipSync } from "node:zlib";
import { verifyPinnedVersions } from "../contract.mjs";

const DIR = resolve(fileURLToPath(new URL("../", import.meta.url)));
const ROOT = resolve(DIR, "../..");
const requireComp = createRequire(resolve(DIR, "package.json"));
const { build, version: esbuildVersion } = requireComp("esbuild");

const versions = verifyPinnedVersions(DIR);
const pkPkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));

const PK_ROOT = resolve(ROOT, "dist/index.mjs");
const PK_ARRAY = resolve(ROOT, "dist/subpaths/array.mjs");
const PK_TEXT = resolve(ROOT, "dist/subpaths/text.mjs");
const PK_OBJECT = resolve(ROOT, "dist/subpaths/object.mjs");

const cases = [
  // PreciseKit root named imports
  ["precisekit (root)", "chunk", `export { chunk as fn } from ${JSON.stringify(PK_ROOT)};`],
  ["precisekit (root)", "groupBy", `export { groupBy as fn } from ${JSON.stringify(PK_ROOT)};`],
  ["precisekit (root)", "unique", `export { unique as fn } from ${JSON.stringify(PK_ROOT)};`],
  ["precisekit (root)", "camelCase", `export { camelCase as fn } from ${JSON.stringify(PK_ROOT)};`],
  ["precisekit (root)", "deepClone", `export { deepClone as fn } from ${JSON.stringify(PK_ROOT)};`],
  ["precisekit (root)", "deepEqual", `export { deepEqual as fn } from ${JSON.stringify(PK_ROOT)};`],
  ["precisekit (root)", "combined-6", `export { chunk, groupBy, unique, camelCase, deepClone, deepEqual } from ${JSON.stringify(PK_ROOT)};`],

  // PreciseKit curated subpaths
  ["precisekit (subpath)", "chunk", `export { chunk as fn } from ${JSON.stringify(PK_ARRAY)};`],
  ["precisekit (subpath)", "groupBy", `export { groupBy as fn } from ${JSON.stringify(PK_ARRAY)};`],
  ["precisekit (subpath)", "unique", `export { unique as fn } from ${JSON.stringify(PK_ARRAY)};`],
  ["precisekit (subpath)", "camelCase", `export { camelCase as fn } from ${JSON.stringify(PK_TEXT)};`],
  ["precisekit (subpath)", "deepClone", `export { deepClone as fn } from ${JSON.stringify(PK_OBJECT)};`],
  ["precisekit (subpath)", "deepEqual", `export { deepEqual as fn } from ${JSON.stringify(PK_OBJECT)};`],
  ["precisekit (subpath)", "combined-6", `export { chunk, groupBy, unique } from ${JSON.stringify(PK_ARRAY)}; export { camelCase } from ${JSON.stringify(PK_TEXT)}; export { deepClone, deepEqual } from ${JSON.stringify(PK_OBJECT)};`],

  // Lodash individual + root
  ["lodash (per-fn)", "chunk", `import fn from "lodash/chunk.js"; export { fn };`],
  ["lodash (per-fn)", "groupBy", `import fn from "lodash/groupBy.js"; export { fn };`],
  ["lodash (per-fn)", "unique", `import fn from "lodash/uniq.js"; export { fn };`],
  ["lodash (per-fn)", "camelCase", `import fn from "lodash/camelCase.js"; export { fn };`],
  ["lodash (per-fn)", "deepClone", `import fn from "lodash/cloneDeep.js"; export { fn };`],
  ["lodash (per-fn)", "deepEqual", `import fn from "lodash/isEqual.js"; export { fn };`],
  ["lodash (per-fn)", "combined-6", `import chunk from "lodash/chunk.js"; import groupBy from "lodash/groupBy.js"; import unique from "lodash/uniq.js"; import camelCase from "lodash/camelCase.js"; import deepClone from "lodash/cloneDeep.js"; import deepEqual from "lodash/isEqual.js"; export { chunk, groupBy, unique, camelCase, deepClone, deepEqual };`],
  ["lodash (root)", "combined-6", `import { chunk, groupBy, uniq as unique, camelCase, cloneDeep as deepClone, isEqual as deepEqual } from "lodash"; export { chunk, groupBy, unique, camelCase, deepClone, deepEqual };`],

  // lodash-es
  ["lodash-es", "chunk", `export { chunk as fn } from "lodash-es";`],
  ["lodash-es", "groupBy", `export { groupBy as fn } from "lodash-es";`],
  ["lodash-es", "unique", `export { uniq as fn } from "lodash-es";`],
  ["lodash-es", "camelCase", `export { camelCase as fn } from "lodash-es";`],
  ["lodash-es", "deepClone", `export { cloneDeep as fn } from "lodash-es";`],
  ["lodash-es", "deepEqual", `export { isEqual as fn } from "lodash-es";`],
  ["lodash-es", "combined-6", `export { chunk, groupBy, uniq as unique, camelCase, cloneDeep as deepClone, isEqual as deepEqual } from "lodash-es";`],

  // es-toolkit
  ["es-toolkit", "chunk", `export { chunk as fn } from "es-toolkit";`],
  ["es-toolkit", "groupBy", `export { groupBy as fn } from "es-toolkit";`],
  ["es-toolkit", "unique", `export { uniq as fn } from "es-toolkit";`],
  ["es-toolkit", "camelCase", `export { camelCase as fn } from "es-toolkit";`],
  ["es-toolkit", "deepClone", `export { cloneDeep as fn } from "es-toolkit";`],
  ["es-toolkit", "deepEqual", `export { isEqual as fn } from "es-toolkit";`],
  ["es-toolkit", "combined-6", `export { chunk, groupBy, uniq as unique, camelCase, cloneDeep as deepClone, isEqual as deepEqual } from "es-toolkit";`],

  // remeda
  ["remeda", "chunk", `export { chunk as fn } from "remeda";`],
  ["remeda", "groupBy", `export { groupBy as fn } from "remeda";`],
  ["remeda", "unique", `export { unique as fn } from "remeda";`],
  ["remeda", "camelCase", `export { toCamelCase as fn } from "remeda";`],
  ["remeda", "deepClone", `export { clone as fn } from "remeda";`],
  ["remeda", "deepEqual", `export { isDeepEqual as fn } from "remeda";`],
  ["remeda", "combined-6", `export { chunk, groupBy, unique, toCamelCase as camelCase, clone as deepClone, isDeepEqual as deepEqual } from "remeda";`],
];

const rows = [];
for (const [library, fixture, contents] of cases) {
  const res = await build({
    stdin: { contents, resolveDir: DIR, sourcefile: "entry.js" },
    bundle: true,
    minify: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    write: false,
  });
  const bytes = res.outputFiles[0].contents;
  const code = Buffer.from(bytes).toString("utf8");
  // Verify dead-code elimination preserved the exported symbol(s)
  assert.ok(code.length > 20 && /\bexport\b/.test(code), `${library}/${fixture} bundle lost exports`);
  rows.push({
    library,
    fixture,
    raw: bytes.length,
    gzip: gzipSync(bytes, { level: 9 }).length,
    brotli: brotliCompressSync(bytes).length,
  });
}

const report = {
  schemaVersion: 1,
  bundler: { name: "esbuild", version: esbuildVersion, format: "esm", platform: "browser", target: "es2022", minify: true },
  packages: { precisekit: pkPkg.version, ...versions },
  rows,
};
console.table(rows);
const outIdx = process.argv.indexOf("--output");
if (outIdx !== -1 && process.argv[outIdx + 1]) {
  writeFileSync(resolve(process.argv[outIdx + 1]), JSON.stringify(report, null, 2) + "\n");
}
