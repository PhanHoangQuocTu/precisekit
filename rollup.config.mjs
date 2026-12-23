import { dts } from "rollup-plugin-dts";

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

// Keep declaration generation separate: tsup injects deprecated baseUrl.
export default [
  {
    input: "src/index.ts",
    output: [
      { file: "dist/index.d.ts", format: "es" },
      { file: "dist/index.d.mts", format: "es" },
    ],
    plugins: [dts({ tsconfig: "./tsconfig.json" })],
  },
  ...Object.entries(subpathEntries).map(([name, input]) => ({
    input,
    output: [
      { file: `dist/subpaths/${name}.d.ts`, format: "es" },
      { file: `dist/subpaths/${name}.d.mts`, format: "es" },
    ],
    plugins: [dts({ tsconfig: "./tsconfig.json" })],
  })),
];
