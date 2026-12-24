import { compoundInterest, getErrorCode } from "../../index";
import { oracleFormatMinor, oracleRoundFraction } from "../_helpers/money-oracle";

const modes = ["up", "down", "ceil", "floor", "half-up", "half-down", "half-even"] as const;

// Rates and years are exact decimal fractions. Include the original 672 USD inputs.
test("compound interest matches 4032 distinct BigInt ratios across three currency scales", () => {
  const seen = new Set<string>();
  const mismatches: string[] = [];
  for (const [currency, digits] of [["USD", 2], ["JPY", 0], ["KWD", 3]] as const) {
    for (const minor of [1n, 5n, 9n, 10n, 99n, 999n, 150n, 1234567n]) {
      const principal = oracleFormatMinor(minor, digits);
      for (const rate of ["0.001", "0.01", "0.09", "0.0999", "0.000000001", "0.1"]) {
        const a = BigInt(rate.slice(2));
        const b = 10n ** BigInt(rate.length - 2);
        for (const [years, m] of [["0.1", 10], ["0.5", 2], ["0.9", 10], ["0.99", 100]] as const) {
          const n = BigInt(years.slice(2)) * BigInt(m) / 10n ** BigInt(years.length - 2);
          const den = b * BigInt(m);
          const numerator = minor * (den + a) ** n;
          const denominator = den ** n;
          for (const roundingMode of modes) {
            const id = [currency, principal, rate, years, m, roundingMode].join("/");
            seen.add(id);
            const total = oracleRoundFraction(numerator, denominator, roundingMode);
            const actual = compoundInterest(principal, rate, years, { currency, compoundsPerYear: m, roundingMode });
            if (actual.principal !== principal || actual.total !== oracleFormatMinor(total, digits)
              || actual.interest !== oracleFormatMinor(total - minor, digits)) {
              mismatches.push(`${id} expected ${total} minor units, got ${JSON.stringify(actual)}`);
            }
          }
        }
      }
    }
  }
  expect(seen.size).toBe(4032);
  expect(mismatches).toEqual([]);
});

test("invalid compound frequencies and terms retain error codes", () => {
  for (const [compoundsPerYear, years, code] of [
    [Infinity, 1, "ERR_INVALID_ARG_TYPE"], [1.5, 1, "ERR_NOT_INTEGER"], [367, 1, "ERR_OUT_OF_RANGE"],
    [1, -1, "ERR_OUT_OF_RANGE"], [1, 10001, "ERR_OUT_OF_RANGE"], [2, "0.1", "ERR_NOT_INTEGER"],
  ] as const) {
    try {
      compoundInterest("1", "0.01", years, { currency: "USD", compoundsPerYear });
      throw new Error("Expected invalid period");
    } catch (error) {
      expect(getErrorCode(error)).toBe(code);
    }
  }
});
