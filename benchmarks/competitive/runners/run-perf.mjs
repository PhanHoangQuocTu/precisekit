// Reproducible competitive performance runner (PK145-011).
// Informational only: never blocks PreciseKit releases on third-party timings.
import { createRequire } from "node:module";
import { readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";
import { createCompetitiveWorkloads, verifyEquivalence, verifyPinnedVersions } from "../contract.mjs";

const DIR = resolve(fileURLToPath(new URL("../", import.meta.url)));
const ROOT = resolve(DIR, "../..");
const requireComp = createRequire(resolve(DIR, "package.json"));

const median = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 === 1 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const percentile = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.floor((p / 100) * s.length));
  return s[idx];
};

const statsOf = (samples) => {
  const med = median(samples);
  const mad = median(samples.map((v) => Math.abs(v - med)));
  return {
    samplesCount: samples.length,
    medianUs: Number(med.toFixed(4)),
    madUs: Number(mad.toFixed(4)),
    madPct: Number((med > 0 ? (100 * mad) / med : 0).toFixed(2)),
    p90Us: Number(percentile(samples, 90).toFixed(4)),
    opsPerSec: Math.round(1_000_000 / med),
  };
};

let sink;
function measureOne(fn, iterations) {
  const start = performance.now();
  let ops = 0;
  do {
    for (let i = 0; i < iterations; i++) sink = fn();
    ops += iterations;
  } while (performance.now() - start < 20);
  if (sink === undefined) throw new Error("Dead-code check failed: undefined sink");
  return ((performance.now() - start) * 1000) / ops; // us/op
}

const versions = verifyPinnedVersions(DIR);
const pkPkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
const pk = await import(pathToFileURL(resolve(ROOT, "dist/index.mjs")));
const lodash = requireComp("lodash");
const lodashEs = await import(pathToFileURL(resolve(DIR, "node_modules/lodash-es/lodash.js")));
const esToolkit = await import(pathToFileURL(resolve(DIR, "node_modules/es-toolkit/dist/index.mjs")));
const remeda = await import(pathToFileURL(resolve(DIR, "node_modules/remeda/dist/index.js")));

const adapters = {
  precisekit: {
    chunk: pk.chunk,
    groupBy: pk.groupBy,
    unique: pk.unique,
    camelCase: pk.camelCase,
    deepClone: pk.deepClone,
    deepEqual: pk.deepEqual,
  },
  lodash: {
    chunk: lodash.chunk,
    groupBy: lodash.groupBy,
    unique: lodash.uniq,
    camelCase: lodash.camelCase,
    deepClone: lodash.cloneDeep,
    deepEqual: lodash.isEqual,
  },
  "lodash-es": {
    chunk: lodashEs.chunk,
    groupBy: lodashEs.groupBy,
    unique: lodashEs.uniq,
    camelCase: lodashEs.camelCase,
    deepClone: lodashEs.cloneDeep,
    deepEqual: lodashEs.isEqual,
  },
  "es-toolkit": {
    chunk: esToolkit.chunk,
    groupBy: esToolkit.groupBy,
    unique: esToolkit.uniq,
    camelCase: esToolkit.camelCase,
    deepClone: esToolkit.cloneDeep,
    deepEqual: esToolkit.isEqual,
  },
  remeda: {
    chunk: remeda.chunk,
    groupBy: remeda.groupBy,
    unique: remeda.unique,
    camelCase: remeda.toCamelCase,
    deepClone: remeda.clone,
    deepEqual: remeda.isDeepEqual,
  },
};

const libNames = Object.keys(adapters);
const SAMPLES = 9;
const workloads = createCompetitiveWorkloads();
const results = [];

for (const w of workloads) {
  // 1. Validate semantic equivalence before timing
  const outputs = {};
  for (const lib of libNames) {
    outputs[lib] = w.run(adapters[lib]);
  }
  const equivalence = verifyEquivalence(w, outputs);

  // 2. Warmup
  for (const lib of libNames) {
    for (let i = 0; i < 3; i++) sink = w.run(adapters[lib]);
  }

  // 3. Rotated interleaved sampling across competitors
  const rawSamples = Object.fromEntries(libNames.map((n) => [n, []]));
  for (let s = 0; s < SAMPLES; s++) {
    for (let k = 0; k < libNames.length; k++) {
      const lib = libNames[(s + k) % libNames.length];
      rawSamples[lib].push(measureOne(() => w.run(adapters[lib]), w.iterations));
    }
  }

  const metrics = {};
  for (const lib of libNames) {
    const st = statsOf(rawSamples[lib]);
    metrics[lib] = { ...st, equivalence: equivalence[lib] };
  }

  const pkMed = metrics.precisekit.medianUs;
  for (const lib of libNames) {
    if (lib === "precisekit") continue;
    metrics[lib].relativeToPreciseKit = equivalence[lib] === "EQUIVALENT"
      ? Number((metrics[lib].medianUs / pkMed).toFixed(2))
      : null; // Never rank NON_EQUIVALENT operations
  }

  results.push({
    id: w.id,
    fn: w.fn,
    description: w.description,
    inputSize: w.inputSize,
    semanticNote: w.semanticNote,
    metrics,
  });
}

const report = {
  schemaVersion: 1,
  informationalOnly: true,
  measuredAt: new Date().toISOString(),
  samples: SAMPLES,
  packages: { precisekit: pkPkg.version, ...versions },
  environment: {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    cpuModel: os.cpus()[0]?.model ?? "unknown",
  },
  results,
};

console.table(results.map((r) => ({
  id: r.id,
  "pk (µs)": r.metrics.precisekit.medianUs,
  "lodash (µs)": r.metrics.lodash.equivalence === "EQUIVALENT" ? r.metrics.lodash.medianUs : "NON_EQ",
  "lodash-es (µs)": r.metrics["lodash-es"].equivalence === "EQUIVALENT" ? r.metrics["lodash-es"].medianUs : "NON_EQ",
  "es-toolkit (µs)": r.metrics["es-toolkit"].equivalence === "EQUIVALENT" ? r.metrics["es-toolkit"].medianUs : "NON_EQ",
  "remeda (µs)": r.metrics.remeda.equivalence === "EQUIVALENT" ? r.metrics.remeda.medianUs : "NON_EQ",
  "pk MAD%": r.metrics.precisekit.madPct,
})));

const outIdx = process.argv.indexOf("--output");
if (outIdx !== -1 && process.argv[outIdx + 1]) {
  writeFileSync(resolve(process.argv[outIdx + 1]), JSON.stringify(report, null, 2) + "\n");
}
