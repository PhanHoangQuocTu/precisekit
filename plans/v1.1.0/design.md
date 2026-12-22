# `@fatdevcon/precisekit` v1.1.0 Design Specification

- **Target version:** `1.1.0` (SemVer Minor — 100% backward compatible with `1.0.0`)
- **Invariants:** zero runtime dependencies, `sideEffects: false`, readable unminified ESM/CJS + bundled `.d.ts`/`.d.mts`, zero bundler warnings across root and all 15 curated subpaths.

## 1. AI-First & Search Discoverability (GEO + SEO + npm/GitHub)
- Auto-generate `docs/llms.txt` (concise LLM routing guide following `llmstxt.org`), copy to root `llms.txt` (included in npm package `files`), and auto-generate `docs/llms-full.txt` (complete Markdown reference of all 290 functions on GitHub Pages) inside `scripts/sync-docs.mjs`.
- Add root `context7.json` for Context7 MCP indexing.
- Upgrade `README.md` with an above-the-fold "Why PreciseKit? (1 zero-dependency package vs typical multi-package stack)" comparison table and `llms.txt` link.
- Sharpen `package.json#keywords` to ~35 high-intent search terms; expand `.github/repository-metadata.json` topics from 5 to 18; auto-generate multi-URL `docs/sitemap.xml` (homepage, `llms.txt`, `llms-full.txt`).
- Verify `llms.txt`, `docs/llms.txt`, `docs/llms-full.txt`, `context7.json`, and `sitemap.xml` parity in `scripts/verify-site.mjs`.

## 2. Cross-Entry `instanceof` for `NumericTypeError` & `NumericRangeError`
- Tag instances with non-enumerable `Symbol.for("@fatdevcon/precisekit/NumericTypeError")` / `Symbol.for("@fatdevcon/precisekit/NumericRangeError")` and implement proxy-safe `static [Symbol.hasInstance](value)` on both classes in `src/utils/errors.ts`.
- Ensures `err instanceof NumericRangeError` and `err instanceof NumericTypeError` return `true` across root ↔ subpath bundles, ESM ↔ CJS, multiple package copies, and cross-realm VMs.

## 3. Production Async Resilience: `createCircuitBreaker`
- Export `createCircuitBreaker` and types `CircuitBreaker`, `CircuitBreakerState`, `CircuitBreakerOptions`, `CircuitBreakerCallOptions`, `CircuitBreakerSnapshot` from `@fatdevcon/precisekit/async` and root.
- Add `"ERR_CIRCUIT_OPEN"` to `PreciseKitErrorCode` (`14 → 15` error codes), emitted as an `Error` with `name = "CircuitOpenError"` and `code = "ERR_CIRCUIT_OPEN"`.
- Zero lingering timers (timestamp-based cooldown `now() >= nextAttemptAt` for Edge/Serverless safety), `AbortSignal` awareness (default `shouldRecordFailure` ignores `AbortError`), half-open probe concurrency capping (`halfOpenMaxCalls`), `getSnapshot()`, `reset()`, `trip()`, and injectable `now` clock.

## 4. Async & Money DX Polish
- Add `export type WithRetryOptions = WithRetryParameters` in `@fatdevcon/precisekit/async` and root (zero runtime bytes, preserving `WithRetryParameters`).
- Add exact base-10 shift helpers `percentToRate(percent)` (`"8.25" -> "0.0825"`) and `rateToPercent(rate)` (`0.29 -> "29"`, avoiding IEEE-754 drift) in `@fatdevcon/precisekit/math`, `@fatdevcon/precisekit/money`, and root.
- Add `convert(amount, rate, to, overrides?)` on `MoneyHelper` returned by `createMoneyHelper`.
