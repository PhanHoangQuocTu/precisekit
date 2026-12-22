// SemVer public API surface guard.
// Captures and verifies every runtime export (root + all curated subpaths), every PreciseKitErrorCode,
// and every exported TypeScript type/interface name from built `dist/` artifacts.
//
// Usage:
//   node scripts/verify-api-surface.mjs          # fail on any drift from api-surface.json
//   node scripts/verify-api-surface.mjs --update # intentionally update api-surface.json after review
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";

const rootUrl = new URL("../", import.meta.url);
const snapshotUrl = new URL("../api-surface.json", import.meta.url);

function exportKind(value) {
  if (typeof value === "function") {
    return /^\s*class\b/.test(Function.prototype.toString.call(value)) ? "class" : "function";
  }
  return typeof value;
}

function summarizeModule(mod) {
  const entries = {};
  for (const key of Object.keys(mod).filter((k) => k !== "default").sort()) {
    entries[key] = exportKind(mod[key]);
  }
  return entries;
}

function extractExportedTypes(dtsText) {
  const names = new Set();
  // Match `export { type Foo, Bar as Baz }` or `export type { Foo, Bar }`
  for (const match of dtsText.matchAll(/^export\s+(type\s+)?\{([^}]+)\}/gm)) {
    const isTypeExport = Boolean(match[1]);
    for (const part of match[2].split(",")) {
      const cleaned = part.trim();
      if (!cleaned) continue;
      if (isTypeExport || cleaned.startsWith("type ")) {
        const body = cleaned.replace(/^type\s+/, "");
        const alias = body.split(/\s+as\s+/).pop().trim();
        if (alias) names.add(alias);
      }
    }
  }
  for (const match of dtsText.matchAll(/^export\s+(?:declare\s+)?(?:type|interface)\s+([A-Za-z_$][\w$]*)/gm)) {
    names.add(match[1]);
  }
  return [...names].sort();
}

function extractErrorCodes(dtsText) {
  const codes = new Set();
  for (const block of dtsText.matchAll(/type\s+(?:NumericErrorCode|PreciseKitErrorCode)\s*=([^;]+);/gs)) {
    for (const lit of block[1].matchAll(/"(ERR_[A-Z0-9_]+)"/g)) {
      codes.add(lit[1]);
    }
  }
  return [...codes].sort();
}

const manifest = JSON.parse(await readFile(new URL("package.json", rootUrl), "utf8"));
const subpathNames = Object.keys(manifest.exports)
  .filter((key) => /^\.\/[a-z]+$/.test(key))
  .map((key) => key.slice(2))
  .sort();

const rootMod = await import(pathToFileURL(new URL("dist/index.mjs", rootUrl).pathname).href);
const rootDts = await readFile(new URL("dist/index.d.ts", rootUrl), "utf8");

const subpaths = {};
const subpathTypes = {};
for (const name of subpathNames) {
  const subMod = await import(pathToFileURL(new URL(`dist/subpaths/${name}.mjs`, rootUrl).pathname).href);
  const subDts = await readFile(new URL(`dist/subpaths/${name}.d.ts`, rootUrl), "utf8");
  subpaths[name] = summarizeModule(subMod);
  subpathTypes[name] = extractExportedTypes(subDts);
}

const actual = {
  schemaVersion: 1,
  name: manifest.name,
  errorCodes: extractErrorCodes(rootDts),
  rootExports: summarizeModule(rootMod),
  rootTypes: extractExportedTypes(rootDts),
  subpaths,
  subpathTypes,
};

if (process.argv.includes("--update")) {
  await writeFile(snapshotUrl, JSON.stringify(actual, null, 2) + "\n", "utf8");
  console.log(
    `Updated api-surface.json (${Object.keys(actual.rootExports).length} root exports, ${subpathNames.length} subpaths, ${actual.errorCodes.length} error codes, ${actual.rootTypes.length} root types).`,
  );
  process.exit(0);
}

let expected;
try {
  expected = JSON.parse(await readFile(snapshotUrl, "utf8"));
} catch {
  console.error("FAIL: api-surface.json is missing. Run `node scripts/verify-api-surface.mjs --update` to generate it.");
  process.exit(1);
}

function diffList(label, expArr, actArr) {
  const expSet = new Set(expArr);
  const actSet = new Set(actArr);
  const removed = expArr.filter((k) => !actSet.has(k));
  const added = actArr.filter((k) => !expSet.has(k));
  if (removed.length || added.length) {
    console.error(`API surface drift in ${label}:`);
    if (removed.length) console.error(`  REMOVED (breaking!): ${removed.join(", ")}`);
    if (added.length) console.error(`  ADDED:               ${added.join(", ")}`);
  }
}

diffList("errorCodes", expected.errorCodes ?? [], actual.errorCodes);
diffList("rootExports", Object.keys(expected.rootExports ?? {}), Object.keys(actual.rootExports));
diffList("rootTypes", expected.rootTypes ?? [], actual.rootTypes);
diffList("subpaths", Object.keys(expected.subpaths ?? {}), Object.keys(actual.subpaths));
for (const name of new Set([...Object.keys(expected.subpaths ?? {}), ...Object.keys(actual.subpaths)])) {
  diffList(`subpaths/${name}`, Object.keys(expected.subpaths?.[name] ?? {}), Object.keys(actual.subpaths?.[name] ?? {}));
  diffList(`subpathTypes/${name}`, expected.subpathTypes?.[name] ?? [], actual.subpathTypes?.[name] ?? []);
}

assert.deepEqual(actual, expected, "Public API surface differs from api-surface.json. Review changes and run `node scripts/verify-api-surface.mjs --update` if intentional.");
console.log(
  `API surface verified: ${Object.keys(actual.rootExports).length} root exports, ${subpathNames.length} subpaths, ${actual.errorCodes.length} error codes, ${actual.rootTypes.length} root types.`,
);
