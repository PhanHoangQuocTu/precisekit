// A deliberately small evaluator for the public documentation playground.
// It accepts only allowlisted synchronous API calls and JSON-like data literals.
// User-provided text is parsed as data and is never dynamically executed.

export const PLAYGROUND_FUNCTIONS = new Set([
  "summary", "subtract", "multiply", "divide", "modulo", "power", "abs", "percentage", "round", "clamp", "compareNumbers", "isNumeric", "toDecimalString", "percentToRate", "rateToPercent", "basisPointsToRate", "rateToBasisPoints", "percentageChange", "sqrt", "sign",
  "factorial", "fibonacci", "gcd", "lcm", "isPrime",
  "median", "medianBig", "minBig", "maxBig", "sumBig", "averageBig",
  "formatNumber", "formatCompactNumber", "formatPercent", "formatCurrency", "formatUnit", "formatBytes", "parseBytes",
  "getCountryCurrencies", "getCurrencySymbol", "getCurrencyName",
  "truncateText", "shortenString", "maskString", "escapeRegExp", "normalizeWhitespace", "removeDiacritics", "slugify",
  "capitalize", "camelCase", "pascalCase", "kebabCase", "snakeCase", "titleCase", "escapeHtml", "unescapeHtml", "countWords", "reverseText",
  "formatDate", "parseISO", "addDays", "addWeeks", "addMonths", "addYears", "subDays", "subWeeks", "subMonths", "subYears",
  "startOfDay", "endOfDay", "startOfMonth", "endOfMonth", "startOfYear", "endOfYear",
  "differenceInDays", "differenceInCalendarDays", "differenceInMonths", "differenceInYears",
  "formatDuration", "parseDuration", "parseIsoDuration", "formatIsoDuration", "isValidDate", "isLeapYear", "getDaysInMonth", "getDayOfYear",
  "isBefore", "isAfter", "isEqualDate", "isSameDay", "isSameMonth", "isSameYear", "isWithinInterval",
  "areIntervalsOverlapping", "clampDate", "eachDayOfInterval",
  "isTimeZone", "getTimeZoneOffset", "getTimeZoneName", "formatInTimeZone",
  "utcToZonedParts", "zonedTimeToUtc", "startOfDayInTimeZone", "endOfDayInTimeZone", "toCalendarDateInTimeZone",
  "strip", "lstrip", "rstrip", "title", "firstChar", "lastChar",
  "safeToNumber", "safeToInteger", "safeToBigInt", "safeToBoolean", "safeToString", "safeToDecimalString", "safeToCalendarDate",
  "getByPath", "setByPath", "hasByPath", "deleteByPath", "flattenObject", "unflattenObject", "diffObjects",
  "deepClone", "mergeObjects", "deepMerge", "deepEqual", "pick", "omit", "isPlainObject", "isEmpty",
  "unique", "chunk", "flatten", "flattenDeep", "sumValueInArray", "averageValueInArray", "findMin", "findMax",
  "compact", "compactNullish", "difference", "intersection", "union", "zip", "range", "sort", "enumerate", "take", "drop", "first", "last",
  "quickSort", "mergeSort", "heapSort", "binarySearch", "linearSearch",
  "isEmail", "isUrl", "isUuid", "isValidLuhn", "isNil", "isDefined", "isString", "isNumber", "isBoolean",
  "safeJsonParse", "safeJsonStringify", "buildQueryString", "parseQueryString",
  "toMinorUnits", "fromMinorUnits", "allocateMoney", "splitMoney", "prorateMoney", "percentageOfMoney", "compoundInterest", "amortizeLoan",
  "parseTokenUnits", "formatTokenUnits", "convertTokenUnits", "netPresentValue", "internalRateOfReturn", "prorateByDays",
  "calculateTax", "applyDiscount", "addMoney", "subtractMoney", "sumMoney", "compareMoney", "multiplyMoney",
  "convertMoney", "roundMoney", "formatMoney", "absMoney", "negateMoney", "minMoney", "maxMoney", "isZeroMoney", "isPositiveMoney", "isNegativeMoney",
  "parseLocalizedNumber", "parseLocalizedCurrency", "parseLocalizedPercent",
  "isBusinessDay", "addBusinessDays", "differenceInBusinessDays", "nextBusinessDay", "previousBusinessDay", "listBusinessDays",
  "isValidCalendarDate", "compareCalendarDates", "addCalendarDays", "subCalendarDays", "addCalendarMonths", "subCalendarMonths", "addCalendarYears", "subCalendarYears", "differenceInCalendarDateDays",
  "isSafeRedirectUrl", "getSafeRedirectTarget", "redactSensitiveFields", "sanitizeUrlForLogging",
  "constantTimeEqual", "sanitizeFilename", "isSafeRelativePath", "escapeCsvCell", "formatCsvRow", "parseCsv", "serializeError", "getErrorCode",
  "parseCron", "isValidCron", "matchesCron", "nextCronDate", "nextCronOccurrences", "stringifyCsv",
  "generateUuidV7", "generateToken", "encodeBase64Url", "decodeBase64Url",
  "decodeJwt", "generateUlid", "extractUlidTimestamp", "extractUuidV7Timestamp", "encodeBase32", "decodeBase32", "encodeBase58", "decodeBase58",
  "encodeHex", "decodeHex", "isHexAddress", "shortenAddress",
]);

export const PLAYGROUND_ASYNC_FUNCTIONS = new Set([
  "sha256", "hmacSha256", "verifyHmacSha256", "signJwtHs256", "verifyJwtHs256",
]);

const MAX_SOURCE_LENGTH = 10_000;
const MAX_LINES = 40;
const MAX_DEPTH = 12;
const MAX_ITEMS = 200;
const FORBIDDEN_KEYS = new Set(["__proto__", "constructor", "prototype"]);

class ParseError extends Error {
  constructor(message) {
    super(message);
    this.name = "PlaygroundSyntaxError";
  }
}

class Parser {
  constructor(source, library, allowAsync = false) {
    this.source = source;
    this.library = library;
    this.allowAsync = allowAsync;
    this.at = 0;
  }

  fail(message) {
    throw new ParseError(`${message} at column ${this.at + 1}.`);
  }

  skipSpace() {
    while (/\s/.test(this.source[this.at] ?? "")) this.at++;
  }

  take(char) {
    this.skipSpace();
    if (this.source[this.at] !== char) return false;
    this.at++;
    return true;
  }

  expect(char) {
    if (!this.take(char)) this.fail(`Expected ${JSON.stringify(char)}`);
  }

  identifier() {
    this.skipSpace();
    const match = /^[A-Za-z_$][\w$]*/.exec(this.source.slice(this.at));
    if (!match) this.fail("Expected an identifier");
    this.at += match[0].length;
    return match[0];
  }

  string() {
    this.skipSpace();
    const quote = this.source[this.at];
    if (quote !== '"' && quote !== "'") this.fail("Expected a quoted string");
    this.at++;
    let value = "";
    while (this.at < this.source.length) {
      const char = this.source[this.at++];
      if (char === quote) return value;
      if (char !== "\\") {
        value += char;
        continue;
      }
      const escaped = this.source[this.at++];
      if (escaped === undefined) this.fail("Unfinished escape sequence");
      const simple = { n: "\n", r: "\r", t: "\t", b: "\b", f: "\f", v: "\v", 0: "\0" };
      if (escaped in simple) value += simple[escaped];
      else if (escaped === "u") {
        const hex = this.source.slice(this.at, this.at + 4);
        if (!/^[0-9a-fA-F]{4}$/.test(hex)) this.fail("Invalid Unicode escape");
        value += String.fromCharCode(Number.parseInt(hex, 16));
        this.at += 4;
      } else value += escaped;
    }
    this.fail("Unterminated string");
  }

  number() {
    this.skipSpace();
    const match = /^-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?n?/.exec(this.source.slice(this.at));
    if (!match) this.fail("Expected a number");
    const token = match[0];
    const next = this.source[this.at + token.length];
    if (next && /[A-Za-z_$]/.test(next)) this.fail("Invalid number");
    this.at += token.length;
    if (token.endsWith("n")) {
      if (/[.eE]/.test(token)) this.fail("A bigint must be an integer");
      return BigInt(token.slice(0, -1));
    }
    const value = Number(token);
    if (!Number.isFinite(value)) this.fail("Number must be finite");
    return value;
  }

  array(depth) {
    this.expect("[");
    const value = [];
    this.skipSpace();
    if (this.take("]")) return value;
    while (true) {
      if (value.length >= MAX_ITEMS) this.fail(`Arrays may contain at most ${MAX_ITEMS} items`);
      value.push(this.expression(depth + 1));
      if (this.take("]")) return value;
      this.expect(",");
    }
  }

  object(depth) {
    this.expect("{");
    const value = {};
    let count = 0;
    this.skipSpace();
    if (this.take("}")) return value;
    while (true) {
      if (count++ >= MAX_ITEMS) this.fail(`Objects may contain at most ${MAX_ITEMS} properties`);
      this.skipSpace();
      const char = this.source[this.at];
      const key = char === '"' || char === "'" ? this.string() : this.identifier();
      if (FORBIDDEN_KEYS.has(key)) this.fail(`Property ${JSON.stringify(key)} is not allowed`);
      this.expect(":");
      value[key] = this.expression(depth + 1);
      if (this.take("}")) return value;
      this.expect(",");
    }
  }

  call(name, depth) {
    const allowed = PLAYGROUND_FUNCTIONS.has(name) || (this.allowAsync && PLAYGROUND_ASYNC_FUNCTIONS.has(name));
    if (!allowed) this.fail(`${name} is not available in the playground`);
    const fn = this.library?.[name];
    if (typeof fn !== "function") this.fail(`${name} is unavailable in this build`);
    this.expect("(");
    const args = [];
    this.skipSpace();
    if (!this.take(")")) {
      while (true) {
        if (args.length >= MAX_ITEMS) this.fail(`Calls may contain at most ${MAX_ITEMS} arguments`);
        args.push(this.expression(depth + 1));
        if (this.take(")")) break;
        this.expect(",");
      }
    }
    const invoke = (resolvedArgs) => {
      const result = fn(...resolvedArgs);
      if (result && typeof result.then === "function" && !this.allowAsync) {
        this.fail("Async functions are not available in the playground");
      }
      return result;
    };
    if (this.allowAsync && args.some((arg) => arg && typeof arg.then === "function")) {
      return Promise.all(args).then(invoke);
    }
    return invoke(args);
  }

  expression(depth = 0) {
    if (depth > MAX_DEPTH) this.fail(`Values may be nested at most ${MAX_DEPTH} levels`);
    this.skipSpace();
    const char = this.source[this.at];
    if (char === '"' || char === "'") return this.string();
    if (char === "[") return this.array(depth);
    if (char === "{") return this.object(depth);
    if (char === "-" || /\d/.test(char ?? "")) return this.number();
    const name = this.identifier();
    if (name === "true") return true;
    if (name === "false") return false;
    if (name === "null") return null;
    this.skipSpace();
    if (this.source[this.at] === "(") return this.call(name, depth);
    this.fail("Only literals and supported function calls are allowed");
  }

  parse() {
    const value = this.expression();
    this.skipSpace();
    if (this.at !== this.source.length) this.fail("Unexpected input");
    return value;
  }
}

const withoutComment = (line) => {
  let quote = null;
  for (let index = 0; index < line.length; index++) {
    const char = line[index];
    if (quote) {
      if (char === "\\") index++;
      else if (char === quote) quote = null;
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "/" && line[index + 1] === "/") return line.slice(0, index);
  }
  return line;
};

export const runPlayground = (source, library) => {
  if (typeof source !== "string") return [{ kind: "bad", text: "Input must be text." }];
  if (source.length > MAX_SOURCE_LENGTH) return [{ kind: "bad", text: `Input is limited to ${MAX_SOURCE_LENGTH.toLocaleString()} characters.` }];
  const lines = source.split("\n");
  if (lines.length > MAX_LINES) return [{ kind: "bad", text: `Input is limited to ${MAX_LINES} lines.` }];
  return lines.map((line) => {
    const expression = withoutComment(line).trim().replace(/;$/, "");
    if (!expression) return { kind: "skip", text: "" };
    try {
      return { kind: "ok", value: new Parser(expression, library, false).parse() };
    } catch (error) {
      return { kind: "bad", text: error instanceof Error ? error.message : "Could not run this line." };
    }
  });
};

export const runPlaygroundAsync = async (source, library) => {
  if (typeof source !== "string") return [{ kind: "bad", text: "Input must be text." }];
  if (source.length > MAX_SOURCE_LENGTH) return [{ kind: "bad", text: `Input is limited to ${MAX_SOURCE_LENGTH.toLocaleString()} characters.` }];
  const lines = source.split("\n");
  if (lines.length > MAX_LINES) return [{ kind: "bad", text: `Input is limited to ${MAX_LINES} lines.` }];
  return Promise.all(
    lines.map(async (line) => {
      const expression = withoutComment(line).trim().replace(/;$/, "");
      if (!expression) return { kind: "skip", text: "" };
      try {
        const value = await new Parser(expression, library, true).parse();
        return { kind: "ok", value };
      } catch (error) {
        return { kind: "bad", text: error instanceof Error ? error.message : "Could not run this line." };
      }
    }),
  );
};
