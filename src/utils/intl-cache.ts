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

/** Bounded LRU lookup. A throwing factory leaves the cache untouched. */
const cached = <T>(cache: Map<string, T>, key: string | undefined, create: () => T): T => {
  if (key === undefined) return create();
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key); // refresh recency
    cache.set(key, hit);
    return hit;
  }
  const created = create();
  cache.set(key, created);
  if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value as string);
  return created;
};

const numberCache = new Map<string, Intl.NumberFormat>();
const dateCache = new Map<string, Intl.DateTimeFormat>();
const displayNamesCache = new Map<string, Intl.DisplayNames>();

/** `new Intl.NumberFormat` costs far more than `format`, so reuse instances for repeated option sets. */
export const getNumberFormat = (locale: Intl.LocalesArgument, options: Intl.NumberFormatOptions): Intl.NumberFormat =>
  cached(numberCache, cacheKey(locale, options), () => new Intl.NumberFormat(locale, options));

/** Same reuse for `Intl.DateTimeFormat`, which is also far costlier to construct than to call. */
export const getDateTimeFormat = (locale: Intl.LocalesArgument, options: Intl.DateTimeFormatOptions): Intl.DateTimeFormat =>
  cached(dateCache, cacheKey(locale, options), () => new Intl.DateTimeFormat(locale, options));

/** Bounded LRU reuse for `Intl.DisplayNames` (used by `getCurrencyName`). */
export const getDisplayNames = (locale: Intl.LocalesArgument, options: Intl.DisplayNamesOptions): Intl.DisplayNames =>
  cached(displayNamesCache, cacheKey(locale, options), () => new Intl.DisplayNames(locale, options));
