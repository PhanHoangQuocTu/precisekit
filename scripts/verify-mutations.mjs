// Targeted mutation-testing harness for critical numeric & async invariants (PK06).
// Applies deterministic representative mutants on an isolated temporary copy of `src/`
// (never modifies the working tree) and verifies focused test suites kill every mutant.
//
// Usage:
//   node scripts/verify-mutations.mjs
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { classify, mutate } from "./mutation-results.mjs";
import { availableParallelism, tmpdir } from "node:os";
import { resolve } from "node:path";
import { spawn } from "node:child_process";

const ROOT = resolve(process.cwd());

const MUTANTS = [
  {
    id: "M01-half-even-parity",
    domain: "money/rounding-tie",
    file: "src/modules/money/core.ts",
    target: 'mode === "half-up" || (mode === "half-even" && q % 2n !== 0n)',
    replacement: 'mode === "half-up" || (mode === "half-even" && q % 2n === 0n)',
    tests: ["src/__tests__/money/amortize-loan.test.ts", "src/__tests__/money/money.test.ts"],
  },
  {
    id: "M02-half-midpoint-strict",
    domain: "money/rounding-tie",
    file: "src/modules/money/core.ts",
    target: "else if (twiceRem === d) {",
    replacement: "else if (twiceRem > d) {",
    tests: ["src/__tests__/money/amortize-loan.test.ts", "src/__tests__/money/money.test.ts"],
  },
  {
    id: "M03-allocate-tie-break-order",
    domain: "money/allocation",
    file: "src/modules/money/allocation.ts",
    target: "return a.index - b.index;",
    replacement: "return b.index - a.index;",
    tests: ["src/__tests__/money/money.test.ts"],
  },
  {
    id: "M04-allocate-remainder-direction",
    domain: "money/allocation",
    file: "src/modules/money/allocation.ts",
    target: "if (a.remainder > b.remainder) return -1;\n  if (a.remainder < b.remainder) return 1;",
    replacement: "if (a.remainder > b.remainder) return 1;\n  if (a.remainder < b.remainder) return -1;",
    tests: ["src/__tests__/money/money.test.ts"],
  },
  {
    id: "M05-amortize-single-period-branch",
    domain: "money/amortization",
    file: "src/modules/money/amortization.ts",
    target: "if (months === 1) {",
    replacement: "if (months === 0) {",
    tests: ["src/__tests__/money/amortize-loan.test.ts"],
  },
  {
    id: "M06-stream-concurrency-bound",
    domain: "async/concurrency-limit",
    file: "src/modules/function/stream-map.ts",
    target: "while (!closed && !sourceDone && fatalError === undefined && inFlight + orderedBuffer.size + unorderedQueue.length < concurrency)",
    replacement: "while (!closed && !sourceDone && fatalError === undefined && inFlight + orderedBuffer.size + unorderedQueue.length <= concurrency)",
    tests: ["src/__tests__/async/stream-cleanup.test.ts"],
  },
  {
    id: "M07-stream-detached-cleanup-deadlock",
    domain: "async/iterator-close",
    file: "src/modules/function/stream-map.ts",
    target: "await closer.close(pullPending || Boolean(signal?.aborted));",
    replacement: "await closer.close(Boolean(signal?.aborted));",
    tests: ["src/__tests__/async/stream-cleanup.test.ts"],
  },
  {
    id: "M08-stream-abort-precheck",
    domain: "async/cancellation",
    file: "src/modules/function/stream-map.ts",
    target: "if (signal?.aborted) {\n      await closer.close(false);",
    replacement: "if (false && signal?.aborted) {\n      await closer.close(false);",
    tests: ["src/__tests__/async/stream-cleanup.test.ts"],
  },
  {
    id: "M09-stream-close-on-break",
    domain: "async/iterator-close",
    file: "src/modules/function/stream-map.ts",
    target: "if (!sourceDone) {\n        await closer.close(pullPending || Boolean(signal?.aborted));",
    replacement: "if (false && !sourceDone) {\n        await closer.close(pullPending || Boolean(signal?.aborted));",
    tests: ["src/__tests__/async/stream-cleanup.test.ts"],
  },
  {
    id: "M10-limiter-abort-cancel",
    domain: "async/cancellation",
    file: "src/modules/function/concurrency-limiter.ts",
    target: "if (index >= 0) queue.splice(index, 1);",
    replacement: "void index;",
    tests: ["src/__tests__/async/concurrent.test.ts"],
  },
];


for (const [id, target, replacement] of [
  ["M11-lost-wake", "pump();\n        if (fatalError !== undefined) throw fatalError.value;",
    "if (fatalError !== undefined) throw fatalError.value;\n        pump();"],
  ["M12-start-after-cancel", `if (closed || fatalError !== undefined || signal?.aborted) return;
                const value = step.value;
                // An iterator result may use an accessor that aborts while read.
                if (signal?.aborted) return;`, "const value = step.value;"],
]) {
  MUTANTS.push({ id, domain: "async", file: "src/modules/function/stream-map.ts", target, replacement,
    tests: ["src/__tests__/async/terminal.test.ts"] });
}
MUTANTS.push({
  id: "M13-tiny-rounding", domain: "money", file: "src/modules/money/amortization.ts",
  target: "rem * 2n < monthsBig", replacement: "rem * 2n <= monthsBig",
  tests: ["src/__tests__/money/amortize-loan.test.ts"],
});
for (const [id, target, replacement] of [
  ["M14-metadata", "row[key] === value", 'key === "required" || row[key] === value'],
  ["M15-noise", 'if (noisy) decision = "INCONCLUSIVE"', 'if (noisy) decision = "PASS"'],
  ["M16-threshold", "loss > fail", "loss >= fail"],
  ["M46-confirmation-final", 'measured.has(id) && decision === "INCONCLUSIVE"', "measured.has(id)"],
]) {
  MUTANTS.push({ id, domain: "benchmark", file: "scripts/benchmark.mjs", target, replacement,
    tests: ["scripts/benchmark.test.mjs"] });
}

for (const [id, domain, file, target, replacement, suite] of [
  ["M17-jwt-algorithm", "crypto", "crypto/jwt.ts", "if (own(header, \"alg\") !== \"HS256\") return",
    "if (own(header, \"alg\") === \"none\") return", "crypto/jwt"],
  ["M18-jwt-signature-result", "crypto", "crypto/jwt.ts", "if (!authentic) return",
    "if (authentic === undefined) return", "crypto/jwt"],
  ["M19-jwt-secret-length", "crypto", "crypto/jwt.ts", "bytes.byteLength < MIN_SECRET_BYTES",
    "bytes.byteLength < MIN_SECRET_BYTES - 1", "crypto/jwt"],
  ["M20-jwt-expiry-boundary", "crypto", "crypto/jwt-claims.ts", "now >= exp + tolerance",
    "now > exp + tolerance", "crypto/jwt"],
  ["M21-jwt-audience", "crypto", "crypto/jwt-claims.ts", "if (!actual.some((value) => audience.includes(value)))",
    "if (actual.length === 0)", "crypto/jwt"],
  ["M49-signed", "money", "money/units.ts", "units[0] === \"-\"", "units[0] === \"!\"", "money/units"],
  ["M50-plus", "money", "money/units.ts", "units[0] === \"+\"", "units[0] === \"!\"", "money/units"],
  ["M51-point", "money", "money/units.ts", "Number(coefficient.includes(\".\"))", "0", "money/units"],
  ["M52-coefficient", "money", "money/units.ts", "> MAX_TOKEN_DIGITS) throw tooLong(\"amount\")", "> MAX_TOKEN_DIGITS + 1) throw tooLong(\"amount\")", "money/units"],
  ["M53-expansion", "money", "money/units.ts", "value.e + scale >= MAX_TOKEN_DIGITS", "value.e + scale > MAX_TOKEN_DIGITS", "money/units"],
  ["M54-upscale", "money", "money/units.ts", "assertTokenSize(value * pow10(to - from), \"units\")", "value * pow10(to - from)", "money/units"],
  ["M55-raw", "money", "money/units.ts", "MAX_TOKEN_DIGITS + 16", "MAX_TOKEN_DIGITS + 2", "money/units"],
  ["M56-horizon", "date", "date/cron/search.ts", "time <= deadline", "time <= deadline + DAY_MS", "date/cron-search"],
  ["M57-later", "date", "date/cron/search.ts", "instants[instants.length - 1]!", "instants[0]!", "date/cron-search"],
  ["M58-order", "date", "date/cron/search.ts", ".sort((a, b) => a - b);\n    pending", ".sort((a, b) => b - a);\n    pending", "date/cron-search"],
  ["M59-both", "date", "date/cron/search.ts", "instant > from", "instant >= from", "date/cron-search"],
  ["M60-tab", "text", "../utils/segmenter.ts", "code !== 9", "code !== 11", "text/word-limits"],
  ["M61-nbsp", "text", "../utils/segmenter.ts", "code !== 0xa0", "code !== 0xa1", "text/word-limits"],
  ["M62-comma", "text", "../utils/segmenter.ts", "code === 44", "code === 45", "text/word-limits"],
  ["M47-hmac-secret-copy", "crypto", "crypto/hmac.ts", "secret.fill(0);", "", "crypto/secret-copies"],
  ["M48-base64url-trailing-bits", "crypto", "crypto/base64url.ts", "(n & (rem === 3 ? 0xff : 0xffff)) !== 0",
    "(n & (rem === 3 ? 0x7f : 0xffff)) !== 0", "crypto/base64url-canonical"],
  ["M22-base32-trailing-bits", "crypto", "crypto/base32.ts", "(buffer & ((1 << bits) - 1)) !== 0",
    "(buffer & ((1 << bits) - 1)) < 0", "crypto/encodings"],
  ["M23-base58-leading-zeros", "crypto", "crypto/base58.ts", "symbols[0]!.repeat(zeros) + digits",
    "symbols[0]!.repeat(Math.min(zeros, 1)) + digits", "crypto/encodings"],
  ["M24-ulid-monotonic", "crypto", "crypto/ulid.ts", "    lastRandom++;",
    "    lastRandom = randomBits();", "crypto/identifiers"],
  ["M25-uuidv7-version", "crypto", "crypto/uuidv7.ts", "-7[0-9a-f]{3}-[89ab]",
    "-[0-9a-f]{4}-[89ab]", "crypto/identifiers"],
  ["M26-token-precision-loss", "money", "money/units.ts", "if (mode === undefined && numerator % denominator !== 0n)",
    "if (mode === undefined && denominator === 0n)", "money/units"],
  ["M27-token-negative-rounding", "money", "money/units.ts", "return divide(sign * value.c, pow10(-shift), mode);",
    "return sign * divide(value.c, pow10(-shift), mode);", "money/units"],
  ["M28-token-scale", "money", "money/units.ts", "value * pow10(to - from)",
    "value * pow10(to)", "money/units"],
  ["M29-npv-first-period", "money", "money/valuation.ts", "if (!initialAtZero) flows.unshift(0n);",
    "if (initialAtZero) flows.unshift(0n);", "money/valuation"],
  ["M30-npv-final-rounding", "money", "money/valuation.ts", "options.roundingMode ?? \"half-even\"",
    "\"half-even\"", "money/valuation"],
  ["M31-irr-sign-changes", "money", "money/irr.ts", "if (changes > 1)",
    "if (changes > 2)", "money/valuation"],
  ["M32-irr-convergence", "money", "money/irr.ts", "if (high - low === 1n)",
    "if (high - low <= 3n)", "money/valuation"],
  ["M33-cron-day-or", "date", "date/cron/calendar.ts", "? inMonth || inWeek :",
    "? inMonth && inWeek :", "date/cron-parser"],
  ["M34-cron-strictly-after", "date", "date/cron/search.ts", "wall - smallest <= from",
    "wall - smallest < from", "date/cron-search"],
  ["M35-cron-gap", "date", "date/cron/search.ts", " && getOffsetSeconds(instant, timeZone) * 1000 === offsets[index]",
    " && index < offsets.length", "date/cron-search"],
  ["M36-cron-fold", "date", "date/cron/search.ts", "fold === \"earlier\" ? instants[0]!",
    "fold === \"later\" ? instants[0]!", "date/cron-search"],
  ["M37-csv-formula", "security", "security/csv-stringify.ts", "escapeResolvedCsvCell(value, cellOptions)",
    "escapeResolvedCsvCell(value, { ...cellOptions, protectFormulas: false })", "security/stringify-csv"],
  ["M38-csv-header-formula", "security", "security/csv-stringify.ts", "escapeResolvedCsvCell(value, cellOptions)",
    "escapeResolvedCsvCell(value, { ...cellOptions, protectFormulas: cellOptions.protectFormulas && lines.length > 0 })", "security/stringify-csv"],
  ["M39-csv-utf8-bytes", "security", "security/csv-stringify.ts", "bytes += utf8ByteLength(field);",
    "bytes += field.length;", "security/stringify-csv"],
  ["M63-utf8-surrogate-pair", "security", "../utils/utf8.ts", "bytes += 4;",
    "bytes += 3;", "security/utf8-byte-length"],
  ["M64-csv-bom-initial-budget", "security", "security/csv-stringify.ts",
    "let bytes = includeBom ? 3 : 0;\n  if (bytes > maxBytes) throw exceeds(\"maxBytes\", maxBytes);",
    "let bytes = includeBom ? 3 : 0;", "security/csv-bom-limits"],
  ["M65-csv-bom-size", "security", "security/csv-stringify.ts",
    "let bytes = includeBom ? 3 : 0;", "let bytes = includeBom ? 1 : 0;", "security/csv-bom-limits"],
  ["M66-csv-parse-preflight-factor", "security", "security/csv.ts",
    "if (input.length * 3 > maxBytes)", "if (input.length * 2 > maxBytes)", "security/csv-bom-limits"],
  ["M67-utf8-ascii-fast-path", "security", "../utils/utf8.ts",
    "if (len >= 128 && !NON_ASCII.test(value)) return len;", "if (len >= 128) return len;", "security/csv-bom-limits"],
  ["M68-utf8-two-byte", "security", "../utils/utf8.ts",
    "bytes += 2;", "bytes += 1;", "security/utf8-byte-length"],
  ["M69-utf8-unpaired-high-surrogate", "security", "../utils/utf8.ts",
    "      } else {\n        bytes += 3;\n      }", "      } else {\n        bytes += 2;\n      }", "security/utf8-byte-length"],
  ["M70-utf8-three-byte-bmp", "security", "../utils/utf8.ts",
    "    } else {\n      bytes += 3;\n    }", "    } else {\n      bytes += 2;\n    }", "security/utf8-byte-length"],
  ["M71-chunk-empty-return", "array", "array/manipulation.ts",
    "if (len === 0) return [];", "if (len === 0) return [[]];", "core/chunk-properties"],
  ["M72-chunk-count", "array", "array/manipulation.ts",
    "const count = Math.ceil(len / size);", "const count = Math.floor(len / size);", "core/chunk-properties"],
  ["M73-chunk-size-positive", "array", "array/manipulation.ts",
    "if (size < 1)", "if (size < 0)", "core/chunk-properties"],
  ["M74-groupBy-sparse-hole", "array", "array/manipulation.ts",
    "if (!(i in arr)) continue;", "if (false && !(i in arr)) continue;", "core/chunk-properties"],
  ["M75-case-ascii-nonascii-bail", "text", "formatter/case.ts",
    "if (first >= 128) return undefined;", "if (first >= 256) return undefined;", "text/case-compatibility"],
  ["M76-case-ascii-acronym-split", "text", "formatter/case.ts",
    "if (next >= 97 && next <= 122) break;", "if (false && next >= 97 && next <= 122) break;", "text/case-compatibility"],
  ["M77-segmenter-cjk-stop", "text", "../utils/segmenter.ts",
    "code === 0x3002", "code === 0x3003", "text/case-compatibility"],
  ["M78-slugify-trim-edges", "text", "formatter/text.ts",
    "const end = slug.length > start && slug.charCodeAt(slug.length - 1) === 45 ? slug.length - 1 : slug.length;",
    "const end = slug.length;", "text/formatter"],
  ["M79-truncate-preserve-words", "text", "formatter/text.ts",
    "if (end > 0) prefix = prefix.slice(0, end);",
    "if (end > 0) prefix = prefix.slice(0, end + 1);", "text/formatter"],
  ["M80-abort-falsy-reason", "async", "function/index.ts",
    "if (signal !== undefined && signal.reason !== undefined) return signal.reason as AbortErrorType;",
    "if (signal?.reason) return signal.reason as AbortErrorType;", "async/abort-reason-and-branches"],
  ["M81-luhn-double-parity", "validator", "validator/index.ts",
    "if (digit > 9) digit -= 9;",
    "if (digit > 7) digit -= 9;", "core/sort-and-luhn-v147"],
  ["M82-luhn-max-digits", "validator", "validator/index.ts",
    "if (++digitCount > 64) return false;",
    "if (++digitCount > 65) return false;", "core/sort-and-luhn-v147"],
  ["M83-quicksort-three-way", "algorithms", "algorithms/sort.ts",
    "while (i <= gt) {",
    "while (i < gt) {", "core/sort-and-luhn-v147"],
  ["M84-countwords-ascii-underscore-bail", "text", "formatter/case.ts",
    "if (code >= 128 || code === 95) return undefined;",
    "if (code >= 128) return undefined;", "text/word-limits"],
  ["M85-countwords-ascii-midword-bail", "text", "formatter/case.ts",
    "(code === 39 || code === 44 || code === 46 || code === 58 || code === 59)",
    "(code === 44 || code === 46 || code === 58 || code === 59)", "text/word-limits"],
  ["M86-segmenter-ideographic-space", "text", "../utils/segmenter.ts",
    "code === 0x3000 || code === 0x3001 || code === 0x3002 ||",
    "code === 0x3001 || code === 0x3002 ||", "text/word-limits"],
  ["M87-rational-fallback-amortize", "money", "money/amortization.ts",
    "() => evalRational(MAX_RATIONAL_BIT_BUDGET),",
    "() => undefined,", "money/rational-fallback"],
  ["M88-equal-opaque-objects", "object", "object/flatten-diff.ts",
    "if (opaque && keys.length === 0) return false;",
    "if (false && opaque && keys.length === 0) return false;", "object/deep-equal-types"],
  ["M89-equal-symbol-keys", "object", "object/flatten-diff.ts",
    "if (Object.getOwnPropertySymbols(x).length + Object.getOwnPropertySymbols(y).length > 0) {",
    "if (false && Object.getOwnPropertySymbols(x).length + Object.getOwnPropertySymbols(y).length > 0) {", "object/deep-equal-types"],
  ["M90-equal-error-message", "object", "object/flatten-diff.ts",
    'for (const key of ["name", "message", "cause", "errors"]) {',
    'for (const key of ["name", "cause", "errors"]) {', "object/deep-equal-types"],
  ["M91-equal-set-reuse-match", "object", "object/flatten-diff.ts",
    "bucket.splice(index, 1);",
    "void index;", "object/deep-equal-types"],
  ["M92-timer-chunk-cap", "async", "../utils/timer.ts",
    "const step = Math.min(remaining, MAX_TIMER_DELAY);",
    "const step = remaining;", "async/long-timers"],
  ["M93-mapvalues-unsafe-keys", "object", "object/pick-omit.ts",
    "setOwn(result, key, fn(obj[key] as T, key));",
    'if (key !== "constructor" && key !== "prototype" && key !== "__proto__") setOwn(result, key, fn(obj[key] as T, key));', "object/key-preservation"],
  ["M94-rate-limiter-timer-cap", "async", "function/rate-limiter.ts",
    "const waitMs = Math.min(Math.max(0, timestamps[tsHead]! + windowMs - Date.now()), MAX_TIMER_DELAY);",
    "const waitMs = Math.max(0, timestamps[tsHead]! + windowMs - Date.now());", "async/long-timers"],
  ["M95-omit-symbol-keys", "object", "object/pick-omit.ts",
    "  const result: Record<PropertyKey, unknown> = {};\n  for (const key of Reflect.ownKeys(obj)) {",
    "  const result: Record<PropertyKey, unknown> = {};\n  for (const key of Object.keys(obj)) {", "object/key-preservation"],
  ["M96-equal-spoofed-boxed", "object", "object/flatten-diff.ts",
    "if (/^(?:Number|String|Boolean|BigInt|Symbol)$/.test(tag) && !isObject(x.valueOf())) {",
    "if (/^(?:Number|String|Boolean|BigInt|Symbol)$/.test(tag)) {", "object/deep-equal-types"],
  ["M97-equal-spoofed-url", "object", "object/flatten-diff.ts",
    "if (/^URL(?:SearchParams)?$/.test(tag) && x.toString !== Object.prototype.toString) return String(x) === String(y);",
    "if (/^URL(?:SearchParams)?$/.test(tag)) return String(x) === String(y);", "object/deep-equal-types"],
  ["M98-equal-symbol-nonenum-target", "object", "object/flatten-diff.ts",
    '!(typeof key === "symbol" ? isEnum(y, key) : hasOwn(y, key))',
    "!hasOwn(y, key)", "object/deep-equal-types"],
  ["M99-equal-detached-buffer", "object", "object/flatten-diff.ts",
    "        } catch {\n          return false;\n        }",
    "        } catch {\n          return true;\n        }", "object/deep-equal-types"],
  ["M100-omit-numeric-keys", "object", "object/pick-omit.ts",
    'for (const key of keys) excluded.add(typeof key === "symbol" ? key : String(key));',
    "for (const key of keys) excluded.add(key);", "object/key-preservation"],
  ["M101-path-array-gap", "object", "object/path.ts",
    "if (next > length + MAX_ARRAY_GAP) {",
    "if (false && next > length + MAX_ARRAY_GAP) {", "security/v149-hardening"],
  ["M102-path-array-length-bypass", "object", "object/path.ts",
    'const next = key === "length" && isLeaf ? Number(value) :',
    'const next = false && key === "length" && isLeaf ? Number(value) :', "security/v149-hardening"],
  ["M103-duration-redos-regex", "formatter", "formatter/date.ts",
    "const DURATION_PART = /(?:\\s*(?:,|\\band\\b))?\\s*([0-9]*\\.?[0-9]+)\\s*([a-z]*)/iy;",
    "const DURATION_PART = /\\s*(?:,|\\band\\b)?\\s*([0-9]*\\.?[0-9]+)\\s*([a-z]*)/iy;", "security/v149-hardening"],
  ["M104-equal-provisional-diff-cache", "object", "object/flatten-diff.ts",
    "if (assumed && !provisional) {",
    "if (assumed) {", "object/deep-equal-v149"],
  ["M105-equal-match-step-limit", "object", "object/flatten-diff.ts",
    "if (assumed && ++state.steps > MAX_MATCH_STEPS) {",
    "if (false && assumed && ++state.steps > MAX_MATCH_STEPS) {", "object/deep-equal-v149"],
  ["M106-equal-subclass-fields", "object", "object/flatten-diff.ts",
    "if (/^(?:Number|String|Boolean|BigInt|Symbol)$/.test(tag) && !isObject(x.valueOf())) {\n        if (!compare(x.valueOf(), y.valueOf())) return false;\n        opaque = false;\n      }",
    "if (/^(?:Number|String|Boolean|BigInt|Symbol)$/.test(tag) && !isObject(x.valueOf())) return compare(x.valueOf(), y.valueOf());", "object/deep-equal-v149"],
  ["M107-filename-post-truncate-reserved", "security", "security/filename.ts",
    "if (!WINDOWS_RESERVED_NAME.test(fitted)) return fitted;",
    "return fitted;", "security/v149-hardening"],
  ["M108-filename-default-byte-cap", "security", "security/filename.ts",
    "const maxBytes = options.maxLength === undefined ? 255 : Infinity;",
    "const maxBytes = Infinity;", "security/v149-hardening"],
  ["M109-relative-path-dot-space", "security", "security/filename.ts",
    "if (trimTrailingDotsAndSpaces(segment).length === 0) return false;",
    'if (segment.length === 0 || segment === "." || segment === "..") return false;', "security/v149-hardening"],
  ["M40-case-acronym-boundary", "text", "formatter/case.ts", "(?=\\p{Lu}\\p{Ll})", "(?=\\p{Lu})", "core/long-text-scaling"],
  ["M41-equal-cycle-partners", "object", "object/flatten-diff.ts", "if (partners?.has(y)) return true;",
    "if (partners?.has(y)) return false;", "object/deep-nesting"],
  ["M42-offset-zone-fallback", "timezone", "timezone/offset-format.ts", "seconds < 0 ? \"Etc/GMT+11\" : \"Etc/GMT-11\"",
    "seconds > 0 ? \"Etc/GMT+11\" : \"Etc/GMT-11\"", "timezone/numeric-offset-zones"],
  ["M43-offset-zone-shift", "timezone", "timezone/offset-format.ts", "date.getTime() + shift * 1000",
    "date.getTime() - shift * 1000", "timezone/numeric-offset-zones"],
  ["M45-grapheme-chunk-end", "text", "../utils/segmenter.ts", "if (end < text.length && (text.charCodeAt(end - 1) & 0xfc00) === 0xd800) end++;",
    "", "text/grapheme-chunks"],
  ["M44-clone-depth-code", "object", "object/clone-merge.ts", "return guardDepth(\"obj\", () => structuredClone(obj));",
    "return structuredClone(obj);", "object/deep-nesting"],
]) {
  MUTANTS.push({ id, domain, file: "src/modules/" + file, target, replacement, tests: [`src/__tests__/${suite}.test.ts`] });
}

// Every worker mutates its own copy, so concurrent mutants never see each other's edits.
const workers = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 3)));
const workRoots = Array.from({ length: workers }, () => mkdtempSync(resolve(tmpdir(), "precisekit mutations ")));

/** Same result shape as `spawnSync`, which `classify` expects. */
function execute(args, cwd) {
  return new Promise(done => {
    const child = spawn(process.execPath, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let error;
    const timer = setTimeout(() => {
      error = Object.assign(new Error("timed out"), { code: "ETIMEDOUT" });
      child.kill("SIGKILL");
    }, 60_000);
    child.stdout.setEncoding("utf8").on("data", chunk => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
    child.on("error", failure => { error ??= failure; clearTimeout(timer); done({ status: null, signal: null, stdout, stderr, error }); });
    child.on("close", (status, signal) => { clearTimeout(timer); done({ status, signal, stdout, stderr, error }); });
  });
}

/** Runs `task(item, workRoot)` for all items with one item per copy at a time; results keep the input order. */
async function distribute(items, task) {
  const results = [];
  let next = 0;
  await Promise.all(workRoots.map(async workRoot => {
    while (next < items.length) {
      const index = next++;
      results[index] = await task(items[index], workRoot);
    }
  }));
  return results;
}

async function evaluate(tests, workRoot) {
  const args = tests[0].endsWith(".mjs")
    ? ["--test", "--test-reporter=tap", "--test-name-pattern=mandatory metadata|both dispersions|threshold boundaries|a regression is final", ...tests]
    : [resolve(ROOT, "node_modules/jest/bin/jest.js"), "--json", "--runInBand", "--no-coverage", "--runTestsByPath", ...tests];
  const run = await execute(args, workRoot);
  const status = classify(run, tests.length);
  if (!["SURVIVED", "KILLED"].includes(status)) console.error(run.error ?? run.stderr?.slice(0, 500), run.stdout?.slice(0, 300));
  return status;
}

try {
  for (const workRoot of workRoots) {
    for (const file of ["src", "scripts", "package.json", "tsconfig.json", "jest.config.js"]) {
      cpSync(resolve(ROOT, file), resolve(workRoot, file), { recursive: true });
    }
    symlinkSync(resolve(ROOT, "node_modules"), resolve(workRoot, "node_modules"), process.platform === "win32" ? "junction" : "dir");
  }
  await distribute([...new Set(MUTANTS.map(m => JSON.stringify(m.tests)))], async (tests, workRoot) => {
    const status = await evaluate(JSON.parse(tests), workRoot);
    if (status !== "SURVIVED") throw new Error(`Baseline failed: ${tests} (${status})`);
    console.log("VALID BASELINE", tests);
  });
  const results = await distribute(MUTANTS, async (mutant, workRoot) => {
    const path = resolve(workRoot, mutant.file);
    const original = readFileSync(path, "utf8");
    const changed = mutate(original.replaceAll("\r\n", "\n"), mutant);
    let status = "INVALID_MUTATION";
    if (changed !== undefined) {
      try {
        writeFileSync(path, changed);
        if (readFileSync(path, "utf8") === changed) status = await evaluate(mutant.tests, workRoot);
      } finally {
        writeFileSync(path, original);
      }
    }
    console.log(status, mutant.id);
    return status;
  });
  const killed = results.filter(s => s === "KILLED").length;
  const valid = killed + results.filter(s => s === "SURVIVED").length;
  console.log(`${killed}/${valid} valid mutants killed, ${results.length - valid} unevaluated`);
  if (!killed || killed !== MUTANTS.length) process.exitCode = 1;
} finally {
  for (const workRoot of workRoots) rmSync(workRoot, { recursive: true, force: true });
}
