# PreciseKit Competitive Benchmark Suite (Private / Isolated)

Reproducible, independently reviewable performance and consumer-bundle comparison between **PreciseKit** and pinned versions of **Lodash** (`4.18.1`), **lodash-es** (`4.18.1`), **es-toolkit** (`1.54.0`), and **Remeda** (`2.62.4`).

> This workspace is `"private": true` and completely isolated from the published `@fatdevcon/precisekit` package. Comparator packages never enter root `package.json`, `dist/`, or the npm tarball.

## Setup & Reproduction

```bash
# 1. Build PreciseKit at repo root
npm run build

# 2. Install pinned benchmark-only dependencies inside this isolated workspace
cd benchmarks/competitive && npm ci && cd ../..

# 3. Verify semantic equivalence & negative controls
npm run test:competitive

# 4. Run performance comparison (9 rotated samples, median + MAD + p90)
npm run bench:competitive

# 5. Run browser ESM minified consumer bundle comparison (esbuild 0.28.2, es2022)
npm run bench:competitive:bundle
```

## Pinned Comparator Versions

| Package | Pinned Version | Role |
| --- | --- | --- |
| `lodash` | `4.18.1` | CommonJS root & per-function baseline |
| `lodash-es` | `4.18.1` | ESM named-import baseline |
| `es-toolkit` | `1.54.0` | Modern lightweight TS utility baseline |
| `remeda` | `2.62.4` | Modern functional TS utility baseline |
| `esbuild` | `0.28.2` | Browser ESM `es2022` bundler |

## Documented Semantic Differences

- **`chunk`:** PreciseKit throws `RangeError` (`ERR_OUT_OF_RANGE`) for `size < 1` and `TypeError` (`ERR_NOT_INTEGER`) for non-integers; Lodash returns `[]`. Benchmarks compare only valid positive integer chunk sizes.
- **`groupBy`:** PreciseKit returns a **null-prototype object** (`Object.create(null)`) to prevent prototype pollution (`__proto__`, `constructor`); Lodash, `es-toolkit`, and Remeda return standard `Object.prototype` objects.
- **`camelCase`:** PreciseKit preserves Unicode diacritics (e.g., `"Crème brûlée déjà vu"` → `"crèmeBrûléeDéjàVu"`), whereas Lodash and `es-toolkit` strip accents. The Unicode fixture is intentionally classified as `NON_EQUIVALENT` and is never ranked.
- **`deepClone`:** PreciseKit delegates to `structuredClone` (handles cycles, `Date`, `Map`, `Set`, `BigInt`, rejects functions) and wraps stack exhaustion with `ERR_OUT_OF_RANGE`.

## Interpretation & Limitations

- Results are **informational only** and never block PreciseKit releases when a third-party library is faster.
- Small microbenchmark deltas within MAD noise are comparable rather than statistically superior.
- Libraries have different validation, error-code, Unicode, and security contracts; bundle sizes reflect those contracts and should not be compared without accounting for runtime validation guarantees.
