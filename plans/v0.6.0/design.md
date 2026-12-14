# PreciseKit v0.6.0 — Design Specification

## 1. Intent & Why

`@fatdevcon/precisekit` v0.5.5 ships 225 zero-dependency utilities from a single root entrypoint (`dist/index.mjs` / `dist/index.js`). While browser bundlers tree-shake named exports, Node.js, Bun, CommonJS, serverless cold-starts, and TypeScript IDE servers still load the entire root barrel and declaration file. Meanwhile, the five flagship domains introduced in v0.5.0 (`money`, `normalization`, `async/concurrent`, `date/business`, `security`) have clear, high-frequency gaps that users hit immediately in production workflows.

**v0.6.0** bundles six cohesive pillars into a single minor release:
1. **Subpath Exports** (dual-pass build preserving standalone `dist/index.*`)
2. **Money v2** (exact currency arithmetic, comparison, conversion, O(1) currency validation)
3. **Normalization v2** (optional/nullable descriptors, composable nested record/array normalizers, bridge converters)
4. **Async & Concurrency v2** (concurrency limiter, retry backoff+jitter helper, `AbortSignal` support in `withTimeout`)
5. **Civil Date & Business Calendar v2** (`previousBusinessDay`, `listBusinessDays`, timezone-independent `YYYY-MM-DD` calendar math)
6. **Boundary Security v2** (`constantTimeEqual`, hardened `safeJsonParse` options, `keyPatterns` & `mask` for `redactSensitiveFields`)

## 2. Goals, Non-Goals & Constraints

### Goals
- **100% backward compatible** with v0.5.5: zero breaking changes to existing signatures, return kinds, error codes, or root/dist export paths.
- **Zero runtime dependencies** and `sideEffects: false` preserved.
- **Readable, unminified JS** output preserved (`minify: false`).
- **Node 18+, Bun, modern browsers, SSR-safe** at import time (no import-time work, no `node:*` imports in production code).
- **Standalone `dist/index.mjs` & `dist/index.js`** preserved so `docs/assets/precisekit.mjs` and `./dist/*` consumers stay unbroken.

### Non-Goals
- Turning `normalization` into a full schema validation DSL (like Zod/Valibot).
- Implementing jurisdiction-specific tax/accounting rules or official holiday databases.
- Breaking changes or deprecating root imports from `@fatdevcon/precisekit`.

### Anti-Goals
- Silent precision loss, implicit coercion, prototype pollution, or swallowed errors.
- Unbounded module-level caches or import-time dataset scans.
- Leaking raw sensitive input values in error messages.

## 3. Approaches Considered (Subpath Exports)

1. **Approach 1 (Selected): Dual-pass tsup build — standalone root + split subpaths under `dist/subpaths/`**
   - Pass 1 builds `src/index.ts` with `splitting: false` → `dist/index.mjs` & `dist/index.js` (identical standalone contract for playground and `./dist/*`).
   - Pass 2 builds 12 curated subpaths with `splitting: true` under `dist/subpaths/` so subpaths share internal chunks (numeric engine, intl-cache) without duplicating code across 12 entries.
   - Rollup DTS emits `dist/index.d.ts`/`.d.mts` and `dist/subpaths/<name>.d.ts`/`.d.mts`.
   - *Trade-off:* Adds internal chunk files under `dist/subpaths/`; `verify-tarball.mjs` allows relative `require("./...")` inside `dist/subpaths/*.js` while still forbidding external `require`, `eval`, `process.env`, and network calls.
2. **Approach 2 (Rejected): Single-pass `splitting: true` for root and subpaths**
   - Smallest tarball, but breaks standalone `dist/index.mjs` required by `docs/assets/precisekit.mjs` (`verify-site.mjs` asserts byte equality) and direct `./dist/index.mjs` consumers.
3. **Approach 3 (Rejected): `splitting: false` for root + 6 standalone subpaths**
   - Simple, but duplicates the numeric engine and currency tables across multiple standalone files, inflating npm tarball size ~2x+.

---

## 4. Detailed Pillar Specifications

### Pillar 1: Subpath Exports

**12 curated subpaths** added to `package.json#exports` (root `"."`, `"./package.json"`, `"./dist/*"` unchanged):

| Subpath | Entry source | Contents |
| --- | --- | --- |
| `./money` | `src/modules/money/index.ts` | Exact money helpers |
| `./math` | `src/modules/math/index.ts` | Exact arithmetic, aggregate, integer, random |
| `./locale` | `src/modules/locale/index.ts` | Strict locale number/currency/percent parsers |
| `./date` | `src/entries/date.ts` | `modules/date` + `modules/date/business` |
| `./timezone` | `src/modules/timezone/index.ts` | IANA timezone helpers |
| `./normalization` | `src/modules/normalization/index.ts` | Record/array normalizers + `safeTo*` bridge converters |
| `./security` | `src/modules/security/index.ts` | Redirect, redaction, URL sanitization, `constantTimeEqual`, `safeJsonParse` |
| `./async` | `src/entries/async.ts` | `modules/function` + `modules/function/concurrent` |
| `./object` | `src/modules/object/index.ts` | Object & path helpers |
| `./array` | `src/entries/array.ts` | `modules/array` + `manipulation` + `collection` |
| `./formatter` | `src/modules/formatter/index.ts` | Number, currency, date, text, case, cleaning formatters |
| `./validator` | `src/modules/validator/index.ts` | Type guards & string validators |

- `tsup.config.ts` exports an array of 2 configs (Pass 1: root with `clean: true, splitting: false`; Pass 2: subpaths to `dist/subpaths` with `clean: false, splitting: true`).
- `rollup.config.mjs` exports an array of Rollup DTS configs generating `.d.ts` and `.d.mts` for root and every subpath.
- `scripts/verify-package.mjs` and `scripts/verify-tarball.mjs` verify ESM + CJS + `.mts`/`.cts` TypeScript consumption for all 12 subpaths.

---

### Pillar 2: Money v2 (`src/modules/money/index.ts`)

1. **Performance fix:** Replace linear `Object.values(countryCurrencies).some(...)` in `scale()` with a lazily-initialized `Set<string>` (`O(1)` lookup, zero import-time work).
2. **New exports** (all accept `MoneyOptions` unless noted, never mutate inputs, validate currency & inputs identically to `toMinorUnits`):
   - `addMoney(a: NumericInput, b: NumericInput, options: MoneyOptions): string`
     - Converts `a` and `b` via `toMinorUnits(..., options)` (excess input precision requires explicit `roundingMode`), adds exact bigints, renders fixed-scale string.
   - `subtractMoney(a: NumericInput, b: NumericInput, options: MoneyOptions): string`
     - Exact `a - b` in minor units, rendered at currency scale.
   - `sumMoney(amounts: readonly NumericInput[], options: MoneyOptions): string`
     - Validates `Array.isArray(amounts)` and visits sparse slots as `undefined` (throws `TypeError` via `toMinorUnits`). Empty array returns `"0"` rendered at currency scale (`"0.00"` for USD, `"0"` for VND/JPY).
   - `compareMoney(a: NumericInput, b: NumericInput, options: MoneyOptions): -1 | 0 | 1`
     - Compares exact minor units of `a` and `b` under `options`.
   - `multiplyMoney(amount: NumericInput, factor: NumericInput, options: MoneyOptions): string`
     - Converts `amount` via `toMinorUnits(amount, options)` (preserving excess-precision guard on `amount`), multiplies by exact rational `factor`, rounds resulting minor units using `options.roundingMode ?? "half-even"`.
   - `convertMoney(amount: NumericInput, rate: NumericInput, options: ConvertMoneyOptions): string`
     - `export interface ConvertMoneyOptions { from: string; to: string; roundingMode?: RoundingMode }`
     - Validates both `from` and `to` currencies. Validates `rate` is strictly positive (`> 0`, otherwise throws `NumericRangeError("ERR_OUT_OF_RANGE", ...)`).
     - Validates `amount` against `from` currency scale via `toMinorUnits(amount, { currency: options.from, roundingMode: options.roundingMode })` (consistent with `calculateTax`/`applyDiscount`: excess `from` precision rejects unless `roundingMode` is explicit).
     - Computes exact `(fromUnits * rateNumerator * 10^toDigits) / (10^fromDigits * rateDenominator)` in exact `BigInt` rational arithmetic and rounds to `to` minor units using `options.roundingMode ?? "half-even"`.

---

### Pillar 3: Normalization v2 (`src/modules/normalization/index.ts` & `src/modules/helper/conversion.ts`)

1. **Optional & nullable field descriptors** in `NormalizationSchema`:
   ```ts
   export interface FieldDescriptor<F extends FieldNormalizer = FieldNormalizer> {
     normalize: F;
     default?: unknown;
     optional?: boolean;
     nullable?: boolean;
   }
   ```
   - `optional: true`: if the property is missing from `input` (and no `default` is supplied), or if its own value is `undefined` (and no `default` is supplied), it does not fail and omits the key (if missing) or sets `undefined` (if present as `undefined`). `InferNormalized<S>` widens that field to `... | undefined`.
   - `nullable: true`: if the own value is `null`, it succeeds with `null` without invoking `normalize`. `InferNormalized<S>` widens that field to `... | null`.
   - If `optional`/`nullable` are omitted/false, behavior is 100% identical to v0.5.5.
2. **Composable nested normalizers** (using a branded `ComposableNormalizer<T>` type + runtime internal `Symbol` so plain user functions never collide and `InferNormalized<S>` unwraps `T` instead of `NormalizeResult<T>`):
   - `export type ComposableNormalizer<T> = Normalizer<T> & { readonly [NESTED_NORMALIZER]: T };`
   - `createRecordNormalizer<S extends NormalizationSchema>(schema: S, options?: NormalizeOptions): ComposableNormalizer<InferNormalized<S>>`
   - `createArrayNormalizer<T>(itemNormalizer: Normalizer<T>, options?: NormalizeArrayOptions): ComposableNormalizer<T[]>`
     - When invoked standalone, returns `NormalizeResult<T[]>`: `{ success: true, data }` or `{ success: false, errors }` (preserving indexed paths `[index, ...err.path]`).
     - When used as a field's `normalize` inside `normalizeRecord` (either directly or inside `{ normalize, optional, nullable, default }`), `normalizeRecord` detects the internal brand, invokes it safely, unwraps `data` on success, and prepends `[key, ...err.path]` to every nested error on failure.
   - `InferNormalized<S>` unwraps `ComposableNormalizer<infer U>` to `U`, otherwise uses `NonNullable<ReturnType<F>>`, and conditionally unions `| undefined` when `optional: true` and `| null` when `nullable: true`.
3. **Bridge converters** in `src/modules/helper/conversion.ts` (re-exported from `src/index.ts`, `./normalization`, and `helper`):
   - `safeToDecimalString(value: unknown): string | null`
     - Accepts finite `number`, `bigint`, or trimmed valid decimal `string` (same strict syntax as `toDecimal`, rejecting `NaN`, `Infinity`, blank strings, hex/separators, out-of-range magnitudes). Returns canonical plain decimal string (no exponent notation, `-0` normalized to `"0"`) or `null`. Never throws.
   - `safeToCalendarDate(value: unknown): string | null`
     - Accepts strict Gregorian `YYYY-MM-DD` string in years `0000–9999`. Returns the validated string or `null`. Never throws.

---

### Pillar 4: Async & Concurrency v2 (`src/modules/function/concurrent.ts` & `src/modules/function/index.ts`)

1. **`createConcurrencyLimiter(concurrency: number): ConcurrencyLimiter`** (in `concurrent.ts`):
   ```ts
   export interface ConcurrencyLimitOptions { signal?: AbortSignal }
   export interface ConcurrencyLimiter {
     <T>(fn: () => T | PromiseLike<T>, options?: ConcurrencyLimitOptions): Promise<T>;
     readonly activeCount: number;
     readonly pendingCount: number;
   }
   ```
   - Validates `concurrency` is a positive safe integer (`RangeError`).
   - Validates `fn` is a function (`TypeError`).
   - Runs queued tasks in FIFO order, at most `concurrency` active at once.
   - If `signal?.aborted` before start, rejects immediately with `getAbortError(signal)` without running `fn`. If aborted while waiting in queue, removes task from queue, cleans up listener, and rejects with `getAbortError(signal)`. Once `fn` starts, listener is cleaned up and `fn`'s own promise settles normally.
2. **`createBackoffDelay(options?: BackoffDelayOptions)`** (in `index.ts`):
   ```ts
   export interface BackoffDelayOptions {
     baseMs?: number;      // default: 100
     maxMs?: number;       // default: 30_000
     factor?: number;      // default: 2 (>= 1)
     jitter?: "none" | "full" | "equal"; // default: "none"
     random?: () => number; // default: Math.random (for deterministic tests)
   }
   ```
   - Returns `({ count }: { count: number; error?: unknown }) => number` compatible directly with `withRetry({ delay: createBackoffDelay(...) })`.
   - Validates all options eagerly (`RangeError`/`TypeError`), caps `baseMs * factor ** count` at `maxMs` (handling `Infinity` safely), and applies jitter (`"none"`: `capped`; `"full"`: `Math.floor(rand * capped)`; `"equal"`: `Math.floor(capped / 2 + rand * (capped / 2))`).
3. **`withTimeout` `AbortSignal` support** (in `index.ts`):
   ```ts
   export interface WithTimeoutOptions {
     message?: string;
     signal?: AbortSignal;
   }
   export function withTimeout<T>(
     promise: PromiseLike<T>,
     ms: number,
     optionsOrMessage?: string | WithTimeoutOptions,
   ): Promise<T>;
   ```
   - Backward compatible: passing a `string` works identically to v0.5.5.
   - If `signal` is provided: rejects immediately with `getAbortError(signal)` if already aborted; otherwise races `promise`, timeout timer, and `signal` abort, cleaning up both timer and abort listener on whichever settles first.

---

### Pillar 5: Civil Date & Business Calendar v2 (`src/modules/date/business.ts`)

All functions operate on strict Gregorian `YYYY-MM-DD` strings (years `0000–9999`), completely independent of local timezone and DST:
- `previousBusinessDay(date: CalendarDateInput, options?: BusinessCalendarOptions): CalendarDateResult`
  - Returns the first business day strictly before `date` (`addBusinessDays(date, -1, options)`).
- `listBusinessDays(start: CalendarDateInput, end: CalendarDateInput, options?: BusinessCalendarOptions): CalendarDateResult[]`
  - Validates `start`, `end`, and `options`. Returns ordered business dates in inclusive `[start, end]`. If `start > end`, returns `[]`.
- `isValidCalendarDate(value: unknown): value is CalendarDateResult`
  - Non-throwing type guard verifying `YYYY-MM-DD` format and real Gregorian calendar validity (leap years, month lengths, years `0000–9999`).
- `compareCalendarDates(a: CalendarDateInput, b: CalendarDateInput): -1 | 0 | 1`
  - Validates both dates (throws `RangeError` if invalid) and returns `-1`, `0`, or `1`.
- `addCalendarDays(date: CalendarDateInput, amount: number): CalendarDateResult`
  - Validates `date` and `Number.isSafeInteger(amount)`. Adds signed days and formats `YYYY-MM-DD`, throwing `RangeError` if outside `0000–9999`.
- `addCalendarMonths(date: CalendarDateInput, amount: number): CalendarDateResult`
  - Validates `date` and `Number.isSafeInteger(amount)`. Adds signed months with end-of-month clamping (e.g., `2026-01-31 + 1 -> 2026-02-28`, `2024-01-31 + 1 -> 2024-02-29`), throwing `RangeError` if outside `0000–9999`.

---

### Pillar 6: Boundary Security v2 (`src/modules/security/index.ts` & `src/modules/helper/conversion.ts`)

1. **`constantTimeEqual(a: string | Uint8Array, b: string | Uint8Array): boolean`** (in `security/index.ts`):
   - Runtime-neutral (Node, Bun, browsers, and bare VM realms without `TextEncoder`): lazily uses `TextEncoder` when available, with a pure JS UTF-8 encoder fallback, and zero import-time instantiation.
   - Throws `TypeError` if either argument is not a `string` or `Uint8Array`, or if one is a `string` and the other is a `Uint8Array`.
   - Compares byte buffers without short-circuiting on byte mismatch (XOR accumulator over `max(a.length, b.length)` + length difference check).
2. **Hardened `safeJsonParse(text: string, options?: SafeJsonParseOptions): SafeJsonResult<unknown>`** (in `helper/conversion.ts`, re-exported from `./security` too):
   ```ts
   export interface SafeJsonParseOptions {
     maxBytes?: number;
     maxDepth?: number;
     protoPolicy?: "preserve" | "strip" | "reject";
   }
   ```
   - Omitting `options` preserves 100% v0.5.5 behavior.
   - Invalid `options` (non-object options, non-positive safe integer `maxBytes`, negative or non-safe-integer `maxDepth`, invalid `protoPolicy`) throw `TypeError`/`RangeError` eagerly.
   - `maxBytes`: checks UTF-8 byte size before `JSON.parse` (lazy `TextEncoder` + pure UTF-8 fallback); returns `{ ok: false, error: RangeError(...) }` if exceeded.
   - `maxDepth`: non-negative safe integer (`0` = primitives only, `1` = flat object/array, `2` = one nested container, etc.).
   - `protoPolicy` & `maxDepth` run in a single **iterative** post-walk using `Object.getOwnPropertyNames` / `Object.getOwnPropertyDescriptor` + `Object.defineProperty` (no recursion stack overflow): `"reject"` returns `{ ok: false, error: TypeError(...) }` on own `__proto__`/`constructor`/`prototype` keys; `"strip"` omits those keys safely.
3. **Enhanced `redactSensitiveFields`** (in `security/index.ts`):
   - Extend `RedactionOptions`:
     ```ts
     export interface RedactionOptions {
       keys?: readonly string[];
       keyPatterns?: readonly RegExp[];
       caseSensitive?: boolean;
       replacement?: string;
       mask?: (value: unknown, key: string) => string;
     }
     ```
   - Backward compatible: existing `{ keys: [...] }` calls work identically.
   - At least one of `keys` or `keyPatterns` must be provided.
   - Every entry in `keyPatterns` must be a `RegExp`; cloned once at entry via `new RegExp(p.source, p.flags.replace(/[gy]/g, ""))` so caller `RegExp.lastIndex` is never mutated and stateful `/g`/`/y` bugs cannot occur.
   - If `mask` is provided, matched values are replaced with `mask(descriptor.value, key)` (must return a `string`, else throws fixed `TypeError("Unsupported value for redaction")`).

---

## 5. Verification & Release Gate

Before bumping `0.5.5 -> 0.6.0` and synchronizing docs/changelog:
1. Unit + edge-case + oracle tests for all 6 pillars (including Bun test list in `package.json#scripts.test:bun`).
2. `npm run check` (TypeScript 7 native + TypeScript 6, ESLint, Jest, tsup + Rollup DTS build).
3. `npm run docs:sync` & `npm run test:bundle` (update `docs/api-data.js`, `README.md`, `CHANGELOG.md`, consumer fixtures for new subpaths & helpers).
4. `npm run test:package`, `npm run test:docs`, `npm run test:site`, `npm run test:tarball`, `npm run test:bun`.
