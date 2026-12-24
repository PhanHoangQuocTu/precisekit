import DecimalJs from "decimal.js";
import { convertTokenUnits, formatTokenUnits, parseTokenUnits } from "../../modules/money";
import type { RoundingMode } from "../../index";
import { createSeededRng } from "../_helpers/money-oracle";
import { codeOf } from "../_helpers/code";

const Big = DecimalJs.clone({ precision: 1500, toExpNeg: -5000, toExpPos: 5000 });
const JS_MODES: Record<RoundingMode, DecimalJs.Rounding> = {
  up: 0, down: 1, ceil: 2, floor: 3, "half-up": 4, "half-down": 5, "half-even": 6,
};
const MODES = Object.keys(JS_MODES) as RoundingMode[];
const SCALES = [0, 1, 2, 6, 8, 9, 18, 27, 36, 77, 78];
const UINT256_MAX = 2n ** 256n - 1n;

describe("parseTokenUnits", () => {
  test.each<[string | number | bigint, number, bigint]>([
    ["1.5", 18, 1500000000000000000n], ["0.000000000000000001", 18, 1n], ["1.2300", 2, 123n], ["-2.5", 6, -2500000n], ["-0.00", 2, 0n],
    ["+007.10", 2, 710n], [".5", 1, 5n], ["5.", 1, 50n], ["1e3", 2, 100000n], ["1.5E-3", 4, 15n], ["100", 0, 100n], ["1000e-3", 0, 1n],
    [1.5, 2, 150n], [0.1, 18, 100000000000000000n], [1e-7, 7, 1n], [-0, 5, 0n], [Number.MAX_SAFE_INTEGER, 1, 90071992547409910n], [7n, 3, 7000n],
    ["115792089237316195423570985008687907853269984665640564039457584007913129639935", 0, UINT256_MAX],
    ["115792089237316195423570985008687907853269984665640564039457584007913129639936", 1, (UINT256_MAX + 1n) * 10n],
    ["1", 78, 10n ** 78n], ["0e999999", 2, 0n],
  ])("%p at %p decimals", (amount, decimals, units) => {
    expect(parseTokenUnits(amount, decimals)).toBe(units);
  });

  test("refuses to drop digits unless a mode is given", () => {
    expect(codeOf(() => parseTokenUnits("1.234", 2))).toBe("ERR_PRECISION_LOSS");
    expect(codeOf(() => parseTokenUnits("1e-300", 78))).toBe("ERR_PRECISION_LOSS");
    expect(parseTokenUnits("1.234", 2, { roundingMode: "ceil" })).toBe(124n);
    expect(parseTokenUnits("-1.234", 2, { roundingMode: "ceil" })).toBe(-123n);
  });

  test("amounts far below one unit round by direction only, without huge intermediates", () => {
    for (const amount of ["1e-200000", "0.09", "0.0999999"]) {
      const results = MODES.map((roundingMode) => [parseTokenUnits(amount, 0, { roundingMode }), parseTokenUnits(`-${amount}`, 0, { roundingMode })]);
      expect(results).toEqual(MODES.map((mode) => [mode === "up" || mode === "ceil" ? 1n : 0n, mode === "up" || mode === "floor" ? -1n : 0n]));
    }
  });

  test.each(["", " ", " 1", "1 ", "1,5", "1_000", "0x10", "١", "1.2.3", "--1", "NaN", "Infinity", "1e", ".", null, undefined, {}, true, Number.NaN, Infinity])(
    "rejects %p", (amount) => {
      expect(codeOf(() => parseTokenUnits(amount as string, 2))).toBe("ERR_INVALID_NUMBER");
    });

  test("rejects unsafe integers, but accepts them as text or bigint", () => {
    expect(codeOf(() => parseTokenUnits(2 ** 53, 0))).toBe("ERR_PRECISION_LOSS");
    expect(codeOf(() => parseTokenUnits(-1e21, 0))).toBe("ERR_PRECISION_LOSS");
    expect(parseTokenUnits("9007199254740993", 0)).toBe(9007199254740993n);
  });

  test("size and scale limits", () => {
    expect(parseTokenUnits("9".repeat(1024), 0)).toBe(10n ** 1024n - 1n);
    expect(parseTokenUnits(10n ** 1024n - 1n, 0)).toBe(10n ** 1024n - 1n);
    expect(parseTokenUnits("1e1023", 0)).toBe(10n ** 1023n);
    for (const run of [
      () => parseTokenUnits("9".repeat(1025), 0), () => parseTokenUnits(10n ** 1024n, 0), () => parseTokenUnits(-(10n ** 1024n), 0),
      () => parseTokenUnits("1e1024", 0), () => parseTokenUnits("1e1023", 1), () => parseTokenUnits("1e299999", 0),
      () => parseTokenUnits("1", 79), () => parseTokenUnits("1", -1), () => parseTokenUnits("1", 2, { roundingMode: "nearest" as never }),
    ]) expect(codeOf(run)).toBe("ERR_OUT_OF_RANGE");
    for (const decimals of [1.5, Number.NaN, Infinity, "2", undefined]) expect(codeOf(() => parseTokenUnits("1", decimals as number))).toBe("ERR_NOT_INTEGER");
    expect(codeOf(() => parseTokenUnits("1", 2, null as never))).toBe("ERR_INVALID_ARG_TYPE");
  });
});

describe("formatTokenUnits", () => {
  test.each<[bigint | string, number, Parameters<typeof formatTokenUnits>[2], string]>([
    [1500000000000000000n, 18, {}, "1.5"], [1n, 18, {}, "0.000000000000000001"], [0n, 18, {}, "0"], ["-0", 2, {}, "0"], [-5n, 1, {}, "-0.5"],
    ["+15", 1, {}, "1.5"], [100n, 0, {}, "100"], [100n, 2, { trimTrailingZeros: false }, "1.00"], [100n, 2, { minFractionDigits: 1 }, "1.0"],
    [120n, 2, { minFractionDigits: 2 }, "1.20"], [12300n, 4, { maxFractionDigits: 2 }, "1.23"], [12000n, 4, { maxFractionDigits: 2, trimTrailingZeros: false }, "1.20"],
    [12345n, 4, { maxFractionDigits: 2, roundingMode: "half-up" }, "1.23"], [-1n, 4, { maxFractionDigits: 2, roundingMode: "down" }, "0"],
    [-1n, 4, { maxFractionDigits: 0, roundingMode: "floor" }, "-1"], [99999n, 4, { maxFractionDigits: 0, roundingMode: "up" }, "10"],
    [UINT256_MAX, 18, {}, "115792089237316195423570985008687907853269984665640564039457.584007913129639935"],
  ])("%p / %p %j", (units, decimals, options, text) => {
    expect(formatTokenUnits(units, decimals, options)).toBe(text);
  });

  test("lossy output needs a mode and digit limits must be consistent", () => {
    expect(codeOf(() => formatTokenUnits(12345n, 4, { maxFractionDigits: 2 }))).toBe("ERR_PRECISION_LOSS");
    for (const options of [{ minFractionDigits: 3, maxFractionDigits: 2 }, { maxFractionDigits: 5 }, { minFractionDigits: 5 }, { minFractionDigits: -1 }]) {
      expect(codeOf(() => formatTokenUnits(1n, 4, options))).toBe("ERR_OUT_OF_RANGE");
    }
    expect(codeOf(() => formatTokenUnits(1n, 4, { trimTrailingZeros: 1 as never }))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => formatTokenUnits(1n, 4, { maxFractionDigits: 1.5 }))).toBe("ERR_NOT_INTEGER");
  });

  test("units must be integers", () => {
    expect(codeOf(() => formatTokenUnits(5 as never, 2))).toBe("ERR_INVALID_ARG_TYPE");
    for (const units of ["", "1.5", "1e3", " 1", "0x1"]) expect(codeOf(() => formatTokenUnits(units, 2))).toBe("ERR_INVALID_NUMBER");
    expect(codeOf(() => formatTokenUnits("1".repeat(1025), 2))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => convertTokenUnits(10n ** 1024n, 2, 2))).toBe("ERR_OUT_OF_RANGE");
  });
});

describe("convertTokenUnits", () => {
  test("scales up exactly and down only without loss", () => {
    expect(convertTokenUnits(1500000n, 6, 18)).toBe(1500000000000000000n);
    expect(convertTokenUnits("1500000000000000000", 18, 6)).toBe(1500000n);
    expect(codeOf(() => convertTokenUnits(1n, 18, 6))).toBe("ERR_PRECISION_LOSS");
    expect(convertTokenUnits(15n, 1, 0, { roundingMode: "half-even" })).toBe(2n);
    expect(convertTokenUnits(-25n, 1, 0, { roundingMode: "half-even" })).toBe(-2n);
    expect(convertTokenUnits(UINT256_MAX, 0, 78)).toBe(UINT256_MAX * 10n ** 78n);
    expect(codeOf(() => convertTokenUnits(1n, 79, 0))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => convertTokenUnits(1n, 0, 79))).toBe("ERR_OUT_OF_RANGE");
  });
});

describe("differential", () => {
  const random = createSeededRng(140_018);
  const int = (max: number): number => Math.floor(random() * max);
  const digits = (length: number): string => Array.from({ length }, () => int(10)).join("");
  const quantity = (): bigint => {
    const special = [0n, 1n, 5n, 10n, UINT256_MAX, UINT256_MAX + 1n];
    const value = int(6) === 0 ? special[int(special.length)]! : BigInt(digits(1 + int(100)));
    return int(2) === 0 ? value : -value;
  };

  /** String-only scaling: moves the decimal point without arithmetic. */
  const shiftText = (units: bigint, decimals: number): string => {
    const negative = units < 0n;
    const text = String(units).replace("-", "").padStart(decimals + 1, "0");
    const fraction = text.slice(text.length - decimals).replace(/0+$/, "");
    return `${negative ? "-" : ""}${text.slice(0, text.length - decimals)}${decimals && fraction ? `.${fraction}` : ""}`;
  };

  test("6,600 exact cases agree with string scaling and round-trip", () => {
    let cases = 0;
    for (const decimals of SCALES) {
      for (let i = 0; i < 600; i++, cases++) {
        const units = quantity();
        const text = formatTokenUnits(units, decimals);
        const zeros = text.includes(".") ? "0".repeat(int(5)) : "";
        if (text !== shiftText(units, decimals) || parseTokenUnits(text + zeros, decimals) !== units
          || convertTokenUnits(units, decimals, decimals) !== units) expect({ units, decimals, text }).toBe("agreement");
        const target = SCALES[int(SCALES.length)]!;
        if (target >= decimals && convertTokenUnits(convertTokenUnits(units, decimals, target), target, decimals) !== units) {
          expect({ units, decimals, target }).toBe("exact round trip");
        }
      }
    }
    expect(cases).toBe(6600);
  });

  test("7,700 rounded cases agree with decimal.js in every mode, including ties", () => {
    let cases = 0;
    let ties = 0;
    for (const decimals of SCALES) {
      for (const roundingMode of MODES) {
        for (let i = 0; i < 100; i++, cases++) {
          const isTie = int(3) === 0;
          if (isTie) ties++;
          const amount = `${int(2) ? "-" : ""}${digits(1 + int(40))}.${digits(decimals)}${isTie ? "5" : digits(1 + int(20))}`;
          const expected = new Big(amount).mul(new Big(10).pow(decimals)).toDecimalPlaces(0, JS_MODES[roundingMode]);
          const options = { roundingMode };
          const actual = [parseTokenUnits(amount, decimals, options)];
          const scale = amount.split(".")[1]!.length;
          if (scale <= 78) {
            const units = BigInt(amount.replace(".", ""));
            actual.push(convertTokenUnits(units, scale, decimals, options));
            actual.push(parseTokenUnits(formatTokenUnits(units, scale, { ...options, maxFractionDigits: decimals }), decimals));
          }
          for (const value of actual) if (value !== BigInt(expected.toFixed())) expect({ amount, decimals, roundingMode, value }).toBe(expected.toFixed());
        }
      }
    }
    expect(cases).toBe(7700);
    expect(ties).toBeGreaterThan(2000);
  });
});

test("signed units and decimal punctuation do not consume the digit budget", () => {
  expect(() => {
    const max = "9".repeat(1024);
    for (const sign of ["+", "-"]) {
      const value = BigInt(sign + max);
      expect(convertTokenUnits(sign + max, 18, 18)).toBe(value);
      expect(parseTokenUnits(sign + max + "e-18", 18)).toBe(value);
      expect(parseTokenUnits(formatTokenUnits(value, 18), 18)).toBe(value);
      expect(codeOf(() => convertTokenUnits(value, 0, 1))).toBe("ERR_OUT_OF_RANGE");
      expect(codeOf(() => parseTokenUnits(sign + max + ".0", 0))).toBe("ERR_OUT_OF_RANGE");
    }
    expect(codeOf(() => parseTokenUnits("0".repeat(2048), 0))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => parseTokenUnits("0".repeat(1025), 0))).toBe("ERR_OUT_OF_RANGE");
    expect(parseTokenUnits("0".repeat(1023) + ".1", 1)).toBe(1n);
  }).not.toThrow();
});

test("seed 143 covers exact signed scaling and fixed and trimmed decimal round trips", () => {
  expect(() => {
    let state = 143;
    const lengths = [1, 2, 77, 78, 79, 255, 256, 512, 1022, 1023, 1024];
    for (let i = 0; i < 10000; i++) {
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const length = i % 2 ? lengths[i % lengths.length]! : state % 1024 + 1;
      const scale = SCALES[Math.floor(i / 11) % SCALES.length]!;
      const digits = String(state || 1).repeat(1024).slice(0, length);
      const signed = (state & 256 ? "-" : "+") + digits;
      const units = BigInt(signed);
      const padded = digits.padStart(scale + 1, "0");
      const expected = (units < 0n ? "-" : "") + (scale ? padded.slice(0, -scale) + "." + padded.slice(-scale) : padded);
      const fixed = formatTokenUnits(signed, scale, { trimTrailingZeros: false });
      if (fixed !== expected || parseTokenUnits(fixed, scale) !== units ||
          parseTokenUnits(formatTokenUnits(units, scale), scale) !== units ||
          convertTokenUnits(signed, scale, scale) !== units) throw new Error("Round trip mismatch at " + i);
    }
  }).not.toThrow();
});
