import { encodeUtf8, utf8ByteLength } from "../../utils/utf8";
import { stringifyCsv } from "../../modules/security";
import { codeOf } from "../_helpers/code";

const encoder = new TextEncoder();

describe("utf8ByteLength", () => {
  const samples = [
    "",
    "hello, world",
    "\x00\x7f",
    "\u0080\u07ff",
    "café £ ñ",
    "\u0800\ud7ff\ue000\uffff",
    "Tiếng Việt 1.000₫ 中文",
    "🚀",
    "𝄞🎵",
    "👨‍👩‍👧‍👦",
    "\uD800",
    "\uD800a",
    "\uD800\uD800",
    "\uDC00",
    "\uDC00\uD800",
    "a\uD83D\uDE80b\uD800c\uDC00d",
  ];

  test.each(samples)("matches TextEncoder and encodeUtf8 for %j", (sample) => {
    const expected = encoder.encode(sample).byteLength;
    expect(utf8ByteLength(sample)).toBe(expected);
    expect(encodeUtf8(sample).byteLength).toBe(expected);
  });

  test("enforces exact 4-byte surrogate-pair budget in stringifyCsv", () => {
    // "🚀" is 4 UTF-8 bytes (2 UTF-16 code units).
    expect(stringifyCsv([["🚀"]], { maxBytes: 4 })).toBe("🚀");
    expect(codeOf(() => stringifyCsv([["🚀"]], { maxBytes: 3 }))).toBe("ERR_OUT_OF_RANGE");
    // Unpaired high surrogate encodes as U+FFFD (3 UTF-8 bytes).
    expect(stringifyCsv([["\uD800"]], { maxBytes: 3 })).toBe("\uD800");
    expect(codeOf(() => stringifyCsv([["\uD800"]], { maxBytes: 2 }))).toBe("ERR_OUT_OF_RANGE");
  });
});
