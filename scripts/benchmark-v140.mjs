// Operations of the workloads introduced in 1.4.0, keyed by the identifiers in benchmark-contract.mjs.
export async function createV140Operations(api) {
  const secret = "benchmark-only-secret-0123456789abcdef";
  const now = 1_800_000_000;
  const claims = { sub: "user_1", role: "admin" };
  const token = await api.signJwtHs256(claims, secret, { now, expiresInSec: 900 });
  const bytes = size => Uint8Array.from({ length: size }, (_, i) => (i * 31 + 7) & 255);
  const [b8, b32, b64, b256, b1k, b4k] = [8, 32, 64, 256, 1024, 4096].map(bytes);
  const [e8, e32, e64, e256, e1k, e4k] = [b8, b32, b64, b256, b1k, b4k].map(value => api.encodeBase58(value));
  const base32 = api.encodeBase32(b1k);
  const hex = api.encodeHex(b1k);
  const oversized = "z".repeat(1_000_000);
  const usd = { currency: "USD" };
  const flows12 = ["-10000", ...Array(12).fill("950.25")];
  const flowsMax = Array(10_000).fill("1000.55");
  const irrMax = ["-100000", ...Array(1199).fill("1000.55")];
  const from = Date.UTC(2026, 0, 1);
  const newYork = { from: Date.UTC(2026, 2, 7), timeZone: "America/New_York" };
  const parsed = api.parseCron("*/15 9-17 * * MON-FRI");
  const rows = Array.from({ length: 1000 }, (_, i) => ({ id: i, name: `Nguyễn ${i}`, note: "=1+1", amount: "10.50" }));
  const dense = api.parseCron("* * * * *");
  const sparse = api.parseCron("30 1 * * *");
  const latin = "One two three ".repeat(100);
  const unbroken = "alpha,beta,".repeat(1500);
  const multilingual = "Tiếng Việt/東京/ภาษาไทย".repeat(256);
  const boundary = 10n ** 1023n + 1n;
  return {
    "date.cron.utc": () => api.nextCronDate(dense, { timeZone: "UTC", from: Date.parse("2026-11-01T05:10:00Z") }),
    "date.cron.fixed": () => api.nextCronDate(dense, { timeZone: "+05:45", from: Date.parse("2026-11-01T05:10:00Z") }),
    "date.cron.ordinary": () => api.nextCronDate(dense, { timeZone: "America/New_York", from: Date.parse("2026-10-22T05:10:00Z") }),
    "date.cron.gap": () => api.nextCronDate(dense, { timeZone: "America/New_York", from: Date.parse("2026-03-08T05:10:00Z") }),
    "date.cron.fold": () => api.nextCronDate(dense, { timeZone: "America/New_York", from: Date.parse("2026-11-01T05:10:00Z") }),
    "date.cron.half": () => api.nextCronDate(dense, { timeZone: "Australia/Lord_Howe", from: Date.parse("2026-04-05T05:10:00Z") }),
    "date.cron.sparseFold": () => api.nextCronDate(sparse, { timeZone: "America/New_York", from: Date.parse("2026-11-01T05:10:00Z") }),
    "date.cron.fold10": () => api.nextCronOccurrences(dense, 10, { timeZone: "America/New_York", from: Date.parse("2026-11-01T05:10:00Z") }),
    "date.cron.fold100": () => api.nextCronOccurrences(dense, 100, { timeZone: "America/New_York", from: Date.parse("2026-11-01T05:10:00Z") }),
    "text.latin": () => api.countWords(latin),
    "text.unbroken": () => api.countWords(unbroken),
    "text.multilingual": () => api.countWords(multilingual),
    "money.boundary": () => api.formatTokenUnits(boundary, 18),
    "crypto.signJwtHs256": () => api.signJwtHs256(claims, secret, { now, expiresInSec: 900 }),
    "crypto.verifyJwtHs256": () => api.verifyJwtHs256(token, secret, { now, requiredClaims: ["exp"] }),
    "crypto.decodeJwt": () => api.decodeJwt(token),
    "crypto.generateUlid": () => api.generateUlid(),
    "crypto.extractUlidTimestamp": () => api.extractUlidTimestamp("01ARZ3NDEKTSV4RRFFQ69G5FAV"),
    "crypto.extractUuidV7Timestamp": () => api.extractUuidV7Timestamp("017f22e2-79b0-7cc3-98c4-dc0c0c07398f"),
    "crypto.encodeBase32.1k": () => api.encodeBase32(b1k),
    "crypto.decodeBase32.1k": () => api.decodeBase32(base32),
    "crypto.encodeHex.1k": () => api.encodeHex(b1k),
    "crypto.decodeHex.1k": () => api.decodeHex(hex),
    "crypto.base58.8b": () => api.decodeBase58(e8).length + api.encodeBase58(b8).length,
    "crypto.base58.32b": () => api.decodeBase58(e32).length + api.encodeBase58(b32).length,
    "crypto.base58.64b": () => api.decodeBase58(e64).length + api.encodeBase58(b64).length,
    "crypto.base58.256b": () => api.decodeBase58(e256).length + api.encodeBase58(b256).length,
    "crypto.base58.1k": () => api.decodeBase58(e1k).length + api.encodeBase58(b1k).length,
    "crypto.base58.max": () => api.decodeBase58(e4k).length + api.encodeBase58(b4k).length,
    "crypto.base58.oversized": () => { try { return api.decodeBase58(oversized); } catch (error) { return error.code; } },
    "money.parseTokenUnits": () => api.parseTokenUnits("1234.567890123456789", 18),
    "money.formatTokenUnits": () => api.formatTokenUnits(1234567890123456789000n, 18),
    "money.convertTokenUnits": () => api.convertTokenUnits(1234567890n, 6, 18),
    "money.netPresentValue.13": () => api.netPresentValue("0.0125", flows12, usd),
    "money.netPresentValue.max": () => api.netPresentValue("0.0725", flowsMax, usd),
    "money.internalRateOfReturn.13": () => api.internalRateOfReturn(flows12),
    "money.internalRateOfReturn.max": () => api.internalRateOfReturn(irrMax),
    "money.prorateByDays": () => api.prorateByDays("99.99", 17, 31, usd),
    "date.parseCron": () => api.parseCron("*/15 9-17 * * MON-FRI"),
    "date.matchesCron": () => api.matchesCron(parsed, from),
    "date.nextCronDate.dense": () => api.nextCronDate(parsed, { from }),
    "date.nextCronDate.sparse": () => api.nextCronDate("0 0 29 2 *", { from }),
    "date.nextCronDate.dst": () => api.nextCronDate("30 2 * * *", newYork),
    "date.nextCronOccurrences.max": () => api.nextCronOccurrences("* * * * *", 10_000, { from }),
    "security.stringifyCsv.1000": () => api.stringifyCsv(rows),
  };
}
