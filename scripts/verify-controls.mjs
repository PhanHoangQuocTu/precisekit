// Exercise release controls only against disposable files. Run after building and syncing docs.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { gates } from "./release-gates.mjs";

const cwd = mkdtempSync(resolve(tmpdir(), "precisekit controls "));
const path = file => resolve(cwd, file);
const read = file => readFileSync(path(file), "utf8");
const write = (file, data) => writeFileSync(path(file), data);
function run(args, expected, binary = process.execPath, env = process.env) {
  const child = spawnSync(binary, args, { cwd, encoding: "utf8", timeout: 60000, env, maxBuffer: 8 * 1024 * 1024 });
  assert.ifError(child.error);
  const output = child.stdout + child.stderr;
  assert.ok(Number.isInteger(child.status) && (expected ? child.status !== 0 : child.status === 0), output.slice(-1000));
  if (expected) assert.match(output, expected);
  console.log(child.status, args[0], expected?.source ?? "positive");
  return child.status;
}
function changed(file, from, to, check) {
  const original = read(file);
  const updated = original.replace(from, to);
  assert.notEqual(updated, original);
  write(file, updated);
  try { check(); } finally { write(file, original); }
}

try {
  for (const item of ["scripts", "src", "docs", "dist", "api-surface.json", "api-signatures.json", ".agents", ".claude/rules",
    ".github", "AGENTS.md", "GEMINI.md", "CLAUDE.md", "README.md", "CHANGELOG.md", "llms.txt", "LICENSE", "SECURITY.md",
    "context7.json", "tsconfig.json", "tsconfig.test.json", "jest.config.js", "package.json", "package-lock.json", "jsr.json"]) {
    cpSync(item, path(item), { recursive: true });
  }
  symlinkSync(resolve("node_modules"), path("node_modules"), process.platform === "win32" ? "junction" : "dir");
  const verify = (gate, message) => run(["scripts/verify-" + gate + ".mjs"], message);
  for (const gate of ["agent-guides", "module-boundaries", "api-surface", "type-signatures", "package", "site"]) verify(gate);
  changed("AGENTS.md", /$/, "\n`src/obsolete.ts`", () => verify("agent-guides", /broken local path/));
  changed(".agents/rules/precisekit-guidelines.md", "finance-internal", "obsolete", () => verify("agent-guides", /broken module map/));
  changed("GEMINI.md", /$/, "\nnpm run obsolete", () => verify("agent-guides", /unknown npm script/));
  changed(".agents/skills/karpathy-guidelines/SKILL.md", "name:", "wrong:", () => verify("agent-guides", /frontmatter/));
  changed("dist/index.mjs", ", absMoney, ", ", ", () => verify("api-surface", /REMOVED.*absMoney/));
  const signature = "declare function round(value: number";
  const wrong = "declare function round(value: boolean";
  changed("dist/index.d.ts", signature, wrong, () => changed("dist/index.d.mts", signature, wrong,
    () => verify("type-signatures", /CHANGED signature for "round"/)));
  changed("package.json", '"engines"', '"dependencies": { "left-pad": "1.0.0" }, "engines"', () => verify("package", /runtime dependencies/));
  changed("package.json", '"./crypto":', '"./removed":', () => verify("package", /ERR_PACKAGE_PATH_NOT_EXPORTED/));
  changed("docs/index.html", /"softwareVersion":"[^"]+"/, '"softwareVersion":"0.0.0"', () => verify("site", /structured data/));
  changed("docs/index.html", /<span id="api-count">\d+/, '<span id="api-count">1', () => verify("site", /count/i));
  changed("dist/index.mjs", /$/, "\n// newer build", () => verify("site", /docs:sync|playground|bundle/i));
  changed("CHANGELOG.md", "## " + JSON.parse(read("package.json")).version, "## 0.0.0", () => run(["scripts/sync-docs.mjs"], /CHANGELOG\.md must describe/));
  changed("CHANGELOG.md", "Patch release with unchanged public exports (336", "Patch candidate with unchanged public exports (336", () => verify("site", /stale candidate\/unreleased wording/));
  changed("README.md", /precisekit\/crypto` \(\d/, "precisekit/crypto` (9", () => verify("site", /stale size for \.\/crypto/));
  const bulk = randomBytes(12_000).toString("base64");
  changed("dist/subpaths/crypto.mjs", /$/, `\nexport const bulk = "${bulk}";\n`,
    () => run(["scripts/measure-bundle.mjs"], /crypto: \d+ B Brotli exceeds the limit/));
  changed("dist/index.mjs", /$/, `\nglobalThis.__precisekitSideEffectLeak = "${bulk}";\n`,
    () => run(["scripts/measure-bundle.mjs"], /consumer\/chunk: \d+ B Brotli exceeds the limit/));
  write("src/control-a.ts", 'import "./control-b";');
  write("src/control-b.ts", 'import "./control-a";');
  verify("module-boundaries", /Runtime circular dependency/);
  const tsc = ["node_modules/typescript/bin/tsc6", "--noEmit", "--ignoreConfig", "control.ts"];
  write("control.ts", "const input: number = 1;");
  run(tsc);
  changed("control.ts", "= 1", '= "wrong"', () => run(tsc, /TS2322/));
  const suite = "src/__tests__/control.test.ts";
  write(suite, 'test("control", () => expect(1).toBe(1));');
  const jest = ["node_modules/jest/bin/jest.js", "--runInBand", "--runTestsByPath", suite];
  run([...jest, "--no-coverage"]);
  changed(suite, "toBe(1)", "toBe(2)", () => run([...jest, "--no-coverage"], /Expected: 2/));
  run([...jest, "--coverageReporters=json-summary", '--coverageThreshold={"global":{"branches":100}}'], /Coverage for branches .*does not meet .*threshold \(100%\)/i);

  // The configured thresholds themselves must reject a suite that covers almost nothing.
  run([...jest, "--coverageReporters=json-summary"], /Coverage for branches .*does not meet .*threshold \(97%\)/i);

  if (process.platform !== "win32") {
    // Restrict PATH to fixture executables so a dry run can never reach release services.
    for (const binary of ["node", "dirname", "grep"]) {
      const target = binary === "node" ? process.execPath : "/usr/bin/" + binary;
      symlinkSync(target, path(binary));
    }
    const stub = (name, script) => writeFileSync(path(name), "#!/bin/sh\n" + script, { mode: 0o755 });
    stub("npm", 'echo "$2" >> executed\n[ "$2" != "$FAIL_GATE" ] || exit 23\n');
    const preflight = (fail, message) => run(["scripts/release.sh", "--verify-only"], message,
      "/bin/bash", { ...process.env, PATH: cwd, FAIL_GATE: fail });
    preflight("", /NOT RUN: Deno/);
    stub("deno", "exit 0");
    for (const gate of ["check", "test:mutations", "bench:ci"]) {
      write("executed", "");
      assert.equal(preflight(gate, /Pre-flight/), 23);
      assert.equal(read("executed").trim().split("\n").at(-1), gate);
    }
    write("executed", "");
    preflight("");
    assert.deepEqual(read("executed").trim().split("\n"), gates);
    changed("jsr.json", '"version": "', '"version": "bad', () => preflight("", /differs/));
    rmSync(path("npm"));
    preflight("", /npm: command not found/);
  }
} finally {
  rmSync(cwd, { recursive: true, force: true });
}
