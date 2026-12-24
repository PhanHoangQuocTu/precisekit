// Static module dependency-graph & boundary guard powered by the TypeScript compiler API.
// Enforces:
//   1. Zero runtime circular dependencies across src/ (type-only edges are tracked separately).
//   2. Zero implementation imports of the public root barrel (src/index.ts).
//   3. Zero runtime imports of dev-only dependencies (decimal.js, date-fns) or Node builtins.
//   4. Domain isolation invariants (e.g., token-bucket must not depend on stream mapping/batching).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, relative, resolve } from "node:path";
import ts from "typescript";

const ROOT = resolve(process.cwd());
const SRC_DIR = resolve(ROOT, "src");
const PUBLIC_ROOT = resolve(SRC_DIR, "index.ts");

function collectSourceFiles(dir) {
  const out = [];
  for (const entry of readdirSync(dir)) {
    if (entry === "__tests__") continue;
    const full = resolve(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...collectSourceFiles(full));
    } else if (entry.endsWith(".ts") && !entry.endsWith(".d.ts") && !entry.endsWith(".test.ts")) {
      out.push(full);
    }
  }
  return out.sort();
}

function resolveRelativeImport(fromFile, specifier) {
  const base = resolve(dirname(fromFile), specifier.replace(/\.js$/, ""));
  const candidates = [`${base}.ts`, resolve(base, "index.ts")];
  for (const cand of candidates) {
    try {
      if (statSync(cand).isFile()) return cand;
    } catch {
      // continue
    }
  }
  return null;
}

const files = collectSourceFiles(SRC_DIR);
const runtimeGraph = new Map();
const typeOnlyGraph = new Map();
const violations = [];

const FORBIDDEN_EXTERNAL = new Set(["decimal.js", "date-fns"]);

for (const file of files) {
  const rel = relative(ROOT, file).replace(/\\/g, "/");
  const text = readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

  const runtimeEdges = new Set();
  const typeEdges = new Set();

  for (const stmt of sf.statements) {
    let specifier;
    let isTypeOnly = false;

    if (ts.isImportDeclaration(stmt) && ts.isStringLiteral(stmt.moduleSpecifier)) {
      specifier = stmt.moduleSpecifier.text;
      const clause = stmt.importClause;
      if (clause) {
        if (clause.isTypeOnly) {
          isTypeOnly = true;
        } else if (
          !clause.name &&
          clause.namedBindings &&
          ts.isNamedImports(clause.namedBindings) &&
          clause.namedBindings.elements.length > 0 &&
          clause.namedBindings.elements.every((el) => el.isTypeOnly)
        ) {
          isTypeOnly = true;
        }
      }
    } else if (ts.isExportDeclaration(stmt) && stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
      specifier = stmt.moduleSpecifier.text;
      if (stmt.isTypeOnly) {
        isTypeOnly = true;
      } else if (
        stmt.exportClause &&
        ts.isNamedExports(stmt.exportClause) &&
        stmt.exportClause.elements.length > 0 &&
        stmt.exportClause.elements.every((el) => el.isTypeOnly)
      ) {
        isTypeOnly = true;
      }
    }

    if (!specifier) continue;

    if (!specifier.startsWith(".")) {
      if (!isTypeOnly || FORBIDDEN_EXTERNAL.has(specifier) || specifier.startsWith("node:")) {
        violations.push(`${rel}: forbidden external/runtime import "${specifier}"`);
      }
      continue;
    }

    const target = resolveRelativeImport(file, specifier);
    if (!target) {
      violations.push(`${rel}: unresolved relative import "${specifier}"`);
      continue;
    }
    const targetRel = relative(ROOT, target).replace(/\\/g, "/");

    if (target === PUBLIC_ROOT && file !== PUBLIC_ROOT) {
      violations.push(`${rel}: internal module must not import from public root src/index.ts`);
    }

    if (rel === "src/modules/function/token-bucket.ts") {
      if (
        targetRel === "src/modules/function/stream-map.ts" ||
        targetRel === "src/modules/function/stream-batch.ts" ||
        targetRel === "src/modules/function/stream-internal.ts"
      ) {
        violations.push(`${rel}: token-bucket must not depend on stream module "${targetRel}"`);
      }
    }

    if (isTypeOnly) {
      typeEdges.add(targetRel);
    } else {
      runtimeEdges.add(targetRel);
    }
  }

  runtimeGraph.set(rel, [...runtimeEdges].sort());
  typeOnlyGraph.set(rel, [...typeEdges].sort());
}

// Detect runtime cycles via 3-color DFS (0=unvisited, 1=visiting, 2=done)
const color = new Map();
const stack = [];
const cycles = [];

function dfs(node) {
  color.set(node, 1);
  stack.push(node);
  for (const next of runtimeGraph.get(node) ?? []) {
    const state = color.get(next) ?? 0;
    if (state === 1) {
      const idx = stack.indexOf(next);
      cycles.push([...stack.slice(idx), next].join(" -> "));
    } else if (state === 0) {
      dfs(next);
    }
  }
  stack.pop();
  color.set(node, 2);
}

for (const node of runtimeGraph.keys()) {
  if ((color.get(node) ?? 0) === 0) dfs(node);
}

for (const cycle of cycles) {
  violations.push(`Runtime circular dependency: ${cycle}`);
}

let totalRuntimeEdges = 0;
let totalTypeEdges = 0;
for (const edges of runtimeGraph.values()) totalRuntimeEdges += edges.length;
for (const edges of typeOnlyGraph.values()) totalTypeEdges += edges.length;

if (violations.length > 0) {
  console.error("FAIL: Module boundary violations detected:");
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log(
  `Module boundaries verified: ${files.length} source files, ${totalRuntimeEdges} runtime edges, ${totalTypeEdges} type-only edges, 0 runtime cycles, 0 boundary violations.`,
);
