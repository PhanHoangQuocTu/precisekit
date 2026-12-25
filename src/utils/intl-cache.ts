const CACHE_LIMIT = 64;

const cacheKey = (locale: Intl.LocalesArgument, options: object): string | undefined => {
  const plainLocale =
    locale === undefined ||
    typeof locale === "string" ||
    (Array.isArray(locale) && locale.every((item) => typeof item === "string"));
  if (!plainLocale) return undefined; // Intl.Locale objects do not serialize
  try {
    return JSON.stringify([locale ?? null, options]);
  } catch {
    return undefined;
  }
};

interface LruBucket<T> {
  readonly map: Map<string, T>;
  lastKey: string | undefined;
}

const makeBucket = <T>(): LruBucket<T> => ({ map: new Map<string, T>(), lastKey: undefined });

/** Bounded LRU lookup. Skips Map delete+set churn when hitting the already-newest entry. */
const cached = <T>(bucket: LruBucket<T>, key: string | undefined, create: () => T): T => {
  if (key === undefined) return create();
  const { map } = bucket;
  const hit = map.get(key);
  if (hit !== undefined) {
    if (bucket.lastKey !== key) {
      map.delete(key); // refresh recency
      map.set(key, hit);
      bucket.lastKey = key;
    }
    return hit;
  }
  const created = create();
  map.set(key, created);
  bucket.lastKey = key;
  if (map.size > CACHE_LIMIT) {
    map.delete(map.keys().next().value as string);
  }
  return created;
};

const numberCache = /* @__PURE__ */ makeBucket<Intl.NumberFormat>();
const dateCache = /* @__PURE__ */ makeBucket<Intl.DateTimeFormat>();
const displayNamesCache = /* @__PURE__ */ makeBucket<Intl.DisplayNames>();

/** `new Intl.NumberFormat` costs far more than `format`, so reuse instances for repeated option sets. */
export const getNumberFormat = (locale: Intl.LocalesArgument, options: Intl.NumberFormatOptions): Intl.NumberFormat =>
  cached(numberCache, cacheKey(locale, options), () => new Intl.NumberFormat(locale, options));

/** Same reuse for `Intl.DateTimeFormat`, which is also far costlier to construct than to call. */
export const getDateTimeFormat = (locale: Intl.LocalesArgument, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
  cached(dateCache, cacheKey(locale, options), () => new Intl.DateTimeFormat(locale, options));

/** Bounded LRU reuse for `Intl.DisplayNames` (used by `getCurrencyName`). */
export const getDisplayNames = (locale: Intl.LocalesArgument, options: Intl.DisplayNamesOptions): Intl.DisplayNames =>
  cached(displayNamesCache, cacheKey(locale, options), () => new Intl.DisplayNames(locale, options));
