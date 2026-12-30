# Changelog

All notable changes to `@fatdevcon/precisekit`. The project follows [semantic versioning](https://semver.org/).

## 1.4.10

Patch release with unchanged public exports (336 root runtime exports, 155 root public types, 16 curated subpaths, 15 error codes), unchanged runtime code, and zero runtime dependencies.

- **Consistent LF line endings on Windows checkouts (`.gitattributes`):** Git for Windows defaults to `core.autocrlf=true`, which converted text files to CRLF and made `npm run test:docs` and `npm run test:site` fail on an unmodified clone. Text files now always check out with LF; PNG files are marked binary.

## 1.4.9

Patch release with unchanged public exports (336 root runtime exports, 155 root public types, 16 curated subpaths, 15 error codes) and zero runtime dependencies.

### Security

All users accepting untrusted paths, durations, query strings, URLs, filenames, or secrets are strongly recommended to upgrade to `1.4.9`.

- **Prevent untrusted-path heap exhaustion in `setByPath` (`src/modules/object/path.ts`):** writing an extreme sparse array index or `.length` could allocate a massive sparse array that later caused an uncatchable V8 out-of-memory crash when copied. **Observable behavior change:** `setByPath` now rejects any write that grows an array by more than `10,000` empty slots (via a canonical index or `.length`) with `RangeError` (`ERR_OUT_OF_RANGE`) before mutating or copying the input. Existing arrays of any length still allow updating existing indices or appending within `10,000` empty slots.
- **Eliminate quadratic ReDoS in `parseDuration` (`src/modules/formatter/date.ts`):** merged adjacent whitespace quantifiers in the duration tokenizer regex so malformed long whitespace inputs fail in linear time (~1 ms instead of tens of seconds).
- **Eliminate quadratic repeated-key scaling in `parseQueryString` (`src/modules/helper/query.ts`):** replaced repeated array copying on duplicate keys with in-place pushes on the newly created array, keeping linear runtime, insertion order, and null-prototype results.
- **Expand default URL secret redaction in `sanitizeUrlForLogging` (`src/modules/security/redaction.ts`):** expanded the default list from 6 to 34 common sensitive query parameter names (including `refresh_token`, `id_token`, `auth_token`, `csrf_token`, `jwt`, `auth`, `code`, `code_verifier`, `passwd`, `pwd`, `client_secret`, `client_assertion`, `assertion`, `private_key`, `api-key`, `apikey`, `x-api-key`, `session`, `session_id`, `sessionid`, `sid`, `signature`, `sig`, `x-amz-*`, and `x-goog-*`). **Observable behavior change:** OAuth `code` and the additional parameters above are now redacted by default; passing `options.sensitiveQueryKeys` still replaces the default list, and generic names `key` and `state` remain unredacted unless explicitly configured.
- **Harden `sanitizeFilename` against post-truncation Windows reserved names, UTF-8 byte overflows, and traversal fallbacks (`src/modules/security/filename.ts`):** checks Windows reserved device names (now also covering `CONIN$`, `CONOUT$`, superscript `COM¹`–`COM³` / `LPT¹`–`LPT³`, and whitespace before `.`) both before and after truncation; **observable behavior changes:** when `options.maxLength` is omitted, results are now capped at both `255` code points and `255` UTF-8 bytes without splitting code points (explicit `maxLength` still caps code points only), and dot/space-only `fallback` values (`"."`, `".."`, `"... "`) now throw `RangeError` (`ERR_INVALID_ARG_VALUE`).
- **Fix lone-surrogate collision in `constantTimeEqual` (`src/modules/security/constant-time.ts`):** string comparisons now compare UTF-16 code units directly instead of UTF-8-encoding strings (which mapped distinct unpaired surrogates to `U+FFFD`), while keeping full-length iteration without early exit and preserving the `Uint8Array` branch. Documentation now notes honestly that length may leak and JavaScript runtimes cannot guarantee strict hardware constant time.
- **Reject trailing-space and multi-dot segments in `isSafeRelativePath` (`src/modules/security/filename.ts`):** **observable behavior change:** every segment consisting solely of dots and whitespace (`"."`, `".."`, `".. "`, `" .."`, `"..."`, `". "`) is now rejected, while valid paths such as `"uploads/2026/report.pdf"`, `".env"`, and `"a..b"` remain accepted.

### Fixed & Changed

- **Polynomial `Set`/`Map` structural matching & step cap in `deepEqual` / `diffObjects` (`src/modules/object/flatten-diff.ts`):** fixed exponential blowup on deeply nested shared-child `Set`/`Map` structures (correcting the earlier `1.4.8` `O(n²)` complexity note) by adopting successful trial pairs, caching non-provisional unequal pairs without poisoning cyclic comparisons, bucketing leftovers by shallow signature, and enforcing an internal `5,000,000`-step cap. **Observable behavior change:** hostile graphs exceeding `5,000,000` `Set`/`Map` structural matching steps now throw `RangeError` (`ERR_OUT_OF_RANGE`); getters may be read more than once during bucketing/matching.
- **Subclass own-field comparison in `deepEqual` / `diffObjects` (`src/modules/object/flatten-diff.ts`):** subclasses of `Date`, `RegExp`, `Map`, `Set`, and boxed primitives now also compare own enumerable string and symbol keys (while pure built-in instances without extra fields remain equal, arrays and typed arrays still ignore extra properties such as `match().index`, and non-enumerable `RegExp.lastIndex` remains ignored).
- **Documentation & regression verification:** clarified security boundaries for `isSafeRelativePath` (no URL decoding; no Windows reserved-name or symlink check), `serializeError` (`includeCustomProperties` defaults to `true`; pass `false` or pipe through `redactSensitiveFields` for logs/API responses), and `deepEqual` (platform opaque objects such as `Headers`, `Blob`, and `FormData` compare by reference only); added super-linear input-scaling regression suite (`src/__tests__/security/input-scaling.test.ts`), updated `.claude/rules/02-reliability-and-security.md`, adjusted approved Brotli budgets for `deepEqual`, `combinedSix`, `object`, and `root` in `scripts/measure-bundle.mjs`, and expanded targeted mutation testing to `109/109` valid mutants (`M101`–`M109`).

## 1.4.8

Patch release with unchanged public exports (336 root runtime exports, 155 root public types, 16 curated subpaths, 15 error codes) and zero runtime dependencies.

- **Type-aware `deepEqual` and `diffObjects` (`src/modules/object/flatten-diff.ts`):** fixed false-positive equality on non-plain objects whose state is not exposed through `Object.keys()`. `deepEqual` (and therefore leaf comparisons in `diffObjects`) now compares `Error` and subclasses by `name`, `message`, `cause`, `errors` (including own-property presence) plus own enumerable keys while ignoring `stack`; `ArrayBuffer`, `SharedArrayBuffer`, and `DataView` by visible byte length and bytes (detached buffers and views never throw and compare by reference only); typed arrays and `Buffer` by prototype, length, and SameValueZero elements; boxed primitives (`Number`, `String`, `Boolean`, `BigInt`, `Symbol`) by `valueOf()`; `URL` and `URLSearchParams` by `String(x)`; and own enumerable symbol keys in addition to string keys. **Observable behavior change:** opaque non-plain objects with zero own enumerable keys (`Promise`, `WeakMap`, `WeakSet`, `WeakRef`, `Blob`, classes with only private fields, and empty classes such as `class Empty {}` where `deepEqual(new Empty(), new Empty())` now returns `false` instead of `true`) are equal only by reference. Both plain objects and custom classes with spoofed `Symbol.toStringTag` fall back safely to own-key comparison without false positives or crashes.
- **Structural `Set` and `Map` matching in `deepEqual` (`src/modules/object/flatten-diff.ts`):** `Set` and `Map` now perform fast reference `has()` matching followed by order-independent one-to-one structural matching for distinct object elements/keys (matching full `[key, value]` pairs for `Map` while keeping identical-reference keys bound directly to each other). Single-pair chains remain iterative (`100,000+` levels), cyclic `Set`/`Map` structures terminate without leaking failed hypotheses, and call-stack exhaustion in deeply nested multi-element matching throws `RangeError` (`ERR_OUT_OF_RANGE`) via `guardDepth`.
- **Long timers beyond the 32-bit signed delay limit (`src/utils/timer.ts`, `src/modules/function/`):** added an internal timer-chunking helper so `wait`, `withRetry`, `withTimeout`, `debounce`, `throttle`, `pollUntil`, and `createRateLimiter` honor delays above `2,147,483,647` ms (~24.8 days) instead of overflowing to ~1 ms or busy-looping, while keeping delays at or below `2,147,483,647` ms on a single `setTimeout` and cleaning up timers cleanly on abort, cancel, flush, clear, or early settlement.
- **`mapValues` and `omit` key preservation (`src/modules/object/pick-omit.ts`):** `mapValues` now preserves `constructor`, `prototype`, and own `__proto__` keys via safe `setOwn` definition without polluting `Object.prototype`; `omit` now iterates `Reflect.ownKeys` to preserve remaining own enumerable symbol keys (and allow omitting symbol and numeric keys matching `keyof T`) without evaluating omitted or non-enumerable getters.
- **Documentation & verification:** documented `deepMerge`'s reference-sharing behavior for non-plain values (and the `deepClone(deepMerge(a, b))` pattern, noting `deepClone` throws for functions) without changing runtime behavior, removed the obsolete 32-bit timer caveat for `withTimeout` in `docs/api-data.js`, updated `docs/migration-from-lodash.md`, adjusted approved Brotli budgets for `deepEqual`, `combinedSix`, `object`, and `root` in `scripts/measure-bundle.mjs`, and expanded targeted mutation testing to `100/100` valid mutants (`M88`–`M100`).

## 1.4.7

Patch release with unchanged public exports (336 root runtime exports, 155 root public types, 16 curated subpaths, 15 error codes) and zero runtime dependencies.

- **Consistent falsy `AbortSignal.reason` preservation across `/async` (`src/modules/function/`):** updated `getAbortError(signal)` to check `signal.reason !== undefined` instead of truthiness and unified `pollUntil`, `createRateLimiter`, `createTokenBucket`, `createConcurrencyLimiter`, `mapAsyncIterable`, and `batchAsyncIterable` on `getAbortError(signal)`, preserving explicit falsy abort reasons (`0`, `false`, `""`, `null`) consistently while shrinking `/async` bundle size.
- **Stack-safe iterative `quickSort` & zero-allocation `isValidLuhn` (`src/modules/algorithms/sort.ts`, `src/modules/validator/index.ts`):** replaced recursive `quickSort` with an immutable iterative 3-way Dutch National Flag partition using median-of-three pivots, insertion-sort cutoff, and `O(log n)` bounded stack depth (immune to call-stack overflow on adversarial 50k+ inputs); rewrote `isValidLuhn` as a single-pass right-to-left scan with zero temporary array allocation.
- **Faster `countWords` on ASCII & punctuated CJK (`src/modules/formatter/case.ts`, `src/utils/segmenter.ts`):** added an exact UAX #29-compatible `O(n)` ASCII fast path in `countWords` (bailing out to `Intl.Segmenter` on non-ASCII, underscores, or mid-word UAX #29 joiners) and expanded `wordChunks` with ideographic space (`\u3000`) and unambiguous CJK bracket boundaries (`「」『』（）【】《》〈〉`).
- **Comprehensive bundle budgets, validation deduplication & 100% function coverage:** expanded `scripts/measure-bundle.mjs` (`checkBudgets`) to enforce hard Brotli ceilings on all 16 curated subpaths, 10 key isolated root consumers, and root-vs-subpath raw parity; consolidated repeated option/string/boolean/signal validators onto shared helpers (`assertString`, `assertBoolean`, `assertObject`, `assertAbortSignal`), removed unused internal `Decimal#lte` (`src/utils/decimal.ts`) and unreachable `subCalendarMonths`/`subCalendarYears` negation checks (`src/modules/date/calendar.ts`); added tests covering high-budget rational fallbacks in `amortizeLoan` and `compoundInterest` as well as calendar/currency/async edge branches (lifting Jest function coverage to `100.00%`).
- **Verification, documentation sync & DX:** expanded targeted mutation testing to `87/87` valid mutants (`M80`–`M87`), raised the A/B benchmark baseline to `1.4.6` (`b3bc687`) with two new `countWords` workloads (`text.countWords.ascii`, `text.countWords.cjkPunctuated`), updated `README.md`, `docs/api-data.js`, `llms.txt`, and SEO guides to reflect `1.4.7`, and added `codegraph.json` excluding generated docs bundles from local CodeGraph indexing.

## 1.4.6

Patch release with unchanged public exports (336 root runtime exports, 155 root public types, 16 curated subpaths, 15 error codes) and zero runtime dependencies.

- **Eliminated polynomial ReDoS hazards in `slugify` and `truncateText` (`src/modules/formatter/text.ts`):** replaced `.replace(/^-+|-+$/g, "")` in `slugify` (resolving CodeQL `js/polynomial-redos` alert `#9`) with `O(1)` boundary hyphen checks and replaced `prefix.search(/\s+\S*$/u)` in `truncateText(..., { preserveWords: true })` with a linear right-to-left whitespace boundary scan, keeping identical output on all Unicode inputs.
- **Verification & baseline:** added linear-time regression tests for hostile repeated hyphen/whitespace inputs in `src/__tests__/text/formatter.test.ts`, expanded targeted mutation testing to `79/79` valid mutants (`M78`, `M79`), and raised the A/B benchmark contract baseline to `1.4.5` (`878462f`).

## 1.4.5

Patch release with unchanged public exports (336 root runtime exports, 155 root public types, 16 curated subpaths, 15 error codes) and zero runtime dependencies.

- **CSV BOM byte-limit enforcement:** `stringifyCsv` now validates `maxBytes` immediately after accounting for the 3-byte UTF-8 BOM (and after each row delimiter/newline), so `stringifyCsv([], { includeBom: true, maxBytes: 1 })` and `maxBytes: 2` throw `RangeError` (`ERR_OUT_OF_RANGE`) instead of returning a 3-byte BOM.
- **Recovered large ASCII CSV parsing & zero-alloc UTF-8 counting:** `utf8ByteLength` adds a zero-allocation ASCII fast path (`/[^\x00-\x7f]/` for inputs `>= 128` code units), and `parseCsv` skips redundant byte scans whenever `input.length * 3 <= maxBytes`, recovering the v1.4.4 large-ASCII regression (950k-character ASCII field `-40%` latency vs 1.4.4, within ~10% of 1.4.3 on Node 26) while keeping 2–3.8× gains on short CSV with headers and faster Unicode CSV parsing.
- **Faster `chunk`, `groupBy`, ASCII case helpers & `deepEqual`:** `chunk` preallocates its output array (`~2×` faster on 1,000-element arrays); `groupBy` avoids callback iteration overhead while preserving sparse-array and null-prototype semantics (`~1.7×` faster); `camelCase`/`pascalCase`/`kebabCase`/`snakeCase`/`titleCase` add a linear single-pass ASCII fast path (`~7–9×` faster on short ASCII strings) with instant bailout to exact Unicode `splitWords` for non-ASCII inputs; `deepEqual` adds an `Array.isArray` fast path (with sparse-hole and spoofed-prototype checks) and left-to-right stack ordering (`~40×` faster on early mismatches, `~33%` faster on equal 100-object trees).
- **Smaller isolated consumer bundles via pure module constants:** eliminated 11 top-level side-effect leaks across internal modules (`decimal`, `numeric`, `intl-cache`, `errors`, `money/core`, `formatter`, `math`), reducing isolated `es2022` browser Brotli consumers (`chunk` `1,173 → 712 B`, `groupBy` `993 → 475 B`, `unique` `973 → 456 B`, `camelCase` `1,024 → 820 B`, `deepClone` `834 → 321 B`, `deepEqual` `982 → 533 B`, combined 6-function consumer `2,023 → 1,923 B`) and making root named imports match subpath imports byte-for-byte.
- **Text segmentation & Node.js 20 guidance:** `wordChunks` now also splits at unambiguous UAX #29 punctuation boundaries (`\r`, `!`, `;`, `?`, `|`, `、`, `。`, `！`, `，`, `；`, `？`) to improve punctuated CJK text on Node 20; uninterrupted zero-punctuation Japanese/Thai prose remains a documented ICU/Node 20 limitation.
- **Benchmarks, isolated memory profiling & migration docs:** raised the internal A/B benchmark baseline to `1.4.4` (`6d8a65a`) with 98 total workloads, added a 39-workload historical CSV/UTF-8 matrix (`npm run bench:csv`), upgraded `npm run bench:memory` to one isolated `--expose-gc` child process per workload (19 required workloads with negative controls), added an isolated private competitive benchmark workspace (`benchmarks/competitive/`, never published), expanded targeted mutation testing from 63 to 77 valid mutants, added `docs/migration-from-lodash.md`, and clarified `convertTokenUnits` and `stringifyCsv` JSDoc limits.

## 1.4.4

Patch release with unchanged public exports, 16 subpaths, 15 error codes, TypeScript declarations, results and error messages.

- **Zero-allocation UTF-8 length:** `utf8ByteLength` now counts UTF-8 bytes directly in a single pass without allocating a `Uint8Array`, reducing GC pressure and accelerating short CSV parsing with headers (~2× throughput in release CI, ~3.2–4.4× on small local fixtures), `stringifyCsv` and `decodeJwt`. *(Contextual note: large uninterrupted ASCII fields regressed in 1.4.4 relative to 1.4.3 and were recovered in 1.4.5.)*
- **Faster CSV serialization:** `formatCsvRow` and `stringifyCsv` now use an internal pre-validated cell escaper in `csv.ts` and avoid per-row intermediate arrays for object rows, improving 1,000-row `stringifyCsv` throughput by ~50% while shrinking both `parseCsv` and `stringifyCsv` consumer bundles.
- **Synchronized documentation & zero-stale guards:** refreshed `README.md` (above-the-fold summary, Contents link to `New in 1.4`, complete `Workflows` table covering all 1.4 APIs, and v1.4 Cookbook), added the 9 v1.4 named-import consumers to `docs/index.html`, replaced hardcoded subpath sizes/counts in all 13 SEO guides with live values from `docs/bundle-data.json`, updated UUIDv7 documentation to reflect RFC 9562 §6.2 73-bit entropy + 12-bit monotonic counter, and hardened `verify-site.mjs` and `verify-agent-guides.mjs` against stale metrics and versions.
- **Benchmark baseline & tests:** raised the A/B benchmark contract baseline to `1.4.3` (`2f888c2`) and added differential `utf8ByteLength` tests (including surrogate pairs and lone surrogates) plus a targeted UTF-8 mutation check.

## 1.4.3

Patch release with the same public exports and declarations.

- **Token units** accept signed 1,024-digit quantities and decimal points at the limit. Upscaling beyond 1,024 digits now throws `ERR_OUT_OF_RANGE` instead of producing a value that cannot be formatted.
- **Cron** stops collecting wall minutes once later candidates cannot change the requested UTC prefix. Fold policies and the shared horizon still apply.
- **Text** splits long inputs at additional safe separators. Node.js 20 can still be slow on uninterrupted dictionary text. Numeric offset tests use shifted UTC when native offset formatting is unavailable.
- **Compatibility** includes structural money helper fixtures and shared crypto byte copying. Use `Pick<MoneyHelper, "add">` for a narrow mock.
- **Verification** adds transition and resource boundary cases, targeted mutations, release baseline checks and informational GC-enabled memory profiles. Existing Web Crypto and caller ownership checks remain in place.

## 1.4.2

Patch release. The exports, type signatures, 16 subpaths, 15 error codes, results and error messages are unchanged.

### Changed

- **Smaller `/crypto`:** duplicated validation, HMAC, Base64URL and random-byte code is now shared, which makes the subpath about 3% smaller after Brotli. The size limits are unchanged.
- **`generateUuidV7`** writes its timestamp without BigInt and is slightly faster.
- **`hmacSha256` and `verifyHmacSha256`** clear their internal copy of the secret once the key is imported, as the JWT functions already did. The caller's own bytes are not touched.

### Quality Engineering

- **Benchmark gate:** a result that is too noisy to judge is measured up to two more times before it blocks, so a busy CI machine fails a release less often. The 10%, 20% and 15% thresholds are unchanged. A regression still fails after one confirmation, and noise that persists still blocks. The JWT workloads keep eight calls in flight, because awaiting one at a time mostly measured thread wake-ups.

## 1.4.1

Patch release. The exports, type signatures, 16 subpaths and 15 error codes are unchanged.

### Fixed

- **Case helpers on long uppercase text:** `camelCase`, `pascalCase`, `kebabCase`, `snakeCase` and `titleCase` took quadratic time on long runs of uppercase letters, so a very long untrusted string could block the event loop. They now run in linear time with the same output.
- **Numeric offset zones on Node.js 20:** `isTimeZone`, `getTimeZoneName` and `formatInTimeZone` now accept zones such as `"+05:30"` there, as the other time-zone functions already did. The ISO forms `"+0530"` and `"+05"` work on every runtime.
- **Long non-ASCII text on Node.js 20:** `truncateText`, `shortenString`, `maskString`, `reverseText`, `shortenAddress` and `countWords` no longer take quadratic time there. The cause is `Intl.Segmenter` in that runtime. `countWords` still does for text without any space or line feed.
- **`deepEqual`** no longer overflows the call stack on very deep objects or on cycles of different lengths.
- **`deepClone` and `deepMerge`** throw a `RangeError` with `ERR_OUT_OF_RANGE` when the input is nested deeper than the call stack allows. The error had no code before.

### Documentation

- **`formatNumber`** and the other `Intl.NumberFormat` helpers follow the runtime's fraction-digit limit: 20 on Node.js 20 and 100 on newer runtimes. Larger values throw a `RangeError`.

### Quality Engineering

- **CI** runs the full Jest suite on Node.js 20, 22 and 24 as well as 26. Long-input tests cover the text helpers and parsers, and six new mutants cover these fixes.
- **Publishing** waits until npm serves the new version and checks its dist-tag and provenance.
- **`internalRateOfReturn`** lost search branches that could never run. Its results are unchanged.

## 1.4.0

Additive minor release: 26 new functions (310 → 336 root exports), the same 16 subpaths and 15 error codes, zero runtime dependencies.

### Web Crypto, Identifiers & Encodings (`/crypto`)

- **HS256 JWT:** `signJwtHs256`, `verifyJwtHs256` and `decodeJwt`. Verification accepts only HS256, checks the signature with `subtle.verify` before parsing claims, and returns `{ valid: true, header, payload }` or `{ valid: false, reason }`. Secrets need at least 32 bytes. Duplicate JSON keys, `crit`, `b64`, key-carrying headers, deep nesting and oversized tokens are refused. `decodeJwt` verifies nothing.
- **Identifiers:** `generateUlid` (increasing within one loaded bundle), `extractUlidTimestamp` and `extractUuidV7Timestamp`.
- **Encodings:** `encodeBase32` / `decodeBase32` (RFC 4648 and Crockford), `encodeBase58` / `decodeBase58` (Bitcoin and Ripple alphabets, up to 4,096 bytes) and `encodeHex` / `decodeHex`, all with strict decoding and size limits.
- **Addresses:** `isHexAddress` checks the format only, without an EIP-55 checksum. `shortenAddress` is for display only.

### Token Units & Valuation (`/money`)

- **Token units:** `parseTokenUnits`, `formatTokenUnits` and `convertTokenUnits` convert between decimal text and `bigint` base units for 0 to 78 decimals. Losing a non-zero digit throws `ERR_PRECISION_LOSS` unless `roundingMode` is given.
- **`netPresentValue`** discounts up to 10,000 equally spaced cash flows and rounds once. **`internalRateOfReturn`** returns a correctly rounded per-period rate for up to 1,200 cash flows with exactly one sign change.
- **`prorateByDays`** prorates by whole days.
- **`createMoneyHelper`** now returns `ExtendedMoneyHelper`, which adds `compoundInterest`, `amortizeLoan` and `netPresentValue`. `MoneyHelper` is unchanged. Mocks typed as `ReturnType<typeof createMoneyHelper>` need the three new methods.

### Cron Schedules (`/date`)

- **`parseCron`, `isValidCron`, `matchesCron`, `nextCronDate`, `nextCronOccurrences`:** five-field Unix Cron on the wall clock of an IANA zone, UTC by default. Skipped DST times do not occur; repeated times occur twice unless `fold` selects one. The search horizon is bounded and never returns a short list silently.

### CSV Serialization (`/security`)

- **`stringifyCsv`** serializes array or plain-object rows with RFC 4180 quoting, formula protection for headers and cells, and limits on rows, columns, cells and bytes.

### Quality Engineering

- **Independent checks:** token units and valuation are compared with `decimal.js`, Cron with a minute-by-minute `Intl` scanner across time-zone transitions, JWT signatures with `node:crypto`, and CSV output with `parseCsv` round trips.
- **Stricter gates:** enforced coverage is now 98.5% statements, 96% branches, 97% functions and 99% lines. Bundle size limits fail the build when exceeded. 23 mutants cover the new code, and mutation testing runs in parallel.
- **Benchmarks** compare against 1.3.5 and measure new functions without letting them hide a missing or slower existing workload.
- **Docs:** four new guides (JWT, Cron, token units, NPV and IRR) and playground examples for every new area.

## 1.3.5

### Reliability, Architecture & Quality Engineering

- **Async streams** now propagate synchronous upstream failures without waiting for another event. Queued mappers stop on abort or terminal failure. Cleanup preserves the original error even when accessing the iterator return method throws.
- **Cancellation** now reaches pending polls without a timeout and prevents reserved rate-limiter and token-bucket callbacks from starting. Already running work still requires cooperative cancellation.
- **Internal architecture** separates security, Web Crypto, object and financial responsibilities behind the same public entry points. Algorithms, rounding policies and public signatures are unchanged.
- **Financial verification** adds 4,032 distinct exact BigInt compound-interest comparisons alongside 24,000 amortization cases. Additional tests cover precision fallback, async lifecycles, aggregates and cross-domain errors.
- **Quality gates** validate mutation controls and failure evidence, enforce benchmark metadata and block persistent noise after one pooled confirmation. Same-runner comparisons include decimal division, rounding and currency conversion.
- **Release verification** shares CI, CodeQL and source identity checks across npm and JSR. Local verification, agent guidance, acceptance scenarios, generated docs and installed-package probes now cover the maintenance changes.

## 1.3.4

### Fixed — Exact Financial Rounding & Async Stream Cleanup

- **Exact single-period & multi-period `amortizeLoan()` and `compoundInterest()` (`src/modules/money/finance.ts`):** eliminated intermediate fixed-precision division drift in monthly rate powers (`annualRate / 12`), fixing all 54 single-period `half-even` midpoint mismatches (including `3.00 @ 0.10`, `9.00 @ 0.02`, `15.00 @ 0.10`, `21.00 @ 0.02`). Single-period loans (`months === 1`) now compute period interest directly so `monthlyPayment`, `schedule[0].payment`, and `totalPayment` reconcile identically under the documented `P + round(I)` convention; multi-period loans and `compoundInterest` use reduced exact BigInt rationals within a bounded bit budget, error-bounded adaptive high-precision fallback with `ERR_PRECISION_LOSS` on unresolvable boundaries, and exact `O(1)` bounds for ultra-tiny rates even with large principals.
- **Deadlock-free `mapAsyncIterable()` & `batchAsyncIterable()` cleanup (`src/modules/function/stream-map.ts`, `stream-batch.ts`, `stream-internal.ts`):** separated closing, pending upstream `iterator.next()`, and cleanup state so mapper throws/rejections, consumer `break` / `return()`, or `AbortSignal` exits no longer hang forever awaiting a queued `iterator.return()` behind a stuck AsyncGenerator `next()`. Calls `iterator.return()` at most once, detaches cleanup safely with rejection absorption only when a pull is pending or aborted, preserves normal awaited cleanup when safe, and preserves original errors (including falsy rejection reasons and pre-aborted signals even if `return()` throws).

### Internal Modularization & Dependency Boundaries

- **Focused domain modules (`src/modules/money/`, `function/`, `date/`, `timezone/`):** decomposed large monolithic files into single-responsibility internal modules (`money/{types,core,arithmetic,allocation,tax-discount,conversion,format,finance,helper}.ts`, `function/{dedupe,rate-limiter,polling,circuit-breaker,fallback,stream-internal,stream-map,stream-batch,token-bucket,concurrency-limiter}.ts`, `date/{calendar-rules,calendar,business}.ts`, `timezone/{types,parts,dst}.ts`) behind thin compatible facades with zero public API changes, rewritten readable allocation comparator, and automated AST module-boundary & cycle verification (`scripts/verify-module-boundaries.mjs`).

### TypeScript Strictness & SemVer Declaration Guard

- **Strict compiler options & test typechecking (`tsconfig.json`, `tsconfig.test.json`, `scripts/types/tsconfig.exact.json`):** enabled `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`, `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noUnusedLocals`, `noUnusedParameters`, and `noPropertyAccessFromIndexSignature` across dual TypeScript 7 (`typescript-native`) and TypeScript 6 (`tsc`) checks for both source and test trees, plus strict consumer fixtures with `exactOptionalPropertyTypes` enabled.
- **Public declaration signature guard (`api-signatures.json`, `scripts/verify-type-signatures.mjs`):** added AST-normalized `.d.ts`/`.d.mts` comparison locking root and all 16 subpath signatures against the `1.3.3` SemVer baseline with automated negative mutation tests (`npm run test:signatures`).

### Testing, Coverage & Mutation Gates

- **Domain-organized test suites & deterministic Bun discovery (`src/__tests__/`, `scripts/run-bun-tests.mjs`, `jest.config.js`):** reorganized tests into domain directories (`money`, `math`, `async`, `date`, `timezone`, `locale`, `security`, `object`, `text`, `errors`, `core`), replaced the manual Bun file list with deterministic recursive discovery verifying Jest-only exclusions against staleness, added enforced `coverageThreshold.global` (`97%` statements, `93%` branches, `94%` functions, `98%` lines), added an independent BigInt rational oracle covering 2,000 single-period and 22,000 multi-period loan cases plus 450 seeded differential cases (`scripts/stress-money.mjs` for large stress runs), and added targeted mutation testing (`npm run test:mutations`).

### Performance, Security, CI & Shared Agent Tooling

- **Statistical benchmark regression gate (`scripts/benchmark.mjs`, `scripts/benchmark.test.mjs`, `scripts/benchmark-baseline.json`):** upgraded to harness v2 with stable benchmark IDs, PreciseKit vs control separation, warmup + multi-sample median/MAD reporting, confirmation re-measurement, interleaved A/B comparison on PRs, and blocking `bench:ci` thresholds (`--warn-regression 10 --max-regression 20`) measured against the `1.3.3` baseline.
- **Security, CI & shared AI agent guides (`.github/workflows/`, `SECURITY.md`, `CONTRIBUTING.md`, `.agents/`, `GEMINI.md`, `AGENTS.md`, `CLAUDE.md`):** added `audit:dev` (`npm audit --include=dev --audit-level=high`), boundary/limit tests (`src/__tests__/security/boundaries-and-limits.test.ts`), JSR tag/version consistency check in `publish-jsr.yml`, publish-gate alignment, and unified project rules + local `karpathy-guidelines` skill verified by `npm run verify:agents`.

## 1.3.3

### Improved — Fintech & Currency Performance

- **Faster exact `amortizeLoan()`, `compoundInterest()` & minor-unit rendering (`src/modules/money/index.ts`):** eliminated intermediate string-format/re-parse round-trips by constructing `ExactDecimal` values directly from minor units (`ExactDecimal.from`), converting computed decimal results straight to rounded minor-unit `bigint` (`decimalToMinorUnits`), using native `ExactDecimal#pow(n, precision)`, reducing monthly rate fractions with `gcdBigInt`, pre-allocating schedule arrays, adding a zero-padding fast path in `render()` for safe 0-decimal and 2-decimal currency amounts, and guarding extreme scientific-notation rates (e.g. `1e-200000`, `1e200000`) against BigInt-shift CPU spikes and false `ERR_OVERFLOW` — accelerating 12-month `amortizeLoan` by `+84.1%` (`102.8K ops/sec`) with 100% bit-for-bit exact decimal parity.
- **Bounded true-LRU cache for `getCurrencyName()` (`src/modules/formatter/currency.ts`):** added a 64-entry true-LRU cache (matching `getCurrencySymbol()`), accelerating cached lookups by `+703.7%` (`5.58M ops/sec`, `8.0×`) while bypassing non-string locales and never caching failed lookups.

### Quality, Coverage, JSDoc & Interactive Docs

- **Expanded async & fintech edge-case suite (`src/__tests__/v133-perf-and-hardening.test.ts`):** added defensive tests for `createConcurrencyLimiter` (`clear()`, sync throws, pre-aborted signals, queue abort survival), `createTokenBucket` (`tryAcquire`, multi-waiter abort cleanup), `mapAsyncIterable` unordered early breaks, 360-month mortgage schedules, and `getCurrencyName` LRU eviction (`51` suites, `1,860` tests, `99.11%` line / `95.32%` branch coverage).
- **Expanded JSDoc & Playground UX (`src/modules/`, `docs/assets/app.js`):** added JSDoc docblocks to exported option interfaces (`FormatDateOptions`, `RelativeTimeOptions`, `DurationOptions`, `BytesFormatOptions`, `ParseBytesOptions`, `ShortenStringOptions`, `MaskStringOptions`, `SafeJsonStringifyOptions`, `SerializeErrorOptions`, `SerializedError`, `IntervalOverlapOptions`, `EachDayOptions`, `DivideOptions`) and sorting helpers (`insertionSort`, `selectionSort`, `bubbleSort`, `heapSort`, `countingSort`, `radixSort`) for richer IDE IntelliSense and JSR documentation, plus a dedicated **`CSV & ISO Duration`** 1-click Playground preset.

## 1.3.2

### Improved — Core Algorithms & Performance

- **RFC 9562 §6.2 monotonic `generateUuidV7()` (`src/modules/crypto/index.ts`):** upgraded default `generateUuidV7()` calls with an RFC 9562 §6.2 Method 1 12-bit monotonic counter (`rand_a`) so burst generation within the same millisecond (up to 4,096 IDs/ms, advancing timestamp on overflow) is strictly lexicographically ordered inside a single isolate for database B-tree indexes. Tolerates minor NTP backward clock drift up to `10s` while automatically resyncing on larger wall-clock resets (such as test fake-timer teardown or VM snapshot restore), preserving 73 bits of CSPRNG entropy across workers. Explicit `options.timestamp` remains stateless and deterministic.
- **`O(1)` holiday-free `addBusinessDays()` (`src/modules/date/business.ts`):** replaced the 22-step binary search with direct `O(1)` week arithmetic whenever no holidays are configured (default or custom weekends), improving default fast-path throughput by `+72.4%` (`1.12M ops/sec`) with exact `0000-01-01`–`9999-12-31` parity.
- **Bounded LRU cache for `getCurrencySymbol()` (`src/modules/formatter/currency.ts`):** cached resolved currency symbols (up to 64 entries with true LRU promotion on hit) to eliminate repeated `Intl.NumberFormat#formatToParts(0)` array allocations on hot UI/pricing paths.

### Supply Chain Posture & Documentation

- **Cleanest tarball, strict JSR publish & Policy-as-Code guards (`package.json`, `scripts/clean-dist.mjs`, `scripts/verify-package.mjs`, `.github/workflows/publish-jsr.yml`, `src/modules/formatter/country-currencies.ts`, `README.md`):** moved the inline `node -e` dist cleaner out of `package.json` into `scripts/clean-dist.mjs`, declared explicit `publishConfig.provenance: true`, converted `COUNTRY_CURRENCY_PACK` to space-delimited entries (removing the 1,814-character whitespace-free literal from `dist/`), added automated Policy-as-Code checks in `scripts/verify-package.mjs` preventing future inline `node -e` scripts or >256-char packed literals, removed `--allow-slow-types` from live `.github/workflows/publish-jsr.yml`, and added the Socket Security badge (`0` alerts) alongside JSR `100/100` on `README.md`.

## 1.3.1

### Documentation, JSR 100/100 & Playground UX

- **JSR 100/100 documentation & TypeScript IntelliSense:** added `@module` JSDoc docblocks to `src/index.ts` and all 16 curated subpath entrypoints and expanded exported type/option JSDoc coverage from `68.4% → 88.5%`, adding a Policy-as-Code `@module` check in `scripts/verify-site.mjs`, JSR version/score badges in `README.md`, and a **`deno / jsr`** install tab on the docs hero.
- **Live async Web Crypto Playground (`docs/assets/playground-parser.js`, `docs/assets/app.js`):** added allowlisted `runPlaygroundAsync` supporting live browser `SubtleCrypto` execution of `sha256`, `hmacSha256`, and `verifyHmacSha256` (including nested calls) in the **`Crypto & Fintech`** Playground tab without `eval` or `new Function`.

### Performance, Coverage & CI Hardening

- **Faster RFC 4180 `parseCsv` (`src/modules/security/index.ts`):** switched unquoted fields and non-escaped quoted cells from per-character concatenation to `charCodeAt` + `slice` / `indexOf` scanning and safe direct property assignment for non-`__proto__` headers while preserving 100% RFC 4180, DoS, and prototype-pollution guarantees.
- **Async streaming coverage & strict CI (`.github/workflows/ci.yml`, `src/__tests__/v131-hardening.test.ts`):** raised `src/modules/function/stream.ts` coverage to `98.6%` lines / `89.2%` branches, removed `--allow-slow-types` from CI `deno publish --dry-run` to permanently enforce JSR fast-check types, updated CI Deno job labels (`16 subpaths`), and ignored `deno.lock` in `.gitignore`.

## 1.3.0

### Added — Web Crypto & Identifiers (`@fatdevcon/precisekit/crypto`)

- **New curated subpath `#16` (`@fatdevcon/precisekit/crypto`, `2.4 kB` Brotli):** 100% Web Crypto (`globalThis.crypto`) and pure-JS RFC 4648 Base64URL with zero `node:*` or `Buffer` imports across Node 20+, Bun, Deno, modern browsers, and WinterCG/Edge.
- **`generateUuidV7`, `generateToken`, `encodeBase64Url`, `decodeBase64Url`, `sha256`, `hmacSha256`, `verifyHmacSha256`:** time-ordered RFC 9562 UUIDv7 generation, CSPRNG base64url/hex tokens, strict canonical RFC 4648 §5 Base64URL encoding/decoding, SHA-256 digests, and constant-time webhook HMAC-SHA256 verification (supporting optional prefixes like `sha256=`). Also re-exports `constantTimeEqual`, `hasErrorCode`, `getErrorCode`, and `getErrorArgument`.

### Added — Fintech & Ledger Precision

- **`basisPointsToRate`, `rateToBasisPoints`, `percentageChange` (`@fatdevcon/precisekit/math`, `/money`):** exact base-10 basis-point conversions and percentage change without IEEE-754 float drift.
- **`compoundInterest`, `amortizeLoan` (`@fatdevcon/precisekit/money`):** exact currency-scale compound interest (`principal + interest === total`) and fixed-payment monthly loan amortization schedules (0% BNPL and interest-bearing loans, 1–1200 months) guaranteeing zero residual balance and `sum(principal) === principal`.
- **`isValidLuhn` (`@fatdevcon/precisekit/validator`, `/security`):** non-throwing, `O(n)`, ReDoS-free Luhn checksum validator for payment cards and numeric identifiers.

### Added — RFC 4180 CSV & ISO 8601 Durations

- **`parseCsv` (`@fatdevcon/precisekit/security`):** single-pass `O(n)` RFC 4180 CSV parser pairing with `escapeCsvCell` / `formatCsvRow`, supporting UTF-8 BOM stripping, multiline quoted fields, `maxBytes` / `maxRows` DoS bounds, and prototype-pollution-safe `headers: true` object mapping via `Object.defineProperty`.
- **`parseIsoDuration`, `formatIsoDuration` (`@fatdevcon/precisekit/date`):** strict linear-time ISO 8601 duration parser (`±PnYnMnWnDTnHnMnS`) and canonical formatter.

### Added — Async Streaming & Token Bucket

- **`mapAsyncIterable`, `batchAsyncIterable`, `createTokenBucket` (`@fatdevcon/precisekit/async`):** pull-based bounded-concurrency async iterable mapping with true backpressure and upstream `iterator.return()` cleanup on `break`/abort, lazy async stream batching, and a burst-friendly smooth-refill token-bucket rate limiter with `tryAcquire`, `AbortSignal`, and `clear()`.

### Docs, SEO & Verification

- **3 new static SEO guides & Playground upgrade:** added guides for Web Crypto/UUIDv7/HMAC, RFC 4180 CSV/ISO durations, and Fintech loans/async streaming (`9` guides total, `12` URLs in `docs/sitemap.xml`), added a live **`Crypto & Fintech`** Playground tab, expanded `api-surface.json` (`310` root exports, `16` curated subpaths, `15` `ERR_*` codes, `129` root types), and verified across Jest (`1,840` tests), Bun, Edge VM (`46` checks), TypeScript 7 + 6 (`noImplicitOverride`), and JSR staging.

## 1.2.4

### Fixed & Distribution

- **Deno / JSR strict override compatibility (`src/utils/errors.ts`, `tsconfig.json`):** added explicit `override` modifiers to `NumericTypeError[Symbol.hasInstance]` and `NumericRangeError[Symbol.hasInstance]` and enabled `noImplicitOverride: true` in `tsconfig.json`, resolving Deno 2 / JSR `TS4114` checks and enabling official JSR publishing (`jsr:@fatdevcon/precisekit`).

## 1.2.3

### Performance & Bundle Size

- **Compact lazy CLDR currency table (`src/modules/formatter/country-currencies.ts`, `scripts/update-currencies.mjs`):** split the 153 unique ISO 4217 currency codes from the 255-region country lookup pack so `@fatdevcon/precisekit/money` and `@fatdevcon/precisekit/locale` tree-shake away the region map completely, while `getCountryCurrencies` decodes the compact snapshot lazily on first call with identical defensive array-copy semantics.

### Distribution, Tooling & Docs UX

- **JSR OIDC publishing workflow & CI dry-run (`.github/workflows/publish-jsr.yml`, `scripts/prepare-jsr.mjs`):** added a dedicated OIDC trusted-publishing workflow for JSR (`workflow_dispatch` + opt-in automatic release publishing via `JSR_ENABLED=true`), a deterministic staging script that resolves all relative TypeScript imports to explicit `.ts` extensions for `deno publish`, and automated `deno publish --dry-run` verification in CI.
- **Guide UX upgrades (`docs/guides/*`, `docs/assets/guide.js`):** added clipboard `Copy` buttons on install and TypeScript code blocks plus a synchronized light/dark theme toggle on all 6 static SEO guide pages, verified automatically by `scripts/verify-site.mjs`.
- **Dependabot Rollup 5 guard (`.github/dependabot.yml`):** ignored `rollup >= 5.0.0` until `rollup-plugin-dts` declares Rollup 5 peer-dependency support, keeping `rollup@^4.71.1` clean and CI green.

## 1.2.2

### Quality & Engineering Workflow

- **Standardized AI agent lifecycle & rules (`CLAUDE.md`, `AGENTS.md`, `.claude/rules/*`):** codified a 3-tier risk model (`Tier 0 / 1 / 2`), 6-stage release discipline (Audit → Plan → Implement → Verify & Self-Review → Zero Stale Info → Growth/SEO/Owner + Post-Release Verification), Stop/Escalate rules, and added `.claude/rules/11-growth-seo-and-attribution.md`.
- **Branch coverage & Policy-as-Code verification locks:** added `src/__tests__/v122-hardening.test.ts` raising branch coverage across `formatter/currency.ts`, `function/concurrent.ts`, and `normalization/index.ts`; added automated Zero-Stale-Info and doc-import verification against `api-surface.json` in `scripts/verify-site.mjs`; refreshed `scripts/benchmark-baseline.json` and wired benchmark comparison into `.github/workflows/ci.yml`.

### SEO, npmjs.com & Owner Attribution

- **Richer Technical SEO & Owner Knowledge Graph:** added `WebSite` JSON-LD on `docs/index.html`, 3-level `BreadcrumbList` + `datePublished`/`dateModified` JSON-LD across all 6 static SEO guides, deterministic `<lastmod>` in `docs/sitemap.xml` (driven by `package.json#releaseDate`), and enriched Schema.org `Person` (`jobTitle`, `knowsAbout`, `@id`, `sameAs`) for owner `Phan Hoàng Quốc Tú`.
- **Enhanced `npmjs.com` discoverability:** upgraded `README.md` above-the-fold badges and quick value summary (downloads, measured subpath weights, benchmark throughput vs `decimal.js`, multi-runtime & provenance highlights), refined `package.json` keywords, and synced `.github/repository-metadata.json` topics (`deno`, `jsr`).

## 1.2.1

### Security

- **Linear-time `sanitizeFilename` trimming (ReDoS hardening, CWE-1333):** replaced unanchored trailing `[\s.]+$` regular expressions in `src/modules/security/index.ts` with single-pass `O(n)` edge/trailing trim loops (`trimEdgeDotsAndSpaces`, `trimTrailingDotsAndSpaces`), eliminating CodeQL alert `#6` (`js/polynomial-redos`) while preserving identical Unicode whitespace and dot-trimming semantics.
- **Strict verification checks in `scripts/verify-site.mjs`:** replaced array `.includes(...)` URL checks with exact `assert.deepEqual` on `SoftwareSourceCode.author.sameAs` and exact line-set matching on `llms.txt`, eliminating CodeQL alerts `#7` and `#8` (`js/incomplete-url-substring-sanitization`).

## 1.2.0

### Added

- **Graceful async fallbacks (`@fatdevcon/precisekit`, `@fatdevcon/precisekit/async`):** added `withFallback(fn, fallback, options?)` (`WithFallbackOptions`) supporting static fallback values or sync/async error handlers, ignoring `AbortError` by default so caller cancellations propagate cleanly, and pairing naturally with `createCircuitBreaker` and `withTimeout`.
- **6 static SEO & AI-discoverable HTML guides (`docs/guides/`):** auto-generated zero-JS static guide pages covering exact money, decimal math, IANA timezones/DST & business days, boundary security (CSV/filenames/JSON), async resilience, and Edge/Cloudflare Workers/Hono/Next.js/Zod recipes — each with `TechArticle` + `FAQPage` JSON-LD and expanded `docs/sitemap.xml` (9 URLs).
- **Interactive Playground Cookbook presets:** added `percentToRate` and `rateToPercent` to `PLAYGROUND_FUNCTIONS` and added 3 end-to-end live presets (`Checkout`, `Webhook & CSV`, `Timezone & DST`) to `docs/index.html` and `docs/assets/app.js`, verified automatically by `npm run test:site`.
- **Deno verification & JSR manifest:** added `scripts/verify-deno.mjs`, a pinned `deno` job in `.github/workflows/ci.yml`, `npm run test:deno`, and `jsr.json` (excluded from the npm tarball) mapping all 16 TypeScript entrypoints.
- **Benchmark regression guard (`scripts/benchmark.mjs`):** added `--max-regression <percent>` threshold checks alongside new `utcToZonedParts (UTC fast path)` and `createCircuitBreaker (state snapshot)` rows.
- **Owner & Entity SEO attribution:** synchronized author/owner identity (`Phan Hoàng Quốc Tú` / `PhanHoangQuocTu`, GitHub, LinkedIn, Facebook, email) across `package.json`, `README.md`, `LICENSE`, `docs/humans.txt`, `llms.txt`, `docs/llms-full.txt`, `context7.json`, `<link rel="me">`, Open Graph `article:author`, and Schema.org `Person` (`@id` + `sameAs`) on `docs/index.html` and all 6 static guides.

### Performance

- **UTC & fixed-offset fast-path (`@fatdevcon/precisekit/timezone`):** pure-math fast-path in `extractZonedParts` and `zonedTimeToUtc` for `UTC`, `GMT`, `Etc/GMT±N`, and ECMA-402 ISO `±HH:MM` offsets (>10x faster than `Intl.DateTimeFormat#formatToParts`, verified differentially against `Intl` across years `0000–9999`).

### Compatibility

- 100% backward compatible with `1.1.0`: purely additive (`290 → 291` root exports, `15` subpaths, `15` error codes), zero runtime dependencies, `sideEffects: false`, and zero bundler warnings.
- **Dev toolchain & CI upgrades:** upgraded dev dependencies and CI pins to latest stable (`TypeScript 7.1.2`, `@typescript-eslint 8.77.0`, `pnpm 12.30.1`, `rollup 4.71.1`, `minimatch 11.0.21`, `Bun 1.5.0`, `codeql-action v4.39.7`, `setup-deno v2.0.5`) with 0 vulnerabilities across runtime and dev trees.

## 1.1.0

### Added

- **Timer-free async circuit breaker (`@fatdevcon/precisekit`, `@fatdevcon/precisekit/async`):** added `createCircuitBreaker` (`closed` → `open` → `half-open`) with `ERR_CIRCUIT_OPEN` (`CircuitOpenError`), configurable `failureThreshold`, `resetTimeoutMs`, `successThreshold`, `halfOpenMaxCalls`, `shouldRecordFailure` (ignores `AbortError` by default), `onStateChange`, injectable `now` clock, `getSnapshot()`, `reset()`, and `trip()` — zero lingering timers for Edge/serverless runtimes.
- **Exact percentage/rate bridges (`@fatdevcon/precisekit`, `@fatdevcon/precisekit/math`, `@fatdevcon/precisekit/money`):** added `percentToRate` (`"8.25"` → `"0.0825"`) and `rateToPercent` (`0.29` → `"29"`) using exact base-10 arithmetic with zero IEEE-754 drift, cleanly connecting percentage UI inputs and `applyDiscount` with `calculateTax`.
- **Scoped currency conversion (`@fatdevcon/precisekit/money`):** added `convert(amount, rate, to, overrides?)` to `MoneyHelper` returned by `createMoneyHelper`, pre-binding source currency, custom `fractionDigits`, and default `roundingMode`.
- **Type ergonomics (`@fatdevcon/precisekit`, `@fatdevcon/precisekit/async`):** exported `WithRetryOptions` as an alias for `WithRetryParameters` matching the `*Options` convention across the library.
- **AI-first & search discoverability:** auto-generated `llms.txt` (published on GitHub Pages and included in the npm package) and `docs/llms-full.txt` (complete 290-function Markdown reference), added `context7.json` for Context7 MCP indexing, expanded `.github/repository-metadata.json` to 18 curated GitHub topics, sharpened `package.json` npm keywords, added a multi-package stack comparison table in `README.md`, and upgraded `docs/sitemap.xml` to include `llms.txt` and `llms-full.txt`.

### Fixed

- **Cross-entry `instanceof` for `NumericTypeError` and `NumericRangeError`:** tagged instances with non-enumerable `Symbol.for` markers and proxy-safe `Symbol.hasInstance`, so `err instanceof NumericRangeError` / `NumericTypeError` now returns `true` across root ↔ subpath imports, ESM ↔ CJS, multiple copies, and cross-realm VMs.

### Compatibility

- 100% backward compatible with `1.0.0`: purely additive (`287 → 290` root exports, `14 → 15` error codes), zero runtime dependencies, `sideEffects: false`, and zero bundler warnings.

## 1.0.0

### Highlights

- **Stable `1.0.0` API freeze (SemVer 2.0.0):** promotes the verified `1.0.0-rc.1` runtime with zero changes to `src/`, locking all **287** root exports, **15** curated subpaths, **14** `ERR_*` error codes, and **106** root TypeScript declarations under automated CI verification (`api-surface.json` + `npm run test:api-surface`).
- **Breaking changes from `0.10.x`:** removed deprecated `sleep`, `retry`, and `RetryOptions` (migrate to `wait`, `withRetry`, and `WithRetryParameters`); internalized unvalidated low-level sort helpers (`merge`, `countingSortByDigit`, `heapify`) so 100% of public APIs are immutable and input-validated; narrowed `KeySelector<T>` from `any` to `unknown` (`sortBy` uses `defaultCompare` and rejects `NaN` keys with `ERR_INVALID_NUMBER`); and raised minimum runtime to **Node.js 20 LTS** (`engines.node: ">=20.0.0"`).
- **Runtime & quality guarantees:** zero runtime dependencies, `sideEffects: false`, readable unminified ESM/CommonJS + bundled `.d.ts`/`.d.mts`, verified across Node `20/22/24/26`, Bun, Chromium browser, WinterCG/Edge VM (`npm run test:edge`), and npm/Yarn/pnpm/Bun tarball consumers.
- **Documentation & migration:** finalized `docs/migration-v1.md`, `1.x` stability policy in `README.md` and `SECURITY.md`, cross-entry `hasErrorCode` guidance when mixing root and subpath imports, and `scripts/benchmark-baseline.json` for `1.x` regression tracking.

## 1.0.0-rc.1

### Breaking Changes

- **Remove deprecated async helpers (`@fatdevcon/precisekit`, `@fatdevcon/precisekit/async`):** remove `sleep`, `retry`, and `RetryOptions` (deprecated since `v0.7.1`). Migrate to `wait(ms, { signal })` and `withRetry(fn, { retryCount, delay: createBackoffDelay(...), shouldRetry, signal })`.
- **Internalize low-level sort helpers (`@fatdevcon/precisekit`):** stop exporting `merge`, `countingSortByDigit`, and `heapify` from root (`merge` and `heapify` remain internal to `mergeSort`/`heapSort`; unused `countingSortByDigit` is removed). Every public API is now immutable and input-validated.
- **Raise minimum Node.js version to Node.js 20 LTS (`engines.node: ">=20.0.0"`):** Node.js 18 reached end-of-life in April 2025; CI compatibility matrix now verifies Node 20, 22, 24, and 26 alongside Bun, browser, and Edge realms.
- **Remove `any` from `KeySelector<T>`:** `KeySelector<T>` now returns `unknown` instead of `any`, and `sortBy` orders extracted keys via `defaultCompare` (rejecting `NaN` keys with `ERR_INVALID_NUMBER`, consistent with `sort` and `quickSort`).

### Added

- **Post-1.0 SemVer protection (`api-surface.json`, `scripts/verify-api-surface.mjs`):** automated snapshot gate locking all 287 root exports, all 15 subpaths, all `PreciseKitErrorCode` values, and all exported TypeScript types/interfaces in CI and release gates.
- **WinterCG / Edge runtime smoke gate (`scripts/verify-edge.mjs`):** verifies self-contained ESM execution in an isolated realm with zero Node, DOM, Bun, or Deno globals.
- **Performance baseline (`scripts/benchmark-baseline.json`):** reproducible `v1.0.0-rc.1` benchmark snapshot for `--compare` regression tracking across `1.x`.
- **1.0 documentation:** added [docs/migration-v1.md](docs/migration-v1.md), `1.x` Stability & SemVer policy in `README.md`/`SECURITY.md`, real-world multi-subpath Cookbooks, and `src/__tests__/v100-rc.test.ts` (included in `npm run test:bun`).

### Release Pipeline

- Update `scripts/verify-package.mjs` to validate full SemVer (`^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$`), update `.github/workflows/publish.yml` to publish GitHub prereleases to npm dist-tag `next` (protecting `latest`), and update `scripts/release.sh` to detect prerelease versions automatically.

## 0.10.0

### Added

- **Three new curated subpath exports (`12 → 15` total, zero bundler warnings):**
  - `@fatdevcon/precisekit/text`: all 23 Unicode-safe text, case and cleaning helpers (`strip`, `title`, `truncateText`, `slugify`, `camelCase`, `escapeHtml`, `reverseText`, ...) in ~2.2 kB Brotli without pulling numeric, date or currency tables.
  - `@fatdevcon/precisekit/errors`: `NumericTypeError`, `NumericRangeError`, `hasErrorCode`, `getErrorCode`, `getErrorArgument`, `trySync`, `tryAsync`, and `serializeError`.
  - `@fatdevcon/precisekit/runtime`: import-safe runtime capability checks (`isBrowser`, `hasDOM`, `isWebWorker`, `isNode`, `isClient`, `isServer`).
- **Civil date & timezone bridges (`@fatdevcon/precisekit/timezone`, `@fatdevcon/precisekit/date`):** `toCalendarDateInTimeZone` (UTC instant → Gregorian `YYYY-MM-DD` in an IANA zone), `subCalendarMonths`, `addCalendarYears`, and `subCalendarYears` (with month-end and leap-day clamping).
- **Money & locale parity (`@fatdevcon/precisekit/money`, `@fatdevcon/precisekit/locale`):** `isPositiveMoney`, `isNegativeMoney` (and `isPositive`/`isNegative` on `createMoneyHelper`), plus opt-in `allowCustomCurrency?: boolean` on `parseLocalizedCurrency` for custom three-letter currency codes such as `"PTS"` or `"XYZ"`.
- **Async graceful shutdown (`@fatdevcon/precisekit/async`):** `.clear(reason?: unknown): number` on `createConcurrencyLimiter` and `createRateLimiter` to cancel pending queued tasks, detach `AbortSignal` listeners, and clear internal timers while preserving active tasks and rate-limit windows.
- **Error & JSON ergonomics (`@fatdevcon/precisekit/errors`, `@fatdevcon/precisekit/security`):** cross-realm `getErrorCode(error)` and optional `SafeJsonStringifyOptions` (`space`, `maxBytes`) on `safeJsonStringify`.

### Changed

- **Subpath export completeness:** expose `isValidDate`, `formatDate`, and `formatRelativeTime` from `@fatdevcon/precisekit/date` (split internally so `./date` stays free of `decimal.ts`), `safeJsonStringify` + `buildQueryString`/`parseQueryString` from `./security`, `tryAsync` from `./async`, strict converters (`toString`, `toNumber`, `toBoolean`, `toArray`) from `./normalization`, and consistent error classes/guards across domain subpaths.
- **Packaging & verification:** generalize `scripts/clean-subpath-imports.mjs` to trace re-export chunks (`export { ... } from './chunk-*.mjs'`), verify all 15 subpaths across `measure-bundle.mjs`, `verify-package.mjs`, `verify-tarball.mjs`, `verify-docs.mjs`, and `verify-browser.mjs`, and add `src/__tests__/v0100-features.test.ts` (included in `npm run test:bun`).

### Compatibility

- 100% backward compatible with `0.9.4`: purely additive across root (`285 → 292` exports) and 15 subpaths, zero runtime dependencies, `sideEffects: false`, and zero bundler warnings.

## 0.9.4

### Fixed

- **Historical & boundary years in timezone helpers (`@fatdevcon/precisekit/timezone`):** fix `endOfDayInTimeZone` for years `0000–0099` (using `utcMsFromParts` instead of `Date.UTC`'s 1900 shift) and the upper boundary `9999-12-31`, and use proleptic Gregorian era extraction (`en-US-u-ca-gregory-nu-latn` with `era: "short"`) in `extractZonedParts` so year `0000` (1 BC) maps accurately to `year: 0`.
- **Single-element validation & canonicalization in `sumBy` (`@fatdevcon/precisekit/array`):** validate and canonicalize single-element arrays through `summary`/`toDecimalString` instead of returning invalid or unnormalized first values untouched, and add a type-sound `number`-selector overload returning `number`.
- **Circular-reference safety in `deepMerge` (`@fatdevcon/precisekit/object`):** remove an unreachable ternary branch and reject cyclic plain-object references with coded `ERR_INVALID_ARG_VALUE` while preserving shared non-circular DAG references.
- **Sparse-slot parity in `minMoney` / `maxMoney` (`@fatdevcon/precisekit/money`):** explicitly reject sparse array slots with coded `ERR_INVALID_ARG_TYPE`, matching `sumMoney`.

### Changed

- **Consistent `options` validation & diagnostics:** reject `null`, array, or primitive `options` arguments with coded `ERR_INVALID_ARG_TYPE` (`argument: "options"`) across `date`, `business`, `formatter`, `math`, and `async` helpers instead of throwing uncoded runtime destructuring errors; keep `isUrl` strictly non-throwing for malformed options; enrich `formatter/cleaning` `assertText` errors with `received <value>` descriptions.
- **Readonly TypeScript ergonomics:** widen non-mutating array and key inputs from `T[]`/`K[]` to `readonly T[]`/`readonly K[]` across `array`, `object` (`pick`/`omit`), `math/aggregate`, and `algorithms` (keeping mutating `heapify` as `T[]`, and preserving callback array typing in `filterBy`/`findIndexes`).
- **Documentation, config hygiene & verification:** fix the `./date` vs `./formatter` subpath table entries in `README.md` and enforce README subpath-table export verification automatically in `scripts/verify-docs.mjs`; remove unused `"jsx"` and `"@/*"` path aliases from `tsconfig.json`; add `src/__tests__/v094-hardening.test.ts` and include both `safe-conversion.test.ts` and `v094-hardening.test.ts` in `npm run test:bun`.

### Compatibility

- 100% backward compatible with `0.9.3` for all valid inputs: unchanged runtime exports (285), 12 subpaths, zero runtime dependencies, `sideEffects: false`, and zero bundler warnings.

## 0.9.3

### Performance

- **Exact decimal engine & arithmetic (`@fatdevcon/precisekit/math`):** add an exact IEEE 754 `10^0..10^22` fast path in `Decimal#toNumber()`, zero-copy reuse when operands are already `Decimal` instances across `add`/`sub`/`mul`/`div`/`mod`/`cmp`, direct `sub` and inlined exponent alignment without tuple allocations, short plain-decimal & safe-integer fast paths in `Decimal` construction, and module-level `ADD_OPS`/`SUB_OPS`/`MUL_OPS` in `summary`/`subtract`/`multiply`.
- **Pre-compiled record normalizers (`@fatdevcon/precisekit/normalization`):** pre-compile valid schemas once inside `createRecordNormalizer` into reusable field plans while preserving full proxy/accessor safety, nested path propagation, and non-throwing fallback behavior for invalid schemas.
- **Allocation-free timezone extraction (`@fatdevcon/precisekit/timezone`):** share a single `extractZonedParts` loop with `Date.UTC` fast path (keeping historical `<100` year accuracy), `lastZoneKey` LRU recency skip in `getOffsetFormatter`, and single-pass `parseWallTime` validation.

### Changed

- **Consistent validation diagnostics:** enrich validation errors in `timezone`, `date`, `business`, and `array` helpers with `received ...` value descriptions and explicit `options.*` prefixes while preserving existing error classes, `code`, and `argument` contracts.
- **Documentation DX & benchmark tooling (`docs/`, `scripts/`):** expand allowlisted `PLAYGROUND_FUNCTIONS` for broader `"Try live"` coverage on API cards, add `ArrowDown`/`ArrowUp` keyboard navigation and shareable `?q=&cat=` URL query sync to API search, add `--json` and `--compare <baseline>` modes to `scripts/benchmark.mjs`, and add `src/__tests__/v093-perf-and-hardening.test.ts` (included in `npm run test:bun`).

### Compatibility

- 100% backward compatible with `0.9.2`: unchanged public exports, signatures, return kinds and error codes, with zero runtime dependencies.

## 0.9.2

### Performance

- **Money & decimal hot paths (`@fatdevcon/precisekit/money`):** add a precomputed `10^scale` table and plain short-decimal `BigInt` fast path in `toMinorUnits`, a dedicated 64-entry LRU `Intl.NumberFormat` cache in `formatMoney`, and `toCanonicalIntlNumber` to skip redundant `toDecimal` re-parsing on `Intl.NumberFormat` v3 runtimes.
- **BigInt limit & `Intl` LRU caches:** add a `Number.MAX_SAFE_INTEGER` fast path and cached negative bit-length limit in `checkBigInt` (avoiding repeated ~124 KB `BigInt` negation allocations), and skip `Map.delete`/`Map.set` churn in `LruBucket` when hitting the most recently used key.
- **Text, object & rate-limiter throughput:** reuse the shared `Intl.Segmenter` in `reverseText` with printable-ASCII fast paths across `graphemes`, `capitalize`, and `reverseText`, upgrade `createRateLimiter` sliding-window timestamp/waiter queues to O(1) amortized cursor compaction, and short-circuit `diffObjects(a, a)` in O(1) on identical references.

### Changed

- **Clearer validation diagnostics:** enrich error messages across `truncateText`, `shortenString`, `maskString`, `parseLocalizedCurrency`, `wait`/`debounce`/`throttle`, `memoize`, and `withTimeout` with received-value descriptions and explicit `options.*` argument names (preserving existing error classes and `error.code` values).
- **Documentation site UI/UX & benchmarks (`docs/`):** improve light/dark WCAG contrast, themed browser surfaces and active navigation states; add `⌘K`/`Ctrl+K` search shortcut, clear button, domain quick-filter pills, actionable empty state, copyable group import badges, Playground `Reset` + live timing, and `"Try live"` buttons on API examples; expand consumer bundle tracking and `npm run bench` suites.

### Compatibility

- 100% backward compatible with `0.9.1`: unchanged public exports, signatures, return kinds and error codes, with zero runtime dependencies.

## 0.9.1

### Fixed

- **Custom currency `roundingMode` validation (`@fatdevcon/precisekit/money`):** validate `options.roundingMode` before returning early for custom three-letter currencies with `fractionDigits`, so invalid rounding modes consistently throw `ERR_OUT_OF_RANGE` for both supported and custom currencies even when no rounding is required.

### Verification

- Add `src/__tests__/v091-hardening.test.ts` (included in `npm run test:bun`) covering custom currency `roundingMode` validation and defensive edge branches across `money`, `resilience`, `serializeError`, `object`, `security`, and `date`.
- Expand CommonJS (`scripts/types/consumer.cts`) and ESM (`scripts/types/consumer.mts`) type-level consumer contracts with positive and `@ts-expect-error` negative checks for all `v0.9.0` APIs.

### Compatibility

- 100% backward compatible with `0.9.0` for all valid inputs; invalid `roundingMode` values on custom currencies now reject consistently with standard currencies. Zero runtime dependencies and unchanged public API surface.

## 0.9.0

### Added

- **Async resilience (`@fatdevcon/precisekit/async`):** `dedupeAsync` (in-flight single-flight deduplication by key), `createRateLimiter` (sliding-window rate limiter with `maxQueue` and `AbortSignal`), `memoizeAsync` (LRU + TTL + automatic rejection eviction), and `pollUntil` (condition polling with interval/backoff, `timeoutMs`/`ERR_TIMEOUT`, `maxAttempts` and `AbortSignal`).
- **Money & billing ergonomics (`@fatdevcon/precisekit/money`):** `splitMoney`, `prorateMoney`, `absMoney`, `negateMoney`, `minMoney`, `maxMoney`, `isZeroMoney`, `percentageOfMoney`, and per-instance `createMoneyHelper` (zero global state, supports custom `fractionDigits`).
- **Timezone & calendar utilities (`@fatdevcon/precisekit/timezone`, `@fatdevcon/precisekit/date`):** `startOfDayInTimeZone`, `endOfDayInTimeZone` (DST-safe contiguous UTC day partitions), `areIntervalsOverlapping`, `clampDate`, `eachDayOfInterval`, `subCalendarDays`, and `differenceInCalendarDateDays`.
- **Application security (`@fatdevcon/precisekit/security`):** `sanitizeFilename` (strips ASCII control & Unicode bidi spoofing characters, traversal separators and Windows reserved names), `isSafeRelativePath`, `escapeCsvCell` and `formatCsvRow` (RFC 4180 quoting + spreadsheet formula-injection protection).
- **Structured errors & result helpers (`@fatdevcon/precisekit`, `@fatdevcon/precisekit/security`):** `trySync`, `tryAsync` (`{ ok: true, value } | { ok: false, error }`), and `serializeError` (JSON-safe serialization with circular/BigInt/hostile-getter protection and stack traces omitted by default).
- **Object path & diff helpers (`@fatdevcon/precisekit/object`):** `deleteByPath` (immutable deep delete with `ERR_UNSAFE_KEY` protection), `flattenObject`, `unflattenObject`, and `diffObjects`.

### Compatibility

- 100% backward compatible with `0.8.5`: purely additive across all 12 subpaths, zero runtime dependencies, `sideEffects: false`, and every new validation error carries machine-readable `code` and `argument`.

## 0.8.5

### Documentation & Verification

- Document the `merge` sorting helper in `docs/api-data.js` and remove the stale `internal` exemption list from `scripts/verify-docs.mjs`, enforcing 100% documentation coverage across all 254 runtime exports.
- Add `src/__tests__/v085-hardening.test.ts` (and include it in `npm run test:bun`) covering subpath entry barrels and previously untested edge branches in `date`, `function`, `concurrent`, `locale`, `validator`, and `formatter`.
- Exclude `<rootDir>/.release/` from Jest module discovery (`modulePathIgnorePatterns` and `testPathIgnorePatterns`) to eliminate `jest-haste-map` collisions from temporary release verification directories.
- Replace the noisy `console.log` timing block in `src/__tests__/index.test.ts` with deterministic sorting correctness assertions across `quickSort`, `mergeSort`, and `heapSort` (benchmarks remain in `scripts/benchmark.mjs`).

### Compatibility

- No runtime code or declaration changes; the published runtime API and `.d.ts`/`.d.mts` surface are identical to `0.8.4`.

## 0.8.4

### Added

- `getErrorArgument(error)` and an optional `argument` property on validation errors created by PreciseKit, including `NumericTypeError` and `NumericRangeError`. The value is the leading argument name of the message (`"size must be a positive integer"` gives `"size"`, `"options.weekStartsOn must be ..."` gives `"options.weekStartsOn"`). It is absent when the message names no argument, for example `Division by zero`.
- Nine seeded property tests (`src/__tests__/properties.test.ts`) with no new dependency: addition, subtraction, multiplication and rounding against an independent bigint oracle, money minor-unit round trips, `allocateMoney` conservation, `compareMoney`, `chunk`/`flatten` and `unique`.

### Changed

- README: keep only the latest release notes and link to this changelog for history.

### Compatibility

- Purely additive. Error classes, names, codes and messages are unchanged. The `argument` property is derived from the message, so a message that does not start with `<name> must ...` simply has no `argument`.

## 0.8.3

### Verification

- Add `npm run test:browser` (`scripts/verify-browser.mjs`): serves `dist` locally and loads `dist/index.mjs` and the `money` subpath through a native module script in headless Chrome or Chromium, then runs 20 checks (exact math, money, `Intl` formatting, grapheme-safe truncation, time zones with DST, security helpers, async helpers and error codes). It needs no extra dependency. Without a browser it reports "not run"; CI sets `PRECISEKIT_REQUIRE_BROWSER=1` so a missing browser fails there.
- Add `npm run test:types` (`scripts/types/`): compiles an ESM `.mts` and a CommonJS `.cts` consumer against `dist` under NodeNext. It asserts overload return kinds (`number`, `bigint`, `string`), `hasErrorCode` narrowing, the money options and subpath types, and ten `@ts-expect-error` negative cases. `npm run check` now runs it after the build.
- Add a `browser` job to the CI workflow and run `test:browser` in `scripts/release.sh`.

No runtime or declaration changes; the published package contents are identical apart from the version.

## 0.8.2

### Added

- Money helpers accept an optional `fractionDigits` (integer 0 through 18) so a custom three-letter currency code works with `toMinorUnits`, `fromMinorUnits`, `allocateMoney`, `calculateTax`, `applyDiscount`, `addMoney`, `subtractMoney`, `sumMoney`, `compareMoney`, `multiplyMoney`, `roundMoney` and `formatMoney`. `convertMoney` accepts `fromFractionDigits` and `toFractionDigits`.
- `RoundMoneyOptions` now extends `MoneyOptions`.

### Compatibility

- Purely additive. Without `fractionDigits`, every call, result and error message is unchanged, including `Unsupported currency: "XYZ"` for unknown codes.
- A supported code keeps its standard scale. A different `fractionDigits` is rejected with `ERR_INVALID_ARG_VALUE`, so a typo cannot silently change a real currency's precision.
- Invalid `fractionDigits` throws `ERR_INVALID_ARG_TYPE` (not a number) or `ERR_OUT_OF_RANGE`. A custom code that is not three letters throws `ERR_INVALID_ARG_VALUE`.
- No global registry and no module-level state: the scale applies per call.

## 0.8.1

### Added

- `withTimeout` rejects with a `TimeoutError` that now carries `code: "ERR_TIMEOUT"`. `PreciseKitErrorCode` gains `"ERR_TIMEOUT"`.

### Changed

- Validation messages across money, locale, formatter, object, date, helper and async modules now include the received value, for example `countryCode must be a two-letter region code, received "VNM"` and `Unsupported currency: "ZZZ"`. Existing message prefixes are unchanged.
- Update dev dependencies `eslint` and `rollup` to their latest patch releases.

### Compatibility and migration

- Error classes and names are unchanged. An exhaustive `switch` over `PreciseKitErrorCode` needs one more member, `"ERR_TIMEOUT"`.
- Abort reasons, including the `AbortError` created by `getAbortError`, still carry no `code`: a `DOMException` already uses a numeric `code`.

## 0.8.0

### Added

- Every validation error thrown by PreciseKit now carries a machine-readable `code`, so `hasErrorCode(error)` and `hasErrorCode(error, code)` work for all of them. New codes: `ERR_INVALID_ARG_TYPE` (`TypeError`), `ERR_INVALID_ARG_VALUE` (`RangeError`) and `ERR_UNSAFE_KEY` (`TypeError`). Numeric-bound checks reuse `ERR_OUT_OF_RANGE`.
- `safeJsonParse` failures it creates itself (`maxBytes`, `maxDepth`, disallowed property) carry codes too.
- New internal guard test fails the build if a validation error is thrown without a code.

### Compatibility and migration

- Error classes, `name` and messages are unchanged: `instanceof TypeError` / `RangeError` and message checks keep working.
- `PreciseKitErrorCode` is a wider union. An exhaustive `switch` over it now fails to compile with a `never` error until you add the three new members.
- Code that used `error.code === undefined` to detect "not a PreciseKit numeric error" must use `hasErrorCode(error, "ERR_...")` instead.
- Not coded, by design: errors raised by `Intl`, errors thrown by your own callbacks, abort reasons, and the `Timed out` error from `withTimeout`.

## 0.7.3

### Documentation & DX

- Document that `formatCurrency`, `getCurrencySymbol` and `getCurrencyName` accept any three-letter currency code, including custom or unassigned codes such as `XYZ`. Only the syntax is validated; display name and decimals for unknown codes depend on the runtime's `Intl` data.
- `normalizeCurrency` errors now include the received value (`currency must be a three-letter ISO 4217 code, received "USDT"`). The message prefix is unchanged.
- Shorten the README: release history now lives only in this changelog. Keep the subpath table and the object/array helper examples.

No runtime behavior changes other than the error message text.

## 0.7.2

### Documentation & DX

- Make validation messages specific: they name the argument and the received value (`mapConcurrent`, `mapSettledConcurrent`, `batchAsync`, `createBackoffDelay`, `convertMoney`, `roundMoney`, `formatMoney`, `zonedTimeToUtc`, JSON helpers). Redirect, redaction and `normalizeArray` errors explain what to fix. Existing message prefixes are unchanged.
- Add an "Error handling" section to the README and an "Errors and error codes" group to the API reference, with every `ERR_*` code.
- Document `NumericTypeError`, `NumericRangeError`, `heapify` and `countingSortByDigit` in the API reference.
- Add JSDoc to `formatUnit`, `getCurrencyName`, `normalizeWhitespace`, `findMin`, `findMax`, `binarySearch`, `linearSearch`, `merge`, `countingSortByDigit` and `heapify`.

No runtime behavior changes other than the error message text.

## 0.7.1

### Security & Performance

- Normalize `timeZone` cache keys case-insensitively and bound `offsetFormatters` with a 64-entry LRU cache (`src/utils/zone.ts`), preventing unbounded memory growth from mixed-case IANA timezone inputs.
- Share a lazily-indexed `O(1)` `isSupportedCurrency` `Set` between `money` and `locale`, eliminating the linear `countryCurrencies` scan in `parseLocalizedCurrency`.
- Reuse a bounded LRU `Intl.DisplayNames` cache (`getDisplayNames` in `src/utils/intl-cache.ts`) for `getCurrencyName`.

### Fixed

- Treat `deepEqual(new Date(NaN), new Date(NaN))` as `true` (consistent with `deepEqual(NaN, NaN)`) and remove the remaining `any` cast in `src/modules/object/index.ts`.

### Documentation, Tests & DX

- Add soft `@deprecated` JSDoc guidance on `sleep` (prefer `wait`) and `retry` (prefer `withRetry`) without changing behavior.
- Add copyable subpath import badges to API groups in the documentation UI and update FAQ entries for 12 subpaths, `zonedTimeToUtc`, `formatMoney` and `sqrt`.
- Add `src/__tests__/v071-polish.test.ts` and expand `npm run test:bun` from 19 to 24 test suites for stronger Node/Bun parity.
- Add reproducible `npm run bench` (`scripts/benchmark.mjs`) measuring exact math vs `decimal.js`, cached `Intl` helpers, business calendar fast path and security/normalization hot paths.

### Compatibility

- 100% backward compatible with 0.7.0: zero runtime dependencies, `sideEffects: false`, zero bundler warnings across all 12 subpaths.

## 0.7.0

### Added

- DST-safe timezone conversions in `@fatdevcon/precisekit/timezone`: `utcToZonedParts` (exact Gregorian wall-clock decomposition with milliseconds and UTC offset across years 0000–9999) and `zonedTimeToUtc` (wall-clock to UTC `Date` with TC39 Temporal-compatible DST disambiguation: `"compatible" | "earlier" | "later" | "reject"`, emitting `ERR_AMBIGUOUS_TIME` and `ERR_NONEXISTENT_TIME`).
- Money formatting and explicit rounding in `@fatdevcon/precisekit/money`: `roundMoney` and `formatMoney` (enforcing strict currency precision before cached `Intl.NumberFormat` formatting).
- Exact arbitrary-precision math in `@fatdevcon/precisekit/math`: `sqrt` (exact BigInt Newton `isqrt` with configurable `precision` 1–10000), `sign`, `minBig` and `maxBig`.
- Unified cross-realm error guard `hasErrorCode(error, code?)` and `PreciseKitErrorCode` type exported from root and domain subpaths.

### Packaging

- Strip redundant esbuild-hoisted bare `import './chunk-*.mjs'` lines from `dist/subpaths/*.mjs` after verifying transitive reachability via named imports (`scripts/clean-subpath-imports.mjs`), and assert zero esbuild warnings across all 12 subpaths in `scripts/measure-bundle.mjs`.

### Compatibility

- 100% backward compatible with 0.6.2: zero runtime dependencies, `sideEffects: false`, readable unminified output and standalone `dist/index.*` are preserved.

## 0.6.2

### Performance & Packaging

- Remove the transitive `json.ts`/`utf8.ts` re-export from `src/modules/helper/conversion.ts` so `@fatdevcon/precisekit/normalization` no longer links to JSON/UTF-8 chunks.
- Add a zero-allocation fast path in `src/modules/date/business.ts` for the default business calendar (Saturday/Sunday weekend with no holidays).

### Documentation & Maintenance

- Render all 12 curated subpath export sizes (`@fatdevcon/precisekit/<subpath>`) in the documentation site bundle table and add a subpath imports table to `README.md`.
- Expand strict TypeScript `NodeNext` `.mts`/`.cts` tarball consumer checks to cover all 12 subpath entrypoints.
- Update `glob` (`^14.0.9`) and `minimatch` (`^11.0.12`) devDependency overrides so `npm audit` reports 0 vulnerabilities across both production and development dependencies.

### Compatibility

- No breaking changes, no new runtime dependencies; all root and subpath contracts remain unchanged.

## 0.6.1

### Fixed

- Encode unpaired UTF-16 surrogates as `U+FFFD` (`0xEF 0xBF 0xBD`) in the pure-JS UTF-8 fallback (`src/utils/utf8.ts`) so `constantTimeEqual` and `safeJsonParse({ maxBytes })` match `TextEncoder` byte-for-byte in bare VM realms without `TextEncoder`.
- Decouple `safeJsonParse` into `src/modules/helper/json.ts` so `@fatdevcon/precisekit/security` no longer links transitively to the numeric/date chunks.
- Validate non-object `options` explicitly with `TypeError` in `createConcurrencyLimiter`.

### Tests & Maintenance

- Add `src/__tests__/v061-hardening.test.ts` (and include it in `test:bun`) covering UTF-8 fallback parity, deep iterative `safeJsonParse` nesting, nested-array `__proto__` stripping/rejection, limiter option validation, normalization descriptor guards and mixed-kind money operations.
- Measure per-subpath minified, gzip and Brotli sizes in `docs/bundle-data.json`.

### Compatibility

- No breaking changes, no new runtime dependencies; all 0.6.0 root and subpath contracts are preserved.

## 0.6.0

### Added

- Curated subpath exports (`./money`, `./math`, `./locale`, `./date`, `./timezone`, `./normalization`, `./security`, `./async`, `./object`, `./array`, `./formatter`, `./validator`) with matching ESM, CommonJS and TypeScript `.d.ts`/`.d.mts` declarations, while keeping `dist/index.mjs` and `dist/index.js` standalone.
- Exact money v2 helpers: `addMoney`, `subtractMoney`, `sumMoney`, `compareMoney`, `multiplyMoney` and `convertMoney`, plus O(1) lazy `Set` currency validation.
- Normalization v2: `optional` and `nullable` field descriptors with accurate TypeScript inference, composable `createRecordNormalizer` and `createArrayNormalizer` preserving nested error paths, and `safeToDecimalString` / `safeToCalendarDate` bridge converters.
- Async & concurrency v2: `createConcurrencyLimiter` (FIFO semaphore with `AbortSignal`, `activeCount` and `pendingCount`), `createBackoffDelay` (capped exponential backoff with full/equal jitter) and `AbortSignal` support in `withTimeout`.
- Civil date & business calendar v2: `previousBusinessDay`, `listBusinessDays`, `isValidCalendarDate`, `compareCalendarDates`, `addCalendarDays` and `addCalendarMonths` (timezone-independent Gregorian `YYYY-MM-DD` with end-of-month clamping).
- Boundary security v2: runtime-neutral `constantTimeEqual`, hardened `safeJsonParse` options (`maxBytes`, `maxDepth`, `protoPolicy: "preserve" | "strip" | "reject"`), and `keyPatterns` + custom `mask` callback in `redactSensitiveFields`.

### Compatibility

- 100% backward compatible with 0.5.5: no existing function, signature, runtime result, error code or root/`dist/*` export path changed. Zero runtime dependencies and `sideEffects: false` are preserved.

## 0.5.5

### Added

- `omitBy` copies an object without the own enumerable string and symbol properties accepted by a predicate. It is the complement of `pickBy` with the same key order, getter behavior and prototype safety: the result holds plain data properties, an own `__proto__` key is copied as data and no prototype changes. A type-guard predicate narrows each property to `Exclude<T[K], S>`.

### Performance

- Reuse bounded caches of `Intl.DateTimeFormat` instances for `formatInTimeZone`, `getTimeZoneName`, `isTimeZone` and localized date-token names, of `Intl.NumberFormat` for `getCurrencySymbol`, and of currency fraction digits for the money helpers. Results, thrown errors and error types are unchanged. `Intl.Locale` objects and option sets that cannot be serialized are never cached.
- Put the formatter cache in a small internal module that does not import the numeric engine, so date and time zone imports gain no numeric code.

### Tests

- Add tests for formatter reuse (cache hits, separation by locale and options, bounded size, failed construction not cached), time zone and currency parity, `date-fns` English output parity and linear-time `isEmail`, `isUrl` and `isUuid` on hostile input.

### Maintenance

- Add `omitBy` to the documentation API reference, the bundle-size consumer fixtures, the package, tarball and type consumer checks and the Bun test list, which also gets the new test files.

### Compatibility

- No existing function, signature, runtime result, error code or export path changed. The package still has zero runtime dependencies.

### Notes

- `groupBy`, `chunk`, `partition`, `mapValues` and `unique(arr, keySelector)` already exist, so no aliases such as `uniqBy` are added.

## 0.5.4

### Maintenance

- Fix the packed-install check so Yarn can write its lockfile when `CI=true`, which stopped the 0.5.3 publish workflow before anything was published. The package contents are unchanged from 0.5.3.

## 0.5.3

### Performance

- Reuse a bounded cache of locale parsing rules for repeated number, currency and percent inputs while preserving exact decimal output and strict validation.

### Maintenance

- Update Node.js types, typescript-eslint, Rollup and transitive development dependencies.
- Pin CI and publish to Node.js 26.15.0 LTS and npm 12.2.3. Add Node.js 26 to the package compatibility matrix and update the pinned CodeQL action.
- Run source type checks with TypeScript 7.0.2 and retain TypeScript 6 checks for the Jest and lint toolchain.
- Verify installation of the packed package with npm, Yarn 4.19.0, pnpm 12.29.0 and Bun 1.4.5. Accept npm 11 and 12 pack output and isolate TypeScript consumer checks from parent project configuration.

## 0.5.2

### Security

- Replace date-format tokenization, timezone suffix matching and byte-size parsing with linear-time processing to address the three reported ReDoS locations, preserving public formatting contracts.
- Replace single-pass FAQ tag stripping in documentation generation and verification with a shared linear extractor that handles nested and incomplete delimiters. Keep entity decoding separate from JSON-LD script encoding.
- Add adversarial date, number and documentation-text regression tests, including large inputs.

### Maintenance

- Audit CI and npm OIDC publishing, preserve provenance and document external configuration and verification requirements in the v0.5.2 release report.
- Synchronize package metadata and the documentation playground for 0.5.2. No public APIs, error codes, export paths or runtime dependencies are added.

## 0.5.1

### Added

- `compactNullish` removes only `null` and `undefined` from an array and keeps `0`, `false`, `""`, `NaN` and `0n`. It accepts readonly arrays, returns a new array and narrows the element type with `NonNullable`.
- `hasByPath` reports whether a nested path is made of own properties, so properties whose value is `undefined` count and inherited ones do not. It uses the `getByPath` path syntax, never runs getters and returns `false` for array holes, primitives and empty paths.
- `pickBy` copies the own enumerable string and symbol properties accepted by a predicate into a new object with plain data properties. A type-guard predicate narrows the result type, and an own `__proto__` key is copied as data without changing any prototype.
- Contributor documentation: `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, issue and pull request templates and `CODEOWNERS`.

### Changed

- `getByPath`, `setByPath` and `hasByPath` accept readonly array paths. The change only widens the accepted parameter type.
- Added tests for `withTimeout` timer cleanup, late-rejection handling, error messages and argument validation, and documented its 2147483647 ms timer limit. Its behavior is unchanged.
- Rebuilt the documentation site with a documentation-style layout, compact searchable API cards, copyable code blocks, an accessible mobile sidebar and consistent light and dark themes. The themes use `light-dark()`, which needs a browser from 2024 or later.
- Replaced the bundle-size chart with horizontal bars on one gzip scale that separate historical fixtures from the current measurement, and added the new helpers to the measured consumer fixtures.
- Redesigned the README with badges, a contents list, a compatibility table and security notes.
- Updated development dependencies to their latest stable releases, including `tsup` 9, `eslint` 10.13, `@typescript-eslint` 8.72, `rollup` 4.65 and `ts-jest` 29.4.15, and removed the unused `eslint-config-prettier`. Rebuilding the unchanged 0.5.0 sources with the new toolchain produced byte-identical `dist` files.
- Building the repository now needs Node.js 22.18 or newer because `tsup` 9 requires it. The published package still supports Node.js 18 and newer.
- `scripts/release.sh` no longer pushes or publishes. It runs the pre-release checks and prints the tag and release commands.

### Security

- GitHub Actions are pinned to full commit SHAs at their latest major versions, and CI has concurrency groups, `persist-credentials: false` and a Node 18, 20, 22 and 24 compatibility matrix.
- The publish workflow uses npm trusted publishing (OIDC) with provenance instead of a long-lived token. It needs the npm trusted publisher and a GitHub `npm` environment to be configured before the next release.
- Added CodeQL and dependency-review workflows and grouped Dependabot updates.

### Compatibility

- No existing function, signature, runtime result, error code or export path changed. The package still has zero runtime dependencies, readable unminified output and side-effect-free named exports.

## 0.5.0

### Added

- Exact money conversion, proportional allocation, inclusive/exclusive taxes and fixed/percentage discounts with explicit currency precision policies.
- Typed record/array normalization with indexed errors, own-property validation and safe failure results.
- Strict locale-aware number, currency and percent parsers that preserve exact decimal text.
- Ordered concurrency-limited mapping, settled mapping and lazy asynchronous batches with AbortSignal support.
- Timezone-independent business-calendar helpers with configurable weekends and caller-supplied holidays.
- Redirect validation, safe fallback selection, cycle-preserving field redaction and URL sanitization for logs.

### Changed

- Renamed the package from `@fatdevcon/utilities` to `@fatdevcon/precisekit` and moved the active repository and documentation URLs to the PreciseKit identity.
- Updated documentation synchronization, package, tarball and static-site verification to resolve current package identity, version and URLs from authoritative manifest metadata instead of stale release literals.
- Renamed the checked-in playground bundle to `docs/assets/precisekit.mjs` and synchronized installation commands, imports, SEO metadata and crawler URLs.

### Compatibility

- Existing functions, signatures, ESM/CommonJS behavior, TypeScript declarations, exact numeric behavior and root export paths are unchanged after updating the package import name.
- The package retains zero runtime dependencies, readable unminified output and side-effect-free named exports.
- Historical release notes continue to use the package name under which those versions were published.

## 0.4.2

### Fixed

- Replaced the documentation playground's dynamic source execution with a bounded parser for allowlisted synchronous public calls and data literals. Editable text is no longer compiled or executed as JavaScript.
- Moved API reference data to an ESM export and removed dynamic compilation of that data from documentation verification.

### Improved

- Refined the static documentation interface with local system font stacks, retained light and dark themes, keyboard navigation, responsive API browsing and stable anchors.
- Removed third-party font requests from the documentation site. The site now uses only local browser fonts and the checked-in package artifact.
- Added safe-playground checks to the static-site verification and audited all 195 documented public functions against the built package.

### Compatibility

- No public library API, runtime dependency, ESM/CJS import path, declaration contract or exact numeric behavior changed.

## 0.4.1

### Added

- `strip`, `lstrip`, `rstrip`: ECMAScript whitespace trimming or an explicit Unicode code-point set.
- `title`: Unicode word casing that preserves whitespace/punctuation and internal apostrophes.
- `firstChar`, `lastChar`: grapheme endpoints with a documented code-point fallback without `Intl.Segmenter`.
- `safeToNumber`, `safeToInteger`, `safeToBigInt`, `safeToBoolean`, `safeToString`: unknown-input conversion with explicit `null` failure results, safe integer checks and no object coercion in numeric/boolean conversion.

### Improved

- `capitalize` extracts only the first grapheme instead of segmenting the entire input; the rest of the string and the existing locale argument remain unchanged.
- Segmenter instances initialize lazily and are reused without retaining user text.

### Fixed

- Importing the root package no longer fails solely because `Intl.Segmenter` is absent. Existing grapheme/word formatters still require it when called; new endpoints provide their documented fallback.

### Tests

- Added Unicode, hostile-object/proxy, precision, strict-API compatibility, JSON and seeded property/oracle regressions.
- Extended installed ESM/CJS and TypeScript consumer probes for the new APIs and version consistency.
- Added reproducible browser-consumer bundle measurement and bounded million-character/10,000-level JSON stress checks and benchmarks.

### Documentation

- Documented all new signatures, failure contracts, numeric syntax, floating-point limits, Unicode fallback and casing differences in README and the API reference.
- Updated website release metadata and playground examples; preserved existing strict conversions, JSON result types and capitalization behavior.
- Zero runtime dependencies, unminified builds and existing public import paths remain unchanged.

## 0.4.0

### Added

- Local-calendar date arithmetic (`addWeeks`, subtraction helpers and year helpers), boundaries, comparisons, injectable-now predicates, full-unit differences and calendar metadata.
- Import-safe runtime capability checks for browser, DOM, Node, Bun-backed server contexts and browser workers.
- Immutable collection ergonomics: `sort`, `enumerate`, `take`, `drop`, `first`, `last`, `minBy`, `maxBy` and exact `sumBy`.
- Strict primitive guards, safe JSON result helpers, strict conversion helpers and prototype-safe query-string helpers.

### Changed

- Date/month arithmetic and IANA offset calculation now preserve proleptic Gregorian years `0`–`99` instead of inheriting JavaScript's `Date` constructor/`Date.UTC` 1900-year adjustment.
- Package verification now validates SemVer shape instead of a release-specific version literal, so future release candidates do not inherit a stale assertion.
- README and static API reference document the new API contracts, local-date semantics, runtime definitions and 0.3.7 → 0.4.0 upgrade path.

### Compatibility

- No intentional breaking changes. Existing root imports, exact numeric behavior, zero runtime dependencies and readable ESM/CJS output are retained.

## 0.3.7

- README: the Socket badge rendered as a broken image on npm (its endpoint is behind a bot challenge); replaced with a static badge that links to the live report. The bundlephobia badge is replaced with a registry-backed unpacked-size badge.
- Documentation site: the size comparison and release notes now show the current version.

## 0.3.6

- Clearer package description for npm search and a more precise keyword set.
- Test-only fix: the local time zone offset assertion no longer fails on runtimes whose zone is UTC (it compared `0` with `-0`). The library itself is unchanged.

## 0.3.5

### Changed

- **No runtime dependencies.** `decimal.js` and `date-fns` are replaced by an in-package BigInt decimal engine and an ISO 8601 parser and formatter. The bundle shrinks from 90.9 kB to 59.1 kB minified (32.3 kB to 21.4 kB gzipped) as measured on the full package, and installing the package adds nothing else to `node_modules`.
- The old engines moved to `devDependencies` and act as test oracles: hundreds of thousands of seeded random operations are compared against `decimal.js` and `date-fns`, and a differential run over the public API compared 720,000 calls with 0.3.4 with no differences.
- Published files are no longer minified and no longer ship source maps, so they read like source and are easy to audit.
- Very long numbers convert to and from text in chunks, which keeps 300,000-digit values fast on JavaScriptCore (Bun) as well as V8.
- `formatDate` now accepts `FormatDateOptions` (`timeZone`, `locale`, `weekStartsOn`, `firstWeekContainsDate`, `useAdditionalWeekYearTokens`, `useAdditionalDayOfYearTokens`). The tokens match date-fns, and a date-fns `Locale` object is still accepted as `locale`.
- `formatDate(date, "")` returns `""` instead of throwing a `TypeError`.
- The protected-token error for `YY`, `YYYY`, `D` and `DD` has a shorter message, and no console warning is printed for the other protected tokens.

### Added

- `parseISO`, `addDays`, `addMonths`, `startOfDay`, `endOfDay`, `differenceInCalendarDays`.
- `parseDuration` (inverse of `formatDuration`) and `parseBytes` (inverse of `formatBytes`, with `base` and `bigint` options).
- `setByPath` (immutable, prototype-pollution safe) and `escapeRegExp`.
- Error code `ERR_INVALID_FORMAT`.
- A redesigned documentation site with a live playground that runs the real package in the browser, and a CHANGELOG, a security policy, CI and publish workflows with npm provenance.

## 0.3.4

- Package landing page and discoverability metadata for the documentation site.

## 0.3.3

- Time zone offsets in seconds, minutes or hours, with an optional native `Date#getTimezoneOffset` direction.

## 0.3.2

- Time zone utilities: `isTimeZone`, `getTimeZoneOffset`, `getTimeZoneName`, `formatInTimeZone`.

## 0.3.1

- Abort-aware `wait`, `withRetry`, `sleep`, `retry` and related helpers.

## 0.3.0

- Big-number support: every numeric helper accepts numbers, bigints and numeric strings, with exact decimal math, stable error codes and common helpers.
