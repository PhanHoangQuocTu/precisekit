import { codedRangeError, codedTypeError, getErrorArgument, hasErrorCode } from "../../utils/errors";
import { assertBoolean, assertFunction, assertInteger, describeValue } from "../../utils/validate";

/** Discriminated union returned by {@link trySync} and {@link tryAsync}. */
export type TryResult<T, E = unknown> =
  | { ok: true; value: T }
  | { ok: false; error: E };

/**
 * Runs a synchronous function and captures either its return value or any thrown error
 * as a discriminated union `{ ok: true, value } | { ok: false, error }`.
 * @example trySync(() => JSON.parse('{"a":1}')) // { ok: true, value: { a: 1 } }
 */
export function trySync<T>(fn: () => T): TryResult<T> {
  assertFunction(fn, "fn");
  try {
    return { ok: true, value: fn() };
  } catch (error) {
    return { ok: false, error };
  }
}

/**
 * Awaits a promise or executes an async/sync function and captures its outcome
 * as `{ ok: true, value } | { ok: false, error }`.
 * @example await tryAsync(async () => 42) // { ok: true, value: 42 }
 */
export async function tryAsync<T>(
  fnOrPromise: (() => PromiseLike<T> | T) | PromiseLike<T>,
): Promise<TryResult<T>> {
  const isFn = typeof fnOrPromise === "function";
  const isPromiseLike =
    !isFn &&
    typeof fnOrPromise === "object" &&
    fnOrPromise !== null &&
    typeof (fnOrPromise as { then?: unknown }).then === "function";

  if (!isFn && !isPromiseLike) {
    throw codedTypeError(
      "ERR_INVALID_ARG_TYPE",
      `fnOrPromise must be a function or PromiseLike, received ${describeValue(fnOrPromise)}`,
    );
  }
  try {
    const value = isFn
      ? await (fnOrPromise as () => PromiseLike<T> | T)()
      : await (fnOrPromise as PromiseLike<T>);
    return { ok: true, value };
  } catch (error) {
    return { ok: false, error };
  }
}

/** Options for {@link serializeError}, controlling stack traces, nesting depth, and custom properties. */
export interface SerializeErrorOptions {
  /** Include the error stack trace string. Default: `false` (omits stack traces; note custom properties are still included by default). */
  includeStack?: boolean;
  /** Maximum recursion depth for nested `cause`, `errors` and custom properties (0 through 20). Default: `5`. */
  maxDepth?: number;
  /**
   * Include enumerable own custom properties on Error instances. Default: `true`.
   * Set to `false` (or pipe through `redactSensitiveFields`) for logs and API responses, because HTTP client errors
   * may attach sensitive fields such as `config.headers.Authorization`.
   */
  includeCustomProperties?: boolean;
}

/** JSON-safe plain object representation of an error returned by {@link serializeError}. */
export interface SerializedError {
  name: string;
  message: string;
  code?: string;
  argument?: string;
  stack?: string;
  cause?: unknown;
  errors?: unknown[];
  [key: string]: unknown;
}

const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);
const setOwn = (target: Record<string, unknown>, key: string, value: unknown): void => {
  Object.defineProperty(target, key, {
    value,
    enumerable: true,
    configurable: true,
    writable: true,
  });
};

const isErrorLike = (value: unknown): value is Error => {
  if (value instanceof Error) return true;
  if (typeof value !== "object" || value === null) return false;
  try {
    const record = value as { name?: unknown; message?: unknown };
    return typeof record.name === "string" && typeof record.message === "string";
  } catch {
    return false;
  }
};

/**
 * Converts any thrown value (`Error`, `AggregateError`, coded PreciseKit error, plain object, primitive)
 * into a JSON-serializable plain object without throwing on circular references, BigInts or hostile getters.
 * Stack traces are omitted by default (`options.includeStack: false`), but enumerable custom properties ARE
 * included by default (`options.includeCustomProperties: true`), so errors from HTTP clients can carry sensitive
 * data such as `config.headers.Authorization`. For logs or API responses, pass `{ includeCustomProperties: false }`
 * or redact the result with `redactSensitiveFields`.
 * @example serializeError(new Error("bad input")) // { name: "Error", message: "bad input" }
 */
export function serializeError(
  error: unknown,
  options: SerializeErrorOptions = {},
): SerializedError {
  if (!options || typeof options !== "object") {
    throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
  }
  const { includeStack = false, maxDepth = 5, includeCustomProperties = true } = options;
  assertBoolean(includeStack, "options.includeStack");
  assertBoolean(includeCustomProperties, "options.includeCustomProperties");
  assertInteger(maxDepth, "options.maxDepth");
  if (maxDepth < 0 || maxDepth > 20) {
    throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxDepth must be an integer from 0 through 20, received ${describeValue(maxDepth)}`);
  }

  const seen = new WeakSet<object>();

  const toJsonSafe = (value: unknown, depth: number): unknown => {
    if (value === null || value === undefined) return value;
    if (typeof value === "string" || typeof value === "boolean") return value;
    if (typeof value === "number") return Number.isFinite(value) ? value : String(value);
    if (typeof value === "bigint") return `${value}n`;
    if (typeof value === "symbol" || typeof value === "function") return String(value);
    if (typeof value !== "object") return String(value);

    if (seen.has(value)) return "[Circular]";
    if (depth >= maxDepth) return "[MaxDepth]";

    if (value instanceof Date) {
      return Number.isNaN(value.getTime()) ? "Invalid Date" : value.toISOString();
    }
    if (value instanceof RegExp) return String(value);

    if (isErrorLike(value)) {
      return serializeNode(value, depth + 1);
    }

    seen.add(value);
    try {
      if (Array.isArray(value)) {
        return value.map((item) => toJsonSafe(item, depth + 1));
      }
      const out: Record<string, unknown> = {};
      for (const key of Object.keys(value)) {
        if (UNSAFE_KEYS.has(key)) continue;
        try {
          setOwn(out, key, toJsonSafe((value as Record<string, unknown>)[key], depth + 1));
        } catch {
          setOwn(out, key, "[Unreadable]");
        }
      }
      return out;
    } finally {
      seen.delete(value);
    }
  };

  const serializeNode = (value: unknown, depth: number): SerializedError => {
    if (!isErrorLike(value)) {
      let message: string;
      try {
        if (typeof value === "string") message = value;
        else if (typeof value === "bigint") message = `${value}n`;
        else if (typeof value === "object" && value !== null) {
          const safe = toJsonSafe(value, depth);
          message = JSON.stringify(safe);
        } else {
          message = String(value);
        }
      } catch {
        message = `Non-error value of type ${typeof value}`;
      }
      return { name: "NonError", message };
    }

    seen.add(value);
    try {
      const out: SerializedError = {
        name: String(value.name || "Error"),
        message: String(value.message ?? ""),
      };

      if (hasErrorCode(value)) {
        out.code = value.code;
      }
      const argument = getErrorArgument(value);
      if (argument !== undefined) {
        out.argument = argument;
      }
      if (includeStack && typeof value.stack === "string") {
        out.stack = value.stack;
      }

      if (depth < maxDepth) {
        try {
          const cause = (value as { cause?: unknown }).cause;
          if (cause !== undefined) {
            out.cause = isErrorLike(cause)
              ? (seen.has(cause) ? "[Circular]" : serializeNode(cause, depth + 1))
              : toJsonSafe(cause, depth + 1);
          }
        } catch {
          out.cause = "[Unreadable]";
        }

        try {
          const errors = (value as { errors?: unknown }).errors;
          if (Array.isArray(errors)) {
            out.errors = errors.map((item) =>
              isErrorLike(item)
                ? (seen.has(item) ? "[Circular]" : serializeNode(item, depth + 1))
                : toJsonSafe(item, depth + 1),
            );
          }
        } catch {
          out.errors = ["[Unreadable]"];
        }

        if (includeCustomProperties) {
          for (const key of Object.keys(value)) {
            if (UNSAFE_KEYS.has(key) || key === "name" || key === "message" || key === "stack" || key === "cause" || key === "code" || key === "argument" || key === "errors") {
              continue;
            }
            try {
              setOwn(out, key, toJsonSafe((value as unknown as Record<string, unknown>)[key], depth + 1));
            } catch {
              setOwn(out, key, "[Unreadable]");
            }
          }
        }
      }

      return out;
    } finally {
      seen.delete(value);
    }
  };

  return serializeNode(error, 0);
}
