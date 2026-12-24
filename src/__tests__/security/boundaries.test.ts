import { getSafeRedirectTarget, isSafeRedirectUrl, parseCsv, sanitizeUrlForLogging } from "../../index";

test("redirect rules require bare origins and validate fallback independently", () => {
  expect(isSafeRedirectUrl("https://example.org")).toBe(false);
  for (const origin of ["invalid", "https://example.org/path", "https://name@example.org",
    "https://:pass@example.org", "https://example.org/?q", "https://example.org/#f", "ftp://example.org"]) {
    expect(isSafeRedirectUrl("https://example.org", { allowedOrigins: [origin] })).toBe(false);
  }
  expect(getSafeRedirectTarget(null, { fallback: "/" })).toBe("/");
  expect(isSafeRedirectUrl("/", Object.create(null, { allowRelative: { value: 1 } }))).toBe(false);
});

test("logging validates options and matches case-sensitive query keys", () => {
  expect(sanitizeUrlForLogging("https://example.org/?A=1&a=2#x", {
    sensitiveQueryKeys: ["A"], caseSensitive: true, replacement: "hidden", preserveFragment: true,
  })).toBe("https://example.org/?A=hidden&a=2#x");
  for (const invalid of [{ sensitiveQueryKeys: [0] }, { caseSensitive: "" }, { preserveFragment: 1 }, { replacement: false }]) {
    expect(Reflect.apply(sanitizeUrlForLogging, null, ["https://example.org/", invalid])).toBe("[INVALID_URL]");
  }
  expect(Reflect.apply(sanitizeUrlForLogging, null, [123])).toBe("[INVALID_URL]");
});

test("CSV supports CR-only records and rejects non-string delimiters", () => {
  expect(parseCsv("a\rb\r", { headers: true })).toEqual([{ a: "b" }]);
  expect(() => Reflect.apply(parseCsv, null, ["a", { delimiter: 1 }])).toThrow(TypeError);
});
