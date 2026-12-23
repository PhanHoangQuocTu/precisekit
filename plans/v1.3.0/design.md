# PreciseKit `v1.3.0` — Big Upgrade Design Document

## 1. Strategic Goal & SemVer Contract (`1.2.4 -> 1.3.0`)

`v1.3.0` is a purely additive **minor** release under strict **SemVer 2.0.0 (`1.x`)** that expands `@fatdevcon/precisekit` into four high-demand production domains while strictly preserving all core invariants:

- **Zero runtime dependencies** (`decimal.js` and `date-fns` remain dev-only test oracles).
- **100% backward compatibility** with `1.2.4` (no breaking signature, return-kind, or error-code changes).
- **Platform-neutral Web Standards:** works identically across **Node.js >=20**, **Bun**, **Deno**, **modern browsers**, and **WinterCG/Edge** (`Cloudflare Workers`, `Vercel Edge`) with zero `node:*` or `Buffer` imports at runtime.
- **Dual distribution:** npm (`@fatdevcon/precisekit`) + JSR (`jsr:@fatdevcon/precisekit`), `sideEffects: false`, `minify: false`, `noImplicitOverride: true`, `0` esbuild/bundler warnings, `0` CodeQL alerts.

**Surface summary:**
- Root exports: **`291 → 310`** (`+19` cohesive public functions).
- Curated subpaths: **`15 → 16`** (adding **`@fatdevcon/precisekit/crypto`**).
- Error codes: **`15`** (reuses existing stable `ERR_*` codes).
- Static SEO guides: **`6 → 9`** (`docs/sitemap.xml`: **`9 → 12` URLs**).

---

## 2. Pillar 1 — Edge-Native Web Crypto & Identifiers (`@fatdevcon/precisekit/crypto`)

**Owner module:** `src/modules/crypto/index.ts` (new subpath `#16`: `./crypto`).
**Dependencies:** internal `encodeUtf8` (`src/utils/utf8.ts`), `constantTimeEqual` (`src/modules/security/index.ts`), `codedTypeError` / `codedRangeError` (`src/utils/errors.ts`), and standard Web Crypto (`globalThis.crypto`).

Also re-exports `constantTimeEqual`, `hasErrorCode`, `getErrorCode`, `getErrorArgument` in the `/crypto` subpath so webhook/auth handlers need only a single subpath import.

| API | Signature | Contract & Edge Cases |
| --- | --- | --- |
| `generateUuidV7` | `generateUuidV7(options?: UuidV7Options): string` | RFC 9562 UUIDv7 (`48-bit` Unix ms timestamp + version `7` + variant `10xx` + `74-bit` CSPRNG random). Optional `{ timestamp?: number \| Date }` (default `Date.now()`; rejects invalid dates, `< 0`, or `> 0xffff_ffff_ffff` with `ERR_OUT_OF_RANGE`). Output is canonical lowercase `xxxxxxxx-xxxx-7xxx-[89ab]xxx-xxxxxxxxxxxx`. |
| `generateToken` | `generateToken(byteLength?: number, options?: GenerateTokenOptions): string` | CSPRNG random token (`byteLength` integer `1..1024`, default `32`). `options.encoding`: `"base64url"` (default) \| `"hex"`. |
| `encodeBase64Url` | `encodeBase64Url(input: string \| Uint8Array): string` | Pure-JS RFC 4648 §5 base64url encoder (no `=`, `-` and `_`, UTF-8 for strings, zero `Buffer`/`btoa` stack limits). |
| `decodeBase64Url` | `decodeBase64Url(input: string): Uint8Array` | Strict RFC 4648 §5 decoder: rejects non-alphabet chars, whitespace, `length % 4 === 1`, and non-zero canonical trailing bits with `ERR_INVALID_FORMAT`. |
| `sha256` | `sha256(input: string \| Uint8Array, options?: DigestOptions): Promise<string>` | Web Crypto `crypto.subtle.digest("SHA-256", ...)` returning lowercase `"hex"` (default) or `"base64url"`. |
| `hmacSha256` | `hmacSha256(secret: string \| Uint8Array, message: string \| Uint8Array, options?: DigestOptions): Promise<string>` | Web Crypto HMAC-SHA256 for webhook signing (Stripe, GitHub, Shopify, VNPay, MoMo). Rejects empty secret (`ERR_INVALID_ARG_VALUE`). |
| `verifyHmacSha256` | `verifyHmacSha256(secret: string \| Uint8Array, message: string \| Uint8Array, signature: string, options?: VerifyHmacOptions): Promise<boolean>` | Computes `hmacSha256` and compares via `constantTimeEqual`. Supports `{ encoding?: "hex" \| "base64url", prefix?: string }` (e.g. `prefix: "sha256="` for GitHub webhooks). Returns `false` on prefix/length/value mismatch without leaking timing; throws only on invalid `secret`/`message`/`options`. |

---

## 3. Pillar 2 — Fintech & Ledger Precision (`@fatdevcon/precisekit/money`, `/math`, `/validator`)

Reuses the existing exact BigInt `Decimal` and minor-unit money engines with minimal bundle delta.

| API | Subpaths | Signature | Contract & Edge Cases |
| --- | --- | --- | --- |
| `basisPointsToRate` | `math`, `money`, root | `basisPointsToRate(bps: NumericInput): string` | Exact base-10 shift `bps / 10000` (`50 → "0.005"`, `"12.5" → "0.00125"`). |
| `rateToBasisPoints` | `math`, `money`, root | `rateToBasisPoints(rate: NumericInput): string` | Exact base-10 shift `rate * 10000` (`0.005 → "50"`, `"0.00125" → "12.5"`). |
| `percentageChange` | `math`, root | `percentageChange(from: NumericInput, to: NumericInput, options?: DivideOptions): string` | Exact `((to - from) / \|from\|) * 100` (e.g. `100 → 125` gives `"25"`, `100 → 75` gives `"-25"`, `-100 → -50` gives `"50"`). Rejects `from === 0` with `ERR_DIVISION_BY_ZERO`. |
| `compoundInterest` | `money`, root | `compoundInterest(principal: NumericInput, annualRate: NumericInput, years: NumericInput, options: CompoundInterestOptions): CompoundInterestResult` | Exact currency-scale compounding (`principal >= 0`, `annualRate >= 0`, `years >= 0`, `compoundsPerYear` integer `1..366` default `1`, total integer periods `years * compoundsPerYear` `0..10_000`, `roundingMode` default `"half-even"`). Computes `(1 + r/n)^(n*t)` via exact decimal power at high working precision and rounds once to currency minor units. Returns `{ principal, interest, total }` where `principal + interest === total`. |
| `amortizeLoan` | `money`, root | `amortizeLoan(principal: NumericInput, annualRate: NumericInput, months: number, options: MoneyOptions): LoanAmortizationResult` | Exact fixed-payment monthly loan schedule (`principal >= 0`, `annualRate >= 0`, `months` integer `1..1200`). Handles `annualRate === 0` (0% installments) and `annualRate > 0` (standard PMT formula at high working precision). Tracks every period in exact minor units and adjusts the final payment so remaining `balance` is strictly `"0.00"` (or `"0"` for 0-decimal currencies) and `sum(principal) === principal`, `sum(payment) === totalPayment === principal + totalInterest`. |
| `isValidLuhn` | `validator`, `security`, root | `isValidLuhn(value: unknown): boolean` | Non-throwing, O(n), ReDoS-free Luhn checksum validator for payment cards / IDs. Accepts ASCII digits (optionally separated by spaces or hyphens, total `2..64` digits); rejects anything else with `false`. |

---

## 4. Pillar 3 — RFC 4180 CSV Import & ISO 8601 Durations (`@fatdevcon/precisekit/security`, `/date`)

| API | Subpaths | Signature | Contract & Edge Cases |
| --- | --- | --- | --- |
| `parseCsv` | `security`, root | `parseCsv(input: string, options?: ParseCsvOptions): string[][] \| Record<string, string>[]` | Single-pass O(n) RFC 4180 CSV parser (zero regex backtracking) pairing with `escapeCsvCell` / `formatCsvRow`. Options: `delimiter` (default `","`), `headers` (default `false`; when `true` creates plain objects via `Object.defineProperty` so `__proto__` headers cannot pollute prototypes), `stripBom` (default `true`), `skipEmptyLines` (default `false`), `maxBytes` (default `1_048_576`), `maxRows` (default `100_000`). Throws `ERR_OUT_OF_RANGE` on DoS limits and `ERR_INVALID_FORMAT` on unclosed/malformed quotes. |
| `parseIsoDuration` | `date`, root | `parseIsoDuration(input: string): IsoDurationParts` | Strict ISO 8601 duration parser (`±PnYnMnWnDTnHnMnS`, fractional last component supported with `.` or `,`). Rejects empty `"P"`, `"PT"`, or malformed order with `ERR_INVALID_FORMAT`. Returns `{ sign: 1 \| -1, years, months, weeks, days, hours, minutes, seconds }`. |
| `formatIsoDuration` | `date`, root | `formatIsoDuration(parts: Partial<IsoDurationParts>): string` | Formats validated duration components into canonical ISO 8601 duration (`{ hours: 1, minutes: 30 } → "PT1H30M"`, all-zero → `"PT0S"`, `sign: -1` → `"-PT1H"`). |

---

## 5. Pillar 4 — Async Streaming & Token Bucket (`@fatdevcon/precisekit/async`)

**Owner module:** `src/modules/function/stream.ts` (re-exported in `src/entries/async.ts` and `src/index.ts`).

| API | Subpaths | Signature | Contract & Edge Cases |
| --- | --- | --- | --- |
| `mapAsyncIterable` | `async`, root | `mapAsyncIterable<T, R>(source: AsyncIterable<T> \| Iterable<T>, mapper: (item: T, index: number) => R \| PromiseLike<R>, options?: MapAsyncIterableOptions): AsyncGenerator<R, void, undefined>` | Bounded-concurrency pull-based async stream mapper (`concurrency` default `1`, `ordered` default `true`, `signal?: AbortSignal`). True backpressure (reads at most `concurrency` items ahead), closes source via `iterator.return?.()` on abort, error, or early consumer `break`. |
| `batchAsyncIterable` | `async`, root | `batchAsyncIterable<T>(source: AsyncIterable<T> \| Iterable<T>, options: BatchAsyncIterableOptions): AsyncGenerator<T[], void, undefined>` | Streams sync or async iterables in contiguous batches of `batchSize` (positive safe integer), flushing the final partial batch and honoring `signal?: AbortSignal` + cleanup on early `break`. |
| `createTokenBucket` | `async`, root | `createTokenBucket(options: TokenBucketOptions): TokenBucket` | Burst-friendly token-bucket rate limiter (`capacity`, `refillTokens`, `refillIntervalMs`, optional `initialTokens`, `maxQueue`, injectable `now` clock). Exposes callable `bucket(fn, { cost?, signal? })`, synchronous `tryAcquire(cost?)`, `availableTokens`, `pendingCount`, and `clear(reason?)` with leak-free timer cleanup. |

---

## 6. Docs, Playground, SEO & Verification Plan

1. **Build & Subpaths:** wire `./crypto` into `tsup.config.ts`, `rollup.config.mjs`, `package.json#exports`, `jsr.json#exports`, `scripts/measure-bundle.mjs`, `scripts/verify-package.mjs`, `scripts/verify-edge.mjs`, `scripts/verify-deno.mjs`, `scripts/verify-browser.mjs`, `scripts/types/consumer.{mts,cts}`, and update `api-surface.json` (`310` root exports, `16` subpaths, `15` error codes).
2. **Documentation & Playground:**
   - Document all 19 new APIs with parameters, returns, throws, and examples in `docs/v050-api.js` (new group `crypto` + `money`, `security`, `concurrency`) and `docs/api-data.js` (`arithmetic`, `validators`, `calendar-v040`).
   - Add sync `v1.3.0` functions (`generateUuidV7`, `generateToken`, `encodeBase64Url`, `decodeBase64Url`, `basisPointsToRate`, `rateToBasisPoints`, `percentageChange`, `compoundInterest`, `amortizeLoan`, `isValidLuhn`, `parseCsv`, `parseIsoDuration`, `formatIsoDuration`) to `PLAYGROUND_FUNCTIONS` + add a new live Playground tab (**`Crypto & CSV`**).
   - Add **3 new static SEO guides** (`web-crypto-uuidv7-webhook-hmac-edge`, `rfc4180-csv-parse-iso-duration-typescript`, `fintech-loan-amortization-async-streaming`) expanding `docs/sitemap.xml` from `9 → 12` URLs.
   - Update `README.md`, `CHANGELOG.md`, `package.json` keywords, `context7.json`, `llms.txt`, `docs/llms-full.txt`, and `scripts/benchmark.mjs` / `scripts/benchmark-baseline.json`.
3. **Verification Gates:**
   - Comprehensive unit, edge-case, property, prototype-pollution, ReDoS, abort-race, and financial-identity tests in `src/__tests__/v130-features.test.ts` (wired into Jest & Bun).
   - Full gates: `npm run check` (TS 7 + TS 6 with `noImplicitOverride`, ESLint, Jest, build 0 warnings, `test:types`, `test:api-surface`, `test:edge`), `node scripts/prepare-jsr.mjs`, `npm run docs:sync`, `npm run test:package`, `npm run test:docs`, `npm run test:site`, `npm run test:bun`, `npm run audit`, `npm run test:tarball`, and critical self-review before release.
