import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const jobs = ["verify", "benchmark", "packed-consumers", "compatibility", "unit-tests", "browser", "deno"];
export const gates = [
  "check", "test:gates", "test:bench", "test:package", "test:docs", "test:site", "test:bundle", "test:controls",
  "test:bun", "test:mutations", "test:tarball", "test:browser", "test:deno", "test:jsr",
  "audit", "audit:dev", "bench:ci",
];

export function checkResults(results, sha) {
  assert.match(sha, /^[0-9a-f]{40}$/);
  for (const job of jobs) assert.equal(results[job]?.result, "success", `Required job ${job} did not succeed`);
  assert.equal(results.verify.outputs.sha, sha, "CI revision mismatch");
}

export function checkVersion(pkg, lock, jsr) {
  assert.match(pkg.version, /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/);
  assert.equal(jsr.name, pkg.name);
  for (const version of [jsr.version, lock.version, lock.packages[""].version]) {
    assert.equal(version, pkg.version, "Version mismatch");
  }
  const paths = Object.keys(pkg.exports).filter(p => p !== "./package.json" && p !== "./dist/*");
  assert.deepEqual(Object.keys(jsr.exports).sort(), paths.sort(), "JSR export mismatch");
}

export function checkIdentity({ event, tag, version, sha, head, tagged, verified }) {
  assert.ok(["release", "workflow_dispatch"].includes(event), "Unsupported publication event");
  assert.match(sha, /^[0-9a-f]{40}$/);
  assert.equal(tag, "v" + version, "Tag mismatch");
  for (const revision of [head, tagged, verified]) assert.equal(revision, sha, "Release SHA mismatch");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const read = path => JSON.parse(readFileSync(path));
  const pkg = read("package.json");
  checkVersion(pkg, read("package-lock.json"), read("jsr.json"));
  const { GITHUB_EVENT_NAME: event, GITHUB_SHA: sha, VERIFIED_SHA: verified, RELEASE_TAG, NEEDS } = process.env;
  if (process.argv[2] === "results") checkResults(JSON.parse(NEEDS), sha);
  if (process.argv[2] === "publish") {
    const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
    const tag = "v" + pkg.version;
    checkIdentity({ event, tag: event === "release" ? RELEASE_TAG : tag, version: pkg.version,
      sha, head: git("rev-parse", "HEAD"), tagged: git("rev-parse", `refs/tags/${tag}^{commit}`), verified });
    git("merge-base", "--is-ancestor", sha, "origin/master");
  }
  if (process.argv[2] === "list") console.log(gates.join("\n"));
}
