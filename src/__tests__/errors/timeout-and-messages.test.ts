import { formatMoney, getCountryCurrencies, hasErrorCode, parseQueryString, toNumber, withTimeout } from "../../index";

const messageOf = (run: () => unknown): string => {
  try { run(); } catch (error) { return (error as Error).message; }
  return "";
};

describe("v0.8.1 messages and TimeoutError code", () => {
  it("reports the received value in validation messages", () => {
    expect(messageOf(() => getCountryCurrencies(1 as never))).toBe("countryCode must be a string, received 1");
    expect(messageOf(() => getCountryCurrencies("VNM"))).toBe('countryCode must be a two-letter region code, received "VNM"');
    expect(messageOf(() => parseQueryString(5 as never))).toBe("query must be a string, received 5");
    expect(messageOf(() => toNumber(Infinity))).toBe("value must be a finite number, received Infinity");
    expect(messageOf(() => formatMoney("1", { currency: "ZZZ" }))).toBe('Unsupported currency: "ZZZ"');
    expect(messageOf(() => formatMoney("1", { currency: "USD", roundingMode: "nearest" as never })))
      .toBe('Invalid roundingMode: "nearest"');
  });

  it("gives withTimeout's TimeoutError a code and keeps its name", async () => {
    const error = await withTimeout(new Promise<never>(() => undefined), 1).catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).name).toBe("TimeoutError");
    expect(hasErrorCode(error, "ERR_TIMEOUT")).toBe(true);
  });

  it("leaves abort reasons without a code", async () => {
    const controller = new AbortController();
    const pending = withTimeout(new Promise<never>(() => undefined), 1000, { signal: controller.signal }).catch((reason: unknown) => reason);
    controller.abort();
    expect(hasErrorCode(await pending)).toBe(false);
  });
});
