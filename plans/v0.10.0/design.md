# PreciseKit v0.10.0 — Design Specification

## 1. Intent & Scope

`v0.10.0` is the final additive minor release before the `v1.0.0-rc.1` stability freeze. It preserves **100% backward compatibility** with `v0.9.4`, **zero runtime dependencies**, `sideEffects: false`, readable unminified JS, and **0 bundler warnings** across all **15 curated subpaths**.

### Five Pillars
1. **Complete Subpath Architecture (`12 → 15` curated subpaths):**
   - Add `@fatdevcon/precisekit/text` (Unicode string/case/cleaning utilities without pulling `decimal.ts`, `date-format.ts`, or `country-currencies.ts` — ~2.2 kB Brotli vs `./formatter`'s 12.9 kB).
   - Add `@fatdevcon/precisekit/errors` (`NumericTypeError`, `NumericRangeError`, `hasErrorCode`, `getErrorCode`, `getErrorArgument`, `trySync`, `tryAsync`, `serializeError`).
   - Add `@fatdevcon/precisekit/runtime` (`isBrowser`, `hasDOM`, `isWebWorker`, `isNode`, `isClient`, `isServer`).
   - Sync missing sibling exports across existing subpaths: `./date` (`isValidDate`, `formatDate`, `formatRelativeTime` via internal `date-core.ts` split without `decimal.ts`), `./security` (`safeJsonStringify`, `buildQueryString`, `parseQueryString`), `./async` (`tryAsync`, error guards), `./normalization` (`toString`, `toNumber`, `toBoolean`, `toArray`), `./money` & `./locale` (error classes & guards), `./timezone` & `./math` (`getErrorCode`/`getErrorArgument`).
   - Intentionally keep `./algorithms` out of the curated production subpaths pending the `v1.0.0-rc.1` decision on internal sort helpers, and keep `./money` decoupled from `./locale` to preserve lean consumer bundles.
2. **Civil Date ↔ Timezone Bridges (`./date`, `./timezone`):**
   - `toCalendarDateInTimeZone(date, timeZone)`: converts any UTC instant to a strict Gregorian `YYYY-MM-DD` string in an IANA time zone (years `0000–9999`).
   - `subCalendarMonths`, `addCalendarYears`, `subCalendarYears`: timezone-independent Gregorian calendar arithmetic with end-of-month / leap-day clamping.
3. **Money & Locale Parity (`./money`, `./locale`):**
   - `isPositiveMoney`, `isNegativeMoney` (and `isPositive` / `isNegative` on `MoneyHelper`).
   - `allowCustomCurrency?: boolean` option on `parseLocalizedCurrency` (default `false`), allowing valid 3-letter custom currency codes such as `"PTS"` or `"XYZ"` to parse through ICU locale affixes.
4. **Async Graceful Shutdown (`./async`):**
   - `.clear(reason?: unknown): number` on `ConcurrencyLimiter` and `RateLimiter`, cancelling pending queued tasks (rejecting with `reason ?? getAbortError()`), detaching `AbortSignal` listeners, and clearing internal timers while leaving active tasks running and preserving sliding-window timestamps.
5. **Errors & JSON Hardening Parity (`./errors`, `./security`):**
   - `getErrorCode(error)`: cross-realm, non-throwing companion to `hasErrorCode` and `getErrorArgument`.
   - `SafeJsonStringifyOptions` (`space?`, `maxBytes?`) on `safeJsonStringify` with eager option validation and UTF-8 byte-limit checks (`ERR_OUT_OF_RANGE`).

## 2. Verification Gate

- `npm run check` (`tsc` 7 + `tsc` 6 + ESLint + Jest + `tsup` + Rollup DTS + `test:types`)
- `npm run docs:sync` (15 subpaths, 0 esbuild warnings)
- `npm run test:package`, `npm run test:docs` (including README subpath parity across all 15 subpaths), `npm run test:site`, `npm run test:bun` (39 suites), `npm run test:tarball`, `npm run audit`
