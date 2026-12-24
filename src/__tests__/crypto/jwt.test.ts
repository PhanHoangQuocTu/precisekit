import { createHmac } from "node:crypto";
import { decodeBase64Url, decodeJwt, encodeBase64Url, signJwtHs256, verifyJwtHs256 } from "../../modules/crypto";
import type { JwtPayload, SignJwtOptions, VerifyJwtOptions } from "../../modules/crypto";
import { codeOf, rejectionCodeOf } from "../_helpers/code";

const SECRET = "local-test-secret-0123456789abcdef";
const NOW = 1_800_000_000;

/** Independent signer: Node's HMAC over text assembled here, so malformed tokens can carry valid signatures. */
const forge = (header: unknown, payload: unknown, secret: string | Uint8Array = SECRET): string => {
  const text = (value: unknown): string =>
    value instanceof Uint8Array ? Buffer.from(value).toString("base64url")
      : Buffer.from(typeof value === "string" ? value : JSON.stringify(value)).toString("base64url");
  const input = `${text(header)}.${text(payload)}`;
  return `${input}.${createHmac("sha256", secret).update(input).digest("base64url")}`;
};
const HEADER = { alg: "HS256", typ: "JWT" };
const reasonOf = async (token: string, options: VerifyJwtOptions = {}): Promise<string> => {
  const result = await verifyJwtHs256(token, SECRET, { now: NOW, ...options });
  return result.valid ? "valid" : result.reason;
};

describe("conformance", () => {
  const RFC_KEY = decodeBase64Url("AyM1SysPpbyDfgZld3umj1qzKObwVMkoqQ-EstJQLr_T-1qS0gZH75aKtMN3Yj0iPS4hcgUuTwjAzZr1Z9CAow");
  const RFC_TOKEN = "eyJ0eXAiOiJKV1QiLA0KICJhbGciOiJIUzI1NiJ9"
    + ".eyJpc3MiOiJqb2UiLA0KICJleHAiOjEzMDA4MTkzODAsDQogImh0dHA6Ly9leGFtcGxlLmNvbS9pc19yb290Ijp0cnVlfQ"
    + ".dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";

  test("RFC 7515 appendix A.1 token", async () => {
    expect(await verifyJwtHs256(RFC_TOKEN, RFC_KEY, { now: 1300819379 })).toEqual({
      valid: true, header: HEADER, payload: { iss: "joe", exp: 1300819380, "http://example.com/is_root": true },
    });
    expect(await verifyJwtHs256(RFC_TOKEN, RFC_KEY, { now: 1300819380 })).toEqual({ valid: false, reason: "expired" });
  });

  test("signing equals an independent HMAC, byte for byte", async () => {
    const token = await signJwtHs256({ sub: "người dùng 👋", roles: ["a", { b: null }] }, SECRET, { now: NOW, expiresInSec: 60, kid: "k1" });
    expect(token).toBe(forge({ alg: "HS256", typ: "JWT", kid: "k1" }, { sub: "người dùng 👋", roles: ["a", { b: null }], iat: NOW, exp: NOW + 60 }));
    expect(await verifyJwtHs256(token, SECRET, { now: NOW })).toEqual({
      valid: true, header: { ...HEADER, kid: "k1" }, payload: { sub: "người dùng 👋", roles: ["a", { b: null }], iat: NOW, exp: NOW + 60 },
    });
  });

  test("tokens from the independent signer verify, including string and byte secrets", async () => {
    expect(await reasonOf(forge(HEADER, { sub: "x" }))).toBe("valid");
    expect(await reasonOf(forge({ alg: "HS256" }, {}))).toBe("valid");
    expect(await reasonOf(forge({ alg: "HS256", typ: "jwt" }, {}))).toBe("valid");
    expect((await verifyJwtHs256(forge(HEADER, {}), new TextEncoder().encode(SECRET), { now: NOW })).valid).toBe(true);
  });
});

describe("secrets", () => {
  test("requires 32 UTF-8 bytes, before looking at the token", async () => {
    const token = forge(HEADER, {});
    for (const secret of ["", "x".repeat(31), new Uint8Array(31), "é".repeat(15) + "x"]) {
      expect(await rejectionCodeOf(() => signJwtHs256({}, secret))).toBe("ERR_INVALID_ARG_VALUE");
      expect(await rejectionCodeOf(() => verifyJwtHs256(token, secret))).toBe("ERR_INVALID_ARG_VALUE");
      expect(await rejectionCodeOf(() => verifyJwtHs256("garbage", secret))).toBe("ERR_INVALID_ARG_VALUE");
    }
    for (const secret of ["x".repeat(32), "é".repeat(16), new Uint8Array(32)]) {
      expect((await verifyJwtHs256(await signJwtHs256({}, secret, { now: NOW }), secret, { now: NOW })).valid).toBe(true);
    }
    for (const secret of [undefined, null, 5, {}, []]) {
      expect(await rejectionCodeOf(() => signJwtHs256({}, secret as never))).toBe("ERR_INVALID_ARG_TYPE");
    }
  });

  test("the caller's key bytes stay intact and errors never contain the secret or token", async () => {
    const key = new Uint8Array(32).fill(9);
    await verifyJwtHs256(await signJwtHs256({}, key), key);
    expect(key.every((byte) => byte === 9)).toBe(true);
    for (const run of [
      () => signJwtHs256({}, "hunter2-short"), () => signJwtHs256({}, 987654 as never),
      () => verifyJwtHs256("a.b.c", "hunter2-short"), () => verifyJwtHs256(987654 as never, SECRET),
    ]) {
      const message = await run().then(() => "resolved", (error: Error) => error.message);
      expect(message).toMatch(/secret must|token must/);
      expect(message).not.toMatch(/hunter2|987654/);
    }
  });
});

describe("token structure", () => {
  test.each([
    ["", "malformed"], ["a", "malformed"], ["a.b", "malformed"], ["a.b.c.d", "malformed"], ["..", "malformed"],
    [`${forge(HEADER, {})}=`, "malformed"], [`${forge(HEADER, {})} `, "malformed"], [` ${forge(HEADER, {})}`, "malformed"],
    [forge(HEADER, {}).replace(/^e/, "é"), "malformed"],
    [forge("[]", {}), "malformed"], [forge("null", {}), "malformed"], [forge("{", {}), "malformed"], [forge('"HS256"', {}), "malformed"],
    [forge(Uint8Array.of(0x7b, 0xff, 0x7d), {}), "malformed"], [forge(`\uFEFF${JSON.stringify(HEADER)}`, {}), "malformed"],
    [forge(HEADER, "[]"), "malformed"], [forge(HEADER, "null"), "malformed"], [forge(HEADER, "{} x"), "malformed"],
    [forge(HEADER, Uint8Array.of(0x7b, 0x22, 0xc3, 0x22, 0x3a, 0x31, 0x7d)), "malformed"],
  ])("rejects %j", async (token, reason) => {
    expect(await reasonOf(token)).toBe(reason);
    expect(codeOf(() => decodeJwt(token))).toBe("ERR_INVALID_FORMAT");
  });

  test("rejects a signature of the wrong size and non-canonical trailing bits", async () => {
    const token = forge(HEADER, {});
    const [header, payload, signature] = token.split(".") as [string, string, string];
    expect(await reasonOf(`${header}.${payload}.`)).toBe("malformed");
    expect(await reasonOf(`${header}.${payload}.${encodeBase64Url(new Uint8Array(31))}`)).toBe("malformed");
    expect(await reasonOf(`${header}.${payload}.${encodeBase64Url(new Uint8Array(33))}`)).toBe("malformed");
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
    const last = alphabet.indexOf(signature[42]!);
    expect(await reasonOf(`${header}.${payload}.${signature.slice(0, 42)}${alphabet[last + 1]}`)).toBe("malformed");
  });

  test("duplicate members are refused at every level, also when escaped", async () => {
    for (const payload of ['{"sub":"a","sub":"b"}', '{"sub":"a","\\u0073ub":"b"}', '{"a":{"x":1,"x":2}}', '{"a":[{"x":1,"x":1}]}', '{"__proto__":1,"__proto__":2}']) {
      expect(await reasonOf(forge(HEADER, payload))).toBe("malformed");
    }
    expect(await reasonOf(forge('{"alg":"none","alg":"HS256"}', {}))).toBe("malformed");
    for (const payload of ['{"a":{"x":1},"b":{"x":1},"x":"x,{\\"x\\":1"}', '{"a":["x","x",{"x":"a"}],"x":"\\\\"}', ' { "a" : [ ] , "b" : { } } ']) {
      expect(await reasonOf(forge(HEADER, payload))).toBe("valid");
    }
  });

  test("depth and member limits", async () => {
    const nested = (depth: number): string => `{"a":${"[".repeat(depth - 1)}${"]".repeat(depth - 1)}}`;
    expect(await reasonOf(forge(HEADER, nested(32)))).toBe("valid");
    expect(await reasonOf(forge(HEADER, nested(33)))).toBe("malformed");
    const wide = (count: number): string => JSON.stringify(Object.fromEntries(Array.from({ length: count }, (_, i) => [`k${i}`, 1])));
    expect(await reasonOf(forge(HEADER, wide(1000)), { maxBytes: 65_536 })).toBe("valid");
    expect(await reasonOf(forge(HEADER, wide(1001)), { maxBytes: 65_536 })).toBe("malformed");
    expect(await reasonOf(forge(HEADER, { a: Array(1002).fill(1) }))).toBe("malformed");
  });

  test("size limit applies to UTF-8 bytes at the exact boundary, before parsing", async () => {
    const token = forge(HEADER, { pad: "x".repeat(300) });
    expect(await reasonOf(token, { maxBytes: token.length })).toBe("valid");
    expect(await reasonOf(token, { maxBytes: token.length - 1 })).toBe("token_too_large");
    expect(await reasonOf("é".repeat(100), { maxBytes: 199 })).toBe("token_too_large");
    expect(await reasonOf("x".repeat(16_384))).toBe("malformed");
    expect(await reasonOf("x".repeat(16_385))).toBe("token_too_large");
    expect(codeOf(() => decodeJwt("x".repeat(16_385)))).toBe("ERR_OUT_OF_RANGE");
    for (const maxBytes of [0, 65_537]) expect(await rejectionCodeOf(() => verifyJwtHs256(token, SECRET, { maxBytes }))).toBe("ERR_OUT_OF_RANGE");
    expect(await rejectionCodeOf(() => verifyJwtHs256(token, SECRET, { maxBytes: Number.NaN }))).toBe("ERR_NOT_INTEGER");
  });
});

describe("algorithm and header profile", () => {
  // Wrapped in objects: Bun spreads array rows into arguments even in a mixed table, which would turn ["HS256"] into a valid value.
  const refused = ["none", "None", "HS384", "HS512", "RS256", "hs256", "", null, 5, ["HS256"], undefined];
  test.each(refused.map((alg) => ({ alg })))("refuses alg $alg", async ({ alg }) => {
    expect(await reasonOf(forge({ ...HEADER, alg }, {}))).toBe("unsupported_algorithm");
  });

  test("refuses an unsecured token", async () => {
    const [header, payload] = forge({ alg: "none" }, { sub: "admin" }).split(".");
    expect(await reasonOf(`${header}.${payload}.`)).toBe("unsupported_algorithm");
  });

  test.each([
    { crit: ["exp"] }, { crit: [] }, { b64: false }, { b64: true }, { jku: "https://example.com/keys" }, { jwk: { kty: "oct", k: "AA" } },
    { x5u: "https://example.com" }, { x5c: [] }, { typ: "at+jwt" }, { typ: 1 }, { kid: 1 },
  ])("refuses header %j", async (extra) => {
    expect(await reasonOf(forge({ ...HEADER, ...extra }, {}))).toBe("unsupported_header");
  });
});

describe("signature", () => {
  test("any change to header, payload, signature or key fails", async () => {
    const token = forge({ ...HEADER, kid: "a" }, { sub: "user", admin: false });
    const [header, payload, signature] = token.split(".") as [string, string, string];
    const other = forge({ ...HEADER, kid: "b" }, { sub: "user", admin: true }).split(".") as [string, string, string];
    expect(await reasonOf(`${other[0]}.${payload}.${signature}`)).toBe("invalid_signature");
    expect(await reasonOf(`${header}.${other[1]}.${signature}`)).toBe("invalid_signature");
    expect(await reasonOf(`${header}.${payload}.${other[2]}`)).toBe("invalid_signature");
    for (let i = 0; i < 32; i++) {
      const bytes = decodeBase64Url(signature);
      bytes[i]! ^= 1;
      expect(await reasonOf(`${header}.${payload}.${encodeBase64Url(bytes)}`)).toBe("invalid_signature");
    }
    expect(await verifyJwtHs256(token, `${SECRET}x`, { now: NOW })).toEqual({ valid: false, reason: "invalid_signature" });
  });

  test("the signature is checked before the payload is interpreted", async () => {
    const [header, , signature] = forge(HEADER, {}).split(".");
    expect(await reasonOf(`${header}.${encodeBase64Url("not json")}.${signature}`)).toBe("invalid_signature");
  });
});

describe("claims", () => {
  const claims = (payload: unknown, options?: VerifyJwtOptions): Promise<string> => reasonOf(forge(HEADER, payload), options);

  test("exp, nbf and iat boundaries with and without tolerance", async () => {
    expect(await claims({ exp: NOW })).toBe("expired");
    expect(await claims({ exp: NOW + 1 })).toBe("valid");
    expect(await claims({ exp: NOW + 0.5 })).toBe("valid");
    expect(await claims({ exp: NOW - 5 }, { clockToleranceSec: 5 })).toBe("expired");
    expect(await claims({ exp: NOW - 4 }, { clockToleranceSec: 5 })).toBe("valid");
    expect(await claims({ nbf: NOW })).toBe("valid");
    expect(await claims({ nbf: NOW + 1 })).toBe("not_active");
    expect(await claims({ nbf: NOW + 5 }, { clockToleranceSec: 5 })).toBe("valid");
    expect(await claims({ nbf: NOW + 6 }, { clockToleranceSec: 5 })).toBe("not_active");
    expect(await claims({ iat: NOW })).toBe("valid");
    expect(await claims({ iat: NOW + 1 })).toBe("invalid_claims");
    expect(await claims({ iat: NOW + 5 }, { clockToleranceSec: 5 })).toBe("valid");
  });

  test("maxAgeSec requires iat and is inclusive", async () => {
    expect(await claims({}, { maxAgeSec: 10 })).toBe("missing_claim");
    expect(await claims({ iat: NOW - 10 }, { maxAgeSec: 10 })).toBe("valid");
    expect(await claims({ iat: NOW - 11 }, { maxAgeSec: 10 })).toBe("max_age_exceeded");
    expect(await claims({ iat: NOW - 11 }, { maxAgeSec: 10, clockToleranceSec: 1 })).toBe("valid");
    expect(await claims({ iat: NOW }, { maxAgeSec: 0 })).toBe("valid");
  });

  test.each([
    { exp: "1" }, { exp: null }, { nbf: true }, { iat: [] }, { iss: 1 }, { sub: null }, { jti: 7 }, { aud: 1 }, { aud: [] }, { aud: ["a", 1] },
    { exp: NOW + 5, nbf: NOW + 5 }, { exp: NOW + 5, nbf: NOW + 6 },
  ])("refuses claim types or order in %j", async (payload) => {
    expect(await claims(payload)).toBe("invalid_claims");
  });

  test("numbers that overflow to Infinity are refused", async () => {
    expect(await claims('{"exp":1e999}')).toBe("invalid_claims");
  });

  test("issuer, subject and audience", async () => {
    expect(await claims({ iss: "a" }, { issuer: "a" })).toBe("valid");
    expect(await claims({ iss: "A" }, { issuer: "a" })).toBe("issuer_mismatch");
    expect(await claims({}, { issuer: "a" })).toBe("missing_claim");
    expect(await claims({ sub: "b" }, { subject: "a" })).toBe("subject_mismatch");
    expect(await claims({}, { subject: "a" })).toBe("missing_claim");
    expect(await claims({ aud: "a" }, { audience: "a" })).toBe("valid");
    expect(await claims({ aud: ["x", "a"] }, { audience: "a" })).toBe("valid");
    expect(await claims({ aud: "a" }, { audience: ["b", "a"] })).toBe("valid");
    expect(await claims({ aud: ["x", "y"] }, { audience: ["a", "b"] })).toBe("audience_mismatch");
    expect(await claims({ aud: "ab" }, { audience: "a" })).toBe("audience_mismatch");
    expect(await claims({}, { audience: "a" })).toBe("missing_claim");
  });

  test("requiredClaims looks at own claims only", async () => {
    expect(await claims({ exp: NOW + 1, role: null }, { requiredClaims: ["exp", "role"] })).toBe("valid");
    expect(await claims({}, { requiredClaims: ["exp"] })).toBe("missing_claim");
    expect(await claims({}, { requiredClaims: ["toString"] })).toBe("missing_claim");
    expect(await claims({}, { requiredClaims: ["__proto__"] })).toBe("missing_claim");
  });

  test("invalid or undefined expectations reject instead of being skipped", async () => {
    const token = forge(HEADER, {});
    const cases: [Record<string, unknown>, string][] = [
      [{ issuer: undefined }, "ERR_INVALID_ARG_TYPE"], [{ issuer: "" }, "ERR_INVALID_ARG_VALUE"], [{ issuer: 1 }, "ERR_INVALID_ARG_TYPE"],
      [{ subject: undefined }, "ERR_INVALID_ARG_TYPE"], [{ audience: undefined }, "ERR_INVALID_ARG_TYPE"], [{ audience: [] }, "ERR_INVALID_ARG_VALUE"],
      [{ audience: [""] }, "ERR_INVALID_ARG_VALUE"], [{ audience: [1] }, "ERR_INVALID_ARG_TYPE"], [{ requiredClaims: "exp" }, "ERR_INVALID_ARG_TYPE"],
      [{ requiredClaims: undefined }, "ERR_INVALID_ARG_TYPE"], [{ maxAgeSec: undefined }, "ERR_INVALID_ARG_TYPE"], [{ maxAgeSec: -1 }, "ERR_OUT_OF_RANGE"],
      [{ maxAgeSec: Infinity }, "ERR_OUT_OF_RANGE"], [{ clockToleranceSec: 301 }, "ERR_OUT_OF_RANGE"], [{ clockToleranceSec: -1 }, "ERR_OUT_OF_RANGE"],
      [{ clockToleranceSec: 0.5 }, "ERR_NOT_INTEGER"], [{ now: Number.NaN }, "ERR_OUT_OF_RANGE"], [{ now: "1" }, "ERR_INVALID_ARG_TYPE"], [{ now: -1 }, "ERR_OUT_OF_RANGE"],
    ];
    for (const [options, code] of cases) expect([options, await rejectionCodeOf(() => verifyJwtHs256(token, SECRET, options))]).toEqual([options, code]);
    expect(await rejectionCodeOf(() => verifyJwtHs256(token, SECRET, null as never))).toBe("ERR_INVALID_ARG_TYPE");
    expect(await reasonOf(token, { clockToleranceSec: 300 })).toBe("valid");
  });

  test("the system clock is used by default", async () => {
    const now = Math.floor(Date.now() / 1000);
    expect((await verifyJwtHs256(forge(HEADER, { exp: now + 1000, nbf: now - 1000 }), SECRET)).valid).toBe(true);
    expect(await verifyJwtHs256(forge(HEADER, { exp: now - 1000 }), SECRET)).toEqual({ valid: false, reason: "expired" });
  });

  test("a __proto__ claim stays data", async () => {
    const result = await verifyJwtHs256(forge(HEADER, '{"__proto__":{"admin":true}}'), SECRET, { now: NOW });
    if (!result.valid) throw new Error("expect(valid)");
    expect((result.payload as { admin?: boolean }).admin).toBeUndefined();
    expect(Object.keys(result.payload)).toEqual(["__proto__"]);
    expect(({} as { admin?: boolean }).admin).toBeUndefined();
  });
});

describe("signing options and payload", () => {
  const sign = (payload: unknown, options?: SignJwtOptions): Promise<JwtPayload> =>
    signJwtHs256(payload as JwtPayload, SECRET, { now: NOW, ...options }).then((token) => decodeJwt(token).payload);

  test("time claims are derived from now; issuedAt only sets iat", async () => {
    expect(await sign({})).toEqual({ iat: NOW });
    expect(await sign({}, { issuedAt: 5, expiresInSec: 10, notBeforeSec: 3 })).toEqual({ iat: 5, nbf: NOW + 3, exp: NOW + 10 });
    expect(await sign({}, { issuedAt: false })).toEqual({});
    expect(await sign({ iat: 7 })).toEqual({ iat: 7 });
    expect(await sign({ exp: 9 }, { issuedAt: false })).toEqual({ exp: 9 });
  });

  test.each<[unknown, SignJwtOptions, string]>([
    [{ iat: 1 }, { issuedAt: 2 }, "ERR_INVALID_ARG_VALUE"], [{ iat: 1 }, { issuedAt: false }, "ERR_INVALID_ARG_VALUE"],
    [{ exp: 1 }, { expiresInSec: 2 }, "ERR_INVALID_ARG_VALUE"], [{ nbf: 1 }, { notBeforeSec: 2 }, "ERR_INVALID_ARG_VALUE"],
    [{}, { expiresInSec: 5, notBeforeSec: 5 }, "ERR_INVALID_ARG_VALUE"], [{ exp: "soon" }, {}, "ERR_INVALID_ARG_VALUE"], [{ aud: [] }, {}, "ERR_INVALID_ARG_VALUE"],
    [{}, { expiresInSec: 0 }, "ERR_OUT_OF_RANGE"], [{}, { expiresInSec: 1.5 }, "ERR_NOT_INTEGER"], [{}, { notBeforeSec: -1 }, "ERR_OUT_OF_RANGE"],
    [{}, { issuedAt: "x" as never }, "ERR_INVALID_ARG_TYPE"], [{}, { kid: "" }, "ERR_OUT_OF_RANGE"], [{}, { kid: "k".repeat(257) }, "ERR_OUT_OF_RANGE"],
    [{}, { kid: 1 as never }, "ERR_INVALID_ARG_TYPE"], [null, {}, "ERR_INVALID_ARG_TYPE"], [[], {}, "ERR_INVALID_ARG_TYPE"], ["{}", {}, "ERR_INVALID_ARG_TYPE"],
  ])("rejects payload %j with options %j", async (payload, options, code) => {
    expect(await rejectionCodeOf(() => sign(payload, options))).toBe(code);
  });

  test("rejects values JSON would drop or change", async () => {
    const cyclic: Record<string, unknown> = {};
    cyclic["self"] = cyclic;
    for (const value of [undefined, () => 1, Symbol("x"), 1n, Number.NaN, Infinity, new Date(0), new Map(), /x/, [, 1], { [Symbol("k")]: 1 }]) {
      expect(await rejectionCodeOf(() => sign({ value }))).toBe("ERR_INVALID_ARG_TYPE");
    }
    expect(await rejectionCodeOf(() => sign(cyclic))).toBe("ERR_INVALID_ARG_TYPE");
    const shared = { a: 1 };
    expect(await sign({ x: shared, y: shared }, { issuedAt: false })).toEqual({ x: { a: 1 }, y: { a: 1 } });
  });

  test("runs no getter or toJSON and does not change the payload", async () => {
    let calls = 0;
    expect(await rejectionCodeOf(() => sign({ get secret() { calls++; return 1; } }))).toBe("ERR_INVALID_ARG_TYPE");
    expect(await rejectionCodeOf(() => sign({ a: { toJSON() { calls++; return 1; } } }))).toBe("ERR_INVALID_ARG_TYPE");
    expect(calls).toBe(0);
    const payload = Object.freeze({ sub: "a", list: Object.freeze([1]) });
    expect(await sign(payload)).toEqual({ sub: "a", list: [1], iat: NOW });
    expect(payload).toEqual({ sub: "a", list: [1] });
    expect(Object.keys(await sign(JSON.parse('{"__proto__":1}'), { issuedAt: false }))).toEqual(["__proto__"]);
    expect(await sign(Object.assign(Object.create(null), { a: 1 }), { issuedAt: false })).toEqual({ a: 1 });
  });

  test("limits depth, members and token size", async () => {
    const nest = (depth: number): unknown => (depth === 1 ? {} : { a: nest(depth - 1) });
    expect(await rejectionCodeOf(() => sign(nest(32)))).toBe("NO_THROW");
    expect(await rejectionCodeOf(() => sign(nest(33)))).toBe("ERR_OUT_OF_RANGE");
    expect(await rejectionCodeOf(() => sign({ a: Array(1000).fill(0) }))).toBe("ERR_OUT_OF_RANGE");
    expect(await rejectionCodeOf(() => sign({ a: "x".repeat(13_000) }))).toBe("ERR_OUT_OF_RANGE");
    const token = await signJwtHs256({ a: "x" }, SECRET, { now: NOW });
    expect(await signJwtHs256({ a: "x" }, SECRET, { now: NOW, maxBytes: token.length })).toBe(token);
    expect(await rejectionCodeOf(() => signJwtHs256({ a: "x" }, SECRET, { now: NOW, maxBytes: token.length - 1 }))).toBe("ERR_OUT_OF_RANGE");
  });
});

describe("decodeJwt is unverified", () => {
  test("returns content of a forged token without claiming validity", () => {
    const decoded = decodeJwt(forge(HEADER, { sub: "x", exp: 1 }, "another secret that is long enough!"));
    expect(decoded).toEqual({ header: HEADER, payload: { sub: "x", exp: 1 } });
    expect("valid" in decoded).toBe(false);
  });

  test("accepts only the supported profile and strings", () => {
    expect(codeOf(() => decodeJwt(forge({ alg: "RS256" }, {})))).toBe("ERR_INVALID_FORMAT");
    expect(codeOf(() => decodeJwt(5 as never))).toBe("ERR_INVALID_ARG_TYPE");
    expect(codeOf(() => decodeJwt("a.b.c", null as never))).toBe("ERR_INVALID_ARG_TYPE");
  });
});

describe("runtime capability", () => {
  const real = globalThis.crypto;
  const replace = (value: unknown): void => { Object.defineProperty(globalThis, "crypto", { configurable: true, value }); };
  afterEach(() => replace(real));

  test("missing or failing Web Crypto rejects and is never reported as an invalid signature", async () => {
    const token = forge(HEADER, {});
    replace(undefined);
    expect(await rejectionCodeOf(() => verifyJwtHs256(token, SECRET))).toBe("ERR_INVALID_ARG_VALUE");
    replace({ getRandomValues: () => undefined });
    expect(await rejectionCodeOf(() => signJwtHs256({}, SECRET))).toBe("ERR_INVALID_ARG_VALUE");
    const failure = new Error("operation failed");
    replace({
      getRandomValues: () => undefined,
      subtle: { digest: () => undefined, sign: () => undefined, importKey: async () => ({}), verify: async () => { throw failure; } },
    });
    await expect(verifyJwtHs256(token, SECRET)).rejects.toBe(failure);
  });
});
