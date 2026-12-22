# PreciseKit v1.0.0-rc.1 — Design Specification (API Freeze & Release Candidate)

## 1. Intent & Scope

`v1.0.0-rc.1` freezes the public contract of `@fatdevcon/precisekit` ahead of the stable `v1.0.0` release. It executes the final Clean 1.0 surface cleanup, enables prerelease publishing (`--tag next`) without affecting `@latest`, adds automated post-1.0 SemVer protection gates, and documents the `1.x` stability policy and `0.10.x → 1.0` migration path.

### Four Pillars
1. **Clean 1.0 API & Runtime Surface:**
   - Remove `@deprecated` `sleep`, `retry`, and `RetryOptions` (superseded by `wait`, `withRetry`, and `createBackoffDelay`).
   - Stop exporting the 3 unvalidated internal sort helpers (`merge`, `countingSortByDigit`, `heapify`) from root (keeping `merge`/`heapify` internal in `algorithms/helpers.ts`; removing dead `countingSortByDigit`). Every public API is now immutable and input-validated.
   - Change `KeySelector<T>` from `(item: T) => any` to `(item: T) => unknown` and align `sortBy` on `defaultCompare` (rejecting `NaN` keys with `ERR_INVALID_NUMBER`).
   - Raise `engines.node` from `>=18.0.0` to `>=20.0.0` and update CI Node compatibility matrix to `[20, 22, 24, 26]`.
2. **SemVer `1.x` & Prerelease (`--tag next`) Release Pipeline:**
   - Update `scripts/verify-package.mjs` SemVer assertion from `/^0\.\d+\.\d+/` to `/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/`.
   - Upgrade `.github/workflows/publish.yml` so GitHub prereleases (version containing `-`) publish to npm dist-tag `next`, while stable releases (no `-`) publish to `latest` — refusing mismatched combinations.
   - Update `scripts/release.sh` to emit `--prerelease` automatically for prerelease versions.
3. **Post-1.0 SemVer Armor & Runtime Verification:**
   - `api-surface.json` + `scripts/verify-api-surface.mjs` (`npm run test:api-surface`): snapshots root runtime exports (`287`), all 15 subpaths, all `PreciseKitErrorCode` literals, and all exported TypeScript types/interfaces; wired into `check`, `prepublishOnly`, `ci.yml`, and `publish.yml`.
   - `scripts/verify-edge.mjs` (`npm run test:edge`): runs the bundled ESM output inside an isolated WinterCG/Edge-like VM realm with zero Node/DOM/Bun/Deno globals; wired into `check`, `prepublishOnly`, `ci.yml`, and `publish.yml`.
   - `scripts/benchmark-baseline.json`: reproducible `v1.0.0-rc.1` baseline generated via `scripts/benchmark.mjs --json`.
4. **1.0 Documentation & Migration:**
   - `docs/migration-v1.md` (`0.10.x → 1.0` migration guide).
   - Stability & SemVer 2.0.0 policy in `README.md` and `SECURITY.md`.
   - Real-world multi-subpath Cookbooks in `README.md`.
   - Synced `docs/api-data.js` signatures and FAQ (`Node.js 20+`).

## 2. Release Promotion Path

- Publish `v1.0.0-rc.1` as a GitHub pre-release → npm dist-tag **`next`** (`npm install @fatdevcon/precisekit@next`), keeping `latest` on `0.10.0`.
- After RC validation, promote to `v1.0.0` on `latest` with zero API surface changes (`api-surface.json` unchanged).
