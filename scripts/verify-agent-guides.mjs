// Automated verification for shared Codex / Claude Code / Antigravity agent instructions (PK09).
// Validates:
//   1. Required entrypoints, shared rule file, and local karpathy-guidelines SKILL.md exist.
//   2. Every `npm run <script>` mentioned in agent docs matches a real script in package.json.
//   3. Every backticked concrete repo path (`src/...`, `scripts/...`, `.claude/...`, `.agents/...`, `api-*.json`, `tsconfig*.json`) exists.
//   4. No stale hardcoded previous-patch version numbers appear in active agent guides.
//   5. Agent configuration files are NOT included in package.json#files (npm tarball cleanliness).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(process.cwd());
const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
const scripts = new Set(Object.keys(pkg.scripts ?? {}));
const violations = [];

const REQUIRED_FILES = [
  ".agents/acceptance.md",
  "AGENTS.md",
  "CLAUDE.md",
  "GEMINI.md",
  ".agents/rules/precisekit-guidelines.md",
  ".agents/skills/karpathy-guidelines/SKILL.md",
];

for (const rel of REQUIRED_FILES) {
  if (!existsSync(resolve(ROOT, rel))) {
    violations.push(`Missing required agent guide file: ${rel}`);
  }
}

const claudeRuleFiles = readdirSync(resolve(ROOT, ".claude/rules"))
  .filter((f) => f.endsWith(".md"))
  .map((f) => `.claude/rules/${f}`)
  .sort();

const shared = resolve(ROOT, ".agents/rules/precisekit-guidelines.md");
for (const id of ["01", "02", "05", "06", "07", "08", "09", "10", "11"]) {
  const rule = claudeRuleFiles.find(file => file.startsWith(".claude/rules/" + id + "-"));
  if (!rule || !existsSync(shared) || !readFileSync(shared, "utf8").includes(rule)) {
    violations.push("Missing canonical rule or reference " + id);
  }
}
const allGuideFiles = [...REQUIRED_FILES, ...claudeRuleFiles];

// Ensure SKILL.md has valid frontmatter with name: karpathy-guidelines
const skillPath = resolve(ROOT, ".agents/skills/karpathy-guidelines/SKILL.md");
if (existsSync(skillPath)) {
  const skillText = readFileSync(skillPath, "utf8");
  const header = skillText.replaceAll("\r\n", "\n").match(/^---\n([\s\S]*?)\n---\n/)?.[1] ?? "";
  if (!/^name: karpathy-guidelines$/m.test(header) || !/^description: (?:>-?\n  \S|[a-zA-Z])/m.test(header)) {
    violations.push(".agents/skills/karpathy-guidelines/SKILL.md is missing valid YAML frontmatter with `name: karpathy-guidelines`");
  }
}

// Verify each entrypoint points to the shared guide & skill
for (const entry of ["AGENTS.md", "CLAUDE.md", "GEMINI.md"]) {
  const p = resolve(ROOT, entry);
  if (!existsSync(p)) continue;
  const text = readFileSync(p, "utf8");
  if (!text.includes(".agents/rules/precisekit-guidelines.md")) {
    violations.push(`${entry}: must reference .agents/rules/precisekit-guidelines.md`);
  }
  if (!text.includes(".agents/skills/karpathy-guidelines/SKILL.md")) {
    violations.push(`${entry}: must reference .agents/skills/karpathy-guidelines/SKILL.md`);
  }
}

// Verify backticked concrete file paths and npm scripts in all guide files
const PATH_PREFIXES = ["src/", "scripts/", ".claude/", ".agents/", ".github/", "tsconfig", "api-"];

for (const rel of allGuideFiles) {
  const full = resolve(ROOT, rel);
  if (!existsSync(full)) continue;
  const text = readFileSync(full, "utf8");

  // Check `npm run <script>` references
  for (const match of text.matchAll(/npm run ([a-zA-Z0-9:_-]+)/g)) {
    const scriptName = match[1];
    if (!scripts.has(scriptName)) {
      violations.push(`${rel}: references unknown npm script "npm run ${scriptName}"`);
    }
  }

  // Check concrete backticked repo paths (skip globs containing *, placeholders containing < or {, or dist/ build outputs)
  for (const match of text.matchAll(/`([^`\n]+)`/g)) {
    const token = match[1].trim();
    for (const [, path] of token.matchAll(/(?:^|\s)(?:node|bash|npx jest) (scripts\/[\w./-]+|src\/[\w./-]+)/g)) {
      if (!existsSync(resolve(ROOT, path))) violations.push(rel + ": invalid command path " + path);
    }
    const group = token.match(/^((?:src|scripts)\/[\w/-]*)\{([\w,-]+)\}(\.ts)$/);
    if (group) {
      for (const file of group[2].split(",")) {
        const path = group[1] + file + group[3];
        if (!existsSync(resolve(ROOT, path))) violations.push(rel + ": broken module map " + path);
      }
    }
    if (token.includes(" ") || token.includes("*") || token.includes("<") || token.includes("{") || token.includes("#")) {
      continue;
    }
    if (!PATH_PREFIXES.some((prefix) => token.startsWith(prefix))) continue;
    const cleaned = token.replace(/\/$/, "");
    if (!existsSync(resolve(ROOT, cleaned))) {
      violations.push(`${rel}: broken local path reference \`${token}\``);
    }
  }

  // Check for hardcoded stale minor/patch version numbers (ignore 1.x / 1.0.0 / 2.0.0 SemVer policy prose, and allow historical domain-intro headings like v1.4.0)
  for (const match of text.matchAll(/(?<!v)\b1\.[3-9]\.[0-9]+\b/g)) {
    if (match[0] !== pkg.version) {
      violations.push(`${rel}: contains hardcoded stale version "${match[0]}" (current package.json version is "${pkg.version}")`);
    }
  }
}

// Verify agent config files cannot leak into npm tarball allowlist
const allowedFiles = new Set(pkg.files ?? []);
for (const forbidden of [".agents", ".claude", "AGENTS.md", "CLAUDE.md", "GEMINI.md"]) {
  if ([...allowedFiles].some(file => file === forbidden || file.startsWith(forbidden + "/") || ["*", "**", "."].includes(file))) {
    violations.push(`package.json#files must not publish internal agent config "${forbidden}"`);
  }
}

if (violations.length > 0) {
  console.error("FAIL: Agent guide verification failed:");
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

console.log(
  `Agent guides verified (static): ${allGuideFiles.length} files (Codex, Claude Code, Antigravity + karpathy-guidelines skill + ${claudeRuleFiles.length} canonical rules), 0 broken paths/scripts, 0 stale versions.`,
);
