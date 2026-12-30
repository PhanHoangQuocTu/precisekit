# Security policy

## Supported versions

Security fixes are released for the latest minor version of `@fatdevcon/precisekit` (and the active `1.x` major line). Please upgrade before reporting an issue you found on an older release.

## Stability & data snapshot policy

- **SemVer 2.0.0:** Starting with `1.0.0`, public runtime exports, 16 curated subpaths, TypeScript declaration signatures, and `ERR_*` error codes follow strict semantic versioning and are locked by automated CI snapshots (`api-surface.json` and `api-signatures.json`).
- **Deprecations:** Any future deprecation is announced via `@deprecated` JSDoc and `CHANGELOG.md` for at least one minor release and is never removed before the next major version (`2.0.0`).
- **CLDR currency snapshot:** Active legal-tender currency lists are regenerated deterministically via `scripts/update-currencies.mjs` when Unicode CLDR updates; custom three-letter codes are supported explicitly without waiting for snapshot updates.

## Reporting a vulnerability

Please do not open a public issue for a security problem. Report it privately through GitHub:

1. Open the [Security tab](https://github.com/PhanHoangQuocTu/precisekit/security) of the repository.
2. Choose **Report a vulnerability** and describe what you found, how to reproduce it and the affected versions.

Please include a minimal reproduction without real secrets. Confirmed issues are addressed in a security release and credited in the changelog unless you prefer otherwise; response times are not guaranteed.

## Supply-chain posture

- **No runtime dependencies.** The published package declares no runtime dependencies.
- **Readable, unminified build output**, so the published files can be audited directly.
- **No install hooks.** Library runtime code does not use `eval`, perform network or file-system I/O, or spawn child processes. Caller-provided callbacks can have their own side effects; development and release tooling is separate.
- **Safe boundary & path helpers.** `setByPath`, `deleteByPath` and `unflattenObject` reject `__proto__`, `constructor` and `prototype` keys, `setByPath` caps sparse array growth at `10,000` empty slots per write (`ERR_OUT_OF_RANGE`, including `.length`), and `deepMerge` skips unsafe keys; `safeJsonParse` enforces configurable byte/depth limits and `protoPolicy`; `parseCsv` enforces `maxBytes`/`maxRows` limits and defines header properties via `Object.defineProperty`; `sanitizeFilename` strips ASCII control/Unicode bidi spoofing characters and neutralizes Windows reserved device names both before and after truncation (enforcing both 255 code points and 255 UTF-8 bytes by default); `isSafeRelativePath` rejects dot/space-only segments (`"."`, `".."`, `".. "`, `"..."`), does **not** URL-decode inputs, and does not inspect Windows reserved names or symlinks; `sanitizeUrlForLogging` redacts 34 common sensitive query keys by default (custom `sensitiveQueryKeys` replaces defaults; `key` and `state` are not redacted by default); `escapeCsvCell` / `formatCsvRow` / `stringifyCsv` neutralize spreadsheet formula injection by default; `verifyHmacSha256` compares Web Crypto HMAC tags via `constantTimeEqual` (UTF-16 code units for strings, bytes for `Uint8Array`; length may leak and JavaScript runtimes cannot guarantee strict hardware constant time); `serializeError` omits stack traces by default (`includeStack: false`) but keeps enumerable custom properties by default (`includeCustomProperties: true`), so pass `{ includeCustomProperties: false }` or pipe through `redactSensitiveFields` for logs and API responses.
- **JWT scope.** `verifyJwtHs256` accepts HS256 only, verifies the signature before parsing claims, and refuses `crit`, `b64` and key-carrying headers, duplicate keys, deep nesting and oversized tokens. Error messages never contain the secret or the token. HS256 relies on a shared secret, so every verifier can issue tokens; revocation, key storage and replay protection are the application's responsibility. `decodeJwt` authenticates nothing.
- **Encodings are not protection.** Base32, Base58, hex, ULID and UUIDv7 output is readable by anyone and IDs reveal their creation time. `isHexAddress` does not verify a checksum.
- **Release provenance & supply-chain scans.** Releases are published by the `Publish` GitHub Actions workflow (`.github/workflows/publish.yml`) using npm trusted publishing (OIDC, `publishConfig.provenance: true`, no long-lived npm token) with a Sigstore SLSA provenance attestation, and mirrored to JSR (`jsr:@fatdevcon/precisekit`) via OIDC. CI runs CodeQL (`codeql.yml`), GitHub Dependency Review (`dependency-review.yml`), production dependency audit (`npm audit --audit-level=low --omit=dev`), and full devDependency/lockfile audit (`npm audit --include=dev --audit-level=high`). Version 0.5.0 was published before trusted publishing was enabled and has no provenance attestation. Verify any installed release directly with `npm audit signatures` and on its npm package page rather than assuming attestation status.
- **Pinned CI.** GitHub Actions used by the workflows are pinned to full commit SHAs and updated through Dependabot; workflows run with read-only repository permissions by default.
- URL helpers validate redirects and redact logs within their documented contracts; they are not general sanitizers or SSRF protection. Redaction rejects unsupported structures rather than returning secret input on failure.

### Deployment limits

Use a runtime with Web Crypto and a random HS256 secret of at least 32 bytes
(strings are measured in UTF-8). Keep tokens out of logs. Internal key copies
are cleared after import, but JavaScript cannot guarantee complete erasure.
The JWT profile limits compact input to 65,536 bytes, JSON nesting to 32 and
members to 1,000. Bound incoming request sizes before decoding.
Spreadsheet import settings and later edits can undo CSV formula protection.
Treat address shape checks separately from ownership or network validation.
Automated checks and dependency scans provide limited evidence, not certification.
