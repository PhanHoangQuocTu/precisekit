// Reviewed independently of measured reports. Change identities when inputs change.
export const baseline = { version: "1.4.1", commit: "21df82f4a6545831b8f5a1987f8b266583e32d5b" };
export const policy = { harnessVersion: 5, schemaVersion: 1, minSamples: 5, warn: 10, fail: 20, noise: 15, confirmations: 3 };
export const workloads = [
  ["math.summary", "precisekit summary(0.1, 0.2)", 50_000, "precisekit", true],

  ["math.divide", "divide: exact, repeating, financial and high precision", 3000, "precisekit", true],
  ["math.round", "round: below, at and above ties", 5000, "precisekit", true],
  ["money.convert", "convertMoney: USD, JPY and KWD", 3000, "precisekit", true],
  ["control.decimaljs.add", "decimal.js add(0.1, 0.2)", 50_000, "control", false],
  ["math.multiply", "precisekit multiply('12345.6789', '9876.54321')", 20_000, "precisekit", true],
  ["control.decimaljs.mul", "decimal.js mul('12345.6789', '9876.54321')", 20_000, "control", false],
  ["math.sqrt", "precisekit sqrt('2', { precision: 40 })", 4_000, "precisekit", true],
  ["control.decimaljs.sqrt", "decimal.js sqrt('2') (40 digits)", 4_000, "control", false],
  ["date.isBusinessDay", "isBusinessDay (default fast path)", 50_000, "precisekit", true],
  ["date.addBusinessDays", "addBusinessDays (default fast path)", 20_000, "precisekit", true],
  ["money.format", "formatMoney (cached Intl)", 20_000, "precisekit", true],
  ["currency.getName", "getCurrencyName (cached DisplayNames)", 200_000, "precisekit", true],
  ["currency.getSymbol", "getCurrencySymbol (cached symbol)", 150_000, "precisekit", true],
  ["timezone.utcToZonedParts.cached", "utcToZonedParts (cached zone LRU)", 10_000, "precisekit", true],
  ["timezone.utcToZonedParts.utcFast", "utcToZonedParts (UTC fast path)", 150_000, "precisekit", true],
  ["async.circuitBreaker.snapshot", "createCircuitBreaker (state snapshot)", 250_000, "precisekit", true],
  ["async.tokenBucket.tryAcquire", "createTokenBucket (tryAcquire hot path)", 300_000, "precisekit", true],
  ["async.mapAsyncIterable", "mapAsyncIterable (20 items, concurrency 4)", 250, "precisekit", true],
  ["object.createRecordNormalizer", "createRecordNormalizer (hot call)", 40_000, "precisekit", true],
  ["helper.safeJsonParse", "safeJsonParse (protoPolicy: strip)", 20_000, "precisekit", true],
  ["security.constantTimeEqual", "constantTimeEqual (32-char token)", 100_000, "precisekit", true],
  ["money.toMinorUnits", "toMinorUnits('1234.50', USD)", 150_000, "precisekit", true],
  ["money.allocate", "allocateMoney('100.00', [1,2,3], USD)", 15_000, "precisekit", true],
  ["money.split", "splitMoney('100.00', 3, USD)", 20_000, "precisekit", true],
  ["money.compoundInterest", "compoundInterest (10y monthly USD)", 2_500, "precisekit", true],
  ["money.amortizeLoan.12m", "amortizeLoan (12-month USD)", 1_500, "precisekit", true],
  ["money.amortizeLoan.360m", "amortizeLoan (360-month USD)", 100, "precisekit", true],
  ["money.amortizeLoan.1200m", "amortizeLoan (1200-month USD)", 30, "precisekit", true],
  ["object.diffObjects", "diffObjects (shared immutable branch)", 20_000, "precisekit", true],
  ["security.sanitizeFilename", "sanitizeFilename (untrusted upload)", 20_000, "precisekit", true],
  ["security.escapeCsvCell", "escapeCsvCell (formula guard)", 250_000, "precisekit", true],
  ["security.parseCsv", "parseCsv (RFC 4180 headers)", 20_000, "precisekit", true],
  ["crypto.encodeBase64Url", "encodeBase64Url (32-byte UTF-8)", 50_000, "precisekit", true],
  ["validator.isValidLuhn", "isValidLuhn (16-digit card)", 250_000, "precisekit", true],
  ["text.truncateReverseAscii", "truncateText + reverseText (ASCII fast)", 50_000, "precisekit", true],
  // Introduced in 1.4.0. A workload newer than the baseline release is measured, but not compared.
  ["crypto.signJwtHs256", "signJwtHs256 (2 claims, 8 in flight)", 4_000, "precisekit", true, "1.4.0"],
  ["crypto.verifyJwtHs256", "verifyJwtHs256 (valid token, 8 in flight)", 4_000, "precisekit", true, "1.4.0"],
  ["crypto.decodeJwt", "decodeJwt", 2_000, "precisekit", true, "1.4.0"],
  ["crypto.generateUlid", "generateUlid (same process)", 2_000, "precisekit", true, "1.4.0"],
  ["crypto.extractUlidTimestamp", "extractUlidTimestamp", 20_000, "precisekit", true, "1.4.0"],
  ["crypto.extractUuidV7Timestamp", "extractUuidV7Timestamp", 20_000, "precisekit", true, "1.4.0"],
  ["crypto.encodeBase32.1k", "encodeBase32 (1 KiB)", 200, "precisekit", true, "1.4.0"],
  ["crypto.decodeBase32.1k", "decodeBase32 (1 KiB)", 200, "precisekit", true, "1.4.0"],
  ["crypto.encodeHex.1k", "encodeHex (1 KiB)", 200, "precisekit", true, "1.4.0"],
  ["crypto.decodeHex.1k", "decodeHex (1 KiB)", 200, "precisekit", true, "1.4.0"],
  ["crypto.base58.8b", "Base58 round trip (8 B)", 2_000, "precisekit", true, "1.4.0"],
  ["crypto.base58.32b", "Base58 round trip (32 B)", 500, "precisekit", true, "1.4.0"],
  ["crypto.base58.64b", "Base58 round trip (64 B)", 200, "precisekit", true, "1.4.0"],
  ["crypto.base58.256b", "Base58 round trip (256 B)", 20, "precisekit", true, "1.4.0"],
  ["crypto.base58.1k", "Base58 round trip (1 KiB)", 2, "precisekit", true, "1.4.0"],
  ["crypto.base58.max", "Base58 round trip (4 KiB limit)", 1, "precisekit", true, "1.4.0"],
  ["crypto.base58.oversized", "decodeBase58 (1 MB rejected)", 1_000, "precisekit", true, "1.4.0"],
  ["money.parseTokenUnits", "parseTokenUnits (18 decimals)", 5_000, "precisekit", true, "1.4.0"],
  ["money.formatTokenUnits", "formatTokenUnits (18 decimals)", 5_000, "precisekit", true, "1.4.0"],
  ["money.convertTokenUnits", "convertTokenUnits (6 to 18)", 5_000, "precisekit", true, "1.4.0"],
  ["money.netPresentValue.13", "netPresentValue (13 flows)", 200, "precisekit", true, "1.4.0"],
  ["money.netPresentValue.max", "netPresentValue (10,000 flows)", 1, "precisekit", true, "1.4.0"],
  ["money.internalRateOfReturn.13", "internalRateOfReturn (13 flows)", 50, "precisekit", true, "1.4.0"],
  ["money.internalRateOfReturn.max", "internalRateOfReturn (1,200 flows)", 1, "precisekit", true, "1.4.0"],
  ["money.prorateByDays", "prorateByDays", 2_000, "precisekit", true, "1.4.0"],
  ["date.parseCron", "parseCron", 500, "precisekit", true, "1.4.0"],
  ["date.matchesCron", "matchesCron (parsed, UTC)", 500, "precisekit", true, "1.4.0"],
  ["date.nextCronDate.dense", "nextCronDate (business hours, UTC)", 200, "precisekit", true, "1.4.0"],
  ["date.nextCronDate.sparse", "nextCronDate (29 February)", 50, "precisekit", true, "1.4.0"],
  ["date.nextCronDate.dst", "nextCronDate (DST gap, New York)", 50, "precisekit", true, "1.4.0"],
  ["date.nextCronOccurrences.max", "nextCronOccurrences (10,000 minutes)", 1, "precisekit", true, "1.4.0"],
  ["security.stringifyCsv.1000", "stringifyCsv (1,000 object rows)", 5, "precisekit", true, "1.4.0"],
].map(([id, name, iterations, category, required, since]) => ({
  id, name, iterations, category, required, direction: "higher-is-better", unit: "ops/sec", ...(since && { since }),
}));

const order = version => version.split("-")[0].split(".").reduce((total, part) => total * 10_000 + Number(part), 0);

/**
 * True for a workload whose functions do not exist in the reviewed baseline release. It must still produce valid samples.
 * The status follows from the versions, so it ends by itself when `baseline` moves to that release.
 */
export const isCandidateOnly = (workload, release = baseline.version) =>
  workload.since !== undefined && order(workload.since) > order(release);
