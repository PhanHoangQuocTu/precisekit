import { decodeBase32, decodeBase58, decodeHex, encodeBase32, encodeBase58, encodeHex } from "../../modules/crypto";
import { createSeededRng } from "../_helpers/money-oracle";
import { codeOf } from "../_helpers/code";

const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text);
const plain = (bytes: Uint8Array): number[] => Array.from(bytes);

/** Independent Base-N conversion through one big integer. */
const bigIntBase58 = (bytes: Uint8Array, alphabet: string): string => {
  let value = 0n;
  for (const byte of bytes) value = value * 256n + BigInt(byte);
  let out = "";
  for (; value > 0n; value /= 58n) out = alphabet[Number(value % 58n)] + out;
  for (const byte of bytes) {
    if (byte !== 0) break;
    out = alphabet[0] + out;
  }
  return out;
};

const BITCOIN = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const RIPPLE = "rpshnaf39wBUDNEGHJKLM4PQRST7VWXYZ2bcdeCg65jkm8oFqi1tuvAxyz";

describe("Base32", () => {
  const vectors: [string, string][] = [
    ["", ""], ["f", "MY======"], ["fo", "MZXQ===="], ["foo", "MZXW6==="],
    ["foob", "MZXW6YQ="], ["fooba", "MZXW6YTB"], ["foobar", "MZXW6YTBOI======"],
  ];
  test.each(vectors)("RFC 4648 vector %j", (text, encoded) => {
    expect(encodeBase32(text)).toBe(encoded);
    expect(encodeBase32(utf8(text), { padding: false })).toBe(encoded.replace(/=+$/, ""));
    expect(plain(decodeBase32(encoded))).toEqual(plain(utf8(text)));
    expect(plain(decodeBase32(encoded.replace(/=+$/, "").toLowerCase()))).toEqual(plain(utf8(text)));
  });

  test("Crockford alphabet is separate, unpadded by default and accepts only its own aliases", () => {
    expect(encodeBase32("foobar", { alphabet: "crockford" })).toBe("CSQPYRK1E8");
    expect(encodeBase32("f", { alphabet: "crockford", padding: true })).toBe("CR======");
    expect(plain(decodeBase32("csqpyrkle8", { alphabet: "crockford" }))).toEqual(plain(utf8("foobar")));
    expect(plain(decodeBase32("OO", { alphabet: "crockford" }))).toEqual([0]);
    expect(codeOf(() => decodeBase32("CU", { alphabet: "crockford" }))).toBe("ERR_INVALID_FORMAT");
    expect(codeOf(() => decodeBase32("M1======"))).toBe("ERR_INVALID_FORMAT");
  });

  test.each(["M", "MZX", "MZXW6Y", "MY=====", "MY=======", "MY=", "=", "========", "MZXW6YTB========", "M Y=====", "MY======\n", "MÝ"])(
    "rejects malformed %j", (text) => {
      expect(codeOf(() => decodeBase32(text))).toBe("ERR_INVALID_FORMAT");
    });

  test("rejects non-zero trailing bits for every partial length", () => {
    for (const text of ["MZ", "MZXR", "MZXW7", "MZXW6YR"]) expect(codeOf(() => decodeBase32(text))).toBe("ERR_INVALID_FORMAT");
  });
});

describe("Base58", () => {
  test("known vectors", () => {
    expect(encodeBase58("Hello World!")).toBe("2NEpo7TZRRrLZSi2U");
    expect(encodeBase58(decodeHex("0000287fb4cd"))).toBe("11233QC4");
    expect(encodeBase58("The quick brown fox jumps over the lazy dog.")).toBe("USm3fpXnKG5EUBx2ndxBDMPVciP5hGey2Jh4NDv6gmeo1LkMeiKrLJUUBk6Z");
  });

  test("matches big-integer arithmetic and round-trips for both alphabets", () => {
    const random = createSeededRng(58);
    for (let i = 0; i < 2000; i++) {
      const bytes = Uint8Array.from({ length: Math.floor(random() * 80) }, () => Math.floor(random() * 256));
      bytes.fill(0, 0, Math.floor(random() * 4));
      for (const [alphabet, symbols] of [["bitcoin", BITCOIN], ["ripple", RIPPLE]] as const) {
        const encoded = encodeBase58(bytes, { alphabet });
        expect(encoded).toBe(bigIntBase58(bytes, symbols));
        expect(plain(decodeBase58(encoded, { alphabet }))).toEqual(plain(bytes));
      }
    }
  });

  test("keeps leading zero bytes, including all-zero and empty input", () => {
    for (const length of [0, 1, 2, 32, 4096]) {
      expect(encodeBase58(new Uint8Array(length))).toBe("1".repeat(length));
      expect(encodeBase58(new Uint8Array(length), { alphabet: "ripple" })).toBe("r".repeat(length));
      expect(decodeBase58("1".repeat(length)).length).toBe(length);
    }
    expect(plain(decodeBase58("112"))).toEqual([0, 0, 1]);
  });

  test("size limits hold on both sides of the boundary", () => {
    const largest = new Uint8Array(4096).fill(255);
    expect(plain(decodeBase58(encodeBase58(largest)))).toEqual(plain(largest));
    expect(codeOf(() => encodeBase58(new Uint8Array(4097)))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => encodeBase58("é".repeat(2049)))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => encodeBase58("a".repeat(4097)))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => decodeBase58("1".repeat(4097)))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => decodeBase58("z".repeat(10_000_000)))).toBe("ERR_OUT_OF_RANGE");
    expect(plain(decodeBase58("5Q", { maxBytes: 1 }))).toEqual([255]);
    expect(codeOf(() => decodeBase58("5R", { maxBytes: 1 }))).toBe("ERR_OUT_OF_RANGE");
  });

  test.each(["0", "O", "I", "l", " 2", "2é"])("rejects %j", (text) => {
    expect(codeOf(() => decodeBase58(text))).toBe("ERR_INVALID_FORMAT");
  });
});

describe("hex", () => {
  test("encodes canonically and decodes either case", () => {
    expect(encodeHex(Uint8Array.of(0, 15, 222, 173))).toBe("000fdead");
    expect(encodeHex("é", { prefix: true })).toBe("0xc3a9");
    expect(plain(decodeHex("0xDEad"))).toEqual([222, 173]);
    expect(plain(decodeHex("0xDEad", { prefix: "required" }))).toEqual([222, 173]);
    expect(plain(decodeHex("DEad", { prefix: "forbidden" }))).toEqual([222, 173]);
    expect(decodeHex("").length + decodeHex("0x").length).toBe(0);
  });

  test.each(["0", "0x0", "0X00", " 00", "00 ", "0g", "g0", "0x0x00", "00\n", "@0", "`0", "０0"])("rejects %j", (text) => {
    expect(codeOf(() => decodeHex(text))).toBe("ERR_INVALID_FORMAT");
  });

  test("prefix policy", () => {
    expect(codeOf(() => decodeHex("00", { prefix: "required" }))).toBe("ERR_INVALID_FORMAT");
    expect(codeOf(() => decodeHex("0x00", { prefix: "forbidden" }))).toBe("ERR_INVALID_FORMAT");
  });
});

describe("shared decoder contract", () => {
  const decoders = [
    { name: "hex", decode: decodeHex, unit: "00", hard: 67_108_864 },
    { name: "base32", decode: decodeBase32, unit: "AA", hard: 67_108_864 },
    { name: "base58", decode: decodeBase58, unit: "1", hard: 4096 },
  ] as const;

  test.each(decoders)("$name validates maxBytes and input types", ({ decode, unit, hard }) => {
    expect(decode(unit, { maxBytes: 1 }).length).toBe(1);
    expect(decode(unit, { maxBytes: hard }).length).toBe(1);
    for (const maxBytes of [0, -1, hard + 1, Number.MAX_SAFE_INTEGER + 1]) {
      expect(codeOf(() => decode(unit, { maxBytes }))).toBe("ERR_OUT_OF_RANGE");
    }
    for (const maxBytes of [Number.NaN, Infinity, 1.5, "1", null]) {
      expect(codeOf(() => decode(unit, { maxBytes: maxBytes as number }))).toBe("ERR_NOT_INTEGER");
    }
    for (const input of [undefined, null, 1, {}, new Uint8Array(1)]) {
      expect(codeOf(() => decode(input as string))).toBe("ERR_INVALID_ARG_TYPE");
    }
    expect(codeOf(() => decode(unit, null as never))).toBe("ERR_INVALID_ARG_TYPE");
  });

  test("oversized linear input is rejected at the boundary", () => {
    expect(decodeHex("00".repeat(1_048_576)).length).toBe(1_048_576);
    expect(codeOf(() => decodeHex("00".repeat(1_048_577)))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => decodeHex("0000", { maxBytes: 1 }))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => decodeBase32("AAAA", { maxBytes: 1 }))).toBe("ERR_OUT_OF_RANGE");
  });

  test("encoders validate input and options, and leave input unchanged", () => {
    const input = Uint8Array.of(1, 2, 3);
    for (const encode of [encodeHex, encodeBase32, encodeBase58]) {
      encode(input);
      expect(codeOf(() => encode(5 as never))).toBe("ERR_INVALID_ARG_TYPE");
      expect(codeOf(() => encode(input, [] as never))).toBe("ERR_INVALID_ARG_TYPE");
    }
    expect(plain(input)).toEqual([1, 2, 3]);
    expect(codeOf(() => encodeHex(input, { prefix: "yes" as never }))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => encodeBase32(input, { alphabet: "hex" as never }))).toBe("ERR_INVALID_ARG_VALUE");
    expect(codeOf(() => encodeBase58(input, { alphabet: "flickr" as never }))).toBe("ERR_INVALID_ARG_VALUE");
  });
});
