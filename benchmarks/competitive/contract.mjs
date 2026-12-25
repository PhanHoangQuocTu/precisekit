// Pinned competitive benchmark contract and semantic equivalence verifier (PK145-011).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DIR = resolve(fileURLToPath(new URL("./", import.meta.url)));

export const PINNED_COMPETITORS = {
  lodash: "4.18.1",
  "lodash-es": "4.18.1",
  "es-toolkit": "1.54.0",
  remeda: "2.62.4",
  esbuild: "0.28.2",
};

export function verifyPinnedVersions(baseDir = DIR) {
  const pkg = JSON.parse(readFileSync(resolve(baseDir, "package.json"), "utf8"));
  assert.equal(pkg.private, true, "Competitive benchmark workspace must be private");
  const installed = {};
  for (const [name, expected] of Object.entries(PINNED_COMPETITORS)) {
    assert.equal(pkg.dependencies?.[name], expected, `package.json must pin ${name}@${expected}`);
    const modPkg = JSON.parse(readFileSync(resolve(baseDir, "node_modules", name, "package.json"), "utf8"));
    assert.equal(modPkg.version, expected, `Installed ${name}@${modPkg.version} does not match pinned ${expected}`);
    installed[name] = modPkg.version;
  }
  return installed;
}

/** Deep semantic value comparison preserving NaN, -0, undefined, nested arrays, and plain-object keys (ignoring null vs Object.prototype when explicitly allowed). */
export function deepValuesEqual(a, b, { ignoreNullPrototype = false } = {}) {
  if (Object.is(a, b)) return true;
  if (typeof a !== "object" || a === null || typeof b !== "object" || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if ((i in a) !== (i in b)) return false;
      if (!deepValuesEqual(a[i], b[i], { ignoreNullPrototype })) return false;
    }
    return true;
  }
  if (!ignoreNullPrototype && Object.getPrototypeOf(a) !== Object.getPrototypeOf(b)) return false;
  const keysA = Object.keys(a).sort();
  const keysB = Object.keys(b).sort();
  if (keysA.length !== keysB.length) return false;
  for (let i = 0; i < keysA.length; i++) {
    if (keysA[i] !== keysB[i]) return false;
    if (!deepValuesEqual(a[keysA[i]], b[keysB[i]], { ignoreNullPrototype })) return false;
  }
  return true;
}

export function verifyEquivalence(workload, resultsByLib) {
  const reference = resultsByLib.precisekit;
  assert.notEqual(reference, undefined, `Missing PreciseKit result for ${workload.id}`);
  const statuses = {};
  for (const [lib, value] of Object.entries(resultsByLib)) {
    if (lib === "precisekit") {
      statuses[lib] = "EQUIVALENT";
      continue;
    }
    if (value === undefined) {
      statuses[lib] = "MISSING";
      continue;
    }
    const ok = workload.checkEquivalent
      ? workload.checkEquivalent(reference, value)
      : deepValuesEqual(reference, value, { ignoreNullPrototype: Boolean(workload.ignoreNullPrototype) });
    statuses[lib] = ok ? "EQUIVALENT" : "NON_EQUIVALENT";
  }
  return statuses;
}

export function createCompetitiveWorkloads() {
  const arr1000 = Array.from({ length: 1000 }, (_, i) => i);
  const arr100 = Array.from({ length: 100 }, (_, i) => i);
  const arrDup1000 = Array.from({ length: 1000 }, (_, i) => i % 250);
  const arrHighDup = Array.from({ length: 1000 }, (_, i) => i % 10);
  const nested100 = Array.from({ length: 100 }, (_, i) => ({
    id: i,
    name: `item_${i}`,
    flags: [i % 2 === 0, i % 3 === 0],
    meta: { group: i % 10, score: i * 1.5 },
  }));
  const nested100Copy = structuredClone(nested100);
  const nested100LateDiff = structuredClone(nested100);
  nested100LateDiff[99].meta.score = -1;
  const nested100EarlyDiff = structuredClone(nested100);
  nested100EarlyDiff[0].id = -1;

  return [
    {
      id: "chunk.1000.25",
      fn: "chunk",
      description: "1,000 numbers, chunk size 25",
      inputSize: 1000,
      iterations: 2000,
      run: (lib) => lib.chunk(arr1000, 25),
      semanticNote: "PreciseKit throws ERR_OUT_OF_RANGE for size <= 0; Lodash returns []. Equivalent on valid positive integer sizes.",
    },
    {
      id: "chunk.100.8",
      fn: "chunk",
      description: "100 numbers, chunk size 8",
      inputSize: 100,
      iterations: 10_000,
      run: (lib) => lib.chunk(arr100, 8),
      semanticNote: "Equivalent on valid positive integer sizes.",
    },
    {
      id: "groupBy.1000.10",
      fn: "groupBy",
      description: "1,000 numbers into 10 groups",
      inputSize: 1000,
      iterations: 500,
      ignoreNullPrototype: true,
      run: (lib) => lib.groupBy(arr1000, (x) => String(x % 10)),
      semanticNote: "PreciseKit returns a null-prototype object (prototype-pollution safe); Lodash/es-toolkit/Remeda return Object.prototype objects.",
    },
    {
      id: "unique.1000.250",
      fn: "unique",
      description: "1,000 numbers with 250 unique values",
      inputSize: 1000,
      iterations: 1000,
      run: (lib) => lib.unique(arrDup1000),
      semanticNote: "SameValueZero deduplication preserving first-seen order.",
    },
    {
      id: "unique.1000.10",
      fn: "unique",
      description: "1,000 numbers with 10 unique values (high duplicate)",
      inputSize: 1000,
      iterations: 1000,
      run: (lib) => lib.unique(arrHighDup),
      semanticNote: "SameValueZero deduplication preserving first-seen order.",
    },
    {
      id: "camelCase.snake",
      fn: "camelCase",
      description: 'ASCII snake_case ("hello_world_test")',
      inputSize: 16,
      iterations: 20_000,
      run: (lib) => lib.camelCase("hello_world_test"),
      semanticNote: "Equivalent on ASCII; PreciseKit preserves diacritics on Unicode (e.g. 'crèmeBrûléeDéjàVu') whereas Lodash strips accents.",
    },
    {
      id: "camelCase.kebab",
      fn: "camelCase",
      description: 'ASCII kebab-case ("get-user-profile-by-id")',
      inputSize: 22,
      iterations: 20_000,
      run: (lib) => lib.camelCase("get-user-profile-by-id"),
      semanticNote: "Equivalent on ASCII.",
    },
    {
      id: "camelCase.acronym",
      fn: "camelCase",
      description: 'ASCII acronym ("HTTPServerResponse")',
      inputSize: 18,
      iterations: 20_000,
      run: (lib) => lib.camelCase("HTTPServerResponse"),
      semanticNote: "Acronym boundary splitting.",
    },
    {
      id: "camelCase.unicode",
      fn: "camelCase",
      description: 'Unicode diacritics ("Crème brûlée déjà vu") — semantic check',
      inputSize: 20,
      iterations: 5000,
      run: (lib) => lib.camelCase("Crème brûlée déjà vu"),
      semanticNote: "Intentionally NON_EQUIVALENT with accent-stripping libraries (Lodash/es-toolkit); never ranked when non-equivalent.",
    },
    {
      id: "deepClone.nested100",
      fn: "deepClone",
      description: "100 nested plain objects with arrays and sub-objects",
      inputSize: 100,
      iterations: 200,
      run: (lib) => lib.deepClone(nested100),
      checkEquivalent: (ref, val) => deepValuesEqual(ref, val) && val !== nested100 && val[0] !== nested100[0] && val[0].meta !== nested100[0].meta,
      semanticNote: "PreciseKit delegates to structuredClone (supports cycles/Date/Map/Set/BigInt; rejects functions).",
    },
    {
      id: "deepEqual.equal100",
      fn: "deepEqual",
      description: "100 equal nested plain objects",
      inputSize: 100,
      iterations: 300,
      run: (lib) => lib.deepEqual(nested100, nested100Copy),
      semanticNote: "Deep structural equality on equal nested plain objects.",
    },
    {
      id: "deepEqual.earlyMismatch",
      fn: "deepEqual",
      description: "100 nested objects, mismatch at element 0",
      inputSize: 100,
      iterations: 10_000,
      run: (lib) => lib.deepEqual(nested100, nested100EarlyDiff),
      semanticNote: "Early-exit mismatch check.",
    },
    {
      id: "deepEqual.lateMismatch",
      fn: "deepEqual",
      description: "100 nested objects, mismatch at element 99",
      inputSize: 100,
      iterations: 300,
      run: (lib) => lib.deepEqual(nested100, nested100LateDiff),
      semanticNote: "Full-traversal mismatch check.",
    },
  ];
}
