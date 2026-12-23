/**
 * Structured `ERR_*` error codes, cross-entry `NumericTypeError` / `NumericRangeError`,
 * safe `trySync` / `tryAsync` Result wrappers, and JSON-safe error serialization.
 *
 * @module errors
 */
export {
  NumericTypeError,
  NumericRangeError,
  hasErrorCode,
  getErrorCode,
  getErrorArgument,
} from "../utils/errors";
export type { NumericErrorCode, PreciseKitErrorCode, CodedError } from "../utils/errors";
export { trySync, tryAsync, serializeError } from "../modules/helper/result";
export type { TryResult, SerializeErrorOptions, SerializedError } from "../modules/helper/result";
