// Runs every example in docs/api-data.js (entries marked `run: false` are illustrative) against the built package and compares the
// result with the trailing `// expected` comment. Run after `npm run build`.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { inspect } from "node:util";
import { runInThisContext } from "node:vm";
import { GROUPS } from "../docs/api-data.js";

const require = createRequire(import.meta.url);
const api = require("../dist/index.js");

// Find a `//` comment that is not inside a string literal.
const splitComment = (line) => {
  let quote = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if (ch === "/" && line[i + 1] === "/") return [line.slice(0, i).trimEnd(), line.slice(i + 2).trim()];
  }
  return [line, ""];
};

const balanced = (code) => {
  let depth = 0;
  let quote = null;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
    } else if (ch === '"' || ch === "'" || ch === "`") quote = ch;
    else if ("([{".includes(ch)) depth++;
    else if (")]}".includes(ch)) depth--;
  }
  return depth === 0 && !quote;
};

/** Split an example into statements, each with the expectation written after it. */
const parse = (example) => {
  const statements = [];
  let buffer = "";
  for (const raw of example.split("\n")) {
    const [code, comment] = splitComment(raw);
    if (!buffer && code.trim() === "" && comment) {
      // a comment-only line continues the expectation of the previous statement
      const last = statements[statements.length - 1];
      if (last) last.expected = `${last.expected ?? ""} ${comment}`.trim();
      continue;
    }
    buffer += (buffer ? "\n" : "") + code;
    if (balanced(buffer) && /[;}]\s*$/.test(buffer)) {
      statements.push({ code: buffer, expected: comment || undefined });
      buffer = "";
    } else if (comment && balanced(buffer)) {
      statements.push({ code: buffer, expected: comment });
      buffer = "";
    }
  }
  if (buffer.trim()) statements.push({ code: buffer, expected: undefined });
  return statements;
};

const normalize = (text) =>
  text
    .replace(/\[Object: null prototype\] /g, "")
    .replace(/\s+\([^)]*\)$/, "")
    .replace(/'((?:[^'\\"]|\\.)*)'/g, '"$1"')
    .replace(/\[\s+/g, "[")
    .replace(/\s+\]/g, "]")
    .replace(/\{\s+/g, "{ ")
    .replace(/\s+\}/g, " }")
    .replace(/\s+/g, " ")
    .trim();

const render = (value) =>
  normalize(inspect(value, { depth: 6, breakLength: Infinity, maxStringLength: null, maxArrayLength: null }));

const skip = (expected) => /^(e\.g\.|a uniform|1, 2,|pass |\d+, \d+, \d+ or)/.test(expected) || /^throws: pass/.test(expected);

const matches = (actual, expected) => {
  if (!expected.includes("…")) return actual === expected;
  const parts = expected.split("…");
  let at = 0;
  for (const part of parts) {
    const found = actual.indexOf(part, at);
    if (found < 0) return false;
    at = found + part.length;
  }
  return true;
};

const names = Object.keys(api);
const executeExample = (body) => {
  const previous = new Map(names.map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]));
  try {
    for (const name of names) Object.defineProperty(globalThis, name, { configurable: true, writable: true, value: api[name] });
    return runInThisContext(`(() => {${body}})()`, { timeout: 1_000 });
  } finally {
    for (const name of names) {
      const descriptor = previous.get(name);
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else delete globalThis[name];
    }
  }
};
let checked = 0;
let skipped = 0;
const failures = [];
const documented = new Set();

for (const group of GROUPS) {
  for (const fn of group.fns) {
    documented.add(fn.name);
    if (!names.includes(fn.name)) failures.push(`${fn.name}: documented but not exported`);
    if (!fn.params || !fn.returns && !fn.desc) failures.push(`${fn.name}: missing params or description`);
    for (const param of fn.params ?? []) {
      if (!param.name || !param.type || !param.desc) failures.push(`${fn.name}: incomplete parameter ${JSON.stringify(param)}`);
    }
    const statements = fn.run === false ? [] : parse(fn.ex);
    let setup = "";
    for (let i = 0; i < statements.length; i++) {
      const { code, expected } = statements[i];
      const isDeclaration = /^\s*(const|let|var|function|import|try|for|if)\b/.test(code) || /\bawait\b|window\./.test(code);
      if (!expected || isDeclaration || skip(expected)) {
        if (expected && skip(expected)) skipped++;
        if (isDeclaration && /\b(saveDraft|updatePosition|connect|fetchJson|fetch|AuthError|window)\b/.test(code)) continue;
        setup += `${code}\n`;
        continue;
      }
      const wantsThrow = expected.startsWith("throws");
      const body = `${setup}\nreturn (${code.replace(/;\s*$/, "")});`;
      try {
        const actual = executeExample(body);
        if (wantsThrow) {
          failures.push(`${fn.name}: expected a throw from \`${code}\` but got ${render(actual)}`);
        } else if (!matches(render(actual), normalize(expected))) {
          failures.push(`${fn.name}: \`${code.replace(/\s+/g, " ")}\` gave ${render(actual).slice(0, 120)} but the docs say ${normalize(expected).slice(0, 120)}`);
        }
        checked++;
      } catch (error) {
        if (wantsThrow) {
          const wanted = /ERR_[A-Z_]+/.exec(expected)?.[0];
          if (wanted && error.code !== wanted) failures.push(`${fn.name}: \`${code}\` threw ${error.code ?? error.message} instead of ${wanted}`);
          checked++;
        } else failures.push(`${fn.name}: \`${code.replace(/\s+/g, " ")}\` threw ${error.code ?? ""} ${error.message}`);
      }
    }
  }
}

for (const name of names) {
  if (!documented.has(name)) failures.push(`${name}: exported but not documented`);
}

// Verify every export listed in README.md's subpath imports table exists in that built subpath.
const readmeText = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const subpathRows = [...readmeText.matchAll(/\| `@fatdevcon\/precisekit\/([a-z]+)` \| ([^|]+) \|/g)];
assert.ok(subpathRows.length > 0, "README.md must list subpath import examples");
let subpathExportsChecked = 0;
for (const [, subpath, cell] of subpathRows) {
  const subModule = await import(new URL(`../dist/subpaths/${subpath}.mjs`, import.meta.url));
  const mentioned = [...cell.matchAll(/`([A-Za-z_$][\w$]*)`/g)].map((m) => m[1]);
  for (const fnName of mentioned) {
    subpathExportsChecked++;
    if (!(fnName in subModule)) {
      failures.push(`README.md subpath ./${subpath}: lists \`${fnName}\`, which is not exported by dist/subpaths/${subpath}.mjs`);
    }
  }
}

if (failures.length) {
  console.error(failures.join("\n"));
  assert.fail(`${failures.length} documentation problem(s)`);
}
console.log(`Documentation verified: ${documented.size} functions, ${checked} examples checked, ${skipped} skipped, ${subpathExportsChecked} README subpath references verified.`);
