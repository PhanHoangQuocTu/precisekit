// Removes redundant hoisted bare `import './chunk-*.mjs';` lines emitted by esbuild code-splitting
// when the target chunk is already transitively imported via a named import in the same entry.
// This eliminates `[ignored-bare-import]` bundler warnings under `"sideEffects": false`.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const dir = new URL("../dist/subpaths/", import.meta.url);
const files = readdirSync(dir).filter((name) => name.endsWith(".mjs"));
const NAMED_IMPORT_RE = /^(?:import|export)\s+\{[^}]+\}\s+from\s+["']\.\/(chunk-[^"']+\.mjs)["'];?$/gm;
const BARE_IMPORT_RE = /^import\s+["']\.\/(chunk-[^"']+\.mjs)["'];?\r?\n/gm;

const namedGraph = new Map();
const contents = new Map();
for (const file of files) {
  const source = readFileSync(new URL(file, dir), "utf8");
  contents.set(file, source);
  const deps = new Set();
  for (const match of source.matchAll(NAMED_IMPORT_RE)) deps.add(match[1]);
  namedGraph.set(file, deps);
}

function reachableViaNamedImports(startFile) {
  const visited = new Set();
  const queue = [...(namedGraph.get(startFile) ?? [])];
  while (queue.length > 0) {
    const current = queue.pop();
    if (visited.has(current)) continue;
    visited.add(current);
    for (const next of namedGraph.get(current) ?? []) {
      if (!visited.has(next)) queue.push(next);
    }
  }
  return visited;
}

for (const file of files) {
  if (file.startsWith("chunk-")) continue;
  const source = contents.get(file);
  const reachable = reachableViaNamedImports(file);
  let changed = false;
  const cleaned = source.replace(BARE_IMPORT_RE, (fullMatch, target) => {
    if (!reachable.has(target)) {
      throw new Error(`Refusing to strip non-transitive bare import ${target} in ${join("dist/subpaths", file)}`);
    }
    changed = true;
    return "";
  });
  if (changed) writeFileSync(new URL(file, dir), cleaned, "utf8");
}
