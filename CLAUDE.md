# CLAUDE.md — @fatdevcon/precisekit

> Repository-wide instructions for Claude Code. This is a **published, zero-runtime-dependency TypeScript utility library**, not an application. Prioritize correctness, public SemVer 2.0.0 compatibility, security, clean consumer bundles, and machine-verified quality. Also follow the shared cross-agent guide in `.agents/rules/precisekit-guidelines.md` and `.agents/skills/karpathy-guidelines/SKILL.md`.

## Project facts — verify against the working tree

- **Package & layout:** `@fatdevcon/precisekit`; public entry `src/index.ts`; modular implementation under `src/modules/`; curated subpath barrels under `src/entries/`; shared internals under `src/utils/`; types under `src/types/`; domain-organized tests under `src/__tests__/<domain>/`.
- **Stack & build:** TypeScript (TS 7 native + TS 6, 7 strict compiler checks + `tsconfig.test.json`), `tsup` two-pass ESM/CJS (`minify: false`, `treeshake: true`; Pass 1 standalone `dist/index.*` with `splitting: false`, Pass 2 16 subpaths `dist/subpaths/*` with `splitting: true`), Rollup DTS, Jest (enforced global coverage thresholds), recursive Bun discovery (`scripts/run-bun-tests.mjs`), Deno, Chromium, Edge VM, ESLint, npm, CodeQL, GitHub Actions, static `docs/` site/playground/guides, and AI/registry metadata (`llms.txt`, `docs/llms-full.txt`, `context7.json`, `jsr.json`, `api-surface.json`, `api-signatures.json`).
- **Invariants:** **zero runtime dependencies** (`decimal.js` and `date-fns` are dev-only test oracles), `sideEffects: false`, readable unminified dist (never flip `minify` to shrink `dist`; measure real consumer bundles via `npm run test:bundle`), Node.js `>=20.0.0`, Bun, Deno, modern browsers, WinterCG/Edge, and strict **SemVer 2.0.0 (`1.x`)** locked by `api-surface.json` and `api-signatures.json`.
- Always read local `package.json` for authoritative version, scripts, exports, and engines.

## Risk tiers — match effort to scope (avoid wasted tokens)

| Tier | Scope | Required workflow |
| --- | --- | --- |
| **Tier 0 — Read-only** | Audits, reviews, analysis, Q&A | Read & report only. Do **not** edit files or bump version. |
| **Tier 1 — Patch (`1.x.y`)** | Bug/security fixes, test/docs/tooling hardening | Targeted Audit → concise inline plan → Implement → Verify & Self-Review → Zero Stale Info Gate (`docs:sync` + `test:site`). |
| **Tier 2 — Minor/Major (`1.x.0+` / `2.0.0`)** | New public APIs, subpaths, architectural or SEO upgrades | Full 6-Stage Lifecycle + formal `plans/vX.Y.Z/design.md` approved before editing code. |

## Six-stage release lifecycle

1. **Audit & review:** inspect `git status`, owning module, exports, tests, coverage/benchmark/bundle/security signals, and active docs before proposing changes.
2. **Plan:** state scope, edge cases, error contracts, compatibility/bundle risks, and verification gates (write `plans/vX.Y.Z/design.md` for Tier 2).
3. **Implement:** smallest cohesive change; keep pure/platform-neutral, immutable, Unicode/prototype-safe, exact numeric semantics, and tree-shakeable.
4. **Verify & self-review gate:** run risk-scaled checks (`npm run check`, `docs:sync`, `test:package`, `test:docs`, `test:site`, `test:bun`, `audit`, `test:tarball`), then critically review `git diff` for edge cases, ReDoS/CodeQL hazards, CSS/HTML semantics, and error diagnostics. Fix any issue immediately and re-verify before reporting done.
5. **Zero stale info gate:** ensure no active file retains an outdated version, count, or invalid import (historical files stay immutable). Bump version **once** per completed logical update.
6. **Growth, SEO & owner attribution (+ post-release check):** preserve and strengthen `npmjs.com` discoverability, Technical SEO, AI discovery files, and owner entity attribution (`Phan Hoàng Quốc Tú`). Never commit, tag, push, or publish without explicit user permission; once authorized and released, verify live CI, `0` Open CodeQL alerts, npm `latest` + provenance, and GitHub Pages `200 OK`.

## Stop / escalate rules

- Stop and report evidence if any verification gate fails, a SemVer break is implied, or a check cannot run locally (report `NOT RUN (CI)` honestly for `test:browser` / `test:deno` when Chromium/Deno are absent).
- Never silence failing assertions, bypass TypeScript/ESLint/CodeQL checks, or introduce runtime dependencies without explicit maintainer approval.
- Final delivery report: **Changes | Version old -> new | Verification: pass/fail/not run | Bundle/dependency impact | Risks**.

## Canonical detailed rules (`.claude/rules/*.md`)

Read only the task-relevant rules; do not duplicate their details here:

- `01-architecture.md` — module boundaries, subpaths, private vs public API.
- `02-reliability-and-security.md` — 15 `ERR_*` codes, prototype/ReDoS safety, async cleanup.
- `05-npm-package-and-bundle.md` — two-pass build, exports, tree-shaking, tarball allowlist.
- `06-verification.md` — exact commands, self-review checklist, regression matrix.
- `07-release-and-documentation.md` — SemVer `1.x`, zero-stale-info gate, post-release checks.
- `08-typescript-and-runtime.md` — TS 7/6 declarations, Node 20+/Bun/Deno/Edge portability.
- `09-utility-function-contracts.md` — dates/DST, Unicode text, collections, async contracts.
- `10-exact-numeric-engine.md` — BigInt/decimal precision, return kinds, error invariants.
- `11-growth-seo-and-attribution.md` — `npmjs.com`, Technical SEO, AI discovery, owner entity tracking.

**Precedence:** verified source code and published SemVer contracts override prose examples. Flag discrepancies rather than silently rewriting contracts.

## Maintenance verification

Consult the ownership map in `.agents/rules/precisekit-guidelines.md` before editing domain barrels. Use `.agents/acceptance.md` for runtime scenarios, `npm run verify:agents` for static checks and `bash scripts/release.sh --verify-only` for local preflight. Publication requires separate authorization.
