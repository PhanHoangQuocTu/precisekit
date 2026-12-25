# AGENTS.md — AI Agent Instructions for @fatdevcon/precisekit

This repository is a **published, zero-runtime-dependency TypeScript utility library**, not an application. Follow the shared engineering guide in `.agents/rules/precisekit-guidelines.md` (with `.agents/skills/karpathy-guidelines/SKILL.md`) and the canonical rules in `.claude/rules/*.md`.

## Project context (verify against local working tree)

- Public entry `src/index.ts`; modular implementation under `src/modules/` (see module map in `.agents/rules/precisekit-guidelines.md`); curated subpath barrels under `src/entries/` (16 domain subpaths); domain-organized tests under `src/__tests__/<domain>/`.
- JS builds: **tsup** (two-pass ESM/CJS, `minify: false`, `treeshake: true`); declarations: **Rollup DTS**; tests: **Jest** (enforced coverage thresholds) + recursive **Bun** discovery (`scripts/run-bun-tests.mjs`), Edge VM, Deno, Chromium, targeted mutation testing (`scripts/verify-mutations.mjs`), statistical internal benchmarks (`scripts/benchmark.mjs`, `scripts/benchmark-csv-matrix.mjs`), isolated per-workload memory profiling (`scripts/benchmark-memory.mjs`), and isolated private competitive benchmarks (`benchmarks/competitive/`, never published); checks: dual TypeScript (`typescript-native` TS 7 + TS 6 on both `tsconfig.json` and `tsconfig.test.json`), ESLint, module boundary guard (`scripts/verify-module-boundaries.mjs`), `api-surface.json` + `api-signatures.json` SemVer locks, and CodeQL.
- Release artifacts include npm package metadata, `jsr.json`, `CHANGELOG.md`, `README.md`, `llms.txt`, `context7.json`, static `docs/` (site, playground bundle, 13 SEO guides, `humans.txt`, `llms-full.txt`, `sitemap.xml`, `bundle-data.json`).
- Supported runtimes: **Node.js >=20**, Bun, Deno, modern browsers through bundlers, and WinterCG/Edge under strict **SemVer 2.0.0 (`1.x`)**.
- Invariant: **zero runtime dependencies** (`decimal.js` and `date-fns` are dev-only test oracles). Always read local `package.json` for authoritative metadata.

## Risk tiers & six-stage workflow

Scale effort to risk so small tasks stay fast and token-efficient:
- **Tier 0 (Read-only / Audit / Q&A):** inspect & report only; no file edits or version bump.
- **Tier 1 (Patch `1.x.y`):** targeted audit → concise inline plan → implement → verify & self-review → zero-stale-info gate.
- **Tier 2 (Minor/Major `1.x.0+` / `2.0.0`):** full 6-stage lifecycle with `plans/vX.Y.Z/design.md` approved before editing code.

Six stages for code/release tasks:
1. **Audit & review** relevant source, tests, exports, security/bundle signals, and active docs.
2. **Plan** edge cases, error codes, compatibility, and verification gates.
3. **Implement** the smallest coherent change without adding runtime dependencies or unrelated refactors.
4. **Verify & self-review** using real project scripts, then critically audit `git diff` (logic, ReDoS/CodeQL, CSS/HTML, error messages); fix issues immediately and re-verify.
5. **Zero stale info & single version bump** once per completed logical update across all active manifests, docs, guides, `llms.txt`, `jsr.json`, and templates (keep historical files immutable).
6. **Growth, SEO & owner attribution** (`npmjs.com`, Technical SEO, AI discovery, owner entity `Phan Hoàng Quốc Tú`). Report **Changes | Version old -> new | Tests pass/fail/not run | Bundle/dependency impact | Risks**.

## Absolute constraints

- No silent precision loss, unannounced breaking changes, swallowed errors, weakened tests/types, mutable caller data, prototype pollution, or ReDoS regexes.
- No runtime dependencies, telemetry, global/prototype patches, or import-time Node/browser globals.
- Never `npm publish`, tag, push, commit, force-reset, or overwrite unrelated files without explicit user permission. Never claim an unexecuted check passed; label missing local runtimes (`test:browser`, `test:deno`) as `NOT RUN (CI)`.

## Focused canonical rules — read on demand

| When working on... | Read |
| --- | --- |
| Module structure, exports, refactors | `.claude/rules/01-architecture.md` |
| Validation, errors, security, cancellation | `.claude/rules/02-reliability-and-security.md` |
| Build/package metadata, imports, bundle weight | `.claude/rules/05-npm-package-and-bundle.md` |
| Production tests, self-review gate, stop/escalate | `.claude/rules/06-verification.md` |
| Version/release/docs sync, zero-stale & post-release | `.claude/rules/07-release-and-documentation.md` |
| TS types, portability, ESM/CJS `.d.ts` | `.claude/rules/08-typescript-and-runtime.md` |
| New or modified generic utility behavior | `.claude/rules/09-utility-function-contracts.md` |
| Decimal, BigInt, numeric formatting, precision | `.claude/rules/10-exact-numeric-engine.md` |
| `npmjs.com`, SEO, AI discovery, owner entity tracking | `.claude/rules/11-growth-seo-and-attribution.md` |

## Maintenance verification

Consult the ownership map in `.agents/rules/precisekit-guidelines.md` before editing domain barrels. Use `.agents/acceptance.md` for runtime scenarios, `npm run verify:agents` for static checks and `bash scripts/release.sh --verify-only` for local preflight. Publication requires separate authorization.
