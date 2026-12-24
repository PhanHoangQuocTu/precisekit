import { formatCurrency, getCurrencyName, getCurrencySymbol } from "../../index";

describe("v0.7.3 currency code validation", () => {
  it("accepts custom three-letter codes in any case", () => {
    // Intl separates code and amount with a runtime-dependent (often non-breaking) space.
    const plain = (text: string) => text.replace(/\s/g, " ");
    expect(plain(formatCurrency(1234.5, "XYZ"))).toBe("XYZ 1,234.50");
    expect(plain(formatCurrency(1234.5, "xyz"))).toBe("XYZ 1,234.50");
    expect(getCurrencySymbol("xyz")).toBe("XYZ");
    expect(getCurrencyName("xyz")).toBe("XYZ");
  });

  it("rejects malformed codes and reports the received value", () => {
    expect(() => formatCurrency(1, "USDT")).toThrow('three-letter ISO 4217 code, received "USDT"');
    expect(() => formatCurrency(1, "US1")).toThrow(RangeError);
    expect(() => formatCurrency(1, "")).toThrow('received ""');
    expect(() => formatCurrency(1, null as never)).toThrow("currency must be a string, received null");
  });
});
