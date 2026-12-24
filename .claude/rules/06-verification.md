# Verification — repository-specific test and release gates

**Do not claim checked unless executed.** Start with the nearest test; increase scope for public, algorithmic, build or release impact. Read current `package.json` scripts first because they may evolve.

## Known existing npm commands (verify availability locally)

| Command | Purpose |
| --- | --- |
| `npm run typecheck` | Dual TS compiler check (`typescript-native` TS 7 + TS 6) on `tsconfig.json` |
| `npm run typecheck:test` | Dual TS compiler check on `tsconfig.test.json` (`src/__tests__/**/*.ts`) |
| `npm run lint` | ESLint `src` |
| `npm run verify:boundaries` | Dependency graph & zero-cycle module boundary guard (`scripts/verify-module-boundaries.mjs`) |
| `npm run verify:agents` | Validate Codex/Claude/Antigravity guide paths, scripts, and stale-version locks (`scripts/verify-agent-guides.mjs`) |
| `npm test -- --runInBand` | Jest suite with enforced global coverage thresholds |
| `npm run test:types` | Strict NodeNext consumer declaration tests (`scripts/types/tsconfig.json` & `scripts/types/tsconfig.exact.json`) |
| `npm run test:api-surface` | SemVer 2.0.0 runtime/type export lock check against `api-surface.json` |
| `npm run test:signatures` | Normalized `.d.ts`/`.d.mts` signature guard against `api-signatures.json` + negative tests |
| `npm run test:mutations` | Targeted mutation testing for money rounding/allocation and async stream/cancellation |
| `npm run test:bench` | Unit & end-to-end negative tests for the benchmark regression gate |
| `npm run bench:ci` | Statistical benchmark regression gate (5+ samples, median + MAD, -10% warn / -20% fail) |
| `npm run test:edge` | WinterCG / Edge VM smoke check (zero Node/DOM globals) |
| `npm run check` | Full core gate: dual typecheck (source + tests), lint, boundaries, agent guides, Jest coverage, build, consumer types, API surface, type signatures, and Edge VM |
| `npm run audit` / `npm run audit:dev` | Zero-vulnerability production audit (`--omit=dev`) and high+ devDependency/lockfile audit (`--include=dev`) |
| `npm run test:coverage` | Jest coverage where useful |
| `npm run test:package` | Built package ESM/CJS root + 16 subpaths, cross-entry `instanceof` and export parity |
| `npm run test:bun` | Bun runtime test suite |
| `npm run test:deno` | Deno runtime ESM root + 16 subpaths smoke check (requires Deno) |
| `npm run test:browser` | Headless Chromium verification of docs/playground (requires Chrome/Chromium) |
| `npm run docs:sync` | Sync `docs/assets/precisekit.mjs`, `docs/index.html`, `docs/bundle-data.json`, 13 SEO guides, `llms.txt`, `docs/llms-full.txt`, `sitemap.xml`, `README.md` markers, and `.github/repository-metadata.json` |
| `npm run test:docs` | Verify documentation API examples/data consistency and docs-sync release transition |
| `npm run test:site` | Site metadata, 13 SEO guides, `llms.txt`, `docs/llms-full.txt`, `context7.json`, `jsr.json`, anchors, crawlers, version and synced playground |
| `npm run test:bundle` | Measure full-root, named imports and 16 subpaths via esbuild (`scripts/measure-bundle.mjs`) |
| `npm run bench` | Development measurements. Use `npm run bench:ci` for the reviewed revision in `scripts/benchmark-contract.mjs` |
| `npm run audit` | Zero-vulnerability audit of production dependencies (`--omit=dev`) |
| `npm run test:tarball` | Packed install across npm, Yarn, pnpm, Bun + `.mts`/`.cts` consumer contract checks (requires Bun) |
| `npm pack --dry-run --json` | Check publication contents, sizes and required files |

## Change-based verification

- **Any production TS change:** focused Jest test(s) (discover current test names), then `npm run check` before claiming a completed deliverable.
- **Numeric/BigInt/date/Intl/Unicode logic:** also use relevant differential oracle and edge-case suites; do not accept output snapshots alone as proof of semantic compatibility.
- **Exports, overloads, `types`, build configuration:** also `npm run test:package` plus published tarball/import/type consumer tests as applicable; `npm run test:tarball` for release-level confidence.
- **Docs/Playground/API data:** build if source changed; run `npm run docs:sync`, `npm run test:docs`, `npm run test:site`. `test:site` intentionally compares the synced asset to the built ESM file.
- **Version/release candidate:** `npm run check` -> `npm run docs:sync` -> `npm run test:package` -> `npm run test:docs` -> `npm run test:site` -> `npm run test:bun` -> `npm run test:tarball` (if Bun available) -> `npm run test:deno` (if Deno available) -> `npm run audit` -> `npm pack --dry-run --json`. Follow `prepublishOnly` as configured, but **do not publish** without authorization.
- **Docs-only typo:** run affected docs checks and version metadata checks; full numeric fuzzing is not automatically needed. Verify build/dist prerequisite and report when it is unavailable.

## Special regression matrix

- **Numeric:** 0.1+0.2, 1.005 rounding, input-kinds/return-kinds, extreme exponents, divisor zero, repeating vs terminating decimals, precision limits, non-finite input, negative zero, BigInt large values.
- **Date/timezone:** date-only local semantics, invalid ISO result policy, DST gaps/folds, leap years, week/year boundaries, offset signs, Intl/locale-dependent behavior.
- **Strings:** Unicode grapheme clusters, combining marks, ZWJ emoji, flags, diacritics and locale-sensitive case handling.
- **Objects/arrays:** prototype pollution, getters, sparse arrays, stable ordering, empty/duplicate data, immutability, cycles where supported.
- **Async:** aborted timers, cancellation races, rejection propagation, retry bounds, cleanup and throttling/debouncing timing.
- **Packaging:** import/require parity, `.d.ts`/`.d.mts` inference and negative type tests, tested minimal consumer import, license and notices, no runtime dependencies.

## Self-review gate (mandatory before reporting completion)

Before proposing a release or marking a task complete, inspect `git diff` critically as an independent reviewer:

1. **Correctness & edge cases:** verify invalid inputs, boundary values, return kinds, immutability, error `.code` + `.argument` diagnostics, and cleanup/abort paths.
2. **Security & CodeQL parity:** check new regexes for polynomial backtracking (ReDoS — avoid unanchored `[...]+$` suffixes), avoid untyped `.includes(url)` checks (prefer `assert.deepEqual` / exact sets), and confirm zero prototype-pollution vectors.
3. **Docs & UI semantics:** verify generated HTML uses existing CSS classes and semantic landmarks (e.g. `.foot nav`), valid JSON-LD, zero broken links/imports, and truthful claims.
4. **Immediate fix loop:** if any issue is found during self-review, fix it immediately and re-run the affected verification gates before reporting.

## Verification honesty and stop/escalate discipline

- Review `git diff --check`, `git diff` and `git status` for unrequested edits and generated churn.
- **Stop & escalate:** if any gate fails, a SemVer break is detected, or bundle size regresses unexpectedly, stop immediately and report real evidence. Never delete/weaken failing tests, suppress TypeScript/ESLint/CodeQL errors, or label skipped/blocked checks as success.
- `npm run test:tarball` requires Bun; `test:browser` requires Chrome/Chromium; `test:deno` requires Deno. Clearly report missing local runtimes as `NOT RUN (CI)` instead of `PASS`.
- State command-by-command **pass / fail / not run**, plus measured/not-measured bundle impact. `npm run check` alone does not prove browser execution, Deno execution, or tarball installation.

## Resource checks

Run `npm run test:memory-bench` for the allocation control. After building,
`npm run bench:memory -- --base /path/to/previous/dist/index.mjs /tmp/memory.json`
profiles both artifacts in separate GC-enabled processes. Compare matching
environments only. Heap deltas are proxies and peak RSS is process-wide.
Use `npm run bench:ci` for the blocking throughput comparison against the
release pinned in `scripts/benchmark-contract.mjs`. Mutation infrastructure
failures must remain unevaluated. Node 20 offset fallback uses shifted UTC.
