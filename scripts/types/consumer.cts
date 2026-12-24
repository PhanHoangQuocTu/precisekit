// CommonJS consumer: the `require` condition must resolve `.d.ts` with the same overloads.
import {
  amortizeLoan,
  basisPointsToRate,
  batchAsyncIterable,
  compoundInterest,
  createCircuitBreaker,
  createMoneyHelper,
  createRateLimiter,
  createTokenBucket,
  decodeBase64Url,
  dedupeAsync,
  deleteByPath,
  diffObjects,
  encodeBase64Url,
  escapeCsvCell,
  filterBy,
  formatIsoDuration,
  generateToken,
  generateUuidV7,
  hmacSha256,
  isValidLuhn,
  mapAsyncIterable,
  memoizeAsync,
  parseCsv,
  parseIsoDuration,
  percentToRate,
  percentageChange,
  pick,
  pollUntil,
  prorateMoney,
  quickSort,
  rateToBasisPoints,
  rateToPercent,
  sanitizeFilename,
  serializeError,
  sha256,
  splitMoney,
  startOfDayInTimeZone,
  sumBy,
  summary,
  toMinorUnits,
  tryAsync,
  trySync,
  unique,
  verifyHmacSha256,
  withFallback,
} from "../../dist/index.js";
import type {
  CircuitBreaker,
  CompoundInterestResult,
  IsoDurationParts,
  LoanAmortizationResult,
  MoneyHelper,
  ObjectDiffEntry,
  PreciseKitErrorCode,
  RateLimiter,
  SerializedError,
  TokenBucket,
  TryResult,
  WithFallbackOptions,
  WithRetryOptions,
} from "../../dist/index.js";
import { generateUuidV7 as cjsCryptoUuidV7 } from "../../dist/subpaths/crypto.js";
import { slugify as textSlugify } from "../../dist/subpaths/text.js";
import { getErrorCode as errGetCode } from "../../dist/subpaths/errors.js";
import { isNode as rtIsNode } from "../../dist/subpaths/runtime.js";
import { formatDate as dateFormatDate } from "../../dist/subpaths/date.js";
import { signJwtHs256, verifyJwtHs256, decodeJwt, generateUlid, extractUlidTimestamp, extractUuidV7Timestamp, encodeBase32, decodeBase32, encodeBase58, decodeBase58, encodeHex, decodeHex, isHexAddress, shortenAddress, parseTokenUnits, formatTokenUnits, convertTokenUnits, netPresentValue, internalRateOfReturn, prorateByDays, parseCron, isValidCron, matchesCron, nextCronDate, nextCronOccurrences, stringifyCsv } from "../../dist/index.js";
import type { SignJwtOptions, VerifyJwtOptions, VerifyJwtResult, JwtFailureReason, DecodedJwt, ParsedCron, NextCronOptions, StringifyCsvOptions, ExtendedMoneyHelper } from "../../dist/index.js";

type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
const expectType = <T extends true>(): T | undefined => undefined;

const n = summary(1, 2);
const b = summary(1n, 2n);
const s = summary("1", "2");
expectType<Equal<typeof n, number>>();
expectType<Equal<typeof b, bigint>>();
expectType<Equal<typeof s, string>>();
expectType<Equal<ReturnType<typeof toMinorUnits>, bigint>>();

// v0.9.0 CommonJS type contracts.
const usd: MoneyHelper = createMoneyHelper({ currency: "USD" });
const shares = splitMoney("10.00", 3, { currency: "USD" });
const prorated = prorateMoney("30.00", 10, 30, { currency: "USD" });
expectType<Equal<typeof shares, string[]>>();
expectType<Equal<typeof prorated, string>>();
const start = startOfDayInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh");
expectType<Equal<typeof start, Date>>();
const safeName = sanitizeFilename("../a.pdf");
const csvCell = escapeCsvCell("=1+1");
expectType<Equal<typeof safeName, string>>();
expectType<Equal<typeof csvCell, string>>();
const syncRes: TryResult<number> = trySync(() => 1);
const asyncRes = tryAsync(async () => "ok");
expectType<Equal<typeof asyncRes, Promise<TryResult<string>>>>();
const errObj: SerializedError = serializeError(new Error("boom"));
const updated = deleteByPath({ a: { b: 1 } }, "a.b");
const diffs: ObjectDiffEntry[] = diffObjects({ a: 1 }, { a: 2 });
const deduped = dedupeAsync(async (id: string) => id.length);
const memoized = memoizeAsync(async (k: number) => String(k), { maxSize: 10, ttlMs: 1000 });
const rate: RateLimiter = createRateLimiter({ limit: 5, windowMs: 1000 });
const polled = pollUntil(() => true, { intervalMs: 10 });
expectType<Equal<ReturnType<typeof deduped>, Promise<number>>>();
expectType<Equal<ReturnType<typeof memoized>, Promise<string>>>();
expectType<Equal<typeof polled, Promise<boolean>>>();
void usd;
void syncRes;
void errObj;
void updated;
void diffs;
void rate;

// v0.9.4 readonly & sumBy CommonJS contracts.
const ro = [1, 2, 3] as const;
const uniqRo: number[] = unique(ro);
const sortedRo: number[] = quickSort(ro);
const filteredRo: number[] = filterBy(ro, (n) => n > 1);
const pickedRo = pick({ a: 1, b: 2 }, ["a"] as const);
const sumNum = sumBy(ro, (n) => n);
expectType<Equal<typeof sumNum, number>>();
void [uniqRo, sortedRo, filteredRo, pickedRo];

// v0.10.0 CommonJS subpath contracts.
const cjsText: string = textSlugify("hello");
const cjsErr: string | undefined = errGetCode(new Error("x"));
const cjsRt: boolean = rtIsNode();
const cjsDate: string = dateFormatDate("2026-01-15", "yyyy-MM-dd");
const cjsCleared: number = rate.clear();
void [cjsText, cjsErr, cjsRt, cjsDate, cjsCleared];

// v1.1.0 CommonJS contracts.
const cjsBreaker: CircuitBreaker = createCircuitBreaker({ failureThreshold: 2 });
const cjsCircuitCode: PreciseKitErrorCode = "ERR_CIRCUIT_OPEN";
const cjsRetryOpts: WithRetryOptions = { retryCount: 1 };
const cjsRate: string = percentToRate("8.25");
const cjsPct: string = rateToPercent(0.29);
const cjsConverted: string = usd.convert("10.00", "25450", "VND");
const cjsFbOpts: WithFallbackOptions = { shouldFallback: () => true };
const cjsFb: Promise<string> = withFallback(async () => "ok", "backup", cjsFbOpts);
void [cjsBreaker, cjsCircuitCode, cjsRetryOpts, cjsRate, cjsPct, cjsConverted, cjsFb];

// v1.3.0 CommonJS contracts.
const cjsUuid: string = generateUuidV7() + cjsCryptoUuidV7();
const cjsTok: string = generateToken(16);
const cjsB64: Uint8Array = decodeBase64Url(encodeBase64Url("hi"));
const cjsHashes: [Promise<string>, Promise<string>, Promise<boolean>] = [sha256("hi"), hmacSha256("k", "v"), verifyHmacSha256("k", "v", "00")];
const cjsBps: string = basisPointsToRate(25) + rateToBasisPoints(0.01) + percentageChange(10, 15);
const cjsComp: CompoundInterestResult = compoundInterest("100", "0.05", 1, { currency: "USD" });
const cjsLoan: LoanAmortizationResult = amortizeLoan("100", "0", 2, { currency: "USD" });
const cjsLuhn: boolean = isValidLuhn("79927398713");
const cjsCsv: string[][] = parseCsv("a,b\n1,2");
const cjsCsvObj: Record<string, string>[] = parseCsv("a,b\n1,2", { headers: true });
const cjsIso: IsoDurationParts = parseIsoDuration(formatIsoDuration({ minutes: 5 }));
const cjsStream = mapAsyncIterable([1], (x) => x);
const cjsBatches = batchAsyncIterable([1, 2], { batchSize: 1 });
const cjsBucket: TokenBucket = createTokenBucket({ capacity: 2, refillTokens: 1, refillIntervalMs: 100 });
void [cjsUuid, cjsTok, cjsB64, cjsHashes, cjsBps, cjsComp, cjsLoan, cjsLuhn, cjsCsv, cjsCsvObj, cjsIso, cjsStream, cjsBatches, cjsBucket];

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

// @ts-expect-error an object is not a NumericInput
summary({}, 1);
// @ts-expect-error parts must be a number
splitMoney("10.00", "3", { currency: "USD" });
// @ts-expect-error limit and windowMs are required
createRateLimiter({});
// @ts-expect-error filename must be a string
sanitizeFilename(123);
// @ts-expect-error before must be a plain object record
diffObjects("bad", {});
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
