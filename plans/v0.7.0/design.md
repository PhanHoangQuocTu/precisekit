# PreciseKit v0.7.0 — Design Specification

## 1. Intent & Why

`@fatdevcon/precisekit` v0.6.2 ships 12 curated subpath exports and strong foundations across money, normalization, concurrency, civil dates, and security. To deepen PreciseKit's core differentiators — **exact arithmetic, financial workflows, and timezone correctness** — while bringing every subpath bundle to **0 bundler warnings**, v0.7.0 focuses on four cohesive pillars:

1. **DST-Safe Timezone v2 (`/timezone`)**: `utcToZonedParts` and `zonedTimeToUtc` with TC39 Temporal-compatible DST fold/gap disambiguation (`"compatible" | "earlier" | "later" | "reject"`).
2. **Money & Exact Decimal Depth (`/money`, `/math`)**: `formatMoney`, `roundMoney`, `sqrt`, `sign`, `minBig`, and `maxBig`.
3. **Unified Error Utilities**: `PreciseKitErrorCode` and cross-realm `hasErrorCode(error, code?)` type guard.
4. **0-Warning Subpath Build**: Eliminate remaining esbuild `[ignored-bare-import]` warnings across all 12 subpaths (`money`, `locale`, `normalization`, etc.) and enforce `warnings.length === 0` in `scripts/measure-bundle.mjs`.

## 2. Goals, Non-Goals & Constraints

- **100% backward compatible** with v0.6.2 (zero breaking changes, zero runtime dependencies, `sideEffects: false`, `minify: false`, standalone `dist/index.mjs` & `dist/index.js`).
- **No duplicate APIs**: Reuse existing `abs`, `compareNumbers`, `clamp`, `round`, `formatCurrency`, and `getOffsetFormatter` / `getOffsetSeconds` rather than introducing aliases.
- **Oracle-verified correctness**: Cross-check `sqrt`, `sign`, `minBig`, `maxBig` against dev-only `decimal.js`, and test `utcToZonedParts` / `zonedTimeToUtc` across Northern/Southern hemisphere DST folds, spring-forward gaps, 30-min/45-min offsets (`Australia/Lord_Howe`, `Pacific/Chatham`), UTC, fixed-offset zones, and historical years (`0000–9999`).

---

## 3. Detailed Pillar Specifications

### Pillar 1: DST-Safe Timezone v2 (`src/modules/timezone/index.ts`, `src/utils/zone.ts`)

1. **`utcToZonedParts(date: DateInput, timeZone: string): ZonedDateTimeParts`**
   ```ts
   export interface ZonedDateTimeParts {
     year: number;
     month: number;      // 1..12
     day: number;        // 1..31
     hour: number;       // 0..23
     minute: number;     // 0..59
     second: number;     // 0..59
     millisecond: number; // 0..999
     offsetSeconds: number; // positive east of UTC, -0 normalized to 0
     timeZone: string;
   }
   ```
   - Validates `date` (`toValidDate`) and `timeZone` (`getOffsetFormatter`).
   - Uses cached `Intl.DateTimeFormat` (`en-US-u-ca-iso8601-nu-latn`, `hourCycle: "h23"`), preserves `millisecond` from `instant.getUTCMilliseconds()` (taking floor modulo 1000 cleanly for pre-1970 negative timestamps!), and computes exact `offsetSeconds`.

2. **`zonedTimeToUtc(input: ZonedWallTimeInput, timeZone: string, options?: ZonedTimeToUtcOptions): Date`**
   ```ts
   export interface ZonedWallTimeParts {
     year: number;
     month: number;
     day: number;
     hour?: number;        // default: 0
     minute?: number;      // default: 0
     second?: number;      // default: 0
     millisecond?: number; // default: 0
   }
   export type ZonedWallTimeInput = ZonedWallTimeParts | string;
   export type TimeZoneDisambiguation = "compatible" | "earlier" | "later" | "reject";
   export interface ZonedTimeToUtcOptions {
     disambiguation?: TimeZoneDisambiguation; // default: "compatible"
   }
   ```
   - String input accepts strict offset-free wall-clock ISO strings: `YYYY-MM-DD`, `YYYY-MM-DDTHH:mm`, `YYYY-MM-DDTHH:mm:ss`, `YYYY-MM-DDTHH:mm:ss.sss` (or space separator). Rejects strings containing `Z` or `±HH:mm` offsets (`RangeError`), invalid Gregorian calendar dates (e.g. `2026-02-29`), and out-of-range fields.
   - Resolves candidate UTC instants using `getOffsetSeconds` probes around the wall timestamp (`±24h` and direct offset estimate), verifying exact wall-clock round-trip against `utcToZonedParts`:
     - **Unique match (`1`):** returns `new Date(match)`.
     - **Fall-back fold (`>= 2` matches):**
       - `"compatible"` | `"earlier"` → earliest matching instant.
       - `"later"` → latest matching instant.
       - `"reject"` → throws `RangeError` with `.code = "ERR_AMBIGUOUS_TIME"`.
     - **Spring-forward gap (`0` matches):**
       - `"reject"` → throws `RangeError` with `.code = "ERR_NONEXISTENT_TIME"`.
       - Computes `offBefore` and `offAfter` bracketing the transition (`offAfter > offBefore`):
         - `"compatible"` | `"later"` → `new Date(wallMs - offBefore * 1000)` (shifts forward across the gap, matching TC39 Temporal).
         - `"earlier"` → `new Date(wallMs - offAfter * 1000)` (shifts backward before the gap, matching TC39 Temporal).

---

### Pillar 2: Money & Exact Decimal Depth

#### Money (`src/modules/money/index.ts`)
1. **`roundMoney(amount: NumericInput, options: RoundMoneyOptions): string`**
   - `export interface RoundMoneyOptions { currency: string; roundingMode: RoundingMode }`
   - Explicitly validates `currency` and required `roundingMode`, converts `amount` to minor units with `roundingMode`, and renders fixed-scale string. Rejects missing `roundingMode` (`RangeError`).
2. **`formatMoney(amount: NumericInput, options: FormatMoneyOptions): string`**
   ```ts
   export interface FormatMoneyOptions extends MoneyOptions {
     locale?: Intl.LocalesArgument;
     currencyDisplay?: Intl.NumberFormatOptions["currencyDisplay"];
     currencySign?: Intl.NumberFormatOptions["currencySign"];
     useGrouping?: Intl.NumberFormatOptions["useGrouping"];
   }
   ```
   - Enforces `money`'s strict currency & precision guard first (`toMinorUnits(amount, options)` — excess precision rejects unless `roundingMode` is explicitly provided), renders the exact fixed-scale decimal string, and formats it with cached `Intl.NumberFormat` (`toIntlNumber` preserves every significant digit for huge amounts).

#### Exact Math (`src/modules/math/arithmetic.ts`, `src/modules/math/aggregate.ts`)
3. **`sqrt(value: number, options?: DivideOptions): number`** / **`sqrt(value: NumericInput, options?: DivideOptions): string`**
   - Exact arbitrary-precision decimal square root following the repository return-kind matrix (`number -> number`, `bigint | string -> string`, default `precision = 40`, range `1..10000`).
   - Negative inputs throw `NumericRangeError("ERR_OUT_OF_RANGE", ...)`.
   - Zero (`0`, `-0`, `0n`, `"0"`) returns `0` (for `number`) or `"0"` (for `bigint`/`string`).
   - Exact BigInt integer square root (`isqrt` via Newton's method) on scaled mantissa to `precision + guard` digits, rounded once (`ROUND_HALF_UP`), stripping trailing fractional zeroes cleanly.
4. **`sign(value: NumericInput): -1 | 0 | 1`**
   - Exact sign of any valid finite `number`, `bigint`, or decimal `string`; `-0`, `0n`, `"0.00"` return `0`. Invalid inputs throw `NumericTypeError("ERR_INVALID_NUMBER")`.
5. **`minBig(values: readonly NumericInput[]): string | undefined`** and **`maxBig(values: readonly NumericInput[]): string | undefined`**
   - Exact minimum/maximum across `readonly NumericInput[]` returning canonical plain decimal string, or `undefined` for an empty array. Rejects non-array, sparse slots, and invalid numeric entries (naming the offending index).

---

### Pillar 3: Unified Error Codes & Guard (`src/utils/errors.ts`)

```ts
export type PreciseKitErrorCode =
  | NumericErrorCode
  | "ERR_AMBIGUOUS_TIME"
  | "ERR_NONEXISTENT_TIME";

export function hasErrorCode(error: unknown): error is Error & { code: string };
export function hasErrorCode<C extends string>(error: unknown, code: C): error is Error & { code: C };
```
- Cross-realm safe (works across Node `vm` realms, workers, iframes): checks non-null object with a non-empty `string` own/inherited `code` property (and `code === expected` when `expected` is provided). Never throws.
- Exported from root (`src/index.ts`), `./math`, `./money`, `./timezone`, and `./security`.

---

### Pillar 4: 0-Warning Subpath Build (`tsup.config.ts`, `scripts/clean-subpath-imports.mjs`, `scripts/measure-bundle.mjs`)

- After `tsup` builds `dist/subpaths/*.mjs`, a deterministic build step inspects any bare `import './chunk-*.mjs';` lines in `dist/subpaths/*.mjs`, verifies that each referenced chunk is already transitively imported via a named import from the same entry file, and strips the redundant bare import line.
- `scripts/measure-bundle.mjs` asserts `subBundle.warnings.length === 0` when bundling all 12 subpaths with `esbuild` under `"sideEffects": false` — locking in **0 bundler warnings** as a permanent CI gate!

---

## 4. Verification & Release Gate

Before bumping `0.6.2 -> 0.7.0`:
1. Unit + edge-case + oracle tests (`decimal.js` for `sqrt`/`sign`/`minBig`/`maxBig`/`roundMoney`/`formatMoney`; DST fold/gap/half-hour/historical tests for `utcToZonedParts`/`zonedTimeToUtc`; `hasErrorCode` cross-realm tests) — included in both Jest and `test:bun`.
2. Update `docs/api-data.js`, `docs/v050-api.js`, `README.md`, `CHANGELOG.md`, `scripts/verify-package.mjs`, `scripts/verify-tarball.mjs`, `scripts/measure-bundle.mjs`.
3. Pass `npm run prepublishOnly`, `npm run test:bun`, `npm run test:tarball`, and `npm audit`.
