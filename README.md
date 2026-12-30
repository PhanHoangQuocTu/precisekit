# <!-- package-metadata:display-name -->PreciseKit<!-- /package-metadata:display-name -->

<!-- package-metadata:tagline -->Exact, Safe &amp; Reliable TypeScript Utilities<!-- /package-metadata:tagline -->

<p>
  <a href="https://www.npmjs.com/package/@fatdevcon/precisekit"><img alt="npm version" src="https://img.shields.io/npm/v/@fatdevcon/precisekit?color=0b5fff&label=npm"></a>
  <a href="https://jsr.io/@fatdevcon/precisekit"><img alt="JSR version" src="https://jsr.io/badges/@fatdevcon/precisekit"></a>
  <a href="https://jsr.io/@fatdevcon/precisekit/score"><img alt="JSR Score" src="https://jsr.io/badges/@fatdevcon/precisekit/score"></a>
  <a href="https://socket.dev/npm/package/@fatdevcon/precisekit"><img alt="Socket Security" src="https://socket.dev/api/badge/npm/package/@fatdevcon/precisekit"></a>
  <a href="https://www.npmjs.com/package/@fatdevcon/precisekit"><img alt="npm monthly downloads" src="https://img.shields.io/npm/dm/@fatdevcon/precisekit?color=0b5fff&label=downloads"></a>
  <a href="https://github.com/PhanHoangQuocTu/precisekit/actions/workflows/ci.yml"><img alt="CI status" src="https://img.shields.io/github/actions/workflow/status/PhanHoangQuocTu/precisekit/ci.yml?branch=master&label=CI"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/npm/l/@fatdevcon/precisekit?color=2da44e"></a>
  <img alt="Zero runtime dependencies" src="https://img.shields.io/badge/runtime%20dependencies-0-2da44e">
  <img alt="Subpaths 0.3 to 14.2 kB Brotli" src="https://img.shields.io/badge/subpaths-0.3–14.2%20kB%20Brotli-0b5fff">
  <img alt="Node.js 20 or newer" src="https://img.shields.io/badge/node-%E2%89%A520-5fa04e">
  <img alt="TypeScript declarations included" src="https://img.shields.io/badge/types-included-3178c6">
</p>

<!-- package-metadata:description -->Zero-dependency TypeScript utilities for exact math, financial calculations, safe data handling, locale parsing, dates, security and async workflows.<!-- /package-metadata:description -->

- **Exact by default**: decimal and BigInt arithmetic, minor-unit money, compound interest, loan amortization, NPV/IRR, exact Web3 token units (0–78 decimals), basis points, and strict locale parsing.
- **Edge-native Web Crypto & boundary security**: HS256 JWT (`signJwtHs256`/`verifyJwtHs256`), RFC 9562 UUIDv7, ULID, CSPRNG tokens, strict Base64URL/Base32/Base58/hex, constant-time webhook HMAC-SHA256, RFC 4180 CSV parse & stringify, linear-time filename sanitization, Luhn checks, prototype-safe JSON/objects, and log redaction.
- **Dates, async & auditable distribution**: DST-safe IANA timezones, five-field Cron schedules, ISO 8601 durations, business calendars, async streaming backpressure & circuit breakers — zero runtime dependencies, 16 domain subpaths (`0.3–14.2 kB` Brotli), `sideEffects: false`, readable unminified ESM/CommonJS + bundled `.d.ts`/`.d.mts`, dual npm + JSR (`jsr:@fatdevcon/precisekit`), SLSA npm provenance, and tested on Node 20–26, Bun, Deno, Chromium, and WinterCG/Edge.

[Documentation](https://phanhoangquoctu.github.io/precisekit/) ·
[API reference](https://phanhoangquoctu.github.io/precisekit/#api) ·
[Playground](https://phanhoangquoctu.github.io/precisekit/#playground) ·
[llms.txt](llms.txt) ·
[Changelog](CHANGELOG.md)

## Contents

[Install](#install) · [Quick start](#quick-start) · [Why PreciseKit](#why-precisekit) · [Guides](#guides) · [Workflows](#workflows) · [New in 1.4](#new-in-14) · [New in 1.3](#new-in-13) ·
[Cookbooks](#cookbooks) · [Compatibility](#compatibility) · [Bundle size](#bundle-size-and-tree-shaking) ·
[Error handling](#error-handling) · [Stability](#stability-and-semver) · [Security](#security) · [Migration](#migration) · [Author](#author-and-maintainer) · [Contributing](#contributing-and-license)

## Install

```sh
npm install @fatdevcon/precisekit
# pnpm add @fatdevcon/precisekit · yarn add @fatdevcon/precisekit · bun add @fatdevcon/precisekit
# Deno / JSR: deno add jsr:@fatdevcon/precisekit
```

Requires Node.js 20+, Bun, Deno, a modern browser through a bundler, or a WinterCG/Edge runtime. Locale behavior
follows the runtime's ICU/Intl data.

## Quick start

```ts
import { summary, round, formatCurrency, allocateMoney } from "@fatdevcon/precisekit";

summary(0.1, 0.2); // 0.3
round(1.005, 2); // 1.01
formatCurrency("12345678901234567890.129", "USD");
// "$12,345,678,901,234,567,890.13"
allocateMoney("10.00", [1, 1, 1], { currency: "USD" });
// ["3.34", "3.33", "3.33"]
```

Use decimal strings or bigint when a JavaScript number cannot retain all digits.
Existing numeric helpers preserve their documented number/bigint/string result
kinds and throw typed errors rather than silently overflowing or underflowing.
No function can recover precision already lost before receiving a number.

Try it without installing: [open the playground](https://phanhoangquoctu.github.io/precisekit/#playground).
Using an AI coding assistant? Point it at [`llms.txt`](https://phanhoangquoctu.github.io/precisekit/llms.txt) (also shipped inside the npm package) or [`llms-full.txt`](https://phanhoangquoctu.github.io/precisekit/llms-full.txt).

## Why PreciseKit?

Replace a fragmented multi-package utility stack with **one audited, zero-dependency package** and small domain subpaths:

| Production need | Typical multi-package stack | PreciseKit subpath (0 deps) |
| --- | --- | --- |
| Exact decimal math, minor-unit money, loans, NPV/IRR & token units | `decimal.js` + `dinero.js` + custom amortization | `@fatdevcon/precisekit/money` (11.3 kB Brotli) · `/math` (7.5 kB) |
| Edge Web Crypto: HS256 JWT, UUIDv7, ULID, encodings & webhook HMAC | `uuid` + `nanoid` + `node:crypto` shims | `@fatdevcon/precisekit/crypto` (7.3 kB Brotli) |
| IANA timezones, DST disambiguation, Cron, ISO durations & business calendars | `date-fns` + `date-fns-tz` + `tinyduration` | `@fatdevcon/precisekit/timezone` (4.2 kB) · `/date` (10.9 kB) |
| Async streaming backpressure, token bucket, rate limiter & circuit breaker | `p-retry` + `p-limit` + `opossum` + `bottleneck` | `@fatdevcon/precisekit/async` (6.6 kB Brotli) |
| RFC 4180 CSV parse/serialize, safe filenames, Luhn & prototype-safe JSON | `papaparse` + `sanitize-filename` + redactors | `@fatdevcon/precisekit/security` (6.8 kB Brotli) |
| Unicode grapheme text, Vietnamese slugs, object diff & runtime guards | `lodash-es` + `slugify` + `graphemer` | `@fatdevcon/precisekit/text` (3.0 kB) · `/object` (3.9 kB) · `/runtime` (0.3 kB) |

<a id="api-index"></a>

## Workflows

| Need | APIs |
| --- | --- |
| Exact money, valuation & token units | `toMinorUnits`, `fromMinorUnits`, `allocateMoney`, `splitMoney`, `prorateMoney`, `prorateByDays`, `calculateTax`, `applyDiscount`, `compoundInterest`, `amortizeLoan`, `netPresentValue`, `internalRateOfReturn`, `parseTokenUnits`, `formatTokenUnits`, `convertTokenUnits`, `basisPointsToRate`, `rateToBasisPoints`, `percentageChange`, `percentToRate`, `rateToPercent`, `addMoney`, `subtractMoney`, `sumMoney`, `compareMoney`, `multiplyMoney`, `convertMoney`, `roundMoney`, `formatMoney`, `isZeroMoney`, `isPositiveMoney`, `isNegativeMoney`, `createMoneyHelper` |
| Web Crypto, JWT, IDs & encodings | `signJwtHs256`, `verifyJwtHs256`, `decodeJwt`, `generateUuidV7`, `extractUuidV7Timestamp`, `generateUlid`, `extractUlidTimestamp`, `generateToken`, `encodeBase64Url`, `decodeBase64Url`, `encodeBase32`, `decodeBase32`, `encodeBase58`, `decodeBase58`, `encodeHex`, `decodeHex`, `isHexAddress`, `shortenAddress`, `sha256`, `hmacSha256`, `verifyHmacSha256`, `constantTimeEqual` |
| External data | `normalizeRecord`, `normalizeArray`, `createRecordNormalizer`, `createArrayNormalizer`, nullable `safeTo*` converters, `trySync`, `tryAsync`, `getErrorCode`, `getErrorArgument`, `serializeError` |
| Locale parsing | `parseLocalizedNumber`, `parseLocalizedCurrency`, `parseLocalizedPercent` |
| Async streaming & resilience | `mapAsyncIterable`, `batchAsyncIterable`, `createTokenBucket`, `mapConcurrent`, `mapSettledConcurrent`, `batchAsync`, `createConcurrencyLimiter`, `createRateLimiter`, `createCircuitBreaker`, `withFallback`, `dedupeAsync`, `memoizeAsync`, `pollUntil`, `createBackoffDelay`, `withRetry`, `withTimeout` |
| Dates, Cron, ISO durations & business calendars | `parseCron`, `isValidCron`, `matchesCron`, `nextCronDate`, `nextCronOccurrences`, `parseIsoDuration`, `formatIsoDuration`, `isBusinessDay`, `addBusinessDays`, `differenceInBusinessDays`, `nextBusinessDay`, `previousBusinessDay`, `listBusinessDays`, `isValidCalendarDate`, `compareCalendarDates`, `addCalendarDays`, `subCalendarDays`, `differenceInCalendarDateDays`, `addCalendarMonths`, `subCalendarMonths`, `addCalendarYears`, `subCalendarYears`, `toCalendarDateInTimeZone` |
| CSV, URLs, filenames & logs | `parseCsv`, `stringifyCsv`, `escapeCsvCell`, `formatCsvRow`, `isValidLuhn`, `isSafeRedirectUrl`, `getSafeRedirectTarget`, `redactSensitiveFields`, `sanitizeUrlForLogging`, `constantTimeEqual`, `safeJsonParse`, `sanitizeFilename`, `isSafeRelativePath` |
| Collections and objects | `compactNullish`, `pickBy`, `omitBy`, `pick`, `omit`, `getByPath`, `hasByPath`, `setByPath`, `deleteByPath`, `flattenObject`, `unflattenObject`, `diffObjects`, `deepMerge` |
| Existing utilities | Exact arithmetic, date/timezone formatting, Unicode text, immutable collections, retry, debounce and validators |

The [API reference](https://phanhoangquoctu.github.io/precisekit/#api) documents
each signature, default, return kind, error and example.

## Guides

Focused walkthroughs with copy-paste TypeScript examples, bundle budgets, and framework recipes:

- [Exact Money, Tax, Discounts & Allocation in TypeScript](https://phanhoangquoctu.github.io/precisekit/guides/exact-money-typescript/)
- [Fix `0.1 + 0.2` Floating-Point Math without `decimal.js`](https://phanhoangquoctu.github.io/precisekit/guides/decimal-math-javascript/)
- [DST-Safe IANA Timezones & Business Days](https://phanhoangquoctu.github.io/precisekit/guides/iana-timezone-dst-business-days/)
- [Prevent CSV Formula Injection, Path Traversal & Prototype Pollution](https://phanhoangquoctu.github.io/precisekit/guides/csv-injection-filename-security/)
- [Zero-Dependency Rate Limiter, Circuit Breaker, Single-Flight & Retry](https://phanhoangquoctu.github.io/precisekit/guides/async-rate-limiter-circuit-breaker/)
- [Cloudflare Workers, Hono, Next.js Edge & Zod Integration Recipes](https://phanhoangquoctu.github.io/precisekit/guides/edge-cloudflare-workers-utilities/)
- [Web Crypto UUIDv7, Base64URL & Webhook HMAC-SHA256 (Edge-Ready)](https://phanhoangquoctu.github.io/precisekit/guides/web-crypto-uuidv7-webhook-hmac-edge/)
- [RFC 4180 CSV Parsing & ISO 8601 Durations in TypeScript](https://phanhoangquoctu.github.io/precisekit/guides/rfc4180-csv-parse-iso-duration-typescript/)
- [Fintech Loan Amortization, Luhn & Async Stream Backpressure](https://phanhoangquoctu.github.io/precisekit/guides/fintech-loan-amortization-async-streaming/)
- [Sign & Verify HS256 JWTs with Web Crypto](https://phanhoangquoctu.github.io/precisekit/guides/jwt-hs256-web-crypto-typescript/)
- [DST-Safe Cron Schedules in IANA Time Zones](https://phanhoangquoctu.github.io/precisekit/guides/dst-safe-cron-timezone-typescript/)
- [Exact Web3 Token Units with BigInt](https://phanhoangquoctu.github.io/precisekit/guides/exact-web3-token-units-typescript/)
- [Exact NPV & IRR for Cash Flows](https://phanhoangquoctu.github.io/precisekit/guides/npv-irr-cash-flow-typescript/)

## New in 1.4

- **HS256 JWT (`/crypto`):** `signJwtHs256` and `verifyJwtHs256` use Web Crypto, accept one algorithm, verify the signature before reading claims and return a typed result. `decodeJwt` reads a token without verifying it.
- **Identifiers and encodings (`/crypto`):** `generateUlid`, `extractUlidTimestamp`, `extractUuidV7Timestamp`, strict Base32, Base58 and hex codecs, `isHexAddress` (format only) and `shortenAddress` (display only).
- **Exact token units (`/money`):** `parseTokenUnits`, `formatTokenUnits` and `convertTokenUnits` handle 0 to 78 decimals with `bigint` and refuse silent precision loss.
- **Valuation (`/money`):** `netPresentValue` rounds once, `internalRateOfReturn` returns a correctly rounded per-period rate, and `prorateByDays` charges whole days. `createMoneyHelper` gains `compoundInterest`, `amortizeLoan` and `netPresentValue`.
- **Cron schedules (`/date`):** `parseCron`, `isValidCron`, `matchesCron`, `nextCronDate` and `nextCronOccurrences` follow the wall clock of any IANA zone, with defined behavior for skipped and repeated DST times.
- **CSV serialization (`/security`):** `stringifyCsv` writes array or object rows with quoting, formula protection and size limits.

## New in 1.3

- **Edge-native Web Crypto & Identifiers (`@fatdevcon/precisekit/crypto`):** added subpath `#16` (expanded in `1.4` with HS256 JWT, ULID & Base32/Base58/hex) with RFC 9562 §6.2 monotonic `generateUuidV7` (strictly increasing up to 4,096 IDs/ms), `generateToken` (CSPRNG), strict RFC 4648 `encodeBase64Url` / `decodeBase64Url`, `sha256`, `hmacSha256`, and constant-time webhook `verifyHmacSha256` (`prefix: "sha256="`) — 100% Web Crypto, zero `node:*` or `Buffer` imports.
- **Fintech & ledger precision (`@fatdevcon/precisekit/money`, `/math`, `/validator`):** added `compoundInterest`, `amortizeLoan` (0% BNPL and interest-bearing schedules with guaranteed `0.00` final balance), `basisPointsToRate`, `rateToBasisPoints`, `percentageChange`, and zero-allocation linear-time `isValidLuhn`.
- **RFC 4180 CSV parsing & ISO 8601 durations (`@fatdevcon/precisekit/security`, `/date`):** added single-pass `parseCsv` (BOM stripping, multiline quotes, `maxBytes`/`maxRows` DoS guards, prototype-safe `headers: true`) plus `parseIsoDuration` and `formatIsoDuration`.
- **Async streaming backpressure & Token Bucket (`@fatdevcon/precisekit/async`):** added pull-based `mapAsyncIterable` (bounded concurrency, ordered/unordered, upstream `iterator.return()` cleanup), `batchAsyncIterable`, and burst-friendly `createTokenBucket`.
- **9 static SEO guides, JSR docs, live async Web Crypto Playground & v1.3.4 reliability hardening (`1.3.0`–`1.3.4`):** expanded static guides from `6 → 9` (`12` sitemap URLs), added a `Deno / JSR` install tab, live `sha256`/`hmacSha256`/`verifyHmacSha256` execution in **`Crypto & Fintech`**, a dedicated **`CSV & ISO Duration`** Playground tab, exact single-period/multi-period `amortizeLoan` & `compoundInterest` rounding, deadlock-free `mapAsyncIterable`/`batchAsyncIterable` cleanup, strict 7-flag TypeScript checking, AST SemVer signature locking (`api-signatures.json`), and a statistical benchmark regression gate.

Earlier releases (including `1.2.0`–`1.2.4`, `1.1.0`, and `1.0.0`) are listed in [CHANGELOG.md](CHANGELOG.md).

### Subpath imports

Import domain modules directly in Node.js, Bun, CommonJS, ESM or TypeScript without loading unrelated exports:

| Subpath | Example import |
| --- | --- |
| `@fatdevcon/precisekit/money` | `addMoney`, `splitMoney`, `prorateMoney`, `compoundInterest`, `amortizeLoan`, `netPresentValue`, `internalRateOfReturn`, `parseTokenUnits`, `formatTokenUnits`, `basisPointsToRate`, `percentToRate`, `createMoneyHelper` |
| `@fatdevcon/precisekit/math` | `summary`, `divide`, `round`, `sqrt`, `basisPointsToRate`, `percentageChange`, `percentToRate`, `factorial` |
| `@fatdevcon/precisekit/crypto` | `signJwtHs256`, `verifyJwtHs256`, `generateUuidV7`, `generateUlid`, `encodeBase58`, `encodeHex`, `generateToken`, `encodeBase64Url`, `decodeBase64Url`, `sha256`, `hmacSha256`, `verifyHmacSha256`, `constantTimeEqual` |
| `@fatdevcon/precisekit/locale` | `parseLocalizedNumber`, `parseLocalizedCurrency`, `parseLocalizedPercent` |
| `@fatdevcon/precisekit/date` | `formatDate`, `isValidDate`, `parseISO`, `parseIsoDuration`, `formatIsoDuration`, `addBusinessDays`, `nextCronDate`, `matchesCron`, `subCalendarMonths`, `addCalendarYears` |
| `@fatdevcon/precisekit/timezone` | `formatInTimeZone`, `zonedTimeToUtc`, `startOfDayInTimeZone`, `endOfDayInTimeZone`, `toCalendarDateInTimeZone` |
| `@fatdevcon/precisekit/normalization` | `normalizeRecord`, `createRecordNormalizer`, `createArrayNormalizer`, `toNumber` |
| `@fatdevcon/precisekit/security` | `parseCsv`, `stringifyCsv`, `escapeCsvCell`, `formatCsvRow`, `sanitizeFilename`, `isValidLuhn`, `safeJsonParse`, `safeJsonStringify`, `constantTimeEqual` |
| `@fatdevcon/precisekit/async` | `mapAsyncIterable`, `batchAsyncIterable`, `createTokenBucket`, `createCircuitBreaker`, `withFallback`, `dedupeAsync`, `createRateLimiter`, `memoizeAsync`, `pollUntil` |
| `@fatdevcon/precisekit/object` | `deleteByPath`, `diffObjects`, `flattenObject`, `unflattenObject`, `pickBy`, `omitBy`, `deepMerge` |
| `@fatdevcon/precisekit/array` | `compactNullish`, `groupBy`, `chunk`, `unique` |
| `@fatdevcon/precisekit/formatter` | `formatDate`, `formatCurrency`, `formatBytes`, `formatDuration`, `parseBytes` |
| `@fatdevcon/precisekit/text` | `strip`, `title`, `truncateText`, `slugify`, `camelCase`, `escapeHtml`, `reverseText` |
| `@fatdevcon/precisekit/validator` | `isEmail`, `isUrl`, `isUuid`, `isValidLuhn`, `isDefined` |
| `@fatdevcon/precisekit/errors` | `hasErrorCode`, `getErrorCode`, `getErrorArgument`, `trySync`, `tryAsync`, `serializeError` |
| `@fatdevcon/precisekit/runtime` | `isBrowser`, `isNode`, `isServer`, `isClient`, `isWebWorker`, `hasDOM` |

### Object and array helpers

```ts
import { compactNullish, hasByPath, getByPath, pickBy, omitBy } from "@fatdevcon/precisekit";

compactNullish([0, null, "", undefined, false, 1]); // [0, "", false, 1]

const data = { a: { b: undefined, list: [{ id: 1 }] } };
hasByPath(data, "a.b"); // true  (own property, value is undefined)
getByPath(data, "a.b"); // undefined
hasByPath(data, "a.list[0].id"); // true
hasByPath({}, "toString"); // false (inherited, not own)

pickBy({ id: 7, note: null, flag: false }, (value) => value !== null);
// { id: 7, flag: false }

omitBy({ id: 7, note: null, flag: false }, (value) => value === null);
// { id: 7, flag: false }

import { deleteByPath, diffObjects, flattenObject, unflattenObject } from "@fatdevcon/precisekit/object";

deleteByPath({ user: { name: "An", age: 30 } }, "user.age"); // { user: { name: "An" } }
diffObjects({ a: 1, b: 2 }, { a: 1, b: 3, c: 4 });
// [{ path: "b", kind: "changed", before: 2, after: 3 }, { path: "c", kind: "added", after: 4 }]
unflattenObject(flattenObject({ user: { name: "An" } })); // { user: { name: "An" } }
```

- `compactNullish` removes only `null` and `undefined`; `0`, `false`, `""`, `NaN` and `0n` stay.
- `hasByPath` checks own properties only, never runs getters and returns `false` for array holes and primitives.
- `omitBy` is the complement of `pickBy`: it copies an object without the properties the predicate accepts.
- `pickBy` keeps own enumerable string and symbol keys the predicate accepts and writes plain data properties, so an own `__proto__` key cannot pollute prototypes.

## Money without hidden rounding

```ts
import { toMinorUnits, calculateTax, percentToRate, amortizeLoan, createMoneyHelper } from "@fatdevcon/precisekit/money";

toMinorUnits("123.45", { currency: "USD" }); // 12345n
toMinorUnits("1.005", { currency: "USD", roundingMode: "half-even" }); // 100n
calculateTax("100.00", percentToRate("8.25"), { currency: "USD", mode: "exclusive" });
// { subtotal: "100.00", tax: "8.25", total: "108.25" }

// Single-period loan: exact half-even midpoint (3.00 * 0.10 / 12 = 0.025 -> 0.02)
amortizeLoan("3.00", "0.10", 1, { currency: "USD" });
// { monthlyPayment: "3.02", totalPayment: "3.02", totalInterest: "0.02", schedule: [{ period: 1, payment: "3.02", principal: "3.00", interest: "0.02", balance: "0.00" }] }

// Multi-period loan: fixed monthly payment with exact final-installment reconciliation
amortizeLoan("1000.00", "0.06", 12, { currency: "USD" });
// { monthlyPayment: "86.07", totalPayment: "1032.80", totalInterest: "32.80", schedule: [/* 12 rows ending at balance "0.00" */] }

const usd = createMoneyHelper({ currency: "USD", locale: "en-US" });
usd.split("10.00", 3);               // ["3.34", "3.33", "3.33"]
usd.prorate("30.00", 10, 30);        // "10.00"
usd.convert("100.00", "25450", "VND"); // "2545000"
usd.format("1234.50");               // "$1,234.50"
```

Excess input precision rejects unless `roundingMode` is explicit. Generated tax,
percentage discounts, `compoundInterest`, and `amortizeLoan` default to `half-even`.
For single-period loans (`months === 1`), `amortizeLoan` applies `principal + round(periodInterest)`
so `monthlyPayment`, `schedule[0].payment`, and `totalPayment` always match; multi-period loans
(`months` 2–1200) adjust the final payment so `sum(principal) === principal` and ending balance is `"0.00"`.
Decimal intermediate exponents and working precision are bounded (`ERR_OVERFLOW` / `ERR_PRECISION_LOSS`
throw explicitly if an input exceeds exact representable limits rather than silently rounding wrong).
Tax rate `"0.08"` means 8%; discount percentage `"15"` means 15%. Discounts above the original reject.
Currency support uses the bundled active-tender snapshot and ICU decimal scales;
these helpers do not implement jurisdiction-specific accounting or tax law.

### Custom currencies

A code outside the bundled list is rejected unless you say how many minor-unit digits it has:

```ts
import { toMinorUnits, formatMoney, convertMoney } from "@fatdevcon/precisekit";

const points = { currency: "PTS", fractionDigits: 3 };
toMinorUnits("1.234", points); // 1234n
formatMoney("1234.5", { ...points, locale: "en-US" }); // "PTS 1,234.500"
convertMoney("1.000", "2", { from: "PTS", fromFractionDigits: 3, to: "USD" }); // "2.00"
```

`fractionDigits` is an integer from 0 through 18. A supported code keeps its standard scale, and a conflicting value
(`{ currency: "USD", fractionDigits: 3 }`) is rejected. Without `fractionDigits`, behavior is unchanged.

## Normalize untrusted records

```ts
import { normalizeRecord, strip, safeToInteger, safeToBoolean } from "@fatdevcon/precisekit";

const result = normalizeRecord(
  { name: "  Minh  ", age: "21", active: "true" },
  { name: strip, age: safeToInteger, active: safeToBoolean },
);
if (result.success) {
  result.data; // inferred { name: string; age: number; active: boolean }
} else {
  result.errors; // path, code and safe message
}
```

Nullish returns and exceptions are failures. Own data properties are read without
invoking getters. Missing fields fail unless a schema descriptor supplies a
default. Array failures expose indexed successes/errors rather than a misleading
complete output array. Caller-provided normalizers remain responsible for their
own side effects and mutations.

## Parse locale data exactly

```ts
import { parseLocalizedNumber, parseLocalizedPercent } from "@fatdevcon/precisekit";

parseLocalizedNumber("1.234,56", { locale: "de-DE" }); // "1234.56"
parseLocalizedPercent("12.5%", { locale: "en-US" }); // "0.125"
```

Parsing is strict standard notation with locale-specific digits, grouping and
affixes. It returns canonical decimal strings without rounding; malformed
grouping, exponent and compact notation reject.

## Bound asynchronous work

```ts
import {
  mapConcurrent, mapAsyncIterable, batchAsync, dedupeAsync, createRateLimiter,
  createCircuitBreaker, withFallback, memoizeAsync, pollUntil,
} from "@fatdevcon/precisekit/async";
import { hasErrorCode } from "@fatdevcon/precisekit/errors";

const values = await mapConcurrent([1, 2, 3], async n => n * 2, { concurrency: 2 });
const sizes = await batchAsync(values, async batch => batch.length, { batchSize: 2 });

// Streaming with early break / AbortSignal cleanup (never deadlocks behind a pending upstream pull)
const controller = new AbortController();
for await (const doubled of mapAsyncIterable([1, 2, 3, 4], async (n) => n * 2, { concurrency: 2, signal: controller.signal })) {
  if (doubled === 4) break; // stops pulling, invokes upstream iterator.return() at most once
}

const fetchUser = dedupeAsync(async (id: string) => ({ id }));
const limiter = createRateLimiter({ limit: 10, windowMs: 1000, maxQueue: 50 });
const breaker = createCircuitBreaker({ failureThreshold: 5, resetTimeoutMs: 15_000 });
const safeUser = await withFallback(
  () => breaker(() => fetchUser("u_1")),
  () => ({ id: "u_1", cached: true }),
  { shouldFallback: (err) => hasErrorCode(err, "ERR_CIRCUIT_OPEN") },
);
const cachedLoad = memoizeAsync(async (id: string) => id, { maxSize: 100, ttlMs: 30_000 });
const job = await pollUntil(() => ({ ready: true }), { validate: r => r.ready, timeoutMs: 5000 });
```

Mapping preserves input order by default. With `ordered: false`, streaming emits completed results as they become available. A synchronous upstream failure rejects the pending read with the original reason. Abort prevents queued mapper callbacks from starting. Pass the signal to active I/O for cooperative cancellation. Fail-fast and abort stop new scheduling while
in-flight tasks continue with rejection handlers attached. Abort rejects with
the signal reason. In `mapAsyncIterable` and `batchAsyncIterable`, consumer
`break`, `return()`, mapper errors, and `AbortSignal` trigger upstream
`iterator.return()` at most once; if an upstream `AsyncGenerator` is blocked inside
a pending `next()` call, the consumer exits promptly while cleanup is detached
safely (JavaScript cannot forcibly cancel an arbitrary non-cancellable upstream
Promise, so pass `signal` to upstream I/O when immediate upstream cancellation is
needed). `mapSettledConcurrent` collects task failures; abort still
rejects the whole operation. `dedupeAsync` shares in-flight promises per key,
`memoizeAsync` uses LRU + TTL and automatically evicts rejected promises,
`createRateLimiter` enforces a sliding time window with timer cleanup,
`createCircuitBreaker` is timer-free (Edge-safe) and ignores `AbortError` by
default, and `withFallback` serves static or dynamic fallbacks while propagating
`AbortError`.

## Civil dates and safe logs

```ts
import {
  addBusinessDays, startOfDayInTimeZone, getSafeRedirectTarget,
  sanitizeUrlForLogging, sanitizeFilename, formatCsvRow, serializeError,
} from "@fatdevcon/precisekit";

addBusinessDays("2026-12-24", 1, { holidays: ["2026-12-25"] }); // "2026-12-28"
startOfDayInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh").toISOString();
// "2026-01-15T17:00:00.000Z"
getSafeRedirectTarget("https://evil.example", { fallback: "/" }); // "/"
sanitizeUrlForLogging("https://example.com/?token=secret&page=1");
// "https://example.com/?token=%5BREDACTED%5D&page=1"
sanitizeFilename("../invoice\u202E.pdf"); // "_invoice.pdf"
formatCsvRow(["Alice", -42.5, "=SUM(A1)"]); // "Alice,-42.5,'=SUM(A1)"
serializeError(new TypeError("bad input")); // { name: "TypeError", message: "bad input" }
```

Business calendars accept strict Gregorian `YYYY-MM-DD` strings, years
0000–9999, independently of timezone. Holidays are caller supplied.
Redirect validation is not SSRF protection. Redaction supports plain objects,
arrays, cycles and cloned Dates; unsupported structures/accessors reject.

## Cookbooks

### 1. SaaS billing & proration pipeline

```ts
import { createMoneyHelper } from "@fatdevcon/precisekit/money";
import { parseLocalizedCurrency } from "@fatdevcon/precisekit/locale";
import { differenceInCalendarDateDays } from "@fatdevcon/precisekit/date";

const usd = createMoneyHelper({ currency: "USD", locale: "en-US" });
const monthlyPrice = parseLocalizedCurrency("$99.00", { locale: "en-US", currency: "USD" });
const usedDays = differenceInCalendarDateDays("2026-03-11", "2026-03-01"); // 10
const charge = usd.prorate(monthlyPrice, usedDays, 31); // "31.94"
const invoice = usd.calculateTax(charge, "0.08", "exclusive");
// { subtotal: "31.94", tax: "2.56", total: "34.50" }
```

### 2. Untrusted API payload boundary pipeline

```ts
import { safeJsonParse, redactSensitiveFields } from "@fatdevcon/precisekit/security";
import { createRecordNormalizer, safeToInteger } from "@fatdevcon/precisekit/normalization";
import { strip } from "@fatdevcon/precisekit/text";
import { getErrorCode, serializeError } from "@fatdevcon/precisekit/errors";

const normalizeUser = createRecordNormalizer({ name: strip, age: safeToInteger }, { unknownKeys: "reject" });
const parsed = safeJsonParse(rawBody, { maxBytes: 16_384, maxDepth: 8, protoPolicy: "reject" });
if (!parsed.ok) {
  logger.warn({ code: getErrorCode(parsed.error), err: serializeError(parsed.error) });
} else {
  const safeLog = redactSensitiveFields(parsed.value, { keys: ["password", "token"] });
  const user = normalizeUser(parsed.value);
}
```

### 3. DST-safe business scheduling

```ts
import { toCalendarDateInTimeZone, startOfDayInTimeZone } from "@fatdevcon/precisekit/timezone";
import { addBusinessDays } from "@fatdevcon/precisekit/date";

const todayVN = toCalendarDateInTimeZone(new Date("2026-12-24T17:30:00Z"), "Asia/Ho_Chi_Minh"); // "2026-12-25"
const dueDate = addBusinessDays(todayVN, 2, { holidays: ["2026-12-25"] }); // "2026-12-29"
const dueStartUtc = startOfDayInTimeZone(`${dueDate}T00:00:00Z`, "UTC");
```

### 4. Resilient Edge API (circuit breaker + fallback + retry)

```ts
import { createCircuitBreaker, createBackoffDelay, withFallback, withRetry, withTimeout } from "@fatdevcon/precisekit/async";
import { hasErrorCode } from "@fatdevcon/precisekit/errors";

const breaker = createCircuitBreaker({ failureThreshold: 5, resetTimeoutMs: 15_000 });
const quote = await withFallback(
  () =>
    breaker(() =>
      withRetry(
        () => withTimeout(fetch("https://fx.example.com/USD").then((r) => r.json()), 3_000),
        { retryCount: 2, delay: createBackoffDelay({ baseMs: 150, jitter: "equal" }) },
      ),
    ),
  () => ({ USD: "1.00", stale: true }),
  { shouldFallback: (err) => hasErrorCode(err, "ERR_CIRCUIT_OPEN") || hasErrorCode(err, "ERR_TIMEOUT") },
);
```

### 5. HS256 JWT, DST-safe Cron & exact token units

```ts
import { signJwtHs256, verifyJwtHs256, generateUlid } from "@fatdevcon/precisekit/crypto";
import { nextCronDate } from "@fatdevcon/precisekit/date";
import { parseTokenUnits, formatTokenUnits, internalRateOfReturn } from "@fatdevcon/precisekit/money";

const token = await signJwtHs256({ sub: "user_1", jti: generateUlid() }, secret, { expiresInSec: 900 });
const verified = await verifyJwtHs256(token, secret);
const nextRun = nextCronDate("0 9 * * MON-FRI", { timeZone: "Asia/Ho_Chi_Minh" });
const wei = parseTokenUnits("1.5", 18); // 1500000000000000000n
const display = formatTokenUnits(wei, 18, { minFractionDigits: 2 }); // "1.50"
const irr = internalRateOfReturn(["-1000", "600", "600"]); // "0.130662"
```

## CommonJS

```js
const { summary } = require("@fatdevcon/precisekit");
```

## Compatibility

| Area | Support |
| --- | --- |
| Runtimes | Node.js 20+, Bun, Deno, modern browsers through a bundler, WinterCG/Edge & SSR-safe at import time |
| Module formats | ESM (`import`) and CommonJS (`require`), each with matching TypeScript declarations |
| TypeScript | Bundled `.d.ts` / `.d.mts`, checked with strict NodeNext `.mts` and `.cts` consumers |
| Dependencies | None at runtime. `decimal.js` and `date-fns` are dev-only test oracles |
| Tree-shaking | `sideEffects: false`, named exports, no import-time work |
| Package paths | Root export, 16 domain subpaths (`./money`, `./crypto`, `./date`, `./text`, `./errors`, `./runtime`, `./security`, etc.) and `dist/*` |
| AI & JSR metadata | `llms.txt` (shipped in npm & docs), `docs/llms-full.txt`, 13 static guides, `context7.json`, and `jsr.json` (`jsr:@fatdevcon/precisekit`) |

Building this repository needs Node.js 22.18+ because of its toolchain; using the
published package does not.

## Bundle size and tree-shaking

Distribution JS intentionally stays readable and unminified. Consumer bundlers
can remove unused named exports. Current raw, minified, gzip and Brotli figures
for the full bundle and for selected imports are generated by `npm run test:bundle`;
see the [measured data](docs/bundle-data.json) and the
[bundle comparison](https://phanhoangquoctu.github.io/precisekit/#size) in the docs.
A larger full-root bundle reflects added functions; selected imports are measured
independently.

## Error handling

Errors thrown by PreciseKit's own validation carry a stable `code`. They are still plain `TypeError` or `RangeError` instances (numeric helpers throw `NumericTypeError` / `NumericRangeError`, which also support cross-entry `instanceof` across root and subpath imports since `v1.1.0`), with unchanged names and messages. Check the code with `hasErrorCode`, which works across realms for every error code.

| Code | Class | Meaning |
| --- | --- | --- |
| `ERR_INVALID_NUMBER` | `TypeError` | Not a finite number, bigint or numeric string |
| `ERR_NOT_INTEGER` | `TypeError` | An integer is required |
| `ERR_INVALID_FORMAT` | `TypeError` | Text does not follow the expected format |
| `ERR_DIVISION_BY_ZERO` | `RangeError` | Divisor or modulus is 0 |
| `ERR_OVERFLOW` / `ERR_UNDERFLOW` | `RangeError` | Result too large, or non-zero but too small for a `number` |
| `ERR_OUT_OF_RANGE` | `RangeError` | Argument outside its supported range |
| `ERR_PRECISION_LOSS` | `RangeError` | The runtime cannot represent the value exactly |
| `ERR_INVALID_ARG_TYPE` | `TypeError` | An argument has the wrong type or shape, for example `items` is not an array |
| `ERR_INVALID_ARG_VALUE` | `RangeError` | Right type, unsupported value, for example an unknown time zone or a four-letter currency |
| `ERR_UNSAFE_KEY` | `TypeError` | A key such as `__proto__` is refused |
| `ERR_TIMEOUT` | `Error` named `TimeoutError` | `withTimeout` or `pollUntil` deadline passed |
| `ERR_CIRCUIT_OPEN` | `Error` named `CircuitOpenError` | `createCircuitBreaker` rejected a call while open or at half-open probe limit |
| `ERR_AMBIGUOUS_TIME` / `ERR_NONEXISTENT_TIME` | `RangeError` | Wall-clock time falls in a DST fold or gap |

```ts
import { chunk, divide, getErrorArgument, hasErrorCode } from "@fatdevcon/precisekit";

try {
  divide(1, 0);
} catch (error) {
  if (hasErrorCode(error, "ERR_DIVISION_BY_ZERO")) console.error("Divisor must not be zero");
  else throw error;
}

try {
  chunk([1], 0);
} catch (error) {
  getErrorArgument(error); // "size"
}
```

When a message starts with the argument it is about, the error also carries that name as `error.argument` (read it with `getErrorArgument`). Errors such as division by zero name no argument.

Errors that PreciseKit does not create pass through without a code: `Intl` errors (for example an unsupported unit in `formatUnit`), errors thrown by your callbacks, and abort reasons (`AbortError`).

## Stability and SemVer

Starting with `1.0.0`, `@fatdevcon/precisekit` follows strict [SemVer 2.0.0](https://semver.org/):

- **Frozen contract:** all 336 public runtime exports, 16 curated subpaths, TypeScript signatures, and 15 `ERR_*` error codes are locked by an automated CI snapshot (`api-surface.json`).
- **Deprecations:** any future deprecation is marked with `@deprecated` JSDoc and announced in `CHANGELOG.md` for at least one minor release; nothing is removed before `2.0.0`.
- **Prereleases:** release candidates (`X.Y.Z-rc.N`) publish under the npm `next` dist-tag without changing `latest`.

## Security

- Zero runtime dependencies and no install-time scripts.
- `setByPath`, `deleteByPath`, `unflattenObject` and `deepMerge` refuse `__proto__`, `constructor` and `prototype` keys, and `setByPath` caps sparse array growth at `10,000` empty slots per write (`ERR_OUT_OF_RANGE`, including `.length`) to prevent untrusted-path OOM crashes. `pick`, `omit`, `pickBy`, `omitBy`, `mapValues` and `hasByPath` treat an own `__proto__` key as plain data and never change a prototype. `hasByPath` never runs getters; `getByPath`, `pickBy`, `omitBy` and `omit` (for kept properties only) read values, so own getters run.
- `sanitizeFilename` strips ASCII control and Unicode bidi spoofing characters, traversal separators and Windows reserved names (both before and after truncation, including `CONIN$`, `CONOUT$`, superscript `COM`/`LPT` devices, and space-before-dot forms) and enforces both `255` code points and `255` UTF-8 bytes by default; `isSafeRelativePath` rejects dot/space-only segments (`"."`, `".."`, `".. "`, `"..."`), absolute paths and backslashes, does **not** URL-decode input (decode once before checking and reuse the decoded value), and does not inspect Windows reserved names or symlinks; `sanitizeUrlForLogging` redacts 34 default sensitive query keys (custom `sensitiveQueryKeys` replaces the default list; `key` and `state` are not redacted by default); `escapeCsvCell` / `formatCsvRow` neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) by default; `parseCsv` enforces `maxBytes`/`maxRows` DoS bounds and defines `headers: true` properties via `Object.defineProperty`; `verifyHmacSha256` compares Web Crypto HMAC tags via `constantTimeEqual` (UTF-16 code units for strings, bytes for `Uint8Array`; length may leak and JS cannot guarantee strict hardware constant time).
- `verifyJwtHs256` accepts HS256 only, checks the signature before parsing claims, and rejects duplicate JSON keys, deep nesting and oversized tokens. HS256 uses a shared secret: every verifier can also issue tokens. Tokens are signed, not encrypted, and cannot be revoked on their own.
- `stringifyCsv` applies the same formula protection to headers and cells. `maxBytes` counts all UTF-8 output bytes—including the 3-byte UTF-8 BOM when `includeBom: true` (so empty output with BOM requires `maxBytes >= 3`), headers, delimiters, escaping, and newlines. Formula protection lowers the risk in common spreadsheets but cannot cover every program and import setting.
- `serializeError` omits stack traces by default (`includeStack: false`), handles circular references, BigInts and hostile getters safely, and skips unsafe keys. Because `includeCustomProperties` defaults to `true`, HTTP client errors may retain sensitive properties such as `config.headers.Authorization`; pass `{ includeCustomProperties: false }` or pipe through `redactSensitiveFields` for logs and API responses.
- `isSafeRedirectUrl` is not SSRF protection; redaction rejects unsupported structures instead of guessing.
- Report vulnerabilities privately using [SECURITY.md](SECURITY.md).

## Migration

- **Upgrading `1.4.9 → 1.4.10`:** drop-in patch release with identical exports, types, 16 subpaths, 15 error codes and runtime code. Only repository checkout behavior changes: text files keep LF line endings on Windows.
- **Upgrading `1.4.8 → 1.4.9`:** security and correctness patch release with identical exports (336 root exports, 155 types, 16 subpaths, 15 error codes) and zero runtime dependencies. Caps `setByPath` array growth at `10,000` empty slots per write (`ERR_OUT_OF_RANGE`, including `.length`) to prevent untrusted-path OOM crashes, fixes quadratic ReDoS in `parseDuration` and quadratic key-repetition scaling in `parseQueryString`, expands `sanitizeUrlForLogging` defaults to 34 keys (note: OAuth `code` is now redacted by default), replaces exponential nested `Set`/`Map` matching in `deepEqual` with memoized shallow-signature bucketing capped at `5,000,000` steps (`ERR_OUT_OF_RANGE`), compares own enumerable fields on built-in subclasses (`Date`, `RegExp`, `Map`, `Set`, boxed primitives), enforces Windows reserved-name checks before and after truncation plus a default 255 UTF-8 byte ceiling and dot/space-only `fallback` validation in `sanitizeFilename`, compares UTF-16 code units in `constantTimeEqual` (fixing lone surrogate collisions), rejects dot/space-only segments such as `".. "` and `"..."` in `isSafeRelativePath`, clarifies security limits for `isSafeRelativePath`, `serializeError`, and `deepEqual`, and adds super-linear input-scaling regression tests (`109/109` mutants).
- **Upgrading `1.4.6 → 1.4.7`:** drop-in patch release with identical exports (336 root exports, 155 types, 16 subpaths, 15 error codes) and zero runtime dependencies. Preserves explicit falsy `AbortSignal.reason` values (`0`, `false`, `""`, `null`) consistently across `getAbortError` and all `/async` utilities, replaces recursive `quickSort` with an immutable iterative 3-way median-of-three implementation (`O(log n)` stack), upgrades `isValidLuhn` to a zero-allocation single-pass scan (`+40%` faster), accelerates `countWords` on ASCII prose (`7–11×` faster) and punctuated/ideographic-space CJK text, expands hard bundle budgets to all 16 subpaths and key isolated consumers, and lifts function coverage to `100%` (`87/87` mutants).
- **Upgrading `1.4.5 → 1.4.6`:** drop-in security & hardening patch release with identical exports, types, 16 subpaths, and 15 error codes. Eliminates polynomial ReDoS regular expressions in `slugify` (CodeQL `js/polynomial-redos`) and `truncateText(..., { preserveWords: true })` with linear-time boundary scans.
- **Upgrading `1.4.4 → 1.4.5`:** drop-in patch release with identical exports, types, 16 subpaths, and 15 error codes. Fixes `stringifyCsv` so `maxBytes` strictly includes the 3-byte UTF-8 BOM on empty outputs (`maxBytes < 3` with `includeBom: true` now throws `ERR_OUT_OF_RANGE`), recovers large ASCII `parseCsv` latency, accelerates `chunk`, `groupBy`, ASCII case helpers, and `deepEqual`, and shrinks isolated browser consumer bundles via improved tree-shaking.
- **Upgrading `1.4.3 → 1.4.4`:** drop-in patch release. Exports, types, 16 subpaths, 15 error codes, results and error messages are unchanged; `utf8ByteLength`, short CSV `parseCsv`, `stringifyCsv`, and `decodeJwt` gained lower allocation overhead (large uninterrupted ASCII `parseCsv` inputs were subsequently recovered in `1.4.5`), and active docs/guides were synchronized to live measurements.
- **Migrating from Lodash:** see [Migrating Selected Lodash Utilities to PreciseKit](docs/migration-from-lodash.md) for verified API mappings, validation/Unicode semantic differences, and cases where keeping Lodash is preferable.
- **Upgrading to 1.4.3** — Token coefficients allow 1,024 digits including zeros, excluding sign, point and exponent. The decimal engine accepts nonzero leading exponents from −300,000 through 300,000. Decimal input is limited to 1,040 characters including exponent notation. Integer strings allow 1,024 digits plus one optional sign. Scales are 0–78. Parsed and converted units must have magnitude below 10^1024. Upscaling beyond that bound now raises `ERR_OUT_OF_RANGE`.
- **Upgrading `1.4.1 → 1.4.2`:** drop-in patch release. Exports, types, results and error messages are unchanged, and `/crypto` is about 3% smaller.
- **Upgrading `1.4.0 → 1.4.1`:** drop-in patch release with the same exports and types. Numeric offset zones such as `"+05:30"` now work in every time-zone function on Node.js 20, and `deepClone` or `deepMerge` on input too deep for the call stack throws a `RangeError` with `ERR_OUT_OF_RANGE` instead of an uncoded one.
- **Upgrading `1.3.5 → 1.4.0`:** additive minor release with 26 new functions; existing functions behave as before. One type changed: `createMoneyHelper` now returns `ExtendedMoneyHelper`, which extends `MoneyHelper` with three methods. Hand-written mocks typed as `ReturnType<typeof createMoneyHelper>` need those methods; mocks typed as `MoneyHelper` keep compiling.
- **Upgrading `1.3.4 → 1.3.5`:** synchronous stream failures now reject promptly. Abort stops queued mapper and limiter callbacks before execution. Running work remains cooperative. Public exports and monetary rounding policies are unchanged.
- **Upgrading `1.3.3 → 1.3.4`:** drop-in patch release with zero breaking changes, zero new dependencies, and identical public runtime exports and TypeScript signatures (`api-surface.json` + `api-signatures.json`). Note: single-period `amortizeLoan(..., 1, ...)` calls that previously suffered intermediate midpoint drift (e.g., `"3.00"` at `"0.10"` returning `"3.03"` instead of `"3.02"`) now return the exact rounded value.
- **Upgrading `0.10.x → 1.0.0`:** see the [v1.0 migration guide](docs/migration-v1.md) (`sleep → wait`, `retry → withRetry`, internal sort helpers removed, Node.js 20+, `KeySelector<T>` returns `unknown`).
- **Historical `@fatdevcon/utilities@0.4.2 → @fatdevcon/precisekit@0.5.0`:** replace the installation and import name; see [docs/migration-from-utilities.md](docs/migration-from-utilities.md).

### Money helper dependencies

Use `MoneyHelper` for the original structural contract. Since 1.4.0,
`ExtendedMoneyHelper` and `ReturnType<typeof createMoneyHelper>` also require
`compoundInterest`, `amortizeLoan` and `netPresentValue`. Mocks typed as the
factory result need those methods. A narrower dependency is easier to test.

```ts
import type { MoneyHelper } from "@fatdevcon/precisekit/money";
const lightweight: Pick<MoneyHelper, "add"> = { add: () => "3.00" };
const injected = <T extends Pick<MoneyHelper, "add">>(money: T) => money.add("1", "2");
injected(lightweight);
```

On Node.js 20, bound the length of untrusted uninterrupted non-ASCII text before
calling `countWords`. Pure ASCII inputs use an exact `O(n)` fast path and
punctuated CJK / ideographic-space text chunks safely, while long uninterrupted
dictionary-based text (e.g. Japanese or Thai without spaces or punctuation) can
still take quadratic time in native `Intl.Segmenter`. Arbitrary cuts could
change dictionary boundaries.

## Author and maintainer

**Phan Hoàng Quốc Tú** (`PhanHoangQuocTu`) — Creator & Owner of PreciseKit (`@fatdevcon/precisekit`).

- **GitHub:** [https://github.com/PhanHoangQuocTu](https://github.com/PhanHoangQuocTu)
- **LinkedIn:** [https://www.linkedin.com/in/phanhoangquoctu/](https://www.linkedin.com/in/phanhoangquoctu/)
- **Facebook:** [https://www.facebook.com/phanhoangquoctu](https://www.facebook.com/phanhoangquoctu)
- **Email:** [tuphan694@gmail.com](mailto:tuphan694@gmail.com)

## Contributing and license

Report bugs and ideas through [Issues](https://github.com/PhanHoangQuocTu/precisekit/issues);
please open an issue before sending a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md)
for the development workflow.

MIT license; [third-party notices](THIRD_PARTY_NOTICES.md) preserve data credits.
