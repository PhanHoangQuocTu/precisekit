import { codedTypeError, codedRangeError } from "../../utils/errors";
import { utf8ByteLength } from "../../utils/utf8";
import { describeValue } from "../../utils/validate";

/** A non-throwing JSON operation result. `ok: false` preserves the original failure. */
export type SafeJsonResult<T> = { ok: true; value: T } | { ok: false; error: unknown };

/** Options controlling byte limits, depth limits, and prototype-key policy in {@link safeJsonParse}. */
export interface SafeJsonParseOptions {
  /** Maximum allowed UTF-8 byte length of the raw JSON text. */
  maxBytes?: number;
  /** Maximum container nesting depth (0 = primitives only, 1 = flat object/array, etc.). */
  maxDepth?: number;
  /** Handling of own `__proto__`, `constructor` and `prototype` keys. Default: "preserve". */
  protoPolicy?: "preserve" | "strip" | "reject";
}

const UNSAFE_JSON_KEYS = new Set(["__proto__", "constructor", "prototype"]);

function inspectAndSanitizeJson(
  root: unknown,
  maxDepth: number | undefined,
  protoPolicy: "preserve" | "strip" | "reject",
): SafeJsonResult<unknown> {
  if (root === null || typeof root !== "object") {
    return { ok: true, value: root };
  }
  if (maxDepth !== undefined && maxDepth < 1) {
    return { ok: false, error: codedRangeError("ERR_OUT_OF_RANGE", "JSON nesting depth exceeds maxDepth") };
  }
  const stack: { node: object; depth: number }[] = [{ node: root, depth: 1 }];
  while (stack.length > 0) {
    const { node, depth } = stack.pop() as { node: object; depth: number };
    if (Array.isArray(node)) {
      for (let i = 0; i < node.length; i++) {
        const child: unknown = node[i];
        if (child !== null && typeof child === "object") {
          const nextDepth = depth + 1;
          if (maxDepth !== undefined && nextDepth > maxDepth) {
            return { ok: false, error: codedRangeError("ERR_OUT_OF_RANGE", "JSON nesting depth exceeds maxDepth") };
          }
          stack.push({ node: child, depth: nextDepth });
        }
      }
    } else {
      const record = node as Record<string, unknown>;
      for (const key of Object.getOwnPropertyNames(record)) {
        if (UNSAFE_JSON_KEYS.has(key)) {
          if (protoPolicy === "reject") {
            return { ok: false, error: codedTypeError("ERR_UNSAFE_KEY", `Disallowed JSON property: ${key}`) };
          }
          if (protoPolicy === "strip") {
            delete record[key];
            continue;
          }
        }
        const desc = Object.getOwnPropertyDescriptor(record, key);
        const child = desc && "value" in desc ? desc.value : undefined;
        if (child !== null && typeof child === "object") {
          const nextDepth = depth + 1;
          if (maxDepth !== undefined && nextDepth > maxDepth) {
            return { ok: false, error: codedRangeError("ERR_OUT_OF_RANGE", "JSON nesting depth exceeds maxDepth") };
          }
          stack.push({ node: child as object, depth: nextDepth });
        }
      }
    }
  }
  return { ok: true, value: root };
}

/**
 * Parses JSON into an unknown value without pretending that a TypeScript generic validates it at runtime.
 * Optional hardening options enforce `maxBytes`, `maxDepth` and `protoPolicy` ("preserve" | "strip" | "reject").
 */
export function safeJsonParse(text: string, options?: SafeJsonParseOptions): SafeJsonResult<unknown> {
  if (typeof text !== "string") throw codedTypeError("ERR_INVALID_ARG_TYPE", `text must be a string, received ${describeValue(text)}`);
  let maxBytes: number | undefined;
  let maxDepth: number | undefined;
  let protoPolicy: "preserve" | "strip" | "reject" = "preserve";
  if (options !== undefined) {
    if (!options || typeof options !== "object") throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
    if (options.maxBytes !== undefined) {
      if (!Number.isSafeInteger(options.maxBytes) || options.maxBytes <= 0) {
        throw codedRangeError("ERR_OUT_OF_RANGE", "maxBytes must be a positive safe integer");
      }
      maxBytes = options.maxBytes;
    }
    if (options.maxDepth !== undefined) {
      if (!Number.isSafeInteger(options.maxDepth) || options.maxDepth < 0) {
        throw codedRangeError("ERR_OUT_OF_RANGE", "maxDepth must be a non-negative safe integer");
      }
      maxDepth = options.maxDepth;
    }
    if (options.protoPolicy !== undefined) {
      if (options.protoPolicy !== "preserve" && options.protoPolicy !== "strip" && options.protoPolicy !== "reject") {
        throw codedRangeError("ERR_INVALID_ARG_VALUE", 'protoPolicy must be "preserve", "strip", or "reject"');
      }
      protoPolicy = options.protoPolicy;
    }
  }
  if (maxBytes !== undefined && utf8ByteLength(text) > maxBytes) {
    return { ok: false, error: codedRangeError("ERR_OUT_OF_RANGE", "JSON input exceeds maxBytes") };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    return { ok: false, error };
  }
  if (maxDepth !== undefined || protoPolicy !== "preserve") {
    return inspectAndSanitizeJson(parsed, maxDepth, protoPolicy);
  }
  return { ok: true, value: parsed };
}

/** Options for {@link safeJsonStringify}, configuring indentation and maximum UTF-8 output byte size. */
export interface SafeJsonStringifyOptions {
  /** Indentation passed to `JSON.stringify` (string or finite number). */
  space?: string | number;
  /** Maximum allowed UTF-8 byte length of the serialized JSON output. */
  maxBytes?: number;
}

/** Stringifies JSON without swallowing cycles, BigInt values or custom serialization failures. */
export function safeJsonStringify(
  value: unknown,
  options?: SafeJsonStringifyOptions,
): SafeJsonResult<string | undefined> {
  let space: string | number | undefined;
  let maxBytes: number | undefined;
  if (options !== undefined) {
    if (!options || typeof options !== "object" || Array.isArray(options)) {
      throw codedTypeError("ERR_INVALID_ARG_TYPE", `options must be an object, received ${describeValue(options)}`);
    }
    if (options.space !== undefined) {
      if (
        typeof options.space !== "string" &&
        (typeof options.space !== "number" || !Number.isFinite(options.space))
      ) {
        throw codedTypeError("ERR_INVALID_ARG_TYPE", `options.space must be a string or finite number, received ${describeValue(options.space)}`);
      }
      space = options.space;
    }
    if (options.maxBytes !== undefined) {
      if (!Number.isSafeInteger(options.maxBytes) || options.maxBytes <= 0) {
        throw codedRangeError("ERR_OUT_OF_RANGE", `options.maxBytes must be a positive safe integer, received ${describeValue(options.maxBytes)}`);
      }
      maxBytes = options.maxBytes;
    }
  }
  try {
    const serialized = JSON.stringify(value, undefined, space);
    if (maxBytes !== undefined && serialized !== undefined && utf8ByteLength(serialized) > maxBytes) {
      return { ok: false, error: codedRangeError("ERR_OUT_OF_RANGE", "JSON output exceeds maxBytes") };
    }
    return { ok: true, value: serialized };
  } catch (error) {
    return { ok: false, error };
  }
}
