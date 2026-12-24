# PreciseKit `v1.4.0` — Design Document

Status: **APPROVED** by the maintainer on 2026-12-24.
Theme: Edge Crypto, Exact Token Units, DST-Safe Cron, Financial Valuation, Safe CSV Serialization.

## 1. Verified baseline

Measured from an isolated `git archive` of `7bda25848ad9c4c080c2fce04bbd132f55b45c84` (`v1.3.5`, equal to the clean `master` checkout), Node 26.15.0.

- Runtime exports: 310 root. Type exports: 129 root. Subpaths: 16. Error codes: 15.
- The rebuilt ESM hash equals the hash in `docs/bundle-data.json`, so published size data is reproducible.
- Tests: 61 suites, 1,932 passed, 0 failed.
- Coverage: statements 98.46% (7419/7535), branches 95.69% (5041/5268), functions 98.41% (1120/1138), lines 99.32% (6365/6408).
- Enforced thresholds: 97 / 93 / 94 / 98.
- Brotli: root 60,327; crypto 2,534; money 9,185; date 9,133; security 5,554.
- Brotli for single-import consumers: `createMoneyHelper` 7,557; `amortizeLoan` 6,684; `zonedTimeToUtc` 3,462.

Gaps in existing gates that this release must close first:

- `scripts/measure-bundle.mjs` measures but never fails on size.
- `scripts/benchmark-contract.mjs` still pins v1.3.4 as its baseline and has no concept of a workload absent from the baseline.
- Statements and branches start slightly below the v1.4.0 targets, so existing code may also need tests.

## 2. Scope and SemVer

Purely additive minor release: 310 + 26 = **336** root runtime exports, 16 subpaths, 15 error codes. No new subpath, no Keccak/EIP-55, no `parseUnits`/`formatUnits` aliases, no asymmetric JWT, no key discovery.

Module layout (existing conventions, one responsibility per file):

- `src/modules/crypto/`: `jwt.ts`, `jwt-types.ts`, `jwt-claims.ts`, `jwt-json.ts`, `ulid.ts`, `base32.ts`, `base58.ts`, `hex.ts`, `address.ts`; `uuidv7.ts` gains the timestamp extractor.
- `src/modules/money/`: `units.ts`, `valuation.ts`, `irr.ts`, `valuation-internal.ts`; `prorateByDays` lives beside `prorateMoney`.
- `src/modules/date/cron/`: `types.ts`, `parser.ts`, `matcher.ts`, `calendar.ts`, `search.ts`, `index.ts`.
- `src/modules/security/csv-stringify.ts`.

Dependency rules: Cron imports `src/utils/zone.ts` and never `date/index.ts` or the timezone barrel. `zonedTimeToUtc` is not changed (amended, see section 10).

## 3. API contracts

Unless stated otherwise: wrong type gives `ERR_INVALID_ARG_TYPE`, unsupported value `ERR_INVALID_ARG_VALUE`, malformed text `ERR_INVALID_FORMAT`, exceeded bound `ERR_OUT_OF_RANGE`, non-integer `ERR_NOT_INTEGER`. Inputs are never mutated.

### 3.1 JWT (`/crypto`)

```ts
signJwtHs256(payload: JwtPayload, secret: string | Uint8Array, options?: SignJwtOptions): Promise<string>
verifyJwtHs256(token: string, secret: string | Uint8Array, options?: VerifyJwtOptions): Promise<VerifyJwtResult>
decodeJwt(token: string, options?: { maxBytes?: number }): DecodedJwt // UNVERIFIED

type VerifyJwtResult =
  | { readonly valid: true; readonly header: JwtHeader; readonly payload: JwtPayload }
  | { readonly valid: false; readonly reason: JwtFailureReason }
type JwtFailureReason =
  | "malformed" | "token_too_large" | "unsupported_algorithm" | "unsupported_header"
  | "invalid_signature" | "invalid_claims" | "missing_claim" | "expired" | "not_active"
  | "issuer_mismatch" | "audience_mismatch" | "subject_mismatch" | "max_age_exceeded"
```

- **Secret:** at least 32 UTF-8 bytes. Error messages never include the value; `describeValue` is not used on secrets, tokens or payloads because it echoes short strings.
- **Verification order:** options and secret, token size, three segments, strict Base64URL, header JSON, `alg`/`typ`/`crit`/`b64`, signature over the original signing input with `subtle.verify`, payload JSON, claims. Payload content is not parsed before the signature passes.
- **Header policy:** `alg` must be exactly `HS256`; `typ`, if present, must be `JWT` (case-insensitive). Any `crit` or `b64` is `unsupported_header`. `jku`, `jwk`, `x5u`, `x5c` are never used; their presence is `unsupported_header`.
- **JSON:** a bounded single-pass scanner checks depth (max 32), aggregate members (max 1,000) and duplicate keys after unescaping, then `JSON.parse` builds the value. Fatal UTF-8 decoding. `__proto__` stays an own data property and is never assigned through.
- **Time:** all values are NumericDate seconds. `now` defaults to `floor(Date.now() / 1000)`. `iat` is `issuedAt ?? now`; `issuedAt: false` omits it. `exp = now + expiresInSec`, `nbf = now + notBeforeSec`.
- **Claim collision:** a payload claim that an explicit option also sets is `ERR_INVALID_ARG_VALUE`. A payload `iat` with no `issuedAt` option is kept.
- **Boundaries:** expired when `now >= exp + tolerance`; inactive when `now < nbf - tolerance`; future `iat` beyond tolerance is `invalid_claims`; `exp <= nbf` is `invalid_claims`. `maxAgeSec` requires `iat` and fails when `now - iat > maxAgeSec + tolerance`. Tolerance is 0..300 seconds, default 0.
- **Audience:** configured string or non-empty array; valid when any configured value equals any token audience value. Exact string comparison.
- **Payload serialization:** own enumerable data properties, walked by descriptor. Accessors, cycles, `undefined`, functions, symbols, BigInt, non-finite numbers and class instances are rejected instead of being silently dropped.
- **Failures:** missing Web Crypto throws as in existing helpers. Web Crypto operational errors reject the promise unchanged and never become `invalid_signature`.
- **`decodeJwt`:** accepts only the same compact HS256 profile and throws `ERR_INVALID_FORMAT` for malformed input. JSDoc states that nothing was authenticated.

### 3.2 Identifiers and encodings (`/crypto`)

```ts
generateUlid(options?: { timestamp?: number | Date }): string
extractUlidTimestamp(ulid: string): number
extractUuidV7Timestamp(uuid: string): number
encodeBase32(input: string | Uint8Array, options?: { alphabet?: "rfc4648" | "crockford"; padding?: boolean }): string
decodeBase32(input: string, options?: { alphabet?: "rfc4648" | "crockford"; maxBytes?: number }): Uint8Array
encodeBase58(input: string | Uint8Array, options?: { alphabet?: "bitcoin" | "ripple"; maxBytes?: number }): string
decodeBase58(input: string, options?: { alphabet?: "bitcoin" | "ripple"; maxBytes?: number }): Uint8Array
encodeHex(input: string | Uint8Array, options?: { prefix?: boolean }): string
decodeHex(input: string, options?: { prefix?: "optional" | "required" | "forbidden"; maxBytes?: number }): Uint8Array
isHexAddress(value: unknown): value is string
shortenAddress(address: string, options?: { prefixLength?: number; suffixLength?: number; ellipsis?: string }): string
```

- **ULID:** the default generator increments the 80-bit random part within a millisecond and tolerates 10 s of backward drift; larger resets resynchronize. Random overflow advances the timestamp by 1 ms with fresh randomness; at the maximum timestamp it throws `ERR_OUT_OF_RANGE`. Explicit timestamps are stateless. Ordering holds within one loaded bundle instance: root and `/crypto` keep separate state, like UUIDv7 today.
- **ULID decoding:** case-insensitive; first character must be `0`–`7`; Crockford aliases `I`, `L`, `O` are rejected because they are not canonical ULIDs.
- **Base32:** default `rfc4648`, padded; `crockford` is unpadded by default. Decoding is case-insensitive, accepts either correct full padding or none, and rejects impossible lengths and non-zero trailing bits. Crockford decoding also accepts `I`/`L` as `1` and `O` as `0`, per that specification; no hyphens or check symbols.
- **Base58:** 4,096-byte default and hard maximum, checked against an encoded-length bound before conversion. The leading-zero symbol follows the alphabet (`1` or `r`).
- **Hex:** lowercase output, no prefix by default. Decoding accepts an optional lowercase `0x`. `0X`, whitespace and odd lengths are rejected.
- **Addresses:** `isHexAddress` is `0x` plus 40 hex digits; it is not a checksum, ownership or existence check. `shortenAddress` defaults to 6 and 4 graphemes with `…`, and returns the input unchanged when shortening would not make it shorter. Display only.

### 3.3 Token units (`/money`)

```ts
parseTokenUnits(amount: NumericInput, decimals: number, options?: { roundingMode?: RoundingMode }): bigint
formatTokenUnits(units: bigint | string, decimals: number, options?: FormatTokenUnitsOptions): string
convertTokenUnits(units: bigint | string, fromDecimals: number, toDecimals: number, options?: { roundingMode?: RoundingMode }): bigint
```

- `decimals` is 0..78. Syntax is the library's existing `NumericInput` grammar: optional sign, leading zeros, `.5`, `5.`, exponents. Whitespace, separators, non-ASCII digits and empty strings are rejected.
- Unsafe integer `number` inputs are `ERR_PRECISION_LOSS`. Fractional numbers use their shortest JavaScript text, and the docs say so.
- String inputs are limited to 1,024 characters and exponent results to 1,024 digits, both checked before BigInt construction.
- Discarding a non-zero digit without `roundingMode` is `ERR_PRECISION_LOSS`. The existing `rounded()` helper reports `ERR_OUT_OF_RANGE` in that case, so the remainder is checked before calling it.
- `formatTokenUnits`: `trimTrailingZeros` defaults to true, then `minFractionDigits` pads. `min <= max <= decimals` is required. Never outputs `-0` or an exponent.

### 3.4 Valuation (`/money`)

```ts
netPresentValue(rate: NumericInput, cashFlows: readonly NumericInput[], options: NetPresentValueOptions): string
internalRateOfReturn(cashFlows: readonly NumericInput[], options?: InternalRateOfReturnOptions): string
prorateByDays(amount: NumericInput, activeDays: number, totalDays: number, options: MoneyOptions): string
```

- **NPV:** `rate > -1`; 1..10,000 flows; `initialAtZero` defaults to true; half-even default; one final rounding. Cash flows are exact amounts and are not required to fit currency precision.
- **NPV algorithm:** exact rational Horner when the denominator fits the existing 262,144-bit budget. Otherwise fixed-point BigInt interval arithmetic with outward rounding, doubling precision until both interval ends round to the same minor unit. If they never agree within the budget, `ERR_PRECISION_LOSS`. The existing `evaluateWithAdaptivePrecision` is not reused: it assumes non-negative values and does not bound cancellation error.
- **IRR input:** 2..1,200 flows with exactly one sign change after ignoring zeros; the timeline keeps the zeros. No positive or no negative flow, or more than one change, is `ERR_INVALID_ARG_VALUE`. By Descartes' rule, one sign change means exactly one root with `rate > -1`.
- **IRR algorithm:** work on the output grid `k / 10^decimals`. Bracket the root, take Newton steps that stay inside the bracket, otherwise bisect. The candidate is accepted only after the **exact sign** of NPV at both neighbouring rounding boundaries proves the root rounds to `k`; an exact zero at a boundary is a true tie and follows `roundingMode` (default half-even).
- **IRR limits:** `decimals` 0..18, default 6. `maxIterations` default 100, hard maximum 1,000, counting bracket expansion. Exhaustion is `ERR_PRECISION_LOSS`. The result is a correctly rounded value, not an exact algebraic root. A root just above -1 may round to `-1.000000`.
- **`prorateByDays`:** safe integers, `0 <= activeDays <= totalDays`, `totalDays > 0`, then a call to `prorateMoney`. Day counting and inclusivity stay with the caller.

### 3.5 Money helper

`MoneyHelper` is unchanged. New `ExtendedMoneyHelper extends MoneyHelper` adds `compoundInterest`, `amortizeLoan` and `netPresentValue`, and `createMoneyHelper` returns it. This is the only changed existing declaration.

Accepted residual incompatibility: code that assigns a hand-written old mock to `ReturnType<typeof createMoneyHelper>`, or mocks the function by its type, will lack three methods and fail to compile. Mocks typed as `MoneyHelper` still compile.

### 3.6 Cron (`/date`)

```ts
parseCron(expression: string): ParsedCron
isValidCron(expression: unknown): expression is string
matchesCron(cron: string | ParsedCron, date: Date | number, options?: { timeZone?: string }): boolean
nextCronDate(cron: string | ParsedCron, options?: NextCronOptions): Date
nextCronOccurrences(cron: string | ParsedCron, count: number, options?: NextCronOptions): Date[]
// NextCronOptions: { from?: Date | number; timeZone?: string; fold?: "both" | "earlier" | "later"; maxYears?: number }
```

- **Grammar:** five fields; `*`, lists, ranges, `*/n`, `a-b/n`, names, the seven listed macros. `a/n` without a range is rejected as ambiguous. Day-of-week 7 becomes 0; ranges such as `5-7` work. Max 1,024 characters and 256 list items in total.
- **Parsed value:** deeply frozen arrays plus the source `expression`. Consumers of a `ParsedCron` always re-parse `expression`, so fabricated field arrays have no effect. An identity `WeakSet` would break between the separate root and `/date` bundles.
- **Day rule:** a day field is unrestricted when it begins with `*` (including `*/n`), as in Vixie cron. Both restricted: either may match. Otherwise both must match. So `*/2` in one field intersects with the other field, and `1-31` counts as restricted.
- **Impossible dates:** `0 0 31 2 *` is `ERR_INVALID_ARG_VALUE` at parse time and `isValidCron` returns false. Feasibility uses the maximum month lengths (February 29) and, when day-of-week must also match, a 400-year Gregorian cycle. `0 0 31 2 MON` stays valid.
- **Time zone:** default `UTC`; any zone the runtime knows. No implicit local mode: pass `Intl.DateTimeFormat().resolvedOptions().timeZone` to opt in. An unknown zone throws.
- **Search:** strictly after `from` (default: now), minute-aligned. `matchesCron` ignores seconds and milliseconds. Gaps are skipped. `fold` defaults to `both`. The horizon is `maxYears` (1..100, default 8) calendar years after `from`, shared by the whole request.
- **Horizon exhausted:** `ERR_OUT_OF_RANGE` with a message that says it is not proof of impossibility; `nextCronOccurrences` throws instead of returning a short list. `count` is 1..10,000.
- **Algorithm:** month, day, hour, minute jumps in civil time. Each civil day's candidate instants are collected, sorted and de-duplicated, because civil order and instant order differ inside a fold. Offsets come from probes, never from a one-hour assumption. Days without a transition use one offset for the whole day.

### 3.7 CSV (`/security`)

```ts
stringifyCsv(rows: readonly (readonly unknown[])[] | readonly Readonly<Record<string, unknown>>[], options?: StringifyCsvOptions): string
```

- Defaults: `delimiter` `,`; `protectFormulas` true; `newline` `\n`; `includeBom` false; `maxRows` 100,000; `maxBytes` 1,048,576 (both equal to `parseCsv`); `maxColumns` 1,024; `maxCells` 1,000,000. The header counts toward cells and bytes, not rows.
- **`headers`:** `true` (default for objects), `false`, or an explicit list. For array rows, only `false` (default) or an explicit list is allowed.
- **Object rows:** plain objects only, own enumerable data properties by descriptor; accessors are rejected. Inferred columns come from the first row; an unexpected later key is `ERR_INVALID_ARG_VALUE`. Explicit headers select fields and ignore others. Missing properties are empty cells. Duplicate headers are rejected.
- **Empty input:** `[]` gives an empty string, or just the header when an explicit list is given. `[[""]]` gives a quoted empty cell. A row with zero columns is rejected because CSV cannot represent it.
- No trailing newline. Mixed row kinds are rejected. A first cell starting with U+FEFF is quoted so parsers do not strip it as a BOM.
- **Round trip:** for non-empty string matrices with at least one column per row, `parseCsv(stringifyCsv(rows, { protectFormulas: false }))` equals `rows`.

## 4. Resource limits

Every bound is tested at minimum, maximum, one either side, and with wrong types, NaN, Infinity, negatives and unsafe integers.

- JWT: 16,384 bytes default, configurable to 65,536; depth 32; 1,000 members.
- Base32 and hex: 1,048,576 decoded bytes default, configurable. Base58: 4,096 bytes, hard.
- Token units: 1,024 characters or digits; scale 0..78.
- Cron: 1,024 characters; 256 items; 100 years; 10,000 occurrences. Zone formatters reuse the existing 64-entry LRU.
- NPV: 10,000 flows and 262,144 bits. IRR: 1,200 flows and 1,000 iterations. Existing numeric magnitude limits also apply.
- CSV: rows, columns, cells and bytes as above, enforced per cell before output is joined.

## 5. Verification

Tests are written first for each pillar. Generated tests use fixed seeds.

- **JWT:** RFC 7515 A.1 vector, `node:crypto` HMAC as an independent signer and verifier, tamper matrix, claim boundary tables. No new dev dependency.
- **Token units:** at least 10,000 cases against `decimal.js` and a string-shifting reference.
- **NPV:** at least 5,000 cases against `decimal.js` at 80+ digits, plus exact rational fixtures. **IRR:** at least 2,000 flows built from known roots, checking that the root lies in the returned rounding interval.
- **Cron:** at least 5,000 comparisons against a minute-by-minute scanner that uses `Intl` directly and shares no production code, across the listed zones, half-hour and skipped-day transitions.
- **CSV:** generated string matrices round-tripped, plus large-input budget tests.
- **Mutations:** all 23 representative mutants from the specification, on top of the existing controls.
- **Coverage:** reach 98.5 / 96 / 97 / 99 globally, then raise enforced thresholds, with a negative control.
- **Compatibility:** v1.3.5 `api-surface.json` and `api-signatures.json` are compared before regeneration; old consumer fixtures compile against the candidate tarball.
- **Runtimes:** Node 22, 24, 26, Bun, Deno, Chrome and Edge VM locally. Node 20 is not installed; a temporary isolated copy will be tried, otherwise it is `NOT RUN (CI)`.

## 6. Performance and bundle budgets

- Benchmark baseline moves to `7bda258`. All existing workloads stay required. New workloads are marked candidate-only in the contract file, not in reports: they need valid samples and are excluded only from the comparison.
- Brotli hard limits, enforced by a failing exit code and an over-budget negative test: root 74,000; crypto 7,500; money 14,000; date 15,000; security 7,000. Targets: 69,000; 5,500; 12,000; 12,500; 6,000.
- New consumer fixtures cover each listed single-import case. Existing small consumers must not grow because of unrelated modules.
- `createMoneyHelper` (7,557 today) will grow because an object's methods cannot be tree-shaken. The increase is reported.
- A hard limit that cannot be met without losing correctness is reported for a decision, not raised.

## 7. Documentation and release

- Generated through `docs:sync` (run twice, second run without changes). Guides go from 9 to 13: JWT, Cron, token units, NPV/IRR.
- Playground presets for each new area; the JWT preset uses a labelled disposable key, warns against real secrets and stores nothing.
- The agent module map, rules, counts and versions are updated together. One bump, 1.3.5 to 1.4.0.
- `package.json` `releaseDate` holds the candidate preparation date and must be confirmed on the real release day.
- No commit, tag, push or publication.

## 8. Risks

- **Cron ordering in unusual zone transitions:** checked against the independent scanner; the runtime ICU version is recorded.
- **IRR near -1 or with extreme magnitudes:** iteration and bit budgets fail explicitly.
- **Date and crypto budgets:** measured after each pillar, not at the end.
- **HS256 misuse:** docs state shared-secret limits, no revocation, and that `decodeJwt` authenticates nothing.
- **Rollback:** every pillar is a separate set of files plus barrel lines, so one can be removed before release. After publication, 1.x compatibility means fixes only move forward.

## 9. Acceptance

All items in section 33 of the approved specification. Any mandatory check that is blocked, not run or inconclusive prevents a READY verdict.

## 10. Amendments made during implementation

- **Timezone code:** `src/modules/timezone/dst.ts` was left untouched. Cron probes three offsets per civil day through `src/utils/zone.ts` (midnight -16 h, +12 h and +40 h) and merges candidates around a transition. A scan of the runtime's zones found no two offset changes closer than about 95 hours, so the probes cannot miss one.
- **Impossible dates:** feasibility compares days with the longest length of each month. When the weekday must also match, every existing calendar date falls on every weekday within the Gregorian cycle, except 29 February, which the same argument covers; no 400-year loop is needed.
- **Cron steps:** `*/n` needs `n` within the field's maximum.
- **Rounding modes:** an unknown `roundingMode` in token units and IRR gives `ERR_OUT_OF_RANGE`, as in the existing rounding helpers.
- **NPV growth limit:** the interval evaluation refuses negative rates whose discount factor grows beyond 16,384 bits (`ERR_PRECISION_LOSS`). The original 262,144-bit limit was correct but could take 22 seconds. Schedules within the exact budget are not affected.
- **JWT:** `SignJwtOptions` also has `maxBytes`; `kid` has at most 256 UTF-16 units; expectation options that are present but `undefined` are rejected so that a missing configuration value cannot disable a check.
- **Decoding limits:** `maxBytes` for Base32 and hex can be raised to at most 64 MiB.
- **CSV:** array rows with explicit headers must have as many cells as there are headers.
- **Test files:** cases are grouped as `encodings`, `identifiers`, `jwt`, `units`, `valuation`, `helper-compatibility`, `cron-parser`, `cron-search`, `stringify-csv` and `hostile-inputs`.
