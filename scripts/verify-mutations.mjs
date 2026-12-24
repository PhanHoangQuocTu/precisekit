// Targeted mutation-testing harness for critical numeric & async invariants (PK06).
// Applies deterministic representative mutants on an isolated temporary copy of `src/`
// (never modifies the working tree) and verifies focused test suites kill every mutant.
//
// Usage:
//   node scripts/verify-mutations.mjs
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { classify, mutate } from "./mutation-results.mjs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";

const ROOT = resolve(process.cwd());

const MUTANTS = [
  {
    id: "M01-half-even-parity",
    domain: "money/rounding-tie",
    file: "src/modules/money/core.ts",
    target: 'mode === "half-up" || (mode === "half-even" && q % 2n !== 0n)',
    replacement: 'mode === "half-up" || (mode === "half-even" && q % 2n === 0n)',
    tests: ["src/__tests__/money/amortize-loan.test.ts", "src/__tests__/money/money.test.ts"],
  },
  {
    id: "M02-half-midpoint-strict",
    domain: "money/rounding-tie",
    file: "src/modules/money/core.ts",
    target: "else if (twiceRem === d) {",
    replacement: "else if (twiceRem > d) {",
    tests: ["src/__tests__/money/amortize-loan.test.ts", "src/__tests__/money/money.test.ts"],
  },
  {
    id: "M03-allocate-tie-break-order",
    domain: "money/allocation",
    file: "src/modules/money/allocation.ts",
    target: "return a.index - b.index;",
    replacement: "return b.index - a.index;",
    tests: ["src/__tests__/money/money.test.ts"],
  },
  {
    id: "M04-allocate-remainder-direction",
    domain: "money/allocation",
    file: "src/modules/money/allocation.ts",
    target: "if (a.remainder > b.remainder) return -1;\n  if (a.remainder < b.remainder) return 1;",
    replacement: "if (a.remainder > b.remainder) return 1;\n  if (a.remainder < b.remainder) return -1;",
    tests: ["src/__tests__/money/money.test.ts"],
  },
  {
    id: "M05-amortize-single-period-branch",
    domain: "money/amortization",
    file: "src/modules/money/amortization.ts",
    target: "if (months === 1) {",
    replacement: "if (months === 0) {",
    tests: ["src/__tests__/money/amortize-loan.test.ts"],
  },
  {
    id: "M06-stream-concurrency-bound",
    domain: "async/concurrency-limit",
    file: "src/modules/function/stream-map.ts",
    target: "while (!closed && !sourceDone && fatalError === undefined && inFlight + orderedBuffer.size + unorderedQueue.length < concurrency)",
    replacement: "while (!closed && !sourceDone && fatalError === undefined && inFlight + orderedBuffer.size + unorderedQueue.length <= concurrency)",
    tests: ["src/__tests__/async/stream-cleanup.test.ts"],
  },
  {
    id: "M07-stream-detached-cleanup-deadlock",
    domain: "async/iterator-close",
    file: "src/modules/function/stream-map.ts",
    target: "await closer.close(pullPending || Boolean(signal?.aborted));",
    replacement: "await closer.close(Boolean(signal?.aborted));",
    tests: ["src/__tests__/async/stream-cleanup.test.ts"],
  },
  {
    id: "M08-stream-abort-precheck",
    domain: "async/cancellation",
    file: "src/modules/function/stream-map.ts",
    target: "if (signal?.aborted) {\n      await closer.close(false);",
    replacement: "if (false && signal?.aborted) {\n      await closer.close(false);",
    tests: ["src/__tests__/async/stream-cleanup.test.ts"],
  },
  {
    id: "M09-stream-close-on-break",
    domain: "async/iterator-close",
    file: "src/modules/function/stream-map.ts",
    target: "if (!sourceDone) {\n        await closer.close(pullPending || Boolean(signal?.aborted));",
    replacement: "if (false && !sourceDone) {\n        await closer.close(pullPending || Boolean(signal?.aborted));",
    tests: ["src/__tests__/async/stream-cleanup.test.ts"],
  },
  {
    id: "M10-limiter-abort-cancel",
    domain: "async/cancellation",
    file: "src/modules/function/concurrency-limiter.ts",
    target: "if (index >= 0) queue.splice(index, 1);",
    replacement: "void index;",
    tests: ["src/__tests__/async/concurrent.test.ts"],
  },
];


for (const [id, target, replacement] of [
  ["M11-lost-wake", "pump();\n        if (fatalError !== undefined) throw fatalError.value;",
    "if (fatalError !== undefined) throw fatalError.value;\n        pump();"],
  ["M12-start-after-cancel", `if (closed || fatalError !== undefined || signal?.aborted) return;
                const value = step.value;
                // An iterator result may use an accessor that aborts while read.
                if (signal?.aborted) return;`, "const value = step.value;"],
]) {
  MUTANTS.push({ id, domain: "async", file: "src/modules/function/stream-map.ts", target, replacement,
    tests: ["src/__tests__/async/terminal.test.ts"] });
}
MUTANTS.push({
  id: "M13-tiny-rounding", domain: "money", file: "src/modules/money/amortization.ts",
  target: "rem * 2n < monthsBig", replacement: "rem * 2n <= monthsBig",
  tests: ["src/__tests__/money/amortize-loan.test.ts"],
});
for (const [id, target, replacement] of [
  ["M14-metadata", "row[key] === value", 'key === "required" || row[key] === value'],
  ["M15-noise", 'if (noisy) decision = "INCONCLUSIVE"', 'if (noisy) decision = "PASS"'],
  ["M16-threshold", "loss > fail", "loss >= fail"],
]) {
  MUTANTS.push({ id, domain: "benchmark", file: "scripts/benchmark.mjs", target, replacement,
    tests: ["scripts/benchmark.test.mjs"] });
}

const workRoot = mkdtempSync(resolve(tmpdir(), "precisekit mutations "));
function evaluate(tests) {
  const args = tests[0].endsWith(".mjs")
    ? ["--test", "--test-reporter=tap", "--test-name-pattern=mandatory metadata|both dispersions|threshold boundaries", ...tests]
    : [resolve(ROOT, "node_modules/jest/bin/jest.js"), "--json", "--runInBand", "--no-coverage", "--runTestsByPath", ...tests];
  const run = spawnSync(process.execPath, args, { cwd: workRoot, encoding: "utf8", timeout: 60000, maxBuffer: 16 * 1024 * 1024 });
  const status = classify(run, tests.length);
  if (!["SURVIVED", "KILLED"].includes(status)) console.error(run.error ?? run.stderr?.slice(0, 500), run.stdout?.slice(0, 300));
  return status;
}

try {
  for (const file of ["src", "scripts", "package.json", "tsconfig.json", "jest.config.js"]) {
    cpSync(resolve(ROOT, file), resolve(workRoot, file), { recursive: true });
  }
  symlinkSync(resolve(ROOT, "node_modules"), resolve(workRoot, "node_modules"), process.platform === "win32" ? "junction" : "dir");
  for (const tests of new Set(MUTANTS.map(m => JSON.stringify(m.tests)))) {
    const status = evaluate(JSON.parse(tests));
    if (status !== "SURVIVED") throw new Error(`Baseline failed: ${tests} (${status})`);
    console.log("VALID BASELINE", tests);
  }
  const results = [];
  for (const mutant of MUTANTS) {
    const path = resolve(workRoot, mutant.file);
    const original = readFileSync(path, "utf8");
    const changed = mutate(original.replaceAll("\r\n", "\n"), mutant);
    let status = "INVALID_MUTATION";
    if (changed !== undefined) {
      try {
        writeFileSync(path, changed);
        if (readFileSync(path, "utf8") === changed) status = evaluate(mutant.tests);
      } finally {
        writeFileSync(path, original);
      }
    }
    results.push(status);
    console.log(status, mutant.id);
  }
  const killed = results.filter(s => s === "KILLED").length;
  const valid = killed + results.filter(s => s === "SURVIVED").length;
  console.log(`${killed}/${valid} valid mutants killed, ${results.length - valid} unevaluated`);
  if (!killed || killed !== MUTANTS.length) process.exitCode = 1;
} finally {
  rmSync(workRoot, { recursive: true, force: true });
}
