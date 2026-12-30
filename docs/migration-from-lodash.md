# Migrating Selected Lodash Utilities to PreciseKit

This guide helps TypeScript and JavaScript teams migrate **selected, directly comparable utilities** from `lodash` or `lodash-es` to `@fatdevcon/precisekit`.

> **Scope warning:** PreciseKit is **not** a drop-in replacement for the entire Lodash API. Migrate individual utilities only after verifying the semantic differences documented below. Retain `lodash` (or another specialized library) if your code depends on Lodash-specific coercions, iteratee shorthands (`"a.b"` / `{ active: true }`), lazy chaining (`_.chain`), or accent-stripping string casing.

## 1. Install & Prefer Curated Subpaths

```sh
npm install @fatdevcon/precisekit
```

Both root imports and curated domain subpaths are tree-shakeable (`sideEffects: false`, zero runtime dependencies):

```ts
// Root named imports
import { chunk, groupBy, unique, camelCase, deepClone, deepEqual } from "@fatdevcon/precisekit";

// Curated domain subpaths (recommended for Edge/browser bundles)
import { chunk, groupBy, unique } from "@fatdevcon/precisekit/array";
import { camelCase } from "@fatdevcon/precisekit/text";
import { deepClone, deepEqual, getByPath, setByPath, hasByPath } from "@fatdevcon/precisekit/object";
```

## 2. Function Mapping

| Lodash | PreciseKit | Subpath | Compatibility notes |
| --- | --- | --- | --- |
| `_.chunk(arr, size)` | `chunk(arr, size)` | `./array` | `size` is required and must be a positive integer (`>= 1`); invalid sizes throw instead of returning `[]`. |
| `_.groupBy(arr, fn)` | `groupBy(arr, fn)` | `./array` | Requires a callback function (no string property shorthand). Returns a **null-prototype** object (`Object.create(null)`). |
| `_.uniq(arr)` | `unique(arr)` | `./array` | SameValueZero deduplication preserving first-seen order. Optional `keySelector` callback replaces `_.uniqBy`. |
| `_.cloneDeep(val)` | `deepClone(val)` | `./object` | Delegates to `structuredClone` (preserves `Date`, `Map`, `Set`, `BigInt`, circular refs; throws on functions/symbols; maps stack overflow to `ERR_OUT_OF_RANGE`). |
| `_.isEqual(a, b)` | `deepEqual(a, b)` | `./object` | SameValueZero equality for primitives, arrays/typed arrays (elements only; ignores extra properties like `match().index`), plain objects, own enumerable string & symbol keys, `Date`, `RegExp` (ignores non-enumerable `lastIndex`), `Error` (`name`, `message`, `cause`, `errors`, own keys; ignores `stack`), `ArrayBuffer`/`SharedArrayBuffer`/`DataView`, boxed primitives, `URL`/`URLSearchParams`, subclasses of `Date`/`RegExp`/`Map`/`Set`/boxed primitives (including extra own enumerable fields), bounded structural `Map`/`Set` object matching (5,000,000-step cap, throwing `ERR_OUT_OF_RANGE`), and cycles; opaque platform objects (`Headers`, `Blob`, `FormData`, `Promise`, `WeakMap`, `WeakSet`) compare by reference only. |
| `_.camelCase(str)` | `camelCase(str)` | `./text` | Preserves Unicode diacritics (e.g. `"Crème brûlée déjà vu"` → `"crèmeBrûléeDéjàVu"`) instead of stripping accents. Rejects non-strings with `ERR_INVALID_ARG_TYPE`. |
| `_.get(obj, path, def)` | `getByPath(obj, path, def)` | `./object` | Own properties only; never traverses prototype chain (`__proto__`, `toString`). |
| `_.set(obj, path, val)` | `setByPath(obj, path, val)` | `./object` | **Immutable** (returns a new object instead of mutating `obj`). Rejects `__proto__`, `constructor`, and `prototype` keys with `ERR_UNSAFE_KEY` and caps sparse array growth at `10,000` empty slots per write (`ERR_OUT_OF_RANGE`, including `.length`). |
| `_.has(obj, path)` | `hasByPath(obj, path)` | `./object` | Checks own properties without invoking getters; returns `false` for inherited properties and array holes. |

## 3. Key Semantic Differences to Review Before Migrating

### Strict input validation & typed error codes

Lodash frequently coerces invalid inputs (`_.chunk(null, 2)` → `[]`, `_.chunk([1, 2], 0)` → `[]`). PreciseKit validates arguments strictly and throws standard `TypeError` / `RangeError` instances carrying stable `ERR_*` codes:

```ts
import { chunk } from "@fatdevcon/precisekit/array";
import { hasErrorCode } from "@fatdevcon/precisekit/errors";

try {
  chunk([1, 2, 3], 0);
} catch (error) {
  hasErrorCode(error, "ERR_OUT_OF_RANGE"); // true
}
```

### Null-prototype `groupBy` results

`groupBy` returns `Object.create(null)` so untrusted keys such as `"__proto__"` or `"constructor"` are stored as plain data keys without prototype pollution. Avoid calling `grouped.hasOwnProperty(...)` directly on the returned object; use `Object.prototype.hasOwnProperty.call(grouped, key)` or `Object.hasOwn(grouped, key)`.

```ts
import { groupBy } from "@fatdevcon/precisekit/array";

const byTag = groupBy(["__proto__", "safe", "__proto__"], (tag) => tag);
Object.getPrototypeOf(byTag); // null
byTag["__proto__"]; // ["__proto__", "__proto__"]
```

### Unicode diacritic preservation in `camelCase`

```ts
import { camelCase } from "@fatdevcon/precisekit/text";

camelCase("hello_world_test");      // "helloWorldTest" (matches Lodash on ASCII)
camelCase("HTTPServerResponse");    // "httpServerResponse"
camelCase("Crème brûlée déjà vu");  // "crèmeBrûléeDéjàVu" (Lodash strips accents -> "cremeBruleeDejaVu")
```

If you specifically need ASCII transliteration, compose `camelCase(removeDiacritics(text))`.

### Immutable, prototype-safe path updates

Unlike `_.set`, `setByPath` never mutates caller state:

```ts
import { getByPath, hasByPath, setByPath } from "@fatdevcon/precisekit/object";

const original = { user: { name: "An" } };
const updated = setByPath(original, "user.role", "admin");
getByPath(original, "user.role"); // undefined (unchanged)
getByPath(updated, "user.role");  // "admin"
hasByPath(updated, "toString");   // false (inherited property ignored)
```

### `deepClone` with `structuredClone`

`deepClone` relies on the standard runtime `structuredClone`:
- Preserves `Date`, `Map`, `Set`, `BigInt`, `Uint8Array`, `NaN`, `undefined`, and circular references.
- Throws `DataCloneError` when cloning functions or symbols (unlike `_.cloneDeep`, which copies function references or empty objects).
- Maps call-stack exhaustion on deeply nested graphs to `RangeError` with `ERR_OUT_OF_RANGE`.

## 4. TypeScript & Bundle Size

- Strict TypeScript signatures accept `readonly` arrays (`readonly T[]`) and preserve exact generic element inference without `any`.
- Browser ESM minified Brotli size for the combined 6-function consumer (`chunk`, `groupBy`, `unique`, `camelCase`, `deepClone`, `deepEqual`, measured with `esbuild 0.28.2`, `target: "es2022"`):
  - `@fatdevcon/precisekit` (root or subpaths): **~2.9 kB Brotli**
  - `lodash-es@4.18.1`: **~9.9 kB Brotli**
  - `lodash@4.18.1` (per-function imports): **~12.5 kB Brotli**
  - `lodash@4.18.1` (root import): **~23.9 kB Brotli**

## 5. When to Keep Lodash

Keep `lodash` / `lodash-es` (or migrate selectively) if your codebase relies on:
- String/object iteratee shorthands (`_.groupBy(users, "role")`, `_.filter(users, { active: true })`).
- Silent coercion of `null` / `undefined` inputs to empty collections.
- `_.cloneDeep` on objects containing class methods/functions or custom `_.cloneDeepWith` customizers.
- `_.mergeWith` custom merge strategies or `_.isEqualWith` custom comparators.
