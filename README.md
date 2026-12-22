# <!-- package-metadata:display-name -->PreciseKit<!-- /package-metadata:display-name -->

<!-- package-metadata:tagline -->Exact, Safe &amp; Reliable TypeScript Utilities<!-- /package-metadata:tagline -->

<p>
  <a href="https://www.npmjs.com/package/@fatdevcon/precisekit"><img alt="npm version" src="https://img.shields.io/npm/v/@fatdevcon/precisekit?color=0b5fff&label=npm"></a>
  <a href="https://github.com/PhanHoangQuocTu/precisekit/actions/workflows/ci.yml"><img alt="CI status" src="https://img.shields.io/github/actions/workflow/status/PhanHoangQuocTu/precisekit/ci.yml?branch=master&label=CI"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/npm/l/@fatdevcon/precisekit?color=2da44e"></a>
  <img alt="Zero runtime dependencies" src="https://img.shields.io/badge/runtime%20dependencies-0-2da44e">
  <img alt="Node.js 20 or newer" src="https://img.shields.io/badge/node-%E2%89%A520-5fa04e">
  <img alt="TypeScript declarations included" src="https://img.shields.io/badge/types-included-3178c6">
</p>

<!-- package-metadata:description -->Zero-dependency TypeScript utilities for exact math, financial calculations, safe data handling, locale parsing, dates, security and async workflows.<!-- /package-metadata:description -->

- **Exact by default**: decimal and BigInt arithmetic, minor-unit money, strict locale parsing.
- **Safe at the boundary**: normalize untrusted records, redact logs, validate redirects, sanitize filenames, neutralize CSV formula injection, serialize errors safely, and update objects without prototype pollution.
- **Small and auditable**: no runtime dependencies, named exports, `sideEffects: false`, readable unminified ESM/CommonJS and bundled `.d.ts`/`.d.mts`.

[Documentation](https://phanhoangquoctu.github.io/precisekit/) ·
[API reference](https://phanhoangquoctu.github.io/precisekit/#api) ·
[Playground](https://phanhoangquoctu.github.io/precisekit/#playground) ·
[Changelog](CHANGELOG.md)

## Contents

[Install](#install) · [Quick start](#quick-start) · [Workflows](#workflows) · [New in 1.0.0](#new-in-100) ·
[Cookbooks](#cookbooks) · [Compatibility](#compatibility) · [Bundle size](#bundle-size-and-tree-shaking) ·
[Error handling](#error-handling) · [Stability](#stability-and-semver) · [Security](#security) · [Migration](#migration) · [Contributing](#contributing-and-license)

## Install

```sh
npm install @fatdevcon/precisekit
# pnpm add @fatdevcon/precisekit · yarn add @fatdevcon/precisekit · bun add @fatdevcon/precisekit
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

<a id="api-index"></a>

## Workflows

| Need | APIs |
| --- | --- |
| Exact money | `toMinorUnits`, `fromMinorUnits`, `allocateMoney`, `splitMoney`, `prorateMoney`, `calculateTax`, `applyDiscount`, `addMoney`, `subtractMoney`, `sumMoney`, `compareMoney`, `multiplyMoney`, `convertMoney`, `roundMoney`, `formatMoney`, `isZeroMoney`, `isPositiveMoney`, `isNegativeMoney`, `createMoneyHelper` |
| External data | `normalizeRecord`, `normalizeArray`, `createRecordNormalizer`, `createArrayNormalizer`, nullable `safeTo*` converters, `trySync`, `tryAsync`, `getErrorCode`, `getErrorArgument`, `serializeError` |
| Locale parsing | `parseLocalizedNumber`, `parseLocalizedCurrency`, `parseLocalizedPercent` |
| Bounded async work | `mapConcurrent`, `mapSettledConcurrent`, `batchAsync`, `createConcurrencyLimiter`, `createRateLimiter`, `dedupeAsync`, `memoizeAsync`, `pollUntil`, `createBackoffDelay`, `withTimeout` |
| Business calendars | `isBusinessDay`, `addBusinessDays`, `differenceInBusinessDays`, `nextBusinessDay`, `previousBusinessDay`, `listBusinessDays`, `isValidCalendarDate`, `compareCalendarDates`, `addCalendarDays`, `subCalendarDays`, `differenceInCalendarDateDays`, `addCalendarMonths`, `subCalendarMonths`, `addCalendarYears`, `subCalendarYears`, `toCalendarDateInTimeZone` |
| Safer URLs and logs | `isSafeRedirectUrl`, `getSafeRedirectTarget`, `redactSensitiveFields`, `sanitizeUrlForLogging`, `constantTimeEqual`, `safeJsonParse`, `sanitizeFilename`, `isSafeRelativePath`, `escapeCsvCell`, `formatCsvRow` |
| Collections and objects | `compactNullish`, `pickBy`, `omitBy`, `pick`, `omit`, `getByPath`, `hasByPath`, `setByPath`, `deleteByPath`, `flattenObject`, `unflattenObject`, `diffObjects`, `deepMerge` |
| Existing utilities | Exact arithmetic, date/timezone formatting, Unicode text, immutable collections, retry, debounce and validators |

The [API reference](https://phanhoangquoctu.github.io/precisekit/#api) documents
each signature, default, return kind, error and example.

## New in 1.0.0

- **Stable 1.0 API freeze:** removed `@deprecated` `sleep`/`retry` (use `wait`/`withRetry`), removed the 3 unvalidated internal sort helpers (`merge`, `countingSortByDigit`, `heapify`) so 100% of public APIs are immutable and input-validated, narrowed `KeySelector<T>` from `any` to `unknown` (with `sortBy` using `defaultCompare`), and raised minimum runtime to **Node.js 20 LTS** (`engines.node: ">=20.0.0"`).
- **SemVer armor & Edge verification:** automated `api-surface.json` snapshot verification (`npm run test:api-surface`) locking all 287 root exports, 15 subpaths, 14 `ERR_*` codes, and 106 root types; WinterCG/Edge runtime smoke gate (`npm run test:edge`, zero Node/DOM globals); and reproducible `scripts/benchmark-baseline.json`.
- **1.0 documentation:** added the `0.10.x → 1.0` [migration guide](docs/migration-v1.md), `1.x` stability & SemVer policy, and end-to-end production Cookbooks below.

Earlier releases (including `0.10.0`, `0.9.4`, and `0.9.0`) are listed in [CHANGELOG.md](CHANGELOG.md).

### Subpath imports

Import domain modules directly in Node.js, Bun, CommonJS, ESM or TypeScript without loading unrelated exports:

| Subpath | Example import |
| --- | --- |
| `@fatdevcon/precisekit/money` | `addMoney`, `splitMoney`, `prorateMoney`, `isPositiveMoney`, `createMoneyHelper`, `convertMoney` |
| `@fatdevcon/precisekit/math` | `summary`, `divide`, `round`, `sqrt`, `factorial` |
| `@fatdevcon/precisekit/locale` | `parseLocalizedNumber`, `parseLocalizedCurrency`, `parseLocalizedPercent` |
| `@fatdevcon/precisekit/date` | `formatDate`, `isValidDate`, `parseISO`, `addBusinessDays`, `subCalendarMonths`, `addCalendarYears` |
| `@fatdevcon/precisekit/timezone` | `formatInTimeZone`, `zonedTimeToUtc`, `startOfDayInTimeZone`, `endOfDayInTimeZone`, `toCalendarDateInTimeZone` |
| `@fatdevcon/precisekit/normalization` | `normalizeRecord`, `createRecordNormalizer`, `createArrayNormalizer`, `toNumber` |
| `@fatdevcon/precisekit/security` | `sanitizeFilename`, `escapeCsvCell`, `safeJsonParse`, `safeJsonStringify`, `buildQueryString`, `constantTimeEqual` |
| `@fatdevcon/precisekit/async` | `dedupeAsync`, `createRateLimiter`, `createConcurrencyLimiter`, `memoizeAsync`, `pollUntil`, `tryAsync` |
| `@fatdevcon/precisekit/object` | `deleteByPath`, `diffObjects`, `flattenObject`, `unflattenObject`, `pickBy`, `omitBy`, `deepMerge` |
| `@fatdevcon/precisekit/array` | `compactNullish`, `groupBy`, `chunk`, `unique` |
| `@fatdevcon/precisekit/formatter` | `formatDate`, `formatCurrency`, `formatBytes`, `formatDuration`, `parseBytes` |
| `@fatdevcon/precisekit/text` | `strip`, `title`, `truncateText`, `slugify`, `camelCase`, `escapeHtml`, `reverseText` |
| `@fatdevcon/precisekit/validator` | `isEmail`, `isUrl`, `isUuid`, `isDefined` |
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
import { toMinorUnits, calculateTax, createMoneyHelper } from "@fatdevcon/precisekit";

toMinorUnits("123.45", { currency: "USD" }); // 12345n
toMinorUnits("1.005", { currency: "USD", roundingMode: "half-even" }); // 100n
calculateTax("100.00", "0.08", { currency: "USD", mode: "exclusive" });
// { subtotal: "100.00", tax: "8.00", total: "108.00" }

const usd = createMoneyHelper({ currency: "USD", locale: "en-US" });
usd.split("10.00", 3);        // ["3.34", "3.33", "3.33"]
usd.prorate("30.00", 10, 30); // "10.00"
usd.format("1234.50");        // "$1,234.50"
```

Excess input precision rejects unless `roundingMode` is explicit. Generated tax
and percentage discounts default to half-even. Tax rate `"0.08"` means 8%;
discount percentage `"15"` means 15%. Discounts above the original reject.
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
  mapConcurrent, batchAsync, dedupeAsync, createRateLimiter, memoizeAsync, pollUntil,
} from "@fatdevcon/precisekit/async";

const values = await mapConcurrent([1, 2, 3], async n => n * 2, { concurrency: 2 });
const sizes = await batchAsync(values, async batch => batch.length, { batchSize: 2 });

const fetchUser = dedupeAsync(async (id: string) => ({ id }));
const limiter = createRateLimiter({ limit: 10, windowMs: 1000, maxQueue: 50 });
const cachedLoad = memoizeAsync(async (id: string) => id, { maxSize: 100, ttlMs: 30_000 });
const job = await pollUntil(() => ({ ready: true }), { validate: r => r.ready, timeoutMs: 5000 });
```

Results retain input order. Fail-fast and abort stop new scheduling while
in-flight tasks continue with rejection handlers attached. Abort rejects with
the signal reason. `mapSettledConcurrent` collects task failures; abort still
rejects the whole operation. `dedupeAsync` shares in-flight promises per key,
`memoizeAsync` uses LRU + TTL and automatically evicts rejected promises, and
`createRateLimiter` enforces a sliding time window with timer cleanup.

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
| Package paths | Root export, 15 domain subpaths (`./money`, `./date`, `./text`, `./errors`, `./runtime`, `./security`, etc.) and `dist/*` |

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

Errors thrown by PreciseKit's own validation carry a stable `code`. They are still plain `TypeError` or `RangeError` instances (numeric helpers throw `NumericTypeError` / `NumericRangeError`), with unchanged names and messages. Prefer `hasErrorCode` (or native `TypeError` / `RangeError`) over `instanceof NumericTypeError` / `NumericRangeError`, because `hasErrorCode` works reliably across realms and when mixing root and subpath imports.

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

- **Frozen contract:** all 287 public runtime exports, 15 curated subpaths, TypeScript signatures, and `ERR_*` error codes are locked by an automated CI snapshot (`api-surface.json`).
- **Deprecations:** any future deprecation is marked with `@deprecated` JSDoc and announced in `CHANGELOG.md` for at least one minor release; nothing is removed before `2.0.0`.
- **Prereleases:** release candidates (`X.Y.Z-rc.N`) publish under the npm `next` dist-tag without changing `latest`.

## Security

- Zero runtime dependencies and no install-time scripts.
- `setByPath`, `deleteByPath`, `unflattenObject` and `deepMerge` refuse `__proto__`, `constructor` and `prototype` keys. `pick`, `omit`, `pickBy` and `hasByPath` treat an own `__proto__` key as plain data and never change a prototype. `hasByPath` never runs getters; `getByPath` and `pickBy` read values, so own getters run.
- `sanitizeFilename` strips ASCII control and Unicode bidi spoofing characters, traversal separators and Windows reserved names; `isSafeRelativePath` rejects traversal, absolute paths and backslashes; `escapeCsvCell` / `formatCsvRow` neutralize spreadsheet formula injection (`=`, `+`, `-`, `@`, `\t`, `\r`) by default.
- `serializeError` omits stack traces by default (`includeStack: false`), handles circular references, BigInts and hostile getters safely, and skips unsafe keys.
- `isSafeRedirectUrl` is not SSRF protection; redaction rejects unsupported structures instead of guessing.
- Report vulnerabilities privately using [SECURITY.md](SECURITY.md).

## Migration

- **Upgrading `0.10.x → 1.0.0`:** see the [v1.0 migration guide](docs/migration-v1.md) (`sleep → wait`, `retry → withRetry`, internal sort helpers removed, Node.js 20+, `KeySelector<T>` returns `unknown`).
- **Historical `@fatdevcon/utilities@0.4.2 → @fatdevcon/precisekit@0.5.0`:** replace the installation and import name; see [docs/migration-from-utilities.md](docs/migration-from-utilities.md).

## Contributing and license

Report bugs and ideas through [Issues](https://github.com/PhanHoangQuocTu/precisekit/issues);
please open an issue before sending a pull request. See [CONTRIBUTING.md](CONTRIBUTING.md)
for the development workflow.

MIT license; [third-party notices](THIRD_PARTY_NOTICES.md) preserve data credits.
