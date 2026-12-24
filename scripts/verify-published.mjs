// After `npm publish`, npm may process a package for several minutes and answer 404 meanwhile.
// Wait until the public registry serves the exact release, then check its dist-tag and provenance.
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** "pending" while npm still processes the release, "published" once complete; throws when the live release is wrong. */
export function releaseState(metadata, version, distTag) {
  const release = metadata?.versions && Object.hasOwn(metadata.versions, version) ? metadata.versions[version] : undefined;
  if (!release || metadata["dist-tags"]?.[distTag] !== version) return "pending";
  if (!release.dist?.attestations?.provenance) throw new Error(`${version} is published without a provenance attestation.`);
  if (Object.keys(release.dependencies ?? {}).length > 0) throw new Error(`${version} is published with runtime dependencies.`);
  return "published";
}

export async function waitUntilPublished(name, version, distTag, { attempts = 40, delayMs = 15_000, fetchMetadata = fetch, sleep } = {}) {
  const pause = sleep ?? (ms => new Promise(done => setTimeout(done, ms)));
  let last = "not checked";
  for (let attempt = 1; attempt <= attempts; attempt++) {
    let metadata;
    try {
      const response = await fetchMetadata(`https://registry.npmjs.org/${encodeURIComponent(name)}`, {
        headers: { Accept: "application/json", "Cache-Control": "no-cache" },
        signal: AbortSignal.timeout(30_000),
        redirect: "error",
      });
      last = `HTTP ${response.status}`;
      if (response.status === 200) metadata = await response.json();
    } catch (error) {
      last = error.message; // a network problem is retried like a pending release
    }
    if (metadata && releaseState(metadata, version, distTag) === "published") return attempt;
    if (attempt < attempts) await pause(delayMs);
  }
  throw new Error(`${name}@${version} is not visible as "${distTag}" after ${attempts} checks (last: ${last}). `
    + "The publish step itself succeeded, so check the npm package page before doing anything else, and never publish this version again.");
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const { name, version } = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
    const distTag = process.env.DIST_TAG || (version.includes("-") ? "next" : "latest");
    const attempts = await waitUntilPublished(name, version, distTag);
    console.log(`${name}@${version} is live as "${distTag}" with provenance (check ${attempts}).`);
  } catch (error) {
    console.error(`Post-publish verification failed: ${error.message}`);
    process.exitCode = 1;
  }
}
