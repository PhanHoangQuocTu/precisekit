# PreciseKit v1.5.0 Bundle Budget & Architecture Strategy (`PK145-012`)

## 1. Current Baseline & Budget Headroom (v1.4.5 Candidate)

Measured with `scripts/measure-bundle.mjs` (`esbuild 0.28.2`, browser ESM, `minify: true`, `treeShaking: true`, `gzip` level 9, Node zlib default Brotli). Existing hard Brotli budgets in `scripts/measure-bundle.mjs` remain **unchanged** in v1.4.5:

| Surface | Hard Budget (Brotli) | v1.4.4 Brotli | v1.4.5 Brotli | Remaining Headroom | Notes |
| --- | --- | --- | --- | --- | --- |
| `dist/index.mjs` (unminified published ESM) | `74,000 B` | `72,438 B` | `73,272 B` | `728 B` | Full root artifact carries all 336 exports + readable formatting |
| `@fatdevcon/precisekit/crypto` | `7,500 B` | `7,225 B` | `7,273 B` | `227 B` | Tightest subpath (HS256 JWT, ULID, UUIDv7, Base32/58/64URL, hex, HMAC) |
| `@fatdevcon/precisekit/security` | `7,000 B` | `6,497 B` | `6,649 B` | `351 B` | CSV parse/stringify (incl. lazy exact-byte fast path), filename, JSON, redirect, redaction, Luhn |
| `@fatdevcon/precisekit/money` | `14,000 B` | `11,229 B` | `11,314 B` | `2,686 B` | Exact money, amortization, compound interest, NPV/IRR, token units |
| `@fatdevcon/precisekit/date` | `15,000 B` | `10,969 B` | `10,953 B` | `4,047 B` | Calendar dates, business days, ISO durations, DST-safe Cron |

### Individual Small Consumer Improvement in v1.4.5 (`PK145-008`)

Eliminating 11 top-level side-effect expressions across `decimal.ts`, `numeric.ts`, `intl-cache.ts`, `money/core.ts`, `formatter/text.ts`, `formatter/date.ts`, `formatter/date-core.ts`, `math/random.ts`, and `errors.ts` removed ~500 B Brotli of unrelated dead code from **every** root named import:

| Consumer (`es2022` browser ESM minified) | v1.4.4 Brotli | v1.4.5 Brotli | Delta | Largest Remaining Contributors |
| --- | --- | --- | --- | --- |
| `chunk` (root) | `1,173 B` | `712 B` | **-39.3%** | `NumericTypeError` (`assertInteger`), `codedRangeError`, `describeValue` |
| `groupBy` (root) | `993 B` | `475 B` | **-52.2%** | `codedTypeError`, `describeValue`, `assertArray`, `assertFunction` |
| `unique` (root) | `973 B` | `456 B` | **-53.1%** | `codedTypeError`, `describeValue`, `assertArray`, `assertFunction` |
| `camelCase` (root) | `1,024 B` | `820 B` | **-19.9%** | ASCII single-pass + Unicode `splitWords` fallback + `codedTypeError` |
| `deepClone` (root) | `834 B` | `321 B` | **-61.5%** | `guardDepth`, `codedRangeError`, `structuredClone` wrapper |
| `deepEqual` (root) | `982 B` | `533 B` | **-45.7%** | Cycle-safe WeakMap/Set traversal + Date/RegExp/Map/Set/Array branches |
| Combined 6-function consumer (root) | `2,023 B` | `1,923 B` | **-4.9%** | Shared validation/error core amortized across all 6 functions |

> **Key architectural insight:** Root named imports and curated subpath imports now produce **identical** raw bytes (`chunk` root `1,487 B` === `chunk` subpath `1,487 B`). The primary pressure for `v1.5.0` is no longer small-consumer tree-shaking — it is the **full unminified `dist/index.mjs` ceiling (`74,000 B`)** and the **`/crypto` ceiling (`7,500 B`)**.

---

## 2. Evaluation of v1.5.0 Strategies

### Strategy A — Keep Existing 16 Subpaths & Budgets, Optimize Shared Internals Only
- **Mechanism:** Keep all 16 subpaths and current hard limits (`74 kB` root, `7.5 kB` crypto, `14 kB` money) unchanged; fund every v1.5.0 addition strictly by shrinking existing code.
- **Pros:** Zero new export map entries, zero documentation/JSR subpath churn, strict discipline against bloat.
- **Cons:** With only `~227 B` left in `/crypto` and `~900 B` in `dist/index.mjs`, meaningful v1.5.0 features (e.g., asymmetric Web Crypto JWT `ES256`/`RS256` or `xnpv`/`xirr` + `prevCronDate`) **cannot fit** without fragile code-golfing that harms readability and auditability.

### Strategy B — Add Narrowly Scoped Curated Subpaths in `v1.5.0` + Review Root Artifact Budget Separately
- **Mechanism:** When an approved `v1.5.0` feature domain has distinct consumers (e.g., `./jwt` for asymmetric Web Crypto JWTs or `./valuation` for XNPV/XIRR/CAGR), introduce a dedicated curated subpath with its own strict Brotli budget (e.g., `<= 5,000 B`), while keeping `./crypto` and `./money` lean for existing callers. Keep root `src/index.ts` exports additive per SemVer `1.x`, and review the full-root `dist/index.mjs` budget explicitly per approved minor release alongside **strict non-regression checks on every existing subpath and small consumer fixture**.
- **Pros:** Existing `./crypto` and `./money` consumers pay **0 extra bytes**; tree-shaking remains exact; SemVer `1.x` additive contract is preserved; JSR native TS exports map 1:1; future financial analytics and asymmetric JWTs have clean ownership boundaries.
- **Cons:** Adds 1–2 entries to `package.json#exports`, `jsr.json`, `api-surface.json`, `api-signatures.json`, and `docs/`.

### Strategy C — Keep Generous Root Exports + Per-Feature Marginal Budgets (No New Subpaths)
- **Mechanism:** Place new v1.5.0 functions into existing subpaths (`/crypto`, `/money`, `/date`), raise existing subpath ceilings (`crypto` `7.5 -> 11 kB`, `root` `74 -> 85 kB`), and enforce non-regression only on isolated named-import fixtures.
- **Pros:** Simpler export map (stays at 16 subpaths); easiest discoverability for existing subpath users.
- **Cons:** Existing subpath-wide imports (e.g., `import * as crypto from "@fatdevcon/precisekit/crypto"` or CommonJS `require("@fatdevcon/precisekit/crypto")` without a bundler) absorb all new code weight immediately, degrading Edge cold-start footprints for users who only needed `generateUuidV7` or `verifyHmacSha256`.

---

## 3. Evaluation Matrix

| Criterion | Strategy A (Freeze Budgets) | Strategy B (Dedicated Subpaths + Consumer Guard) | Strategy C (Expand Existing Subpaths) |
| --- | --- | --- | --- |
| SemVer `1.x` compatibility | High | High (strictly additive) | High |
| Public API discoverability | High | High | High |
| Tree-shaking & zero-overhead isolation | Medium | **Highest** | Medium (hurts non-bundled CJS/subpath imports) |
| Runtime portability (Node/Bun/Deno/Edge) | High | **High** | High |
| Maintenance cost | Low | Medium (1–2 extra barrels) | Low |
| JSR compatibility | High | High (1:1 TS entrypoints) | High |
| Declaration complexity | Low | Medium (2 extra `.d.ts`/`.d.mts` pairs) | Low |
| Existing consumer impact | Neutral | **Zero growth for existing subpaths** | Negative for existing subpath-level imports |
| Documentation complexity | Low | Medium | Low |
| Future financial analytics & asymmetric JWT support | **Blocked** (insufficient headroom) | **Best** | Adequate (at cost of subpath weight) |

---

## 4. Recommended Strategy for v1.5.0

**Adopt Strategy B (with consumer-level non-regression locks from Strategy C):**

1. **Preserve every existing subpath budget** (`crypto <= 7,500 B`, `security <= 7,000 B`, `money <= 14,000 B`, `date <= 15,000 B`) so existing subpath users never suffer cold-start regressions.
2. **Track and guard individual consumer fixtures** (`chunk`, `groupBy`, `unique`, `camelCase`, `deepClone`, `deepEqual`, `parseCsv`, `stringifyCsv`, `verifyJwtHs256`, `amortizeLoan`, `nextCronDate`, etc.) in `scripts/measure-bundle.mjs` so no future change can reintroduce top-level side-effect leaks into small consumers.
3. **Require explicit maintainer review in `plans/v1.5.0/design.md`** for:
   - Any new curated subpath (e.g., `./jwt` if asymmetric Web Crypto JWTs are approved).
   - Any reviewed adjustment to the full-root `dist/index.mjs` Brotli limit (only proportional to approved additive exports, never to mask accidental leaks).
4. **Defer breaking root cleanup** (removing legacy `0.x` sorting/algorithm exports such as `bubbleSort`, `selectionSort`, `insertionSort`, `countingSort`, `radixSort`) to a future `v2.0.0` major release.

> **v1.4.5 compliance note:** No budgets were raised, no new subpaths were added, and no speculative v1.5.0 APIs were implemented in v1.4.5.
