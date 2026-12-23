/** Standard comparator function returning negative, zero, or positive ordering. */
export type Comparator<T> = (a: T, b: T) => number;
/** Extracts a grouping, deduplication, or sort key from an item. */
export type KeySelector<T> = (item: T) => unknown;
