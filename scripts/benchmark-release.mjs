// Build the reviewed previous release with the same installed build tools and runner.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve } from "node:path";
import { baseline } from "./benchmark-contract.mjs";

const dir = mkdtempSync(resolve(tmpdir(), "precisekit-ab-"));
try {
  const archive = resolve(dir, "baseline.tar");
  const history = process.env.PRECISEKIT_HISTORY ?? process.cwd();
  execFileSync("git", ["-C", history, "archive", "--output", archive, baseline.commit]);
  execFileSync("tar", ["-xf", archive, "-C", dir]);
  const manifest = JSON.parse(readFileSync(resolve(dir, "package.json")));
  if (manifest.name !== "@fatdevcon/precisekit" || manifest.version !== baseline.version) {
    throw new Error("Incompatible benchmark baseline revision");
  }
  symlinkSync(resolve("node_modules"), resolve(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
  execFileSync(process.execPath, [process.env.npm_execpath, "run", "build"], { cwd: dir, stdio: "inherit" });
  const output = process.env.PRECISEKIT_BENCH_OUTPUT;
  execFileSync(process.execPath, ["scripts/benchmark.mjs", "--compare-entry", resolve(dir, "dist/index.mjs"),
    "--base-version", baseline.version, "--base-revision", baseline.commit, ...(output ? ["--output", output] : [])], { stdio: "inherit" });
} finally {
  rmSync(dir, { force: true, recursive: true });
}
