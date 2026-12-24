// Smoke checks for the v1.4.0 functions, shared by the Node, Bun, Deno, Edge VM and browser verifiers.
// The function is self-contained: the browser and Edge verifiers embed its source text.
export async function smokeV140(api) {
  const failures = [];
  const check = (name, actual, expected) => {
    if (String(actual) !== String(expected)) failures.push(`${name}: expected ${String(expected)}, got ${String(actual)}`);
  };
  const codeOf = (run) => { try { run(); return "NO_THROW"; } catch (error) { return error.code; } };

  // Disposable key made for this run only.
  const secret = api.encodeHex(globalThis.crypto.getRandomValues(new Uint8Array(32)));
  const token = await api.signJwtHs256({ sub: "người dùng" }, secret, { now: 1000, expiresInSec: 60 });
  const valid = await api.verifyJwtHs256(token, secret, { now: 1059, subject: "người dùng", requiredClaims: ["exp"] });
  check("verify JWT", valid.valid && valid.payload.sub, "người dùng");
  check("expired JWT", (await api.verifyJwtHs256(token, secret, { now: 1060 })).reason, "expired");
  check("wrong key", (await api.verifyJwtHs256(token, secret + "x", { now: 1059 })).reason, "invalid_signature");
  check("decode JWT", api.decodeJwt(token).payload.exp, 1060);

  const first = api.generateUlid();
  check("ULID order", api.generateUlid() > first, true);
  check("ULID time", api.extractUlidTimestamp("01ARZ3NDEKTSV4RRFFQ69G5FAV"), 1469922850259);
  check("UUIDv7 time", api.extractUuidV7Timestamp("017f22e2-79b0-7cc3-98c4-dc0c0c07398f"), 1645557742000);
  check("Base32", api.encodeBase32("foobar"), "MZXW6YTBOI======");
  check("Base32 decode", new TextDecoder().decode(api.decodeBase32("MZXW6")), "foo");
  check("Base58", api.encodeBase58("Hello World!"), "2NEpo7TZRRrLZSi2U");
  check("Base58 decode", api.decodeBase58("112").join(), "0,0,1");
  check("hex", api.encodeHex(api.decodeHex("0x00Ff"), { prefix: true }), "0x00ff");
  const address = "0x52908400098527886E0F7030069857D2E4169EE7";
  check("address", api.isHexAddress(address) && api.shortenAddress(address), "0x5290…9EE7");

  check("parse units", api.parseTokenUnits("1.5", 18), 1500000000000000000n);
  check("format units", api.formatTokenUnits(1n, 18), "0.000000000000000001");
  check("convert units", api.convertTokenUnits(1500000n, 6, 18), 1500000000000000000n);
  check("precision loss", codeOf(() => api.parseTokenUnits("0.001", 2)), "ERR_PRECISION_LOSS");
  check("NPV", api.netPresentValue("0.10", ["-1000", "600", "600"], { currency: "USD" }), "41.32");
  check("IRR", api.internalRateOfReturn(["-100", "110"]), "0.100000");
  check("IRR sign rule", codeOf(() => api.internalRateOfReturn(["-100", "230", "-132"])), "ERR_INVALID_ARG_VALUE");
  check("prorate", api.prorateByDays("29.00", 10, 29, { currency: "USD" }), "10.00");
  check("money helper", api.createMoneyHelper({ currency: "USD" }).netPresentValue("0.10", ["-1000", "600", "600"]), "41.32");

  const zone = { from: new Date("2026-03-08T05:00:00Z"), timeZone: "America/New_York" };
  check("cron parse", api.parseCron("0 9 * * MON-FRI").daysOfWeek.join(), "1,2,3,4,5");
  check("cron valid", api.isValidCron("0 0 31 2 *"), false);
  check("cron match", api.matchesCron("0 9 * * *", new Date("2026-01-05T02:00:30Z"), { timeZone: "Asia/Ho_Chi_Minh" }), true);
  check("cron DST gap", api.nextCronDate("30 2 * * *", zone).toISOString(), "2026-03-09T06:30:00.000Z");
  check("cron list", api.nextCronOccurrences("@daily", 2, { from: 0 }).map((date) => date.getTime()).join(), "86400000,172800000");
  check("CSV", api.stringifyCsv([{ name: "Alice", note: "=1+1" }]), "name,note\nAlice,'=1+1");
  return failures;
}
