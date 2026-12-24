// Type-level contract for the published declarations. Compiled by `npm run test:types` against `dist`,
// the same files a consumer receives, under NodeNext as an ES module.
import {
  addMoney, amortizeLoan, basisPointsToRate, batchAsyncIterable, binarySearch, chunk, clamp, compoundInterest, createCircuitBreaker, createMoneyHelper, createTokenBucket, decodeBase64Url, dedupeAsync, diffObjects, divide, encodeBase64Url, filterBy, formatIsoDuration, formatMoney, generateToken, generateUuidV7, hasErrorCode, hmacSha256, isValidLuhn, mapAsyncIterable, mapConcurrent, median, omit, parseCsv, parseIsoDuration, percentToRate, percentageChange, pick, quickSort, rateToBasisPoints, rateToPercent, roundMoney, round, serializeError, sha256, splitMoney, sumBy, sumValueInArray, summary, toMinorUnits, trySync, unique, verifyHmacSha256, withFallback, withRetry,
} from "../../dist/index.mjs";
import type { CircuitBreaker, CircuitBreakerOptions, CircuitBreakerSnapshot, CircuitBreakerState, CompoundInterestOptions, CompoundInterestResult, IsoDurationParts, KeySelector, LoanAmortizationResult, MoneyHelper, MoneyOptions, ObjectDiffEntry, ParseCsvOptions, PreciseKitErrorCode, SerializedError, TokenBucket, TokenBucketOptions, TryResult, VerifyHmacOptions, WithFallbackOptions, WithRetryOptions, WithRetryParameters } from "../../dist/index.mjs";
import { generateUuidV7 as cryptoUuidV7, hmacSha256 as cryptoHmacSha256, verifyHmacSha256 as cryptoVerifyHmac } from "../../dist/subpaths/crypto.mjs";
import { toMinorUnits as toMinorUnitsFromSubpath, isPositiveMoney, isNegativeMoney, percentToRate as moneyPercentToRate, rateToPercent as moneyRateToPercent } from "../../dist/subpaths/money.mjs";
import { slugify as textSlugify, strip as textStrip } from "../../dist/subpaths/text.mjs";
import { getErrorCode as errGetCode, trySync as errTrySync } from "../../dist/subpaths/errors.mjs";
import { isNode as rtIsNode, isServer as rtIsServer } from "../../dist/subpaths/runtime.mjs";
import { formatDate as dateFormatDate, isValidDate as dateIsValidDate, subCalendarMonths, addCalendarYears, subCalendarYears } from "../../dist/subpaths/date.mjs";
import { toCalendarDateInTimeZone } from "../../dist/subpaths/timezone.mjs";
import { parseLocalizedCurrency } from "../../dist/subpaths/locale.mjs";
import { safeJsonStringify, buildQueryString } from "../../dist/subpaths/security.mjs";
import { createCircuitBreaker as subCreateCircuitBreaker, createConcurrencyLimiter, createRateLimiter, withFallback as subWithFallback, type WithFallbackOptions as SubWithFallbackOptions, type WithRetryOptions as SubWithRetryOptions } from "../../dist/subpaths/async.mjs";
import { signJwtHs256, verifyJwtHs256, decodeJwt, generateUlid, extractUlidTimestamp, extractUuidV7Timestamp, encodeBase32, decodeBase32, encodeBase58, decodeBase58, encodeHex, decodeHex, isHexAddress, shortenAddress, parseTokenUnits, formatTokenUnits, convertTokenUnits, netPresentValue, internalRateOfReturn, prorateByDays, parseCron, isValidCron, matchesCron, nextCronDate, nextCronOccurrences, stringifyCsv } from "../../dist/index.mjs";
import type { SignJwtOptions, VerifyJwtOptions, VerifyJwtResult, JwtFailureReason, DecodedJwt, ParsedCron, NextCronOptions, StringifyCsvOptions, ExtendedMoneyHelper } from "../../dist/index.mjs";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
const expectType = <T extends true>(): T | undefined => undefined;

// Return kind follows the input kind (number -> number, bigint -> bigint, anything else -> string).
const n = summary(0.1, 0.2);
const b = summary(1n, 2n);
const s = summary("0.1", "0.2");
const mixed = summary(1, "2");
expectType<Equal<typeof n, number>>();
expectType<Equal<typeof b, bigint>>();
expectType<Equal<typeof s, string>>();
expectType<Equal<typeof mixed, string>>();

const q = divide(1, 3);
const qs = divide("1", "3", { precision: 10 });
expectType<Equal<typeof q, number>>();
expectType<Equal<typeof qs, string>>();
const r1 = round(1.005, 2);
const r2 = round("1.005", 2, "half-even");
const r3 = round(5n);
expectType<Equal<typeof r1, number>>();
expectType<Equal<typeof r2, string>>();
expectType<Equal<typeof r3, bigint>>();
const c1 = clamp(5, 1, 3);
const c2 = clamp(5n, 1n, 3n);
expectType<Equal<typeof c1, number>>();
expectType<Equal<typeof c2, bigint>>();

// Money.
const minor = toMinorUnits("1.23", { currency: "USD" });
expectType<Equal<typeof minor, bigint>>();
const custom: MoneyOptions = { currency: "XYZ", fractionDigits: 3 };
expectType<Equal<typeof toMinorUnitsFromSubpath, typeof toMinorUnits>>();
const added = addMoney("1.000", "2.000", custom);
const shown = formatMoney("1", custom);
expectType<Equal<typeof added, string>>();
expectType<Equal<typeof shown, string>>();

// Error guard narrows the code to the requested literal.
declare const caught: unknown;
if (hasErrorCode(caught, "ERR_TIMEOUT")) expectType<Equal<typeof caught.code, "ERR_TIMEOUT">>();
if (hasErrorCode(caught)) expectType<Equal<typeof caught.code, string>>();
const code: PreciseKitErrorCode = "ERR_INVALID_ARG_TYPE";
void code;

// v0.9.0 type contracts.
const usdHelper: MoneyHelper = createMoneyHelper({ currency: "USD" });
const splitRes = splitMoney("10.00", 3, { currency: "USD" });
expectType<Equal<typeof splitRes, string[]>>();
const synced: TryResult<number> = trySync(() => 42);
if (synced.ok) expectType<Equal<typeof synced.value, number>>();
const serialized: SerializedError = serializeError(caught);
const diffs: ObjectDiffEntry[] = diffObjects({ a: 1 }, { a: 2 });
const deduped = dedupeAsync(async (id: string) => id.length);
const dedupedCall = deduped("abc");
expectType<Equal<typeof dedupedCall, Promise<number>>>();
void usdHelper;
void serialized;
void diffs;

// v0.9.4 readonly parameter & sumBy overload contracts.
const roNums = [3, 1, 2] as const;
const roUnique: number[] = unique(roNums);
const roChunks: number[][] = chunk(roNums, 2);
const roFiltered: number[] = filterBy(roNums, (n, _i, arr) => {
  expectType<Equal<typeof arr, readonly [3, 1, 2]>>();
  return n > 1;
});
const mutNums = [3, 1, 2];
const mutFiltered: number[] = filterBy(mutNums, (n, _i, arr) => {
  expectType<Equal<typeof arr, number[]>>();
  return n > 1;
});
const roSorted: number[] = quickSort(roNums);
const roFound: number = binarySearch(roNums, 2);
const roSum: number = sumValueInArray(roNums);
const roMed: number = median(roNums);
const roPicked = pick({ a: 1, b: "x" }, ["a"] as const);
const roOmitted = omit({ a: 1, b: "x" }, ["b"] as const);
const sumByNum = sumBy([{ v: 1 }, { v: 2 }] as const, (item) => item.v);
const sumByStr = sumBy([{ v: "0.1" }, { v: "0.2" }] as const, (item) => item.v);
expectType<Equal<typeof sumByNum, number>>();
expectType<Equal<typeof sumByStr, number | bigint | string>>();
void [roUnique, roChunks, roFiltered, mutFiltered, roSorted, roFound, roSum, roMed, roPicked, roOmitted];

// v0.10.0 subpath & feature type contracts.
const slugText: string = textSlugify(textStrip(" hi "));
const errCode: string | undefined = errGetCode(caught);
const errSync = errTrySync(() => 123);
const isRt: boolean = rtIsNode() && rtIsServer();
const fmtDate: string = dateFormatDate("2026-01-15", "yyyy-MM-dd");
const validDateObj: boolean = dateIsValidDate(new Date());
const calDates: string[] = [
  subCalendarMonths("2026-03-31", 1),
  addCalendarYears("2024-02-29", 1),
  subCalendarYears("2024-02-29", 1),
  toCalendarDateInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh"),
];
const moneySign: boolean = isPositiveMoney("1.00", { currency: "USD" }) && isNegativeMoney("-1.00", { currency: "USD" });
const customCurr: string = parseLocalizedCurrency("PTS\u00a01,234.56", { locale: "en-US", currency: "PTS", allowCustomCurrency: true });
const jsonOut = safeJsonStringify({ ok: true }, { space: 2, maxBytes: 128 });
const qsOut: string = buildQueryString({ a: "1" });
const concLim = createConcurrencyLimiter(2);
const concCleared: number = concLim.clear();
const rateLim = createRateLimiter({ limit: 5, windowMs: 1000 });
const rateCleared: number = rateLim.clear(new Error("stop"));
void [slugText, errCode, errSync, isRt, fmtDate, validDateObj, calDates, moneySign, customCurr, jsonOut, qsOut, concCleared, rateCleared];

// v1.0.0-rc.1 KeySelector uses `unknown`, never `any`.
expectType<Equal<ReturnType<KeySelector<{ id: number }>>, unknown>>();

// v1.1.0 contracts: createCircuitBreaker, ERR_CIRCUIT_OPEN, WithRetryOptions, percentToRate/rateToPercent, MoneyHelper.convert.
const cbOpts: CircuitBreakerOptions = { failureThreshold: 3, resetTimeoutMs: 5000 };
const cb: CircuitBreaker = createCircuitBreaker(cbOpts);
const cb2: CircuitBreaker = subCreateCircuitBreaker();
const cbState: CircuitBreakerState = cb.state;
const cbSnap: CircuitBreakerSnapshot = cb.getSnapshot();
const cbCode: PreciseKitErrorCode = "ERR_CIRCUIT_OPEN";
const retryOpts: WithRetryOptions = { retryCount: 2, delay: 10 };
const retrySubOpts: SubWithRetryOptions = retryOpts;
expectType<Equal<WithRetryOptions, WithRetryParameters>>();
const retryCall = () => withRetry(async () => 1, retrySubOpts);
const rateStr: string = percentToRate("8.25");
const pctStr: string = rateToPercent(0.29);
const subRateStr: string = moneyPercentToRate(15);
const subPctStr: string = moneyRateToPercent("0.15");
const convertedVnd: string = usdHelper.convert("100.00", "25450", "VND");
void [cb2, cbState, cbSnap, cbCode, retryCall, rateStr, pctStr, subRateStr, subPctStr, convertedVnd];

// v1.2.0 contracts: withFallback & WithFallbackOptions.
const fbOpts: WithFallbackOptions = { shouldFallback: (err) => hasErrorCode(err, "ERR_CIRCUIT_OPEN") };
const fbSubOpts: SubWithFallbackOptions = fbOpts;
const fbVal = withFallback(() => 42, "fallback", fbOpts);
const fbSubVal = subWithFallback(async () => "live", () => "cached", fbSubOpts);
expectType<Equal<typeof fbVal, Promise<number | string>>>();
expectType<Equal<typeof fbSubVal, Promise<string>>>();
void [fbVal, fbSubVal];

// v1.3.0 contracts: crypto subpath, fintech, csv, iso duration, streaming & token bucket.
const uuid7: string = generateUuidV7();
const subUuid7: string = cryptoUuidV7();
const tokStr: string = generateToken(32, { encoding: "hex" });
const b64Str: string = encodeBase64Url("hello");
const b64Bytes: Uint8Array = decodeBase64Url(b64Str);
const digestP: Promise<string> = sha256("hello");
const hmacP: Promise<string> = hmacSha256("sec", "msg");
const subHmacP: Promise<string> = cryptoHmacSha256("sec", "msg");
const verifyOpts: VerifyHmacOptions = { prefix: "sha256=" };
const verifyP: Promise<boolean> = verifyHmacSha256("sec", "msg", "sha256=00", verifyOpts);
const subVerifyP: Promise<boolean> = cryptoVerifyHmac("sec", "msg", "00");
const bpsRate: string = basisPointsToRate(50);
const rateBps: string = rateToBasisPoints("0.005");
const pctDelta: string = percentageChange(100, 125);
const ciOpts: CompoundInterestOptions = { currency: "USD", compoundsPerYear: 12 };
const ciRes: CompoundInterestResult = compoundInterest("1000", "0.05", 2, ciOpts);
const loanRes: LoanAmortizationResult = amortizeLoan("10000", "0.06", 12, { currency: "USD" });
const luhnOk: boolean = isValidLuhn("79927398713");
const csvRows = parseCsv("a,b\n1,2");
const csvObjs = parseCsv("a,b\n1,2", { headers: true });
const csvOpts: ParseCsvOptions = { delimiter: ";", skipEmptyLines: true };
expectType<Equal<typeof csvRows, string[][]>>();
expectType<Equal<typeof csvObjs, Record<string, string>[]>>();
const isoParts: IsoDurationParts = parseIsoDuration("PT1H30M");
const isoStr: string = formatIsoDuration(isoParts);
const mappedStream = mapAsyncIterable([1, 2], async (x) => String(x), { concurrency: 2 });
const batchedStream = batchAsyncIterable([1, 2, 3], { batchSize: 2 });
const tbOpts: TokenBucketOptions = { capacity: 10, refillTokens: 2, refillIntervalMs: 1000 };
const tb: TokenBucket = createTokenBucket(tbOpts);
const tbTry: boolean = tb.tryAcquire(1);
void [uuid7, subUuid7, tokStr, b64Bytes, digestP, hmacP, subHmacP, verifyP, subVerifyP, bpsRate, rateBps, pctDelta, ciRes, loanRes, luhnOk, csvOpts, isoStr, mappedStream, batchedStream, tbTry];

// v1.4.0 contracts: JWT, identifiers, encodings, token units, valuation, Cron and CSV output.
const signOpts: SignJwtOptions = { expiresInSec: 60, issuedAt: false, kid: "k1" };
const verifyJwtOpts: VerifyJwtOptions = { issuer: "api", audience: ["web"] as const, requiredClaims: ["exp"] as const };
const signedJwt: Promise<string> = signJwtHs256({ sub: "u", role: { admin: true } }, new Uint8Array(32), signOpts);
const describeJwt = (result: VerifyJwtResult): string => {
  if (result.valid) {
    expectType<Equal<typeof result.header.alg, "HS256">>();
    return result.payload.sub ?? "";
  }
  const reason: JwtFailureReason = result.reason;
  return reason;
};
expectType<Equal<ReturnType<typeof verifyJwtHs256>, Promise<VerifyJwtResult>>>();
const unverified: DecodedJwt = decodeJwt("a.b.c", { maxBytes: 100 });
const ids: [string, number, number] = [generateUlid({ timestamp: new Date() }), extractUlidTimestamp("x"), extractUuidV7Timestamp("x")];
const codecs: [string, Uint8Array, string, Uint8Array, string, Uint8Array] = [
  encodeBase32("a", { alphabet: "crockford", padding: true }), decodeBase32("ME"), encodeBase58("a", { alphabet: "ripple" }), decodeBase58("2g"),
  encodeHex("a", { prefix: true }), decodeHex("61", { prefix: "forbidden", maxBytes: 1 }),
];
declare const maybeAddress: unknown;
if (isHexAddress(maybeAddress)) expectType<Equal<typeof maybeAddress, string>>();
const shortAddress: string = shortenAddress("0x", { prefixLength: 4, ellipsis: "..." });
const tokenUnits: [bigint, string, bigint] = [parseTokenUnits("1", 18), formatTokenUnits(1n, 18, { maxFractionDigits: 2, roundingMode: "down" }), convertTokenUnits("1", 6, 18)];
const valuations: [string, string, string] = [
  netPresentValue("0.1", [-1, "2", 3n] as const, { currency: "USD", initialAtZero: false }),
  internalRateOfReturn(["-1", "2"], { decimals: 8, roundingMode: "half-up", maxIterations: 50 }), prorateByDays("1", 1, 30, { currency: "USD" }),
];
const schedule: ParsedCron = parseCron("0 0 * * *");
const cronOpts: NextCronOptions = { from: 0, timeZone: "UTC", fold: "later", maxYears: 1 };
const cronDates: [Date, Date[], boolean, boolean] = [nextCronDate(schedule, cronOpts), nextCronOccurrences("@daily", 2, cronOpts), matchesCron(schedule, 0), isValidCron(null)];
const csvOutOpts: StringifyCsvOptions = { headers: ["a"], newline: "\r\n", includeBom: true };
interface CsvRowType { a: number; b?: string }
const typedCsvRows: Array<Pick<CsvRowType, "a" | "b">> = [{ a: 1 }];
const csvOutputs: string[] = [stringifyCsv([["a", 1]] as const, { headers: false }), stringifyCsv([{ a: 1 }], csvOutOpts), stringifyCsv(typedCsvRows)];
const extendedHelper: ExtendedMoneyHelper = createMoneyHelper({ currency: "USD" });
const helperNpv: string = extendedHelper.netPresentValue("0.1", ["1"]);
const helperLoan: LoanAmortizationResult = extendedHelper.amortizeLoan("1", "0", 1);
// Code written against 1.3: the helper still fits MoneyHelper, and a mock without the new methods still implements it.
const olderHelper: MoneyHelper = extendedHelper;
declare const { compoundInterest: droppedInterest, amortizeLoan: droppedLoan, netPresentValue: droppedNpv, ...olderShape }: ExtendedMoneyHelper;
const olderMock: MoneyHelper = { ...olderShape, add: () => "1.00" };
void [signedJwt, verifyJwtOpts, describeJwt, unverified, ids, codecs, shortAddress, tokenUnits, valuations, cronDates, csvOutputs, helperNpv, helperLoan, olderHelper, olderMock, droppedInterest, droppedLoan, droppedNpv];

// Negative cases: each line must be a compile error.
// @ts-expect-error an object is not a NumericInput
summary({}, 1);
// @ts-expect-error divide needs two operands
divide(1);
// @ts-expect-error a boolean is not a NumericInput
round(true);
// @ts-expect-error currency is required
toMinorUnits("1", {});
// @ts-expect-error roundingMode is required for roundMoney
roundMoney("1", { currency: "USD" });
// @ts-expect-error concurrency is required
mapConcurrent([1], async (v) => v, {});
// @ts-expect-error unknown rounding mode
round(1, 2, "nearest");
// @ts-expect-error fractionDigits must be a number
toMinorUnits("1", { currency: "XYZ", fractionDigits: "3" });
// @ts-expect-error not a known error code
const bad: PreciseKitErrorCode = "ERR_NOPE";
void bad;
// @ts-expect-error parts must be a number
splitMoney("10.00", "3", { currency: "USD" });
// @ts-expect-error before must be a plain object record
diffObjects(123, {});
// @ts-expect-error fn must be callable
trySync(42);
// @ts-expect-error allowCustomCurrency must be a boolean
parseLocalizedCurrency("$1", { locale: "en-US", currency: "USD", allowCustomCurrency: "yes" });
// @ts-expect-error maxBytes must be a number
safeJsonStringify({}, { maxBytes: "10" });
// v1.4.0 negative cases.
// @ts-expect-error a secret is required
signJwtHs256({});
// @ts-expect-error registered claims are typed
signJwtHs256({ exp: "soon" }, "secret");
// @ts-expect-error the algorithm is fixed
verifyJwtHs256("t", "secret", { algorithms: ["none"] });
// @ts-expect-error the payload exists only on a valid result
verifyJwtHs256("t", "secret").then((result) => result.payload);
// @ts-expect-error unknown alphabet
encodeBase58("a", { alphabet: "flickr" });
// @ts-expect-error the output is a string, so no prefix policy applies
encodeHex("a", { prefix: "required" });
// @ts-expect-error decimals is required
parseTokenUnits("1");
// @ts-expect-error a number cannot hold token units exactly
formatTokenUnits(1, 18);
// @ts-expect-error currency is required
netPresentValue("0.1", ["1"], {});
// @ts-expect-error the guess option does not exist
internalRateOfReturn(["-1", "2"], { guess: 0.1 });
// @ts-expect-error day counts are numbers
prorateByDays("1", "1", 30, { currency: "USD" });
// @ts-expect-error text dates are not accepted
matchesCron("* * * * *", "2026-01-01");
// @ts-expect-error unknown fold policy
nextCronDate("* * * * *", { fold: "first" });
// @ts-expect-error the parsed schedule is read-only
parseCron("* * * * *").hours.push(1);
// @ts-expect-error rows cannot be bare cells
stringifyCsv(["a"]);
// @ts-expect-error a lone carriage return is not a supported newline
stringifyCsv([["a"]], { newline: "\r" });

import type { ExtendedMoneyHelper as Extended } from "../../dist/subpaths/money.mjs";
type FactoryResult = ReturnType<typeof createMoneyHelper>;
const helper = createMoneyHelper({ currency: "USD" });
const injected = <T extends Pick<MoneyHelper, "add">>(money: T) => money.add("1", "2");
const lightweight: Pick<MoneyHelper, "add"> = { add: () => "3.00" };
const overrides: Partial<MoneyHelper> = lightweight;
const financeOverrides: Partial<Extended> = { netPresentValue: helper.netPresentValue };
const structural: Omit<Extended, "compoundInterest" | "amortizeLoan" | "netPresentValue"> = { ...helper, ...overrides };
const complete: FactoryResult = { ...helper, ...financeOverrides };
injected(lightweight);
injected(structural);
complete.amortizeLoan("100", "0.05", 12, { currency: "JPY" });
complete.compoundInterest("100", "0.05", 2, { roundingMode: "half-even" });
complete.netPresentValue("0", ["1"]);
