/**
 * Machine-readable reason attached to every numeric error as `error.code`.
 *
 * - `ERR_INVALID_NUMBER`   (TypeError)  not a finite number, bigint or numeric string
 * - `ERR_NOT_INTEGER`      (TypeError)  an integer is required
 * - `ERR_DIVISION_BY_ZERO` (RangeError) divisor or modulus is 0
 * - `ERR_OVERFLOW`         (RangeError) input or result is too large
 * - `ERR_UNDERFLOW`        (RangeError) a non-zero result is too small for a `number`
 * - `ERR_OUT_OF_RANGE`     (RangeError) an argument is outside its supported range
 * - `ERR_PRECISION_LOSS`   (RangeError) the runtime cannot represent the value exactly
 * - `ERR_INVALID_FORMAT`   (TypeError)  text does not follow the expected format
 */
export type NumericErrorCode =
  | "ERR_INVALID_NUMBER"
  | "ERR_NOT_INTEGER"
  | "ERR_DIVISION_BY_ZERO"
  | "ERR_OVERFLOW"
  | "ERR_UNDERFLOW"
  | "ERR_OUT_OF_RANGE"
  | "ERR_PRECISION_LOSS"
  | "ERR_INVALID_FORMAT";

/**
 * Machine-readable error codes emitted by PreciseKit utilities.
 *
 * Every `NumericErrorCode`, plus:
 * - `ERR_INVALID_ARG_TYPE`  (TypeError)  an argument has the wrong type or shape
 * - `ERR_INVALID_ARG_VALUE` (RangeError) an argument has the right type but an unsupported value
 * - `ERR_UNSAFE_KEY`        (TypeError)  an object key such as `__proto__` is refused
 * - `ERR_TIMEOUT`           (Error named `TimeoutError`) `withTimeout` deadline passed
 * - `ERR_CIRCUIT_OPEN`      (Error named `CircuitOpenError`) `createCircuitBreaker` rejected a call while open
 * - `ERR_AMBIGUOUS_TIME`    (RangeError) wall-clock time falls in a DST fold
 * - `ERR_NONEXISTENT_TIME`  (RangeError) wall-clock time falls in a DST gap
 *
 * Errors thrown by PreciseKit's own validation carry one of these codes. Errors raised by the
 * runtime (for example `Intl`), by your callbacks, or abort reasons pass through unchanged.
 */
export type PreciseKitErrorCode =
  | NumericErrorCode
  | "ERR_AMBIGUOUS_TIME"
  | "ERR_NONEXISTENT_TIME"
  | "ERR_INVALID_ARG_TYPE"
  | "ERR_INVALID_ARG_VALUE"
  | "ERR_UNSAFE_KEY"
  | "ERR_TIMEOUT"
  | "ERR_CIRCUIT_OPEN";

const NUMERIC_TYPE_ERROR_TAG = /* @__PURE__ */ Symbol.for("@fatdevcon/precisekit/NumericTypeError");
const NUMERIC_RANGE_ERROR_TAG = /* @__PURE__ */ Symbol.for("@fatdevcon/precisekit/NumericRangeError");

function hasErrorTag(value: unknown, tag: symbol): boolean {
  if (typeof value !== "object" || value === null) return false;
  try {
    return (value as Record<PropertyKey, unknown>)[tag] === true;
  } catch {
    return false;
  }
}

const ARGUMENT_PREFIX = /^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*) (?:must|requires|needs)\b/;

/**
 * Name of the argument a validation message is about, taken from its leading "<name> must ..." phrase
 * (`"size must be a positive integer"` gives `"size"`). `undefined` when the message does not name one.
 */
function argumentName(message: string): string | undefined {
  return ARGUMENT_PREFIX.exec(message)?.[1];
}

/** Thrown for a value of the wrong kind. Extends `TypeError`, so `instanceof TypeError` still works. */
export class NumericTypeError extends TypeError {
  readonly code: NumericErrorCode;
  /** Name of the offending argument when the message names one, for example `"value"` or `"options.weekStartsOn"`. */
  readonly argument?: string;
  constructor(code: NumericErrorCode, message: string) {
    super(message);
    this.name = "NumericTypeError";
    this.code = code;
    const argument = argumentName(message);
    if (argument !== undefined) this.argument = argument;
    Object.defineProperty(this, NUMERIC_TYPE_ERROR_TAG, { value: true });
  }
  static override [Symbol.hasInstance](value: unknown): boolean {
    return Function.prototype[Symbol.hasInstance].call(this, value) || hasErrorTag(value, NUMERIC_TYPE_ERROR_TAG);
  }
}

/** Thrown for a value outside the supported range. Extends `RangeError`, so `instanceof RangeError` still works. */
export class NumericRangeError extends RangeError {
  readonly code: NumericErrorCode;
  /** Name of the offending argument when the message names one, for example `"min"` or `"decimals"`. */
  readonly argument?: string;
  constructor(code: NumericErrorCode, message: string) {
    super(message);
    this.name = "NumericRangeError";
    this.code = code;
    const argument = argumentName(message);
    if (argument !== undefined) this.argument = argument;
    Object.defineProperty(this, NUMERIC_RANGE_ERROR_TAG, { value: true });
  }
  static override [Symbol.hasInstance](value: unknown): boolean {
    return Function.prototype[Symbol.hasInstance].call(this, value) || hasErrorTag(value, NUMERIC_RANGE_ERROR_TAG);
  }
}

/** A validation error with a `code` and, when the message names one, the offending `argument`. */
export type CodedError<E extends Error> = E & { code: PreciseKitErrorCode; argument?: string };

/** Plain `TypeError` (name and class unchanged) with a machine-readable `code` and optional `argument`. */
export function codedTypeError(code: PreciseKitErrorCode, message: string): CodedError<TypeError> {
  const error = new TypeError(message) as CodedError<TypeError>;
  error.code = code;
  const argument = argumentName(message);
  if (argument !== undefined) error.argument = argument;
  return error;
}

/** Plain `RangeError` (name and class unchanged) with a machine-readable `code` and optional `argument`. */
export function codedRangeError(code: PreciseKitErrorCode, message: string): CodedError<RangeError> {
  const error = new RangeError(message) as CodedError<RangeError>;
  error.code = code;
  const argument = argumentName(message);
  if (argument !== undefined) error.argument = argument;
  return error;
}

/**
 * Cross-realm type guard for errors carrying a machine-readable string `code` property.
 * Optionally checks for an exact `code` value. Never throws.
 * @example hasErrorCode(err, "ERR_DIVISION_BY_ZERO") // true
 */
export function hasErrorCode(error: unknown): error is Error & { code: string };
export function hasErrorCode<C extends string>(error: unknown, code: C): error is Error & { code: C };
export function hasErrorCode(error: unknown, code?: string): boolean {
  if (typeof error !== "object" || error === null) return false;
  let actual: unknown;
  try {
    actual = (error as { code?: unknown }).code;
  } catch {
    return false;
  }
  if (typeof actual !== "string" || actual.length === 0) return false;
  return code === undefined ? true : actual === code;
}

/**
 * Machine-readable error code attached to a PreciseKit (or Node-style) error, or `undefined`.
 * Works across realms, never throws, and returns `undefined` when `code` is absent or empty.
 * @example getErrorCode(caughtError) // "ERR_DIVISION_BY_ZERO"
 */
export function getErrorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  try {
    const code = (error as { code?: unknown }).code;
    return typeof code === "string" && code.length > 0 ? code : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Name of the argument a PreciseKit validation error is about, or `undefined`.
 * Works across realms, never throws, and returns `undefined` for errors that do not name an argument
 * (`Intl` errors, your own errors, abort reasons).
 * @example getErrorArgument(caughtError) // "size" for chunk([1], 0)
 */
export function getErrorArgument(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) return undefined;
  try {
    const argument = (error as { argument?: unknown }).argument;
    return typeof argument === "string" && argument.length > 0 ? argument : undefined;
  } catch {
    return undefined;
  }
}
