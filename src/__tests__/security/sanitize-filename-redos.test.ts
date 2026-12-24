import { sanitizeFilename } from "../../modules/security";

describe("v1.2.1 security fix: linear-time sanitizeFilename (ReDoS prevention)", () => {
  it("handles hostile long runs of tabs, spaces and dots in linear time", () => {
    const cases: Array<[string, string]> = [
      [`${"\t".repeat(50_000)}report.pdf`, "report.pdf"],
      [`${".".repeat(50_000)}report.pdf`, "report.pdf"],
      [`${" . ".repeat(20_000)}invoice.txt${" . ".repeat(20_000)}`, "invoice.txt"],
      [`report${".".repeat(50_000)}`, "report"],
      [`${"\u00A0\u2003\uFEFF.".repeat(10_000)}doc`, "doc"],
      [`${".".repeat(50_000)}`, "file"],
    ];

    const start = Date.now();
    for (const [input, expected] of cases) {
      expect(sanitizeFilename(input)).toBe(expected);
    }
    const elapsedMs = Date.now() - start;
    // Linear O(n) execution finishes in a few milliseconds; quadratic backtracking would stall for seconds.
    expect(elapsedMs).toBeLessThan(1000);
  });

  it("trims trailing dots and Unicode whitespace cleanly after maxLength truncation", () => {
    expect(sanitizeFilename("hello   ...   .pdf", { maxLength: 10 })).toBe("hello.pdf");
    expect(sanitizeFilename("abc.....def", { maxLength: 5 })).toBe("a.def");
    expect(sanitizeFilename("abc.....defghij", { maxLength: 5 })).toBe("abc");
    expect(sanitizeFilename(".....\u00A0\u2003a.b", { maxLength: 10 })).toBe("a.b");
    expect(sanitizeFilename("a.....txt", { maxLength: 5 })).toBe("a.txt");
    expect(sanitizeFilename(" . . . ", { fallback: "untitled" })).toBe("untitled");
  });
});
