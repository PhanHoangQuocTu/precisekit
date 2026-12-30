// Structured SEO & AI-discoverable technical guides generated into docs/guides/<slug>/index.html by scripts/sync-docs.mjs.
import { scriptJson } from "./docs-text.mjs";

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

export const SEO_GUIDES = [
  {
    slug: "exact-money-typescript",
    title: "Exact Money, Tax, Discounts & Allocation in TypeScript (Zero Dependencies)",
    shortTitle: "Exact Money & Billing",
    description:
      "Calculate minor-unit money, inclusive/exclusive tax, discounts, largest-remainder splits, SaaS proration, and currency conversion in TypeScript with zero runtime dependencies.",
    keywords:
      "exact money typescript, dinero alternative, javascript currency math, largest remainder allocation, calculate tax typescript, split money without losing pennies, zero dependency money library",
    subpaths: ["money", "locale"],
    intro:
      "JavaScript IEEE-754 doubles cannot represent base-10 fractions like 0.1 or 0.01 exactly. In checkout, invoicing, and ledger code, naive float arithmetic loses pennies on tax, discounts, and multi-way splits. PreciseKit solves this with BigInt minor-unit arithmetic and zero runtime dependencies.",
    highlights: [
      ["Minor-unit exactness", "Convert decimal strings (\"123.45\") to bigint minor units (12345n) with ISO 4217 currency scales or explicit custom fractionDigits (0–18)."],
      ["Penny-perfect splits", "splitMoney and allocateMoney use the largest-remainder method so parts always sum strictly to the original total."],
      ["Tax, discounts & proration", "calculateTax (inclusive/exclusive), applyDiscount (fixed/percentage), percentToRate/rateToPercent bridges, and prorateMoney for SaaS billing cycles."],
      ["Scoped currency helper", "createMoneyHelper({ currency, locale }) pre-binds defaults per instance with zero global mutable state."],
    ],
    codeTitle: "Multi-currency checkout invoice (TypeScript)",
    code: `import { parseLocalizedCurrency } from "@fatdevcon/precisekit/locale";
import {
  applyDiscount,
  calculateTax,
  percentToRate,
  splitMoney,
  createMoneyHelper,
} from "@fatdevcon/precisekit/money";

const eur = createMoneyHelper({ currency: "EUR", locale: "de-DE" });
const subtotal = parseLocalizedCurrency("1.234,56\\u00a0€", { locale: "de-DE", currency: "EUR" });
// "1234.56"

const discounted = applyDiscount(subtotal, { type: "percentage", value: "10" }, { currency: "EUR" });
// { original: "1234.56", discount: "123.46", final: "1111.10" }

const invoice = calculateTax(discounted.final, percentToRate("8.25"), {
  currency: "EUR",
  mode: "exclusive",
});
// { subtotal: "1111.10", tax: "91.67", total: "1202.77" }

const installments = splitMoney(invoice.total, 3, { currency: "EUR" });
// ["400.93", "400.92", "400.92"] -> sum equals "1202.77"
const vndTotal = eur.convert(invoice.total, "27500", "VND");`,
    apis: [
      ["toMinorUnits / fromMinorUnits", "Convert major-unit decimal text to/from bigint minor units."],
      ["addMoney / subtractMoney / sumMoney", "Exact currency-scale addition and subtraction."],
      ["splitMoney / allocateMoney", "Largest-remainder distribution that never drops a cent."],
      ["calculateTax / applyDiscount", "Inclusive/exclusive tax and fixed/percentage discounts."],
      ["percentToRate / rateToPercent", "Exact base-10 conversion between \"8.25\" and \"0.0825\"."],
      ["prorateMoney / convertMoney / createMoneyHelper", "Subscription proration, FX conversion, and scoped currency helpers."],
    ],
    faq: [
      {
        q: "How do I split $10.00 across 3 people in JavaScript without losing a cent?",
        a: "Call splitMoney(\"10.00\", 3, { currency: \"USD\" }), which returns [\"3.34\", \"3.33\", \"3.33\"]. The largest-remainder algorithm guarantees the sum always equals the exact input minor units.",
      },
      {
        q: "Why does applyDiscount take \"10\" while calculateTax takes \"0.0825\"?",
        a: "applyDiscount percentage values use percentage points (\"10\" for 10%), while calculateTax uses a fractional rate (\"0.0825\" for 8.25%). Use percentToRate(\"8.25\") to bridge cleanly without floating-point error.",
      },
      {
        q: "Can PreciseKit handle custom loyalty points or crypto-style precision?",
        a: "Yes. Pass any three-letter custom code together with fractionDigits (0 through 18), for example { currency: \"PTS\", fractionDigits: 3 }.",
      },
    ],
  },
  {
    slug: "decimal-math-javascript",
    title: "Fix 0.1 + 0.2 Floating-Point Math in JavaScript & TypeScript without decimal.js",
    shortTitle: "Exact Decimal & BigInt Math",
    description:
      "Perform exact decimal addition, subtraction, multiplication, division, square roots, rounding modes, and BigInt aggregates in TypeScript with zero runtime dependencies.",
    keywords:
      "0.1 + 0.2 javascript fix, decimal.js alternative, big.js alternative, exact decimal arithmetic typescript, rounding half even javascript, zero dependency decimal math",
    subpaths: ["math"],
    intro:
      "In JavaScript, 0.1 + 0.2 === 0.30000000000000004 and 0.29 * 100 === 28.999999999999996. PreciseKit's ./math engine uses an internal BigInt arbitrary-precision decimal core tested differentially against decimal.js — with zero runtime dependencies and preserved TypeScript return kinds.",
    highlights: [
      ["Kind-preserving return types", "Number inputs return number, bigint inputs return bigint, and decimal strings return exact plain-notation strings."],
      ["All 7 rounding modes", "half-up, half-down, half-even (banker's rounding), up, down, ceil, and floor up to 300,000 decimal places."],
      ["No silent overflow or underflow", "Throws typed NumericRangeError (ERR_OVERFLOW, ERR_UNDERFLOW, ERR_DIVISION_BY_ZERO) instead of returning Infinity or 0."],
      ["Arbitrary-precision aggregates", "sumBig, averageBig, medianBig, minBig, maxBig, sqrt, power, gcd, lcm, and exact percentToRate/rateToPercent."],
    ],
    codeTitle: "Exact decimal math without float drift",
    code: `import {
  summary,
  multiply,
  divide,
  round,
  sqrt,
  rateToPercent,
  sumBig,
} from "@fatdevcon/precisekit/math";

summary(0.1, 0.2);                             // 0.3
round(1.005, 2);                               // 1.01
round("2.675", 2, "half-even");                // "2.68"
multiply("12345.6789", "9876.54321");          // "121932631.112635269"
divide("1", "3", { precision: 12 });           // "0.333333333333"
sqrt("2", { precision: 20 });                  // "1.4142135623730950488"
rateToPercent(0.29);                           // "29" (not 28.999999999999996)
sumBig(["100000000000000000000.1", "0.2"]);    // "100000000000000000000.3"`,
    apis: [
      ["summary / subtract / multiply / divide", "Exact decimal & BigInt arithmetic with configurable division precision."],
      ["round / clamp / compareNumbers", "7 explicit rounding modes and exact cross-kind comparison."],
      ["sqrt / power / modulo / abs / sign", "Arbitrary-precision roots, powers, and exact remainders."],
      ["percentToRate / rateToPercent", "Exact decimal shift between percentages and fractional rates."],
      ["sumBig / averageBig / medianBig / minBig / maxBig", "Exact aggregates over mixed number/bigint/string collections."],
    ],
    faq: [
      {
        q: "How fast is PreciseKit compared to decimal.js?",
        a: "On Node.js 26, PreciseKit runs summary(0.1, 0.2) at ~1.9M ops/sec vs ~1.4M ops/sec for decimal.js, and 40-digit sqrt('2') at ~329k ops/sec vs ~184k ops/sec for decimal.js, with zero runtime dependencies.",
      },
      {
        q: "When should I pass strings instead of numbers?",
        a: "Whenever a value exceeds Number.MAX_SAFE_INTEGER (2^53 - 1) or has more than ~15 significant decimal digits, pass a decimal string or bigint so no digits are lost before PreciseKit receives the value.",
      },
    ],
  },
  {
    slug: "iana-timezone-dst-business-days",
    title: "DST-Safe IANA Timezones & Business Days in Node.js, Bun, Deno & Edge",
    shortTitle: "Timezones, DST & Business Days",
    description:
      "Convert wall-clock times with TC39 Temporal DST disambiguation, compute UTC/fixed-offset dates at >10x speed, and calculate business days with custom holidays using zero dependencies.",
    keywords:
      "date-fns-tz alternative, iana timezone typescript, dst disambiguation javascript, business days calculator typescript, startOfDayInTimeZone, zero dependency timezone",
    subpaths: ["timezone", "date"],
    intro:
      "Date arithmetic bugs usually happen at two boundaries: Daylight Saving Time (DST) transitions (ambiguous folds and nonexistent gaps) and conflating UTC instants with date-only civil calendar days (YYYY-MM-DD). PreciseKit separates instants from civil dates cleanly and accelerates UTC/fixed-offset zones with a pure-math fast-path.",
    highlights: [
      ["Temporal-style DST disambiguation", "zonedTimeToUtc supports \"compatible\", \"earlier\", \"later\", and \"reject\" (ERR_AMBIGUOUS_TIME / ERR_NONEXISTENT_TIME)."],
      ["UTC & fixed-offset fast-path", "UTC, GMT, Etc/GMT±N, and ISO ±HH:MM offsets bypass Intl.DateTimeFormat#formatToParts for >10x faster server throughput."],
      ["Exact day boundaries in any zone", "startOfDayInTimeZone, endOfDayInTimeZone, and toCalendarDateInTimeZone handle spring-forward/fall-back days accurately."],
      ["Timezone-free business calendars", "addBusinessDays, differenceInBusinessDays, nextBusinessDay, and listBusinessDays operate on strict YYYY-MM-DD strings with custom weekends and holidays."],
    ],
    codeTitle: "Timezone conversion + DST handling + settlement business days",
    code: `import {
  utcToZonedParts,
  zonedTimeToUtc,
  toCalendarDateInTimeZone,
  startOfDayInTimeZone,
  formatInTimeZone,
} from "@fatdevcon/precisekit/timezone";
import { addBusinessDays, differenceInBusinessDays } from "@fatdevcon/precisekit/date";

// Instant -> civil YYYY-MM-DD in Asia/Ho_Chi_Minh (+07:00)
const orderDate = toCalendarDateInTimeZone("2026-12-24T17:30:00Z", "Asia/Ho_Chi_Minh");
// "2026-12-25"

// Add 2 business days skipping holiday + weekend
const settlementDate = addBusinessDays(orderDate, 2, { holidays: ["2026-12-25"] });
// "2026-12-29"

// Explicit DST fall-back disambiguation in America/New_York
const firstOneThirty = zonedTimeToUtc("2026-11-01T01:30:00", "America/New_York", { disambiguation: "earlier" });
const secondOneThirty = zonedTimeToUtc("2026-11-01T01:30:00", "America/New_York", { disambiguation: "later" });

// Pure-math fast-path for UTC / fixed-offset zones
const utcParts = utcToZonedParts("2026-01-15T17:30:00.250Z", "UTC");
const dayStart = startOfDayInTimeZone("2026-01-15T17:30:00Z", "Asia/Ho_Chi_Minh");
const formatted = formatInTimeZone(dayStart, "Asia/Ho_Chi_Minh", "yyyy-MM-dd HH:mm xxx");`,
    apis: [
      ["utcToZonedParts / zonedTimeToUtc", "Instant ↔ wall-clock parts with Temporal DST disambiguation."],
      ["toCalendarDateInTimeZone", "Bridge UTC instants directly into strict YYYY-MM-DD strings."],
      ["startOfDayInTimeZone / endOfDayInTimeZone", "Exact UTC instants for a zone's local midnight and 23:59:59.999."],
      ["addBusinessDays / differenceInBusinessDays / listBusinessDays", "Pure Gregorian business-day math with caller-supplied holidays."],
      ["addCalendarMonths / subCalendarMonths / addCalendarYears", "Month-end and leap-day safe civil date arithmetic."],
    ],
    faq: [
      {
        q: "Does PreciseKit ship a giant tzdata bundle?",
        a: "No. PreciseKit delegates named IANA rules to the runtime's built-in Intl/ICU database and uses a pure-math fast-path for UTC and fixed-offset zones, keeping @fatdevcon/precisekit/timezone at just ~3.7 kB Brotli.",
      },
      {
        q: "What happens if a wall-clock time does not exist during spring-forward DST?",
        a: "With disambiguation: \"reject\", zonedTimeToUtc throws a RangeError with code ERR_NONEXISTENT_TIME. With the default \"compatible\" mode, it shifts forward cleanly following TC39 Temporal rules.",
      },
    ],
  },
  {
    slug: "csv-injection-filename-security",
    title: "Prevent CSV Formula Injection, Path Traversal & Prototype Pollution in TypeScript",
    shortTitle: "Boundary Security & Safe Data",
    description:
      "Harden API boundaries against spreadsheet CSV formula injection, filename path traversal & Unicode BiDi spoofing, prototype pollution in JSON/objects, open redirects, and secret leaks in logs.",
    keywords:
      "csv formula injection javascript, sanitize filename typescript, prototype pollution json parse, constant time equal javascript, redact sensitive fields logs, serialize error json",
    subpaths: ["security", "normalization", "errors"],
    intro:
      "Most security bugs in TypeScript services happen at I/O boundaries: untrusted webhook JSON carrying __proto__, user-uploaded filenames with ../ or Unicode right-to-left overrides (U+202E), exported CSV cells starting with =HYPERLINK(...), or logging tokens and circular Error objects. PreciseKit provides audited, zero-dependency guards for every one of these boundaries.",
    highlights: [
      ["CSV spreadsheet neutralization", "escapeCsvCell and formatCsvRow neutralize leading =, +, -, @, tab, and CR characters (including after leading whitespace) while preserving valid negative numbers."],
      ["Filename & relative path hardening", "sanitizeFilename strips traversal separators, ASCII control chars, Unicode BiDi spoofing characters, and Windows reserved device names (CON, PRN, NUL...)."],
      ["Prototype-safe JSON & objects", "safeJsonParse (protoPolicy: \"strip\" | \"reject\", maxDepth) and safeJsonStringify (maxBytes) prevent prototype pollution and oversized payloads."],
      ["Safe error & log serialization", "redactSensitiveFields, sanitizeUrlForLogging, constantTimeEqual, and serializeError (handles circular refs, BigInt, hostile getters, omits stack by default)."],
    ],
    codeTitle: "Hardening untrusted uploads, webhooks & CSV exports",
    code: `import {
  safeJsonParse,
  sanitizeFilename,
  isSafeRelativePath,
  formatCsvRow,
  constantTimeEqual,
  redactSensitiveFields,
  isSafeRedirectUrl,
} from "@fatdevcon/precisekit/security";
import { serializeError, getErrorCode } from "@fatdevcon/precisekit/errors";

// 1. Strip __proto__ and bound nesting depth on untrusted JSON
const parsed = safeJsonParse('{"__proto__":{"admin":true},"orderId":42}', {
  protoPolicy: "strip",
  maxDepth: 10,
});

// 2. Neutralize path traversal + BiDi override U+202E in uploaded filenames
const safeName = sanitizeFilename("../../invoice\\u202Eexe.pdf");
const pathOk = isSafeRelativePath("uploads/2026/invoice.pdf"); // true

// 3. Neutralize Excel/Sheets formula injection while preserving numbers
const csvLine = formatCsvRow(["=HYPERLINK(\\"http://evil\\")", "Alice, Bob", -42.5]);

// 4. Constant-time webhook secret check + redacted structured logs
const verified = constantTimeEqual(receivedSig, expectedSig);
const safeLog = redactSensitiveFields({ token: "sk_live_123", userId: 7 }, { keys: ["token"] });
const redirectOk = isSafeRedirectUrl("/billing", { allowedOrigins: ["https://app.example.com"] });
const errPayload = serializeError(new TypeError("Invalid payload"));`,
    apis: [
      ["escapeCsvCell / formatCsvRow", "RFC 4180 CSV quoting + spreadsheet formula injection defense."],
      ["sanitizeFilename / isSafeRelativePath", "Cross-platform filename sanitization and traversal checks."],
      ["safeJsonParse / safeJsonStringify", "Prototype-pollution and depth/byte-limit protected JSON helpers."],
      ["constantTimeEqual", "Constant-time-style UTF-16 string and Uint8Array comparison without Node crypto dependency."],
      ["isSafeRedirectUrl / getSafeRedirectTarget", "Open-redirect defense with explicit origin allowlists."],
      ["redactSensitiveFields / sanitizeUrlForLogging / serializeError", "Structured log hygiene (pass includeCustomProperties: false or redactSensitiveFields with serializeError)."],
    ],
    faq: [
      {
        q: "Does constantTimeEqual work in browsers and Cloudflare Workers?",
        a: "Yes. It compares UTF-16 code units (for strings) or bytes (for Uint8Array) across the full length without early exit and without importing node:crypto. Length differences may still leak and JS runtimes cannot guarantee strict hardware constant time.",
      },
      {
        q: "Does escapeCsvCell corrupt negative numbers like -42.5?",
        a: "No. Numeric inputs such as -42.5 remain plain numeric cells, while string cells beginning with formula triggers (=, +, -, @, tab, CR) are safely prefixed.",
      },
    ],
  },
  {
    slug: "async-rate-limiter-circuit-breaker",
    title: "Zero-Dependency Rate Limiter, Circuit Breaker, Single-Flight Dedupe & Retry",
    shortTitle: "Async Resilience & Concurrency",
    description:
      "Compose abort-aware retries, jittered exponential backoff, timeouts, sliding-window rate limiters, single-flight deduplication, timer-free circuit breakers, and fallbacks in {{subpath:async}} Brotli.",
    keywords:
      "circuit breaker typescript zero dependency, rate limiter javascript, single flight dedupe async, p-retry alternative, p-limit alternative, opossum alternative, abort signal retry",
    subpaths: ["async", "errors"],
    intro:
      "Resilient backend and Edge services need more than a bare fetch() call: they need bounded concurrency, sliding-window rate limiting, single-flight request coalescing, retries with jittered backoff, circuit breaking, and graceful fallbacks. PreciseKit ships all of these in @fatdevcon/precisekit/async ({{subpath:async}} Brotli, zero dependencies, full AbortSignal support).",
    highlights: [
      ["Timer-free Circuit Breaker", "createCircuitBreaker uses timestamp cooldowns (zero lingering timers), caps half-open probes, ignores AbortError by default, and rejects open calls with ERR_CIRCUIT_OPEN."],
      ["Graceful Fallback Composition", "withFallback pairs naturally with createCircuitBreaker and withTimeout to serve cached/degraded values without swallowing caller aborts."],
      ["Single-Flight & LRU+TTL Cache", "dedupeAsync collapses concurrent identical requests into one in-flight call; memoizeAsync adds LRU maxSize + ttlMs eviction."],
      ["Graceful Shutdown (.clear)", "createRateLimiter and createConcurrencyLimiter expose .clear(reason?) to cancel queued tasks and detach timers cleanly on shutdown."],
    ],
    codeTitle: "Full resilience pipeline: fallback + circuit breaker + single-flight + retry + timeout",
    code: `import {
  createCircuitBreaker,
  createBackoffDelay,
  dedupeAsync,
  withRetry,
  withTimeout,
  withFallback,
} from "@fatdevcon/precisekit/async";
import { hasErrorCode } from "@fatdevcon/precisekit/errors";

const breaker = createCircuitBreaker({
  failureThreshold: 5,
  resetTimeoutMs: 15_000,
  halfOpenMaxCalls: 1,
});

const fetchRatesLive = dedupeAsync(async (base: string, signal?: AbortSignal) =>
  breaker(
    () =>
      withRetry(
        () => withTimeout(fetch(\`https://fx.example.com/\${base}\`, { signal }).then((r) => r.json()), 3_000, { signal }),
        {
          retryCount: 2,
          delay: createBackoffDelay({ baseMs: 150, maxMs: 2_000, jitter: "equal" }),
          signal,
        },
      ),
    { signal },
  ),
);

export const getRates = (base: string, signal?: AbortSignal) =>
  withFallback(
    () => fetchRatesLive(base, signal),
    () => ({ base, cached: true, rates: { USD: "1.00" } }),
    { shouldFallback: (err) => hasErrorCode(err, "ERR_CIRCUIT_OPEN") || hasErrorCode(err, "ERR_TIMEOUT") },
  );`,
    apis: [
      ["createCircuitBreaker", "Timer-free closed/open/half-open breaker emitting ERR_CIRCUIT_OPEN."],
      ["withFallback", "Serve static or dynamic fallback values while propagating AbortError."],
      ["withRetry / createBackoffDelay / withTimeout / wait", "AbortSignal-aware retries with full/equal jitter and deadlines."],
      ["dedupeAsync / memoizeAsync", "Single-flight coalescing and bounded LRU+TTL async caching."],
      ["createRateLimiter / createConcurrencyLimiter", "Sliding-window rate limits and FIFO semaphores with .clear()."],
      ["mapConcurrent / mapSettledConcurrent / batchAsync / pollUntil", "Bounded parallel batching and polling workflows."],
    ],
    faq: [
      {
        q: "Does createCircuitBreaker keep Node.js or Cloudflare Workers alive with timers?",
        a: "No. Cooldown transitions from open to half-open are computed purely from timestamps (Date.now or a custom now() clock), leaving zero active setTimeout handles.",
      },
      {
        q: "Will a user cancelling a request with AbortController trip the circuit breaker?",
        a: "No. By default shouldRecordFailure ignores AbortError so client-side cancellations do not falsely open the circuit for other users.",
      },
    ],
  },
  {
    slug: "edge-cloudflare-workers-utilities",
    title: "Zero-Dependency TypeScript Utilities for Cloudflare Workers, Hono, Next.js Edge & Zod",
    shortTitle: "Edge, Workers & Framework Recipes",
    description:
      "Use PreciseKit in Cloudflare Workers, Vercel Edge, Deno, Bun, Hono, Next.js App Router, and Zod schemas with zero Node.js/DOM assumptions and {{subpathRange}} tree-shakeable subpaths.",
    keywords:
      "cloudflare workers typescript utilities, vercel edge zero dependency, hono rate limiter circuit breaker, zod exact money transform, nextjs edge middleware utilities",
    subpaths: ["runtime", "money", "async", "security", "normalization"],
    intro:
      "Every PreciseKit release is bundled with esbuild platform: \"neutral\" and verified in an isolated WinterCG/Edge VM with zero Node.js, DOM, Bun, or Deno globals. Import only the subpath you need so Edge cold starts and worker bundle sizes stay tiny.",
    highlights: [
      ["Verified zero Node/DOM globals", "Tested on every commit in an isolated Edge VM (npm run test:edge) alongside Node 20–26, Bun, Deno, and Chromium."],
      ["{{subpathCount}} tiny domain subpaths", "@fatdevcon/precisekit/runtime is {{subpath:runtime}} Brotli, /validator is {{subpath:validator}}, /errors is {{subpath:errors}}, /text is {{subpath:text}}, /security is {{subpath:security}}."],
      ["Drop-in Zod refinement/transform", "Combine Zod schema parsing with safeToDecimalString, isValidCalendarDate, sanitizeFilename, and isSafeRedirectUrl."],
      ["Drop-in Hono / Next.js Edge protection", "Use createRateLimiter, createCircuitBreaker, withFallback, and constantTimeEqual directly in Edge handlers."],
    ],
    codeTitle: "Edge / Hono / Zod integration patterns",
    code: `// Pattern 1: Hono / Cloudflare Workers Edge API with rate limiter + circuit breaker + fallback
import { createRateLimiter, createCircuitBreaker, withFallback } from "@fatdevcon/precisekit/async";
import { constantTimeEqual, safeJsonParse } from "@fatdevcon/precisekit/security";
import { formatMoney, calculateTax, percentToRate } from "@fatdevcon/precisekit/money";

const limiter = createRateLimiter({ limit: 60, windowMs: 60_000, maxQueue: 10 });
const upstreamBreaker = createCircuitBreaker({ failureThreshold: 5, resetTimeoutMs: 15_000 });

export async function handleCheckout(rawBody: string, signature: string, secret: string) {
  if (!constantTimeEqual(signature, secret)) return { status: 401 };
  const parsed = safeJsonParse(rawBody, { protoPolicy: "strip", maxDepth: 8 });
  if (!parsed.ok) return { status: 400 };
  const quote = await limiter(() =>
    withFallback(
      () => upstreamBreaker(() => calculateTax("99.50", percentToRate("8.25"), { currency: "USD", mode: "exclusive" })),
      () => ({ subtotal: "99.50", tax: "8.21", total: "107.71" }),
    ),
  );
  return { status: 200, displayTotal: formatMoney(quote.total, { currency: "USD", locale: "en-US" }) };
}

// Pattern 2: Pairing with Zod (zero coupling — pass PreciseKit helpers into refine/transform)
// const AmountSchema = z.string().transform((v) => safeToDecimalString(v)).refine((v) => v !== null);
// const DueDateSchema = z.string().refine(isValidCalendarDate, "Expected YYYY-MM-DD");`,
    apis: [
      ["@fatdevcon/precisekit/runtime", "Import-safe isBrowser, isNode, isWebWorker, isServer, isClient, hasDOM."],
      ["@fatdevcon/precisekit/async", "Edge-safe rate limiting, circuit breaking, retries, timeouts, and fallbacks."],
      ["@fatdevcon/precisekit/security", "Constant-time token checks, safe JSON, filename & CSV guards."],
      ["@fatdevcon/precisekit/normalization", "Field normalizers and nullable safeTo* converters compatible with Zod/Valibot."],
    ],
    faq: [
      {
        q: "Does PreciseKit import node:crypto, node:fs, or Buffer?",
        a: "No. Every runtime module uses pure ES2020 + standard Web/ECMAScript APIs (Intl, TextEncoder, URL, AbortController) and is verified to bundle with zero external imports under platform: \"neutral\".",
      },
      {
        q: "Can PreciseKit replace Zod?",
        a: "No — they complement each other. Use Zod or Valibot for full request schema validation with inferred types, and use PreciseKit for exact decimal/money math, IANA timezones, boundary security sanitizers, and async resilience.",
      },
    ],
  },
  {
    slug: "web-crypto-uuidv7-webhook-hmac-edge",
    title: "Web Crypto UUIDv7, Base64URL & Webhook HMAC-SHA256 in TypeScript (Edge-Ready)",
    shortTitle: "Web Crypto, UUIDv7 & HMAC",
    description:
      "Generate time-ordered RFC 9562 UUIDv7 keys, CSPRNG tokens, strict RFC 4648 Base64URL, SHA-256 digests, and constant-time HMAC-SHA256 webhook verification with zero Node dependencies.",
    keywords:
      "uuidv7 typescript, web crypto hmac sha256, verify webhook signature cloudflare workers, base64url typescript zero dependency, csprng token generator, edge crypto utilities",
    subpaths: ["crypto", "security"],
    intro:
      "Verifying Stripe, GitHub, Shopify, VNPay, or MoMo webhooks on Cloudflare Workers, Vercel Edge, Deno, and Node.js often breaks when libraries import node:crypto or Buffer. @fatdevcon/precisekit/crypto uses 100% Web Crypto (globalThis.crypto) and pure-JS RFC 4648 Base64URL in {{subpath:crypto}} Brotli (including HS256 JWT, ULID, and Base32/Base58/hex).",
    highlights: [
      ["RFC 9562 UUIDv7", "generateUuidV7 embeds a 48-bit Unix millisecond timestamp with a 12-bit monotonic counter (rand_a) and 73 bits of CSPRNG entropy per millisecond for lexicographically sortable, B-tree-friendly primary keys."],
      ["Constant-time webhook HMAC", "hmacSha256 and verifyHmacSha256 support hex/base64url and optional header prefixes like sha256=, comparing tags via constantTimeEqual without leaking timing."],
      ["Strict RFC 4648 Base64URL", "encodeBase64Url and decodeBase64Url handle arbitrary UTF-8 strings and Uint8Arrays without Buffer/btoa limits, rejecting padding, whitespace, and non-canonical trailing bits."],
      ["CSPRNG random tokens", "generateToken(32) returns unpadded base64url or hex API keys, CSRF nonces, and session IDs directly from crypto.getRandomValues."],
    ],
    codeTitle: "Edge webhook verification & UUIDv7 event ID (TypeScript)",
    code: `import {
  generateUuidV7,
  generateToken,
  encodeBase64Url,
  decodeBase64Url,
  hmacSha256,
  verifyHmacSha256,
} from "@fatdevcon/precisekit/crypto";

export async function handleWebhook(rawBody: string, headerSig: string, secret: string) {
  const authentic = await verifyHmacSha256(secret, rawBody, headerSig, {
    prefix: "sha256=",
  });
  if (!authentic) return { status: 401 };

  const eventId = generateUuidV7();
  const nonce = generateToken(24, { encoding: "base64url" });
  const encoded = encodeBase64Url(eventId);
  const rawBytes = decodeBase64Url(encoded);
  const tag = await hmacSha256(secret, rawBytes, { encoding: "base64url" });
  return { status: 200, eventId, nonce, tag };
}`,
    apis: [
      ["generateUuidV7, generateToken", "RFC 9562 time-ordered UUIDv7 IDs and CSPRNG base64url/hex tokens."],
      ["encodeBase64Url, decodeBase64Url", "Strict pure-JS RFC 4648 §5 Base64URL encoder and canonical decoder."],
      ["sha256, hmacSha256, verifyHmacSha256", "Web Crypto SubtleCrypto SHA-256 digests and constant-time HMAC webhook verification."],
      ["constantTimeEqual", "Re-exported in /crypto for timing-safe secret comparisons."],
    ],
    faq: [
      {
        q: "Does @fatdevcon/precisekit/crypto work on Cloudflare Workers, Deno, Bun, and browsers?",
        a: "Yes. It relies solely on standard globalThis.crypto (getRandomValues and crypto.subtle) plus pure-JS UTF-8/Base64URL with zero node:crypto or Buffer imports.",
      },
      {
        q: "Why reject non-canonical Base64URL trailing bits?",
        a: "Lax decoders accept multiple Base64URL encodings for the same bytes, which can cause signature or cache-key confusion. decodeBase64Url enforces strict RFC 4648 §3.5 canonical bit checks.",
      },
    ],
  },
  {
    slug: "rfc4180-csv-parse-iso-duration-typescript",
    title: "RFC 4180 CSV Parsing & ISO 8601 Durations in TypeScript (Zero Dependencies)",
    shortTitle: "RFC 4180 CSV & ISO Durations",
    description:
      "Parse untrusted RFC 4180 CSV uploads safely with DoS/prototype-pollution guards and parse/format ISO 8601 durations (P1DT2H30M) in TypeScript with zero runtime dependencies.",
    keywords:
      "rfc 4180 csv parser typescript, safe csv parse javascript, proto pollution csv headers, parse iso 8601 duration typescript, format iso duration pt1h30m, zero dependency csv parser",
    subpaths: ["security", "date"],
    intro:
      "Untrusted CSV imports routinely trigger memory exhaustion, broken multiline quotes, or __proto__ header pollution, while APIs exchanging ISO 8601 durations (PT1H30M, P2W) often rely on brittle regexes. PreciseKit provides single-pass O(n) parsers for both with strict DoS and format bounds.",
    highlights: [
      ["Single-pass RFC 4180 CSV", "parseCsv handles UTF-8 BOM, CRLF/LF/CR, multiline quoted cells, escaped quotes, custom delimiters, and pairs cleanly with escapeCsvCell and formatCsvRow."],
      ["Prototype & DoS guards", "headers: true defines properties via Object.defineProperty so __proto__ column names cannot pollute Object.prototype; maxBytes (1 MiB) and maxRows (100,000) prevent memory floods."],
      ["Strict ISO 8601 durations", "parseIsoDuration parses ±PnYnMnWnDTnHnMnS (including fractional last components with . or ,) in linear time with zero catastrophic backtracking."],
      ["Canonical duration formatting", "formatIsoDuration validates numeric components and renders canonical ISO 8601 strings (all-zero formats as PT0S)."],
    ],
    codeTitle: "Safe CSV import + ISO 8601 duration round-trip (TypeScript)",
    code: `import { parseCsv, formatCsvRow } from "@fatdevcon/precisekit/security";
import { parseIsoDuration, formatIsoDuration } from "@fatdevcon/precisekit/date";

const records = parseCsv("sku,sla,price\\nPRO-1,PT4H30M,49.00", {
  headers: true,
  maxBytes: 256_000,
  maxRows: 5_000,
});
// [{ sku: "PRO-1", sla: "PT4H30M", price: "49.00" }]

const sla = parseIsoDuration(records[0].sla);
// { sign: 1, years: 0, months: 0, weeks: 0, days: 0, hours: 4, minutes: 30, seconds: 0 }

const normalizedSla = formatIsoDuration({ hours: sla.hours, minutes: sla.minutes });
// "PT4H30M"

const safeExportLine = formatCsvRow([records[0].sku, normalizedSla, "=SUM(A1)"]);
// "PRO-1,PT4H30M,'=SUM(A1)"`,
    apis: [
      ["parseCsv", "Single-pass RFC 4180 CSV parser with maxBytes/maxRows guards and prototype-safe header objects."],
      ["escapeCsvCell, formatCsvRow", "RFC 4180 CSV serialization with spreadsheet formula-injection neutralization."],
      ["parseIsoDuration, formatIsoDuration", "Strict ISO 8601 duration parser and canonical formatter."],
    ],
    faq: [
      {
        q: "How does parseCsv prevent prototype pollution when headers: true?",
        a: "Every mapped row object assigns columns with Object.defineProperty instead of bracket assignment, so hostile column headers like __proto__, constructor, or prototype stay harmless own data properties.",
      },
      {
        q: "Does parseIsoDuration accept malformed strings like P or PT?",
        a: "No. Empty designators (P, PT), out-of-order units (P1D2Y), and fractions on non-final units throw ERR_INVALID_FORMAT.",
      },
    ],
  },
  {
    slug: "fintech-loan-amortization-async-streaming",
    title: "Fintech Loan Amortization, Luhn & Async Stream Backpressure in TypeScript",
    shortTitle: "Fintech Loans & Async Streams",
    description:
      "Compute exact compound interest, zero-residual loan amortization schedules, basis points, Luhn checks, token-bucket rate limits, and bounded async iterable streaming in TypeScript.",
    keywords:
      "loan amortization typescript, compound interest exact decimal, basis points to rate, luhn checksum typescript, map async iterable concurrency backpressure, token bucket rate limiter typescript",
    subpaths: ["money", "math", "validator", "async"],
    intro:
      "Fintech ledgers require penny-exact loan schedules and basis-point conversions, while high-throughput ingestion pipelines need true async-stream backpressure and burst-tolerant token buckets. PreciseKit v1.3 brings both together with zero runtime dependencies.",
    highlights: [
      ["Exact loan amortization", "amortizeLoan supports 0% BNPL installments and interest-bearing loans (1–1200 months), adjusting the final installment so ending balance is strictly 0.00 and sum(principal) === principal."],
      ["Compound interest & basis points", "compoundInterest guarantees principal + interest === total; basisPointsToRate, rateToBasisPoints, and percentageChange eliminate IEEE-754 rate drift."],
      ["Zero-allocation linear-time Luhn validator", "isValidLuhn checks payment card and numeric ID checksums in a single O(n) pass with zero heap allocation, throwing, or regex backtracking."],
      ["Backpressure streams & token bucket", "mapAsyncIterable and batchAsyncIterable pull lazily with bounded concurrency and close upstream iterators on break/abort; createTokenBucket handles smooth-refill API bursts."],
    ],
    codeTitle: "Loan schedule + Luhn check + bounded async stream with token bucket",
    code: `import { amortizeLoan, compoundInterest, basisPointsToRate } from "@fatdevcon/precisekit/money";
import { percentageChange } from "@fatdevcon/precisekit/math";
import { isValidLuhn } from "@fatdevcon/precisekit/validator";
import { createTokenBucket, mapAsyncIterable, batchAsyncIterable } from "@fatdevcon/precisekit/async";

const apr = basisPointsToRate(600); // "0.06"
const loan = amortizeLoan("10000.00", apr, 12, { currency: "USD" });
// loan.monthlyPayment === "860.66", loan.schedule[11].balance === "0.00"

const savings = compoundInterest("1000.00", "0.05", 2, { currency: "USD", compoundsPerYear: 12 });
const growthPct = percentageChange(savings.principal, savings.total); // "10.494"
const cardValid = isValidLuhn("4532 0151 1283 0366"); // true

const bucket = createTokenBucket({ capacity: 5, refillTokens: 2, refillIntervalMs: 1000 });
export async function processPayments(stream: AsyncIterable<string>) {
  const results: string[][] = [];
  const processed = mapAsyncIterable(stream, (id) => bucket(() => id.toUpperCase()), { concurrency: 3 });
  for await (const batch of batchAsyncIterable(processed, { batchSize: 50 })) {
    results.push(batch);
  }
  return { loan, growthPct, cardValid, results };
}`,
    apis: [
      ["amortizeLoan, compoundInterest", "Exact currency-scale loan amortization schedules and compound interest."],
      ["basisPointsToRate, rateToBasisPoints, percentageChange", "Exact decimal rate, basis-point, and percentage-change arithmetic."],
      ["isValidLuhn", "Non-throwing, zero-allocation O(n) Luhn checksum validator for payment cards and IDs."],
      ["mapAsyncIterable, batchAsyncIterable, createTokenBucket", "Pull-based bounded-concurrency async streaming and burst-friendly token bucket."],
    ],
    faq: [
      {
        q: "Does amortizeLoan ever leave a penny residual on the final payment?",
        a: "No. Every period is tracked in exact BigInt minor units and the final installment absorbs any rounding residual so the ending balance is always strictly zero and principal payments sum exactly to the original principal.",
      },
      {
        q: "When should I use createTokenBucket vs createRateLimiter?",
        a: "Use createRateLimiter for strict sliding-window caps (at most N calls in any rolling windowMs). Use createTokenBucket when burst traffic up to capacity is allowed while sustaining a steady average refill rate.",
      },
    ],
  },
  {
    slug: "jwt-hs256-web-crypto-typescript",
    title: "Sign & Verify HS256 JWTs with Web Crypto in TypeScript (Edge-Ready)",
    shortTitle: "JWT HS256 with Web Crypto",
    description:
      "Sign, verify and inspect HS256 JSON Web Tokens with Web Crypto in Node.js, Bun, Deno, browsers and Edge runtimes, with strict algorithm, claim and size checks and zero runtime dependencies.",
    keywords:
      "jwt hs256 typescript, web crypto jwt verify, cloudflare workers jwt, edge runtime jwt, verify jwt without node crypto, zero dependency jwt",
    subpaths: ["crypto"],
    intro:
      "HS256 suits a service that both issues and checks its own tokens, or a few services that can safely share one key. PreciseKit covers exactly that case with Web Crypto: it accepts one algorithm, checks the signature before it reads any claim, and returns a typed result instead of a payload you might trust by mistake.",
    highlights: [
      ["One accepted algorithm", "alg must be HS256. none, RS256, crit, b64 and embedded or remote key headers are refused, which closes algorithm-confusion attacks."],
      ["Signature first", "Claims are parsed only after crypto.subtle.verify accepts the original bytes. Duplicate JSON keys, deep nesting and oversized tokens are rejected."],
      ["Explicit outcomes", "verifyJwtHs256 resolves to { valid: true, payload } or { valid: false, reason }. Configuration mistakes, such as a secret under 32 bytes, throw."],
      ["Know the limits", "Everyone who can verify an HS256 token can also create one. Tokens are readable, not encrypted, and stay valid until they expire unless you keep a revocation list. Use an asymmetric JWT library when third parties verify your tokens."],
    ],
    codeTitle: "Issue and check a short-lived access token (TypeScript)",
    code: `import { decodeJwt, generateToken, signJwtHs256, verifyJwtHs256 } from "@fatdevcon/precisekit/crypto";

// Load the real secret from your platform's secret store. generateToken() creates a suitable 256-bit value.
const secret = generateToken();

const token = await signJwtHs256(
  { iss: "https://auth.example", aud: "api", sub: "user_1" },
  secret,
  { expiresInSec: 900 },
);

const result = await verifyJwtHs256(token, secret, {
  issuer: "https://auth.example",
  audience: "api",
  requiredClaims: ["exp", "sub"],
  clockToleranceSec: 30,
});

if (result.valid) {
  console.log(result.payload.sub); // "user_1"
} else {
  console.log(result.reason); // for example "expired"; log it, but answer clients with a plain 401
}

// Diagnostics only: decodeJwt does not check the signature.
const unverified = decodeJwt(token).header.alg; // "HS256"`,
    apis: [
      ["signJwtHs256", "Sign claims with a secret of at least 32 bytes; optional expiration, activation time and key ID."],
      ["verifyJwtHs256", "Check signature, time claims, issuer, audience, subject, age and required claims."],
      ["decodeJwt", "Read an unverified token for debugging."],
      ["generateToken", "Create a random secret."],
    ],
    faq: [
      {
        q: "Does signJwtHs256 set an expiration by default?",
        a: "No. Pass expiresInSec, and list exp in requiredClaims when verifying, so that a token without an expiration is refused.",
      },
      {
        q: "Can I use it with RS256, ES256 or a JWKS endpoint?",
        a: "No. Only compact HS256 tokens are supported. Use a dedicated asymmetric JWT library for identity providers and public keys.",
      },
      {
        q: "How do I rotate the secret?",
        a: "Set kid when signing. When verifying, read the unverified kid with decodeJwt, use it only to pick a key from your own fixed list, and then call verifyJwtHs256 with that key.",
      },
    ],
  },
  {
    slug: "dst-safe-cron-timezone-typescript",
    title: "DST-Safe Cron Schedules in IANA Time Zones (TypeScript)",
    shortTitle: "DST-Safe Cron Schedules",
    description:
      "Parse five-field Cron expressions, test instants and compute next run dates in any IANA time zone, with defined behavior for skipped and repeated DST times and zero runtime dependencies.",
    keywords:
      "cron parser typescript, next cron date timezone, dst safe cron, cron expression validator javascript, cron-parser alternative, iana timezone cron",
    subpaths: ["date"],
    intro:
      "A schedule such as 02:30 every day is a wall-clock rule, not a fixed interval. When clocks change, that time can be skipped or happen twice. PreciseKit evaluates Cron on the wall clock of the zone you name, defines both cases, and never falls back to the server's own zone.",
    highlights: [
      ["Strict five-field syntax", "Lists, ranges, steps, month and weekday names, and macros such as @daily. Quartz extensions, seconds and impossible dates such as 31 February are rejected."],
      ["Defined DST behavior", "Skipped times do not run. Repeated times run twice by default, or once with fold: earlier or fold: later. Offsets of 30 minutes and whole skipped days are handled too."],
      ["UTC by default", "Pass timeZone for any IANA name. The system zone is never used silently, so results match between a laptop and a server."],
      ["Bounded search", "The search stops after maxYears (8 by default, up to 100) with ERR_OUT_OF_RANGE instead of running on."],
    ],
    codeTitle: "Next runs across a DST change (TypeScript)",
    code: `import { isValidCron, matchesCron, nextCronDate, nextCronOccurrences } from "@fatdevcon/precisekit/date";

const timeZone = "America/New_York";

isValidCron("0 9 * * MON-FRI"); // true
isValidCron("0 0 31 2 *"); // false: 31 February never exists

// Clocks jump from 02:00 to 03:00 on 2026-03-08, so 02:30 is skipped that day.
nextCronDate("30 2 * * *", { from: new Date("2026-03-08T05:00:00Z"), timeZone });
// 2026-03-09T06:30:00.000Z

// 01:30 happens twice on 2026-11-01. Choose one run with fold.
nextCronOccurrences("30 1 * * *", 2, { from: new Date("2026-11-01T04:00:00Z"), timeZone });
// 2026-11-01T05:30:00.000Z, 2026-11-01T06:30:00.000Z
nextCronOccurrences("30 1 * * *", 2, { from: new Date("2026-11-01T04:00:00Z"), timeZone, fold: "earlier" });
// 2026-11-01T05:30:00.000Z, 2026-11-02T06:30:00.000Z

matchesCron("0 9 * * MON-FRI", new Date("2026-01-05T14:00:00Z"), { timeZone }); // true`,
    apis: [
      ["parseCron", "Validate and normalize an expression into sorted field values."],
      ["isValidCron", "Check an expression without throwing."],
      ["matchesCron", "Test whether an instant falls in a matching wall-clock minute."],
      ["nextCronDate / nextCronOccurrences", "Compute the next one or up to 10,000 occurrences."],
    ],
    faq: [
      {
        q: "Does PreciseKit run the jobs?",
        a: "No. It computes dates. Use your platform's scheduler, a queue or a timer to run work, and store the last processed occurrence if a job must not run twice.",
      },
      {
        q: "What happens when both day of month and day of week are set?",
        a: "As in Vixie cron, a day that matches either field matches. A day field that starts with * is unrestricted, and then both fields must match.",
      },
      {
        q: "Where do the time zone rules come from?",
        a: "From the runtime's Intl data. Governments change rules, so future dates can shift after a runtime update.",
      },
    ],
  },
  {
    slug: "exact-web3-token-units-typescript",
    title: "Exact Web3 Token Units with BigInt in TypeScript (18 and 6 Decimals)",
    shortTitle: "Exact Web3 Token Units",
    description:
      "Convert token amounts to integer base units and back with bigint, rescale between 6 and 18 decimals, and refuse silent precision loss in TypeScript with zero runtime dependencies.",
    keywords:
      "parse token units typescript, wei to ether bigint, usdc 6 decimals, convert token decimals, erc20 decimals javascript, parseUnits alternative",
    subpaths: ["money", "crypto"],
    intro:
      "Token contracts store integers. One ether is 1000000000000000000 wei, far beyond the exact range of a JavaScript number, and tokens disagree about their decimals. PreciseKit converts between text and bigint exactly, and makes you choose a rounding mode before it drops a digit.",
    highlights: [
      ["No float in the path", "Amounts are strings and bigint from input to output. Unsafe integer numbers are rejected instead of being passed on with wrong digits."],
      ["No silent loss", "Too many fraction digits throw ERR_PRECISION_LOSS unless you pass one of seven rounding modes."],
      ["0 to 78 decimals", "Read decimals from the token contract or your own list. Never guess them from the symbol."],
      ["Display helpers", "formatTokenUnits controls fraction digits. shortenAddress shortens an address for the screen, and isHexAddress checks its format only."],
    ],
    codeTitle: "Parse, rescale and display token amounts (TypeScript)",
    code: `import { convertTokenUnits, formatTokenUnits, parseTokenUnits } from "@fatdevcon/precisekit/money";
import { isHexAddress, shortenAddress } from "@fatdevcon/precisekit/crypto";

const wei = parseTokenUnits("1.5", 18); // 1500000000000000000n
const usdc = parseTokenUnits("1250.75", 6); // 1250750000n

// Seven fraction digits do not fit a 6-decimal token: this throws ERR_PRECISION_LOSS without roundingMode.
const credited = parseTokenUnits("0.1234567", 6, { roundingMode: "down" }); // 123456n

const vaultUnits = convertTokenUnits(usdc, 6, 18); // 1250750000000000000000n

formatTokenUnits(wei, 18); // "1.5"
formatTokenUnits(usdc, 6, { minFractionDigits: 2 }); // "1250.75"

const owner = "0x52908400098527886E0F7030069857D2E4169EE7";
const label = isHexAddress(owner) ? shortenAddress(owner) : "invalid"; // "0x5290…9EE7"`,
    apis: [
      ["parseTokenUnits", "Decimal text to integer base units."],
      ["formatTokenUnits", "Integer base units to decimal text."],
      ["convertTokenUnits", "Rescale between two decimal counts without an exchange rate."],
      ["isHexAddress / shortenAddress", "Address format check and display text."],
    ],
    faq: [
      {
        q: "Does isHexAddress verify an EIP-55 checksum?",
        a: "No. It checks for 0x and 40 hexadecimal digits. Use a wallet library when you need checksum validation.",
      },
      {
        q: "Which rounding mode should I use?",
        a: "It depends on who should bear the difference. Rounding down credits to a user, for example, never pays out more than was received. Pick the mode in your own accounting rules.",
      },
      {
        q: "Does convertTokenUnits convert between different tokens?",
        a: "No. It changes only the number of decimals. Prices and exchange rates are separate.",
      },
    ],
  },
  {
    slug: "npv-irr-cash-flow-typescript",
    title: "Exact NPV & IRR for Cash Flows in TypeScript (Zero Dependencies)",
    shortTitle: "Exact NPV & IRR",
    description:
      "Compute net present value with one final currency rounding and a correctly rounded internal rate of return for equally spaced cash flows in TypeScript with zero runtime dependencies.",
    keywords:
      "npv typescript, irr javascript, internal rate of return bigint, net present value exact decimal, cash flow analysis typescript, financial functions zero dependency",
    subpaths: ["money"],
    intro:
      "Floating-point NPV can be off by a cent, and an iterative IRR solver can stop at a number that is merely close. PreciseKit discounts with exact fractions, rounds once at the end, and accepts an IRR only after checking the sign of the exact value on both sides of the rounded result.",
    highlights: [
      ["One final rounding", "Discounting is exact for ordinary inputs and uses error-bounded BigInt intervals for very long ones. If the correct cent cannot be proven, it throws ERR_PRECISION_LOSS."],
      ["Correctly rounded IRR", "Up to 18 decimals, with the rounding mode of your choice. The answer does not depend on a starting guess."],
      ["Only unambiguous cases", "Cash flows must change sign exactly once. Other patterns can have no rate or several, so they are rejected with ERR_INVALID_ARG_VALUE."],
      ["Per-period rates", "A rate belongs to one period. For monthly flows the result is a monthly rate, and annualizing it is your decision."],
    ],
    codeTitle: "Evaluate a two-year project (TypeScript)",
    code: `import { createMoneyHelper, internalRateOfReturn, netPresentValue } from "@fatdevcon/precisekit/money";

const cashFlows = ["-1000", "600", "600"]; // now, after year 1, after year 2

netPresentValue("0.10", cashFlows, { currency: "USD" }); // "41.32"
internalRateOfReturn(cashFlows); // "0.130662", which is 13.0662% per year

// Spreadsheet NPV functions treat the first value as the end of period 1.
netPresentValue("0.10", cashFlows, { currency: "USD", initialAtZero: false }); // "37.57"

const usd = createMoneyHelper({ currency: "USD" });
usd.netPresentValue("0.10", cashFlows); // "41.32"`,
    apis: [
      ["netPresentValue", "Discount up to 10,000 equally spaced cash flows and round once."],
      ["internalRateOfReturn", "Correctly rounded per-period rate for up to 1,200 cash flows."],
      ["createMoneyHelper", "Reuse currency defaults for NPV, loans, interest and other money functions."],
      ["prorateByDays", "Charge part of a period by whole days."],
    ],
    faq: [
      {
        q: "Why does my spreadsheet show a different NPV?",
        a: "Spreadsheet NPV functions discount the first value by one period. Pass initialAtZero: false to match them, or keep the default when the first flow happens today.",
      },
      {
        q: "Are irregular dates supported (XNPV, XIRR)?",
        a: "No. All cash flows are one period apart. Use 0 for periods without a payment.",
      },
      {
        q: "Is this investment advice?",
        a: "No. The functions do arithmetic. Whether the inputs, the discount rate and the method suit your decision is for you to judge.",
      },
    ],
  },
];

/** Interpolates measured bundle metrics into guide prose so generated HTML never carries stale sizes or counts. */
export function resolveGuideText(text, measurement) {
  const subpaths = measurement?.subpaths ?? {};
  const entries = Object.values(subpaths).map((entry) => entry.brotli).filter((value) => Number.isInteger(value));
  const kb = (bytes) => `${(bytes / 1000).toFixed(1)} kB`;
  const range = entries.length > 0
    ? `${(Math.min(...entries) / 1000).toFixed(1)}–${(Math.max(...entries) / 1000).toFixed(1)} kB`
    : "";
  return text.replace(/\{\{(subpathCount|subpathRange|subpath:[a-z]+)\}\}/g, (token, key) => {
    if (key === "subpathCount") return String(Object.keys(subpaths).length);
    if (key === "subpathRange") return range;
    const name = key.slice("subpath:".length);
    const bytes = subpaths[name]?.brotli;
    if (!Number.isInteger(bytes)) throw new Error(`Missing Brotli measurement for subpath "${name}" (${token})`);
    return kb(bytes);
  });
}

export function resolveGuideCopy(guide, measurement) {
  return {
    ...guide,
    description: resolveGuideText(guide.description, measurement),
    intro: resolveGuideText(guide.intro, measurement),
    highlights: guide.highlights.map(([head, body]) => [
      resolveGuideText(head, measurement),
      resolveGuideText(body, measurement),
    ]),
  };
}

export function renderGuidePage(rawGuide, { name, version, homepage, repository, branding, measurement, owner, releaseDate }) {
  if (typeof releaseDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) {
    throw new Error(`renderGuidePage requires a YYYY-MM-DD releaseDate, received ${String(releaseDate)}`);
  }
  const guide = resolveGuideCopy(rawGuide, measurement);
  const canonical = `${homepage}guides/${guide.slug}/`;
  const socialImage = `${homepage}assets/og-image.png`;
  const kb = (bytes) => `${(bytes / 1000).toFixed(1)} kB`;
  const subpathBadges = guide.subpaths
    .filter((s) => measurement.subpaths?.[s])
    .map((s) => `<span class="chip"><code>${escapeHtml(name)}/${s}</code> (${kb(measurement.subpaths[s].brotli)} Brotli)</span>`)
    .join("");

  const authorEntity = {
    "@type": "Person",
    "@id": `${owner.github}#person`,
    name: owner.name,
    alternateName: owner.handle,
    jobTitle: "Software Engineer & Open Source Author",
    knowsAbout: ["TypeScript", "JavaScript", "Financial Software", "Web Security", "Edge Computing"],
    url: owner.github,
    email: `mailto:${owner.email}`,
    sameAs: owner.sameAs,
  };

  const articleLd = {
    "@context": "https://schema.org",
    "@type": "TechArticle",
    headline: guide.title,
    description: guide.description,
    url: canonical,
    datePublished: "2026-12-22",
    dateModified: releaseDate,
    mainEntityOfPage: { "@type": "WebPage", "@id": canonical },
    image: socialImage,
    author: authorEntity,
    publisher: authorEntity,
    about: {
      "@type": "SoftwareSourceCode",
      name: branding.displayName,
      alternateName: name,
      softwareVersion: version,
      codeRepository: repository,
      author: authorEntity,
    },
  };

  const breadcrumbLd = {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: branding.displayName, item: homepage },
      { "@type": "ListItem", position: 2, name: "Guides", item: `${homepage}#guides` },
      { "@type": "ListItem", position: 3, name: guide.shortTitle, item: canonical },
    ],
  };

  const faqLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: guide.faq.map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };

  const otherGuides = SEO_GUIDES.filter((other) => other.slug !== guide.slug)
    .map((other) => `<a class="chip" href="../${other.slug}/">${escapeHtml(other.shortTitle)}</a>`)
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" media="(prefers-color-scheme: light)" content="#f5f7fb">
<meta name="theme-color" media="(prefers-color-scheme: dark)" content="#0a101c">
<meta name="robots" content="index,follow">
<title>${escapeHtml(guide.title)} – ${escapeHtml(branding.displayName)}</title>
<meta name="description" content="${escapeHtml(guide.description)}">
<meta name="keywords" content="${escapeHtml(guide.keywords)}">
<meta name="author" content="${escapeHtml(owner.name)}">
<link rel="canonical" href="${canonical}">
<link rel="author" href="../../humans.txt">
${owner.sameAs.map((profileUrl) => `<link rel="me" href="${escapeHtml(profileUrl)}">`).join("\n")}
<meta property="og:type" content="article">
<meta property="article:author" content="${escapeHtml(owner.facebook)}">
<meta property="og:locale" content="en_US">
<meta property="og:site_name" content="${escapeHtml(branding.displayName)}">
<meta property="og:title" content="${escapeHtml(guide.title)}">
<meta property="og:description" content="${escapeHtml(guide.description)}">
<meta property="og:url" content="${canonical}">
<meta property="og:image" content="${socialImage}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="${escapeHtml(guide.title)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${escapeHtml(guide.title)}">
<meta name="twitter:description" content="${escapeHtml(guide.description)}">
<meta name="twitter:image" content="${socialImage}">
<meta name="twitter:image:alt" content="${escapeHtml(guide.title)}">
<script>try{var t=localStorage.getItem("fdc-theme");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}</script>
<link rel="stylesheet" href="../../assets/style.css">
<script type="application/ld+json">${scriptJson(articleLd)}</script>
<script type="application/ld+json">${scriptJson(breadcrumbLd)}</script>
<script type="application/ld+json">${scriptJson(faqLd)}</script>
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header class="bar">
  <div class="wrap bar-in">
    <a class="brand" href="../../" aria-label="${escapeHtml(name)} home"><span>${escapeHtml(name.split("/")[0])}/</span>${escapeHtml(name.split("/")[1])}</a>
    <nav class="nav" aria-label="Primary">
      <a href="../../#install">Install</a>
      <a href="../../#playground">Playground</a>
      <a href="../../#api">API</a>
      <a href="../../#guides">Guides</a>
      <a href="../../llms.txt">llms.txt</a>
    </nav>
    <div class="bar-tools">
      <a class="icon-link" href="${repository}" rel="noopener"><span>GitHub</span></a>
      <a class="icon-link" href="https://www.npmjs.com/package/${name}" rel="noopener"><span>npm</span></a>
      <button class="icon-btn" id="theme" type="button" aria-label="Switch theme"><svg class="ico-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg><svg class="ico-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a6.8 6.8 0 0 0 11 11z"/></svg></button>
    </div>
  </div>
</header>

<main id="content">
  <section class="block">
    <div class="wrap">
      <p><a href="../../#guides">&larr; All ${escapeHtml(branding.displayName)} guides</a> · <code>${escapeHtml(name)}@${escapeHtml(version)}</code> · By <a href="${escapeHtml(owner.github)}" rel="me noopener">${escapeHtml(owner.name)}</a></p>
      <div class="head">
        <h1>${escapeHtml(guide.title)}</h1>
        <p>${escapeHtml(guide.intro)}</p>
      </div>
      <div class="chips">${subpathBadges}</div>
    </div>
  </section>

  <section class="block">
    <div class="wrap">
      <div class="head">
        <h2>Install</h2>
        <p>Zero runtime dependencies. Works in Node.js 20+, Bun, Deno, modern browsers, and WinterCG/Edge runtimes.</p>
      </div>
      <div class="code"><pre><code>npm install ${escapeHtml(name)}</code></pre><button class="copy" type="button" aria-label="Copy install command">Copy</button></div>
    </div>
  </section>

  <section class="block">
    <div class="wrap">
      <div class="head">
        <h2>Key guarantees</h2>
      </div>
      <div class="inventory">
        ${guide.highlights.map(([h, body]) => `<div class="inv-row"><div><h3>${escapeHtml(h)}</h3></div><div><p>${escapeHtml(body)}</p></div></div>`).join("\n        ")}
      </div>
    </div>
  </section>

  <section class="block">
    <div class="wrap">
      <div class="head">
        <h2>${escapeHtml(guide.codeTitle)}</h2>
      </div>
      <div class="code"><pre><code>${escapeHtml(guide.code)}</code></pre><button class="copy" type="button" aria-label="Copy example code">Copy</button></div>
    </div>
  </section>

  <section class="block">
    <div class="wrap">
      <div class="head">
        <h2>Primary APIs</h2>
      </div>
      <div class="scroll">
        <table class="size-table">
          <thead><tr><th scope="col">Functions</th><th scope="col">Purpose</th></tr></thead>
          <tbody>
            ${guide.apis.map(([fnList, desc]) => `<tr><th scope="row"><code>${escapeHtml(fnList)}</code></th><td>${escapeHtml(desc)}</td></tr>`).join("\n            ")}
          </tbody>
        </table>
      </div>
    </div>
  </section>

  <section class="block">
    <div class="wrap">
      <div class="head">
        <h2>Frequently asked questions</h2>
      </div>
      <div class="faq">
        ${guide.faq.map((item) => `<details><summary>${escapeHtml(item.q)}</summary><p>${escapeHtml(item.a)}</p></details>`).join("\n        ")}
      </div>
    </div>
  </section>

  <section class="block">
    <div class="wrap">
      <div class="head">
        <h2>Related guides</h2>
      </div>
      <div class="chips">${otherGuides}<a class="chip" href="../../#playground">Open live Playground</a><a class="chip" href="../../llms.txt">llms.txt for AI</a></div>
    </div>
  </section>
</main>

<footer>
  <div class="wrap foot">
    <span>MIT licensed. Version ${escapeHtml(version)}. Created by <a href="${escapeHtml(owner.github)}" rel="me noopener">${escapeHtml(owner.name)}</a>.</span>
    <nav aria-label="Project links">
      <a href="../../">Home</a>
      <a href="../../llms.txt">llms.txt</a>
      <a href="${repository}/blob/master/LICENSE">License</a>
      <a href="https://www.npmjs.com/package/${name}">npm</a>
      <a href="${repository}">GitHub</a>
      <a href="${escapeHtml(owner.linkedin)}" rel="me noopener">LinkedIn</a>
      <a href="${escapeHtml(owner.facebook)}" rel="me noopener">Facebook</a>
      <a href="mailto:${escapeHtml(owner.email)}">Email</a>
    </nav>
  </div>
</footer>
<script type="module" src="../../assets/guide.js"></script>
</body>
</html>
`;
}
