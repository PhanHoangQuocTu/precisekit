import {
  extractUlidTimestamp, extractUuidV7Timestamp, generateUlid, generateUuidV7, isHexAddress, shortenAddress,
} from "../../modules/crypto";
import { codeOf } from "../_helpers/code";

const MAX = 0xffff_ffff_ffff;
const realNow = Date.now;
const realCrypto = globalThis.crypto;

const withClock = (time: number): void => { Date.now = () => time; };
const withRandom = (byte: number): void => {
  Object.defineProperty(globalThis, "crypto", {
    configurable: true,
    value: { getRandomValues: (bytes: Uint8Array) => bytes.fill(byte) },
  });
};
const restore = (): void => {
  Date.now = realNow;
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: realCrypto });
};

describe("ULID", () => {
  afterEach(restore);

  test("layout, alphabet and timestamp round trips at the limits", () => {
    for (const timestamp of [0, 1, 1469918176385, MAX - 1, MAX]) {
      const id = generateUlid({ timestamp });
      expect(id).toMatch(/^[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
      expect(extractUlidTimestamp(id)).toBe(timestamp);
      expect(extractUlidTimestamp(id.toLowerCase())).toBe(timestamp);
    }
    expect(generateUlid({ timestamp: new Date(1469918176385) }).slice(0, 10)).toBe("01ARYZ6S41");
    withRandom(255);
    expect(generateUlid({ timestamp: MAX })).toBe("7ZZZZZZZZZZZZZZZZZZZZZZZZZ");
    withRandom(0);
    expect(generateUlid({ timestamp: 0 })).toBe("00000000000000000000000000");
  });

  test("10,000 IDs in one millisecond increase strictly", () => {
    withClock(1_900_000_000_000);
    let previous = generateUlid();
    for (let i = 1; i < 10_000; i++) {
      const next = generateUlid();
      if (!(next > previous)) expect(`${i}: ${next}`).toBe(`greater than ${previous}`);
      previous = next;
    }
    expect(extractUlidTimestamp(previous)).toBe(1_900_000_000_000);
  });

  test("keeps order for clocks up to 10 s behind and restarts beyond that", () => {
    const base = 1_910_000_000_000;
    withClock(base);
    const first = generateUlid();
    withClock(base - 10_000);
    const drifted = generateUlid();
    expect(drifted > first).toBe(true);
    expect(extractUlidTimestamp(drifted)).toBe(base);
    withClock(base - 10_001);
    expect(extractUlidTimestamp(generateUlid())).toBe(base - 10_001);
  });

  test("random overflow moves to the next millisecond and never wraps", () => {
    const base = 1_920_000_000_000;
    withClock(base);
    withRandom(255);
    const last = generateUlid();
    withRandom(0);
    const next = generateUlid();
    expect(next > last).toBe(true);
    expect(extractUlidTimestamp(next)).toBe(base + 1);

    withClock(MAX);
    withRandom(255);
    generateUlid();
    expect(codeOf(() => generateUlid())).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => generateUlid())).toBe("ERR_OUT_OF_RANGE");
  });

  test("an explicit timestamp is stateless and still random", () => {
    const base = 1_930_000_000_000;
    withClock(base);
    withRandom(7);
    const before = generateUlid();
    generateUlid({ timestamp: base + 5_000 });
    generateUlid({ timestamp: base });
    const after = generateUlid();
    expect(extractUlidTimestamp(after)).toBe(base);
    expect(after.slice(0, 25)).toBe(before.slice(0, 25));
    restore();
    expect(new Set(Array.from({ length: 50 }, () => generateUlid({ timestamp: 5 }))).size).toBe(50);
  });

  test("a failed random source leaves the state usable and there is no insecure fallback", () => {
    withClock(1_940_000_000_000);
    Object.defineProperty(globalThis, "crypto", { configurable: true, value: undefined });
    expect(codeOf(() => generateUlid())).toBe("ERR_INVALID_ARG_VALUE");
    restore();
    withClock(1_940_000_000_000);
    expect(extractUlidTimestamp(generateUlid())).toBe(1_940_000_000_000);
  });

  test.each([
    [-1, "ERR_OUT_OF_RANGE"], [MAX + 1, "ERR_OUT_OF_RANGE"], [1.5, "ERR_NOT_INTEGER"], [Number.NaN, "ERR_NOT_INTEGER"],
    [Infinity, "ERR_NOT_INTEGER"], ["1", "ERR_INVALID_ARG_TYPE"], [null, "ERR_INVALID_ARG_TYPE"],
    [new Date(Number.NaN), "ERR_INVALID_ARG_VALUE"], [new Date(-1), "ERR_OUT_OF_RANGE"],
  ])("rejects timestamp %p", (timestamp, code) => {
    expect(codeOf(() => generateUlid({ timestamp: timestamp as number }))).toBe(code);
    expect(codeOf(() => generateUuidV7({ timestamp: timestamp as number }))).toBe(code);
  });

  test.each(["", "01ARZ3NDEKTSV4RRFFQ69G5FA", "01ARZ3NDEKTSV4RRFFQ69G5FAVX", "81ARZ3NDEKTSV4RRFFQ69G5FAV", "Z1ARZ3NDEKTSV4RRFFQ69G5FAV",
    "01ARZ3NDEKTSV4RRFFQ69G5FAI", "01ARZ3NDEKTSV4RRFFQ69G5FAL", "O1ARZ3NDEKTSV4RRFFQ69G5FAV", "01ARZ3NDEKTSV4RRFFQ69G5FAU",
    "01ARZ3NDEKTSV4RRFFQ69G5FA\n", "01ARZ3NDEKTSV4RRFFQ69G5FA-"])("rejects malformed ULID %j", (text) => {
    expect(codeOf(() => extractUlidTimestamp(text))).toBe("ERR_INVALID_FORMAT");
  });

  test("known timestamp and argument types", () => {
    expect(extractUlidTimestamp("01ARZ3NDEKTSV4RRFFQ69G5FAV")).toBe(1469922850259);
    expect(codeOf(() => extractUlidTimestamp(1 as never))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => generateUlid(null as never))).toBe("ERR_INVALID_ARG_TYPE");
  });
});

describe("UUIDv7 timestamps", () => {
  test("reads the RFC 9562 example and round-trips the limits", () => {
    expect(extractUuidV7Timestamp("017F22E2-79B0-7CC3-98C4-DC0C0C07398F")).toBe(1645557742000);
    for (const timestamp of [0, 1, MAX]) expect(extractUuidV7Timestamp(generateUuidV7({ timestamp }))).toBe(timestamp);
  });

  test.each([
    "017f22e2-79b0-4cc3-98c4-dc0c0c07398f", "017f22e2-79b0-8cc3-98c4-dc0c0c07398f", "017f22e2-79b0-7cc3-78c4-dc0c0c07398f",
    "017f22e2-79b0-7cc3-c8c4-dc0c0c07398f", "017f22e279b07cc398c4dc0c0c07398f", "017f22e27-9b0-7cc3-98c4-dc0c0c07398f",
    "{017f22e2-79b0-7cc3-98c4-dc0c0c07398f}", "017f22e2-79b0-7cc3-98c4-dc0c0c07398g", "017f22e2-79b0-7cc3-98c4-dc0c0c07398", "",
  ])("rejects %j", (text) => {
    expect(codeOf(() => extractUuidV7Timestamp(text))).toBe("ERR_INVALID_FORMAT");
  });

  test("rejects non-strings", () => {
    expect(codeOf(() => extractUuidV7Timestamp(undefined as never))).toBe("ERR_INVALID_ARG_TYPE");
  });
});

describe("addresses", () => {
  const address = "0x52908400098527886E0F7030069857D2E4169EE7";

  test("isHexAddress checks shape only", () => {
    expect([address, address.toLowerCase(), `0x${"0".repeat(40)}`].map(isHexAddress)).toEqual([true, true, true]);
    for (const value of [address.slice(2), address.slice(0, 41), `${address}0`, address.replace("0x", "0X"), ` ${address}`,
      `${address.slice(0, 41)}\n`, `${address.slice(0, 41)}G`, "", null, undefined, 5, [address], { length: 42 }]) {
      expect(isHexAddress(value)).toBe(false);
    }
  });

  test("shortenAddress keeps both ends and never lengthens", () => {
    expect(shortenAddress(address)).toBe("0x5290…9EE7");
    expect(shortenAddress(address, { prefixLength: 4, suffixLength: 0, ellipsis: "..." })).toBe("0x52...");
    expect(shortenAddress(address, { prefixLength: 0, suffixLength: 3 })).toBe("…EE7");
    expect(shortenAddress("12345678901")).toBe("12345678901");
    expect(shortenAddress("123456789012")).toBe("123456…9012");
    expect(shortenAddress("")).toBe("");
    expect(shortenAddress(address, { prefixLength: 256, suffixLength: 256 })).toBe(address);
  });

  test("never splits surrogate pairs or grapheme clusters", () => {
    const family = "👨‍👩‍👧";
    expect(shortenAddress(`${family.repeat(3)}middle${"é".repeat(3)}`, { prefixLength: 1, suffixLength: 1 })).toBe(`${family}…é`);
  });

  test("validates options", () => {
    for (const value of [-1, 257]) {
      expect(codeOf(() => shortenAddress(address, { prefixLength: value }))).toBe("ERR_OUT_OF_RANGE");
      expect(codeOf(() => shortenAddress(address, { suffixLength: value }))).toBe("ERR_OUT_OF_RANGE");
    }
    expect(codeOf(() => shortenAddress(address, { prefixLength: 1.5 }))).toBe("ERR_NOT_INTEGER");
    expect(codeOf(() => shortenAddress(address, { ellipsis: 1 as never }))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => shortenAddress(address, { ellipsis: ".".repeat(17) }))).toBe("ERR_OUT_OF_RANGE");
    expect(codeOf(() => shortenAddress(1 as never))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => shortenAddress(address, null as never))).toBe("ERR_INVALID_ARG_TYPE");
  });
});
