# Versioning, changelog, docs and safe release

The maintainer requires a **single version bump per completed logical repository update**, including code, config, tests and docs edits. Do not bump for read-only analysis or after each intermediate modification. A version bump is **not** permission to publish.

## SemVer 2.0.0 (`1.x`) compatibility

1. Read the current version from the **local** `package.json`. Do not hardcode any remembered version into instruction examples or validation logic.
2. Honor strict **SemVer 2.0.0** (`1.x`): PATCH for backward-compatible fixes/docs/internal changes, MINOR for backward-compatible new public helpers/subpath additions, and MAJOR (`2.0.0`) only for explicitly agreed breaking contract changes. Prereleases (`X.Y.Z-rc.N`) publish under the npm `next` dist-tag without moving `latest`.
3. Public runtime exports, the 16 curated subpaths, and the 15 `ERR_*` codes are locked by `api-surface.json` (`npm run test:api-surface`). Any intentional additive change updates `api-surface.json` via `node scripts/verify-api-surface.mjs --update`; removals or breaking changes are forbidden in `1.x`.
4. Update `package.json`, `package-lock.json`, and `jsr.json` consistently without unrelated upgrades (unless explicitly requested). Prefer package-manager commands that avoid Git tags (e.g. `npm version <next> --no-git-tag-version` after checking lifecycle behavior), or carefully edit and verify metadata.
5. Follow existing release automation (`scripts/release.sh` and `.github/workflows/publish.yml` via OIDC trusted publishing); never invent a second competing tagging/publish process.

## Documentation and discoverability

- Update `CHANGELOG.md` with changes grouped under the new release, observable public behavior, deprecations and migration notes for breaking changes.
- Synchronize `README.md` public API tables/snippets, package capabilities and installation claims. Include new functions only when actually exported, documented and tested.
- Sync documentation UI in `docs/index.html`, structured-data `softwareVersion`, footer/version labels, release sections, `docs/api-data.js` / `docs/v050-api.js`, and playground allowlists (`docs/assets/playground-parser.js` / `docs/assets/app.js`) where relevant.
- Documentation's playground runs a copied build artifact, not directly imported source: after a successful build use `npm run docs:sync` to refresh `docs/assets/precisekit.mjs`, `docs/index.html`, `docs/bundle-data.json`, the 13 static SEO guides under `docs/guides/` (`scripts/seo-guides.mjs`), `llms.txt`, `docs/llms.txt`, `docs/llms-full.txt`, `docs/sitemap.xml`, `README.md` markers, and `.github/repository-metadata.json`. Run `npm run test:docs` and `npm run test:site` to verify everything stays synchronized.
- Keep `context7.json` (AI assistant indexing rules) and `jsr.json` (JSR version and 16 entrypoint exports) accurate when APIs, subpaths, or versions change.
- Maintain truthful SEO/metadata descriptions, canonical URL, sitemap and robots entries when changing site routes; do not keyword-stuff or invent functionality.
- Treat `package.json` description/branding as the source for current positioning. Run `docs:sync` to update README, visible site copy, SEO/social metadata, JSON-LD and the reviewable `.github/repository-metadata.json` About proposal. This never changes remote GitHub settings. Keep historical migration versions fixed and current bundle claims tied to `docs/bundle-data.json` and its build hash.
- Keep `THIRD_PARTY_NOTICES.md` and copyright/license attributions accurate when changing bundled data sources or licensing requirements.

## Zero stale info gate (policy-as-code)

- `scripts/verify-package.mjs` validates package version dynamically against `package.json`, and `scripts/verify-site.mjs` enforces version freshness across active manifests and docs automatically.
- Before finalizing any version update, confirm **zero stale versions, export counts, runtime floors, or broken import names** across all **active** files:
  - `package.json`, `package-lock.json`, `jsr.json`, `CHANGELOG.md`, `README.md`, `api-surface.json`
  - `docs/index.html`, `docs/bundle-data.json`, `docs/guides/*/index.html`, `docs/sitemap.xml`, `docs/humans.txt`, `llms.txt`, `docs/llms.txt`, `docs/llms-full.txt`
  - `context7.json`, `scripts/benchmark-baseline.json`, `.github/repository-metadata.json`, `.github/ISSUE_TEMPLATE/bug_report.yml`, `CLAUDE.md`, `AGENTS.md`, `.claude/rules/*`
- **Never rewrite historical records:** leave past `CHANGELOG.md` entries, `docs/bundle-history.json`, `docs/migration-from-utilities.md`, `changelog/`, and past `plans/` untouched.

## Final release gate & post-release verification

- **Pre-release gate:** use `bash scripts/release.sh --verify-only` for full local verification. For diagnosis run `npm run check`, `npm run docs:sync`, `npm run test:package`, `npm run test:docs`, `npm run test:site`, `npm run test:bun`, `npm run audit`, `npm run bench:ci`, and `npm run test:tarball` (when Bun is installed); inspect `git diff --check` and `npm pack --dry-run --json`.
- Do **not** execute `npm publish`, `npm unpublish`, push, commit, create git tags/GitHub releases, or deploy docs without explicit authorization.
- **Post-release verification (after authorized release):** verify all 4 live surfaces before closing the release:
  1. GitHub Actions (`CI` incl. Node 20–26, Bun, Deno, Chromium, Edge, Tarball; `Publish`; `pages-build-deployment`) all green.
  2. GitHub Code Scanning (CodeQL) reports **`0` Open alerts**.
  3. `npm view @fatdevcon/precisekit version dist-tags author` confirms the new `latest` version, author metadata, and SLSA provenance.
  4. GitHub Pages live URLs (`/`, `sitemap.xml`, `llms.txt`, `humans.txt`, guides) return `HTTP 200`.
