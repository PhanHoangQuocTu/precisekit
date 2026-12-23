// Prepares a JSR-publishable staging tree under `.release/jsr/` with explicit `.ts` relative
// import specifiers required by `deno publish` (NodeNext TS source uses extensionless/directory imports).
// Compatible with both Node.js >=20 and Deno 2 (`node:*` built-ins).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const outDir = resolve(root, ".release/jsr");

const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const jsr = JSON.parse(readFileSync(join(root, "jsr.json"), "utf8"));
if (jsr.name !== pkg.name || jsr.version !== pkg.version) {
  throw new Error(`jsr.json (${jsr.name}@${jsr.version}) does not match package.json (${pkg.name}@${pkg.version})`);
}

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

for (const file of ["jsr.json", "README.md", "llms.txt", "CHANGELOG.md", "SECURITY.md", "LICENSE", "THIRD_PARTY_NOTICES.md"]) {
  cpSync(join(root, file), join(outDir, file));
}

const tsFiles = [];
function copyTsTree(srcDir, dstDir) {
  mkdirSync(dstDir, { recursive: true });
  for (const entry of readdirSync(srcDir, { withFileTypes: true })) {
    if (entry.name === "__tests__") continue;
    const srcPath = join(srcDir, entry.name);
    const dstPath = join(dstDir, entry.name);
    if (entry.isDirectory()) {
      copyTsTree(srcPath, dstPath);
    } else if (entry.isFile() && entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) {
      cpSync(srcPath, dstPath);
      tsFiles.push(dstPath);
    }
  }
}

copyTsTree(join(root, "src"), join(outDir, "src"));

function resolveTsSpecifier(filePath, specifier) {
  if (!specifier.startsWith(".")) return specifier;
  if (specifier.endsWith(".ts")) return specifier;
  const baseDir = dirname(filePath);
  const direct = resolve(baseDir, `${specifier}.ts`);
  if (existsSync(direct) && statSync(direct).isFile()) return `${specifier}.ts`;
  const indexFile = resolve(baseDir, specifier, "index.ts");
  if (existsSync(indexFile) && statSync(indexFile).isFile()) {
    return specifier.endsWith("/") ? `${specifier}index.ts` : `${specifier}/index.ts`;
  }
  throw new Error(`Unable to resolve JSR relative import "${specifier}" from ${filePath}`);
}

const SPECIFIER_RE = /(\bfrom\s+|export\s+\*\s+from\s+|import\s*\(\s*)(["'])(\.[^"']+)(\2)/g;
let rewritten = 0;

for (const filePath of tsFiles) {
  const original = readFileSync(filePath, "utf8");
  const updated = original.replace(SPECIFIER_RE, (_match, prefix, quote, spec, closeQuote) => {
    const resolved = resolveTsSpecifier(filePath, spec);
    if (resolved !== spec) rewritten++;
    return `${prefix}${quote}${resolved}${closeQuote}`;
  });
  if (updated !== original) writeFileSync(filePath, updated, "utf8");
}

for (const [subpath, target] of Object.entries(jsr.exports ?? {})) {
  const fullTarget = resolve(outDir, target);
  if (!existsSync(fullTarget)) {
    throw new Error(`jsr.json export "${subpath}" points to missing staged file ${target}`);
  }
}

console.log(`Prepared JSR staging tree for ${jsr.name}@${jsr.version}: ${tsFiles.length} TypeScript files, ${rewritten} relative imports resolved.`);
