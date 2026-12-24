import { codedTypeError } from "../../utils/errors";
import { describeValue } from "../../utils/validate";
const NESTED_NORMALIZER: unique symbol = Symbol("precisekit.nestedNormalizer");

/** A field transform; narrower input helpers are accepted and may reject incompatible values. */
export type FieldNormalizer = (value: never) => unknown;

/** A composable normalizer created by `createRecordNormalizer` or `createArrayNormalizer`. */
export type ComposableNormalizer<T> = Normalizer<T> & { readonly [NESTED_NORMALIZER]: T };

/** Field descriptor supporting defaults, optionality, and nullability in {@link normalizeRecord}. */
export interface FieldDescriptor<F extends FieldNormalizer = FieldNormalizer> {
  normalize: F;
  default?: unknown;
  optional?: boolean;
  nullable?: boolean;
}

/** Record normalization schema mapping field names to normalizer functions or descriptors. */
export type NormalizationSchema = Record<string, FieldNormalizer | FieldDescriptor>;

type UnwrapFieldNormalizer<F extends FieldNormalizer> =
  F extends ComposableNormalizer<infer U> ? U : NonNullable<ReturnType<F>>;

type InferField<Entry> =
  Entry extends FieldNormalizer
    ? UnwrapFieldNormalizer<Entry>
    : Entry extends { normalize: infer F extends FieldNormalizer }
      ? UnwrapFieldNormalizer<F>
        | (Entry extends { optional: true } ? undefined : never)
        | (Entry extends { nullable: true } ? null : never)
      : never;

/** Output record type inferred from a {@link NormalizationSchema}. */
export type InferNormalized<S extends NormalizationSchema> = {
  [K in keyof S]: InferField<S[K]>;
};
/** Path-aware validation/normalization error entry. */
export interface NormalizeError { path: (string | number)[]; code: string; message: string }
/** Discriminated normalization result returned by {@link normalizeRecord}. */
export type NormalizeResult<T> = { success: true; data: T } | { success: false; errors: NormalizeError[] };
/** Options controlling unknown key handling in {@link normalizeRecord}. */
export interface NormalizeOptions { unknownKeys?: "strip" | "reject" }
/** Options controlling error collection mode in {@link normalizeArray}. */
export interface NormalizeArrayOptions { onError?: "collect" | "fail-fast" }
/** Generic unknown-input normalizer returning a {@link NormalizeResult}. */
export type Normalizer<T> = (input: unknown) => NormalizeResult<T>;
/** Discriminated array normalization result preserving indexed successes on partial failure. */
export type NormalizeArrayResult<T> = { success: true; data: T[] } | {
  success: false; entries: { index: number; data: T }[]; errors: NormalizeError[];
};
const error = (path: (string | number)[], code: string): NormalizeError => ({ path, code, message: `Normalization failed: ${code}` });
const unsafe = new Set(["__proto__", "constructor", "prototype"]);
const plain = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
/** Read array sizes without invoking a proxy's `get` trap. */
const arrayLength = (value: unknown): number => {
  if (!Array.isArray(value)) throw new TypeError();
  const descriptor = Object.getOwnPropertyDescriptor(value, "length");
  if (!descriptor || !("value" in descriptor) || !Number.isSafeInteger(descriptor.value) || descriptor.value < 0) throw new TypeError();
  return descriptor.value;
};

interface CompiledField {
  readonly key: string;
  readonly fn: (...args: unknown[]) => unknown;
  readonly isNested: boolean;
  readonly fallback: PropertyDescriptor | undefined;
  readonly isOptional: boolean;
  readonly isNullable: boolean;
}

interface CompiledRecordPlan {
  readonly fields: CompiledField[];
  readonly knownKeys: Set<string>;
  readonly rejectUnknown: boolean;
}

function applyCompiledField(
  input: Record<string, unknown>,
  f: CompiledField,
  data: Record<string, unknown>,
  errors: NormalizeError[],
): void {
  const ownInput = Object.getOwnPropertyDescriptor(input, f.key);
  const source = ownInput ?? f.fallback;
  if (!source) {
    if (!f.isOptional) errors.push(error([f.key], "MISSING_FIELD"));
    return;
  }
  if (!("value" in source)) {
    errors.push(error([f.key], "ACCESSOR"));
    return;
  }
  if (source.value === undefined && f.isOptional) {
    Object.defineProperty(data, f.key, { value: undefined, enumerable: true, writable: true, configurable: true });
    return;
  }
  if (source.value === null && f.isNullable) {
    Object.defineProperty(data, f.key, { value: null, enumerable: true, writable: true, configurable: true });
    return;
  }
  try {
    if (f.isNested) {
      const nested = Reflect.apply(f.fn, undefined, [source.value]) as NormalizeResult<unknown>;
      if (nested && nested.success) {
        Object.defineProperty(data, f.key, { value: nested.data, enumerable: true, writable: true, configurable: true });
      } else if (nested && Array.isArray(nested.errors) && nested.errors.length > 0) {
        for (const nestedError of nested.errors) {
          errors.push(error([f.key, ...nestedError.path], nestedError.code));
        }
      } else {
        errors.push(error([f.key], "INVALID_FIELD"));
      }
    } else {
      const value: unknown = Reflect.apply(f.fn, undefined, [source.value]);
      if (value === null || value === undefined) errors.push(error([f.key], "INVALID_FIELD"));
      else Object.defineProperty(data, f.key, { value, enumerable: true, writable: true, configurable: true });
    }
  } catch {
    errors.push(error([f.key], "INVALID_FIELD"));
  }
}

/**
 * Normalize own data fields without reading getters. Missing fields fail unless a
 * schema descriptor has a default (which is passed through the normalizer).
 * Nullish returns and thrown errors fail safely; unknown keys are stripped by
 * default. Input is not modified. Proxy reflection failures become errors.
 * @example normalizeRecord({ age: "21" }, { age: (v: unknown) => Number(v) })
 * @param input Unknown plain record; own data properties only.
 * @param schema Field normalizers or descriptors with an optional input default.
 * @param options Unknown-key policy (default: strip).
 * @returns A complete normalized record or structured errors without raw values.
 * @throws No input/normalizer exceptions escape; they become structured errors.
 */
export function normalizeRecord<S extends NormalizationSchema>(input: unknown, schema: S, options: NormalizeOptions = {}): NormalizeResult<InferNormalized<S>> {
  const errors: NormalizeError[] = [];
  const data: Record<string, unknown> = {};
  try {
    if (!plain(input) || !plain(schema)) return { success: false, errors: [error([], "INVALID_RECORD")] };
    if (options.unknownKeys !== undefined && options.unknownKeys !== "strip" && options.unknownKeys !== "reject") throw new TypeError();
    const fields = Object.getOwnPropertyDescriptors(schema);
    for (const key of Reflect.ownKeys(fields)) {
      if (typeof key !== "string" || unsafe.has(key)) { errors.push(error([], "UNSAFE_SCHEMA_KEY")); continue; }
      const descriptor = fields[key];
      if (!descriptor || !("value" in descriptor)) { errors.push(error([key], "ACCESSOR")); continue; }
      const field: unknown = descriptor.value;
      let fn: unknown = field;
      let fallback: PropertyDescriptor | undefined;
      let isOptional = false;
      let isNullable = false;
      if (typeof field !== "function") {
        if (!plain(field)) { errors.push(error([key], "INVALID_SCHEMA")); continue; }
        const fd = Object.getOwnPropertyDescriptor(field, "normalize");
        fn = fd && "value" in fd ? fd.value : undefined;
        fallback = Object.getOwnPropertyDescriptor(field, "default");
        const optDesc = Object.getOwnPropertyDescriptor(field, "optional");
        if (optDesc) {
          if (!("value" in optDesc)) { errors.push(error([key], "ACCESSOR")); continue; }
          if (optDesc.value !== undefined && typeof optDesc.value !== "boolean") { errors.push(error([key], "INVALID_SCHEMA")); continue; }
          isOptional = optDesc.value === true;
        }
        const nullDesc = Object.getOwnPropertyDescriptor(field, "nullable");
        if (nullDesc) {
          if (!("value" in nullDesc)) { errors.push(error([key], "ACCESSOR")); continue; }
          if (nullDesc.value !== undefined && typeof nullDesc.value !== "boolean") { errors.push(error([key], "INVALID_SCHEMA")); continue; }
          isNullable = nullDesc.value === true;
        }
      }
      if (typeof fn !== "function") { errors.push(error([key], "INVALID_SCHEMA")); continue; }
      applyCompiledField(
        input,
        {
          key,
          fn: fn as (...args: unknown[]) => unknown,
          isNested: Object.prototype.hasOwnProperty.call(fn, NESTED_NORMALIZER),
          fallback,
          isOptional,
          isNullable,
        },
        data,
        errors,
      );
    }
    for (const key of Reflect.ownKeys(input)) {
      const own = Object.getOwnPropertyDescriptor(input, key);
      if (own && !("value" in own)) errors.push(error([String(key)], "ACCESSOR"));
      else if (options.unknownKeys === "reject" && (typeof key !== "string" || !Object.prototype.hasOwnProperty.call(fields, key))) errors.push(error([String(key)], "UNKNOWN_FIELD"));
    }
  } catch { errors.push(error([], "INVALID_RECORD")); }
  return errors.length ? { success: false, errors } : { success: true, data: data as InferNormalized<S> };
}

/**
 * Normalize array entries in order; failures expose indexed successes, never a
 * misleading complete array. Sparse entries fail as missing.
 * @param input Unknown array of inputs.
 * @param normalizer Transform returning a discriminated normalization result.
 * @param options Error collection policy (default: collect).
 * @returns Complete data on success, indexed entries and errors on failure.
 * @throws TypeError for an invalid error-collection policy.
 * @example normalizeArray([{ age: "21" }], v => normalizeRecord(v, { age: Number }))
 */
export function normalizeArray<T>(input: unknown, normalizer: Normalizer<T>, options: NormalizeArrayOptions = {}): NormalizeArrayResult<T> {
  const entries: { index: number; data: T }[] = [];
  const errors: NormalizeError[] = [];
  let length: number;
  let onError: NormalizeArrayOptions["onError"];
  try {
    onError = options.onError;
    if (onError !== undefined && onError !== "collect" && onError !== "fail-fast") throw new TypeError();
  } catch { throw codedTypeError("ERR_INVALID_ARG_TYPE", `Invalid normalization error policy: onError must be "collect" or "fail-fast", received ${describeValue(onError)}`); }
  try {
    if (!Array.isArray(input) || typeof normalizer !== "function") throw new TypeError();
    length = arrayLength(input);
  } catch { return { success: false, entries, errors: [error([], "INVALID_ARRAY")] }; }
  for (let index = 0; index < length; index++) {
    try {
      const descriptor = Object.getOwnPropertyDescriptor(input, index);
      if (!descriptor) errors.push(error([index], "MISSING_ENTRY"));
      else if (!("value" in descriptor)) errors.push(error([index], "ACCESSOR"));
      else {
        const result: unknown = normalizer(descriptor.value);
        if (!plain(result)) throw new TypeError();
        const status = Object.getOwnPropertyDescriptor(result, "success");
        if (!status || !("value" in status)) throw new TypeError();
        if (status.value === true) {
          const data = Object.getOwnPropertyDescriptor(result, "data");
          if (!data || !("value" in data)) throw new TypeError();
          // The validated discriminant/data pair is the normalizer's T contract.
          entries.push({ index, data: data.value as T });
        } else if (status.value === false) {
          const issues = Object.getOwnPropertyDescriptor(result, "errors");
          if (!issues || !("value" in issues)) throw new TypeError();
          const issuesLength = arrayLength(issues.value);
          if (issuesLength === 0) throw new TypeError();
          const validated: NormalizeError[] = [];
          for (let i = 0; i < issuesLength; i++) {
            const item = Object.getOwnPropertyDescriptor(issues.value, i);
            if (!item || !("value" in item) || !plain(item.value)) throw new TypeError();
            const fields = Object.getOwnPropertyDescriptors(item.value);
            const pathField = fields["path"];
            const codeField = fields["code"];
            if (!pathField || !("value" in pathField) || !Array.isArray(pathField.value) || !codeField || !("value" in codeField) || typeof codeField.value !== "string") throw new TypeError();
            const pathLength = arrayLength(pathField.value);
            const path: (string | number)[] = [index];
            for (let p = 0; p < pathLength; p++) {
              const segment = Object.getOwnPropertyDescriptor(pathField.value, p);
              if (!segment || !("value" in segment) || (typeof segment.value !== "string" && (typeof segment.value !== "number" || !Number.isSafeInteger(segment.value)))) throw new TypeError();
              path.push(segment.value);
            }
            validated.push(error(path, codeField.value));
          }
          errors.push(...validated);
        } else throw new TypeError();
      }
    } catch { errors.push(error([index], "INVALID_ENTRY")); }
    if (errors.length && onError === "fail-fast") break;
  }
  return errors.length ? { success: false, entries, errors } : { success: true, data: entries.map(entry => entry.data) };
}

function tryCompileRecordSchema(
  schema: unknown,
  options: NormalizeOptions,
): CompiledRecordPlan | null {
  try {
    if (!plain(schema)) return null;
    if (options.unknownKeys !== undefined && options.unknownKeys !== "strip" && options.unknownKeys !== "reject") return null;
    const rejectUnknown = options.unknownKeys === "reject";
    const descriptors = Object.getOwnPropertyDescriptors(schema);
    const compiled: CompiledField[] = [];
    const knownKeys = new Set<string>();
    for (const key of Reflect.ownKeys(descriptors)) {
      if (typeof key !== "string" || unsafe.has(key)) return null;
      const descriptor = descriptors[key];
      if (!descriptor || !("value" in descriptor)) return null;
      const field: unknown = descriptor.value;
      let fn: unknown = field;
      let fallback: PropertyDescriptor | undefined;
      let isOptional = false;
      let isNullable = false;
      if (typeof field !== "function") {
        if (!plain(field)) return null;
        const fd = Object.getOwnPropertyDescriptor(field, "normalize");
        fn = fd && "value" in fd ? fd.value : undefined;
        fallback = Object.getOwnPropertyDescriptor(field, "default");
        const optDesc = Object.getOwnPropertyDescriptor(field, "optional");
        if (optDesc) {
          if (!("value" in optDesc) || (optDesc.value !== undefined && typeof optDesc.value !== "boolean")) return null;
          isOptional = optDesc.value === true;
        }
        const nullDesc = Object.getOwnPropertyDescriptor(field, "nullable");
        if (nullDesc) {
          if (!("value" in nullDesc) || (nullDesc.value !== undefined && typeof nullDesc.value !== "boolean")) return null;
          isNullable = nullDesc.value === true;
        }
      }
      if (typeof fn !== "function") return null;
      knownKeys.add(key);
      compiled.push({
        key,
        fn: fn as (...args: unknown[]) => unknown,
        isNested: Object.prototype.hasOwnProperty.call(fn, NESTED_NORMALIZER),
        fallback,
        isOptional,
        isNullable,
      });
    }
    return { fields: compiled, knownKeys, rejectUnknown };
  } catch {
    return null;
  }
}

/**
 * Create a reusable, composable record normalizer that works standalone or nested inside `normalizeRecord`.
 * Pre-compiles valid schemas once at creation time for high-throughput hot calls.
 * @param schema Field normalizers or descriptors.
 * @param options Unknown-key policy (default: strip).
 * @returns A branded `ComposableNormalizer` preserving nested error paths.
 * @example createRecordNormalizer({ city: (v: string) => v.trim() })
 */
export function createRecordNormalizer<S extends NormalizationSchema>(
  schema: S,
  options: NormalizeOptions = {},
): ComposableNormalizer<InferNormalized<S>> {
  const compiled = tryCompileRecordSchema(schema, options);
  const normalizer = ((input: unknown): NormalizeResult<InferNormalized<S>> => {
    if (!compiled) return normalizeRecord(input, schema, options);
    const errors: NormalizeError[] = [];
    const data: Record<string, unknown> = {};
    try {
      if (!plain(input)) return { success: false, errors: [error([], "INVALID_RECORD")] };
      const { fields, knownKeys, rejectUnknown } = compiled;
      for (const field of fields) {
        applyCompiledField(input, field, data, errors);
      }
      for (const key of Reflect.ownKeys(input)) {
        const own = Object.getOwnPropertyDescriptor(input, key);
        if (own && !("value" in own)) errors.push(error([String(key)], "ACCESSOR"));
        else if (rejectUnknown && (typeof key !== "string" || !knownKeys.has(key))) errors.push(error([String(key)], "UNKNOWN_FIELD"));
      }
    } catch { errors.push(error([], "INVALID_RECORD")); }
    return errors.length ? { success: false, errors } : { success: true, data: data as InferNormalized<S> };
  }) as ComposableNormalizer<InferNormalized<S>>;
  Object.defineProperty(normalizer, NESTED_NORMALIZER, { value: true, enumerable: false, writable: false, configurable: false });
  return normalizer;
}

/**
 * Create a reusable, composable array normalizer that works standalone or nested inside `normalizeRecord`.
 * @param itemNormalizer Normalizer applied to each element.
 * @param options Error collection policy (default: collect).
 * @returns A branded `ComposableNormalizer` returning `NormalizeResult<T[]>` and preserving indexed error paths.
 * @example createArrayNormalizer(createRecordNormalizer({ id: Number }))
 */
export function createArrayNormalizer<T>(
  itemNormalizer: Normalizer<T>,
  options: NormalizeArrayOptions = {},
): ComposableNormalizer<T[]> {
  const normalizer = ((input: unknown): NormalizeResult<T[]> => {
    const result = normalizeArray(input, itemNormalizer, options);
    return result.success ? { success: true, data: result.data } : { success: false, errors: result.errors };
  }) as ComposableNormalizer<T[]>;
  Object.defineProperty(normalizer, NESTED_NORMALIZER, { value: true, enumerable: false, writable: false, configurable: false });
  return normalizer;
}
