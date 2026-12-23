# npm package integrity, real tree-shaking and bundle weight

Treat the **installed consumer experience** as the product. Raw output bytes, tarball bytes, minified+gzip bytes and browser-consumer bundle bytes are different metrics.

## Actual build topology (reconfirm locally)

- `tsup.config.ts`: two-pass ES2020 ESM + CommonJS build, `minify: false`, `treeshake: true` by deliberate design. Pass 1 builds standalone `dist/index.{mjs,js}` (`splitting: false`) for the playground bundle and `./dist/*` consumers; Pass 2 builds the 16 curated domain subpath entrypoints under `dist/subpaths/` (`splitting: true` with shared internal chunks), followed by `scripts/clean-subpath-imports.mjs` to guarantee zero esbuild/bundler warnings. Avoid changing these simply because a generic bundling guide says so.
- `rollup.config.mjs` generates `dist/index.d.{ts,mts}` and `dist/subpaths/<name>.d.{ts,mts}` for all 16 subpaths; inspect actual emissions before declaring success.
- `package.json` exposes the root `.`, 16 curated domain subpaths (`./money`, `./math`, `./locale`, `./date`, `./timezone`, `./normalization`, `./security`, `./crypto`, `./async`, `./object`, `./array`, `./formatter`, `./text`, `./validator`, `./errors`, `./runtime`), `./package.json`, and `./dist/*`; preserve published package paths unless compatibility migration is approved.
- The package enforces **zero runtime dependencies** and `sideEffects: false` as product invariants, not decoration. Dev-only `decimal.js`/`date-fns` must not leak into built JS or installation dependencies.

## Tree-shaking and performance

- Avoid import-time computation, mutation, environment reads, Node polyfills, optional feature eager imports, cycles and heavyweight shared barrel patterns.
- Adding a public function must not force unrelated large Intl datasets, numeric algorithms or date implementations into a consumer bundle when tree-shaking should remove them.
- Preserve readable, auditable non-minified distribution unless there is explicit agreement to change it; consumers can minify downstream. Never equate enabling tsup `minify` with verified application-size improvement.
- Compare consumer bundle impact using `npm run test:bundle` (`scripts/measure-bundle.mjs`, persisted to `docs/bundle-data.json`), which measures full-root, selected named imports and all 16 curated subpaths (raw/minified, gzip, Brotli) with esbuild; record numbers only when actually measured.
- If baseline or tooling is missing, say *not measured*; do not install a benchmark suite, make up a budget or promise zero bundle growth.
- Optimize algorithms only where a correctness-preserving change has measured payoff; test worst cases and memory for large BigInt/decimal input when relevant.

## Package inspection and exports

- Verify `exports`, `main`, `module`, `types`, `files`, `sideEffects`, `engines` and built filenames as a consistent unit.
- Exercise **both** ESM `import` and CJS `require` where supported, and TS `.mts`/`.cts` consumers for declaration correctness.
- Check `npm pack --dry-run --json` for unintended test, CI, coverage, secrets, source maps, `node_modules`, generated docs or agent files. Keep `LICENSE`, `THIRD_PARTY_NOTICES.md`, `CHANGELOG.md`, `SECURITY.md`, `README.md`, and `llms.txt` in the tarball; `jsr.json` and `context7.json` stay in the repo root and are intentionally excluded from the npm tarball.
- `npm run test:tarball` verifies installing packed output across npm, Yarn, pnpm and Bun plus strict TypeScript `.mts`/`.cts` consumer fixtures (requires Bun). If Bun is absent, report the exact missing prerequisite instead of treating it as passing.
- `npm pack` may invoke lifecycle hooks; use `--dry-run` for inspection and consider `prepack` (`npm run build`) and generated file churn before proceeding.
- Avoid adding runtime or peer dependencies. If absolutely required, discuss cost, security/maintenance, compatibility, licensing and tree-shaking with the maintainer first.

## Release gate

For changes affecting entry points, types, dependency graph, exports or build: run `npm run check` (includes `test:types`, `test:api-surface`, `test:edge`), `npm run test:package`, `npm run test:bundle`, packed-content validation and targeted consumer smoke tests; add `npm run test:bun`, `npm run test:deno` (when Deno is installed) and `npm run test:tarball` for release readiness when prerequisites are installed. Document actual results and deltas.
