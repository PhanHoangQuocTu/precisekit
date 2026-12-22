# Contributing to @fatdevcon/precisekit

Thanks for helping. PreciseKit is a published TypeScript utility library, so correctness, a stable public API and a small consumer bundle matter more than speed of change. Please read this page before opening a pull request, and follow the [Code of Conduct](CODE_OF_CONDUCT.md).

Security problems must not be reported in public issues: see [SECURITY.md](SECURITY.md).

## Development setup

- **Node.js 22.18 or newer** is needed to build and test the project, because the build toolchain (tsup 9) requires it. Use `nvm use` to match the Node.js 26 LTS version pinned for CI.
- The **published package** supports Node.js 20 and newer (`engines.node: ">=20.0.0"`), Bun, Deno, modern browsers and WinterCG/Edge runtimes. CI loads the built output on Node 20, 22, 24 and 26, Bun, Deno and Chromium.
- Use the npm version in `package.json` to match CI and run `npm ci` to install from the lockfile. Yarn and pnpm are development tools for testing package installation.
- [Bun](https://bun.sh) is optional, but needed for `npm run test:bun` and `npm run test:tarball`.

```bash
git clone https://github.com/PhanHoangQuocTu/precisekit.git
cd precisekit
npm ci
npm run check
```

## Project rules

- **Zero runtime dependencies.** Do not add one. `decimal.js` and `date-fns` are dev-only test oracles and must never reach the built output.
- Code is pure and platform-neutral by default: no import-time I/O, global or prototype mutation, or unconditional browser/Node globals.
- The public API is a contract. Keep names, overloads, return kinds, error codes and number/string formatting stable unless a breaking change was agreed with the maintainer.
- Keep tree-shaking intact: no side effects at module load and no dependency cascades between unrelated modules.
- Keep changes small and cohesive. Reuse existing primitives instead of adding new helpers or abstractions.

## Verification

Run the checks that match your change. Report anything you could not run.

| Command | When |
| --- | --- |
| `npm test -- --runInBand` | Any code change (start with the nearest test file) |
| `npm run check` | Always for code changes: typecheck, lint, Jest, build, consumer types, API surface lock and Edge VM smoke |
| `npm run docs:sync` | After a build, when docs, API data or public behavior changed. It must leave no diff in `docs`, `README.md`, `llms.txt` or `.github/repository-metadata.json` other than what you intend |
| `npm run test:package` | Exports, types, cross-entry `instanceof` or build changes |
| `npm run test:api-surface` | Verify SemVer public API contract against `api-surface.json` |
| `npm run test:edge` | Verify zero Node/DOM globals in a WinterCG/Edge VM |
| `npm run test:docs` | Documentation examples, API data and docs-sync transition |
| `npm run test:site` | Documentation site, 6 SEO guides, `llms.txt`, `context7.json`, `jsr.json` and playground consistency |
| `npm run test:bun` | Run the Bun runtime test suite |
| `npm run test:deno` | Verify built ESM root and 15 subpaths on Deno (when Deno is installed) |
| `npm run test:tarball` | Pack, install with npm, Yarn, pnpm and Bun, and check exports and types (needs Bun) |

## Adding a public function

1. Search for existing implementations, exports, types, docs and tests first.
2. Implement it in the owning module under `src/modules/<module>/`, with one clear responsibility. Keep helpers private unless they are genuinely public.
3. Export it from the module, and make sure it is reachable through `src/index.ts`. The root entry re-exports modules with `export * from "./modules/..."` blocks, so a new module needs its own block there.
4. Add tests under `src/__tests__/`, including edge cases (invalid input, boundaries, Unicode, time zones or precision limits where relevant).
5. Add an entry with an executable example to `docs/api-data.js` (or the data file it imports for newer groups) so the reference lists it.
6. Run `npm run check`, `npm run docs:sync`, `npm run test:package`, `npm run test:docs` and `npm run test:site`.

## Commits and pull requests

- Use [Conventional Commits](https://www.conventionalcommits.org/), for example `fix(money): round half to even correctly` or `docs: clarify locale parsing`. Dependency updates use `build(deps)`, `build(deps-dev)` and `ci(deps)`.
- Do **not** bump the package version, edit the version in `package-lock.json`, or add a release heading to `CHANGELOG.md` in a pull request unless the maintainer asks. Releases are prepared separately.
- Fill in the pull request template and list the verification commands you ran.

## Releases

Only the maintainer publishes. Releases are published by the `Publish` GitHub Actions workflow through npm trusted publishing, so each release carries npm provenance. `scripts/release.sh` runs the pre-flight checks and prints the tag and release commands.
