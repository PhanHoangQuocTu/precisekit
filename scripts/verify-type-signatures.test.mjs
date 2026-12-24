import assert from "node:assert/strict";
import test from "node:test";
import { compareSignatureMaps, extractNormalizedSignatures } from "./verify-type-signatures.mjs";

const BASELINE_DTS = `
/** Public options */
interface LoanOptions {
  readonly currency: string;
  roundingMode?: "half-even" | "half-up";
}
declare function computeLoan<T extends string | number>(principal: T, options?: LoanOptions): string;
declare function helper(x: number): number;
export { type LoanOptions, computeLoan, helper };
`;

test("equivalent internal refactor (comments, whitespace, reorder, internal alias) PASSES", () => {
  const refactoredDts = `
declare function helper(x: number): number;
declare function computeLoan$1<T extends string | number>(
  principal: T,
  options?: LoanOptions$2,
): string;
interface LoanOptions$2 {
  readonly currency: string;
  roundingMode?: "half-even" | "half-up";
}
export { helper, computeLoan$1 as computeLoan, type LoanOptions$2 as LoanOptions };
`;
  const baseline = { ".": extractNormalizedSignatures(BASELINE_DTS) };
  const actual = { ".": extractNormalizedSignatures(refactoredDts) };
  assert.deepEqual(compareSignatureMaps(actual, baseline), []);
});

test("negative: changing return type FAILS", () => {
  const mutated = BASELINE_DTS.replace("): string;", "): number;");
  const diffs = compareSignatureMaps(
    { ".": extractNormalizedSignatures(mutated) },
    { ".": extractNormalizedSignatures(BASELINE_DTS) },
  );
  assert.ok(diffs.length > 0, "Expected signature guard to detect return type change");
  assert.match(diffs[0], /CHANGED signature for "computeLoan"/);
});

test("negative: changing optional parameter to required FAILS", () => {
  const mutated = BASELINE_DTS.replace("options?: LoanOptions", "options: LoanOptions");
  const diffs = compareSignatureMaps(
    { ".": extractNormalizedSignatures(mutated) },
    { ".": extractNormalizedSignatures(BASELINE_DTS) },
  );
  assert.ok(diffs.length > 0, "Expected signature guard to detect optional -> required break");
  assert.match(diffs[0], /CHANGED signature for "computeLoan"/);
});

test("negative: removing a public export FAILS", () => {
  const mutated = BASELINE_DTS.replace(", helper", "");
  const diffs = compareSignatureMaps(
    { ".": extractNormalizedSignatures(mutated) },
    { ".": extractNormalizedSignatures(BASELINE_DTS) },
  );
  assert.ok(diffs.length > 0, "Expected signature guard to detect removed export");
  assert.match(diffs[0], /REMOVED export "helper"/);
});

test("negative: changing generic constraint FAILS", () => {
  const mutated = BASELINE_DTS.replace("<T extends string | number>", "<T extends string>");
  const diffs = compareSignatureMaps(
    { ".": extractNormalizedSignatures(mutated) },
    { ".": extractNormalizedSignatures(BASELINE_DTS) },
  );
  assert.ok(diffs.length > 0, "Expected signature guard to detect generic constraint change");
  assert.match(diffs[0], /CHANGED signature for "computeLoan"/);
});

test("negative: narrowing an interface (removing field or dropping readonly) FAILS", () => {
  const mutated = BASELINE_DTS.replace("readonly currency: string;", "currency: string;");
  const diffs = compareSignatureMaps(
    { ".": extractNormalizedSignatures(mutated) },
    { ".": extractNormalizedSignatures(BASELINE_DTS) },
  );
  assert.ok(diffs.length > 0, "Expected signature guard to detect interface narrowing");
  assert.match(diffs[0], /CHANGED signature for "LoanOptions"/);
});
