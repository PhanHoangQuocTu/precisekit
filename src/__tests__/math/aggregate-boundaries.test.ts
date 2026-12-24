import { maxBig, median, medianBig, minBig, sumValueInArray } from "../../index";

test("aggregate fallback rejects nonfinite tails and sparse extrema", () => {
  expect(() => sumValueInArray([0.1, Number.NaN])).toThrow();
  const sparse = [1, 2];
  sparse.length = 3;
  expect(() => minBig(sparse)).toThrow();
  expect(() => maxBig(sparse)).toThrow();
  expect(maxBig([-10, 0n, "9007199254740993.001"])).toBe("9007199254740993.001");
  expect(median([-0])).toBe(0);
  expect(medianBig(["-1.01", 0n])).toBe("-0.505");
});
