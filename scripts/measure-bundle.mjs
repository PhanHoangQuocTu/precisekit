// Reproducible browser-consumer sizes; uses esbuild already provided by tsup.
// Run after build. Optional argument selects another ESM artifact for comparison.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { pathToFileURL, fileURLToPath } from "node:url";
import { gzipSync, brotliCompressSync } from "node:zlib";
import { runInNewContext } from "node:vm";
import { build, version as esbuildVersion } from "esbuild";

/** Hard Brotli limits in bytes. Raising one is a reviewed decision, never a side effect of a feature. */
export const budgets = {
  root: 75_600,
  crypto: 7_500,
  money: 14_000,
  date: 15_000,
  security: 7_000,
  formatter: 15_000,
  math: 8_000,
  async: 7_000,
  normalization: 6_800,
  array: 6_500,
  locale: 6_000,
  timezone: 4_500,
  object: 4_000,
  text: 3_200,
  errors: 1_900,
  validator: 850,
  runtime: 400,
};

/** Hard Brotli limits in bytes for key isolated root consumers to block top-level side-effect leaks. */
export const consumerBudgets = {
  chunk: 780,
  groupBy: 540,
  unique: 520,
  camelCase: 900,
  deepClone: 380,
  deepEqual: 1_780,
  combinedSix: 2_920,
  parseCsv: 1_780,
  stringifyCsv: 2_380,
  verifyJwtHs256: 3_300,
};

/** Messages for every missing measurement or exceeded limit; empty when the report is within budget. */
export function checkBudgets(report, limits = budgets, consumerLimits = consumerBudgets) {
  const issues = Object.entries(limits).flatMap(([name, limit]) => {
    const size = (name === "root" ? report.artifacts?.["index.mjs"] : report.subpaths?.[name])?.brotli;
    if (!Number.isInteger(size) || size <= 0) return [`${name}: no Brotli measurement`];
    return size > limit ? [`${name}: ${size} B Brotli exceeds the limit of ${limit} B`] : [];
  });
  for (const [name, limit] of Object.entries(consumerLimits)) {
    const size = report.consumers?.[name]?.brotli;
    if (!Number.isInteger(size) || size <= 0) {
      issues.push(`consumer/${name}: no Brotli measurement`);
    } else if (size > limit) {
      issues.push(`consumer/${name}: ${size} B Brotli exceeds the limit of ${limit} B`);
    }
  }
  if (report.subpathConsumers && typeof report.subpathConsumers === "object") {
    for (const [key, subSize] of Object.entries(report.subpathConsumers)) {
      const fn = key.split("/")[1];
      const rootRaw = fn ? report.consumers?.[fn]?.raw : undefined;
      if (Number.isInteger(rootRaw) && Number.isInteger(subSize?.raw) && rootRaw - subSize.raw > 32) {
        issues.push(`parity/${key}: root raw ${rootRaw} B exceeds subpath ${subSize.raw} B by more than 32 B`);
      }
    }
  }
  return issues;
}

export async function measureBundle(entry = resolve("dist/index.mjs")) {
const api = await import(pathToFileURL(entry));
const fixtures = {
  full: null,
  toNumber: ["toNumber"],
  normalizeWhitespace: ["normalizeWhitespace"],
  capitalize: ["capitalize"],
  legacyMixed: ["toNumber", "normalizeWhitespace", "capitalize"],
  strip: ["strip"],
  title: ["title"],
  firstChar: ["firstChar"],
  lastChar: ["lastChar"],
  safeToNumber: ["safeToNumber"],
  safeToInteger: ["safeToInteger"],
  safeToBigInt: ["safeToBigInt"],
  safeToBoolean: ["safeToBoolean"],
  safeToString: ["safeToString"],
  cleaningMixed: ["strip", "title", "firstChar", "lastChar", "safeToNumber"],
  money: ["toMinorUnits", "fromMinorUnits", "allocateMoney", "calculateTax", "applyDiscount", "addMoney", "subtractMoney", "sumMoney", "compareMoney", "multiplyMoney", "convertMoney"],
  locale: ["parseLocalizedNumber", "parseLocalizedCurrency", "parseLocalizedPercent"],
  normalization: ["normalizeRecord", "normalizeArray", "createRecordNormalizer", "createArrayNormalizer"],
  concurrency: ["mapConcurrent", "mapSettledConcurrent", "batchAsync", "createConcurrencyLimiter", "createBackoffDelay"],
  businessCalendar: ["isBusinessDay", "addBusinessDays", "differenceInBusinessDays", "nextBusinessDay", "previousBusinessDay", "listBusinessDays", "isValidCalendarDate", "compareCalendarDates", "addCalendarDays", "addCalendarMonths"],
  security: ["isSafeRedirectUrl", "getSafeRedirectTarget", "redactSensitiveFields", "sanitizeUrlForLogging", "constantTimeEqual"],
  compactNullish: ["compactNullish"],
  hasByPath: ["hasByPath"],
  pickBy: ["pickBy"],
  omitBy: ["omitBy"],
  deleteByPath: ["deleteByPath"],
  diffObjects: ["diffObjects"],
  dedupeAsync: ["dedupeAsync"],
  createRateLimiter: ["createRateLimiter"],
  createCircuitBreaker: ["createCircuitBreaker"],
  withFallback: ["withFallback"],
  sanitizeFilename: ["sanitizeFilename"],
  escapeCsvCell: ["escapeCsvCell"],
  parseCsv: ["parseCsv"],
  generateUuidV7: ["generateUuidV7"],
  amortizeLoan: ["amortizeLoan"],
  createTokenBucket: ["createTokenBucket"],
  serializeError: ["serializeError"],
  createMoneyHelper: ["createMoneyHelper"],
  parseTokenUnits: ["parseTokenUnits"],
  formatTokenUnits: ["formatTokenUnits"],
  netPresentValue: ["netPresentValue"],
  generateUlid: ["generateUlid"],
  verifyJwtHs256: ["verifyJwtHs256"],
  encodeHex: ["encodeHex"],
  nextCronDate: ["nextCronDate"],
  stringifyCsv: ["stringifyCsv"],
  chunk: ["chunk"],
  groupBy: ["groupBy"],
  unique: ["unique"],
  camelCase: ["camelCase"],
  deepClone: ["deepClone"],
  deepEqual: ["deepEqual"],
  combinedSix: ["chunk", "groupBy", "unique", "camelCase", "deepClone", "deepEqual"],
};
/** The same named imports taken from their subpath. */
const subpathFixtures = {
  money: ["createMoneyHelper", "parseTokenUnits", "formatTokenUnits", "netPresentValue"],
  crypto: ["generateUlid", "verifyJwtHs256", "encodeHex"],
  date: ["nextCronDate"],
  security: ["stringifyCsv"],
  array: ["chunk", "groupBy", "unique"],
  text: ["camelCase"],
  object: ["deepClone", "deepEqual"],
};
const sizes = bytes => ({ raw: bytes.length, gzip: gzipSync(bytes, { level: 9 }).length, brotli: brotliCompressSync(bytes).length });
const manifest = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const report = { name: manifest.name, version: manifest.version, node: process.version, esbuild: esbuildVersion,
  schemaVersion: 1, entry: "dist/index.mjs", esmSha256: createHash("sha256").update(await readFile(entry)).digest("hex"), exportCount: Object.keys(api).length,
  artifacts: {}, subpaths: {}, consumers: {}, subpathConsumers: {} };
for (const name of ["index.mjs", "index.js", "index.d.ts", "index.d.mts"]) {
  report.artifacts[name] = sizes(await readFile(new URL(name, pathToFileURL(entry))));
}
for (const subpath of ["money", "math", "locale", "date", "timezone", "normalization", "security", "crypto", "async", "object", "array", "formatter", "text", "validator", "errors", "runtime"]) {
  const subEntry = resolve("dist/subpaths", `${subpath}.mjs`);
  try {
    const subBundle = await build({
      entryPoints: [subEntry], bundle: true, write: false,
      platform: "browser", format: "esm", target: "es2020", minify: true, treeShaking: true,
    });
    assert.deepEqual(subBundle.warnings, [], `subpath ${subpath} must bundle with zero esbuild warnings`);
    report.subpaths[subpath] = sizes(subBundle.outputFiles[0].contents);
  } catch (error) {
    if (error?.code === "ERR_ASSERTION") throw error;
    /* older baseline artifacts without subpaths */
  }
}
for (const [name, names] of Object.entries(fixtures)) {
  if (names?.some(key => !(key in api))) continue;
  const source = names
    ? `import { ${names.join(",")} } from ${JSON.stringify(entry)}; globalThis.consumer = { ${names.join(",")} };`
    : `import * as api from ${JSON.stringify(entry)}; globalThis.consumer = api;`;
  const bundle = await build({
    stdin: { contents: source, resolveDir: process.cwd() }, bundle: true, write: false,
    platform: "browser", format: "iife", target: "es2020", minify: true,
    treeShaking: true, metafile: true,
  });
  assert.deepEqual(bundle.metafile.outputs["stdin.js"].imports, [], "browser fixture must be self-contained");
  const code = bundle.outputFiles[0].contents;
  const context = {};
  runInNewContext(Buffer.from(code).toString(), context, { timeout: 5000 });
  assert.deepEqual(Object.keys(context.consumer).sort(), (names ?? Object.keys(api)).sort());
  if (context.consumer.safeToNumber) assert.equal(context.consumer.safeToNumber("9007199254740993"), null);
  if (context.consumer.strip) assert.equal(context.consumer.strip("  hello  "), "hello");
  if (context.consumer.firstChar) assert.equal(context.consumer.firstChar("👨‍👩‍👧‍👦x"), "👨‍👩‍👧‍👦");
  if (name === "full" && api.firstChar) {
    // A fresh browser-like realm has no Node globals. Also verify the complete
    // root can initialize without Intl, before endpoint fallback is called.
    for (const intl of [undefined, {}]) {
      const fallback = { Intl: intl };
      runInNewContext(Buffer.from(code).toString(), fallback, { timeout: 5000 });
      assert.equal(fallback.consumer.firstChar("👨‍👩‍👧‍👦"), "👨");
      assert.equal(fallback.consumer.lastChar("e\u0301"), "\u0301");
      assert.equal(fallback.consumer.safeToNumber("12.5"), 12.5);
    }
  }
  report.consumers[name] = sizes(code);
}
for (const [subpath, names] of Object.entries(subpathFixtures)) {
  const subEntry = resolve(dirname(entry), "subpaths", `${subpath}.mjs`);
  const subApi = await import(pathToFileURL(subEntry)).catch(() => ({}));
  for (const name of names) {
    if (!(name in subApi)) continue;
    const bundle = await build({
      stdin: { contents: `import { ${name} } from ${JSON.stringify(subEntry)}; globalThis.consumer = ${name};`, resolveDir: process.cwd() },
      bundle: true, write: false, platform: "browser", format: "iife", target: "es2020", minify: true, treeShaking: true,
    });
    assert.deepEqual(bundle.warnings, [], `${subpath}/${name} must bundle with zero esbuild warnings`);
    report.subpathConsumers[`${subpath}/${name}`] = sizes(bundle.outputFiles[0].contents);
  }
}
return report;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const outputAt = args.indexOf("--output");
  const output = outputAt >= 0 ? args.splice(outputAt, 2)[1] : undefined;
  const report = await measureBundle(resolve(args[0] ?? "dist/index.mjs"));
  console.log(JSON.stringify(report, null, 2));
  if (output) await writeFile(resolve(output), JSON.stringify(report, null, 2) + "\n");
  const failures = checkBudgets(report);
  if (failures.length > 0) {
    console.error("Bundle budget exceeded:\n" + failures.join("\n"));
    process.exitCode = 1;
  }
}
