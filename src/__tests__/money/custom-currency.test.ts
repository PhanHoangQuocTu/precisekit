import {
  addMoney, allocateMoney, calculateTax, compareMoney, convertMoney, formatMoney, fromMinorUnits, hasErrorCode,
  multiplyMoney, roundMoney, sumMoney, toMinorUnits,
} from "../../index";

const plain = (text: string) => text.replace(/\s/g, " ");
const catchError = (run: () => unknown): unknown => {
  try { run(); } catch (error) { return error; }
  return undefined;
};

describe("v0.8.2 custom currency via fractionDigits", () => {
  const xyz = { currency: "XYZ", fractionDigits: 3 };

  it("keeps rejecting unknown codes when fractionDigits is omitted", () => {
    const error = catchError(() => toMinorUnits("1", { currency: "XYZ" }));
    expect(error).toBeInstanceOf(RangeError);
    expect((error as Error).message).toBe('Unsupported currency: "XYZ"');
    expect(hasErrorCode(error, "ERR_OUT_OF_RANGE")).toBe(true);
  });

  it("does not change supported currencies", () => {
    expect(toMinorUnits("12.34", { currency: "USD" })).toBe(1234n);
    expect(toMinorUnits("1234", { currency: "VND" })).toBe(1234n);
    expect(toMinorUnits("12.34", { currency: "USD", fractionDigits: 2 })).toBe(1234n);
  });

  it("runs the money helpers with a custom scale", () => {
    expect(toMinorUnits("1.234", xyz)).toBe(1234n);
    expect(fromMinorUnits(1234n, xyz)).toBe("1.234");
    expect(addMoney("1.100", "0.200", xyz)).toBe("1.300");
    expect(sumMoney(["1.001", "2.002"], xyz)).toBe("3.003");
    expect(multiplyMoney("2.500", "3", xyz)).toBe("7.500");
    expect(compareMoney("1.001", "1.002", xyz)).toBe(-1);
    expect(allocateMoney("0.010", [1, 1, 1], xyz)).toEqual(["0.004", "0.003", "0.003"]);
    expect(calculateTax("100", "0.1", { ...xyz, mode: "exclusive" }).total).toBe("110.000");
    expect(roundMoney("1.2345", { ...xyz, roundingMode: "half-even" })).toBe("1.234");
    expect(plain(formatMoney("1234.5", { ...xyz, locale: "en-US" }))).toBe("XYZ 1,234.500");
  });

  it("supports zero and eighteen digits", () => {
    expect(toMinorUnits("5", { currency: "PTS", fractionDigits: 0 })).toBe(5n);
    expect(toMinorUnits("1", { currency: "ETH", fractionDigits: 18 })).toBe(10n ** 18n);
  });

  it("requires explicit rounding for excess precision, like other currencies", () => {
    expect(() => toMinorUnits("1.2345", xyz)).toThrow("provide roundingMode");
    expect(toMinorUnits("1.2345", { ...xyz, roundingMode: "half-up" })).toBe(1235n);
  });

  it("converts between a custom and a standard currency", () => {
    expect(convertMoney("1.000", "2", { from: "XYZ", fromFractionDigits: 3, to: "USD" })).toBe("2.00");
    expect(convertMoney("1.00", "0.5", { from: "USD", to: "XYZ", toFractionDigits: 3 })).toBe("0.500");
  });

  it("validates fractionDigits and the custom code with coded errors", () => {
    const type = catchError(() => toMinorUnits("1", { currency: "XYZ", fractionDigits: "3" as never }));
    expect(type).toBeInstanceOf(TypeError);
    expect(hasErrorCode(type, "ERR_INVALID_ARG_TYPE")).toBe(true);
    for (const bad of [-1, 19, 1.5, NaN]) {
      const range = catchError(() => toMinorUnits("1", { currency: "XYZ", fractionDigits: bad }));
      expect(range).toBeInstanceOf(RangeError);
      expect(hasErrorCode(range, "ERR_OUT_OF_RANGE")).toBe(true);
    }
    const code = catchError(() => toMinorUnits("1", { currency: "USDT", fractionDigits: 6 }));
    expect(code).toBeInstanceOf(RangeError);
    expect(hasErrorCode(code, "ERR_INVALID_ARG_VALUE")).toBe(true);
    const conflict = catchError(() => toMinorUnits("1", { currency: "USD", fractionDigits: 3 }));
    expect((conflict as Error).message).toBe("fractionDigits 3 conflicts with the standard scale 2 of USD");
    expect(hasErrorCode(conflict, "ERR_INVALID_ARG_VALUE")).toBe(true);
  });
});
