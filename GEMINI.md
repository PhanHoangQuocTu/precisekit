# GEMINI.md — Antigravity / Gemini Instructions for @fatdevcon/precisekit

This repository is a **published, zero-runtime-dependency TypeScript utility library** (`@fatdevcon/precisekit`).

## Authoritative shared guidelines

Read and follow these repository files directly (plain-text paths, no include syntax required):

1. **Shared engineering guide, module map & commands:** `.agents/rules/precisekit-guidelines.md`
2. **Behavioral skill (Karpathy principles):** `.agents/skills/karpathy-guidelines/SKILL.md`
3. **Cross-agent overview:** `AGENTS.md` and `CLAUDE.md`
4. **Canonical domain rules (read on demand):** `.claude/rules/01-architecture.md`, `02-reliability-and-security.md`, `05-npm-package-and-bundle.md`, `06-verification.md`, `07-release-and-documentation.md`, `08-typescript-and-runtime.md`, `09-utility-function-contracts.md`, `10-exact-numeric-engine.md`, `11-growth-seo-and-attribution.md`

## Non-negotiable guardrails

- Read local `package.json` for the authoritative version, scripts, exports, and engines.
- Preserve **zero runtime dependencies**, `sideEffects: false`, strict **SemVer 2.0.0 (`1.x`)** (`api-surface.json` + `api-signatures.json`), exact decimal/BigInt math, and Node >=20 / Bun / Deno / Chromium / Edge portability.
- Never run `git commit`, `git push`, `git tag`, `git reset --hard`, `npm publish`, or modify remote settings without explicit user permission.
- Report only executed verification results honestly (`PASS` / `FAIL` / `NOT RUN (CI)`).

## Maintenance verification

Consult the ownership map in `.agents/rules/precisekit-guidelines.md` before editing domain barrels. Use `.agents/acceptance.md` for runtime scenarios, `npm run verify:agents` for static checks and `bash scripts/release.sh --verify-only` for local preflight. Publication requires separate authorization.
