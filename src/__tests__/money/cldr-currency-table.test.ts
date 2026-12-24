import { getCountryCurrencies } from "../../modules/formatter/currency";
import { isSupportedCurrency } from "../../modules/formatter/country-currencies";

describe("v1.2.3 compact lazy CLDR currency table", () => {
  it("preserves single-currency, multi-currency and unknown region lookups with fresh array copies", () => {
    expect(getCountryCurrencies("VN")).toEqual(["VND"]);
    expect(getCountryCurrencies("US")).toEqual(["USD"]);
    expect(getCountryCurrencies("BT")).toEqual(["BTN", "INR"]);
    expect(getCountryCurrencies("HT")).toEqual(["HTG", "USD"]);
    expect(getCountryCurrencies("LS")).toEqual(["ZAR", "LSL"]);
    expect(getCountryCurrencies("NA")).toEqual(["NAD", "ZAR"]);
    expect(getCountryCurrencies("PA")).toEqual(["PAB", "USD"]);
    expect(getCountryCurrencies("PS")).toEqual(["ILS", "JOD"]);
    expect(getCountryCurrencies("ZW")).toEqual(["ZWG", "USD"]);
    expect(getCountryCurrencies("ZZ")).toEqual([]);

    // Must return a fresh array so caller mutation cannot corrupt internal cache.
    const first = getCountryCurrencies("ZW");
    first.push("FAKE");
    expect(getCountryCurrencies("ZW")).toEqual(["ZWG", "USD"]);
  });

  it("matches active legal-tender ISO 4217 codes in O(1) without loading region map", () => {
    for (const code of ["USD", "EUR", "VND", "JPY", "GBP", "ZWG", "XCG", "CHF", "AUD", "SGD"]) {
      expect(isSupportedCurrency(code)).toBe(true);
    }
    for (const invalid of ["", "usd", "XXX", "PTS", "ZZZ", "BTC"]) {
      expect(isSupportedCurrency(invalid)).toBe(false);
    }
  });
});
