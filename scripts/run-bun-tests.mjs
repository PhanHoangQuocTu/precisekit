// Deterministic cross-platform recursive test discovery for `npm run test:bun` (PK06).
// Eliminates fragile hand-maintained file lists and shell glob dependencies, verifies
// every explicit exclusion still exists and has a documented Jest-only reason, and
// guarantees newly added test suites are automatically executed on Bun.
//
// Usage:
//   node scripts/run-bun-tests.mjs           # discover and run all Bun-compatible suites
//   node scripts/run-bun-tests.mjs --list    # print discovered Bun suite list + exclusions without running
import { existsSync, readdirSync, statSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { relative, resolve } from "node:path";

const ROOT = resolve(process.cwd());
const TESTS_DIR = resolve(ROOT, "src/__tests__");

/**
 * Explicit Bun runtime exclusions.
 * Every entry MUST have:
 *  - a verified Bun API incompatibility reason
 *  - an alternate runtime (`jest` on Node >= 22) where the full suite runs
 *  - equivalent coverage verified on the alternate runtime
 */
export const BUN_EXCLUSIONS = {
  "src/__tests__/core/new-features.test.ts": {
    reason: "Uses jest.advanceTimersByTimeAsync(), which bun:test does not implement.",
    alternateRuntime: "Jest (Node 26 LTS in CI verify job)",
    equivalentCheck: "Full suite runs in `npm test -- --runInBand`; async behavior also verified in async/*.test.ts on Bun.",
  },
  "src/__tests__/text/cleaning.test.ts": {
    reason: "Uses jest.isolateModules() and jest.requireActual() to simulate missing Intl.Segmenter.",
    alternateRuntime: "Jest (Node 26 LTS in CI verify job) + scripts/measure-bundle.mjs VM realm",
    equivalentCheck: "35/36 tests pass on Bun; Intl-absent fallback is verified in Jest and scripts/measure-bundle.mjs.",
  },
};

export function discoverTestFiles(dir = TESTS_DIR) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    if (entry.startsWith("_")) continue;
    const full = resolve(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...discoverTestFiles(full));
    } else if (entry.endsWith(".test.ts")) {
      out.push(relative(ROOT, full).replace(/\\/g, "/"));
    }
  }
  return out.sort();
}

function validateDiscovery() {
  const allTests = discoverTestFiles();
  if (allTests.length === 0) {
    console.error("FAIL: No test files discovered under src/__tests__.");
    process.exit(1);
  }
  const allSet = new Set(allTests);
  for (const [excludedPath, meta] of Object.entries(BUN_EXCLUSIONS)) {
    if (!existsSync(resolve(ROOT, excludedPath)) || !allSet.has(excludedPath)) {
      console.error(`FAIL: Stale Bun exclusion "${excludedPath}" does not match any discovered test file.`);
      process.exit(1);
    }
    if (!meta.reason || !meta.alternateRuntime) {
      console.error(`FAIL: Bun exclusion "${excludedPath}" is missing reason or alternateRuntime.`);
      process.exit(1);
    }
  }
  const bunTests = allTests.filter((file) => !(file in BUN_EXCLUSIONS));
  if (bunTests.length === 0) {
    console.error("FAIL: Zero Bun-compatible test files remain after applying exclusions.");
    process.exit(1);
  }
  return { allTests, bunTests };
}

const { allTests, bunTests } = validateDiscovery();
const listOnly = process.argv.includes("--list");

if (listOnly) {
  console.log(
    JSON.stringify(
      {
        totalDiscovered: allTests.length,
        bunCount: bunTests.length,
        excludedCount: Object.keys(BUN_EXCLUSIONS).length,
        exclusions: BUN_EXCLUSIONS,
        bunTests,
      },
      null,
      2,
    ),
  );
  process.exit(0);
}

console.log(
  `Discovered ${allTests.length} test suites (${bunTests.length} Bun-compatible, ${Object.keys(BUN_EXCLUSIONS).length} documented Jest-only exclusions).`,
);

const res = spawnSync("bun", ["test", ...bunTests], {
  cwd: ROOT,
  stdio: "inherit",
});

if (res.error) {
  console.error(`FAIL: Unable to spawn bun: ${res.error.message}`);
  process.exit(1);
}
process.exit(res.status ?? 1);
