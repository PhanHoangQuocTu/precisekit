import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, mkdirSync, rmSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const npm = process.env.npm_execpath ?? "npm";
const manifest = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const packageParts = manifest.name.split("/");
function run(binary, args, cwd = root) {
  if (binary === npm && process.env.npm_execpath) {
    args = [npm, ...args];
    binary = process.execPath;
  }
  const result = spawnSync(binary, args, { cwd, encoding: "utf8", env: process.env });
  if (result.error) throw new Error([binary, ...args].join(" ") + "\n" + result.error.message);
  if (result.status !== 0) throw new Error([binary, ...args].join(" ") + "\n" + result.stdout + result.stderr + (result.error ?? ""));
  if (/npm warn|npm error/i.test(result.stderr)) throw new Error(result.stderr);
  return result.stdout;
}
const release = join(root, ".release");
mkdirSync(release, { recursive: true });
const packOutput = JSON.parse(run(npm, ["pack", "--ignore-scripts", "--json", "--pack-destination", release]));
// npm 11 returns an array. npm 12 returns an object keyed by package name.
const packs = Object.values(packOutput);
assert.equal(packs.length, 1, "Expected npm pack to produce exactly one tarball");
const [pack] = packs;
assert.equal(pack.name, manifest.name, "packed name must match the working manifest");
assert.equal(pack.version, manifest.version, "packed version must match the working manifest");
const names = pack.files.map(file => file.path);
const allowed = ["package.json", "README.md", "llms.txt", "LICENSE", "THIRD_PARTY_NOTICES.md", "CHANGELOG.md", "SECURITY.md"];
for (const name of ["dist/index.js", "dist/index.mjs", "dist/index.d.ts", "dist/index.d.mts", "README.md", "llms.txt", "LICENSE", "THIRD_PARTY_NOTICES.md"]) assert.ok(names.includes(name), name);
for (const subpath of ["money", "math", "locale", "date", "timezone", "normalization", "security", "crypto", "async", "object", "array", "formatter", "text", "validator", "errors", "runtime"]) {
  for (const ext of ["js", "mjs", "d.ts", "d.mts"]) {
    assert.ok(names.includes(`dist/subpaths/${subpath}.${ext}`), `missing dist/subpaths/${subpath}.${ext}`);
  }
}
assert.ok(names.every(name => name.startsWith("dist/") || allowed.includes(name)), "Unexpected packaged file");
assert.ok(!names.some(name => name.endsWith(".map")), "Source maps must not ship");
const artifact = resolve(release, pack.filename);
const consumer = mkdtempSync(join(tmpdir(), "precisekit-consumer-"));
try {
writeFileSync(join(consumer, "package.json"), JSON.stringify({ name: "release-consumer", version: "1.0.0", private: true }));
run(npm, ["install", "--no-fund", "--fetch-retries=0", artifact], consumer);
const installed = readdirSync(join(consumer, "node_modules")).filter((entry) => !entry.startsWith("."));
assert.deepEqual(installed, ["@fatdevcon"], "Installing the package must add no other package");
const installedPackage = join(consumer, "node_modules", ...packageParts);
assert.deepEqual(readdirSync(join(consumer, "node_modules", packageParts[0])), [packageParts[1]], "The package scope must contain only PreciseKit");
const installedManifest = join(installedPackage, "package.json");
const shipped = JSON.parse(readFileSync(installedManifest, "utf8"));
assert.equal(shipped.name, manifest.name, "packed name must match the working manifest");
assert.equal(shipped.version, manifest.version, "packed version must match the working manifest");
assert.equal(shipped.dependencies, undefined);
assert.equal(shipped.peerDependencies, undefined);
assert.equal(shipped.optionalDependencies, undefined);
for (const field of ["exports", "main", "module", "types", "sideEffects", "engines"]) {
  assert.deepEqual(shipped[field], manifest[field], `packed ${field} must match the working manifest`);
}
for (const file of ["index.js", "index.mjs"]) {
  const code = readFileSync(join(installedPackage, "dist", file), "utf8");
  assert.ok(code.split("\n").length > 500, `${file} must stay readable, not minified`);
  assert.ok(!/\b(eval|child_process|XMLHttpRequest)\b|process\.env|new Function\(|require\(["'](?!node:)/.test(code), `${file} must not touch eval, the shell, the network or the environment`);
  assert.doesNotMatch(code, /\b(?:fetch|WebSocket|EventSource)\s*\(/, `${file} must not initiate network calls`);
}
for (const file of readdirSync(join(installedPackage, "dist", "subpaths")).filter(entry => entry.endsWith(".js") || entry.endsWith(".mjs"))) {
  const code = readFileSync(join(installedPackage, "dist", "subpaths", file), "utf8");
  assert.ok(!/\b(eval|child_process|XMLHttpRequest)\b|process\.env|new Function\(|require\(["'](?!\.\/|node:)/.test(code), `subpaths/${file} must not touch eval, the shell, external packages or the environment`);
  assert.doesNotMatch(code, /\b(?:fetch|WebSocket|EventSource)\s*\(/, `subpaths/${file} must not initiate network calls`);
}
const probe = readFileSync(join(root, "scripts/verify-package.mjs"), "utf8");
writeFileSync(join(consumer, "probe.mjs"), probe);
const copySmoke = directory => copyFileSync(join(root, "scripts/smoke-v140.mjs"), join(directory, "smoke-v140.mjs"));
copySmoke(consumer);
console.log(run(process.execPath, ["probe.mjs", installedManifest], consumer).trim());
console.log(run("bun", ["run", "probe.mjs", installedManifest], consumer).trim());

const bunVersion = run("bun", ["--version"]).trim();
const installers = [
  { name: "yarn", version: manifest.devDependencies["@yarnpkg/cli-dist"],
    binary: process.execPath, args: [join(root, "node_modules/@yarnpkg/cli-dist/bin/yarn.js")] },
  { name: "pnpm", version: manifest.devDependencies.pnpm,
    binary: process.execPath, args: [join(root, "node_modules/pnpm/bin/pnpm.mjs")] },
  { name: "bun", version: bunVersion, binary: "bun", args: [] },
];
for (const { name, version, binary, args } of installers) {
  const project = mkdtempSync(join(consumer, `precisekit-${name}-`));
  copyFileSync(artifact, join(project, "precisekit.tgz"));
  writeFileSync(join(project, "package.json"), JSON.stringify({
    name: "release-consumer", version: "1.0.0", private: true, packageManager: `${name}@${version}`,
    dependencies: { [manifest.name]: "file:./precisekit.tgz" },
  }));
  if (name === "yarn") {
    writeFileSync(join(project, "yarn.lock"), "");
    writeFileSync(join(project, ".yarnrc.yml"), "nodeLinker: node-modules\nenableGlobalCache: false\nenableImmutableInstalls: false\n");
  }
  assert.equal(run(binary, [...args, "--version"], project).trim(), version);
  run(binary, [...args, "install"], project);
  const installed = join(project, "node_modules", ...packageParts, "package.json");
  assert.equal(JSON.parse(readFileSync(installed, "utf8")).version, manifest.version);
  writeFileSync(join(project, "probe.mjs"), probe);
  copySmoke(project);
  run(process.execPath, ["probe.mjs", installed], project);
  console.log(`${name} ${version} installed the tarball and verified ESM and CommonJS exports.`);
}

const packageSpecifier = JSON.stringify(manifest.name);
const fixture = `import { formatCurrency, shortenString, getCountryCurrencies, summary, factorial, divide, NumericRangeError, getAbortError, isAbortError, wait, withRetry, getTimeZoneOffset, formatInTimeZone, type Comparator, type BytesFormatOptions, type NumericInput, type AbortErrorType, type WithRetryParameters, type DateInput, type TimeZoneNameStyle, type TimeZoneOffsetOptions, formatDate, parseISO, addDays, addMonths, addYears, startOfDay, endOfDay, differenceInCalendarDays, isWithinInterval, isNode, enumerate, sumBy, safeJsonParse, buildQueryString, type DateInterval, type WeekOptions, type SafeJsonResult, type QueryValue, parseDuration, parseBytes, setByPath, escapeRegExp, type FormatDateOptions, type ParseBytesOptions, type DateFnsLikeLocale } from ${packageSpecifier};
import { strip, lstrip, rstrip, title, firstChar, lastChar, safeToNumber, safeToInteger, safeToBigInt, safeToBoolean, safeToString, capitalize } from ${packageSpecifier};
type Equal<A, B> = (<T>() => T extends A ? 1 : 2) extends (<T>() => T extends B ? 1 : 2) ? true : false;
type Expect<T extends true> = T;
type ConversionTypes = [
  Expect<Equal<ReturnType<typeof safeToNumber>, number | null>>,
  Expect<Equal<ReturnType<typeof safeToInteger>, number | null>>,
  Expect<Equal<ReturnType<typeof safeToBigInt>, bigint | null>>,
  Expect<Equal<ReturnType<typeof safeToBoolean>, boolean | null>>,
  Expect<Equal<ReturnType<typeof safeToString>, string | null>>,
  Expect<Equal<Parameters<typeof safeToNumber>, [value: unknown]>>
];
const external: unknown = JSON.parse("null");
const conversions = [safeToNumber(external), safeToInteger(external), safeToBigInt(external), safeToBoolean(external), safeToString(external)];
const cleaned: string[] = [strip(" x "), lstrip(".x", "."), rstrip("x.", "."), title("x"), firstChar("x"), lastChar("x"), capitalize("istanbul", "tr")];
const fallback: number = safeToNumber(external) ?? 0;
// @ts-expect-error safe results must be narrowed before use
const unsafeNumber: number = safeToNumber(external);
// @ts-expect-error cleaning is strict about string input
strip(external);
// @ts-expect-error custom strip characters must be a string
rstrip("text", 1);
// @ts-expect-error no implicit fallback option overload
safeToNumber(external, { fallback: 0 });
void [conversions, cleaned, fallback, unsafeNumber];
const typeProof: ConversionTypes = [true, true, true, true, true, true];
void typeProof;
const value: string = formatCurrency(1, "USD");
const countries: string[] = getCountryCurrencies("VN");
const compare: Comparator<number> = (a, b) => a - b;
const options: BytesFormatOptions = { base: 1024 };
shortenString(value, { endLength: 2 });
formatCurrency("1", "USD"); // numeric strings are valid input
// @ts-expect-error objects are not numeric input
formatCurrency({}, "USD");
// @ts-expect-error base is constrained
const badOptions: BytesFormatOptions = { base: 2 };
const asNumber: number = summary(1, 2);
const asBigint: bigint = summary(1n, 2n);
const asString: string = summary("1", 2);
const factorialBig: bigint = factorial(25n);
const quotient: string = divide(10n, 3n, { precision: 5 });
const input: NumericInput = "1e30";
const abortError: AbortErrorType = getAbortError();
const retryOptions: WithRetryParameters = { retryCount: 1, delay: ({ count }) => count * 10 };
const pendingWait: Promise<void> = wait(10);
const retried: Promise<string> = withRetry(async () => "ok", retryOptions);
const dateInput: DateInput = "2026-01-15T12:00:00Z";
const timeZoneNameStyle: TimeZoneNameStyle = "shortOffset";
const timeZoneOffsetOptions: TimeZoneOffsetOptions = { unit: "hours", direction: "utc" };
const offset: number = getTimeZoneOffset(dateInput, "Asia/Ho_Chi_Minh", timeZoneOffsetOptions);
const zonedDate: string = formatInTimeZone(dateInput, "Asia/Ho_Chi_Minh");
const dateOptions: FormatDateOptions = { timeZone: "UTC", locale: "fr", weekStartsOn: 1 };
const dateText: string = formatDate(dateInput, "yyyy-MM-dd", dateOptions);
const parsedDate: Date = parseISO("2026-01-15");
const later: Date = addMonths(addDays(startOfDay(parsedDate), 1), 1);
const days: number = differenceInCalendarDays(endOfDay(later), parsedDate);
const milliseconds: number = parseDuration("1h");
const bytes: number = parseBytes("1 KiB");
const exactBytes: bigint = parseBytes("1 QB", { bigint: true });
const parseOptions: ParseBytesOptions = { base: 1024 };
const nested: { a: number } = setByPath({ a: 1 }, "a", 2);
const escaped: string = escapeRegExp("a.b");
const customLocale: DateFnsLikeLocale = { code: "vi" };
const interval: DateInterval = { start: dateInput, end: later };
const week: WeekOptions = { weekStartsOn: 1 };
const parsedJson: SafeJsonResult<unknown> = safeJsonParse("null");
const query: QueryValue = ["a", "b"];
const queryString: string = buildQueryString({ tag: query });
const nextYear: Date = addYears(parsedDate, 1);
const included: boolean = isWithinInterval(parsedDate, interval);
const nodeRuntime: boolean = isNode();
const enumerated: [number, string][] = enumerate(["a"]);
const total: NumericInput = sumBy([{ amount: "0.1" }, { amount: "0.2" }], item => item.amount);
// @ts-expect-error format must be a string
formatDate(dateInput, 5);
// @ts-expect-error amount must be a number
addDays(dateInput, "1");
// @ts-expect-error a bigint option returns a bigint, not a number
const wrongBytes: number = parseBytes("1 QB", { bigint: true });
void [dateText, days, milliseconds, bytes, exactBytes, parseOptions, nested, escaped, customLocale, interval, week, parsedJson, queryString, nextYear, included, nodeRuntime, enumerated, total, wrongBytes];
if (isAbortError(abortError)) { void abortError.message; }
// @ts-expect-error a number pair returns a number, not a string
const wrongKind: string = summary(1, 2);
try { divide(1, 0); } catch (error) { if (error instanceof NumericRangeError) { const code: string = error.code; void code; } }
void [countries, compare, options, badOptions, asNumber, asBigint, asString, factorialBig, quotient, input, abortError, retryOptions, pendingWait, retried, dateInput, timeZoneNameStyle, timeZoneOffsetOptions, offset, zonedDate, wrongKind];
`;
const v050Fixture = `
import { toMinorUnits, fromMinorUnits, allocateMoney, calculateTax, applyDiscount, parseLocalizedNumber,
  parseLocalizedCurrency, parseLocalizedPercent, normalizeRecord, normalizeArray, mapConcurrent, mapSettledConcurrent,
  batchAsync, isBusinessDay, addBusinessDays, differenceInBusinessDays, nextBusinessDay, isSafeRedirectUrl,
  getSafeRedirectTarget, redactSensitiveFields, sanitizeUrlForLogging,
  type MoneyOptions, type TaxResult, type InferNormalized, type NormalizeResult, type Redacted } from ${packageSpecifier};
const moneyOptions: MoneyOptions = { currency: "USD", roundingMode: "half-even" };
const minor: bigint = toMinorUnits("1.23", moneyOptions);
const major: string = fromMinorUnits(minor, moneyOptions);
const parts: string[] = allocateMoney(major, [1n, "2"] as const, moneyOptions);
const tax: TaxResult = calculateTax(major, "0.08", { ...moneyOptions, mode: "inclusive" });
const discounted: string = applyDiscount(major, { type: "percentage", value: 15 }, moneyOptions).final;
const localized: string[] = [parseLocalizedNumber("1", {locale:"en-US"}), parseLocalizedCurrency("$1",{locale:"en-US",currency:"USD"}), parseLocalizedPercent("1%",{locale:"en-US"})];
const schema = { name: strip, age: safeToInteger, active: safeToBoolean };
type User = InferNormalized<typeof schema>;
type UserProof = Expect<Equal<User, {name:string;age:number;active:boolean}>>;
const userProof: UserProof = true;
const user: NormalizeResult<User> = normalizeRecord({}, schema);
if (user.success) { const age: number = user.data.age; void age; }
else { const path: (string | number)[] = user.errors[0].path; void path; }
const users = normalizeArray([], value => normalizeRecord(value, schema));
if (!users.success) { const entries: {index:number;data:User}[] = users.entries; void entries; }
const mapped: Promise<string[]> = mapConcurrent([1,2] as const, async n => String(n), {concurrency:2});
const settled: Promise<PromiseSettledResult<number>[]> = mapSettledConcurrent([1,2], n => n, {concurrency:2});
const batches: Promise<number[]> = batchAsync([1,2], batch => batch.length, {batchSize:1});
const business: boolean = isBusinessDay("2026-01-01");
const daysOut: string[] = [addBusinessDays("2026-01-01", 1), nextBusinessDay("2026-01-01")];
const countOut: number = differenceInBusinessDays("2026-01-01","2026-01-02");
const safe: boolean = isSafeRedirectUrl("/");
const target: string = getSafeRedirectTarget(null, {fallback:"/"});
const redacted: Redacted<{password:number}> = redactSensitiveFields({password:123}, {keys:["password"]});
const sanitized: string = sanitizeUrlForLogging("invalid");
// @ts-expect-error redacted field may be a replacement string
const originalSecret: number = redacted.password;
// @ts-expect-error result must be narrowed before data access
user.data.age;
// @ts-expect-error invalid rounding literal
toMinorUnits("1", {currency:"USD",roundingMode:"nearest"});
// @ts-expect-error currency is required
toMinorUnits("1", {});
// @ts-expect-error calendar APIs deliberately accept date-only strings
addBusinessDays(new Date(), 1);
// @ts-expect-error readonly array cannot be mutated by a batch processor
batchAsync([1], batch => batch.push(2), {batchSize:1});
void [parts,tax,discounted,localized,userProof,mapped,settled,batches,business,daysOut,countOut,safe,target,sanitized,originalSecret];
`;
const v051Fixture = `
import { compactNullish, hasByPath, pickBy, omitBy, getByPath } from ${packageSpecifier};
const compacted: number[] = compactNullish([1, null, undefined, 0] as readonly (number | null | undefined)[]);
const keptFalsy: (0 | "" | false)[] = compactNullish([0, "", false, null] as const);
const present: boolean = hasByPath({ a: { b: undefined } }, ["a", "b"] as const);
const readonlyPath: boolean = hasByPath({}, "a.b[0]") && getByPath({}, ["a"] as readonly string[]) === undefined;
const picked: Partial<{ a: number; b: string }> = pickBy({ a: 1, b: "x" }, (value, key) => typeof value === "number" && key === "a");
const narrowedPick: Partial<Record<"a" | "b", string>> = pickBy({ a: 1, b: "x" }, (value): value is string => typeof value === "string");
const omitted: Partial<{ a: number; b: string }> = omitBy({ a: 1, b: "x" }, (value) => typeof value === "number");
const narrowedOmit: { a?: number; b?: string } = omitBy({ a: 1, b: "x" as string | null } as { a: number; b: string | null }, (value): value is null => value === null);
// @ts-expect-error omitBy needs a function predicate
omitBy({ a: 1 }, "a");
// @ts-expect-error null is removed from the element type
const stillNullable: null[] = compactNullish([1, null] as (number | null)[]);
// @ts-expect-error the predicate must be a function
pickBy({ a: 1 }, "a");
// @ts-expect-error the path must be a string or an array
hasByPath({}, 5);
void [compacted, keptFalsy, present, readonlyPath, picked, narrowedPick, omitted, narrowedOmit, stillNullable];
`;
const v060Fixture = `
import { addMoney, convertMoney, roundMoney, formatMoney } from "@fatdevcon/precisekit/money";
import { summary as mathSummary, sqrt as mathSqrt, sign as mathSign, minBig as mathMinBig, maxBig as mathMaxBig, hasErrorCode as hasErrCode } from "@fatdevcon/precisekit/math";
import { parseLocalizedNumber as parseLocNum } from "@fatdevcon/precisekit/locale";
import { addCalendarMonths, listBusinessDays, isValidCalendarDate } from "@fatdevcon/precisekit/date";
import { formatInTimeZone as formatTz, utcToZonedParts, zonedTimeToUtc } from "@fatdevcon/precisekit/timezone";
import { createRecordNormalizer, createArrayNormalizer, safeToDecimalString, safeToCalendarDate } from "@fatdevcon/precisekit/normalization";
import { constantTimeEqual, safeJsonParse as safeJsonParseSub, redactSensitiveFields as redactSub } from "@fatdevcon/precisekit/security";
import { createConcurrencyLimiter, createBackoffDelay, withTimeout as withTimeoutSub } from "@fatdevcon/precisekit/async";
import { omitBy as omitBySub } from "@fatdevcon/precisekit/object";
import { compactNullish as compactSub } from "@fatdevcon/precisekit/array";
import { formatCurrency as formatCurrencySub } from "@fatdevcon/precisekit/formatter";
import { isEmail as isEmailSub } from "@fatdevcon/precisekit/validator";
const addedMoney: string = addMoney("0.10", "0.20", { currency: "USD" });
const convertedMoney: string = convertMoney("100.00", "25450", { from: "USD", to: "VND" });
const mathSum: number = mathSummary(0.1, 0.2);
const locNum: string = parseLocNum("1.234,56", { locale: "de-DE" });
const nextMonth: string = addCalendarMonths("2026-01-31", 1);
const businessList: string[] = listBusinessDays("2026-12-24", "2026-12-28");
const validDate: boolean = isValidCalendarDate("2026-02-28");
const tzFormatted: string = formatTz(new Date("2026-01-15T12:00:00Z"), "Asia/Ho_Chi_Minh");
const nestedNorm = createRecordNormalizer({
  note: { normalize: safeToDecimalString, optional: true as const, nullable: true as const },
  dates: createArrayNormalizer(createRecordNormalizer({ d: safeToCalendarDate })),
});
const nestedRes = nestedNorm({ note: null, dates: [{ d: "2026-01-01" }] });
if (nestedRes.success) {
  const n: string | null | undefined = nestedRes.data.note;
  const d: string = nestedRes.data.dates[0].d;
  void [n, d];
}
const limiter = createConcurrencyLimiter(2);
const limited: Promise<number> = limiter(() => 1);
const delayMs: number = createBackoffDelay({ jitter: "equal" })({ count: 1 });
const timed: Promise<number> = withTimeoutSub(Promise.resolve(1), 100, { signal: new AbortController().signal });
const eqSecret: boolean = constantTimeEqual("a", "a");
const safeParsed = safeJsonParseSub('{"ok":true}', { protoPolicy: "strip", maxDepth: 2, maxBytes: 64 });
const patternRedacted = redactSub({ apiToken: "123456" }, { keyPatterns: [/token/i], mask: () => "***" });
const omittedObj = omitBySub({ a: 1, b: null }, (v): v is null => v === null);
const compactedArr: number[] = compactSub([1, null, undefined]);
const formattedMoney: string = formatCurrencySub(12.34, "USD");
const emailOk: boolean = isEmailSub("a@b.com");
const roundedMoney: string = roundMoney("1.005", { currency: "USD", roundingMode: "half-even" });
const formattedExactMoney: string = formatMoney("1234.50", { currency: "USD", locale: "en-US" });
const rootStr: string = mathSqrt("2", { precision: 10 });
const rootNum: number = mathSqrt(9);
const signVal: -1 | 0 | 1 = mathSign("-0.1");
const minVal: string | undefined = mathMinBig([1, "0.5"]);
const maxVal: string | undefined = mathMaxBig([1, "1.5"]);
const zonedParts = utcToZonedParts("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh");
const utcFromWall: Date = zonedTimeToUtc("2026-03-08T02:30:00", "America/New_York", { disambiguation: "compatible" });
const errCheck: boolean = hasErrCode(new Error("x"), "ERR_OVERFLOW");
void [addedMoney, convertedMoney, mathSum, locNum, nextMonth, businessList, validDate, tzFormatted, limited, delayMs, timed, eqSecret, safeParsed, patternRedacted, omittedObj, compactedArr, formattedMoney, emailOk, roundedMoney, formattedExactMoney, rootStr, rootNum, signVal, minVal, maxVal, zonedParts, utcFromWall, errCheck];
`;
const v0100Fixture = `
import { getErrorCode as subErrCode, trySync as subTrySync, serializeError as subSerErr } from "@fatdevcon/precisekit/errors";
import { slugify as subSlugify, strip as subStrip } from "@fatdevcon/precisekit/text";
import { isNode as subIsNode, isServer as subIsServer } from "@fatdevcon/precisekit/runtime";
import { formatDate as subFormatDate, isValidDate as subIsValidDate, subCalendarMonths, addCalendarYears, subCalendarYears } from "@fatdevcon/precisekit/date";
import { toCalendarDateInTimeZone } from "@fatdevcon/precisekit/timezone";
import { isPositiveMoney, isNegativeMoney } from "@fatdevcon/precisekit/money";
import { parseLocalizedCurrency as subParseCurrency } from "@fatdevcon/precisekit/locale";
import { safeJsonStringify as subSafeStringify, buildQueryString as subBuildQs } from "@fatdevcon/precisekit/security";
const errCodeVal: string | undefined = subErrCode(new Error("x"));
const tryVal = subTrySync(() => 1);
const serErr = subSerErr(new Error("x"));
const slugVal: string = subSlugify(subStrip(" Đặng Văn Lâm "));
const nodeFlag: boolean = subIsNode() && subIsServer();
const dateFmt: string = subFormatDate("2026-01-15", "yyyy-MM-dd");
const dateValid: boolean = subIsValidDate(new Date());
const calShift: string[] = [subCalendarMonths("2026-03-31", 1), addCalendarYears("2024-02-29", 1), subCalendarYears("2024-02-29", 1)];
const calZoned: string = toCalendarDateInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh");
const posNeg: boolean = isPositiveMoney("1.00", { currency: "USD" }) && isNegativeMoney("-1.00", { currency: "USD" });
const customCurParsed: string = subParseCurrency("PTS\\u00a01,234.56", { locale: "en-US", currency: "PTS", allowCustomCurrency: true });
const jsonStrRes = subSafeStringify({ a: 1 }, { space: 2, maxBytes: 100 });
const qsVal: string = subBuildQs({ a: "1" });
void [errCodeVal, tryVal, serErr, slugVal, nodeFlag, dateFmt, dateValid, calShift, calZoned, posNeg, customCurParsed, jsonStrRes, qsVal];
`;
const v140Fixture = `
import { signJwtHs256, verifyJwtHs256, decodeJwt, generateUlid, extractUlidTimestamp, extractUuidV7Timestamp, encodeBase32, decodeBase32,
  encodeBase58, decodeBase58, encodeHex, decodeHex, isHexAddress, shortenAddress, type JwtFailureReason, type VerifyJwtResult } from "@fatdevcon/precisekit/crypto";
import { parseTokenUnits, formatTokenUnits, convertTokenUnits, netPresentValue, internalRateOfReturn, prorateByDays, createMoneyHelper,
  type ExtendedMoneyHelper, type MoneyHelper } from "@fatdevcon/precisekit/money";
import { parseCron, isValidCron, matchesCron, nextCronDate, nextCronOccurrences, type ParsedCron } from "@fatdevcon/precisekit/date";
import { stringifyCsv } from "@fatdevcon/precisekit/security";
const jwt: Promise<string> = signJwtHs256({ sub: "u" }, "k".repeat(32), { expiresInSec: 60 });
const outcome = async (): Promise<string | JwtFailureReason | undefined> => {
  const result: VerifyJwtResult = await verifyJwtHs256(await jwt, "k".repeat(32));
  return result.valid ? result.payload.sub : result.reason;
};
const encodings: [string, Uint8Array][] = [[encodeBase32("a"), decodeBase32("ME")], [encodeBase58("a"), decodeBase58("2g")], [encodeHex("a"), decodeHex("61")]];
const times: number[] = [extractUlidTimestamp(generateUlid()), extractUuidV7Timestamp("017f22e2-79b0-7cc3-98c4-dc0c0c07398f")];
const base: bigint = convertTokenUnits(parseTokenUnits("1.5", 6), 6, 18);
const valuation: string[] = [formatTokenUnits(base, 18), netPresentValue("0.1", ["-1", 2], { currency: "USD" }), internalRateOfReturn(["-1", 2]), prorateByDays("1", 1, 2, { currency: "USD" })];
const extended: ExtendedMoneyHelper = createMoneyHelper({ currency: "USD" });
const plain: MoneyHelper = extended;
const cron: ParsedCron = parseCron("@daily");
const runs: Date[] = [nextCronDate(cron), ...nextCronOccurrences("@daily", 2, { fold: "earlier" })];
const flags: boolean[] = [isValidCron("x"), matchesCron(cron, 0), isHexAddress("0x")];
const csv: string = stringifyCsv([{ a: 1 }]) + stringifyCsv([["a", 1]], { headers: ["x", "y"] }) + shortenAddress("0x");
// @ts-expect-error claims need a check of valid first
verifyJwtHs256("", "").then((result) => result.payload);
// @ts-expect-error text dates are not accepted
nextCronDate("@daily", { from: "2026-01-01" });
// @ts-expect-error token units are bigint or integer text
formatTokenUnits(1.5, 18);
void [outcome, decodeJwt, encodings, times, valuation, plain, runs, flags, csv];
`;
for (const ext of ["mts", "cts"]) writeFileSync(join(consumer, "consumer." + ext), fixture + v050Fixture + v051Fixture + v060Fixture + v0100Fixture + v140Fixture);
for (const exact of ["true", "false"]) console.log(run(process.execPath, [join(root, "node_modules/typescript-native/bin/tsc"),
  "--exactOptionalPropertyTypes", exact,
  "--ignoreConfig", "--noEmit", "--strict", "--module", "NodeNext", "--moduleResolution", "NodeNext",
  "--target", "ES2020", "--skipLibCheck", "false", "consumer.mts", "consumer.cts"], consumer));
writeFileSync(join(release, "verification.json"), JSON.stringify({
  artifact, integrity: pack.integrity, shasum: pack.shasum,
  files: names, node: process.version, bun: bunVersion,
}, null, 2) + "\n");
console.log("Verified tarball installation, Node/Bun ESM+CJS, and TypeScript ESM+CJS consumers.");
console.log(artifact);
console.log("Integrity: " + pack.integrity);
} finally {
  rmSync(consumer, { recursive: true, force: true });
}
