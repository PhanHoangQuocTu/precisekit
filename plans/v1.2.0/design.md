# `@fatdevcon/precisekit` v1.2.0 Design Specification

- **Target version:** `1.2.0` (SemVer Minor — 100% backward compatible with `1.1.0`)
- **Invariants:** zero runtime dependencies, `sideEffects: false`, readable unminified ESM/CJS + bundled `.d.ts`/`.d.mts`, zero bundler warnings across root and all 15 curated subpaths.

## 1. 6 Static SEO Guide Pages + Multi-URL Sitemap + Framework Recipes
- Auto-generate 6 static, fast, zero-JS-required HTML Guide pages under `docs/guides/<slug>/index.html` inside `scripts/sync-docs.mjs`:
  1. `docs/guides/exact-money-typescript/index.html`
  2. `docs/guides/decimal-math-javascript/index.html`
  3. `docs/guides/iana-timezone-dst-business-days/index.html`
  4. `docs/guides/csv-injection-filename-security/index.html`
  5. `docs/guides/async-rate-limiter-circuit-breaker/index.html`
  6. `docs/guides/edge-cloudflare-workers-utilities/index.html` (includes Zod, Hono/Cloudflare Workers, and Next.js App Router integration recipes)
- Each guide reuses `../../assets/style.css`, respects dark/light theme without FOUC, has zero inline styles, zero external requests, canonical URL, OpenGraph/Twitter tags, and `TechArticle` + `FAQPage` JSON-LD.
- Expand `docs/sitemap.xml` from 3 URLs to 9 URLs (homepage, `llms.txt`, `llms-full.txt`, and all 6 guides), add Guides navigation links to `docs/index.html`, `README.md`, and `llms.txt`, and verify every generated guide in `scripts/verify-site.mjs` and `scripts/verify-docs-sync.mjs`.

## 2. UTC & Fixed-Offset Fast-Path (`src/utils/zone.ts`)
- Add a pure-math fast-path in `extractZonedParts` for canonical zero-DST fixed-offset zones (`UTC`, `Etc/UTC`, `GMT`, `Etc/GMT`, `Etc/GMT+0`, `Etc/GMT-0`, `Etc/GMT0`, `Etc/GMT-1..14`, `Etc/GMT+1..12`, and ECMA-402 ISO `±HH:MM` offsets).
- Guards extreme `±8.64e15` ms boundaries by falling back to `Intl.DateTimeFormat`, preserves exact `ERR_INVALID_ARG_TYPE`/`ERR_INVALID_ARG_VALUE` error codes, and matches `Intl` output across years `0000–9999`.
- Accelerates `utcToZonedParts`, `getTimeZoneOffset`, `toCalendarDateInTimeZone`, `startOfDayInTimeZone`, `endOfDayInTimeZone`, and `zonedTimeToUtc` by >10x for UTC/fixed-offset server workloads.

## 3. Production Async Resilience: `withFallback` (`@fatdevcon/precisekit/async` & root)
- Export `withFallback(fn, fallback, options?)` and `WithFallbackOptions` from `@fatdevcon/precisekit/async` and root (`290 → 291` root exports).
- Accepts either a static fallback value or a sync/async producer `(error: unknown) => F | PromiseLike<F>`, ignores `AbortError` by default (`shouldFallback = (err) => !isAbortError(err)`), supports `onFallback` observer, and pairs naturally with `createCircuitBreaker` and `withTimeout`.

## 4. Playground Cookbook Presets & Benchmark Regression Guard
- Add `percentToRate` and `rateToPercent` to `PLAYGROUND_FUNCTIONS` and add 3 real-world Cookbook preset tabs (`Checkout`, `Webhook & CSV`, `Timezone & DST`) to `docs/index.html` and `docs/assets/app.js`, verified in `scripts/verify-site.mjs`.
- Add `utcToZonedParts (UTC fast path)` and `createCircuitBreaker (closed hot path)` to `scripts/benchmark.mjs` along with `--max-regression <percent>` support for CI regression tracking.

## 5. Deno Verification + JSR Manifest + CI Sync
- Add `scripts/verify-deno.mjs` and a pinned `deno` job in `.github/workflows/ci.yml` (plus sync `llms.txt` in `ci.yml`'s `git diff --exit-code` check).
- Add root `jsr.json` (excluded from npm tarball via `package.json#files`) mapping all 16 TypeScript entries for JSR (`jsr.io`) readiness.
