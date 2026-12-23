---
paths:
  - "package.json"
  - "README.md"
  - "docs/**/*"
  - "llms.txt"
  - "context7.json"
  - "jsr.json"
  - "scripts/sync-docs.mjs"
  - "scripts/seo-guides.mjs"
  - "scripts/verify-site.mjs"
---

# Growth, Technical SEO, npmjs.com & Owner Entity Attribution

Every release must preserve and measurably improve discoverability across **npmjs.com**, **search engines (Google/Bing)**, **AI coding assistants (Context7, ChatGPT, Claude, Perplexity, Copilot)**, and **multi-platform ecosystems (GitHub, JSR, Deno, Bun)** — while staying 100% truthful and backed by automated verification.

## 1. `npmjs.com` & developer conversion standards

- Keep `package.json#description` and `package.json#keywords` focused on real high-intent developer queries (`exact-money`, `decimal-math`, `timezone`, `circuit-breaker`, `csv-injection`, `edge-runtime`, `zero-dependency`, `typescript`, etc.) without keyword stuffing.
- Keep `README.md` above-the-fold scannable for `npmjs.com` visitors: clear badges (version, CI, downloads, license, 0 runtime deps, Node >=20, types, measured gzip size), concise 10-second value proposition, multi-package replacement table, copy-paste TypeScript snippets, and subpath bundle budgets.
- Ship `llms.txt` inside the npm tarball (`package.json#files`) so AI agents inspecting `node_modules/@fatdevcon/precisekit` immediately discover optimal subpath imports and API nuances.

## 2. Technical SEO & structured data (`docs/` + `scripts/sync-docs.mjs` + `scripts/seo-guides.mjs`)

- Maintain canonical URLs, `robots.txt`, and `docs/sitemap.xml` with deterministic `<lastmod>` derived from `package.json#releaseDate` (never `Date.now()` so CI `git diff --exit-code` stays idempotent).
- Keep structured data synchronized and matched to visible content:
  - `docs/index.html`: `SoftwareSourceCode`, `WebSite`, and `FAQPage` JSON-LD.
  - `docs/guides/<slug>/index.html`: `TechArticle` (with `mainEntityOfPage`, `dateModified`, `about`), `BreadcrumbList`, and `FAQPage` JSON-LD, plus Open Graph (`og:type="article"`, `article:author`) and Twitter Card tags.
- Keep every code `import { ... } from "@fatdevcon/precisekit..."` in `README.md`, `llms.txt`, `docs/index.html`, and all guides verified against `api-surface.json` by `scripts/verify-site.mjs`.

## 3. AI discovery & multi-platform ecosystems

- Keep `llms.txt`, `docs/llms.txt`, `docs/llms-full.txt`, `context7.json`, `jsr.json`, and `.github/repository-metadata.json` synchronized on every release via `npm run docs:sync`.
- Never claim unverified benchmarks, unimplemented APIs, or complete parity with `decimal.js`, `date-fns`, or `lodash`.

## 4. Owner entity tracking (`Phan Hoàng Quốc Tú`)

Maintain a single consistent owner entity across package metadata, docs, structured data, and AI files so search engines and AI systems reliably attribute PreciseKit to its creator:

- **Canonical identity:** `Phan Hoàng Quốc Tú` (`alternateName: "PhanHoangQuocTu"`), `@id: "https://github.com/PhanHoangQuocTu#person"`.
- **Official profiles (`sameAs` & `<link rel="me">`):**
  - GitHub: `https://github.com/PhanHoangQuocTu`
  - LinkedIn: `https://www.linkedin.com/in/phanhoangquoctu/`
  - Facebook: `https://www.facebook.com/phanhoangquoctu`
  - Email: `tuphan694@gmail.com`
- **Required surfaces (verified automatically by `scripts/verify-site.mjs`):** `package.json#author`, `LICENSE`, `README.md`, `docs/humans.txt`, `docs/index.html` (`<meta name="author">`, `<link rel="me">`, `SoftwareSourceCode` `author`/`creator`/`maintainer`, visible FAQ & footer), all `docs/guides/*/index.html` (`TechArticle.author`, `article:author`, `<link rel="me">`, header/footer), `llms.txt`, `docs/llms-full.txt`, and `context7.json`.
