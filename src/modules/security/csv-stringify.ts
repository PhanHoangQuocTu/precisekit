import { codedRangeError, codedTypeError } from "../../utils/errors";
import { utf8ByteLength } from "../../utils/utf8";
import { assertArray, assertInteger, assertObject, describeValue } from "../../utils/validate";
import { escapeResolvedCsvCell } from "./csv";
import { DEFAULT_CSV_MAX_BYTES, DEFAULT_CSV_MAX_ROWS, resolveCsvOptions } from "./csv-options";
import type { CsvOptions } from "./csv-options";

/** Options for {@link stringifyCsv}. */
export interface StringifyCsvOptions extends CsvOptions {
  /**
   * Object rows: `true` (default) writes the first row's keys, `false` writes no header, and a list selects and orders the
   * fields to write. Array rows: `false` (default), or a list of names, one per column.
   */
  headers?: boolean | readonly string[];
  /** Record separator. Nothing is written after the last record. Default: `"\n"`. */
  newline?: "\n" | "\r\n";
  /** Start with a UTF-8 byte order mark, which some spreadsheets need to detect UTF-8. Default: `false`. */
  includeBom?: boolean;
  /** Most data rows, not counting the header. Default: 100,000. */
  maxRows?: number;
  /** Largest output in UTF-8 bytes, including quotes, separators and the byte order mark. Default: 1,048,576. */
  maxBytes?: number;
  /** Most columns in any row. Default: 1,024. */
  maxColumns?: number;
  /** Most cells in total, including the header. Default: 1,000,000. */
  maxCells?: number;
}

type Row = readonly unknown[] | Readonly<Record<string, unknown>>;

const resolveLimit = (value: number | undefined, name: string, fallback: number): number => {
  if (value === undefined) return fallback;
  assertInteger(value, `options.${name}`);
  if (value < 1 || value > Number.MAX_SAFE_INTEGER) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.${name} must be a positive safe integer, received ${describeValue(value)}`);
  }
  return value;
};

const exceeds = (name: string, limit: number) =>
  codedRangeError("ERR_OUT_OF_RANGE", `CSV output exceeds options.${name} (${limit})`);

const resolveHeaderList = (headers: readonly unknown[]): readonly string[] => {
  const names: string[] = [];
  for (let i = 0; i < headers.length; i++) {
    const name = headers[i];
    if (typeof name !== "string") {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.headers must be a boolean or an array of strings; entry ${i} is ${describeValue(name)}`);
    }
    names.push(name);
  }
  if (names.length === 0) throw codedRangeError("ERR_INVALID_ARG_VALUE", "options.headers must not be an empty array");
  if (new Set(names).size !== names.length) throw codedRangeError("ERR_INVALID_ARG_VALUE", "options.headers must not contain duplicates");
  return names;
};

const assertPlainObject = (row: unknown, index: number): object => {
  if (typeof row === "object" && row !== null) {
    const prototype: unknown = Object.getPrototypeOf(row);
    if (prototype === null || Object.getPrototypeOf(prototype) === null) return row;
  }
  throw codedTypeError("ERR_INVALID_ARG_TYPE", `rows must contain only arrays or only plain objects; row ${index} is neither`);
};

/** Own enumerable data property, or `undefined` when missing. Accessors are refused so that no getter runs. */
const readField = (row: object, key: string, index: number): unknown => {
  const descriptor = Object.getOwnPropertyDescriptor(row, key);
  if (!descriptor?.enumerable) return undefined;
  if (!("value" in descriptor)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `rows must contain only data properties; row ${index} has an accessor for ${describeValue(key)}`);
  }
  return descriptor.value;
};

/**
 * Serializes array rows or plain-object rows as CSV text with RFC 4180 quoting and formula-injection protection.
 *
 * Header cells are protected like data cells. Object rows are read through their own enumerable data properties. Without a header
 * list, columns come from the first row, a missing property becomes an empty cell and an unexpected one throws, so no data is lost
 * silently; with a list, other properties are ignored on purpose. Cells follow {@link escapeCsvCell}: `null` and `undefined` are
 * empty, dates use ISO 8601, numbers and bigints are never prefixed.
 *
 * `[]` gives `""` (or only the header when a list is given). A record with one empty cell is written as `""` in quotes so that it is
 * not mistaken for a blank line. A row without columns is rejected. `options.maxBytes` includes the UTF-8 BOM (3 bytes when
 * `includeBom: true`, so empty output with a BOM requires at least 3 bytes), headers, column separators, escaped quotes, formula
 * prefixes and newlines. With `protectFormulas: false`, {@link parseCsv} returns an equal matrix for string rows; with protection,
 * text starting with `=`, `+`, `-`, `@`, tab or CR gains a leading apostrophe.
 * That protection lowers the risk in common spreadsheets but cannot cover every program and import mode.
 * @throws RangeError `ERR_OUT_OF_RANGE` as soon as a row, column, cell or byte limit is passed (including when `includeBom` exceeds `maxBytes`).
 * @example stringifyCsv([{ name: "Alice", note: "=1+1" }]) // "name,note\nAlice,'=1+1"
 */
export function stringifyCsv(rows: readonly (readonly unknown[])[] | readonly Readonly<Record<string, unknown>>[], options: StringifyCsvOptions = {}): string {
  assertArray(rows, "rows");
  assertObject(options, "options");
  const cellOptions = resolveCsvOptions(options);
  const { delimiter } = cellOptions;
  const { headers, newline = "\n", includeBom = false } = options;
  if (newline !== "\n" && newline !== "\r\n") {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", `options.newline must be "\\n" or "\\r\\n", received ${describeValue(newline)}`);
  }
  if (typeof includeBom !== "boolean") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.includeBom must be a boolean, received ${describeValue(includeBom)}`);
  }
  if (headers !== undefined && typeof headers !== "boolean" && !Array.isArray(headers)) {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.headers must be a boolean or an array of strings, received ${describeValue(headers)}`);
  }
  const maxRows = resolveLimit(options.maxRows, "maxRows", DEFAULT_CSV_MAX_ROWS);
  const maxBytes = resolveLimit(options.maxBytes, "maxBytes", DEFAULT_CSV_MAX_BYTES);
  const maxColumns = resolveLimit(options.maxColumns, "maxColumns", 1024);
  const maxCells = resolveLimit(options.maxCells, "maxCells", 1_000_000);
  if (rows.length > maxRows) throw exceeds("maxRows", maxRows);

  const lines: string[] = [];
  let bytes = includeBom ? 3 : 0;
  if (bytes > maxBytes) throw exceeds("maxBytes", maxBytes);
  let upperBytes = bytes;
  let exactBytes = false;
  let cells = 0;
  const separatorBytes = utf8ByteLength(delimiter);
  const recomputeExactBytes = (rowFixedBytes: number, currentFields: readonly string[]): number => {
    let total = includeBom ? 3 : 0;
    for (let j = 0; j < lines.length; j++) {
      if (j > 0) total += newline.length;
      total += utf8ByteLength(lines[j] as string);
    }
    total += rowFixedBytes;
    for (let j = 0; j < currentFields.length; j++) {
      total += utf8ByteLength(currentFields[j] as string);
    }
    return total;
  };
  const writeRecord = (count: number, at: (index: number) => unknown): void => {
    if (count > maxColumns) throw exceeds("maxColumns", maxColumns);
    cells += count;
    if (cells > maxCells) throw exceeds("maxCells", maxCells);
    const rowFixedBytes = (count - 1) * separatorBytes + (lines.length > 0 ? newline.length : 0);
    bytes += rowFixedBytes;
    upperBytes += rowFixedBytes;
    if (bytes > maxBytes) throw exceeds("maxBytes", maxBytes);
    const fields: string[] = [];
    for (let i = 0; i < count; i++) {
      const value = at(i);
      // Escaping never shortens text, and every UTF-16 code unit encodes to 1..3 UTF-8 bytes.
      if (typeof value === "string" && bytes + value.length > maxBytes) throw exceeds("maxBytes", maxBytes);
      let field = escapeResolvedCsvCell(value, cellOptions);
      const isBlankRecord = field === "" && count === 1;
      const looksLikeBom = lines.length === 0 && i === 0 && !includeBom && field.charCodeAt(0) === 0xfeff;
      if (isBlankRecord || looksLikeBom) field = `"${field}"`;
      if (!exactBytes) {
        upperBytes += field.length * 3;
        if (upperBytes > maxBytes) {
          exactBytes = true;
          bytes = recomputeExactBytes(rowFixedBytes, fields);
        } else {
          bytes += field.length;
          fields.push(field);
          continue;
        }
      }
      bytes += utf8ByteLength(field);
      if (bytes > maxBytes) throw exceeds("maxBytes", maxBytes);
      fields.push(field);
    }
    lines.push(fields.join(delimiter));
  };

  const list = Array.isArray(headers) ? resolveHeaderList(headers) : undefined;
  if (list) writeRecord(list.length, (i) => list[i]);
  const arrayRows = rows.length > 0 && Array.isArray(rows[0]);
  if (arrayRows && headers === true) {
    throw codedRangeError("ERR_INVALID_ARG_VALUE", "options.headers must be false or a list of names when rows are arrays");
  }
  let columns = list;
  let known: Set<string> | undefined;
  for (let index = 0; index < rows.length; index++) {
    const row = rows[index] as Row;
    if (arrayRows) {
      if (!Array.isArray(row)) throw codedTypeError("ERR_INVALID_ARG_TYPE", `rows must contain only arrays or only plain objects; row ${index} is not an array`);
      if (row.length === 0) throw codedRangeError("ERR_INVALID_ARG_VALUE", `rows must have at least one column; row ${index} is empty`);
      if (list && row.length !== list.length) {
        throw codedRangeError("ERR_INVALID_ARG_VALUE", `rows must have one cell per header (${list.length}); row ${index} has ${row.length}`);
      }
      writeRecord(row.length, (i) => row[i]);
      continue;
    }
    if (Array.isArray(row)) throw codedTypeError("ERR_INVALID_ARG_TYPE", `rows must contain only arrays or only plain objects; row ${index} is an array`);
    const record = assertPlainObject(row, index);
    if (!list) {
      const keys = Object.keys(record);
      if (!columns) {
        if (keys.length === 0) throw codedRangeError("ERR_INVALID_ARG_VALUE", `rows must have at least one column; row ${index} is empty`);
        columns = keys;
        known = new Set(keys);
        if (headers !== false) writeRecord(keys.length, (i) => keys[i]);
      }
      const extra = keys.find((key) => !known!.has(key));
      if (extra !== undefined) {
        throw codedRangeError("ERR_INVALID_ARG_VALUE", `rows must share the first row's keys; row ${index} adds ${describeValue(extra)}. Pass options.headers to select fields`);
      }
    }
    const cols = columns!;
    writeRecord(cols.length, (i) => readField(record, cols[i]!, index));
  }
  const text = lines.join(newline);
  return includeBom ? `\uFEFF${text}` : text;
}
