import DecimalJs from "decimal.js";
import { internalRateOfReturn, netPresentValue, prorateByDays, prorateMoney } from "../../modules/money";
import type { RoundingMode } from "../../index";
import { createSeededRng } from "../_helpers/money-oracle";
import { codeOf } from "../_helpers/code";

const Big = DecimalJs.clone({ precision: 400, toExpNeg: -5000, toExpPos: 5000 });
type Big = DecimalJs;
const JS_MODES: Record<RoundingMode, DecimalJs.Rounding> = {
  up: 0, down: 1, ceil: 2, floor: 3, "half-up": 4, "half-down": 5, "half-even": 6,
};
const MODES = Object.keys(JS_MODES) as RoundingMode[];
const USD = { currency: "USD" };
const fixed = (value: Big, places: number): string => {
  const text = value.toFixed(places);
  return /^-[0.]+$/.test(text) ? text.slice(1) : text;
};
/** Direct sum of discounted flows: a different algorithm from the integer Horner evaluation under test. */
const oracleNpv = (rate: string, flows: readonly string[], first: number): Big =>
  flows.reduce((sum, flow, t) => sum.add(new Big(flow).div(new Big(rate).add(1).pow(t + first))), new Big(0));

describe("netPresentValue", () => {
  test.each<[string | number, (string | number | bigint)[], Parameters<typeof netPresentValue>[2], string]>([
    ["0.10", ["-1000", "600", "600"], USD, "41.32"], ["0", ["-100", "40", "70.005"], USD, "10.00"], ["0", ["1"], USD, "1.00"],
    ["0.10", ["110"], { ...USD, initialAtZero: false }, "100.00"], ["0.10", ["110"], { ...USD, initialAtZero: true }, "110.00"],
    ["0.10", [0, "121"], { ...USD, initialAtZero: false }, "100.00"], ["-0.5", ["0", "1", "1"], USD, "6.00"], ["10", ["0", "11"], USD, "1.00"],
    ["0.25", ["0", "0.03125"], { ...USD, roundingMode: "half-up" }, "0.03"], ["0.25", ["0", "0.03125"], USD, "0.02"],
    ["0.25", ["0", "-0.03125"], { ...USD, roundingMode: "ceil" }, "-0.02"], ["0.05", ["-0.001"], USD, "0.00"],
    ["0.1", ["1000", "-1100.0000000001"], { ...USD, roundingMode: "floor" }, "-0.01"], ["0.08", ["-1000000", 1100000n], { currency: "JPY" }, "18519"],
    ["0.01", ["1", "1"], { currency: "XTK", fractionDigits: 6 }, "1.990099"], ["1e-900", ["0", "1"], { ...USD, roundingMode: "down" }, "0.99"],
  ])("rate %p, flows %p, %j", (rate, flows, options, expected) => {
    expect(netPresentValue(rate, flows, options)).toBe(expected);
  });

  test("5,250 generated cases agree with decimal.js at 400 digits", () => {
    const random = createSeededRng(140_013);
    const int = (max: number): number => Math.floor(random() * max);
    const rates = ["0", "0.1", "0.05", "0.0725", "-0.5", "-0.99", "-0.013", "0.000001", "3", "25.5", "0.25", "1"];
    let cases = 0;
    for (const roundingMode of MODES) {
      for (let i = 0; i < 750; i++, cases++) {
        const rate = int(2) ? rates[int(rates.length)]! : `${int(4) ? "0." : "-0."}${String(int(1e6)).padStart(6, "0")}`;
        const flows = Array.from({ length: 1 + int(i % 50 === 0 ? 120 : 14) }, () => `${int(2) ? "-" : ""}${int(1e7)}.${String(int(1e4)).padStart(4, "0")}`);
        const initialAtZero = int(2) === 0;
        const digits = [0, 2, 3, 8][int(4)]!;
        const expected = fixed(oracleNpv(rate, flows, initialAtZero ? 0 : 1).toDecimalPlaces(digits, JS_MODES[roundingMode]), digits);
        const actual = netPresentValue(rate, flows, { currency: "XTK", fractionDigits: digits, roundingMode, initialAtZero });
        if (actual !== expected) expect({ rate, flows, roundingMode, initialAtZero, actual }).toBe(expected);
      }
    }
    expect(cases).toBe(5250);
  });

  test("near-cancellation keeps the sign and the last digit", () => {
    const flows = ["123456789012345678901234567890.01", "-135802467913580246791358024679"];
    const expected = oracleNpv("0.1", flows, 0);
    expect(netPresentValue("0.1", flows, USD)).toBe(fixed(expected.toDecimalPlaces(2, 6), 2));
    expect(expected.abs().lt(1)).toBe(true);
  });

  test("long schedules beyond the exact budget use proven bounds", () => {
    const annuity = (rate: string, count: number): string => {
      const v = new Big(1).div(new Big(rate).add(1));
      return fixed(new Big("1000.55").mul(new Big(1).sub(v.pow(count))).div(new Big(1).sub(v)).toDecimalPlaces(2, 6), 2);
    };
    for (const [rate, count] of [["0.0725", 10_000], ["0.000012345678901", 10_000], ["0.072512345678901", 9_999], ["-0.0001234567890123", 9_000], ["-0.0512345678901", 10_000]] as const) {
      expect(netPresentValue(rate, Array(count).fill("1000.55"), USD)).toBe(annuity(rate, count));
      expect(netPresentValue(rate, Array(count).fill("-1000.55"), USD)).toBe(`-${annuity(rate, count)}`);
    }
  });

  test("a result it cannot prove is refused", () => {
    // The only non-zero discounted flow is about 1e-5000: a directed mode would need more precision than the budget.
    const flows = Array(10_000).fill("0");
    flows[0] = "1";
    flows[9_999] = "0.01";
    expect(codeOf(() => netPresentValue("2.123456789012345", flows, { ...USD, roundingMode: "up" }))).toBe("ERR_PRECISION_LOSS");
    expect(netPresentValue("2.123456789012345", flows, USD)).toBe("1.00");
    expect(codeOf(() => netPresentValue("-0.99999999999999999", Array(10_000).fill("1"), USD))).toBe("ERR_PRECISION_LOSS");
  });

  test("a long negative rate cannot keep the event loop busy for seconds", () => {
    // Growth of about 10^60000 took 22 s before the interval evaluation had its own limit.
    const rate = `-0.999999${"1".repeat(500)}`;
    const started = performance.now();
    expect(codeOf(() => netPresentValue(rate, Array(10_000).fill("1.5"), USD))).toBe("ERR_PRECISION_LOSS");
    expect(performance.now() - started).toBeLessThan(2_000);
    expect(netPresentValue(rate, ["1", "1"], USD)).toBe("1125001.00");
  });

  test("validation", () => {
    const flows = ["-1", "2"];
    for (const rate of ["-1", "-1.0001", -2, "1e1000", "1e-1001"]) expect(codeOf(() => netPresentValue(rate, flows, USD))).toBe("ERR_OUT_OF_RANGE");
    for (const rate of [Number.NaN, Infinity, "10%", "", null]) expect(codeOf(() => netPresentValue(rate as string, flows, USD))).toBe("ERR_INVALID_NUMBER");
    expect(netPresentValue("0", Array(10_000).fill(1), USD)).toBe("10000.00");
    for (const bad of [[], Array(10_001).fill(1), ["1e1000"], ["1e-1001"]]) expect(codeOf(() => netPresentValue("0", bad, USD))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => netPresentValue("0", [1, , 2] as never, USD))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => netPresentValue("0", "12" as never, USD))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => netPresentValue("0", ["x"], USD))).toBe("ERR_INVALID_NUMBER");
    expect(codeOf(() => netPresentValue("0", flows, { ...USD, initialAtZero: 1 as never }))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => netPresentValue("0", flows, { currency: "NOPE" }))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => netPresentValue("0", flows, { ...USD, roundingMode: "x" as never }))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => netPresentValue("0", flows, undefined as never))).toBe("ERR_INVALID_ARG_TYPE");
  });

  test("inputs are not changed", () => {
    const flows = Object.freeze(["-1", "2"]);
    netPresentValue("0.1", flows, Object.freeze({ ...USD, initialAtZero: false }));
    expect(flows).toEqual(["-1", "2"]);
  });
});

describe("internalRateOfReturn", () => {
  test.each<[(string | number | bigint)[], Parameters<typeof internalRateOfReturn>[1], string]>([
    [["-100", "110"], {}, "0.100000"], [["-100", "100"], {}, "0.000000"], [["-100", "90"], {}, "-0.100000"], [["100", "-110"], {}, "0.100000"],
    [["-100", "0", "0", "133.1"], {}, "0.100000"], [["0", "0", "-100", "0", "121", "0"], {}, "0.100000"], [[-100, 60n, 60], {}, "0.130662"],
    [["-1", "2"], { decimals: 0 }, "1"], [["-1", "1.5"], { decimals: 0 }, "0"], [["-1", "2.5"], { decimals: 0 }, "2"],
    [["-1", "1.5"], { decimals: 0, roundingMode: "half-up" }, "1"], [["-1", "1.5"], { decimals: 0, roundingMode: "half-down" }, "0"],
    [["-3", "4"], { decimals: 18 }, "0.333333333333333333"], [["-3", "4"], { decimals: 18, roundingMode: "ceil" }, "0.333333333333333334"],
    [["-3", "2"], { roundingMode: "floor" }, "-0.333334"], [["-3", "2"], { roundingMode: "down" }, "-0.333333"],
    [["-1", "1e-9"], {}, "-1.000000"], [["-1", "1e-9"], { roundingMode: "ceil" }, "-0.999999"], [["-1", "1e-9"], { decimals: 9 }, "-0.999999999"],
    [["-1", "1e30"], { decimals: 2 }, "999999999999999999999999999999.00"],
  ])("%p %j", (flows, options, expected) => {
    expect(internalRateOfReturn(flows, options)).toBe(expected);
  });

  test("refuses sequences without exactly one sign change", () => {
    for (const flows of [["-100", "230", "-132"], ["1", "-1", "1"], ["-1", "0", "1", "0", "-1"]]) {
      expect(codeOf(() => internalRateOfReturn(flows))).toBe("ERR_INVALID_ARG_VALUE");
    }
    for (const flows of [["1", "2"], ["-1", "-2"], ["0", "0"], ["0", "5"]]) expect(codeOf(() => internalRateOfReturn(flows))).toBe("ERR_INVALID_ARG_VALUE");
  });

  test("1,400 flows built around known roots return that root correctly rounded", () => {
    const random = createSeededRng(140_014);
    const int = (max: number): number => Math.floor(random() * max);
    let cases = 0;
    for (const roundingMode of MODES) {
      for (let i = 0; i < 200; i++, cases++) {
        const root = new Big(int(3) ? int(2e6) - 0 : -int(999_999)).div(1e6).add(int(2) ? new Big(5).div(1e7) : 0);
        const parts = Array.from({ length: 1 + int(9) }, () => (int(4) ? int(1e6) : 0));
        parts.push(1 + int(1e6));
        const sign = int(2) ? 1 : -1;
        const flows = [new Big(-sign * parts.reduce((a, b) => a + b, 0)).toFixed(), ...parts.map((part, t) => root.add(1).pow(t + 1).mul(part * sign).toFixed())];
        const decimals = [0, 1, 3, 6, 7, 12, 18][int(7)]!;
        const expected = fixed(root.toDecimalPlaces(decimals, JS_MODES[roundingMode]), decimals);
        const actual = internalRateOfReturn(flows, { decimals, roundingMode });
        if (actual !== expected) expect({ flows, decimals, roundingMode, actual }).toBe(expected);
      }
    }
    expect(cases).toBe(1400);
  });

  test("1,200 arbitrary conventional flows: the root lies inside the returned rounding interval", () => {
    const random = createSeededRng(140_015);
    const int = (max: number): number => Math.floor(random() * max);
    for (let i = 0; i < 1200; i++) {
      const outflows = 1 + int(4);
      const inflows = 1 + int(i % 40 === 0 ? 100 : 12);
      const flows = [...Array.from({ length: outflows }, () => `-${1 + int(1e6)}`), ...Array.from({ length: inflows }, () => String(1 + int(4e5)))];
      const decimals = i % 19;
      const rate = new Big(internalRateOfReturn(flows, { decimals }));
      const half = new Big(10).pow(-decimals).div(2);
      const low = Big.max(rate.sub(half), new Big(-1).add("1e-60"));
      // Payments first: NPV falls as the rate rises.
      const below = oracleNpv(low.toFixed(), flows, 0);
      const above = oracleNpv(rate.add(half).toFixed(), flows, 0);
      if (!(below.gte(0) && above.lte(0))) expect({ flows, decimals, rate: rate.toFixed() }).toBe("bracketing the root");
    }
  });

  test("long, flat and badly scaled schedules converge within the default budget", () => {
    const loan = ["-100000", ...Array(1199).fill("1000.55")];
    const rate = new Big(internalRateOfReturn(loan, { decimals: 18 }));
    expect(oracleNpv(rate.sub("5e-19").toFixed(), loan, 0).gt(0)).toBe(true);
    expect(oracleNpv(rate.add("5e-19").toFixed(), loan, 0).lt(0)).toBe(true);
    expect(internalRateOfReturn(["-1", ...Array(1198).fill("0"), "1"], { decimals: 18 })).toBe("0.000000000000000000");
    expect(internalRateOfReturn(["-1e300", "1.1e300"])).toBe("0.100000");
    expect(internalRateOfReturn(["-1e-300", "1.1e-300"])).toBe("0.100000");
  });

  test("exhausted budgets throw instead of returning an unproven rate", () => {
    const flows = ["-100", "60", "60"];
    expect(codeOf(() => internalRateOfReturn(flows, { maxIterations: 1 }))).toBe("ERR_PRECISION_LOSS");
    expect(codeOf(() => internalRateOfReturn(flows, { maxIterations: 3 }))).toBe("ERR_PRECISION_LOSS");
    expect(internalRateOfReturn(["-1", "1"], { maxIterations: 1 })).toBe("0.000000");
    expect(internalRateOfReturn(flows, { maxIterations: 1000 })).toBe("0.130662");
    expect(codeOf(() => internalRateOfReturn(["-1e-900", ...Array(1000).fill("1e900")]))).toBe("ERR_PRECISION_LOSS");
  });

  test("validation", () => {
    const flows = ["-1", "2"];
    for (const options of [{ decimals: -1 }, { decimals: 19 }, { maxIterations: 0 }, { maxIterations: 1001 }, { roundingMode: "x" as never }]) {
      expect(codeOf(() => internalRateOfReturn(flows, options))).toBe("ERR_OUT_OF_RANGE");
    }
    for (const decimals of [1.5, Number.NaN, Infinity, "6" as never]) expect(codeOf(() => internalRateOfReturn(flows, { decimals }))).toBe("ERR_NOT_INTEGER");
    for (const bad of [[], ["-1"], ["-1", ...Array(1200).fill("1")]]) expect(codeOf(() => internalRateOfReturn(bad))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => internalRateOfReturn({} as never))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => internalRateOfReturn(flows, null as never))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => internalRateOfReturn(["-1", "abc"]))).toBe("ERR_INVALID_NUMBER");
  });
});

describe("prorateByDays", () => {
  test("matches prorateMoney for every day of common periods", () => {
    for (const total of [1, 28, 29, 30, 31, 365, 366]) {
      for (let active = 0; active <= total; active++) {
        for (const amount of ["99.99", "-10.01"]) {
          expect(prorateByDays(amount, active, total, USD)).toBe(prorateMoney(amount, active, total, USD));
        }
      }
    }
  });

  test("zero, full, tie and leap-year cases", () => {
    expect(prorateByDays("100.00", 0, 30, USD)).toBe("0.00");
    expect(prorateByDays("-100.00", 30, 30, USD)).toBe("-100.00");
    expect(prorateByDays("0.05", 1, 2, USD)).toBe("0.02");
    expect(prorateByDays("0.05", 1, 2, { ...USD, roundingMode: "half-up" })).toBe("0.03");
    expect(prorateByDays("366.00", 60, 366, USD)).toBe("60.00");
    expect(prorateByDays("1.00", Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, USD)).toBe("1.00");
  });

  test.each<[unknown, unknown, string]>([
    [1.5, 30, "ERR_NOT_INTEGER"], [1, 30.5, "ERR_NOT_INTEGER"], ["1", 30, "ERR_NOT_INTEGER"], [Number.NaN, 30, "ERR_NOT_INTEGER"], [1, Infinity, "ERR_NOT_INTEGER"],
    [0, 0, "ERR_OUT_OF_RANGE"], [-1, 30, "ERR_OUT_OF_RANGE"], [31, 30, "ERR_OUT_OF_RANGE"], [1, -30, "ERR_OUT_OF_RANGE"], [1, 2 ** 53, "ERR_OUT_OF_RANGE"],
  ])("rejects %p of %p", (active, total, code) => {
    expect(codeOf(() => prorateByDays("1.00", active as number, total as number, USD))).toBe(code);
  });
});
