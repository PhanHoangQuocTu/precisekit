import Decimal from "decimal.js";
import {
  allocateMoney,
  amortizeLoan,
  calculateTax,
  compoundInterest,
  fromMinorUnits,
  hasErrorCode,
  multiplyMoney,
  splitMoney,
  toMinorUnits,
  type RoundingMode,
} from "../../index";
import {
  createSeededRng,
  oracleFormatMinor,
  oracleParseFixedMinor,
  oraclePmtMinorUnits,
} from "../_helpers/money-oracle";

function assertLoanInvariants(
  result: ReturnType<typeof amortizeLoan>,
  expectedPrincipalMinor: bigint,
  months: number,
  fractionDigits: number,
): void {
  expect(result.schedule).toHaveLength(months);
  expect(oracleParseFixedMinor(result.principal, fractionDigits)).toBe(expectedPrincipalMinor);
  let sumPrincipal = 0n;
  let sumInterest = 0n;
  let sumPayment = 0n;
  let prevBalance = expectedPrincipalMinor;

  for (let i = 0; i < months; i++) {
    const row = result.schedule[i]!;
    expect(row.period).toBe(i + 1);
    const p = oracleParseFixedMinor(row.principal, fractionDigits);
    const interest = oracleParseFixedMinor(row.interest, fractionDigits);
    const pay = oracleParseFixedMinor(row.payment, fractionDigits);
    const bal = oracleParseFixedMinor(row.balance, fractionDigits);

    expect(p >= 0n).toBe(true);
    expect(interest >= 0n).toBe(true);
    expect(pay >= 0n).toBe(true);
    expect(bal >= 0n).toBe(true);
    expect(pay).toBe(p + interest);
    expect(bal).toBe(prevBalance - p);
    prevBalance = bal;

    sumPrincipal += p;
    sumInterest += interest;
    sumPayment += pay;
  }

  expect(prevBalance).toBe(0n);
  expect(sumPrincipal).toBe(expectedPrincipalMinor);
  expect(oracleParseFixedMinor(result.totalInterest, fractionDigits)).toBe(sumInterest);
  expect(oracleParseFixedMinor(result.totalPayment, fractionDigits)).toBe(sumPayment);
  expect(sumPayment).toBe(expectedPrincipalMinor + sumInterest);
}

describe("PK02: amortizeLoan exact rational accuracy and money differential tests", () => {
  describe("2.1 Mandatory single-period half-even regression cases", () => {
    it.each([
      { principal: "3.00", annualRate: "0.10", expectedPayment: "3.02", expectedInterest: "0.02" },
      { principal: "9.00", annualRate: "0.02", expectedPayment: "9.02", expectedInterest: "0.02" },
      { principal: "15.00", annualRate: "0.10", expectedPayment: "15.12", expectedInterest: "0.12" },
      { principal: "21.00", annualRate: "0.02", expectedPayment: "21.04", expectedInterest: "0.04" },
    ])(
      "amortizeLoan($principal, $annualRate, 1, USD) matches exact half-even payment $expectedPayment",
      ({ principal, annualRate, expectedPayment, expectedInterest }) => {
        const res = amortizeLoan(principal, annualRate, 1, { currency: "USD" });
        expect(res.monthlyPayment).toBe(expectedPayment);
        expect(res.schedule[0]!.payment).toBe(expectedPayment);
        expect(res.totalPayment).toBe(expectedPayment);
        expect(res.totalInterest).toBe(expectedInterest);
        expect(res.schedule[0]!.interest).toBe(expectedInterest);
        expect(res.schedule[0]!.principal).toBe(principal);
        expect(res.schedule[0]!.balance).toBe("0.00");
        assertLoanInvariants(res, oracleParseFixedMinor(principal, 2), 1, 2);
      },
    );
  });

  describe("2.2 Independent BigInt rational oracle matrix (2,000 single-period + 22,000 multi-period)", () => {
    it("matches independent rational oracle across all 2,000 single-period cases (1..100 USD x 1..20%)", () => {
      const mismatches: string[] = [];
      let totalChecked = 0;

      for (let dollars = 1; dollars <= 100; dollars++) {
        const principal = `${dollars}.00`;
        const pMinor = BigInt(dollars) * 100n;
        for (let pct = 1; pct <= 20; pct++) {
          const annualRate = pct < 10 ? `0.0${pct}` : `0.${pct}`;
          totalChecked++;
          const res = amortizeLoan(principal, annualRate, 1, { currency: "USD" });
          const expectedPmt = oracleFormatMinor(oraclePmtMinorUnits(pMinor, annualRate, 1, "half-even"), 2);
          if (
            res.monthlyPayment !== expectedPmt ||
            res.schedule[0]!.payment !== expectedPmt ||
            res.totalPayment !== expectedPmt
          ) {
            mismatches.push(
              `P=${principal} R=${annualRate} n=1: got monthly=${res.monthlyPayment} row=${res.schedule[0]!.payment} total=${res.totalPayment}, expected=${expectedPmt}`,
            );
          }
        }
      }

      expect(totalChecked).toBe(2000);
      expect(mismatches).toEqual([]);
    });

    it("matches independent rational oracle across all 22,000 multi-period cases (1..100 USD x 1..20% x 2..12m)", () => {
      const mismatches: string[] = [];
      let totalChecked = 0;

      for (let dollars = 1; dollars <= 100; dollars++) {
        const principal = `${dollars}.00`;
        const pMinor = BigInt(dollars) * 100n;
        for (let pct = 1; pct <= 20; pct++) {
          const annualRate = pct < 10 ? `0.0${pct}` : `0.${pct}`;
          for (let months = 2; months <= 12; months++) {
            totalChecked++;
            const res = amortizeLoan(principal, annualRate, months, { currency: "USD" });
            const expectedPmt = oracleFormatMinor(oraclePmtMinorUnits(pMinor, annualRate, months, "half-even"), 2);
            if (res.monthlyPayment !== expectedPmt) {
              mismatches.push(
                `P=${principal} R=${annualRate} n=${months}: got monthly=${res.monthlyPayment}, expected=${expectedPmt}`,
              );
            }
            // Spot-check full schedule invariants on a deterministic subset to keep runtime fast
            if ((dollars + pct + months) % 19 === 0) {
              assertLoanInvariants(res, pMinor, months, 2);
            }
          }
        }
      }

      expect(totalChecked).toBe(22000);
      expect(mismatches).toEqual([]);
    });
  });

  describe("2.3 Single-period odd-cent principal tie convention, rounding modes, currencies & boundaries", () => {
    it("keeps monthlyPayment === schedule[0].payment === totalPayment for odd-cent principal with exact half-cent interest (P + round(I))", () => {
      // P = 5 cents ($0.05, odd), annualRate = 1.2 (monthly 0.1 = 1/10) -> exact interest I = 0.5 cents.
      // P + half-even(0.5) = 5 + 0 = 5 cents ("0.05"), whereas half-even(5 + 0.5) = 6 cents ("0.06").
      // Convention: single-period monthlyPayment uses the schedule's period interest P + round(I).
      const halfEven = amortizeLoan("0.05", "1.2", 1, { currency: "USD", roundingMode: "half-even" });
      expect(halfEven.schedule[0]!.interest).toBe("0.00");
      expect(halfEven.schedule[0]!.payment).toBe("0.05");
      expect(halfEven.monthlyPayment).toBe("0.05");
      expect(halfEven.totalPayment).toBe("0.05");
      expect(halfEven.totalInterest).toBe("0.00");

      const halfUp = amortizeLoan("0.05", "1.2", 1, { currency: "USD", roundingMode: "half-up" });
      expect(halfUp.schedule[0]!.interest).toBe("0.01");
      expect(halfUp.schedule[0]!.payment).toBe("0.06");
      expect(halfUp.monthlyPayment).toBe("0.06");
      expect(halfUp.totalPayment).toBe("0.06");

      // P = 15 cents ($0.15, odd), annualRate = 1.2 -> exact interest I = 1.5 cents.
      // half-even(1.5) = 2 -> P + 2 = 17 cents ("0.17")
      const oddUp = amortizeLoan("0.15", "1.2", 1, { currency: "USD", roundingMode: "half-even" });
      expect(oddUp.schedule[0]!.interest).toBe("0.02");
      expect(oddUp.monthlyPayment).toBe("0.17");
      expect(oddUp.schedule[0]!.payment).toBe("0.17");
      expect(oddUp.totalPayment).toBe("0.17");
    });

    it("supports all 7 rounding modes accurately around below/exact/above half-unit boundaries", () => {
      const allModes: RoundingMode[] = ["up", "down", "ceil", "floor", "half-up", "half-down", "half-even"];
      // Test exact half-cent tie (3.00 @ 0.10 => interest = 2.5 cents), just below (2.99 @ 0.10 => 2.49166... cents), just above (3.01 @ 0.10 => 2.50833... cents)
      const cases = [
        { principal: "2.99", annualRate: "0.10", months: 1 },
        { principal: "3.00", annualRate: "0.10", months: 1 },
        { principal: "3.01", annualRate: "0.10", months: 1 },
        { principal: "100.01", annualRate: "0.06", months: 2 },
        { principal: "100.00", annualRate: "0.06", months: 12 },
      ];
      for (const { principal, annualRate, months } of cases) {
        const pMinor = oracleParseFixedMinor(principal, 2);
        for (const mode of allModes) {
          const res = amortizeLoan(principal, annualRate, months, { currency: "USD", roundingMode: mode });
          const expectedPmt = oracleFormatMinor(oraclePmtMinorUnits(pMinor, annualRate, months, mode), 2);
          expect(res.monthlyPayment).toBe(expectedPmt);
          assertLoanInvariants(res, pMinor, months, 2);
        }
      }
    });

    it("handles USD, JPY, KWD, zero principal, zero rate, and 1/2/12/360/1200 terms accurately", () => {
      const currencies: Array<{ currency: string; digits: number; principal: string }> = [
        { currency: "USD", digits: 2, principal: "1234.57" },
        { currency: "JPY", digits: 0, principal: "123457" },
        { currency: "KWD", digits: 3, principal: "1234.567" },
      ];
      for (const { currency, digits, principal } of currencies) {
        const pMinor = oracleParseFixedMinor(principal, digits);
        for (const months of [1, 2, 12, 360, 1200]) {
          const res = amortizeLoan(principal, "0.065", months, { currency });
          const expectedPmt = oracleFormatMinor(oraclePmtMinorUnits(pMinor, "0.065", months, "half-even"), digits);
          expect(res.monthlyPayment).toBe(expectedPmt);
          assertLoanInvariants(res, pMinor, months, digits);
        }

        const zeroRate = amortizeLoan(principal, "0", 12, { currency });
        expect(zeroRate.totalInterest).toBe(oracleFormatMinor(0n, digits));
        assertLoanInvariants(zeroRate, pMinor, 12, digits);

        const zeroPrincipal = amortizeLoan("0", "0.08", 12, { currency });
        expect(zeroPrincipal.totalPayment).toBe(oracleFormatMinor(0n, digits));
        assertLoanInvariants(zeroPrincipal, 0n, 12, digits);
      }
    });

    it("handles ultra-tiny rates with both normal principals and huge principals accurately", () => {
      // Normal principal + ultra-tiny rate: exact tie on P/n broken strictly upward by positive rate
      // P = 1 cent ($0.01), n = 2 -> P/n = 0.5 cents; with r = 1e-200000 > 0, exact PMT = 0.5 + eps > 0.5 -> rounds to 1 cent under half-even!
      const tieBroken = amortizeLoan("0.01", "1e-200000", 2, { currency: "USD", roundingMode: "half-even" });
      expect(tieBroken.monthlyPayment).toBe("0.01");
      assertLoanInvariants(tieBroken, 1n, 2, 2);

      // Single-period ultra-tiny rate with roundingMode: "up" keeps monthlyPayment === schedule[0].payment
      const tinySingleUp = amortizeLoan("100.00", "1e-200000", 1, { currency: "USD", roundingMode: "up" });
      expect(tinySingleUp.schedule[0]!.interest).toBe("0.01");
      expect(tinySingleUp.schedule[0]!.payment).toBe("100.01");
      expect(tinySingleUp.monthlyPayment).toBe("100.01");
      expect(tinySingleUp.totalPayment).toBe("100.01");

      // Huge principal + tiny rate (P = 1e60, R = 1e-55): P * R / 12 = 1e5 / 12 = 8333.333... dollars (MUST NOT be ignored!)
      const hugePrincipalTinyRate = amortizeLoan("1e60", "1e-55", 1, { currency: "USD", roundingMode: "half-even" });
      expect(hugePrincipalTinyRate.totalInterest).toBe("8333.33");
      expect(hugePrincipalTinyRate.monthlyPayment).toBe(hugePrincipalTinyRate.schedule[0]!.payment);
      assertLoanInvariants(hugePrincipalTinyRate, 10n ** 62n, 1, 2);

      // Huge principal + tiny rate across 12 months
      const huge12 = amortizeLoan("1e60", "1e-55", 12, { currency: "USD", roundingMode: "half-even" });
      expect(BigInt(huge12.totalInterest.replace(".", "")) > 0n).toBe(true);
      assertLoanInvariants(huge12, 10n ** 62n, 12, 2);

      // Compound interest with huge principal + tiny rate: P = 1e120, R = 1e-55, 10y, 12/y
      // Must NOT lose the second-order compounding term (~4.96e11 dollars)!
      const HighDec = Decimal.clone({ precision: 200 });
      const expectedCi = new HighDec("1e120")
        .mul(new HighDec(1).add(new HighDec("1e-55").div(12)).pow(120))
        .toDecimalPlaces(2, HighDec.ROUND_HALF_EVEN)
        .toFixed(2);
      const actualCi = compoundInterest("1e120", "1e-55", 10, { currency: "USD", compoundsPerYear: 12 });
      expect(actualCi.total).toBe(expectedCi);

      // High-precision fractional rate over 1200 months (exceeds fast rational bit budget -> adaptive decimal fallback)
      const hiPrecRate = "0.061234567890123456789";
      const hiPrecLoan = amortizeLoan("250000.00", hiPrecRate, 1200, { currency: "USD" });
      const hiR = new HighDec(hiPrecRate).div(12);
      const hiPow = new HighDec(1).add(hiR).pow(1200);
      const expectedHiPmt = new HighDec("250000.00")
        .mul(hiR)
        .mul(hiPow)
        .div(hiPow.sub(1))
        .toDecimalPlaces(2, HighDec.ROUND_HALF_EVEN)
        .toFixed(2);
      expect(hiPrecLoan.monthlyPayment).toBe(expectedHiPmt);
      assertLoanInvariants(hiPrecLoan, 25_000_000n, 1200, 2);

      // High-precision fractional rate in compoundInterest over 1000 periods (adaptive decimal fallback)
      const hiPrecCi = compoundInterest("10000.00", hiPrecRate, 10, { currency: "USD", compoundsPerYear: 100 });
      const expectedHiCi = new HighDec("10000.00")
        .mul(new HighDec(1).add(new HighDec(hiPrecRate).div(100)).pow(1000))
        .toDecimalPlaces(2, HighDec.ROUND_HALF_EVEN)
        .toFixed(2);
      expect(hiPrecCi.total).toBe(expectedHiCi);
    });

    it("rejects invalid inputs with stable error codes", () => {
      const expectCode = (fn: () => unknown, code: string): void => {
        try {
          fn();
          throw new Error(`Expected error with code ${code}`);
        } catch (err) {
          expect(hasErrorCode(err, code as never)).toBe(true);
        }
      };

      expectCode(() => amortizeLoan("100.00", "0.05", Number.NaN, { currency: "USD" }), "ERR_INVALID_ARG_TYPE");
      expectCode(() => amortizeLoan("100.00", "0.05", 1.5, { currency: "USD" }), "ERR_NOT_INTEGER");
      expectCode(() => amortizeLoan("100.00", "0.05", 0, { currency: "USD" }), "ERR_OUT_OF_RANGE");
      expectCode(() => amortizeLoan("100.00", "0.05", 1201, { currency: "USD" }), "ERR_OUT_OF_RANGE");
      expectCode(() => amortizeLoan("-1.00", "0.05", 12, { currency: "USD" }), "ERR_OUT_OF_RANGE");
      expectCode(() => amortizeLoan("100.00", "-0.01", 12, { currency: "USD" }), "ERR_OUT_OF_RANGE");
      expectCode(() => amortizeLoan("100.00", "1e200000", 12, { currency: "USD" }), "ERR_OVERFLOW");
      expectCode(() => amortizeLoan("abc", "0.05", 12, { currency: "USD" }), "ERR_INVALID_NUMBER");
    });
  });

  describe("2.4 Seeded differential & property tests across money functions (vs high-precision decimal.js)", () => {
    const OracleDec = Decimal.clone({ precision: 120 });
    const modeMap: Record<RoundingMode, Decimal.Rounding> = {
      up: OracleDec.ROUND_UP,
      down: OracleDec.ROUND_DOWN,
      ceil: OracleDec.ROUND_CEIL,
      floor: OracleDec.ROUND_FLOOR,
      "half-up": OracleDec.ROUND_HALF_UP,
      "half-down": OracleDec.ROUND_HALF_DOWN,
      "half-even": OracleDec.ROUND_HALF_EVEN,
    };
    const allModes: RoundingMode[] = ["up", "down", "ceil", "floor", "half-up", "half-down", "half-even"];

    it("compoundInterest matches high-precision decimal.js oracle on 150 seeded cases", () => {
      const rand = createSeededRng(0x1340001);
      for (let i = 0; i < 150; i++) {
        const cents = Math.floor(rand() * 5_000_000) + 1;
        const principal = oracleFormatMinor(BigInt(cents), 2);
        const rateBps = Math.floor(rand() * 2500); // 0.00% to 24.99%
        const annualRate = (rateBps / 10000).toFixed(4);
        const compoundsPerYear = [1, 2, 4, 12, 365][Math.floor(rand() * 5)]!;
        const years = Math.floor(rand() * 15) + 1;
        const mode = allModes[Math.floor(rand() * allModes.length)]!;

        const actual = compoundInterest(principal, annualRate, years, {
          currency: "USD",
          compoundsPerYear,
          roundingMode: mode,
        });
        const expectedTotal = new OracleDec(principal)
          .mul(new OracleDec(1).add(new OracleDec(annualRate).div(compoundsPerYear)).pow(compoundsPerYear * years))
          .toDecimalPlaces(2, modeMap[mode])
          .toFixed(2);
        const expectedInterest = new OracleDec(expectedTotal).sub(principal).toFixed(2);

        if (actual.total !== expectedTotal || actual.interest !== expectedInterest) {
          throw new Error(
            `compoundInterest mismatch on seed case #${i} (${JSON.stringify({ principal, annualRate, years, compoundsPerYear, mode })}): got ${JSON.stringify(actual)}, expected total=${expectedTotal} interest=${expectedInterest}`,
          );
        }
      }
    });

    it("calculateTax matches high-precision decimal.js oracle and additive identity on 150 seeded cases", () => {
      const rand = createSeededRng(0x1340002);
      for (let i = 0; i < 150; i++) {
        const signedCents = Math.floor(rand() * 2_000_000) - 500_000;
        const amount = oracleFormatMinor(BigInt(signedCents), 2);
        const rate = (Math.floor(rand() * 3000) / 10000).toFixed(4);
        const taxMode = rand() < 0.5 ? "exclusive" : "inclusive";
        const mode = allModes[Math.floor(rand() * allModes.length)]!;

        const actual = calculateTax(amount, rate, { currency: "USD", mode: taxMode, roundingMode: mode });
        const dAmt = new OracleDec(amount);
        const dRate = new OracleDec(rate);
        let expectedSub: string;
        let expectedTax: string;
        if (taxMode === "exclusive") {
          expectedSub = dAmt.toFixed(2);
          expectedTax = dAmt.mul(dRate).toDecimalPlaces(2, modeMap[mode]).toFixed(2);
        } else {
          expectedSub = dAmt.div(dRate.add(1)).toDecimalPlaces(2, modeMap[mode]).toFixed(2);
          expectedTax = dAmt.sub(expectedSub).toFixed(2);
        }
        const expectedTotal = new OracleDec(expectedSub).add(expectedTax).toFixed(2);
        if (actual.subtotal !== expectedSub || actual.tax !== expectedTax || actual.total !== expectedTotal) {
          throw new Error(
            `calculateTax mismatch on seed case #${i} (${JSON.stringify({ amount, rate, taxMode, mode })}): got ${JSON.stringify(actual)}`,
          );
        }
      }
    });

    it("multiplyMoney, allocateMoney, splitMoney and minor-unit conversions satisfy exact invariants on 150 seeded cases", () => {
      const rand = createSeededRng(0x1340003);
      for (let i = 0; i < 150; i++) {
        const signedCents = Math.floor(rand() * 2_000_000) - 500_000;
        const amount = oracleFormatMinor(BigInt(signedCents), 2);
        const mode = allModes[Math.floor(rand() * allModes.length)]!;

        // Round-trip minor units
        const minor = toMinorUnits(amount, { currency: "USD" });
        expect(minor).toBe(BigInt(signedCents));
        expect(fromMinorUnits(minor, { currency: "USD" })).toBe(amount);

        // multiplyMoney vs OracleDec
        const factor = ((Math.floor(rand() * 20000) - 10000) / 1000).toFixed(3);
        const multActual = multiplyMoney(amount, factor, { currency: "USD", roundingMode: mode });
        const multExpected = new OracleDec(amount).mul(factor).toDecimalPlaces(2, modeMap[mode]).toFixed(2);
        const normalizedExpected = multExpected === "-0.00" ? "0.00" : multExpected;
        expect(multActual).toBe(normalizedExpected);

        // allocateMoney: sum equals input minor units, immutable ratios
        const ratioCount = Math.floor(rand() * 6) + 1;
        const ratios = Array.from({ length: ratioCount }, () => String(Math.floor(rand() * 100) + 1));
        const ratiosCopy = [...ratios];
        const allocated = allocateMoney(amount, ratios, { currency: "USD" });
        expect(ratios).toEqual(ratiosCopy);
        const allocSum = allocated.reduce((acc, s) => acc + oracleParseFixedMinor(s, 2), 0n);
        expect(allocSum).toBe(minor);

        // splitMoney: sum equals input minor units and max difference between shares <= 1 minor unit
        const parts = Math.floor(rand() * 11) + 1;
        const split = splitMoney(amount, parts, { currency: "USD" });
        expect(split).toHaveLength(parts);
        const splitMinors = split.map((s) => oracleParseFixedMinor(s, 2));
        expect(splitMinors.reduce((a, b) => a + b, 0n)).toBe(minor);
        const minShare = splitMinors.reduce((a, b) => (a < b ? a : b));
        const maxShare = splitMinors.reduce((a, b) => (a > b ? a : b));
        expect(maxShare - minShare <= 1n).toBe(true);
      }
    });

    it("exercises adaptive high-precision, tiny-shift rounding modes, and overflow guards", () => {
      // Adaptive precision path in compoundInterest (bit budget > 32768)
      const ciAdaptive = compoundInterest("10000.00", "0.051234567", 25, {
        currency: "USD",
        compoundsPerYear: 365,
        roundingMode: "half-even",
      });
      const ciExpected = new OracleDec("10000.00")
        .mul(new OracleDec(1).add(new OracleDec("0.051234567").div(365)).pow(25 * 365))
        .toDecimalPlaces(2, OracleDec.ROUND_HALF_EVEN)
        .toFixed(2);
      expect(ciAdaptive.total).toBe(ciExpected);

      // Overflow guard in compoundInterest (rateDec.e * totalPeriods = 200 * 6000 > MAX_EXPONENT)
      let ciOverflowErr: unknown;
      try {
        compoundInterest("100.00", "1e200", 500, { currency: "USD", compoundsPerYear: 12 });
      } catch (err) {
        ciOverflowErr = err;
      }
      expect(hasErrorCode(ciOverflowErr, "ERR_OVERFLOW")).toBe(true);

      // Adaptive precision path in amortizeLoan (1200m, 9-decimal rate exceeds 32768-bit rational fast path)
      const loanAdaptive = amortizeLoan("250000.00", "0.051234567", 1200, {
        currency: "USD",
        roundingMode: "half-even",
      });
      const rMonthly = new OracleDec("0.051234567").div(12);
      const powN = rMonthly.add(1).pow(1200);
      const pmtExpected = new OracleDec("250000.00")
        .mul(rMonthly)
        .mul(powN)
        .div(powN.sub(1))
        .toDecimalPlaces(2, OracleDec.ROUND_HALF_EVEN)
        .toFixed(2);
      expect(loanAdaptive.monthlyPayment).toBe(pmtExpected);
      expect(loanAdaptive.schedule[1199]!.balance).toBe("0.00");

      // Overflow guard in amortizeLoan (rateDec.e * months = 2000 * 600 > MAX_EXPONENT)
      let loanOverflowErr: unknown;
      try {
        amortizeLoan("100.00", "1e2000", 600, { currency: "USD" });
      } catch (err) {
        loanOverflowErr = err;
      }
      expect(hasErrorCode(loanOverflowErr, "ERR_OVERFLOW")).toBe(true);

      // Tiny-shift rounding modes for both rem*2 < n (0.04/3 -> 1.333+¢) and rem*2 >= n (0.05/3 -> 1.666+¢)
      expect(amortizeLoan("0.04", "1e-20", 3, { currency: "USD", roundingMode: "up" }).monthlyPayment).toBe("0.02");
      expect(amortizeLoan("0.04", "1e-20", 3, { currency: "USD", roundingMode: "down" }).monthlyPayment).toBe("0.01");
      expect(amortizeLoan("0.05", "1e-20", 3, { currency: "USD", roundingMode: "down" }).monthlyPayment).toBe("0.01");
      expect(amortizeLoan("0.05", "1e-20", 3, { currency: "USD", roundingMode: "half-even" }).monthlyPayment).toBe("0.02");

      // Scale beyond MAX_RATIONAL_RATE_SCALE (-2001) with huge principal where P*r is non-trivial
      const bigLowScale = amortizeLoan("1e2500", "1e-2001", 1, { currency: "USD", roundingMode: "half-even" });
      expect(bigLowScale.monthlyPayment).toBe(bigLowScale.schedule[0]!.payment);
      expect(bigLowScale.schedule[0]!.balance).toBe("0.00");

      // Adversarial regression (AUD-01): compoundInterest with fractional years < 1 and tiny principals
      // Previously hit over-aggressive sub-tenth fast path (e.g. 0.09 @ 0.09 for 0.9y -> 0.09 instead of 0.10)
      for (const principal of ["0.01", "0.05", "0.09", "0.10", "0.99", "9.99"]) {
        for (const rate of ["0.001", "0.01", "0.09", "0.0999"]) {
          for (const [years, cpy] of [
            ["0.1", 10],
            ["0.5", 2],
            ["0.9", 10],
            ["0.99", 100],
          ] as const) {
            for (const mode of allModes) {
              const actual = compoundInterest(principal, rate, years, {
                currency: "USD",
                compoundsPerYear: cpy,
                roundingMode: mode,
              });
              const n = Math.round(Number(years) * cpy);
              const expectedTotal = new OracleDec(principal)
                .mul(new OracleDec(1).add(new OracleDec(rate).div(cpy)).pow(n))
                .toDecimalPlaces(2, modeMap[mode])
                .toFixed(2);
              const expectedInterest = new OracleDec(expectedTotal).sub(principal).toFixed(2);
              expect(actual.total).toBe(expectedTotal);
              expect(actual.interest).toBe(expectedInterest);
            }
          }
        }
      }
    });
  });
});
