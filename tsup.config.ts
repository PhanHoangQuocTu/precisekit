import { defineConfig } from "tsup";

const subpathEntries = {
  money: "src/modules/money/index.ts",
  math: "src/modules/math/index.ts",
  locale: "src/modules/locale/index.ts",
  date: "src/entries/date.ts",
  timezone: "src/modules/timezone/index.ts",
  normalization: "src/entries/normalization.ts",
  security: "src/entries/security.ts",
  crypto: "src/modules/crypto/index.ts",
  async: "src/entries/async.ts",
  object: "src/modules/object/index.ts",
  array: "src/entries/array.ts",
  formatter: "src/modules/formatter/index.ts",
  text: "src/entries/text.ts",
  validator: "src/modules/validator/index.ts",
  errors: "src/entries/errors.ts",
  runtime: "src/modules/runtime/index.ts",
};

// Ship readable, unminified output: it keeps stack traces useful, lets consumers and registry
// scanners audit the code, and bundlers minify it anyway. The library has no runtime dependencies.
// Pass 1 keeps dist/index.* standalone for the playground bundle and direct ./dist/* consumers.
// Pass 2 builds curated subpath entrypoints with shared internal chunks under dist/subpaths/.
export default defineConfig([
  {
    entry: ["src/index.ts"],
    format: ["cjs", "esm"],
    dts: false,
    sourcemap: false,
    clean: false,
    minify: false,
    treeshake: true,
    splitting: false,
    target: "es2020",
    outDir: "dist",
    tsconfig: "./tsconfig.json",
  },
  {
    entry: subpathEntries,
    format: ["cjs", "esm"],
    dts: false,
    sourcemap: false,
    clean: false,
    minify: false,
    treeshake: true,
    splitting: true,
    target: "es2020",
    outDir: "dist/subpaths",
    tsconfig: "./tsconfig.json",
  },
]);
