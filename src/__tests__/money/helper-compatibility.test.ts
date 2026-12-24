import { amortizeLoan, compoundInterest, createMoneyHelper, netPresentValue } from "../../modules/money";
import type { ExtendedMoneyHelper, MoneyHelper } from "../../modules/money";

describe("createMoneyHelper financial functions", () => {
  const defaults = Object.freeze({ currency: "USD", roundingMode: "half-up" as const, locale: "en-US" });
  const money: ExtendedMoneyHelper = createMoneyHelper(defaults);
  const base = { currency: "USD", roundingMode: "half-up" as const };

  test("results equal the standalone functions, with and without overrides", () => {
    expect(money.compoundInterest("1000", "0.05", 2)).toEqual(compoundInterest("1000", "0.05", 2, base));
    expect(money.compoundInterest("1000", "0.05", 2, { compoundsPerYear: 12, currency: "JPY" }))
      .toEqual(compoundInterest("1000", "0.05", 2, { ...base, compoundsPerYear: 12, currency: "JPY" }));
    expect(money.amortizeLoan("1000", "0.06", 12)).toEqual(amortizeLoan("1000", "0.06", 12, base));
    expect(money.amortizeLoan("1000", "0.06", 12, { roundingMode: "down" })).toEqual(amortizeLoan("1000", "0.06", 12, { ...base, roundingMode: "down" }));
    expect(money.netPresentValue("0.25", ["0", "0.03125"])).toBe("0.03");
    expect(money.netPresentValue("0.25", ["0", "0.03125"], { roundingMode: "half-even" })).toBe("0.02");
    expect(money.netPresentValue("0.10", ["110"], { initialAtZero: false })).toBe(netPresentValue("0.10", ["110"], { ...base, initialAtZero: false }));
  });

  test("custom currencies apply their scale, defaults stay unchanged and the helper stays frozen", () => {
    const token = createMoneyHelper({ currency: "XTK", fractionDigits: 6 });
    expect(token.netPresentValue("0.01", ["1", "1"])).toBe("1.990099");
    expect(defaults).toEqual({ currency: "USD", roundingMode: "half-up", locale: "en-US" });
    expect(Object.isFrozen(money)).toBe(true);
  });

  test("the previous interface still accepts the helper and hand-written implementations", () => {
    const asPrevious: MoneyHelper = money;
    const added = ["compoundInterest", "amortizeLoan", "netPresentValue"];
    const previousShape = Object.fromEntries(Object.entries(money).filter(([key]) => !added.includes(key))) as unknown as MoneyHelper;
    const mock: MoneyHelper = { ...previousShape, add: () => "1.00" };
    expect(Object.keys(money).length - Object.keys(mock).length).toBe(3);
    expect([asPrevious.add("1", "2"), mock.add("1", "2")]).toEqual(["3.00", "1.00"]);
  });
});
