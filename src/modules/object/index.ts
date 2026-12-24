/**
 * Prototype-pollution-safe immutable object utilities: nested path CRUD, pick/omit,
 * deep clone/merge/equal, flatten/unflatten, and structural object diffing.
 *
 * @module object
 */
export { isPlainObject } from "./internal";
export { getByPath, hasByPath, setByPath, deleteByPath } from "./path";
export { pick, pickBy, omitBy, omit, mapValues } from "./pick-omit";
export { deepClone, mergeObjects, deepMerge } from "./clone-merge";
export { deepEqual, isEmpty, flattenObject, unflattenObject, diffObjects } from "./flatten-diff";
export type { FlattenObjectOptions, UnflattenObjectOptions, ObjectDiffEntry, DiffObjectsOptions } from "./flatten-diff";
