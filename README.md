# <!-- package-metadata:display-name -->PreciseKit<!-- /package-metadata:display-name -->

<!-- package-metadata:tagline -->Exact, Safe &amp; Reliable TypeScript Utilities<!-- /package-metadata:tagline -->

<p>
  <a href="https://www.npmjs.com/package/@fatdevcon/precisekit"><img alt="npm version" src="https://img.shields.io/npm/v/@fatdevcon/precisekit?color=0b5fff&label=npm"></a>
  <a href="https://github.com/PhanHoangQuocTu/precisekit/actions/workflows/ci.yml"><img alt="CI status" src="https://img.shields.io/github/actions/workflow/status/PhanHoangQuocTu/precisekit/ci.yml?branch=master&label=CI"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/npm/l/@fatdevcon/precisekit?color=2da44e"></a>
  <img alt="Zero runtime dependencies" src="https://img.shields.io/badge/runtime%20dependencies-0-2da44e">
  <img alt="Node.js 18 or newer" src="https://img.shields.io/badge/node-%E2%89%A518-5fa04e">
  <img alt="TypeScript declarations included" src="https://img.shields.io/badge/types-included-3178c6">
</p>

<!-- package-metadata:description -->Zero-dependency TypeScript utilities for exact math, financial calculations, safe data handling, locale parsing, dates, security and async workflows.<!-- /package-metadata:description -->

- **Exact by default**: decimal and BigInt arithmetic, minor-unit money, strict locale parsing.
- **Safe at the boundary**: normalize untrusted records, redact logs, validate redirects, copy objects without prototype pollution.
- **Small and auditable**: no runtime dependencies, named exports, `sideEffects: false`, readable unminified ESM/CommonJS and bundled `.d.ts`/`.d.mts`.

[Documentation](https://phanhoangquoctu.github.io/precisekit/) ·
[API reference](https://phanhoangquoctu.github.io/precisekit/#api) ·
[Playground](https://phanhoangquoctu.github.io/precisekit/#playground) ·
[Changelog](CHANGELOG.md)

## Contents

[Install](#install) · [Quick start](#quick-start) · [Workflows](#workflows) · [New in 0.7.2](#new-in-072) ·
[Examples](#money-without-hidden-rounding) · [Compatibility](#compatibility) · [Bundle size](#bundle-size-and-tree-shaking) ·
[Error handling](#error-handling) · [Security](#security) · [Migration](#migration) · [Contributing](#contributing-and-license)

## Install

```sh
npm install @fatdevcon/precisekit
# pnpm add @fatdevcon/precisekit · yarn add @fatdevcon/precisekit · bun add @fatdevcon/precisekit
```

Requires Node.js 18+, Bun, or a modern browser through a bundler. Locale behavior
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

<a id="api-index"></a>

## Workflows

| Need | APIs |
| --- | --- |
| Exact money | `toMinorUnits`, `fromMinorUnits`, `allocateMoney`, `calculateTax`, `applyDiscount`, `addMoney`, `subtractMoney`, `sumMoney`, `compareMoney`, `multiplyMoney`, `convertMoney`, `roundMoney`, `formatMoney` |
| External data | `normalizeRecord`, `normalizeArray`, `createRecordNormalizer`, `createArrayNormalizer`, nullable `safeTo*` converters |
| Locale parsing | `parseLocalizedNumber`, `parseLocalizedCurrency`, `parseLocalizedPercent` |
| Bounded async work | `mapConcurrent`, `mapSettledConcurrent`, `batchAsync`, `createConcurrencyLimiter`, `createBackoffDelay`, `withTimeout` |
| Business calendars | `isBusinessDay`, `addBusinessDays`, `differenceInBusinessDays`, `nextBusinessDay`, `previousBusinessDay`, `listBusinessDays`, `isValidCalendarDate`, `compareCalendarDates`, `addCalendarDays`, `addCalendarMonths` |
| Safer URLs and logs | `isSafeRedirectUrl`, `getSafeRedirectTarget`, `redactSensitiveFields`, `sanitizeUrlForLogging`, `constantTimeEqual`, `safeJsonParse` |
| Collections and objects | `compactNullish`, `pickBy`, `omitBy`, `pick`, `omit`, `getByPath`, `hasByPath`, `setByPath`, `deepMerge` |
| Existing utilities | Exact arithmetic, date/timezone formatting, Unicode text, immutable collections, retry, debounce and validators |

The [API reference](https://phanhoangquoctu.github.io/precisekit/#api) documents
each signature, default, return kind, error and example.

## New in 0.7.2

- **Clearer errors:** validation messages now name the offending argument and the value received, for example `items must be an array, received "x"` and `mapper must be a function, received 1`. Redirect, redaction and `normalizeArray` errors say what to fix. Messages keep their previous prefix, so `toThrow("Invalid redirect fallback")`-style checks still match.
- **Documented error codes:** see [Error handling](#error-handling). The API reference now lists `NumericTypeError`, `NumericRangeError`, `heapify` and `countingSortByDigit`, and every public function has JSDoc.

### Earlier: 0.7.1

- **Hardened caches & hot paths:** Case-insensitive bounded LRU cache for IANA timezone formatters (`src/utils/zone.ts`), shared O(1) `isSupportedCurrency` lookup in both `money` and `locale`, and bounded `Intl.DisplayNames` cache for `getCurrencyName`.
- **Correctness & DX:** `deepEqual(new Date(NaN), new Date(NaN))` now returns `true` (matching `NaN` equality); soft `@deprecated` JSDoc guidance on `sleep` (`wait`) and `retry` (`withRetry`); copyable subpath import badges on the docs site; expanded `test:bun` to 24 test suites; added `npm run bench`.

### Earlier: 0.7.0

- **DST-safe Timezone v2 (`@fatdevcon/precisekit/timezone`):** Added `utcToZonedParts` and `zonedTimeToUtc` with TC39 Temporal-compatible DST fold/gap disambiguation (`"compatible"`, `"earlier"`, `"later"`, `"reject"`).
- **Money & Exact Decimal depth (`@fatdevcon/precisekit/money`, `/math`):** Added `roundMoney`, `formatMoney` (strict precision guard + cached `Intl.NumberFormat`), `sqrt`, `sign`, `minBig`, and `maxBig`.
- **Unified error guard:** Added cross-realm `hasErrorCode(error, code?)` and `PreciseKitErrorCode`.
- **0-warning subpath builds:** Eliminated remaining esbuild `[ignored-bare-import]` warnings across all 12 subpaths and locked `warnings.length === 0` in CI bundle verification.

### Earlier: 0.6.2

- **Cleaner subpath bundles:** Removed the transitive JSON/UTF-8 chunk link from `@fatdevcon/precisekit/normalization` and added measured subpath sizes to the documentation site.
- **Business calendar fast path:** Default weekend/no-holiday calls in `isBusinessDay`, `addBusinessDays`, `differenceInBusinessDays`, `nextBusinessDay`, `previousBusinessDay` and `listBusinessDays` reuse an immutable rule table with zero per-call allocation.
- **Verification & security hygiene:** Strict TypeScript `.mts`/`.cts` tarball consumer checks now cover all 12 subpaths, and `npm audit` reports 0 vulnerabilities including devDependencies.

### Subpath imports

Import domain modules directly in Node.js, Bun, CommonJS, ESM or TypeScript without loading unrelated exports:

| Subpath | Example import |
| --- | --- |
| `@fatdevcon/precisekit/money` | `addMoney`, `convertMoney`, `allocateMoney`, `calculateTax` |
| `@fatdevcon/precisekit/math` | `summary`, `divide`, `round`, `factorial` |
| `@fatdevcon/precisekit/locale` | `parseLocalizedNumber`, `parseLocalizedCurrency`, `parseLocalizedPercent` |
| `@fatdevcon/precisekit/date` | `formatDate`, `addBusinessDays`, `addCalendarMonths`, `listBusinessDays` |
| `@fatdevcon/precisekit/timezone` | `formatInTimeZone`, `getTimeZoneOffset`, `isTimeZone` |
| `@fatdevcon/precisekit/normalization` | `normalizeRecord`, `createRecordNormalizer`, `createArrayNormalizer` |
| `@fatdevcon/precisekit/security` | `constantTimeEqual`, `safeJsonParse`, `redactSensitiveFields`, `isSafeRedirectUrl` |
| `@fatdevcon/precisekit/async` | `mapConcurrent`, `createConcurrencyLimiter`, `createBackoffDelay`, `withTimeout` |
| `@fatdevcon/precisekit/object` | `pickBy`, `omitBy`, `hasByPath`, `deepMerge` |
| `@fatdevcon/precisekit/array` | `compactNullish`, `groupBy`, `chunk`, `unique` |
| `@fatdevcon/precisekit/formatter` | `formatCurrency`, `formatBytes`, `truncateText`, `slugify` |
| `@fatdevcon/precisekit/validator` | `isEmail`, `isUrl`, `isUuid`, `isDefined` |

### Earlier: 0.6.1

- **Hardening & parity:** Pure-JS UTF-8 fallback now encodes unpaired UTF-16 surrogates as `U+FFFD` to match `TextEncoder` byte-for-byte in bare VM realms; decoupled `safeJsonParse` so `@fatdevcon/precisekit/security` stays completely free of numeric/date chunks; `createConcurrencyLimiter` validates non-object `options` with explicit `TypeError`.
- **Verification & metrics:** Added `v061-hardening.test.ts` regression coverage and measured all 12 subpath bundle sizes in [docs/bundle-data.json](docs/bundle-data.json).

### Earlier: 0.6.0

- **Subpath exports:** Import domain modules directly (`@fatdevcon/precisekit/money`, `/math`, `/locale`, `/date`, `/timezone`, `/normalization`, `/security`, `/async`, `/object`, `/array`, `/formatter`, `/validator`) in ESM, CommonJS and TypeScript, while keeping root imports and standalone `dist/index.*` unchanged.
- **Money v2:** `addMoney`, `subtractMoney`, `sumMoney`, `compareMoney`, `multiplyMoney` and `convertMoney`.
- **Normalization v2:** `optional` and `nullable` field descriptors, composable `createRecordNormalizer` and `createArrayNormalizer` with nested error paths, plus `safeToDecimalString` and `safeToCalendarDate`.
- **Async v2:** `createConcurrencyLimiter`, `createBackoffDelay` (full/equal jitter) and `AbortSignal` support in `withTimeout`.
- **Civil Date v2:** `previousBusinessDay`, `listBusinessDays`, `isValidCalendarDate`, `compareCalendarDates`, `addCalendarDays` and `addCalendarMonths`.
- **Security v2:** `constantTimeEqual`, hardened `safeJsonParse` (`maxBytes`, `maxDepth`, `protoPolicy`) and `keyPatterns` + custom `mask` in `redactSensitiveFields`.

### Earlier: 0.5.5

`omitBy` is the complement of `pickBy`: it copies an object without the properties a predicate accepts.

```ts
import { omitBy } from "@fatdevcon/precisekit";

omitBy({ id: 7, note: null, flag: false }, (value) => value === null);
// { id: 7, flag: false }
```

Time zone, localized date and currency helpers also reuse `Intl` formatters across repeated calls. Results and errors are unchanged.

### Earlier: 0.5.3

Locale parsers reuse digit, grouping and sign rules across rows with the same locale and formatting options.
Release checks install the packed package with npm, Yarn, pnpm and Bun.
The source also type-checks with the native TypeScript 7 compiler.

### Helpers added in 0.5.1

```ts
import { compactNullish, hasByPath, getByPath, pickBy } from "@fatdevcon/precisekit";

compactNullish([0, null, "", undefined, false, 1]); // [0, "", false, 1]

const data = { a: { b: undefined, list: [{ id: 1 }] } };
hasByPath(data, "a.b"); // true  (own property, value is undefined)
getByPath(data, "a.b"); // undefined
hasByPath(data, "a.list[0].id"); // true
hasByPath({}, "toString"); // false (inherited, not own)

pickBy({ id: 7, note: null, flag: false }, (value) => value !== null);
// { id: 7, flag: false }
```

- `compactNullish` removes only `null` and `undefined`; `0`, `false`, `""`, `NaN` and `0n` stay.
- `hasByPath` checks own properties only, never runs getters and returns `false` for array holes and primitives.
- `pickBy` keeps own enumerable string and symbol keys the predicate accepts and writes plain data properties, so an own `__proto__` key cannot pollute prototypes.

## Money without hidden rounding

```ts
import { toMinorUnits, calculateTax } from "@fatdevcon/precisekit";

toMinorUnits("123.45", { currency: "USD" }); // 12345n
toMinorUnits("1.005", { currency: "USD", roundingMode: "half-even" }); // 100n
calculateTax("100.00", "0.08", { currency: "USD", mode: "exclusive" });
// { subtotal: "100.00", tax: "8.00", total: "108.00" }
```

Excess input precision rejects unless `roundingMode` is explicit. Generated tax
and percentage discounts default to half-even. Tax rate `"0.08"` means 8%;
discount percentage `"15"` means 15%. Discounts above the original reject.
Currency support uses the bundled active-tender snapshot and ICU decimal scales;
these helpers do not implement jurisdiction-specific accounting or tax law.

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
import { mapConcurrent, batchAsync } from "@fatdevcon/precisekit";

const values = await mapConcurrent([1, 2, 3], async n => n * 2, { concurrency: 2 });
const sizes = await batchAsync(values, async batch => batch.length, { batchSize: 2 });
```

Results retain input order. Fail-fast and abort stop new scheduling while
in-flight tasks continue with rejection handlers attached. Abort rejects with
the signal reason. `mapSettledConcurrent` collects task failures; abort still
rejects the whole operation.

## Civil dates and safe logs

```ts
import { addBusinessDays, getSafeRedirectTarget, sanitizeUrlForLogging } from "@fatdevcon/precisekit";

addBusinessDays("2026-12-24", 1, { holidays: ["2026-12-25"] }); // "2026-12-28"
getSafeRedirectTarget("https://evil.example", { fallback: "/" }); // "/"
sanitizeUrlForLogging("https://example.com/?token=secret&page=1");
// "https://example.com/?token=%5BREDACTED%5D&page=1"
```

Business calendars accept strict Gregorian `YYYY-MM-DD` strings, years
0000–9999, independently of timezone. Holidays are caller supplied.
Redirect validation is not SSRF protection. Redaction supports plain objects,
arrays, cycles and cloned Dates; unsupported structures/accessors reject.

## CommonJS

```js
const { summary } = require("@fatdevcon/precisekit");
```

## Compatibility

| Area | Support |
| --- | --- |
| Runtimes | Node.js 18+, Bun, modern browsers through a bundler, SSR-safe at import time |
| Module formats | ESM (`import`) and CommonJS (`require`), each with matching TypeScript declarations |
| TypeScript | Bundled `.d.ts` / `.d.mts`, checked with strict NodeNext `.mts` and `.cts` consumers |
| Dependencies | None at runtime. `decimal.js` and `date-fns` are dev-only test oracles |
| Tree-shaking | `sideEffects: false`, named exports, no import-time work |
| Package paths | Root export, 12 domain subpaths (`./money`, `./date`, `./security`, etc.) and `dist/*` |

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

Numeric, money, parsing and time-zone helpers throw errors with a stable `code`. Check it with `hasErrorCode`, which also works across realms.

| Code | Class | Meaning |
| --- | --- | --- |
| `ERR_INVALID_NUMBER` | `TypeError` | Not a finite number, bigint or numeric string |
| `ERR_NOT_INTEGER` | `TypeError` | An integer is required |
| `ERR_INVALID_FORMAT` | `TypeError` | Text does not follow the expected format |
| `ERR_DIVISION_BY_ZERO` | `RangeError` | Divisor or modulus is 0 |
| `ERR_OVERFLOW` / `ERR_UNDERFLOW` | `RangeError` | Result too large, or non-zero but too small for a `number` |
| `ERR_OUT_OF_RANGE` | `RangeError` | Argument outside its supported range |
| `ERR_PRECISION_LOSS` | `RangeError` | The runtime cannot represent the value exactly |
| `ERR_AMBIGUOUS_TIME` / `ERR_NONEXISTENT_TIME` | `RangeError` | Wall-clock time falls in a DST fold or gap |

```ts
import { divide, hasErrorCode } from "@fatdevcon/precisekit";

try {
  divide(1, 0);
} catch (error) {
  if (hasErrorCode(error, "ERR_DIVISION_BY_ZERO")) console.error("Divisor must not be zero");
  else throw error;
}
```

Other argument checks, such as `chunk` or `mapConcurrent`, throw a plain `TypeError` or `RangeError` without a `code`. Match them with `instanceof`.

## Security

- Zero runtime dependencies and no install-time scripts.
- `setByPath` and `deepMerge` refuse `__proto__`, `constructor` and `prototype` keys. `pick`, `omit`, `pickBy` and `hasByPath` treat an own `__proto__` key as plain data and never change a prototype. `hasByPath` never runs getters; `getByPath` and `pickBy` read values, so own getters run.
- `isSafeRedirectUrl` is not SSRF protection; redaction rejects unsupported structures instead of guessing.
- Report vulnerabilities privately using [SECURITY.md](SECURITY.md).

## Migration

For `@fatdevcon/utilities@0.4.2 → @fatdevcon/precisekit@0.5.0`, replace the
installation and import name. Existing function contracts remain supported.

```sh
npm uninstall @fatdevcon/utilities
npm install @fatdevcon/precisekit
```

See the [migration guide](docs/migration-from-utilities.md). Old changelog entries
retain their historical identity. Publication/deprecation are manual maintainer
actions and are not performed by local verification.

## Contributing and license

Report bugs and ideas through [Issues](https://github.com/PhanHoangQuocTu/precisekit/issues);
please open an issue before sending a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md)
for the development workflow.

MIT license; [third-party notices](THIRD_PARTY_NOTICES.md) preserve data credits.
