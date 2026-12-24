/**
 * `@fatdevcon/precisekit` — Zero-dependency TypeScript utilities for exact decimal/BigInt math,
 * minor-unit money & fintech calculations, Edge-native Web Crypto, strict locale parsing,
 * IANA timezones & business calendars, RFC 4180 CSV & boundary security, and abort-safe async workflows.
 *
 * Prefer curated domain subpath imports (for example `@fatdevcon/precisekit/money`, `/crypto`,
 * `/async`, `/security`, `/timezone`, `/date`, `/text`) in browser and Edge bundles.
 *
 * @module
 */
export * from "./modules/array";
export * from "./modules/formatter";
export * from "./modules/math";
export * from "./modules/helper";
export * from "./modules/algorithms/search";
export * from "./modules/algorithms/sort";
export * from "./modules/object";
export * from "./modules/array/manipulation";
export * from "./modules/array/collection";
export * from "./modules/function";
export * from "./modules/validator";
export * from "./modules/timezone";
export * from "./modules/date";
export * from "./modules/runtime";

export type { Comparator, KeySelector } from "./types";

export * from "./modules/money";
export * from "./modules/locale";
export * from "./modules/normalization";
export * from "./modules/security";
export * from "./modules/crypto";
export * from "./modules/function/concurrent";
export * from "./modules/function/resilience";
export * from "./modules/function/stream";
export * from "./modules/date/business";
export * from "./modules/date/iso-duration";
export * from "./modules/date/cron";
