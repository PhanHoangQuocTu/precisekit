import assert from "node:assert/strict";
import test from "node:test";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { classify, mutate } from "./mutation-results.mjs";
import { budgets, checkBudgets, consumerBudgets } from "./measure-bundle.mjs";
import { checkIdentity, checkResults, checkVersion, gates, jobs } from "./release-gates.mjs";

const read = file => readFileSync(file, "utf8");
const pkg = JSON.parse(read("package.json"));

test("release eligibility requires successful jobs on the exact version and SHA", () => {
  const sha = "a".repeat(40);
  const results = Object.fromEntries(jobs.map(job => [job, { result: "success", outputs: { sha } }]));
  checkResults(results, sha);
  for (const result of ["failure", "pending", "skipped", "cancelled", undefined]) {
    assert.throws(() => checkResults({ ...results, benchmark: result && { result } }, sha), /benchmark/);
  }
  assert.throws(() => checkResults(results, "b".repeat(40)), /revision/);
  const lock = JSON.parse(read("package-lock.json"));
  const jsr = JSON.parse(read("jsr.json"));
  checkVersion(pkg, lock, jsr);
  assert.throws(() => checkVersion(pkg, lock, { ...jsr, version: "0.0.0" }), /Version mismatch/);
  for (const event of ["workflow_dispatch", "release"]) {
    const input = { sha, head: sha, verified: sha, tagged: sha, tag: "v" + pkg.version, version: pkg.version, event };
    checkIdentity(input);
    for (const key of ["tag", "verified", "head", "tagged", "event"]) {
      assert.throws(() => checkIdentity({ ...input, [key]: "pull_request" }));
    }
  }
});

test("release gate parity and pinned workflow dependencies", () => {
  const ci = read(".github/workflows/ci.yml");
  assert.ok(ci.includes("needs: [" + jobs.join(", ") + "]"));
  assert.ok(ci.includes("node scripts/release-gates.mjs results"));
  assert.match(ci, /unit-tests:[\s\S]*?node: \[20, 22, 24\][\s\S]*?node_modules\/jest\/bin\/jest\.js/);
  const script = read("scripts/release.sh");
  assert.ok(script.includes("node scripts/release-gates.mjs list") && script.includes('npm run "$gate"'));
  for (const gate of gates) {
    assert.ok(pkg.scripts[gate] && ci.includes("run: npm run " + gate + "\n"), gate);
  }
  for (const name of ["typecheck", "typecheck:test", "lint", "verify:agents", "verify:boundaries", "test:signatures",
    "test:api-surface", "test:types", "test:edge"]) assert.ok(pkg.scripts.check.split(" && ").includes("npm run " + name));
  assert.ok(pkg.scripts.check.includes("npm test -- --runInBand"));
  assert.match(pkg.scripts["test:jsr"], /deno publish --dry-run/);
  for (const file of ["publish", "publish-jsr", "ci", "codeql"]) {
    const workflow = read(".github/workflows/" + file + ".yml");
    for (const [, action] of workflow.matchAll(/uses: ([^\s]+)/g)) {
      if (!action.startsWith("./")) assert.match(action, /@[0-9a-f]{40}$/);
    }
    if (file.startsWith("publish")) {
      for (const token of ["uses: ./.github/workflows/ci.yml", "uses: ./.github/workflows/codeql.yml",
        "needs: [verification, security]", "needs.verification.outputs.verified_sha == github.sha",
        "node scripts/release-gates.mjs publish", "persist-credentials: false", "ref: ${{ github.sha }}"]) {
        assert.ok(workflow.includes(token), token);
      }
      assert.doesNotMatch(workflow, /pull_request|continue-on-error/);
      if (file === "publish") assert.ok(workflow.indexOf("node scripts/verify-published.mjs") > workflow.indexOf("run: npm publish"));
    }
  }
});

test("mutations require unique edits and positive evidence of executed assertions", () => {
  for (const source of ["", "xx"]) assert.equal(mutate(source, { target: "x", replacement: "y" }), undefined);
  assert.equal(mutate("ax", { target: "x", replacement: "y" }), "ay");
  const run = { status: 1, stdout: "", stderr: "" };
  for (const [details, expected] of [
    [{ error: { code: "ETIMEDOUT" } }, "TIMEOUT"], [{ signal: "SIGKILL" }, "INFRA_ERROR"],
    [{ stderr: "No tests found" }, "NO_TESTS_EXECUTED"], [{ stderr: "SyntaxError" }, "INVALID_BUILD"],
    [{ stderr: "TS2322: type error" }, "INVALID_BUILD"], [{ stderr: "Cannot find module" }, "INFRA_ERROR"],
    [{ status: 2 }, "UNKNOWN_FAILURE"], [{ status: 0 }, "UNKNOWN_FAILURE"],
    [{ stdout: JSON.stringify({ numRuntimeErrorTestSuites: 1 }) }, "INFRA_ERROR"],
  ]) assert.equal(classify({ ...run, ...details }), expected);
  assert.equal(classify(spawnSync("missing-precisekit-runner", [])), "INFRA_ERROR");
  assert.equal(classify(spawnSync(process.execPath, ["-v"], { cwd: "missing-precisekit-dir" })), "INFRA_ERROR");
  assert.equal(classify(spawnSync(process.execPath, ["-e", "const = ;"], { encoding: "utf8" })), "INVALID_BUILD");
});

test("bundle budgets reject one byte over any limit and a missing measurement", () => {
  const report = (extra = {}, consumerExtra = {}) => ({
    artifacts: { "index.mjs": { brotli: budgets.root + (extra.root ?? 0) } },
    subpaths: Object.fromEntries(
      Object.entries(budgets).filter(([name]) => name !== "root").map(([name, limit]) => [name, { brotli: limit + (extra[name] ?? 0) }]),
    ),
    consumers: Object.fromEntries(
      Object.entries(consumerBudgets).map(([name, limit]) => [name, { raw: 1000, brotli: limit + (consumerExtra[name] ?? 0) }]),
    ),
    subpathConsumers: { "array/chunk": { raw: 990, brotli: 700 } },
  });
  assert.deepEqual(checkBudgets(report()), []);
  for (const name of Object.keys(budgets)) {
    assert.match(checkBudgets(report({ [name]: 1 })).join(), new RegExp(`^${name}: \\d+ B Brotli exceeds`));
  }
  for (const name of Object.keys(consumerBudgets)) {
    assert.match(checkBudgets(report({}, { [name]: 1 })).join(), new RegExp(`^consumer/${name}: \\d+ B Brotli exceeds`));
  }
  assert.match(
    checkBudgets({ ...report(), subpathConsumers: { "array/chunk": { raw: 900, brotli: 700 } } }).join(),
    /^parity\/array\/chunk: root raw 1000 B exceeds subpath 900 B/,
  );
  assert.equal(checkBudgets({}).length, Object.keys(budgets).length + Object.keys(consumerBudgets).length);
  assert.equal(checkBudgets({ ...report(), subpaths: {} }).length, Object.keys(budgets).length - 1);
});
