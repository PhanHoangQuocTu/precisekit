// Targeted mutation-testing harness for critical numeric & async invariants (PK06).
// Applies deterministic representative mutants on an isolated temporary copy of `src/`
// (never modifies the working tree) and verifies focused test suites kill every mutant.
//
// Usage:
//   node scripts/verify-mutations.mjs
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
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
    file: "src/modules/money/finance.ts",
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

// Detect runtime: prefer bun (50ms/mutant) if available, fall back to jest
const hasBun = spawnSync("bun", ["--version"], { stdio: "ignore" }).status === 0;
const workRoot = mkdtempSync(resolve(tmpdir(), "precisekit-mutations-"));
let killed = 0;
let survived = 0;
let invalid = 0;
const results = [];

try {
  cpSync(resolve(ROOT, "src"), resolve(workRoot, "src"), { recursive: true });
  cpSync(resolve(ROOT, "package.json"), resolve(workRoot, "package.json"));
  cpSync(resolve(ROOT, "tsconfig.json"), resolve(workRoot, "tsconfig.json"));
  cpSync(resolve(ROOT, "jest.config.js"), resolve(workRoot, "jest.config.js"));
  symlinkSync(
    resolve(ROOT, "node_modules"),
    resolve(workRoot, "node_modules"),
    process.platform === "win32" ? "junction" : "dir",
  );

  for (const mutant of MUTANTS) {
    const targetPath = resolve(workRoot, mutant.file);
    const original = readFileSync(targetPath, "utf8");
    const firstIdx = original.indexOf(mutant.target);
    if (firstIdx === -1 || original.indexOf(mutant.target, firstIdx + 1) !== -1) {
      invalid++;
      results.push({ id: mutant.id, domain: mutant.domain, status: "INVALID", detail: "Target snippet missing or ambiguous" });
      continue;
    }

    const mutated = original.slice(0, firstIdx) + mutant.replacement + original.slice(firstIdx + mutant.target.length);
    writeFileSync(targetPath, mutated, "utf8");

    const t0 = performance.now();
    const run = hasBun
      ? spawnSync("bun", ["test", ...mutant.tests], { cwd: workRoot, encoding: "utf8", timeout: 15_000 })
      : spawnSync(
          process.execPath,
          [resolve(ROOT, "node_modules/jest/bin/jest.js"), "--runInBand", "--no-coverage", ...mutant.tests],
          { cwd: workRoot, encoding: "utf8", timeout: 30_000 },
        );
    const ms = Math.round(performance.now() - t0);

    // Restore original immediately before next mutant
    writeFileSync(targetPath, original, "utf8");

    const combined = `${run.stdout ?? ""}\n${run.stderr ?? ""}`;
    if (run.signal === "SIGTERM" || run.error?.code === "ETIMEDOUT") {
      invalid++;
      results.push({ id: mutant.id, domain: mutant.domain, status: "INVALID_TIMEOUT", ms });
    } else if (run.status === 0) {
      survived++;
      results.push({ id: mutant.id, domain: mutant.domain, status: "SURVIVED", ms });
    } else if (/SyntaxError|Cannot find module|Transform failed|\bTS\d{4}:/i.test(combined)) {
      invalid++;
      results.push({ id: mutant.id, domain: mutant.domain, status: "INVALID_BUILD", ms });
    } else {
      killed++;
      results.push({ id: mutant.id, domain: mutant.domain, status: "KILLED", ms });
    }
  }
} finally {
  rmSync(workRoot, { recursive: true, force: true });
}

const score = MUTANTS.length > 0 ? ((killed / MUTANTS.length) * 100).toFixed(1) : "0.0";
console.log(
  `Mutation testing (${hasBun ? "bun" : "jest"}): ${killed} killed, ${survived} survived, ${invalid} invalid (${score}% kill rate).`,
);
for (const r of results) {
  console.log(`  [${r.status}] ${r.id} (${r.domain})${r.ms !== undefined ? ` [${r.ms}ms]` : ""}${r.detail ? ` — ${r.detail}` : ""}`);
}

if (survived > 0 || invalid > 0) {
  console.error("FAIL: All representative mutants must be killed with zero survived or invalid mutants.");
  process.exit(1);
}
