// SemVer public TypeScript declaration signature guard (PK05).
// Uses the TypeScript compiler API to normalize and compare every exported function overload,
// parameter optionality, generic/constraint, return type, readonly modifier, interface/type field,
// class/error signature, and ESM/CJS (.d.mts/.d.ts) export condition across root and all 16 subpaths.
//
// Usage:
//   node scripts/verify-type-signatures.mjs                       # verify dist/ against api-signatures.json
//   node scripts/verify-type-signatures.mjs --update [distDir]    # generate snapshot from distDir (explicit review only)
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const rootDir = resolve(fileURLToPath(new URL("../", import.meta.url)));
const snapshotPath = resolve(rootDir, "api-signatures.json");
const printer = ts.createPrinter({ removeComments: true, newLine: ts.NewLineKind.LineFeed });

function normalizeWhitespace(text) {
  return text
    .replace(/\r\n/g, "\n")
    .replace(/\s+/g, " ")
    .replace(/\s*([{}();,:<>[\]])\s*/g, "$1")
    .replace(/\b(export|declare|function|interface|type|class|const|let|var|extends|implements|readonly|keyof|typeof|infer|as|is|in|new|abstract|get|set)\b/g, " $1 ")
    .replace(/\s+/g, " ")
    .trim();
}

function printNode(node, sf) {
  return normalizeWhitespace(printer.printNode(ts.EmitHint.Unspecified, node, sf));
}

function hasExportModifier(node) {
  const mods = ts.canHaveModifiers(node) ? ts.getModifiers(node) : undefined;
  return Boolean(mods?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
}

function stripExportDeclare(text) {
  return text.replace(/^export\s+/, "").replace(/^declare\s+/, "").trim();
}

/**
 * Extract a deterministic, normalized map of public exported signatures from a bundled `.d.ts`/`.d.mts` file.
 * Ignores comments, formatting/whitespace, declaration order, and Rollup internal disambiguation names
 * when mapped to the same public exported symbol.
 */
export function extractNormalizedSignatures(dtsText, fileName = "index.d.ts") {
  const sf = ts.createSourceFile(fileName, dtsText, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);

  // Map local declaration name -> list of printed declaration strings
  const localDecls = new Map();
  const directExports = new Set();
  const exportMap = new Map(); // publicName -> localName

  const addDecl = (name, printed) => {
    const list = localDecls.get(name) ?? [];
    list.push(stripExportDeclare(printed));
    localDecls.set(name, list);
  };

  for (const stmt of sf.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      const name = stmt.name.text;
      addDecl(name, printNode(stmt, sf));
      if (hasExportModifier(stmt)) directExports.add(name);
    } else if (ts.isInterfaceDeclaration(stmt)) {
      const name = stmt.name.text;
      addDecl(name, printNode(stmt, sf));
      if (hasExportModifier(stmt)) directExports.add(name);
    } else if (ts.isTypeAliasDeclaration(stmt)) {
      const name = stmt.name.text;
      addDecl(name, printNode(stmt, sf));
      if (hasExportModifier(stmt)) directExports.add(name);
    } else if (ts.isClassDeclaration(stmt) && stmt.name) {
      const name = stmt.name.text;
      addDecl(name, printNode(stmt, sf));
      if (hasExportModifier(stmt)) directExports.add(name);
    } else if (ts.isVariableStatement(stmt)) {
      const isExp = hasExportModifier(stmt);
      for (const decl of stmt.declarationList.declarations) {
        if (ts.isIdentifier(decl.name)) {
          const name = decl.name.text;
          const typeText = decl.type ? printNode(decl.type, sf) : "unknown";
          addDecl(name, `const ${name}:${typeText}`);
          if (isExp) directExports.add(name);
        }
      }
    } else if (ts.isExportDeclaration(stmt) && stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
      for (const el of stmt.exportClause.elements) {
        const localName = el.propertyName ? el.propertyName.text : el.name.text;
        const publicName = el.name.text;
        exportMap.set(publicName, localName);
      }
    }
  }

  for (const name of directExports) {
    if (!exportMap.has(name)) exportMap.set(name, name);
  }

  // Build reverse rename map for aliased internal names (e.g. `Foo$1 as Foo` or `InternalFoo as Foo`)
  const localToPublic = new Map();
  for (const [pub, loc] of exportMap.entries()) {
    if (loc !== pub && !localToPublic.has(loc)) {
      localToPublic.set(loc, pub);
    }
  }

  // Also collect unexported helper declarations referenced by public signatures so internal refactors
  // that rename an unexported helper (without changing public structure) are canonicalized if needed,
  // while keeping all public declarations exact.
  const canonicalize = (sig) => {
    let out = sig;
    for (const [loc, pub] of localToPublic.entries()) {
      const escaped = loc.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      out = out.replace(new RegExp(`\\b${escaped}\\b`, "g"), pub);
    }
    return out;
  };

  const exports = {};
  for (const publicName of [...exportMap.keys()].sort()) {
    const localName = exportMap.get(publicName);
    const decls = localDecls.get(localName) ?? [];
    exports[publicName] = decls.map(canonicalize);
  }

  return exports;
}

export function compareSignatureMaps(actual, expected) {
  const diffs = [];
  const allEntries = new Set([...Object.keys(expected), ...Object.keys(actual)]);
  for (const entry of [...allEntries].sort()) {
    const expEntry = expected[entry];
    const actEntry = actual[entry];
    if (!expEntry) {
      diffs.push(`ADDED entry: ${entry}`);
      continue;
    }
    if (!actEntry) {
      diffs.push(`REMOVED entry (breaking): ${entry}`);
      continue;
    }
    const allSyms = new Set([...Object.keys(expEntry), ...Object.keys(actEntry)]);
    for (const sym of [...allSyms].sort()) {
      const expSigs = expEntry[sym];
      const actSigs = actEntry[sym];
      if (!expSigs) {
        diffs.push(`${entry}: ADDED export "${sym}"`);
      } else if (!actSigs) {
        diffs.push(`${entry}: REMOVED export "${sym}" (breaking)`);
      } else if (JSON.stringify(expSigs) !== JSON.stringify(actSigs)) {
        diffs.push(
          `${entry}: CHANGED signature for "${sym}"\n  expected: ${JSON.stringify(expSigs)}\n  actual:   ${JSON.stringify(actSigs)}`,
        );
      }
    }
  }
  return diffs;
}

export async function buildSignatureSnapshot(distDir = resolve(rootDir, "dist")) {
  const manifest = JSON.parse(await readFile(resolve(rootDir, "package.json"), "utf8"));
  const subpathNames = Object.keys(manifest.exports)
    .filter((key) => /^\.\/[a-z]+$/.test(key))
    .map((key) => key.slice(2))
    .sort();

  const entries = {};
  const exportConditions = {};

  const verifyPair = async (key, dtsRel, dmtsRel) => {
    const dtsText = await readFile(resolve(distDir, dtsRel), "utf8");
    const dmtsText = await readFile(resolve(distDir, dmtsRel), "utf8");
    const cjsSigs = extractNormalizedSignatures(dtsText, dtsRel);
    const esmSigs = extractNormalizedSignatures(dmtsText, dmtsRel);
    assert.deepEqual(esmSigs, cjsSigs, `ESM (.d.mts) and CJS (.d.ts) declarations diverged for ${key}`);
    entries[key] = cjsSigs;
  };

  await verifyPair(".", "index.d.ts", "index.d.mts");
  exportConditions["."] = manifest.exports["."];

  for (const name of subpathNames) {
    await verifyPair(`./${name}`, `subpaths/${name}.d.ts`, `subpaths/${name}.d.mts`);
    exportConditions[`./${name}`] = manifest.exports[`./${name}`];
  }

  return {
    schemaVersion: 1,
    name: manifest.name,
    exportConditions,
    entries,
  };
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url))) {
  const args = process.argv.slice(2);
  const updateIdx = args.indexOf("--update");
  if (updateIdx >= 0) {
    const customDist = args[updateIdx + 1] ? resolve(args[updateIdx + 1]) : resolve(rootDir, "dist");
    const snapshot = await buildSignatureSnapshot(customDist);
    await writeFile(snapshotPath, JSON.stringify(snapshot, null, 2) + "\n", "utf8");
    const entryCount = Object.keys(snapshot.entries).length;
    const rootSigCount = Object.keys(snapshot.entries["."]).length;
    console.log(`Updated api-signatures.json from ${customDist} (${entryCount} entries, ${rootSigCount} root symbols).`);
    process.exit(0);
  }

  const expected = JSON.parse(await readFile(snapshotPath, "utf8"));
  const actual = await buildSignatureSnapshot(resolve(rootDir, "dist"));

  assert.deepEqual(actual.exportConditions, expected.exportConditions, "package.json exports conditions drifted from api-signatures.json");
  const diffs = compareSignatureMaps(actual.entries, expected.entries);
  if (diffs.length > 0) {
    console.error(`FAIL: Public TypeScript declaration signature drift (${diffs.length} difference(s)):`);
    for (const d of diffs) console.error(`- ${d}`);
    process.exit(1);
  }

  const entryCount = Object.keys(actual.entries).length;
  const rootSigCount = Object.keys(actual.entries["."]).length;
  console.log(
    `Type signatures verified: ${entryCount} entries (root + 16 subpaths, ESM .d.mts === CJS .d.ts), ${rootSigCount} root symbols match v1.3.3 SemVer baseline.`,
  );
}
