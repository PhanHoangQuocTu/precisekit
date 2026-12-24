import { compoundInterest, createMoneyHelper } from "../../index";
import { Decimal, MAX_EXPONENT } from "../../utils/decimal";
import { MAX_PRECISION } from "../../utils/numeric";
import { decimalToMinorUnits, gcdBigInt } from "../../modules/money/core";
import { bigIntBitLength, evaluateWithAdaptivePrecision } from "../../modules/money/finance-internal";

test("ambiguous precision doubles to the cap, then uses only a valid exact fallback", () => {
  for (const input of [undefined, "1", "0.99999999999999999", "1.5", "1e10000"]) {
    const attempts: number[] = [];
    const evaluate = (work: number) => {
      attempts.push(work);
      return input === undefined ? undefined : new Decimal(input);
    };
    const run = (fallback: () => bigint | undefined) =>
      evaluateWithAdaptivePrecision(6000, 0, "half-even", evaluate, fallback, "ambiguous result");
    expect(run(() => 0n)).toBe(0n);
    expect(attempts).toEqual([6000, MAX_PRECISION]);
    expect(() => run(() => undefined)).toThrow(expect.objectContaining({ code: "ERR_PRECISION_LOSS" }));
  }
});

test("internal exact scaling covers digit shifts, signed GCD, zero and overflow", () => {
  expect(bigIntBitLength(0n)).toBe(0);
  expect(gcdBigInt(-24n, -18n)).toBe(6n);
  for (const [input, minor] of [["0", 0n], ["1.2", 120n], ["1e20", 10n ** 22n], ["1.125", 112n], ["1e-30", 0n]] as const) {
    expect(decimalToMinorUnits(new Decimal(input), 2, "half-even")).toBe(minor);
  }
  expect(() => decimalToMinorUnits(new Decimal("1e" + MAX_EXPONENT), 2, "up"))
    .toThrow(expect.objectContaining({ code: "ERR_OVERFLOW" }));
});

test("helper overrides respect scale and tie policy without mutating defaults", () => {
  const helper = createMoneyHelper({ currency: "USD" });
  expect(helper.max(["-1", "0", "0.01"], {})).toBe("0.01");
  expect(helper.toMinorUnits("1.005", { fractionDigits: 2, roundingMode: "half-up" })).toBe(101n);
  expect(() => helper.toMinorUnits("1.005")).toThrow(/provide roundingMode/);
  expect(helper.format("1", { locale: "en-US" })).toContain("1.00");
  expect(() => compoundInterest("1", "0", 1, Object.create(null))).toThrow(TypeError);
});
