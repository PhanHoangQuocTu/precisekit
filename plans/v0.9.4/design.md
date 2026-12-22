# PreciseKit v0.9.4 — Design Specification

## 1. Intent & Scope

`v0.9.4` is a backward-compatible patch hardening and consistency release preparing `@fatdevcon/precisekit` for `v0.10.0` and the `v1.0.0` stability freeze. It introduces **no new runtime exports**, **no new subpaths**, and **no runtime dependencies**, focusing on five cohesive pillars:

1. **Correctness bugfixes:**
   - Fix `endOfDayInTimeZone` for historical years `0000–0099` (`utcMsFromParts` instead of `Date.UTC`) and upper-bound `9999-12-31`, plus fix `extractZonedParts` proleptic Gregorian era handling (`en-US-u-ca-gregory-nu-latn` with `era: "short"`) so year `0000` (1 BC) maps accurately to `year: 0`.
   - Fix `sumBy` single-element validation and canonicalization (no longer bypassing `summary`/`toDecimalString` for 1-element arrays) and add a type-sound `number`-selector overload.
   - Remove the dead ternary branch in `deepMerge` and guard against circular plain-object references with `ERR_INVALID_ARG_VALUE` while allowing shared non-circular DAG references.
   - Align `minMoney` and `maxMoney` sparse-slot rejection with `sumMoney` (`ERR_INVALID_ARG_TYPE`).
2. **Consistent `options` boundary validation & diagnostics:**
   - Validate `options` as an object (`ERR_INVALID_ARG_TYPE`, `argument: "options"`) across `date`, `business`, `formatter`, `math`, and `function` helpers so JS callers passing `null`, arrays, or primitives never hit uncoded raw V8 `TypeError` crashes.
   - Keep `isUrl` strictly non-throwing for malformed `options` without importing `utils/*` (preserving `./validator`'s ~0.5 kB Brotli footprint).
   - Align `formatter/cleaning.ts` `assertText` messages with `received <value>` diagnostics.
3. **Readonly parameter widening:**
   - Widen non-mutating array and key parameters from `T[]`/`K[]` to `readonly T[]`/`readonly K[]` across `array`, `object` (`pick`/`omit`), `math/aggregate`, and `algorithms` (keeping mutating `heapify` as `T[]`, and using `<T, A extends readonly T[]>` in `filterBy`/`findIndexes` for callback contravariance safety).
4. **Documentation truthfulness & config hygiene:**
   - Fix the `README.md` subpath table (`formatDate` belongs to `./formatter`, not `./date`) and enforce README subpath-table parity automatically inside `scripts/verify-docs.mjs`.
   - Remove unused `"jsx": "react-jsx"` and `"paths": { "@/*": ["./src/*"] }` from `tsconfig.json`, replacing the 6 legacy `@/types` imports with relative `import type` paths.
5. **Coverage, Bun parity & type contracts:**
   - Add `src/__tests__/v094-hardening.test.ts`, make `src/__tests__/safe-conversion.test.ts` runtime-neutral for `test:bun`, expand ESM/CJS consumer type tests, and cover remaining edge branches across `runtime`, `formatter/currency`, `function/concurrent`, `utils/random`, and `utils/decimal`.

## 2. Verification Gate

- `npm run check` (`tsc` 7 + `tsc` 6 + ESLint + Jest + `tsup` + Rollup DTS + `test:types`)
- `npm run docs:sync`
- `npm run test:package`, `npm run test:browser`, `npm run test:docs`, `npm run test:site`
- `npm run test:bun`, `npm run test:tarball`, `npm audit --audit-level=low --omit=dev`
