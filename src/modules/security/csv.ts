import { codedRangeError, codedTypeError } from "../../utils/errors";
import { assertArray, assertInteger, describeValue } from "../../utils/validate";
import { utf8ByteLength } from "../../utils/utf8";

const FORMULA_TRIGGER = /^[\s\uFEFF]*[=+\-@\t\r]/;

export interface CsvOptions {
  /** Single-character field delimiter (cannot be `"`, `\r`, or `\n`). Default: `","`. */
  delimiter?: string;
  /** Neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) on string cells. Default: `true`. */
  protectFormulas?: boolean;
}

const resolveCsvOptions = (options: CsvOptions): { delimiter: string; protectFormulas: boolean } => {
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { delimiter = ",", protectFormulas = true } = options;
  if (typeof delimiter !== "string" || delimiter.length !== 1 || delimiter === '"' || delimiter === "\r" || delimiter === "\n") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.delimiter must be a single character other than quote or newline, received ${describeValue(delimiter)}`);
  }
  if (typeof protectFormulas !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.protectFormulas must be a boolean, received ${describeValue(protectFormulas)}`);
  }
  return { delimiter, protectFormulas };
};

/**
 * Escapes a single CSV cell per RFC 4180 and neutralizes spreadsheet formula injection (`=`, `+`, `-`, `@`, tab, CR)
 * on string values by prefixing a single quote (`'`). Finite JS `number` and `bigint` values stay numeric literals.
 * @example escapeCsvCell("=CMD|' /C calc'!A0") // "'=CMD|' /C calc'!A0"
 */
export function escapeCsvCell(value: unknown, options: CsvOptions = {}): string {
  const { delimiter, protectFormulas } = resolveCsvOptions(options);
  if (value === null || value === undefined) return "";

  let text: string;
  let isStringLike = false;
  if (typeof value === "string") {
    text = value;
    isStringLike = true;
  } else if (typeof value === "number" || typeof value === "bigint" || typeof value === "boolean") {
    text = String(value);
  } else if (value instanceof Date) {
    text = Number.isNaN(value.getTime()) ? "" : value.toISOString();
  } else {
    text = String(value);
    isStringLike = true;
  }

  if (protectFormulas && isStringLike && FORMULA_TRIGGER.test(text)) {
    text = `'${text}`;
  }

  if (text.includes(delimiter) || text.includes('"') || text.includes("\n") || text.includes("\r")) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

/**
 * Formats an array of values into a single RFC 4180 CSV row with formula-injection protection enabled by default.
 * @example formatCsvRow(["Alice", -42.5, "=SUM(A1)"]) // "Alice,-42.5,'=SUM(A1)"
 */
export function formatCsvRow(values: readonly unknown[], options: CsvOptions = {}): string {
  assertArray(values, "values");
  const resolved = resolveCsvOptions(options);
  return values.map((cell) => escapeCsvCell(cell, resolved)).join(resolved.delimiter);
}

/** Options for {@link parseCsv}. */
export interface ParseCsvOptions {
  /** Single-character field delimiter. Defaults to `","`. */
  delimiter?: string;
  /** When `true`, uses the first row as keys and returns plain objects safely via `Object.defineProperty`. Defaults to `false`. */
  headers?: boolean;
  /** Strips a leading UTF-8 BOM (`\uFEFF`) if present. Defaults to `true`. */
  stripBom?: boolean;
  /** Skips unquoted blank lines. Defaults to `false`. */
  skipEmptyLines?: boolean;
  /** Maximum UTF-8 byte length accepted (DoS guard). Defaults to `1_048_576` (1 MiB). */
  maxBytes?: number;
  /** Maximum number of parsed rows accepted (including header row). Defaults to `100_000`. */
  maxRows?: number;
}

const DEFAULT_CSV_MAX_BYTES = 1_048_576;
const DEFAULT_CSV_MAX_ROWS = 100_000;

/**
 * Parses an RFC 4180 CSV string in a single O(n) pass with bounded memory/row DoS guards
 * and prototype-pollution-safe header object mapping.
 * @example parseCsv("name,amount\nAlice,10.50", { headers: true }) // [{ name: "Alice", amount: "10.50" }]
 */
export function parseCsv(input: string, options: ParseCsvOptions & { headers: true }): Record<string, string>[];
export function parseCsv(input: string, options?: ParseCsvOptions & { headers?: false }): string[][];
export function parseCsv(input: string, options?: ParseCsvOptions): string[][] | Record<string, string>[];
export function parseCsv(input: string, options: ParseCsvOptions = {}): string[][] | Record<string, string>[] {
  if (typeof input !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `input must be a string, received ${describeValue(input)}`);
  }
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }

  const {
    delimiter = ",",
    headers = false,
    stripBom = true,
    skipEmptyLines = false,
    maxBytes = DEFAULT_CSV_MAX_BYTES,
    maxRows = DEFAULT_CSV_MAX_ROWS,
  } = options;

  if (typeof delimiter !== "string") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.delimiter must be a string, received ${describeValue(delimiter)}`);
  }
  if (delimiter.length !== 1 || delimiter === "\n" || delimiter === "\r" || delimiter === '"') {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.delimiter must be a single non-quote, non-newline character, received ${describeValue(delimiter)}`);
  }
  if (typeof headers !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.headers must be a boolean, received ${describeValue(headers)}`);
  }
  if (typeof stripBom !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.stripBom must be a boolean, received ${describeValue(stripBom)}`);
  }
  if (typeof skipEmptyLines !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.skipEmptyLines must be a boolean, received ${describeValue(skipEmptyLines)}`);
  }
  assertInteger(maxBytes, "options.maxBytes");
  if (maxBytes < 1 || maxBytes > Number.MAX_SAFE_INTEGER) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxBytes must be between 1 and ${Number.MAX_SAFE_INTEGER}, received ${describeValue(maxBytes)}`);
  }
  assertInteger(maxRows, "options.maxRows");
  if (maxRows < 1 || maxRows > Number.MAX_SAFE_INTEGER) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxRows must be between 1 and ${Number.MAX_SAFE_INTEGER}, received ${describeValue(maxRows)}`);
  }

  const byteLength = utf8ByteLength(input);
  if (byteLength > maxBytes) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `input exceeds options.maxBytes (${byteLength} > ${maxBytes})`);
  }

  const text = stripBom && input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const len = text.length;
  if (len === 0) {
    return [];
  }

  const delimCode = delimiter.charCodeAt(0);
  const rows: string[][] = [];
  let row: string[] = [];
  let rowHadQuotes = false;

  const commitRow = (): void => {
    const isEmptyLine = !rowHadQuotes && row.length === 1 && row[0] === "";
    if (!skipEmptyLines || !isEmptyLine) {
      if (rows.length >= maxRows) {
        throw codedRangeError("ERR_OUT_OF_RANGE", `input exceeds options.maxRows (${maxRows})`);
      }
      rows.push(row);
    }
    row = [];
    rowHadQuotes = false;
  };

  let i = 0;
  let expectField = true;
  while (i < len) {
    const firstCode = text.charCodeAt(i);
    if (firstCode === 34) {
      // Quoted RFC 4180 field
      rowHadQuotes = true;
      i++;
      let chunkStart = i;
      let field = "";
      let closed = false;
      while (i < len) {
        const quoteIdx = text.indexOf('"', i);
        if (quoteIdx === -1) {
          throw codedTypeError("ERR_INVALID_FORMAT", "Unterminated quoted CSV field");
        }
        if (quoteIdx + 1 < len && text.charCodeAt(quoteIdx + 1) === 34) {
          field += text.slice(chunkStart, quoteIdx) + '"';
          i = quoteIdx + 2;
          chunkStart = i;
        } else {
          field = field.length === 0 ? text.slice(chunkStart, quoteIdx) : field + text.slice(chunkStart, quoteIdx);
          i = quoteIdx + 1;
          closed = true;
          break;
        }
      }
      if (!closed) {
        throw codedTypeError("ERR_INVALID_FORMAT", "Unterminated quoted CSV field");
      }
      row.push(field);
      if (i >= len) {
        expectField = false;
        commitRow();
        break;
      }
      const nextCode = text.charCodeAt(i);
      if (nextCode === delimCode) {
        i++;
        expectField = true;
      } else if (nextCode === 13) {
        i += i + 1 < len && text.charCodeAt(i + 1) === 10 ? 2 : 1;
        expectField = false;
        commitRow();
      } else if (nextCode === 10) {
        i++;
        expectField = false;
        commitRow();
      } else {
        throw codedTypeError("ERR_INVALID_FORMAT", `Unexpected character ${JSON.stringify(text[i])} after closing CSV quote at index ${i}`);
      }
    } else {
      // Unquoted field fast-path using slice
      const fieldStart = i;
      while (i < len) {
        const code = text.charCodeAt(i);
        if (code === delimCode || code === 10 || code === 13) break;
        if (code === 34) {
          throw codedTypeError("ERR_INVALID_FORMAT", `Unexpected quote inside unquoted CSV field at index ${i}`);
        }
        i++;
      }
      row.push(text.slice(fieldStart, i));
      if (i >= len) {
        expectField = false;
        commitRow();
        break;
      }
      const sepCode = text.charCodeAt(i);
      if (sepCode === delimCode) {
        i++;
        expectField = true;
      } else if (sepCode === 13) {
        i += i + 1 < len && text.charCodeAt(i + 1) === 10 ? 2 : 1;
        expectField = false;
        commitRow();
      } else {
        i++;
        expectField = false;
        commitRow();
      }
    }
  }

  // Trailing delimiter at EOF (e.g. "a,b,") emits a final empty cell.
  if (expectField && row.length > 0) {
    row.push("");
    commitRow();
  }

  if (!headers) {
    return rows;
  }

  if (rows.length === 0) {
    return [];
  }

  const headerRow = rows[0]!;
  const headerLen = headerRow.length;
  const records: Record<string, string>[] = new Array(rows.length - 1);
  for (let r = 1; r < rows.length; r++) {
    const current = rows[r]!;
    const record: Record<string, string> = {};
    for (let c = 0; c < headerLen; c++) {
      const key = headerRow[c]!;
      const value = current[c] ?? "";
      if (key === "__proto__") {
        Object.defineProperty(record, key, {
          value,
          enumerable: true,
          writable: true,
          configurable: true,
        });
      } else {
        record[key] = value;
      }
    }
    records[r - 1] = record;
  }
  return records;
}
