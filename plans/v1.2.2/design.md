# PreciseKit `v1.2.2` — Engineering Quality, AI Agent Workflow & SEO/npmjs Discoverability Design

## 1. Objective & Scope (`1.2.1 -> 1.2.2`)

`v1.2.2` is a zero-breaking, patch-level quality & discoverability release focused on four concrete outcomes:

1. **Standardized, token-efficient AI Agent Engineering Workflow:** codify a 6-stage release discipline with 3 Risk Tiers, Policy-as-Code enforcement, Single Source of Truth across `CLAUDE.md` / `AGENTS.md` / `.claude/rules/*`, explicit Stop/Escalate gates, and Post-Release Verification.
2. **Branch Coverage & Automated Regression Locks:** raise branch coverage on the lowest-covered modules (`currency.ts`, `concurrent.ts`, `normalization/index.ts`), add automated Zero-Stale-Info & doc-import locks into `scripts/verify-site.mjs`, update `scripts/benchmark-baseline.json`, and run benchmark comparison in CI.
3. **npmjs.com, Technical SEO & Owner Entity Tracking:** sharpen `README.md` above-the-fold conversion for `npmjs.com`, add `WebSite` JSON-LD, `BreadcrumbList` + `dateModified` on all 6 static SEO guides, deterministic `<lastmod>` in `docs/sitemap.xml`, richer Schema.org `Person` (`jobTitle`, `knowsAbout`, `@id`, `sameAs`), and sync GitHub topics (`deno`, `jsr`).
4. **Strict SemVer 2.0.0 & Zero Runtime Dependencies:** preserve all 291 root exports, 15 curated subpaths, 15 `ERR_*` error codes, `sideEffects: false`, `minify: false`, and `0` vulnerabilities / `0` Open CodeQL alerts.

---

## 2. AI Agent Workflow Design (Anti-Bloat & Policy-as-Code)

### 2.1 Three Risk Tiers (Avoids Wasting Tokens on Small Tasks)

| Tier | Scope | Required Workflow |
| --- | --- | --- |
| **Tier 0 — Read-only** | Audits, reviews, Q&A, research | Inspect & report only. Never modify files or bump version. |
| **Tier 1 — Patch (`1.2.x`)** | Bug fixes, security fixes, test/docs hardening | Targeted Audit → concise inline plan → Implement → Verify + Self-Review → Zero Stale Gate (`docs:sync` + `test:site`). |
| **Tier 2 — Minor/Major (`1.3.0+`)** | New public APIs, subpaths, architectural or SEO upgrades | Full 6-Stage Lifecycle, formal `plans/vX.Y.Z/design.md` approved before coding. |

### 2.2 Six-Stage Release Lifecycle

1. **Stage 1 — System Audit & Review:** inspect current source, tests, coverage, benchmark, bundle data, security/CodeQL alerts, and active docs before planning.
2. **Stage 2 — Plan & Risk Review:** specify contract, edge cases, compatibility impact, and verification gates before editing code.
3. **Stage 3 — Focused Implementation:** smallest cohesive change adhering strictly to zero runtime dependencies, immutability, typed error codes, and tree-shaking.
4. **Stage 4 — Verify & Critical Self-Review Gate:** execute full risk-scaled checks (`check`, `docs:sync`, `test:package`, `test:docs`, `test:site`, `test:bun`, `audit`, `test:tarball`), then critically inspect `git diff` for logic bugs, ReDoS/CodeQL hazards, CSS/HTML semantics, and error message quality. Fix immediately and re-verify before reporting completion.
5. **Stage 5 — Zero Stale Info Gate:** verify zero outdated versions, counts, or broken import names across all active manifests, docs, guides, `llms.txt`, `context7.json`, `jsr.json`, `benchmark-baseline.json`, and templates (while keeping historical files immutable).
6. **Stage 6 — Growth, SEO, npmjs.com & Owner Attribution (+ Post-Release Verification):** uphold `npmjs.com` clarity, structured data (`SoftwareSourceCode`, `WebSite`, `TechArticle`, `BreadcrumbList`, `FAQPage`, `Person` `@id`/`sameAs`), AI discovery files, and — when explicitly authorized to release — verify live GitHub Actions CI, `0` Open CodeQL alerts, npm `latest` + provenance, and GitHub Pages `200 OK`.

### 2.3 Single Source of Truth & Policy-as-Code

- `CLAUDE.md` and `AGENTS.md` stay compact (~60–85 lines) and reference `.claude/rules/*.md` rather than duplicating prose.
- `.claude/rules/11-growth-seo-and-attribution.md` owns npmjs.com, Technical SEO, AI discovery, and Owner Entity standards.
- `scripts/verify-site.mjs` enforces version freshness, doc-import validity against `api-surface.json`, and Schema.org `Person` / `WebSite` / `BreadcrumbList` / `TechArticle` / `<lastmod>` automatically on every build and CI run.

---

## 3. Technical Changes

1. **AI Rules & Docs:** `CLAUDE.md`, `AGENTS.md`, `.claude/rules/06-verification.md`, `.claude/rules/07-release-and-documentation.md`, `.claude/rules/11-growth-seo-and-attribution.md`.
2. **Branch Coverage Hardening:** `src/__tests__/v122-hardening.test.ts` covering untested branches in `src/modules/formatter/currency.ts`, `src/modules/function/concurrent.ts`, and `src/modules/normalization/index.ts`; wired into `npm run test:bun`.
3. **Deterministic SEO & Owner Entity Upgrade:**
   - `package.json`: add `"releaseDate": "2026-12-23"` so `sitemap.xml` `<lastmod>` and guide `dateModified` remain 100% deterministic across CI runs; refine `keywords` for high-intent npm search.
   - `scripts/sync-docs.mjs`: enrich `Person` (`@id`, `jobTitle`, `knowsAbout`, `sameAs`, `email`), emit `WebSite` JSON-LD on `docs/index.html`, emit `<lastmod>` in `docs/sitemap.xml`, add `"jsr"` to `.github/repository-metadata.json` topics.
   - `scripts/seo-guides.mjs`: emit `BreadcrumbList` JSON-LD and `datePublished`/`dateModified` in `TechArticle` JSON-LD on all 6 static guides.
   - `README.md`: add npm downloads & minified+gzip bundle badges and a concise above-the-fold value snapshot tailored for `npmjs.com`.
4. **Automated Policy-as-Code Locks & CI Benchmark:**
   - `scripts/verify-site.mjs`: verify `package.json` version consistency across `.github/ISSUE_TEMPLATE/bug_report.yml`, `scripts/benchmark-baseline.json`, `jsr.json`, `docs/bundle-data.json`, `docs/index.html`, 6 guides, `llms.txt`, and `docs/llms-full.txt`; verify every `import { ... } from "@fatdevcon/precisekit..."` snippet across `README.md`, `llms.txt`, `docs/index.html`, and all 6 guides against `api-surface.json`; verify `WebSite`, `BreadcrumbList`, `<lastmod>`, and enriched `Person` JSON-LD.
   - `.github/workflows/ci.yml`: run `npm run bench -- --compare scripts/benchmark-baseline.json` in `verify` job after build.

---

## 4. Verification & Acceptance Criteria

- `npm run check` (`typecheck` TS 7 + TS 6, `lint`, Jest 46/46 suites, `build` 0 warnings, `test:types`, `test:api-surface`, `test:edge`) passes.
- `npm run docs:sync && git diff --exit-code` idempotence verified (`npm run test:docs`, `npm run test:site`).
- `npm run test:package`, `npm run test:bun`, `npm run audit` (0 vulnerabilities), `npm run bench -- --compare scripts/benchmark-baseline.json`, `npm run test:tarball` (Node, Bun, Yarn, pnpm, TS ESM+CJS) all pass.
- `test:browser` and `test:deno` clearly reported as `NOT RUN (CI)` locally and verified green on GitHub Actions upon release.
