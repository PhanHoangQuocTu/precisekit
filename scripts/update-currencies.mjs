import { writeFile } from "node:fs/promises";

const version = "48.2.0";
const asOf = "2026-10-03";
const root = `https://raw.githubusercontent.com/unicode-org/cldr-json/${version}/`;
const url = root + "cldr-json/cldr-core/supplemental/currencyData.json";
async function download(targetUrl) {
  const response = await fetch(targetUrl);
  if (!response.ok) throw new Error(`${response.status}: ${targetUrl}`);
  return response.text();
}
const data = JSON.parse(await download(url));
const countries = {};
for (const [region, entries] of Object.entries(data.supplemental.currencyData.region)) {
  const codes = entries.flatMap(entry => Object.entries(entry)
    .filter(([, period]) => period._tender !== "false"
      && (!period._from || period._from <= asOf) && (!period._to || period._to >= asOf))
    .map(([code]) => code));
  if (codes.length) countries[region] = [...new Set(codes)];
}
const sortedEntries = Object.entries(countries).sort(([a], [b]) => a.localeCompare(b));
const pack = sortedEntries.map(([region, codes]) => `${region}:${codes.join("|")}`).join(",");
const uniqueCodes = [...new Set(sortedEntries.flatMap(([, codes]) => codes))].sort().join(" ");
await writeFile(
  new URL("../src/modules/formatter/country-currencies.ts", import.meta.url),
  `// Derived from Unicode CLDR ${version}; active legal tender as of ${asOf}.
// Source: ${url}
// Modified: historical and non-tender entries removed. See THIRD_PARTY_NOTICES.md.
// Regenerate with: node scripts/update-currencies.mjs

// Separated from the ${sortedEntries.length}-region map so \`@fatdevcon/precisekit/money\` and \`/locale\`
// tree-shake away region mappings and only bundle the ${uniqueCodes.split(" ").length} unique ISO 4217 codes.
const SUPPORTED_CURRENCY_CODES =
  ${JSON.stringify(uniqueCodes)};

const COUNTRY_CURRENCY_PACK =
  ${JSON.stringify(pack)};

let supportedCurrencySet: Set<string> | undefined;
let countryCurrencyMap: Map<string, readonly string[]> | undefined;

/** Lazily-decoded lookup of active legal-tender currency codes for an uppercase two-letter region. */
export function getCountryCurrencyCodes(regionCode: string): readonly string[] | undefined {
  if (!countryCurrencyMap) {
    countryCurrencyMap = new Map<string, readonly string[]>();
    const entries = COUNTRY_CURRENCY_PACK.split(",");
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i]!;
      countryCurrencyMap.set(entry.slice(0, 2), entry.slice(3).split("|"));
    }
  }
  return countryCurrencyMap.get(regionCode);
}

/** Lazily-indexed O(1) membership check against the bundled active-tender currency snapshot. */
export function isSupportedCurrency(code: string): boolean {
  if (!supportedCurrencySet) {
    supportedCurrencySet = new Set(SUPPORTED_CURRENCY_CODES.split(" "));
  }
  return supportedCurrencySet.has(code);
}
`,
);
const license = await download(root + "LICENSE");
await writeFile(
  new URL("../THIRD_PARTY_NOTICES.md", import.meta.url),
  `# Unicode CLDR\n\nCountry/currency data is derived from Unicode CLDR ${version}:\n${url}\n\nModified to retain legal-tender currencies active on ${asOf}. This is a bundled snapshot, not a live service.\n\n${license.trimEnd()}\n`,
);
console.log(`Generated ${sortedEntries.length} region mappings and ${uniqueCodes.split(" ").length} unique currency codes (CLDR ${version}, ${asOf}).`);
