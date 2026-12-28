import { amortizeLoan, compoundInterest } from "../../index";
import { codeOf } from "../_helpers/code";

describe("v1.4.7: high-budget exact rational fallback in compoundInterest & amortizeLoan", () => {
  test("compoundInterest invokes exact high-budget rational fallback on sub-epsilon boundary", () => {
    // r = 1e-25, compoundsPerYear = 1, years = 400:
    // bigIntBitLength(10^25 + 1) * 400 = 88 * 400 = 35,200 (> FAST 32,768 and <= MAX 262,144).
    // P * (1 + 1e-25)^400 = 10^25 + 400 + 79,800 * 1e-25 + ... has fractional cents ~7.98e-19 < 1e-15,
    // so adaptive decimal precision defers to exact rational evaluation at MAX_RATIONAL_BIT_BUDGET.
    const principal = "1" + "0".repeat(25);
    const up = compoundInterest(principal, "1e-25", 400, {
      currency: "USD",
      compoundsPerYear: 1,
      roundingMode: "up",
    });
    const halfEven = compoundInterest(principal, "1e-25", 400, {
      currency: "USD",
      compoundsPerYear: 1,
      roundingMode: "half-even",
    });
    const down = compoundInterest(principal, "1e-25", 400, {
      currency: "USD",
      compoundsPerYear: 1,
      roundingMode: "down",
    });

    expect(up.total).toBe("10000000000000000000000400.01");
    expect(up.interest).toBe("400.01");
    expect(halfEven.total).toBe("10000000000000000000000400.00");
    expect(halfEven.interest).toBe("400.00");
    expect(down.total).toBe("10000000000000000000000400.00");
  });

  test("amortizeLoan invokes exact high-budget rational fallback on sub-epsilon midpoint boundary", () => {
    // annualRate = 1.2e-24 => monthly rate = 1e-25, months = 400 (35,200 bits: between FAST and MAX).
    // P = 4e25 => P/400 = 1e23; first-order interest shift = 4e25 * 1e-25 * 401/800 = 2.005,
    // plus tiny positive higher-order terms => strictly above 1e23 + 2.005, so half-even rounds to .01.
    const principal = "4" + "0".repeat(25);
    let halfEven!: ReturnType<typeof amortizeLoan>;
    let down!: ReturnType<typeof amortizeLoan>;
    expect(() => {
      halfEven = amortizeLoan(principal, "1.2e-24", 400, {
        currency: "USD",
        roundingMode: "half-even",
      });
      down = amortizeLoan(principal, "1.2e-24", 400, {
        currency: "USD",
        roundingMode: "down",
      });
    }).not.toThrow();

    expect(halfEven.monthlyPayment).toBe("100000000000000000000002.01");
    expect(down.monthlyPayment).toBe("100000000000000000000002.00");
    expect(halfEven.schedule).toHaveLength(400);
    expect(halfEven.schedule[399]!.balance).toBe("0.00");
  });

  test("amortizeLoan & compoundInterest overflow guards reject astronomical rates cleanly", () => {
    expect(codeOf(() => amortizeLoan("1000.00", "1e100000", 12, { currency: "USD" }))).toBe("ERR_OVERFLOW");
    expect(codeOf(() => compoundInterest("1000.00", "1e100000", 12, { currency: "USD", compoundsPerYear: 1 }))).toBe("ERR_OVERFLOW");
  });
});
