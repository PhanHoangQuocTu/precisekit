import * as kit from "../../index";

/**
 * Superlinear scaling detector for untrusted-string entrypoints (PK149-012).
 * Compares best-of timing at 25,000 vs 100,000 characters across adversarial repeat patterns.
 * Fails only when BOTH elapsed(100k) > 500 ms AND ratio(100k / 25k) > 8x, preventing CI flakes
 * while reliably catching O(n^2) / ReDoS regressions (such as v1.4.8 parseDuration and parseQueryString).
 */
const SMALL = 25_000;
const LARGE = 100_000;
const MAX_MS = 500;
const MAX_RATIO = 8;

const BASE_PATTERNS = [
  " ", "\t", "\n", "1", ".", ",", "-", "'", '"', "&", "a=1&", "a.", "[0]", "%20", "A", "ế", "🚀", "中", "and ",
];

const repeatTo = (unit: string, target: number): string => {
  const count = Math.max(1, Math.ceil(target / unit.length));
  return unit.repeat(count).slice(0, target);
};

interface SamplePair {
  label: string;
  small: string;
  large: string;
}

const SAMPLES: SamplePair[] = BASE_PATTERNS.flatMap((unit) => {
  const name = JSON.stringify(unit);
  return [
    { label: `${name} pure`, small: repeatTo(unit, SMALL), large: repeatTo(unit, LARGE) },
    { label: `${name} bad-suffix`, small: repeatTo(unit, SMALL) + "!", large: repeatTo(unit, LARGE) + "!" },
    { label: `${name} valid-prefix`, small: "1h" + repeatTo(unit, SMALL) + "!", large: "1h" + repeatTo(unit, LARGE) + "!" },
  ];
});

const UNTRUSTED_STRING_FUNCTIONS: Record<string, (input: string) => unknown> = {
  // Parsers
  parseDuration: kit.parseDuration,
  parseQueryString: kit.parseQueryString,
  parseBytes: kit.parseBytes,
  parseCsv: kit.parseCsv,
  parseCron: kit.parseCron,
  parseISO: kit.parseISO,
  parseIsoDuration: kit.parseIsoDuration,
  parseLocalizedNumber: (s) => kit.parseLocalizedNumber(s, { locale: "en-US" }),
  parseLocalizedCurrency: (s) => kit.parseLocalizedCurrency(s, { locale: "en-US", currency: "USD" }),
  parseLocalizedPercent: (s) => kit.parseLocalizedPercent(s, { locale: "en-US" }),
  parseTokenUnits: (s) => kit.parseTokenUnits(s, 18),
  safeJsonParse: kit.safeJsonParse,
  toDecimalString: kit.toDecimalString,
  // Sanitizers & security
  sanitizeFilename: kit.sanitizeFilename,
  isSafeRelativePath: kit.isSafeRelativePath,
  isSafeRedirectUrl: kit.isSafeRedirectUrl,
  sanitizeUrlForLogging: kit.sanitizeUrlForLogging,
  escapeCsvCell: kit.escapeCsvCell,
  escapeHtml: kit.escapeHtml,
  unescapeHtml: kit.unescapeHtml,
  escapeRegExp: kit.escapeRegExp,
  // Text formatters
  camelCase: kit.camelCase,
  pascalCase: kit.pascalCase,
  kebabCase: kit.kebabCase,
  snakeCase: kit.snakeCase,
  titleCase: kit.titleCase,
  capitalize: kit.capitalize,
  slugify: kit.slugify,
  removeDiacritics: kit.removeDiacritics,
  normalizeWhitespace: kit.normalizeWhitespace,
  strip: kit.strip,
  truncateText: (s) => kit.truncateText(s, 80, { preserveWords: true }),
  maskString: kit.maskString,
  shortenString: kit.shortenString,
  shortenAddress: kit.shortenAddress,
  reverseText: kit.reverseText,
  countWords: (s) => kit.countWords(s.replace(/.{100}/gsu, "$& ")),
  // Validators
  isEmail: kit.isEmail,
  isUrl: kit.isUrl,
  isUuid: kit.isUuid,
  isTimeZone: kit.isTimeZone,
  isValidLuhn: kit.isValidLuhn,
  isValidCalendarDate: kit.isValidCalendarDate,
  isNumeric: kit.isNumeric,
  // Decoders
  decodeBase64Url: kit.decodeBase64Url,
  decodeBase32: kit.decodeBase32,
  decodeBase58: kit.decodeBase58,
  decodeHex: kit.decodeHex,
  decodeJwt: kit.decodeJwt,
  // Path helpers
  getByPath: (s) => kit.getByPath({}, s),
  hasByPath: (s) => kit.hasByPath({}, s),
  setByPath: (s) => kit.setByPath({}, s, 1),
  deleteByPath: (s) => kit.deleteByPath({}, s),
};

const bestTimeMs = (fn: (s: string) => unknown, input: string): number => {
  let best = Infinity;
  for (let i = 0; i < 2; i++) {
    const t0 = performance.now();
    try {
      fn(input);
    } catch {
      // Early rejection / length cap throw counts as passing as long as it is fast.
    }
    const elapsed = performance.now() - t0;
    if (elapsed < best) best = elapsed;
    // If the first run already took > 600ms, no need to repeat a second slow run.
    if (elapsed > 600) break;
  }
  return best;
};

describe("PK149-012: superlinear scaling guard on untrusted string inputs", () => {
  test.each(Object.keys(UNTRUSTED_STRING_FUNCTIONS))("%s scales linearly up to 100k chars", (name) => {
    const fn = UNTRUSTED_STRING_FUNCTIONS[name]!;
    for (const sample of SAMPLES) {
      const tSmall = bestTimeMs(fn, sample.small);
      const tLarge = bestTimeMs(fn, sample.large);
      const ratio = tLarge / Math.max(tSmall, 1);
      if (tLarge > MAX_MS && ratio > MAX_RATIO) {
        throw new Error(
          `${name} scaled superlinearly on ${sample.label}: 25k=${tSmall.toFixed(1)}ms, 100k=${tLarge.toFixed(1)}ms (${ratio.toFixed(1)}x)`,
        );
      }
    }
  });
});
