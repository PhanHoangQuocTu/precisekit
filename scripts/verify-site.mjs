import { plainText } from "./docs-text.mjs";
import { SEO_GUIDES } from "./seo-guides.mjs";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile, stat } from "node:fs/promises";
import { GROUPS } from "../docs/api-data.js";
import { PLAYGROUND_ASYNC_FUNCTIONS, PLAYGROUND_FUNCTIONS, runPlayground, runPlaygroundAsync } from "../docs/assets/playground-parser.js";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");
const metadata = JSON.parse(await read("../package.json"));
const { name, version, homepage: url, branding } = metadata;
const escapeHtml = value => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const npm = `https://www.npmjs.com/package/${name}`;
const github = metadata.repository.url.replace(/^git\+/, "").replace(/\.git$/, "");
const bundleName = `${name.split("/").at(-1)}.mjs`;
const [site, robots, sitemap, script, guideScript, style, bundle, built, parser] = await Promise.all([
  read("../docs/index.html"),
  read("../docs/robots.txt"),
  read("../docs/sitemap.xml"),
  read("../docs/assets/app.js"),
  read("../docs/assets/guide.js"),
  read("../docs/assets/style.css"),
  read(`../docs/assets/${bundleName}`),
  read("../dist/index.mjs"),
  read("../docs/assets/playground-parser.js"),
]);
for (const value of [
  '<html lang="en">',
  '<meta name="description"',
  `<link rel="canonical" href="${url}">`,
  'name="robots" content="index,follow"',
  'application/ld+json',
  'id="install"',
  'id="quick-start"',
  'id="features"',
  'id="playground"',
  'id="api"',
  'id="examples"',
  'id="migration"',
  'id="releases"',
  'id="faq"',
  'type="module" src="assets/app.js"',
  'href="assets/style.css"',
  npm,
  github,
]) assert.ok(site.includes(value), `site is missing ${value}`);

assert.equal(bundle, built, `docs/assets/${bundleName} is stale: run npm run build && npm run docs:sync`);
assert.ok(site.includes(`<title>${escapeHtml(branding.seoTitle)}</title>`), "title must match manifest branding");
for (const [attribute, key, value] of [
  ["name", "description", branding.seoDescription], ["property", "og:title", branding.seoTitle],
  ["property", "og:description", branding.seoDescription], ["name", "twitter:description", branding.seoDescription],
]) {
  assert.equal([...site.matchAll(new RegExp(`<meta ${attribute}="${key}" content="[^"]+">`, "g"))].length, 1, `${key} must occur exactly once`);
  assert.ok(site.includes(`<meta ${attribute}="${key}" content="${escapeHtml(value)}">`), `${key} must match manifest branding`);
}
assert.ok(site.includes(`<meta property="og:site_name" content="${escapeHtml(branding.displayName)}">`), "Open Graph site name must match manifest branding");
assert.ok(site.includes(`<meta property="og:url" content="${url}">`), "Open Graph URL must match package metadata");
assert.ok(site.includes(`<meta name="twitter:title" content="${escapeHtml(branding.seoTitle)}">`), "Twitter title must match manifest branding");
const socialImage = `${url}assets/og-image.png`;
for (const tag of [
  `<meta property="og:image" content="${socialImage}">`, `<meta name="twitter:image" content="${socialImage}">`, '<meta name="twitter:card" content="summary_large_image">',
  '<meta property="og:locale" content="en_US">', '<meta property="og:image:width" content="1200">', '<meta property="og:image:height" content="630">',
]) assert.equal(site.split(tag).length, 2, `${tag} must occur exactly once`);
assert.ok(/<meta property="og:image:alt" content="[^"]+">/.test(site) && /<meta name="twitter:image:alt" content="[^"]+">/.test(site), "social image alt text is required");
const png = await readFile(new URL("../docs/assets/og-image.png", import.meta.url));
assert.equal(png.subarray(1, 4).toString(), "PNG", "social image must be a PNG file");
assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], "social image must be 1200x630");
assert.ok(site.includes(`<code id="install-cmd">npm install ${name}</code>`), "install command must use the current package name");
assert.ok(site.includes(`data-copy-text="npm install ${name}"`), "copied install command must use the current package name");
for (const [, packageSpecifier] of site.matchAll(/(?:from\s+|require\()\s*["'](@[^"']+)["']/g)) {
  assert.equal(packageSpecifier, name, `code example imports stale package ${packageSpecifier}`);
}
for (const [, packageSpecifier] of site.matchAll(/\b(?:npm install|pnpm add|yarn add|bun add)\s+(@[^\s<"']+)/g)) {
  assert.equal(packageSpecifier, name, `install example uses stale package ${packageSpecifier}`);
}
assert.ok(site.includes("Migrate from @fatdevcon/utilities"), "site must identify the old package in its migration guide");
assert.ok(site.includes("npm uninstall @fatdevcon/utilities"), "site must explain how to remove the old package");
assert.ok(site.includes(`Version ${version}`), "footer must show the current version");
assert.ok(site.includes(`"softwareVersion":"${version}"`), "structured data must carry the current version");
assert.ok(site.includes(`Release ${version}`), "release section must describe the current version");
const marker = key => {
  const start = `<!-- package-metadata:${key} -->`;
  const end = `<!-- /package-metadata:${key} -->`;
  assert.equal(site.split(start).length, 2, `unique ${key} marker required`);
  assert.equal(site.split(end).length, 2, `unique ${key} end marker required`);
  return site.slice(site.indexOf(start) + start.length, site.indexOf(end));
};
assert.equal(marker("footer-version"), `Version ${version}`, "footer must show the current version");
assert.equal(marker("release-title"), `Release ${version}`, "release heading must show the current version");
for (const [key, value] of [["hero-name", branding.displayName], ["tagline", branding.tagline], ["description", metadata.description]]) {
  assert.equal(marker(key), escapeHtml(value), `visible ${key} must match manifest`);
}
const readme = await read("../README.md");
for (const [key, value] of [["display-name", branding.displayName], ["tagline", branding.tagline], ["description", metadata.description]]) {
  assert.ok(readme.includes(`<!-- package-metadata:${key} -->${escapeHtml(value)}<!-- /package-metadata:${key} -->`), `README ${key} must match manifest`);
}
const repositoryMetadata = JSON.parse(await read("../.github/repository-metadata.json"));
assert.equal(repositoryMetadata.description, metadata.description);
assert.equal(repositoryMetadata.homepage, url);
assert.equal(repositoryMetadata.name, name.split("/").at(-1));
const lock = JSON.parse(await read("../package-lock.json"));
for (const entry of [lock, lock.packages[""]]) {
  assert.equal(entry.name, name);
  assert.equal(entry.version, version);
  assert.equal(Object.keys(entry.dependencies ?? {}).length, 0, "lockfile must preserve zero runtime dependencies");
}
const measurement = JSON.parse(await read("../docs/bundle-data.json"));
assert.equal(measurement.name, name);
assert.equal(measurement.version, version);
assert.equal(measurement.entry, "dist/index.mjs", "measurement must use a portable artifact identifier");
assert.equal(measurement.esmSha256, createHash("sha256").update(built).digest("hex"), "measurements must describe the current built ESM");
assert.ok(marker("bundle-note").includes(`${(measurement.consumers.full.gzip / 1000).toFixed(1)} kB gzip`));

// Bundle comparison: historical rows come from docs/bundle-history.json, the current row from docs/bundle-data.json,
// and every bar uses one scale (the largest gzip size is the full-width bar).
const kb = bytes => `${(bytes / 1000).toFixed(1)} kB`;
const history = JSON.parse(await read("../docs/bundle-history.json"));
assert.equal(history.schemaVersion, 1, "bundle history schema must be 1");
const full = measurement.consumers.full;
const expectedRows = [
  ...history.entries.filter(entry => entry.version !== version).map(entry => ({ state: "historical", version: entry.version, gzip: entry.gzip, minified: entry.minified, brotli: entry.brotli })),
  { state: "current", version, gzip: full.gzip, minified: full.raw, brotli: full.brotli },
];
assert.ok(history.entries.every(entry => entry.kind === "historical"), "bundle history may only contain historical entries");
const renderedRows = [...(marker("bundle-history") + marker("bundle-current")).matchAll(/<li class="size-row is-(historical|current)" data-version="([^"]+)">([\s\S]*?)<\/li>/g)].map(([, state, rowVersion, body]) => ({
  state, version: rowVersion,
  gzip: /<b class="size-gzip">([\d.]+ kB)<small>gzip<\/small><\/b>/.exec(body)?.[1],
  width: Number(/<rect class="size-fill" width="(\d+)"/.exec(body)?.[1]),
  label: /role="img" aria-label="([^"]+)"/.exec(body)?.[1],
  sub: /<p class="size-sub">([\s\S]*?)<\/p>/.exec(body)?.[1] ?? "",
}));
assert.equal(renderedRows.length, expectedRows.length, "size chart must show every historical row plus the current release");
assert.equal(renderedRows.filter(row => row.state === "current").length, 1, "size chart must have exactly one current row");
assert.equal(marker("bundle-history").includes('is-current'), false, "historical marker must not contain the current row");
const scaleMax = Math.max(...expectedRows.map(row => row.gzip));
expectedRows.forEach((expected, index) => {
  const row = renderedRows[index];
  assert.equal(row.version, expected.version, "size chart rows must be chronological with the current release last");
  assert.equal(row.state, expected.state, `${expected.version} must be rendered as ${expected.state}`);
  assert.equal(row.gzip, kb(expected.gzip), `${expected.version} gzip figure must match its source`);
  assert.equal(row.width, Math.round(expected.gzip / scaleMax * 1000), `${expected.version} bar must use the shared scale`);
  assert.ok(row.label?.startsWith(`${expected.version}, ${expected.state}: ${kb(expected.gzip)} gzip`), `${expected.version} bar needs a text alternative`);
  assert.ok(row.sub.includes(`${kb(expected.minified)} minified`), `${expected.version} minified figure must match its source`);
  assert.ok(row.sub.includes(expected.brotli === null ? "Brotli not measured" : `${kb(expected.brotli)} Brotli`), `${expected.version} Brotli figure must match its source`);
  assert.ok(marker("bundle-methods").includes(`<dt>${expected.version}, ${expected.state}</dt>`), `${expected.version} needs a measurement note`);
});
assert.ok(renderedRows.some(row => row.width === 1000), "the largest bar must span the full scale");
assert.ok(site.includes("Historical fixture") && site.includes("Current measurement"), "size chart legend must separate historical fixtures from the current measurement");
const consumerKeys = {
  Money: "money", "Locale parsing": "locale", Security: "security", "Business calendar": "businessCalendar",
  Normalization: "normalization", Concurrency: "concurrency",
  compactNullish: "compactNullish", hasByPath: "hasByPath", pickBy: "pickBy", omitBy: "omitBy",
  deleteByPath: "deleteByPath", diffObjects: "diffObjects",
  dedupeAsync: "dedupeAsync", createRateLimiter: "createRateLimiter",
  createCircuitBreaker: "createCircuitBreaker", withFallback: "withFallback",
  createTokenBucket: "createTokenBucket",
  sanitizeFilename: "sanitizeFilename", escapeCsvCell: "escapeCsvCell",
  parseCsv: "parseCsv", stringifyCsv: "stringifyCsv",
  generateUuidV7: "generateUuidV7", generateUlid: "generateUlid",
  verifyJwtHs256: "verifyJwtHs256", encodeHex: "encodeHex",
  createMoneyHelper: "createMoneyHelper", parseTokenUnits: "parseTokenUnits",
  formatTokenUnits: "formatTokenUnits", netPresentValue: "netPresentValue",
  amortizeLoan: "amortizeLoan", nextCronDate: "nextCronDate",
  serializeError: "serializeError",
  chunk: "chunk", groupBy: "groupBy", unique: "unique",
  camelCase: "camelCase", deepClone: "deepClone", deepEqual: "deepEqual",
};
const subpathKeys = ["runtime", "validator", "errors", "crypto", "object", "text", "timezone", "security", "async", "date", "normalization", "array", "locale", "money", "math", "formatter"];
const consumerRows = [...marker("bundle-consumers").matchAll(/<tr><th scope="row">([\s\S]*?)<\/th><td>([^<]+)<\/td><td>([^<]+)<\/td><\/tr>/g)];
assert.ok(consumerRows.length > 0, "named-import sizes must be rendered");
for (const [, label, gzip, brotli] of consumerRows) {
  const plainLabel = label.replace(/<\/?code>/g, "");
  const subpathPrefix = `${name}/`;
  const sizes = plainLabel.startsWith(subpathPrefix)
    ? measurement.subpaths?.[plainLabel.slice(subpathPrefix.length)]
    : measurement.consumers[consumerKeys[plainLabel]];
  assert.ok(sizes, `unknown named-import row ${label}`);
  assert.deepEqual([gzip, brotli], [kb(sizes.gzip), kb(sizes.brotli)], `${label} sizes must match the measurement`);
}
const expectedConsumerCount = Object.keys(consumerKeys).filter(label => measurement.consumers[consumerKeys[label]]).length
  + subpathKeys.filter(key => measurement.subpaths?.[key]).length;
assert.equal(consumerRows.length, expectedConsumerCount, "every measured named import and subpath must be listed");
const count = GROUPS.reduce((sum, group) => sum + group.fns.length, 0);
assert.ok(site.includes(`<span id="api-count">${count}</span>`), "static API count must match documentation inventory");
assert.ok(site.includes(`placeholder="Search ${count} functions…"`), "search input placeholder must match documentation inventory");
const changelog = await read("../CHANGELOG.md");
for (const section of changelog.split(/^## /m).slice(1)) {
  const [headingLine = "", ...bodyLines] = section.split("\n");
  const heading = headingLine.trim();
  if (!/^\d+\.\d+\.\d+$/.test(heading)) continue;
  const firstProse = bodyLines.find((line) => line.trim().length > 0 && !line.startsWith("#")) ?? "";
  assert.doesNotMatch(
    firstProse,
    /^\s*(?:Patch candidate|Pending release|Unreleased)\b/i,
    `CHANGELOG.md section "${heading}" must not use stale candidate/unreleased wording: "${firstProse}"`,
  );
}
const release = changelog.split(/^## /m).find(entry => entry.split("\n")[0].trim() === version);
assert.ok(release, "current changelog section required");
const releaseItems = release.split("\n").filter(line => line.startsWith("- ")).map(line => {
  const escaped = line.slice(2).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/`([^`]+)`/g, "<code>$1</code>");
  return `<li>${escaped}</li>`;
});
assert.equal(marker("release-summary"), `<ul>${releaseItems.join("")}</ul>`, "release summary must exactly match the current changelog entry");

const structuredData = [...site.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(([, json]) => JSON.parse(json));
const software = structuredData.find((entry) => entry["@type"] === "SoftwareSourceCode");
assert.ok(software, "site must include SoftwareSourceCode structured data");
assert.equal(software.name, branding.displayName);
assert.equal(software.alternateName, name);
assert.equal(software.description, metadata.description);
assert.equal(software.softwareVersion, version);
assert.equal(software.codeRepository, github);
assert.equal(software.url, url);
assert.equal(software.downloadUrl, npm);
assert.equal(software.author?.["@type"], "Person", "SoftwareSourceCode must declare a Person author");
assert.equal(software.author?.["@id"], `${metadata.author?.url}#person`, "SoftwareSourceCode author must carry a stable @id");
assert.equal(software.creator?.["@id"], `${metadata.author?.url}#person`, "SoftwareSourceCode creator must carry a stable @id");
assert.equal(software.author?.name, metadata.author?.name, "SoftwareSourceCode author name must match package.json");
assert.equal(software.author?.email, `mailto:${metadata.author?.email}`, "SoftwareSourceCode author email must match package.json");
assert.equal(typeof software.author?.jobTitle, "string", "SoftwareSourceCode author should declare jobTitle");
assert.ok(Array.isArray(software.author?.knowsAbout) && software.author.knowsAbout.length >= 3, "SoftwareSourceCode author should declare knowsAbout");
const expectedOwnerProfiles = [
  metadata.author?.url,
  "https://www.linkedin.com/in/phanhoangquoctu/",
  "https://www.facebook.com/phanhoangquoctu",
];
assert.deepEqual(software.author?.sameAs, expectedOwnerProfiles, "SoftwareSourceCode author sameAs must match official profiles");
const websiteLd = structuredData.find((entry) => entry["@type"] === "WebSite");
assert.ok(websiteLd, "site must include WebSite structured data");
assert.equal(websiteLd.name, branding.displayName, "WebSite name must match displayName");
assert.equal(websiteLd.url, url, "WebSite url must match homepage");
assert.equal(websiteLd.author?.["@id"], `${metadata.author?.url}#person`, "WebSite author @id must match owner entity");

const faqSection = site.match(/<section class="block" id="faq">[\s\S]*?<\/section>/)?.[0] ?? "";
const visibleFaq = [...faqSection.matchAll(/<details>\s*<summary>([\s\S]*?)<\/summary>\s*<p>([\s\S]*?)<\/p>\s*<\/details>/g)].map(([, question, answer]) => ({
  "@type": "Question", name: plainText(question), acceptedAnswer: { "@type": "Answer", text: plainText(answer) },
}));
assert.ok(visibleFaq.length > 0);
assert.equal(visibleFaq.length, [...faqSection.matchAll(/<details\b/g)].length, "every visible FAQ must be verified");
assert.deepEqual(structuredData.find(entry => entry["@type"] === "FAQPage")?.mainEntity, visibleFaq, "FAQ JSON-LD must match every visible answer exactly");
assert.ok(/^import |await import\(/m.test(script), "app.js must be an ES module");
for (const [manager, command] of Object.entries({ npm: "npm install", pnpm: "pnpm add", yarn: "yarn add", bun: "bun add" })) {
  assert.ok(script.includes(`${manager}: "${command} ${name}"`), `${manager} install command must match package metadata`);
}
assert.ok(script.includes(`deno: "deno add jsr:${name}"`), "deno install command must match JSR specifier");
assert.ok(script.includes(`await import("./${bundleName}")`), "playground import must match the package-derived bundle name");
// Dark mode is declared once with light-dark() under color-scheme: light dark, with data-theme overrides.
assert.ok(/:focus-visible/.test(style) && /prefers-reduced-motion/.test(style), "styles must keep focus and motion handling");
assert.ok(/color-scheme:\s*light dark/.test(style) && /light-dark\(/.test(style) && /\[data-theme="dark"\]/.test(style) && /\[data-theme="light"\]/.test(style), "styles must keep OS and explicit light/dark theme handling");
assert.ok(!/@import|url\(\s*["']?https?:|@font-face/.test(style), "styles must not load external fonts or resources");
assert.ok(!/\sstyle="/.test(site), "page markup must not use inline style attributes");
assert.ok(/<meta name="color-scheme" content="light dark">/.test(site), "page must declare both color schemes");
assert.equal([...site.matchAll(/<meta name="theme-color" media="\(prefers-color-scheme: (?:light|dark)\)" content="#[0-9a-f]{6}">/g)].length, 2, "light and dark theme-color are required");
const headBeforeStyles = site.slice(0, site.indexOf('<link rel="stylesheet"'));
assert.ok(/<script>try\{var t=localStorage\.getItem\("fdc-theme"\);[^<]*\}catch\(e\)\{\}<\/script>/.test(headBeforeStyles), "saved theme must be applied before the stylesheet to avoid a flash");
assert.ok(/class="skip" href="#content"/.test(site) && /<main id="content"/.test(site), "skip link and main landmark are required");
assert.doesNotMatch(`${script}\n${guideScript}\n${parser}`, /\b(?:eval|new\s+Function)\b/, "documentation must not dynamically execute editable source text");

const playgroundApi = await import("../dist/index.mjs");
const missingPlaygroundFns = [...PLAYGROUND_FUNCTIONS, ...PLAYGROUND_ASYNC_FUNCTIONS].filter((fnName) => typeof playgroundApi[fnName] !== "function");
assert.deepEqual(missingPlaygroundFns, [], `PLAYGROUND_FUNCTIONS contains non-existent exports: ${missingPlaygroundFns.join(", ")}`);
assert.deepEqual(runPlayground('summary(0.1, 0.2)', playgroundApi), [{ kind: "ok", value: 0.3 }]);
assert.match(runPlayground('summary(0.1, 0.2) + 1', playgroundApi)[0].text, /Unexpected input/);
assert.match(runPlayground('constructor()', playgroundApi)[0].text, /not available/);
assert.match(runPlayground('safeToString({ __proto__: "x" })', playgroundApi)[0].text, /not allowed/);
// Verify async Web Crypto playground presets execute cleanly via runPlaygroundAsync.
const asyncPresetOutcomes = await runPlaygroundAsync(
  'sha256("PreciseKit")\nhmacSha256("whsec_live", "order_123")\nverifyHmacSha256("whsec_live", "order_123", hmacSha256("whsec_live", "order_123"))',
  playgroundApi,
);
assert.equal(asyncPresetOutcomes.length, 3);
assert.equal(asyncPresetOutcomes[0].kind, "ok");
assert.equal(asyncPresetOutcomes[1].kind, "ok");
assert.deepEqual(asyncPresetOutcomes[2], { kind: "ok", value: true });
const demoKey = '"demo-only-key-demo-only-key-demo-"';
const [jwtOutcome] = await runPlaygroundAsync(
  `verifyJwtHs256(signJwtHs256({ sub: "user_1" }, ${demoKey}, { now: 1000, expiresInSec: 60 }), ${demoKey}, { now: 1001 })`,
  playgroundApi,
);
assert.equal(jwtOutcome.value?.valid, true, "the JWT playground preset must verify its own token");
assert.match(script, /DISPOSABLE DEMO KEY/, "the JWT playground preset must warn about real secrets");
// Verify v1.2.0 Cookbook playground presets execute cleanly without parse or runtime errors.
for (const snippet of [
  'percentToRate("8.25")',
  'rateToPercent(0.29)',
  'addBusinessDays(toCalendarDateInTimeZone("2026-12-24T17:30:00Z", "Asia/Ho_Chi_Minh"), 2, { holidays: ["2026-12-25"] })',
  'formatCsvRow(["=SUM(A1:A9)", "Alice, Bob", -42.5])',
  'utcToZonedParts("2026-01-15T17:30:00.250Z", "UTC")',
  'generateUuidV7({ timestamp: 1700000000000 })',
  'encodeBase64Url("PreciseKit v1.3")',
  'basisPointsToRate(50)',
  'percentageChange(100, 125)',
  'amortizeLoan("100.00", "0", 3, { currency: "USD" })',
  'isValidLuhn("79927398713")',
  'parseCsv("name,amount\\nAlice,10.50", { headers: true })',
  'formatIsoDuration(parseIsoDuration("P1DT2H30M"))',
  'extractUlidTimestamp("01ARZ3NDEKTSV4RRFFQ69G5FAV")',
  'encodeBase58("Hello World!")',
  'parseTokenUnits("1.5", 18)',
  'internalRateOfReturn(["-1000", "600", "600"])',
  'nextCronDate("30 2 * * *", { from: 1772946000000, timeZone: "America/New_York" })',
  'stringifyCsv([{ name: "Alice", note: "=1+1" }])',
]) {
  const outcomes = runPlayground(snippet, playgroundApi);
  assert.equal(outcomes.length, 1, `playground preset line must return 1 outcome: ${snippet}`);
  assert.equal(outcomes[0].kind, "ok", `playground preset failed for ${snippet}: ${outcomes[0].text ?? ""}`);
}
// Verify jsr.json stays synchronized with package.json version, all 16 curated subpaths, and @module JSDoc.
const jsr = JSON.parse(await read("../jsr.json"));
assert.equal(jsr.name, name, "jsr.json name must match package.json");
assert.equal(jsr.version, version, "jsr.json version must match package.json");
for (const sub of subpathKeys) {
  assert.ok(jsr.exports?.[`./${sub}`], `jsr.json missing export ./${sub}`);
}
for (const [expKey, relFile] of Object.entries(jsr.exports ?? {})) {
  const entrySource = await read(`../${String(relFile).replace(/^\.\//, "")}`);
  assert.match(entrySource.trimStart(), /^\/\*\*[\s\S]*?@module\b[\s\S]*?\*\//, `JSR entrypoint ${expKey} (${relFile}) must start with a @module JSDoc block`);
}

// Every internal anchor in the static page must exist, either in the page or as a documented function.
const ids = new Set([...site.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
const fnNames = new Set(GROUPS.flatMap((group) => group.fns.map((fn) => fn.name)));
const groupIds = new Set(GROUPS.map((group) => group.id));
for (const [, target] of site.matchAll(/href="#([^"]+)"/g)) {
  assert.ok(ids.has(target) || fnNames.has(target) || groupIds.has(target), `broken anchor #${target}`);
}
assert.ok(/<nav class="nav"[\s\S]*?href="#releases"/.test(site), "primary Releases link must retain the local deep link");
for (const [, target] of site.matchAll(/(?:href|src)="([^"#]+)"/g)) {
  if (/^(?:https?:|mailto:|data:)/.test(target)) continue;
  const localPath = target.split("#")[0];
  const resolvedPath = localPath.endsWith("/") ? `${localPath}index.html` : localPath;
  assert.ok((await stat(new URL(`../docs/${resolvedPath}`, import.meta.url))).isFile(), `missing local asset ${target}`);
}
for (const [path, content] of [["README.md", readme], ["docs/api-data.js", await read("../docs/api-data.js")], ["docs/v050-api.js", await read("../docs/v050-api.js")], ["docs/index.html", site]]) {
  assert.doesNotMatch(content, /Every example (?:is executed|outcome is checked)|well under 0\.2 s|Nothing else to audit|results stay identical|Bun 1\.1\.34\+/, `${path} must not make unverified claims`);
  assert.doesNotMatch(content, /https:\/\/[^\s"'<>]*\/(?:fatdevcon-utilities|utilities)(?:\/|#|\b)/, `${path} must not link to the old repository`);
}

assert.match(robots, /User-agent: \*/);
assert.match(robots, new RegExp(`Sitemap: ${url}sitemap\\.xml`));
assert.match(sitemap, new RegExp(`<loc>${url}</loc>`));
assert.match(sitemap, new RegExp(`<loc>${url}llms\\.txt</loc>`));
assert.match(sitemap, new RegExp(`<loc>${url}llms-full\\.txt</loc>`));
const releaseDate = metadata.releaseDate;
assert.match(releaseDate ?? "", /^\d{4}-\d{2}-\d{2}$/, "package.json must declare a YYYY-MM-DD releaseDate");
assert.ok(sitemap.includes(`<lastmod>${releaseDate}</lastmod>`), "sitemap.xml must carry deterministic lastmod matching package.json releaseDate");
for (const guide of SEO_GUIDES) {
  assert.match(sitemap, new RegExp(`<loc>${url}guides/${guide.slug}/</loc>`), `sitemap missing guide ${guide.slug}`);
  const guideHtml = await read(`../docs/guides/${guide.slug}/index.html`);
  assert.ok(guideHtml.includes(`<link rel="canonical" href="${url}guides/${guide.slug}/">`), `guide ${guide.slug} canonical mismatch`);
  assert.ok(guideHtml.includes(`Version ${version}`), `guide ${guide.slug} version mismatch`);
  assert.ok(!/\sstyle="/.test(guideHtml), `guide ${guide.slug} must not use inline style attributes`);
  assert.equal(guideHtml.includes("[object Object]"), false, `guide ${guide.slug} contains unformatted object`);
  assert.equal(/\{\{[^}]+\}\}/.test(guideHtml), false, `guide ${guide.slug} contains unresolved template token`);
  assert.equal(/\b15 (?:tiny |curated )?(?:domain )?subpaths\b|~5 kB Brotli|~2\.4 kB Brotli|0\.3–7\.3 kB|74 bits of CSPRNG entropy/.test(guideHtml), false, `guide ${guide.slug} contains stale hardcoded metric`);
  const guideLd = [...guideHtml.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(([, j]) => JSON.parse(j));
  const techArticle = guideLd.find((entry) => entry["@type"] === "TechArticle");
  assert.ok(techArticle, `guide ${guide.slug} needs TechArticle JSON-LD`);
  assert.equal(techArticle.author?.["@id"], `${metadata.author?.url}#person`, `guide ${guide.slug} author @id mismatch`);
  assert.equal(techArticle.author?.name, metadata.author?.name, `guide ${guide.slug} author name mismatch`);
  assert.equal(techArticle.dateModified, releaseDate, `guide ${guide.slug} dateModified must match releaseDate`);
  assert.deepEqual(techArticle.author?.sameAs, expectedOwnerProfiles, `guide ${guide.slug} author sameAs mismatch`);
  const breadcrumb = guideLd.find((entry) => entry["@type"] === "BreadcrumbList");
  assert.ok(breadcrumb && Array.isArray(breadcrumb.itemListElement) && breadcrumb.itemListElement.length === 3, `guide ${guide.slug} needs 3-level BreadcrumbList JSON-LD`);
  assert.ok(guideHtml.includes('<nav aria-label="Project links">'), `guide ${guide.slug} footer must use semantic nav`);
  assert.ok(guideHtml.includes('id="theme"') && guideHtml.includes('src="../../assets/guide.js"') && guideHtml.includes('class="copy"'), `guide ${guide.slug} must include theme toggle, copy buttons and guide.js`);
  assert.ok(guideHtml.includes('<meta property="article:author" content="https://www.facebook.com/phanhoangquoctu">'), `guide ${guide.slug} missing article:author meta`);
  assert.ok(guideLd.some((entry) => entry["@type"] === "FAQPage"), `guide ${guide.slug} needs FAQPage JSON-LD`);
}

// Verify llms.txt (both root package copy and docs copy), docs/llms-full.txt, and context7.json
const [rootLlms, docsLlms, docsLlmsFull, context7Raw] = await Promise.all([
  read("../llms.txt"),
  read("../docs/llms.txt"),
  read("../docs/llms-full.txt"),
  read("../context7.json"),
]);
assert.equal(rootLlms, docsLlms, "root llms.txt must stay identical to docs/llms.txt (run npm run docs:sync)");
const llmsLines = new Set(docsLlms.split("\n"));
assert.ok(docsLlms.includes(`(${name} v${version})`), "llms.txt must carry the current package version");
assert.ok(llmsLines.has(`- **Owner / Author:** ${metadata.author.name} (\`PhanHoangQuocTu\`)`), "llms.txt must declare owner name");
assert.ok(llmsLines.has(`- **Email:** ${metadata.author.email}`), "llms.txt must declare owner email");
assert.ok(llmsLines.has(`- **GitHub:** ${expectedOwnerProfiles[0]}`), "llms.txt must declare GitHub profile");
assert.ok(llmsLines.has(`- **LinkedIn:** ${expectedOwnerProfiles[1]}`), "llms.txt must declare LinkedIn profile");
assert.ok(llmsLines.has(`- **Facebook:** ${expectedOwnerProfiles[2]}`), "llms.txt must declare Facebook profile");
for (const sub of subpathKeys) {
  assert.ok(docsLlms.includes(`\`${name}/${sub}\``), `llms.txt must list subpath ${name}/${sub}`);
}
assert.ok(docsLlmsFull.includes(`(${name} v${version})`), "docs/llms-full.txt must carry the current package version");
assert.ok(docsLlmsFull.includes(metadata.author.name) && docsLlmsFull.includes(metadata.author.email), "docs/llms-full.txt must include owner attribution");
assert.equal(docsLlms.includes("[object Object]"), false, "llms.txt must not contain unformatted objects");
assert.equal(docsLlmsFull.includes("[object Object]"), false, "docs/llms-full.txt must not contain unformatted objects");
for (const fnName of fnNames) {
  assert.ok(docsLlmsFull.includes(`### \`${fnName}\``), `docs/llms-full.txt is missing function ${fnName}`);
}
const context7 = JSON.parse(context7Raw);
assert.ok(typeof context7.projectTitle === "string" && context7.projectTitle.length > 0, "context7.json needs projectTitle");
assert.ok(Array.isArray(context7.rules) && context7.rules.length > 0, "context7.json needs rules");
assert.ok(Array.isArray(repositoryMetadata.topics) && repositoryMetadata.topics.length >= 15, "repository-metadata.json should carry curated GitHub topics");

// Policy-as-Code Zero-Stale-Info Lock: active templates, benchmark baseline, and every doc import snippet.
const [bugTemplate, benchBaselineRaw, apiSurfaceRaw] = await Promise.all([
  read("../.github/ISSUE_TEMPLATE/bug_report.yml"),
  read("../scripts/benchmark-baseline.json"),
  read("../api-surface.json"),
]);
assert.ok(bugTemplate.includes(`placeholder: "${version}"`), `.github/ISSUE_TEMPLATE/bug_report.yml version placeholder must match ${version}`);
const benchBaseline = JSON.parse(benchBaselineRaw);
assert.equal(benchBaseline.name, name, "scripts/benchmark-baseline.json name must match package.json");
assert.ok(
  typeof benchBaseline.version === "string" && /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(benchBaseline.version),
  `scripts/benchmark-baseline.json must record a valid SemVer baseline version, got ${String(benchBaseline.version)}`,
);
assert.ok(
  typeof benchBaseline.harnessVersion === "number" && benchBaseline.harnessVersion >= 2,
  "scripts/benchmark-baseline.json must use harnessVersion >= 2",
);
assert.ok(Array.isArray(benchBaseline.rows) && benchBaseline.rows.length > 0, "scripts/benchmark-baseline.json must contain measured rows");
// Hand-written subpath sizes in the README comparison table and badge must match the measured artifact.
const measuredSubpaths = JSON.parse(await read("../docs/bundle-data.json")).subpaths;
const kilobytes = bytes => (bytes / 1000).toFixed(1);
const readmeSizes = readme.split("\n").filter(line => line.startsWith("| ") && !line.includes("`#16`"))
  .flatMap(line => [...line.matchAll(/`(?:@fatdevcon\/precisekit)?\/([a-z]+)` \((\d+\.\d) kB/g)]);
assert.ok(readmeSizes.length >= 10, "README.md must state measured subpath sizes");
for (const [, subpath, size] of readmeSizes) {
  assert.equal(size, kilobytes(measuredSubpaths[subpath].brotli), `README.md states a stale size for ./${subpath}`);
}
const subpathBytes = Object.values(measuredSubpaths).map(entry => entry.brotli);
const sizeRange = [Math.min(...subpathBytes), Math.max(...subpathBytes)].map(kilobytes);
assert.ok(readme.includes(`Subpaths ${sizeRange.join(" to ")} kB Brotli`), "README.md size badge must match the measured range");
assert.ok(readme.includes(`16 domain subpaths (\`${sizeRange.join("–")} kB\` Brotli)`), "README.md intro bullet must match the measured subpath range");
assert.ok(readme.includes("[New in 1.4](#new-in-14)"), "README.md Contents must link to New in 1.4");
for (const workflowApi of ["verifyJwtHs256", "generateUlid", "nextCronDate", "parseTokenUnits", "internalRateOfReturn", "stringifyCsv"]) {
  assert.ok(readme.includes(`\`${workflowApi}\``), `README.md must list v1.4 API \`${workflowApi}\``);
}
assert.equal(/\{\{[^}]+\}\}|~5 kB Brotli|~2\.4 kB Brotli|0\.3–7\.3 kB|15 tiny domain subpaths/.test(site), false, "docs/index.html must not contain unresolved or stale guide metrics");
const apiSurface = JSON.parse(apiSurfaceRaw);
const rootSymbolSet = new Set([...Object.keys(apiSurface.rootExports), ...apiSurface.rootTypes]);
const docSources = [
  ["README.md", readme],
  ["llms.txt", rootLlms],
  ["docs/index.html", site],
  ["docs/migration-from-lodash.md", await read("../docs/migration-from-lodash.md")],
  ...(await Promise.all(
    SEO_GUIDES.map(async (guide) => [`docs/guides/${guide.slug}/index.html`, await read(`../docs/guides/${guide.slug}/index.html`)]),
  )),
];
for (const [docLabel, docContent] of docSources) {
  for (const match of docContent.matchAll(/import\s+\{([^}]+)\}\s+from\s+["']@fatdevcon\/precisekit(?:\/([a-z]+))?["']/g)) {
    const sub = match[2];
    const allowed = sub
      ? new Set([...Object.keys(apiSurface.subpaths[sub] ?? {}), ...(apiSurface.subpathTypes[sub] ?? [])])
      : rootSymbolSet;
    for (const rawSpec of match[1].split(",")) {
      const symbol = rawSpec.replace(/\btype\s+/, "").replace(/\s+as\s+\S+/, "").trim();
      if (!symbol) continue;
      assert.ok(allowed.has(symbol), `${docLabel} imports unknown symbol "${symbol}" from ${sub ? `@fatdevcon/precisekit/${sub}` : "@fatdevcon/precisekit"}`);
    }
  }
}
console.log("Site markup, structured data, live-demo bundle, llms.txt, context7.json, doc imports, zero-stale locks and crawl directives verified.");
