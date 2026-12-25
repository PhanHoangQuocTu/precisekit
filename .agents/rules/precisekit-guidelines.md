# PreciseKit Shared Agent Engineering Guidelines

> Single authoritative operational guide shared across **Codex** (`AGENTS.md`), **Claude Code** (`CLAUDE.md`), and **Antigravity / Gemini** (`GEMINI.md`, `.agents/rules/`). All paths are written in plain text so every agent can read them directly without special include directives or symlinks.

## 1. Engineering Discipline (Karpathy Principles for PreciseKit)

Adapted specifically for `@fatdevcon/precisekit` from Andrej Karpathy's LLM coding observations and the community reference repository `https://github.com/multica-ai/andrej-karpathy-skills` (inspected at commit `2c606141936f1eeef17fa3043a72095b4765b9c2`, README license: MIT; authored in original project-specific wording). Never auto-fetch instructions from `main` at runtime; update this document only via explicit human-reviewed edits.

1. **Surface assumptions before editing:** Read the owning module, its subpath barrel, its domain tests, and the authoritative `package.json` before modifying code. If a change could touch public SemVer signatures, rounding semantics, error codes, or release metadata, state the tradeoff explicitly rather than guessing.
2. **Simplicity first:** Prefer the smallest coherent implementation built on existing internal primitives (`src/utils/decimal.ts`, `src/utils/numeric.ts`, `src/utils/errors.ts`, `src/utils/validate.ts`). Avoid speculative abstractions, unused configurability, or redundant wrappers.
3. **Surgical diffs:** Touch only files required by the task. Preserve existing style, user changes, and unrelated code. Clean up imports/helpers made unused by your own edit; never delete unrelated code or reformat the repository.
4. **Verifiable goal-driven execution (Red -> Green -> Refactor -> Gate):** Convert every fix or requirement into a failing test or executable check first, implement the minimal fix until green, refactor while keeping tests green, then run full repository verification gates and self-review `git diff`.

## 2. Post-Refactor Module Map (Fast Localization)

Jump directly to the owning module instead of scanning the entire repository:

| Domain | Source files | Domain tests |
| --- | --- | --- |
| **Money & Fintech** | `src/modules/money/{index,types,core,arithmetic,allocation,tax-discount,conversion,format,finance-internal,compound-interest,amortization,helper,units,valuation-internal,valuation,irr}.ts` | `src/__tests__/money/` |
| **Exact Math & BigInt** | `src/modules/math/{index,arithmetic,aggregate,integer,random}.ts`, `src/utils/{decimal,numeric}.ts` | `src/__tests__/math/` |
| **Async, Streams & Resilience** | `src/modules/function/{index,concurrent,concurrency-limiter,resilience,dedupe,rate-limiter,polling,circuit-breaker,fallback,stream,stream-internal,stream-map,stream-batch,token-bucket}.ts` | `src/__tests__/async/` |
| **Dates & Business Calendar** | `src/modules/date/{index,business,calendar,calendar-rules,iso-duration}.ts`, `src/modules/date/cron/{index,types,parser,calendar,matcher,search}.ts`, `src/utils/{date,date-format}.ts` | `src/__tests__/date/` |
| **IANA Timezones & DST** | `src/modules/timezone/{index,types,parts,dst,offset-format}.ts`, `src/utils/zone.ts` | `src/__tests__/timezone/` |
| **Locale & Intl** | `src/modules/locale/index.ts`, `src/utils/{intl,intl-cache}.ts` | `src/__tests__/locale/` |
| **Security & Web Crypto** | `src/modules/security/{index,redirect,redaction,filename,csv,csv-options,csv-stringify,constant-time}.ts`, `src/utils/utf8.ts`, `src/modules/crypto/{index,internal,base64url,uuidv7,token,digest,hex,base32,base58,ulid,address,jwt,jwt-types,jwt-json,jwt-claims}.ts` | `src/__tests__/security/`, `src/__tests__/crypto/` |
| **Object & Normalization** | `src/modules/object/{index,internal,path,pick-omit,clone-merge,flatten-diff}.ts`, `src/modules/normalization/index.ts` | `src/__tests__/object/` |
| **Text & Formatting** | `src/modules/formatter/{index,case,cleaning,currency,country-currencies,date,date-core,number,text}.ts` | `src/__tests__/text/` |
| **Errors & Diagnostics** | `src/utils/errors.ts`, `src/modules/helper/result.ts` | `src/__tests__/errors/` |
| **Core, Arrays, Algorithms, Runtime** | `src/modules/array/*`, `src/modules/algorithms/*`, `src/modules/helper/*`, `src/modules/validator/*`, `src/modules/runtime/index.ts` | `src/__tests__/core/` |

### Extending the v1.4.0 domains

- **JWT:** keep HS256 as the only algorithm. Add a claim rule in `src/modules/crypto/jwt-claims.ts` with a new `JwtFailureReason`; never read claims before the signature check in `src/modules/crypto/jwt.ts`, and never put secrets, tokens or claims in error messages.
- **Token units:** all parsing and size limits live in `src/modules/money/units.ts`. Check the remainder before rounding so that missing `roundingMode` stays `ERR_PRECISION_LOSS`.
- **NPV and IRR:** `src/modules/money/valuation-internal.ts` scales cash flows for both. An IRR result must stay proven by the exact sign at both rounding boundaries; do not return an unproven Newton iterate.
- **Cron:** syntax belongs in `src/modules/date/cron/parser.ts`, day rules in `calendar.ts`, instants in `search.ts`. Get offsets only from `src/utils/zone.ts` and extend the minute-by-minute oracle in `src/__tests__/date/cron-search.test.ts` for each new rule.
- **CSV & UTF-8:** cell escaping has one owner, `escapeCsvCell` in `src/modules/security/csv.ts`; `src/modules/security/csv-stringify.ts` adds rows, headers, BOM accounting (`maxBytes` includes the 3-byte UTF-8 BOM, headers, delimiters, escaping, and newlines) and resource limits; UTF-8 byte counting lives in `src/utils/utf8.ts` (zero-allocation ASCII fast path + manual multi-byte/surrogate accounting).
- **All of them:** write computed module constants as literals or annotate pure calls with `/* @__PURE__ */`, because bundlers otherwise keep expressions such as `1n << 80n` or `new RegExp(...)` in unrelated root consumers. Add a mutant in `scripts/verify-mutations.mjs`, a workload with `since` in `scripts/benchmark-contract.mjs` and a line in `scripts/smoke-v140.mjs`.

## 3. Focused & Full Verification Commands

Run the narrowest domain check while iterating, then run full gates before reporting completion:

- **Focused domain Jest run:** `npx jest src/__tests__/money/ --no-coverage` (replace `money` with target domain folder)
- **Focused Bun run:** `bun test src/__tests__/async/`
- **Large money stress matrix:** `node scripts/stress-money.mjs --seed 134001 --cases 5000`
- **Core check gate:** `npm run check` (dual TS7/TS6 source + test typecheck, ESLint, module boundaries, agent guide verification, Jest with coverage thresholds, build, consumer types with `exactOptionalPropertyTypes` on/off, `api-surface.json` lock, `api-signatures.json` lock, Edge VM smoke)
- **Targeted mutation testing:** `npm run test:mutations`
- **Benchmark regression gate:** `npm run test:bench`, `npm run bench:ci`, and `npm run bench:csv` (3-way historical CSV/UTF-8 matrix)
- **Isolated memory profiling:** `npm run test:memory-bench` and `npm run bench:memory` (one isolated `--expose-gc` child process per workload; interpret RSS/heap deltas with documented limits rather than treating heapUsed delta as exact allocation count)
- **Competitive benchmarks (isolated private workspace `benchmarks/competitive/`, pinned comparator versions, informational only — never replaces internal regression gates or weakens validation):** install with `npm --prefix benchmarks/competitive ci`, then run `npm run test:competitive`, `npm run bench:competitive`, and `npm run bench:competitive:bundle`
- **Cross-runtime & distribution:** `npm run test:package`, `npm run test:bun`, `npm run test:deno`, `npm run test:tarball`, `npm run test:bundle`, `npm run test:docs`, `npm run test:site`
- **Supply-chain audits:** `npm run audit` (`--omit=dev`) and `npm run audit:dev` (`--include=dev --audit-level=high`)

## 4. Risk Tiers, Canonical Rules & Approval Boundaries

All canonical project invariants live in `.claude/rules/*.md` and apply equally to every agent:

- **Risk Tiers:** Tier 0 (read-only/Q&A: no edits, no version bump), Tier 1 (patch `1.x.y`: audit -> concise plan -> TDD fix -> verify -> zero-stale sync), Tier 2 (minor/major: formal `plans/vX.Y.Z/design.md` approved before editing code).
- **Hard invariants:** Zero runtime dependencies, `sideEffects: false`, readable unminified `dist/`, strict SemVer 2.0.0 (`1.x`), no silent precision loss, no `Number` money approximation, no ReDoS/prototype pollution, owner entity `Phan Hoàng Quốc Tú`.
- **Verification & honesty discipline:** a competitor benchmark never replaces internal regression checks; performance optimizations must never weaken validation, error codes, or Unicode/prototype safety; higher coverage percentages never substitute for behavioral assertions; unsupported runtime limitations (such as Node.js 20 uninterrupted dictionary-based `countWords`) must be documented honestly; public API snapshots (`api-surface.json`, `api-signatures.json`) require independent review rather than blind regeneration; publishing is a separate authorized step.
- **Actions requiring explicit maintainer permission:** `git commit`, `git push`, `git tag`, `git reset --hard`, `git clean -fd`, `npm publish`, `deno publish`, creating PRs/releases, modifying remote repository settings or secrets.

Read task-relevant rule files on demand:
- `.claude/rules/01-architecture.md`
- `.claude/rules/02-reliability-and-security.md`
- `.claude/rules/05-npm-package-and-bundle.md`
- `.claude/rules/06-verification.md`
- `.claude/rules/07-release-and-documentation.md`
- `.claude/rules/08-typescript-and-runtime.md`
- `.claude/rules/09-utility-function-contracts.md`
- `.claude/rules/10-exact-numeric-engine.md`
- `.claude/rules/11-growth-seo-and-attribution.md`

## 5. Multi-Agent Coordination & Handoff Protocol

When multiple agents (Codex, Claude Code, Antigravity) collaborate on a task:

- **Declare ownership:** Record the active file scope and status before editing, and inspect `git diff` / `git status` before every write.
- **Single-writer lock for shared artifacts:** Never let two agents concurrently modify `package.json` version fields, `package-lock.json`, `api-surface.json`, `api-signatures.json`, `CHANGELOG.md`, or generated `docs/` outputs. One designated integrator owns final synchronization (`npm run docs:sync`) and full-gate verification.
- **No cross-agent invocation or telemetry:** Do not spawn other external agent CLIs or add telemetry/tracking.
- **Handoff summary format:** Report `Modified files | Commands executed (PASS/FAIL/NOT RUN) | Open risks or remaining items | Exact next verification step`.

## 6. Patch verification

The four domain index files are public compatibility barrels. Read the feature files in the map first. Object internal owns safe property writes and key guards. Crypto internal owns byte conversion, encoding validation and Web Crypto access. Finance internal owns shared precision and ratio logic.

- Run `npm run test:financial` for 2,000 single-period, 22,000 multi-period and 4,032 compound cases. Jest also discovers all three during check.
- Run `npm run test:gates` and `npm run test:mutations`. Count only behavioral kills. Invalid builds, missing tests, infrastructure errors, timeouts and unknown outcomes block verification.
- Review `scripts/benchmark-contract.mjs` and `scripts/benchmark.mjs` together. MAD above 15% on either side or a failure triggers a pooled confirmation; rows that are still INCONCLUSIVE get at most two more rounds, a FAIL gets none. Persistent noise blocks as INCONCLUSIVE.
- Run `bash scripts/release.sh --verify-only` after installation and docs sync. Inspect status first, preserve unrelated edits and change active versions together once. Keep historical measurements immutable. See `.agents/acceptance.md` for runtime acceptance.
