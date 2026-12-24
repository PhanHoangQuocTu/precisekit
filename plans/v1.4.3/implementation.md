# Patch verification tracker

Baseline c579f9929b0b637b094bcf80c1058b9b8109529f. Reproduce, test boundaries,
bound work without changing declarations, compare builds and verify packaged consumers.

| ID | Priority | Observation and choice | Evidence and residual risk | Status |
|---|---|---|---|---|
| PK143-001 | P1 | money/units.ts counted punctuation. Separate raw and coefficient bounds and check converted output. Cache only the 79 scale factors after a measured conversion warning. | Three failures in four signed scale probes. Seed 143 plus existing decimal.js checks. Oversize conversions now throw. | VERIFIED |
| PK143-002 | P2 | date/cron/search.ts materialized full transition days. Bound the UTC prefix by extreme offsets instead of assuming a one-hour fold. | cron-transition.test.ts scans 601 UTC minutes per zone. Historic offset probes retain their existing assumptions. | VERIFIED |
| PK143-003 | P2 | utils/segmenter.ts needed additional separators on Node 20. Avoid arbitrary dictionary cuts. | word-limits.test.ts compares native segmentation. Unbroken dictionary text remains runtime limited. | INCONCLUSIVE |
| PK143-004 | P2 | Factory mocks require finance methods since 1.4.0. Keep signatures and test narrow injection. | scripts/types/consumer.mts and helper-compatibility.test.ts. No runtime change. | VERIFIED |
| PK143-005 | P2 | crypto/internal.ts duplicated byte copying. Share logic without changing ownership or minification. | measure-bundle.mjs and secret-copies.test.ts. Cron and token validation cost bytes. | VERIFIED |
| PK143-006 | P2 | Targeted cases missed upper bounds and folds. Extend verify-mutations.mjs instead of adding scheduled jobs. | Original positive controls and isolated workers. No production impact. | VERIFIED |
| PK143-007 | P3 | Node 20 Intl rejects numeric zones. Compare shifted UTC on that capability path. | timezone/numeric-offset-zones.test.ts. Zone names still depend on ICU. | VERIFIED |
| PK143-008 | P2 | Defensive assurance, no new algorithm. Review ownership and limits. | SECURITY.md and crypto tests. No certification. | VERIFIED |
| PK143-009 | P2 | Boundary coverage. Reuse valuation and CSV oracles, extend encodings and signed scaling. | Seed 58 Base58, 140013 NPV, 140014 IRR, 140017 CSV. Bounded samples only. | VERIFIED |
| PK143-010 | P2 | Throughput alone misses retained memory. Add benchmark-memory scripts and process control. | Five batches of three calls after two warmups. GC and process peaks are noisy. Informational only. | VERIFIED |

## Inclusive limits and failure paths

Unless stated otherwise, an integer outside its permitted range fails with
ERR_OUT_OF_RANGE and a noninteger with ERR_NOT_INTEGER. Consult the named
module for option defaults, type checks and validation order.

| Module | Inputs checked before processing | Output or intermediate limit |
|---|---|---|
| money/units | scales 0–78 before input, 1–1024 coefficient digits, 1040 decimal characters or 1025 signed integer characters | absolute units below 10^1024, nonzero loss requires rounding or ERR_PRECISION_LOSS |
| utils/decimal | nonzero leading exponent −300000 to 300000 after parsing | overflow and underflow rejected by numeric conversion |
| money/finance-internal, compound-interest, amortization | rate scale 2000, total periods up to 10000, months 1–1200 (nonfinite or nonnumeric months use ERR_INVALID_ARG_TYPE) | rational bit budget 262144 |
| money/valuation and irr | 1–10000 NPV flows, 2–1200 IRR flows, decimals 0–18, iterations 1–1000 | 1000 digits per side, NPV growth 16384 bits |
| crypto/jwt and jwt-json | secret at least 32 bytes, token maxBytes 1–65536 (default 16384) | depth 32, members 1000, malformed verification input gives invalid result |
| crypto/internal, base58 | configured decoded bytes 1–67108864, Base58 1–4096 | encoded length preflight and decoded size checks |
| date/cron/parser and search | 1024 characters, 256 list items, count 1–10000 | shared maxYears 1–100, insufficient matches throw |
| security/csv and csv-stringify | default 100000 rows, 1048576 UTF-8 bytes | writer defaults 1024 columns and 1000000 cells, configurable |
| object/clone-merge | no universal numeric recursion ceiling | stack exhaustion mapped to range error |
| function/concurrency-limiter, stream-map, stream-batch | positive concurrency or batch size, limiter requires safe integer | stream pending plus buffered items bounded by concurrency, caller controls queued limiter submissions |
