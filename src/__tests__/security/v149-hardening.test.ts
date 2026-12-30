import {
  constantTimeEqual,
  deleteByPath,
  isSafeRelativePath,
  parseDuration,
  parseQueryString,
  sanitizeFilename,
  sanitizeUrlForLogging,
  setByPath,
  unflattenObject,
} from "../../index";
import { codeOf } from "../_helpers/code";

const RESERVED_CHECK = /^(?:CON|PRN|AUX|NUL|CONIN\$|CONOUT\$|COM[1-9¹²³]|LPT[1-9¹²³])\s*(?:\.|$)/i;

describe("PK149-001: setByPath bounded array growth", () => {
  test("rejects huge sparse array index writes and leaves input untouched", () => {
    const empty: Record<string, unknown> = {};
    expect(codeOf(() => setByPath(empty, "tags[4294967294]", 1))).toBe("ERR_OUT_OF_RANGE");
    expect(empty).toEqual({});

    const rootArr = [1, 2];
    expect(codeOf(() => setByPath(rootArr, "4294967294", 1))).toBe("ERR_OUT_OF_RANGE");
    expect(rootArr).toEqual([1, 2]);

    const nested = { a: [10] };
    expect(codeOf(() => setByPath(nested, "a[10002]", 99))).toBe("ERR_OUT_OF_RANGE");
    expect(nested).toEqual({ a: [10] });
  });

  test("allows growth up to length + 10_000 and rejects length + 10_001", () => {
    const fromNew = setByPath({} as { tags?: number[] }, "tags[10000]", 7);
    expect(fromNew.tags?.length).toBe(10_001);
    expect(fromNew.tags?.[10_000]).toBe(7);
    expect(codeOf(() => setByPath({}, "tags[10001]", 7))).toBe("ERR_OUT_OF_RANGE");

    const base = [1, 2, 3];
    const atBoundary = setByPath(base, "10003", 9);
    expect(atBoundary.length).toBe(10_004);
    expect(atBoundary[10_003]).toBe(9);
    expect(codeOf(() => setByPath(base, "10004", 9))).toBe("ERR_OUT_OF_RANGE");
  });

  test("blocks huge length bypass while allowing shrinking and bounded growth", () => {
    const box = { a: [1, 2, 3] };
    expect(codeOf(() => setByPath(box, "a.length", 4_294_967_295))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => setByPath(box, "a.length", 10_004))).toBe("ERR_OUT_OF_RANGE");
    expect(box.a).toEqual([1, 2, 3]);

    const shrunk = setByPath(box, "a.length", 1);
    expect(shrunk.a).toEqual([1]);

    const grown = setByPath(box, "a.length", 10_003);
    expect(grown.a.length).toBe(10_003);
  });

  test("still writes into large pre-existing arrays and appends at the end", () => {
    const large = Array.from({ length: 50_000 }, (_, i) => i);
    const updated = setByPath(large, "49999", -1);
    expect(updated[49_999]).toBe(-1);
    expect(large[49_999]).toBe(49_999);

    const appended = setByPath(large, "50000", 50_000);
    expect(appended.length).toBe(50_001);
    expect(appended[50_000]).toBe(50_000);
  });

  test("unflattenObject creates plain objects (not arrays) and deleteByPath does not grow arrays", () => {
    const unflattened = unflattenObject({ "tags.4294967294": 1 });
    expect(Array.isArray(unflattened["tags"])).toBe(false);
    expect(unflattened).toEqual({ tags: { "4294967294": 1 } });

    const del = deleteByPath({ tags: [1, 2] }, "tags[4294967294]");
    expect(del.tags).toEqual([1, 2]);
  });
});

describe("PK149-002: parseDuration linear-time regex", () => {
  test("parses valid duration separators and rejects long invalid whitespace quickly", () => {
    expect(parseDuration("1h 2m 3s")).toBe(3_723_000);
    expect(parseDuration("1h, 2m")).toBe(3_720_000);
    expect(parseDuration("1h and 2m")).toBe(3_720_000);
    expect(parseDuration("2 days, 4 hours")).toBe(187_200_000);
    expect(parseDuration("1h" + " ".repeat(100_000) + "2m")).toBe(3_720_000);

    const start35k = performance.now();
    expect(codeOf(() => parseDuration("1h" + " ".repeat(35_000) + "!"))).toBe("ERR_INVALID_FORMAT");
    expect(performance.now() - start35k).toBeLessThan(250);

    const start100k = performance.now();
    expect(codeOf(() => parseDuration("1h" + " ".repeat(100_000) + "!"))).toBe("ERR_INVALID_FORMAT");
    expect(performance.now() - start100k).toBeLessThan(500);
  });
});

describe("PK149-003: parseQueryString linear repeated keys", () => {
  test("handles 2, 3, interleaved, and 80,000 repeated keys in linear time while rejecting unsafe keys", () => {
    expect(parseQueryString("a=1&a=2")).toEqual({ a: ["1", "2"] });
    expect(parseQueryString("a=1&b=x&a=2&a=3&b=y")).toEqual({ a: ["1", "2", "3"], b: ["x", "y"] });
    expect(Object.getPrototypeOf(parseQueryString("a=1&a=2"))).toBeNull();
    expect(codeOf(() => parseQueryString("__proto__=1&__proto__=2"))).toBe("ERR_UNSAFE_KEY");

    const started = performance.now();
    const parsed = parseQueryString("a=1&".repeat(80_000));
    const elapsed = performance.now() - started;
    expect(Array.isArray(parsed["a"])).toBe(true);
    expect((parsed["a"] as string[]).length).toBe(80_000);
    expect(elapsed).toBeLessThan(500);
  });
});

describe("PK149-004: sanitizeUrlForLogging expanded default sensitive keys", () => {
  const DEFAULT_KEYS = [
    "token", "access_token", "refresh_token", "id_token", "auth_token", "csrf_token", "jwt", "authorization", "auth", "code", "code_verifier",
    "password", "passwd", "pwd", "secret", "client_secret", "client_assertion", "assertion", "private_key", "api_key", "api-key", "apikey", "x-api-key",
    "session", "session_id", "sessionid", "sid", "signature", "sig", "x-amz-signature", "x-amz-credential", "x-amz-security-token",
    "x-goog-signature", "x-goog-credential",
  ];

  test("redacts every default sensitive query key case-insensitively and preserves non-sensitive params", () => {
    for (const key of DEFAULT_KEYS) {
      const lowerUrl = new URL(sanitizeUrlForLogging(`https://example.com/cb?${key}=topsecret&page=1`));
      expect(lowerUrl.searchParams.get(key)).toBe("[REDACTED]");
      expect(lowerUrl.searchParams.get("page")).toBe("1");

      const upperKey = key.toUpperCase();
      const upperUrl = new URL(sanitizeUrlForLogging(`https://example.com/cb?${upperKey}=topsecret`));
      expect(upperUrl.searchParams.get(upperKey)).toBe("[REDACTED]");
    }

    // Generic keys remain unredacted unless configured explicitly.
    const generic = new URL(sanitizeUrlForLogging("https://example.com/?key=abc&state=xyz&page=1"));
    expect(generic.searchParams.get("key")).toBe("abc");
    expect(generic.searchParams.get("state")).toBe("xyz");
    expect(generic.searchParams.get("page")).toBe("1");

    // Explicit sensitiveQueryKeys replaces the default list.
    const custom = new URL(
      sanitizeUrlForLogging("https://example.com/?key=abc&refresh_token=keep", {
        sensitiveQueryKeys: ["key"],
      }),
    );
    expect(custom.searchParams.get("key")).toBe("[REDACTED]");
    expect(custom.searchParams.get("refresh_token")).toBe("keep");
  });
});

describe("PK149-007 & PK149-008: sanitizeFilename reserved names, UTF-8 byte cap, and fallback validation", () => {
  test("never emits Windows reserved device names before or after truncation", () => {
    expect(RESERVED_CHECK.test(sanitizeFilename("CONx", { maxLength: 3 }))).toBe(false);
    expect(RESERVED_CHECK.test(sanitizeFilename("NULab.txt", { maxLength: 7 }))).toBe(false);
    expect(RESERVED_CHECK.test(sanitizeFilename("CON .txt"))).toBe(false);
    expect(RESERVED_CHECK.test(sanitizeFilename("COM¹.txt"))).toBe(false);
    expect(RESERVED_CHECK.test(sanitizeFilename("COM².txt"))).toBe(false);
    expect(RESERVED_CHECK.test(sanitizeFilename("COM³.txt"))).toBe(false);
    expect(RESERVED_CHECK.test(sanitizeFilename("LPT¹.txt"))).toBe(false);
    expect(RESERVED_CHECK.test(sanitizeFilename("LPT².txt"))).toBe(false);
    expect(RESERVED_CHECK.test(sanitizeFilename("LPT³.txt"))).toBe(false);
    expect(RESERVED_CHECK.test(sanitizeFilename("CONIN$"))).toBe(false);
    expect(RESERVED_CHECK.test(sanitizeFilename("CONOUT$.log"))).toBe(false);

    // Exhaustive maxLength 1..9 check
    for (const input of ["CONx", "NULab.txt", "COM1x.y"]) {
      for (let maxLength = 1; maxLength <= 9; maxLength++) {
        const out = sanitizeFilename(input, { maxLength });
        expect(out.length).toBeGreaterThan(0);
        expect(Array.from(out).length).toBeLessThanOrEqual(maxLength);
        expect(RESERVED_CHECK.test(out)).toBe(false);
      }
    }

    // Prefix trims edge dots/spaces from replacement, falling back to "_"
    expect(sanitizeFilename("CON", { replacement: " .-. " })).toBe("-CON");
    expect(sanitizeFilename("CON", { replacement: " . . " })).toBe("_CON");
  });

  test("enforces 255 UTF-8 byte ceiling by default, preserves explicit maxLength, and validates fallback", () => {
    const viName = sanitizeFilename("ế".repeat(255));
    expect(Buffer.byteLength(viName, "utf8")).toBeLessThanOrEqual(255);
    expect(Array.from(viName).length).toBe(85);

    const viWithExt = sanitizeFilename("ế".repeat(255) + ".txt");
    expect(Buffer.byteLength(viWithExt, "utf8")).toBeLessThanOrEqual(255);
    expect(viWithExt.endsWith(".txt")).toBe(true);

    const emojiName = sanitizeFilename("🚀".repeat(100));
    expect(Buffer.byteLength(emojiName, "utf8")).toBeLessThanOrEqual(255);
    expect(Array.from(emojiName).every((ch) => ch === "🚀")).toBe(true);

    const emojiWithExt = sanitizeFilename("🚀".repeat(100) + ".png");
    expect(Buffer.byteLength(emojiWithExt, "utf8")).toBeLessThanOrEqual(255);
    expect(emojiWithExt.endsWith(".png")).toBe(true);

    // Explicit maxLength applies code point limit only
    const explicit = sanitizeFilename("ế".repeat(300), { maxLength: 280 });
    expect(Array.from(explicit).length).toBe(280);
    expect(Buffer.byteLength(explicit, "utf8")).toBe(840);

    // Dot/space-only fallback rejected
    for (const badFallback of [".", "..", "... ", " . . "]) {
      expect(codeOf(() => sanitizeFilename("a", { fallback: badFallback }))).toBe("ERR_INVALID_ARG_VALUE");
    }

    // Truncating to empty yields "_"
    expect(sanitizeFilename("..a", { fallback: " .a", maxLength: 1 })).toBe("a");
    expect(sanitizeFilename("...", { fallback: " .a", maxLength: 1 })).toBe("_");
  });
});

describe("PK149-009: constantTimeEqual unpaired UTF-16 surrogates", () => {
  test("distinguishes distinct unpaired surrogates and U+FFFD while preserving Uint8Array behavior", () => {
    expect(constantTimeEqual("\ud800", "\udbff")).toBe(false);
    expect(constantTimeEqual("\ud800", "\ufffd")).toBe(false);
    expect(constantTimeEqual("\ud800", "\ud800")).toBe(true);
    expect(constantTimeEqual("a", "ab")).toBe(false);
    expect(constantTimeEqual("", "")).toBe(true);
    expect(constantTimeEqual("🚀", "🚀")).toBe(true);
    expect(constantTimeEqual("🚀", "🛰")).toBe(false);
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true);
    expect(constantTimeEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false);
  });
});

describe("PK149-010: isSafeRelativePath dot/space segment rejection", () => {
  test("rejects segments made only of dots and spaces while keeping valid relative paths", () => {
    for (const unsafe of ["a/.. /b", "a/ ../b", "a/.../b", "a/. /b", ".. ", " ..", "...", ". "]) {
      expect(isSafeRelativePath(unsafe)).toBe(false);
    }
    for (const safe of ["uploads/2026/report.pdf", ".env", "a..b", "dir/.env/a..b"]) {
      expect(isSafeRelativePath(safe)).toBe(true);
    }
  });
});
