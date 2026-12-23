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
