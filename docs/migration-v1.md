# Migrating from `@fatdevcon/precisekit` 0.10.x to 1.0

`@fatdevcon/precisekit@1.0.0` freezes the public API surface, error codes, and 15 curated subpaths under strict [SemVer 2.0.0](https://semver.org/) for the entire `1.x` lifecycle.

Almost all `0.10.x` code works without changes. Only four intentional cleanups were made before locking `1.0`:

## 1. Removed deprecated `sleep` and `retry`

Deprecated since `v0.7.1` in favor of abort-aware `wait` and `withRetry`:

```ts
// Before (0.x)
import { sleep, retry } from "@fatdevcon/precisekit";
await sleep(250);
const data = await retry(() => fetchJson(url), {
  retries: 3,
  delayMs: 200,
  factor: 2,
  shouldRetry: (err) => !(err instanceof AuthError),
});

// After (1.0)
import { wait, withRetry, createBackoffDelay } from "@fatdevcon/precisekit/async";
await wait(250, { signal });
const data = await withRetry(() => fetchJson(url), {
  retryCount: 3,
  delay: createBackoffDelay({ baseMs: 200, factor: 2, maxMs: 10_000, jitter: "equal" }),
  shouldRetry: ({ error }) => !(error instanceof AuthError),
  signal,
});
```

## 2. Internalized low-level sort helpers (`merge`, `countingSortByDigit`, `heapify`)

These three legacy `v0.1` helpers did not validate inputs, and `heapify` mutated arrays in place. They are no longer exported publicly, making **100% of PreciseKit's public API immutable and input-validated**.

- Use `mergeSort`, `heapSort`, `radixSort`, or `sort` instead.

## 3. Minimum Node.js runtime raised to Node.js 20 LTS

- `engines.node` is now `>=20.0.0` (Node.js 18 reached end-of-life in April 2025).
- Node 20+ guarantees native `Intl.NumberFormat v3` exact decimal-string formatting, `Intl.Segmenter`, `structuredClone`, and `AbortSignal.timeout`.
- Bun, Deno, modern browsers, and WinterCG/Edge runtimes remain supported.

## 4. `KeySelector<T>` returns `unknown` instead of `any`

- `export type KeySelector<T> = (item: T) => unknown;` removes the last `any` from public collection types.
- `sortBy` now orders extracted keys via `defaultCompare`, rejecting `NaN` keys with `ERR_INVALID_NUMBER` consistently with `sort` and `quickSort`.

## Tip: Error matching across root and subpath imports

- Prefer `hasErrorCode(error, code)` (or native `error instanceof TypeError` / `RangeError`) rather than `instanceof NumericTypeError` / `NumericRangeError` if your application mixes root (`@fatdevcon/precisekit`) and subpath (`@fatdevcon/precisekit/*`) imports, as the standalone root bundle and shared subpath chunks carry separate subclass constructors.
