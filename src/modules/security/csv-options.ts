import { codedRangeError, codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";

/** Default input or output size limit shared by CSV parsing and serialization. */
export const DEFAULT_CSV_MAX_BYTES = 1_048_576;
/** Default row limit shared by CSV parsing and serialization. */
export const DEFAULT_CSV_MAX_ROWS = 100_000;

/** Options shared by {@link escapeCsvCell} and {@link formatCsvRow}. */
export interface CsvOptions {
  /** Single-character field delimiter (cannot be `"`, `\r`, or `\n`). Default: `","`. */
  delimiter?: string;
  /** Neutralize spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) on string cells. Default: `true`. */
  protectFormulas?: boolean;
}

export const resolveCsvOptions = (options: CsvOptions): { delimiter: string; protectFormulas: boolean } => {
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
