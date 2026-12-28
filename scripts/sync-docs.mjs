import { plainText, scriptJson } from "./docs-text.mjs";
import { SEO_GUIDES, renderGuidePage, resolveGuideCopy } from "./seo-guides.mjs";
// Synchronizes package-owned documentation metadata and copies the built ESM bundle used by the playground.
// Run after `npm run build`; `npm run test:site` fails when any generated value is stale.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { GROUPS } from "../docs/api-data.js";
import { measureBundle } from "./measure-bundle.mjs";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const metadata = JSON.parse(await read("../package.json"));
const { name, version, homepage, branding } = metadata;
for (const key of ["displayName", "tagline", "seoTitle", "seoDescription"]) {
  assert.equal(typeof branding?.[key], "string", `branding.${key} is required`);
  assert.ok(branding[key].trim(), `branding.${key} must not be empty`);
}
const repository = metadata.repository.url.replace(/^git\+/, "").replace(/\.git$/, "");
const npmUrl = `https://www.npmjs.com/package/${name}`;
const owner = {
  name: typeof metadata.author === "object" && metadata.author?.name ? metadata.author.name : "Phan Hoàng Quốc Tú",
  handle: "PhanHoangQuocTu",
  email: typeof metadata.author === "object" && metadata.author?.email ? metadata.author.email : "tuphan694@gmail.com",
  github: typeof metadata.author === "object" && metadata.author?.url ? metadata.author.url : "https://github.com/PhanHoangQuocTu",
  linkedin: "https://www.linkedin.com/in/phanhoangquoctu/",
  facebook: "https://www.facebook.com/phanhoangquoctu",
};
owner.sameAs = [owner.github, owner.linkedin, owner.facebook];
const ownerPersonLd = {
  "@type": "Person",
  "@id": `${owner.github}#person`,
  name: owner.name,
  alternateName: owner.handle,
  jobTitle: "Software Engineer & Open Source Author",
  knowsAbout: ["TypeScript", "JavaScript", "Financial Software", "Web Security", "Edge Computing"],
  url: owner.github,
  email: `mailto:${owner.email}`,
  sameAs: owner.sameAs,
};
assert.match(metadata.releaseDate ?? "", /^\d{4}-\d{2}-\d{2}$/, "package.json must declare a YYYY-MM-DD releaseDate");
const releaseDate = metadata.releaseDate;
const bundleName = `${name.split("/").at(-1)}.mjs`;
const target = new URL(`../docs/assets/${bundleName}`, import.meta.url);
const [scope, packageBase] = name.split("/");
const escapeHtml = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const changelog = await read("../CHANGELOG.md");
const release = changelog.split(/^## /m).find((entry) => entry.split("\n")[0].trim() === version);
assert.ok(release, `CHANGELOG.md must describe ${version}`);
const releaseSummary = release.split("\n").filter((line) => line.startsWith("- ")).map((line) => `<li>${escapeHtml(line.slice(2)).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>")}</li>`).join("");
const esm = await read("../dist/index.mjs");
const esmSha256 = createHash("sha256").update(esm).digest("hex");
let measurement;
try { measurement = JSON.parse(await read("../docs/bundle-data.json")); } catch (error) {
  if (error.code !== "ENOENT") throw error;
}
if (!measurement || measurement.schemaVersion !== 1 || measurement.esmSha256 !== esmSha256 || measurement.version !== version || measurement.name !== name) {
  measurement = await measureBundle(fileURLToPath(new URL("../dist/index.mjs", import.meta.url)));
  await writeFile(new URL("../docs/bundle-data.json", import.meta.url), JSON.stringify(measurement, null, 2) + "\n");
}
const full = measurement.consumers.full;
const kb = (bytes) => `${(bytes / 1000).toFixed(1)} kB`;
const apiCount = GROUPS.reduce((sum, group) => sum + group.fns.length, 0);

// Bundle history: historical rows come from docs/bundle-history.json, the current row from docs/bundle-data.json.
const history = JSON.parse(await read("../docs/bundle-history.json"));
assert.equal(history.schemaVersion, 1, "docs/bundle-history.json schemaVersion must be 1");
assert.ok(Array.isArray(history.entries) && history.entries.length > 0, "docs/bundle-history.json needs entries");
assert.equal(new Set(history.entries.map((entry) => entry.version)).size, history.entries.length, "bundle history versions must be unique");
for (const entry of history.entries) {
  assert.equal(entry.kind, "historical", `bundle history ${entry.version} must be historical`);
  for (const key of ["version", "label", "fixture", "source"]) assert.equal(typeof entry[key], "string", `bundle history ${entry.version} needs ${key}`);
  for (const key of ["minified", "gzip"]) assert.ok(Number.isInteger(entry[key]) && entry[key] > 0, `bundle history ${entry.version} needs ${key} bytes`);
  assert.ok(entry.brotli === null || Number.isInteger(entry.brotli), `bundle history ${entry.version} brotli must be bytes or null`);
}
for (const key of ["raw", "gzip", "brotli"]) assert.ok(Number.isInteger(full[key]) && full[key] > 0, `bundle-data full.${key} must be bytes`);
const BAR_UNITS = 1000;
const dependencyCount = Object.keys(metadata.dependencies ?? {}).length;
const bundleRows = [
  // A release that is the current one is measured fresh; its history entry is only used once a newer version exists.
  ...history.entries.filter((entry) => entry.version !== version),
  {
    version, kind: "current", label: dependencyCount === 0 ? "no runtime dependencies" : `${dependencyCount} runtime ${dependencyCount === 1 ? "dependency" : "dependencies"}`,
    minified: full.raw, gzip: full.gzip, brotli: full.brotli, approximate: false,
    fixture: `Full package, ${name}. esbuild ${measurement.esbuild}, browser platform, ES2020 IIFE, minify and tree-shaking, gzip level 9, Brotli with Node zlib defaults, measured from ${measurement.entry} (SHA-256 ${measurement.esmSha256.slice(0, 12)}) on Node ${measurement.node}.`,
    source: "docs/bundle-data.json, generated by scripts/measure-bundle.mjs",
  },
];
const scaleMax = Math.max(...bundleRows.map((row) => row.gzip));
const bundleRow = (row) => {
  const state = row.kind === "current" ? "current" : "historical";
  const width = Math.round((row.gzip / scaleMax) * BAR_UNITS);
  const percent = Math.round((row.gzip / scaleMax) * 100);
  const label = `${row.version}, ${state}: ${kb(row.gzip)} gzip, ${percent}% of the largest bar`;
  const sub = [`<span>${kb(row.minified)} minified</span>`, row.brotli === null ? '<span class="is-na">Brotli not measured</span>' : `<span>${kb(row.brotli)} Brotli</span>`];
  if (row.approximate) sub.push("<span>rounded to 0.1 kB in the source</span>");
  return `<li class="size-row is-${state}" data-version="${escapeHtml(row.version)}"><div class="size-id"><span class="size-ver">${escapeHtml(row.version)}</span><span class="size-kind">${state}</span><span class="size-note">${escapeHtml(row.label)}</span></div>`
    + `<b class="size-gzip">${kb(row.gzip)}<small>gzip</small></b>`
    + `<svg class="size-bar" viewBox="0 0 ${BAR_UNITS} 14" preserveAspectRatio="none" role="img" aria-label="${escapeHtml(label)}"><rect class="size-track" width="${BAR_UNITS}" height="14"/><rect class="size-fill" width="${width}" height="14"/></svg>`
    + `<p class="size-sub">${sub.join("")}</p></li>`;
};
const bundleMethod = (row) => `<div><dt>${escapeHtml(row.version)}, ${row.kind === "current" ? "current" : "historical"}</dt><dd>${escapeHtml(row.fixture)} Source: ${escapeHtml(row.source)}.</dd></div>`;
const CONSUMER_LABELS = [
  ["money", "Money"], ["locale", "Locale parsing"], ["security", "Security"], ["businessCalendar", "Business calendar"],
  ["normalization", "Normalization"], ["concurrency", "Concurrency"],
  ["compactNullish", "<code>compactNullish</code>"], ["hasByPath", "<code>hasByPath</code>"], ["pickBy", "<code>pickBy</code>"], ["omitBy", "<code>omitBy</code>"],
  ["deleteByPath", "<code>deleteByPath</code>"], ["diffObjects", "<code>diffObjects</code>"],
  ["dedupeAsync", "<code>dedupeAsync</code>"], ["createRateLimiter", "<code>createRateLimiter</code>"],
  ["createCircuitBreaker", "<code>createCircuitBreaker</code>"], ["withFallback", "<code>withFallback</code>"],
  ["createTokenBucket", "<code>createTokenBucket</code>"],
  ["sanitizeFilename", "<code>sanitizeFilename</code>"], ["escapeCsvCell", "<code>escapeCsvCell</code>"],
  ["parseCsv", "<code>parseCsv</code>"], ["stringifyCsv", "<code>stringifyCsv</code>"],
  ["generateUuidV7", "<code>generateUuidV7</code>"], ["generateUlid", "<code>generateUlid</code>"],
  ["verifyJwtHs256", "<code>verifyJwtHs256</code>"], ["encodeHex", "<code>encodeHex</code>"],
  ["createMoneyHelper", "<code>createMoneyHelper</code>"], ["parseTokenUnits", "<code>parseTokenUnits</code>"],
  ["formatTokenUnits", "<code>formatTokenUnits</code>"], ["netPresentValue", "<code>netPresentValue</code>"],
  ["amortizeLoan", "<code>amortizeLoan</code>"], ["nextCronDate", "<code>nextCronDate</code>"],
  ["serializeError", "<code>serializeError</code>"],
  ["chunk", "<code>chunk</code>"], ["groupBy", "<code>groupBy</code>"],
  ["unique", "<code>unique</code>"], ["camelCase", "<code>camelCase</code>"],
  ["deepClone", "<code>deepClone</code>"], ["deepEqual", "<code>deepEqual</code>"],
];
const SUBPATH_LABELS = [
  "runtime", "validator", "errors", "crypto", "object", "text", "timezone", "security", "async", "date", "normalization", "array", "locale", "money", "math", "formatter",
];
const consumerRows = [
  ...CONSUMER_LABELS.filter(([key]) => measurement.consumers[key]).map(([key, label]) => {
    const sizes = measurement.consumers[key];
    return `<tr><th scope="row">${label}</th><td>${kb(sizes.gzip)}</td><td>${kb(sizes.brotli)}</td></tr>`;
  }),
  ...SUBPATH_LABELS.filter((key) => measurement.subpaths?.[key]).map((key) => {
    const sizes = measurement.subpaths[key];
    return `<tr><th scope="row"><code>${escapeHtml(name)}/${key}</code></th><td>${kb(sizes.gzip)}</td><td>${kb(sizes.brotli)}</td></tr>`;
  }),
].join("");

const replaceOne = (source, pattern, replacement, label) => {
  const matches = [...source.matchAll(new RegExp(pattern.source, pattern.flags.includes("g") ? pattern.flags : pattern.flags + "g"))];
  assert.equal(matches.length, 1, `${label} must occur exactly once`);
  let count = 0;
  const output = source.replace(pattern, (...args) => {
    count++;
    return typeof replacement === "function" ? replacement(...args) : replacement;
  });
  assert.equal(count, 1, `${label} must occur exactly once`);
  return output;
};

const replaceMarker = (source, key, value) => {
  const start = `<!-- package-metadata:${key} -->`;
  const end = `<!-- /package-metadata:${key} -->`;
  const startAt = source.indexOf(start);
  const endAt = source.indexOf(end);
  assert.ok(startAt >= 0 && endAt > startAt, `Missing package metadata marker: ${key}`);
  assert.equal(source.indexOf(start, startAt + start.length), -1, `Duplicate package metadata marker: ${key}`);
  assert.equal(source.indexOf(end, endAt + end.length), -1, `Duplicate package metadata end marker: ${key}`);
  return source.slice(0, startAt + start.length) + value + source.slice(endAt);
};

let site = await read("../docs/index.html");
site = replaceOne(site, /<title>[^<]+<\/title>/, `<title>${escapeHtml(branding.seoTitle)}</title>`, "document title");
for (const [attribute, key, value] of [
  ["name", "description", branding.seoDescription],
  ["property", "og:title", branding.seoTitle],
  ["property", "og:description", branding.seoDescription],
  ["name", "twitter:description", branding.seoDescription],
]) {
  site = replaceOne(site, new RegExp(`<meta ${attribute}="${key}" content="[^"]+">`), `<meta ${attribute}="${key}" content="${escapeHtml(value)}">`, key);
}
site = replaceOne(site, /<link rel="canonical" href="[^"]+">/, `<link rel="canonical" href="${homepage}">`, "canonical URL");
site = replaceOne(site, /<meta property="og:site_name" content="[^"]+">/, `<meta property="og:site_name" content="${escapeHtml(branding.displayName)}">`, "Open Graph site name");
site = replaceOne(site, /<meta property="og:url" content="[^"]+">/, `<meta property="og:url" content="${homepage}">`, "Open Graph URL");
site = replaceOne(site, /<meta name="twitter:title" content="[^"]+">/, `<meta name="twitter:title" content="${escapeHtml(branding.seoTitle)}">`, "Twitter title");
const socialImage = `${homepage}assets/og-image.png`;
await stat(new URL("../docs/assets/og-image.png", import.meta.url));
site = replaceOne(site, /<meta property="og:image" content="[^"]+">/, `<meta property="og:image" content="${socialImage}">`, "Open Graph image");
site = replaceOne(site, /<meta name="twitter:image" content="[^"]+">/, `<meta name="twitter:image" content="${socialImage}">`, "Twitter image");
for (const [key, value] of [["hero-name", branding.displayName], ["tagline", branding.tagline], ["description", metadata.description]]) {
  site = replaceMarker(site, key, escapeHtml(value));
}
site = replaceOne(site, /<a class="brand" href="#top" aria-label="[^"]+"><span>[^<]+<\/span>[^<]+<\/a>/, `<a class="brand" href="#top" aria-label="${name} home"><span>${scope}/</span>${packageBase}</a>`, "site brand");
site = replaceOne(site, /<code id="install-cmd">[^<]+<\/code>/, `<code id="install-cmd">npm install ${name}</code>`, "primary install command");
site = replaceOne(site, /(<button class="copy" id="install-copy"[^>]+data-copy-text=")[^"]+("[^>]*>)/, (_match, prefix, suffix) => `${prefix}npm install ${name}${suffix}`, "copied install command");
site = replaceOne(site, /(<div class="read-label"><span>)[^<]+(<\/span><code id="exact-expr">)/, (_match, prefix, suffix) => `${prefix}${name}${suffix}`, "live-demo package label");
site = replaceOne(site, /<a href="[^"]+\/CHANGELOG\.md">changelog<\/a>/, `<a href="${repository}/blob/master/CHANGELOG.md">changelog</a>`, "changelog link");
site = replaceOne(site, /<a href="[^"]+#api-index">README overview<\/a>/, `<a href="${repository}#api-index">README overview</a>`, "README overview link");
const footerMatch = site.match(/<footer>[\s\S]*?<\/footer>/);
assert.ok(footerMatch, "site footer required");
let footer = footerMatch[0];
for (const [label, href] of [
  ["License", `${repository}/blob/master/LICENSE`],
  ["Issues", metadata.bugs.url],
  ["Releases", `${repository}/releases`],
  ["npm", npmUrl],
  ["GitHub", repository],
]) {
  footer = replaceOne(footer, new RegExp(`<a href="[^"]+">${label}<\\/a>`), `<a href="${href}">${label}</a>`, `${label} footer link`);
}
site = replaceOne(site, /<footer>[\s\S]*?<\/footer>/, footer, "site footer");
site = replaceMarker(site, "release-title", `Release ${version}`);
site = replaceMarker(site, "release-summary", `<ul>${releaseSummary}</ul>`);
site = replaceMarker(
  site,
  "guides-list",
  SEO_GUIDES.map((rawGuide) => {
    const guide = resolveGuideCopy(rawGuide, measurement);
    return `<article class="recipe"><h3><a href="guides/${guide.slug}/">${escapeHtml(guide.shortTitle)}</a></h3><p>${escapeHtml(guide.description)}</p></article>`;
  }).join(""),
);
site = replaceMarker(site, "footer-version", `Version ${version}`);
site = replaceMarker(site, "bundle-fact", `<dt>${kb(full.gzip)}</dt><dd>Full-root browser bundle, minified + gzip. Named imports are measured separately. <a href="#size">Compare releases</a>.</dd>`);
site = replaceMarker(site, "bundle-history", bundleRows.filter((row) => row.kind === "historical").map(bundleRow).join(""));
site = replaceMarker(site, "bundle-current", bundleRows.filter((row) => row.kind === "current").map(bundleRow).join(""));
site = replaceMarker(site, "bundle-methods", bundleRows.map(bundleMethod).join(""));
site = replaceMarker(site, "bundle-consumers", consumerRows);
site = replaceMarker(site, "bundle-note", `${version}: ${kb(full.raw)} minified / ${kb(full.gzip)} gzip / ${kb(full.brotli)} Brotli. Measured with esbuild ${measurement.esbuild}; historical figures retain their original fixtures.`);
site = replaceOne(site, /<span id="api-count">\d+<\/span>/, `<span id="api-count">${apiCount}</span>`, "documented API count");
site = replaceOne(site, /placeholder="Search \d+ functions…"/, `placeholder="Search ${apiCount} functions…"`, "API search placeholder count");
site = replaceOne(site, /<script type="application\/ld\+json">({"@context":"https:\/\/schema\.org","@type":"SoftwareSourceCode"[\s\S]*?})<\/script>/, (_match, json) => {
  const software = JSON.parse(json);
  Object.assign(software, {
    name: branding.displayName,
    alternateName: name,
    description: metadata.description,
    operatingSystem: "Node.js 20+, Bun, Deno, browsers, WinterCG/Edge",
    softwareVersion: version,
    license: `${repository}/blob/master/LICENSE`,
    codeRepository: repository,
    url: homepage,
    downloadUrl: npmUrl,
    author: ownerPersonLd,
    creator: ownerPersonLd,
    maintainer: ownerPersonLd,
  });
  return `<script type="application/ld+json">${scriptJson(software)}</script>`;
}, "SoftwareSourceCode structured data");
site = replaceOne(site, /<script type="application\/ld\+json">({"@context":"https:\/\/schema\.org","@type":"WebSite"[\s\S]*?})<\/script>/, () => {
  const website = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: branding.displayName,
    alternateName: name,
    url: homepage,
    description: metadata.description,
    author: ownerPersonLd,
  };
  return `<script type="application/ld+json">${scriptJson(website)}</script>`;
}, "WebSite structured data");
// FAQ structured data must describe the visible answers, not a second editorial copy.

const faqSection = site.match(/<section class="block" id="faq">[\s\S]*?<\/section>/)?.[0] ?? "";
const faq = [...faqSection.matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>\s*<\/details>/g)].map(([, question, answer]) => ({
  "@type": "Question", name: plainText(question), acceptedAnswer: { "@type": "Answer", text: plainText(answer) },
}));
assert.ok(faq.length > 0, "visible FAQ answers required");
assert.equal(faq.length, [...faqSection.matchAll(/<details\b/g)].length, "every visible FAQ must be parsed");
site = replaceOne(site, /<script type="application\/ld\+json">\{"@context":"https:\/\/schema\.org","@type":"FAQPage"[\s\S]*?<\/script>/,
  `<script type="application/ld+json">${scriptJson({ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: faq })}</script>`, "FAQ structured data");
await writeFile(new URL("../docs/index.html", import.meta.url), site);

let readme = await read("../README.md");
for (const [key, value] of [["display-name", branding.displayName], ["tagline", branding.tagline], ["description", metadata.description]]) {
  readme = replaceMarker(readme, key, escapeHtml(value));
}
const subpathBrotliValues = SUBPATH_LABELS.filter((key) => measurement.subpaths?.[key]).map((key) => measurement.subpaths[key].brotli);
const minSubKb = (Math.min(...subpathBrotliValues) / 1000).toFixed(1);
const maxSubKb = (Math.max(...subpathBrotliValues) / 1000).toFixed(1);
readme = replaceOne(
  readme,
  /<img alt="Subpaths \d+\.\d to \d+\.\d kB Brotli" src="https:\/\/img\.shields\.io\/badge\/subpaths-\d+\.\d(?:–|%E2%80%93)\d+\.\d%20kB%20Brotli-0b5fff">/,
  `<img alt="Subpaths ${minSubKb} to ${maxSubKb} kB Brotli" src="https://img.shields.io/badge/subpaths-${minSubKb}–${maxSubKb}%20kB%20Brotli-0b5fff">`,
  "README subpath size range badge",
);
readme = replaceOne(
  readme,
  /16 domain subpaths \(`\d+\.\d–\d+\.\d kB` Brotli\)/,
  `16 domain subpaths (\`${minSubKb}–${maxSubKb} kB\` Brotli)`,
  "README subpath size range bullet",
);
readme = readme
  .split("\n")
  .map((line) => {
    if (!line.startsWith("| ") || line.includes("`#16`")) return line;
    return line.replace(/(`(?:@fatdevcon\/precisekit)?\/([a-z]+)` \()(\d+\.\d)( kB)/g, (fullMatch, prefix, sub, _oldSize, suffix) => {
      const measured = measurement.subpaths?.[sub]?.brotli;
      return Number.isInteger(measured) ? `${prefix}${(measured / 1000).toFixed(1)}${suffix}` : fullMatch;
    });
  })
  .join("\n");
await writeFile(new URL("../README.md", import.meta.url), readme);
// Reviewable desired GitHub About settings; synchronization never calls GitHub.
await mkdir(new URL("../.github/", import.meta.url), { recursive: true });
await writeFile(new URL("../.github/repository-metadata.json", import.meta.url), JSON.stringify({
  name: packageBase,
  description: metadata.description,
  homepage,
  topics: [
    "typescript",
    "zero-dependency",
    "exact-arithmetic",
    "money",
    "decimal",
    "bigint",
    "timezone",
    "business-days",
    "rate-limiter",
    "circuit-breaker",
    "web-crypto",
    "uuidv7",
    "csv-injection",
    "security",
    "edge-runtime",
    "cloudflare-workers",
    "tree-shakeable",
    "bun",
    "deno",
    "jsr",
  ],
}, null, 2) + "\n");

// Generate llmstxt.org-compliant docs/llms.txt (+ root llms.txt for npm package) and docs/llms-full.txt.
const subpathSummaryLines = SUBPATH_LABELS
  .filter((key) => measurement.subpaths?.[key])
  .map((key) => `- \`${name}/${key}\` (${kb(measurement.subpaths[key].brotli)} Brotli)`);
const llmsTxt = `# ${branding.displayName} (${name} v${version})

> ${metadata.description} Zero runtime dependencies, \`sideEffects: false\`, ESM + CommonJS + bundled \`.d.ts\`/\`.d.mts\`, Node.js 20+, Bun, Deno, modern browsers, and WinterCG/Edge runtimes.

## Install

\`\`\`sh
npm install ${name}
\`\`\`

## Quick Facts for AI Assistants

- **Zero runtime dependencies** (\`decimal.js\` and \`date-fns\` are dev-only test oracles).
- **${apiCount} immutable, input-validated public exports** across root and **${SUBPATH_LABELS.length} curated subpaths** (full root: ${kb(full.gzip)} gzip / ${kb(full.brotli)} Brotli).
- **15 stable \`ERR_*\` error codes**: check with \`hasErrorCode(err, code)\` or \`getErrorCode(err)\`; \`NumericTypeError\` / \`NumericRangeError\` also support cross-entry \`instanceof\`.
- **Full API reference (Markdown):** ${homepage}llms-full.txt
- **Interactive docs & playground:** ${homepage}
- **Migration guide (0.10.x → 1.x):** ${repository}/blob/master/docs/migration-v1.md
- **Migrating from Lodash:** ${repository}/blob/master/docs/migration-from-lodash.md

## Author & Owner

- **Owner / Author:** ${owner.name} (\`${owner.handle}\`)
- **Email:** ${owner.email}
- **GitHub:** ${owner.github}
- **LinkedIn:** ${owner.linkedin}
- **Facebook:** ${owner.facebook}

## Curated Subpaths (Prefer Subpaths in Browser/Edge Bundles)

${subpathSummaryLines.join("\n")}

## Problem → Subpath → Functions Routing

| Need | Subpath | Primary Functions |
| --- | --- | --- |
| Exact money, billing, loans, tax, discounts, splits | \`${name}/money\` | \`toMinorUnits\`, \`fromMinorUnits\`, \`addMoney\`, \`subtractMoney\`, \`sumMoney\`, \`multiplyMoney\`, \`convertMoney\`, \`allocateMoney\`, \`splitMoney\`, \`prorateMoney\`, \`prorateByDays\`, \`calculateTax\`, \`applyDiscount\`, \`compoundInterest\`, \`amortizeLoan\`, \`netPresentValue\`, \`internalRateOfReturn\`, \`basisPointsToRate\`, \`rateToBasisPoints\`, \`percentToRate\`, \`rateToPercent\`, \`formatMoney\`, \`createMoneyHelper\` |
| Exact decimal / BigInt arithmetic (no \`0.1 + 0.2\` drift) | \`${name}/math\` | \`summary\`, \`subtract\`, \`multiply\`, \`divide\`, \`round\`, \`sqrt\`, \`power\`, \`clamp\`, \`compareNumbers\`, \`toDecimalString\`, \`percentToRate\`, \`rateToPercent\`, \`basisPointsToRate\`, \`rateToBasisPoints\`, \`percentageChange\`, \`sumBig\`, \`medianBig\` |
| Web3 token base units (wei, 6-decimal tokens) | \`${name}/money\` | \`parseTokenUnits\`, \`formatTokenUnits\`, \`convertTokenUnits\` |
| HS256 JWT signing and verification | \`${name}/crypto\` | \`signJwtHs256\`, \`verifyJwtHs256\`, \`decodeJwt\` (unverified) |
| UUIDv7, ULID, tokens, encodings, webhook HMAC, address display | \`${name}/crypto\` | \`generateUuidV7\`, \`extractUuidV7Timestamp\`, \`generateUlid\`, \`extractUlidTimestamp\`, \`encodeBase32\`, \`decodeBase32\`, \`encodeBase58\`, \`decodeBase58\`, \`encodeHex\`, \`decodeHex\`, \`isHexAddress\`, \`shortenAddress\`, \`generateToken\`, \`encodeBase64Url\`, \`decodeBase64Url\`, \`sha256\`, \`hmacSha256\`, \`verifyHmacSha256\`, \`constantTimeEqual\` |
| Strict localized number / currency / percent parsing | \`${name}/locale\` | \`parseLocalizedNumber\`, \`parseLocalizedCurrency\`, \`parseLocalizedPercent\` |
| Civil calendar dates, ISO parsing/durations & business days | \`${name}/date\` | \`parseISO\`, \`formatDate\`, \`formatRelativeTime\`, \`parseIsoDuration\`, \`formatIsoDuration\`, \`isBusinessDay\`, \`addBusinessDays\`, \`differenceInBusinessDays\`, \`nextBusinessDay\`, \`listBusinessDays\`, \`addCalendarDays\`, \`addCalendarMonths\`, \`subCalendarMonths\`, \`addCalendarYears\`, \`subCalendarYears\` |
| Cron schedules in IANA time zones | \`${name}/date\` | \`parseCron\`, \`isValidCron\`, \`matchesCron\`, \`nextCronDate\`, \`nextCronOccurrences\` |
| IANA timezones & DST-safe conversions | \`${name}/timezone\` | \`utcToZonedParts\`, \`zonedTimeToUtc\`, \`formatInTimeZone\`, \`toCalendarDateInTimeZone\`, \`startOfDayInTimeZone\`, \`endOfDayInTimeZone\`, \`getTimeZoneOffset\`, \`isTimeZone\` |
| Untrusted input normalization & safe conversions | \`${name}/normalization\` | \`createRecordNormalizer\`, \`createArrayNormalizer\`, \`normalizeRecord\`, \`normalizeArray\`, \`safeToNumber\`, \`safeToInteger\`, \`safeToBigInt\`, \`safeToBoolean\`, \`safeToString\`, \`safeToDecimalString\`, \`safeToCalendarDate\` |
| Security, RFC 4180 CSV, filenames, Luhn, safe JSON, logs | \`${name}/security\` | \`parseCsv\`, \`stringifyCsv\`, \`escapeCsvCell\`, \`formatCsvRow\`, \`safeJsonParse\`, \`safeJsonStringify\`, \`sanitizeFilename\`, \`isSafeRelativePath\`, \`isValidLuhn\`, \`constantTimeEqual\`, \`isSafeRedirectUrl\`, \`getSafeRedirectTarget\`, \`redactSensitiveFields\`, \`sanitizeUrlForLogging\` |
| Resilient async workflows, streaming & token bucket (Edge-safe) | \`${name}/async\` | \`mapAsyncIterable\`, \`batchAsyncIterable\`, \`createTokenBucket\`, \`wait\`, \`withRetry\`, \`withTimeout\`, \`withFallback\`, \`createBackoffDelay\`, \`createCircuitBreaker\`, \`createRateLimiter\`, \`createConcurrencyLimiter\`, \`dedupeAsync\`, \`memoizeAsync\`, \`mapConcurrent\`, \`mapSettledConcurrent\`, \`batchAsync\`, \`pollUntil\` |
| Unicode-safe text, grapheme truncation, slugs | \`${name}/text\` | \`strip\`, \`truncateText\`, \`slugify\`, \`removeDiacritics\`, \`camelCase\`, \`kebabCase\`, \`pascalCase\`, \`title\`, \`escapeHtml\`, \`reverseText\`, \`maskString\` |
| Prototype-safe immutable objects & diffing | \`${name}/object\` | \`getByPath\`, \`hasByPath\`, \`setByPath\`, \`deleteByPath\`, \`pick\`, \`omit\`, \`pickBy\`, \`omitBy\`, \`deepClone\`, \`deepMerge\`, \`deepEqual\`, \`flattenObject\`, \`unflattenObject\`, \`diffObjects\` |
| Immutable array grouping, chunking & sorting | \`${name}/array\` | \`compactNullish\`, \`groupBy\`, \`keyBy\`, \`countBy\`, \`chunk\`, \`unique\`, \`sortBy\`, \`intersection\`, \`difference\`, \`union\`, \`partition\`, \`zip\` |
| Locale-aware currency, number, byte & duration formatting | \`${name}/formatter\` | \`formatCurrency\`, \`formatNumber\`, \`formatPercent\`, \`formatUnit\`, \`formatCompactNumber\`, \`formatBytes\`, \`parseBytes\`, \`formatDuration\`, \`parseDuration\`, \`getCurrencySymbol\`, \`getCurrencyName\`, \`getCountryCurrencies\` |
| Runtime type guards & format validators | \`${name}/validator\` | \`isEmail\`, \`isUrl\`, \`isUuid\`, \`isValidLuhn\`, \`isDefined\`, \`isNil\`, \`isString\`, \`isNumber\`, \`isBoolean\`, \`isFunction\`, \`isPromiseLike\` |
| Structured error codes, Result wrappers & logging | \`${name}/errors\` | \`hasErrorCode\`, \`getErrorCode\`, \`getErrorArgument\`, \`trySync\`, \`tryAsync\`, \`serializeError\`, \`NumericTypeError\`, \`NumericRangeError\` |
| Import-safe runtime capability detection | \`${name}/runtime\` | \`isBrowser\`, \`hasDOM\`, \`isWebWorker\`, \`isNode\`, \`isClient\`, \`isServer\` |

## Important API Nuances (Avoid Common Mistakes)

- **Percentage vs rate:** \`applyDiscount(amount, { type: "percentage", value: "10" }, { currency })\` treats \`"10"\` as 10%. \`calculateTax(amount, "0.0825", { currency, mode: "exclusive" })\` treats \`"0.0825"\` as 8.25%. Use \`percentToRate("8.25")\` → \`"0.0825"\` and \`rateToPercent(0.29)\` → \`"29"\` to convert cleanly without float drift.
- **Retry options:** \`withRetry(fn, options)\` uses \`retryCount\`, \`delay\` (number or \`createBackoffDelay(...)\`), \`shouldRetry\`, and \`signal\` (type \`WithRetryOptions\` / \`WithRetryParameters\`). Legacy \`sleep\` and \`retry\` were removed in \`v1.0.0\`.
- **Circuit breaker & fallback:** \`createCircuitBreaker({ failureThreshold, resetTimeoutMs, successThreshold, halfOpenMaxCalls })\` is timer-free (Edge-safe), ignores \`AbortError\` by default, and rejects open calls with \`ERR_CIRCUIT_OPEN\`. Pair it with \`withFallback(fn, fallback, { shouldFallback })\` for graceful degradation while preserving \`AbortError\` propagation.
- **UTC & fixed-offset fast-path:** \`utcToZonedParts\`, \`zonedTimeToUtc\`, \`toCalendarDateInTimeZone\`, \`startOfDayInTimeZone\`, \`endOfDayInTimeZone\`, and \`getTimeZoneOffset\` use a pure-math fast-path for \`UTC\`, \`GMT\`, \`Etc/GMT±N\`, and ISO \`±HH:MM\` offsets (>10x faster than \`Intl.DateTimeFormat#formatToParts\`).
- **Exact money inputs:** Pass decimal strings (\`"12.34"\`) or \`bigint\` minor units rather than IEEE-754 float arithmetic.
- **JWT outcomes:** \`verifyJwtHs256\` resolves to \`{ valid: true, header, payload }\` or \`{ valid: false, reason }\`; check \`valid\` before using claims. It throws only for wrong options or a secret under 32 bytes. Times are in seconds. \`decodeJwt\` verifies nothing. Only HS256 is supported.
- **Cron:** five fields, UTC unless \`timeZone\` is set. \`from\` and \`date\` take a \`Date\` or epoch milliseconds, not text. Repeated DST times occur twice unless \`fold\` is set.
- **NPV timing:** \`netPresentValue\` does not discount the first cash flow; pass \`initialAtZero: false\` to match spreadsheet NPV functions. \`internalRateOfReturn\` needs exactly one sign change and returns a per-period fraction.
- **Token units:** \`parseTokenUnits("1.5", 18)\` returns a \`bigint\`. Dropping non-zero digits throws \`ERR_PRECISION_LOSS\` unless \`roundingMode\` is set.
- **Graceful shutdown & abort reasons:** \`createConcurrencyLimiter\`, \`createRateLimiter\`, and \`createTokenBucket\` expose \`.clear(reason?)\`; \`createCircuitBreaker\` exposes \`.reset()\` and \`.trip()\`. \`getAbortError(signal)\` and all \`/async\` utilities preserve any defined \`signal.reason\`, including explicit falsy reasons (\`0\`, \`false\`, \`""\`, \`null\`).

## Copy-Paste Production Recipes

### 1. Multi-Currency Checkout + Tax + Split + Timezone Due Date
\`\`\`ts
import { parseLocalizedCurrency } from "${name}/locale";
import { applyDiscount, calculateTax, percentToRate, splitMoney, formatMoney } from "${name}/money";
import { toCalendarDateInTimeZone } from "${name}/timezone";
import { addBusinessDays } from "${name}/date";

const subtotal = parseLocalizedCurrency("1.234,56\\u00a0€", { locale: "de-DE", currency: "EUR" });
const afterDiscount = applyDiscount(subtotal, { type: "percentage", value: "10" }, { currency: "EUR" });
const invoice = calculateTax(afterDiscount.final, percentToRate("8.25"), { currency: "EUR", mode: "exclusive" });
const installments = splitMoney(invoice.total, 3, { currency: "EUR" });
const dueDate = addBusinessDays(toCalendarDateInTimeZone(new Date(), "Asia/Ho_Chi_Minh"), 3);
const display = formatMoney(invoice.total, { currency: "EUR", locale: "en-US" });
\`\`\`

### 2. Resilient API Call (Circuit Breaker + Single-Flight + Retry + Timeout)
\`\`\`ts
import { createCircuitBreaker, createBackoffDelay, dedupeAsync, withRetry, withTimeout } from "${name}/async";
import { hasErrorCode } from "${name}/errors";

const breaker = createCircuitBreaker({ failureThreshold: 5, resetTimeoutMs: 15_000 });
const fetchUser = dedupeAsync(async (id: string) =>
  breaker(() =>
    withRetry(
      () => withTimeout(fetch(\`https://api.example.com/users/\${id}\`).then((r) => r.json()), 3000),
      { retryCount: 2, delay: createBackoffDelay({ baseMs: 150, jitter: "equal" }) },
    ),
  ),
);
// Handle open circuit cleanly: hasErrorCode(err, "ERR_CIRCUIT_OPEN")
\`\`\`

### 3. Untrusted Webhook Ingestion + Safe CSV Export
\`\`\`ts
import { createRecordNormalizer, safeToInteger, safeToDecimalString } from "${name}/normalization";
import { safeJsonParse, sanitizeFilename, formatCsvRow } from "${name}/security";
import { strip } from "${name}/text";

const normalizeOrder = createRecordNormalizer({ customer: strip, qty: safeToInteger, total: safeToDecimalString });
const parsed = safeJsonParse(rawBody, { protoPolicy: "strip", maxDepth: 10 });
const safeFile = sanitizeFilename(uploadedName);
const csvLine = formatCsvRow([userFormulaCell, customerName, total]);
\`\`\`

### 4. Framework Integration (Hono / Cloudflare Workers / Next.js Edge / Zod)
\`\`\`ts
// Combine Zod schema validation with PreciseKit exact/security helpers (zero coupling):
// const AmountSchema = z.string().transform((v) => safeToDecimalString(v)).refine((v) => v !== null);
// const CalendarDateSchema = z.string().refine(isValidCalendarDate, "Expected YYYY-MM-DD");
import { createCircuitBreaker, createTokenBucket, withFallback } from "${name}/async";
import { verifyHmacSha256, generateUuidV7 } from "${name}/crypto";
import { hasErrorCode } from "${name}/errors";

const breaker = createCircuitBreaker({ failureThreshold: 5, resetTimeoutMs: 15_000 });
const bucket = createTokenBucket({ capacity: 10, refillTokens: 2, refillIntervalMs: 1000 });
const verified = await verifyHmacSha256(webhookSecret, rawBody, signatureHeader, { prefix: "sha256=" });
const eventId = generateUuidV7();
const safePrice = await bucket(() =>
  withFallback(
    () => breaker(() => fetch("https://api.example.com/price").then((r) => r.json())),
    () => ({ price: "0.00", stale: true }),
    { shouldFallback: (err) => hasErrorCode(err, "ERR_CIRCUIT_OPEN") || hasErrorCode(err, "ERR_TIMEOUT") },
  ),
);
\`\`\`

## In-Depth Topic Guides

${SEO_GUIDES.map((g) => `- [${g.title}](${homepage}guides/${g.slug}/)`).join("\n")}
`;

const formatThrowsEntry = (entry) => {
  if (typeof entry === "string") return entry;
  if (entry && typeof entry === "object") {
    const head = entry.code ? `${entry.kind ?? "Error"} (\`${entry.code}\`)` : (entry.kind ?? "Error");
    return entry.when ? `${head}: ${entry.when}` : head;
  }
  return String(entry);
};

const llmsFullSections = GROUPS.map((group) => {
  const fnBlocks = group.fns.map((fn) => {
    const lines = [
      `### \`${fn.name}\``,
      `- **Signature:** \`${fn.sig.replace(/\n/g, " | ")}\``,
      `- **Summary:** ${fn.desc}`,
    ];
    if (fn.params?.length) {
      lines.push(`- **Parameters:** ${fn.params.map((p) => `\`${p.name}: ${p.type}\`${p.def !== undefined ? ` (default: ${p.def})` : ""} — ${p.desc}`).join("; ")}`);
    }
    if (fn.returns) lines.push(`- **Returns:** ${fn.returns}`);
    if (fn.throws) {
      const list = Array.isArray(fn.throws) ? fn.throws.map(formatThrowsEntry) : [formatThrowsEntry(fn.throws)];
      if (list.length > 0) lines.push(`- **Throws:** ${list.join("; ")}`);
    }
    if (fn.ex) {
      lines.push("```ts", fn.ex.trim(), "```");
    }
    return lines.join("\n");
  });
  const header = group.note ? `## ${group.title}\n\n> ${group.note}` : `## ${group.title}`;
  return `${header}\n\n${fnBlocks.join("\n\n")}`.trim();
});
const llmsFullTxt = `# ${branding.displayName} (${name} v${version}) — Full API Reference

> Complete machine-readable API reference (${apiCount} functions) for ${name}@${version}. For a concise routing guide and recipes, see ${homepage}llms.txt.
> Created & owned by ${owner.name} (${owner.handle}) — GitHub: ${owner.github} · LinkedIn: ${owner.linkedin} · Facebook: ${owner.facebook} · Email: ${owner.email}

${llmsFullSections.join("\n\n---\n\n")}
`;

await writeFile(new URL("../docs/llms.txt", import.meta.url), llmsTxt);
await writeFile(new URL("../llms.txt", import.meta.url), llmsTxt);
await writeFile(new URL("../docs/llms-full.txt", import.meta.url), llmsFullTxt);

let app = await read("../docs/assets/app.js");
const installCommands = `{ npm: "npm install ${name}", pnpm: "pnpm add ${name}", yarn: "yarn add ${name}", bun: "bun add ${name}", deno: "deno add jsr:${name}" }`;
app = replaceOne(app, /const installCommands = \{[^\n]+\};/, `const installCommands = ${installCommands};`, "playground install commands");
app = replaceOne(app, /await import\("\.\/[^"/]+\.mjs"\)/, `await import("./${bundleName}")`, "playground bundle import");
await writeFile(new URL("../docs/assets/app.js", import.meta.url), app);

const robots = replaceOne(await read("../docs/robots.txt"), /^Sitemap: .*$/m, `Sitemap: ${homepage}sitemap.xml`, "robots sitemap");
await writeFile(new URL("../docs/robots.txt", import.meta.url), robots);

for (const guide of SEO_GUIDES) {
  const guideDir = new URL(`../docs/guides/${guide.slug}/`, import.meta.url);
  await mkdir(guideDir, { recursive: true });
  await writeFile(
    new URL("index.html", guideDir),
    renderGuidePage(guide, { name, version, homepage, repository, branding, measurement, owner, releaseDate }),
  );
}

const sitemapUrls = [
  homepage,
  `${homepage}llms.txt`,
  `${homepage}llms-full.txt`,
  ...SEO_GUIDES.map((guide) => `${homepage}guides/${guide.slug}/`),
];
const sitemap = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${sitemapUrls.map((loc) => `  <url>\n    <loc>${loc}</loc>\n    <lastmod>${releaseDate}</lastmod>\n  </url>`).join("\n")}\n</urlset>\n`;
await writeFile(new URL("../docs/sitemap.xml", import.meta.url), sitemap);

await mkdir(new URL("../docs/assets/", import.meta.url), { recursive: true });
await copyFile(new URL("../dist/index.mjs", import.meta.url), target);
console.log(`Synced ${name}@${version} metadata, ${SEO_GUIDES.length} SEO guides, llms.txt/llms-full.txt, sitemap.xml and dist/index.mjs to docs/assets/${bundleName}`);
