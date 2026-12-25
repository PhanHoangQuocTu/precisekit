// Isolated GC-enabled memory profiler for PreciseKit (PK145-010).
// Runs each required workload in its own dedicated `--expose-gc` worker process so process-level
// peak RSS and heap high-water marks cannot contaminate subsequent workloads.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { REQUIRED_MEMORY_WORKLOADS, compare, summarize, validateMemoryReport } from "./benchmark-memory-contract.mjs";
import { createV140Operations } from "./benchmark-v140.mjs";

const SELF = fileURLToPath(import.meta.url);
const WORKER_TIMEOUT_MS = 60_000;
const CONCURRENCY = 2;

async function buildSingleFixture(api, id) {
  switch (id) {
    case "csv.parse.tinyAscii":
      return () => api.parseCsv("a,b\n1,2");
    case "csv.parse.largeAscii": {
      const text = "a".repeat(200_000);
      return () => api.parseCsv(text);
    }
    case "csv.parse.largeUnicode": {
      const text = "Tiếng Việt,東京,🚀,café\n".repeat(3000);
      return () => api.parseCsv(text);
    }
    case "csv.parse.manySmall": {
      const text = Array.from({ length: 10_000 }, (_, i) => `r${i},1234`).join("\n");
      return () => api.parseCsv(text);
    }
    case "csv.stringify.objects1000": {
      const rows = Array.from({ length: 1000 }, (_, i) => ({ id: i, name: `Nguyễn ${i}`, note: "=1+1", amt: "10.50" }));
      return () => api.stringifyCsv(rows);
    }
    case "csv.stringify.nearLimit": {
      const rows = Array.from({ length: 500 }, (_, i) => [`row_${i}`, "x".repeat(40)]);
      return () => api.stringifyCsv(rows, { maxBytes: 30_000 });
    }
    case "utf8.longAscii": {
      const text = "a".repeat(200_000);
      return () => api.parseCsv(text, { maxBytes: 200_000 });
    }
    case "array.chunk": {
      const arr = Array.from({ length: 1000 }, (_, i) => i);
      return () => api.chunk(arr, 25);
    }
    case "array.groupBy": {
      const arr = Array.from({ length: 1000 }, (_, i) => i);
      return () => api.groupBy(arr, (x) => x % 10);
    }
    case "array.unique": {
      const arr = Array.from({ length: 1000 }, (_, i) => i % 250);
      return () => api.unique(arr);
    }
    case "text.camelCase":
      return () => api.camelCase("HTTPServerResponse_hello_world_test");
    case "object.deepClone": {
      const nested = Array.from({ length: 100 }, (_, i) => ({ id: i, tags: ["a", "b"], meta: { ok: true, v: i } }));
      return () => api.deepClone(nested);
    }
    case "object.deepEqual": {
      const a = Array.from({ length: 100 }, (_, i) => ({ id: i, tags: ["a", "b"], meta: { ok: true, v: i } }));
      const b = api.deepClone(a);
      return () => api.deepEqual(a, b);
    }
    case "text.countWords.ja": {
      const ja = "日本語の文章解析精度確認".repeat(682);
      return () => api.countWords(ja);
    }
    case "text.countWords.th": {
      const th = "ภาษาไทยการตัดคำอัตโนมัติ".repeat(341);
      return () => api.countWords(th);
    }
    case "date.cron.fold": {
      const ops = await createV140Operations(api);
      return ops["date.cron.fold"];
    }
    case "money.parseMax": {
      const digits = "9".repeat(1024);
      return () => api.parseTokenUnits(digits, 0);
    }
    case "money.netPresentValue.13": {
      const ops = await createV140Operations(api);
      return ops["money.netPresentValue.13"];
    }
    case "async.cancel": {
      const items = Array.from({ length: 100 }, (_, i) => i);
      return async () => {
        const controller = new AbortController();
        const stream = api.mapAsyncIterable(items, (x) => x, { signal: controller.signal });
        await stream.next();
        controller.abort();
        await stream.return();
      };
    }
    default:
      throw new Error(`Unknown memory workload: ${id}`);
  }
}

let sink;
async function measureIsolated(fn) {
  for (let i = 0; i < 2; i++) sink = await fn();
  const samples = [];
  for (let i = 0; i < 5; i++) {
    global.gc();
    const before = process.memoryUsage();
    const start = performance.now();
    for (let j = 0; j < 3; j++) sink = await fn();
    const ms = performance.now() - start;
    const after = process.memoryUsage();
    global.gc();
    const postGc = process.memoryUsage();
    samples.push({
      ms,
      heapBefore: before.heapUsed,
      heapAfter: after.heapUsed,
      heapPostGc: postGc.heapUsed,
      heapDelta: after.heapUsed - before.heapUsed,
      retained: postGc.heapUsed - before.heapUsed,
      external: after.external,
      arrayBuffers: after.arrayBuffers,
      rss: after.rss,
      peakRss: process.resourceUsage().maxRSS * 1024,
    });
  }
  if (sink === undefined && samples.length === 0) throw new Error("No samples collected");
  return samples;
}

function runWorkerOne(entryPath, workloadId) {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(process.execPath, ["--expose-gc", SELF, "--worker-one", resolve(entryPath), workloadId], {
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, WORKER_TIMEOUT_MS);
    child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
    child.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      if (timedOut) return reject(new Error(`Memory worker timed out for ${workloadId}`));
      if (code !== 0) return reject(new Error(stderr || `Memory worker exited ${code} for ${workloadId}`));
      try {
        resolvePromise(JSON.parse(stdout));
      } catch (err) {
        reject(new Error(`Invalid worker JSON for ${workloadId}: ${err.message}`));
      }
    });
  });
}

async function runIsolatedSuite(entryPath, ids = REQUIRED_MEMORY_WORKLOADS) {
  const absEntry = resolve(entryPath);
  const artifact = createHash("sha256").update(readFileSync(absEntry)).digest("hex");
  const rows = {};
  const overhead = {};
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(CONCURRENCY, ids.length) }, async () => {
      while (cursor < ids.length) {
        const id = ids[cursor++];
        const res = await runWorkerOne(absEntry, id);
        rows[id] = res.samples;
        overhead[id] = res.processOverhead;
      }
    }),
  );
  const report = {
    schemaVersion: 2,
    isolation: "process-per-workload",
    artifact,
    environment: {
      node: process.version,
      arch: process.arch,
      platform: process.platform,
      cpu: cpus()[0]?.model ?? "unknown",
      gc: true,
    },
    workloadIds: [...ids],
    processOverhead: overhead,
    rows,
  };
  validateMemoryReport(report, ids);
  return report;
}

const args = process.argv.slice(2);
const mode = args[0];

if (mode === "--worker-one") {
  const [, entry, workloadId] = args;
  global.gc();
  const baseMem = process.memoryUsage();
  const basePeakRss = process.resourceUsage().maxRSS * 1024;
  const api = await import(pathToFileURL(entry));
  const fn = await buildSingleFixture(api, workloadId);
  global.gc();
  const afterFixture = process.memoryUsage();
  const samples = await measureIsolated(fn);
  console.log(JSON.stringify({
    id: workloadId,
    processOverhead: {
      startupHeapUsed: baseMem.heapUsed,
      startupRss: baseMem.rss,
      startupPeakRss: basePeakRss,
      fixtureHeapDelta: afterFixture.heapUsed - baseMem.heapUsed,
    },
    samples,
  }));
} else {
  const baseIdx = args.indexOf("--base");
  const outIdx = args.indexOf("--output");
  const onlyIdx = args.indexOf("--only");
  const baseEntry = baseIdx !== -1 ? args[baseIdx + 1] : undefined;
  const outputPath = outIdx !== -1 ? args[outIdx + 1] : undefined;
  const ids = onlyIdx !== -1 && args[onlyIdx + 1]
    ? args[onlyIdx + 1].split(",").map((s) => s.trim()).filter(Boolean)
    : REQUIRED_MEMORY_WORKLOADS;

  const base = baseEntry ? await runIsolatedSuite(baseEntry, ids) : undefined;
  const current = await runIsolatedSuite("dist/index.mjs", ids);
  const summary = base
    ? compare(base, current, ids)
    : ids.map((id) => ({
      id,
      ...Object.fromEntries(Object.entries(summarize(current.rows[id])).map(([key, stats]) => [key, stats.value])),
    }));
  console.table(summary);
  if (outputPath) {
    writeFileSync(resolve(outputPath), JSON.stringify({ base, current, summary }, null, 2) + "\n");
  }
}
