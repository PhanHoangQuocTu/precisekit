import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { compare, summarize } from "./benchmark-memory-contract.mjs";
import { createV140Operations } from "./benchmark-v140.mjs";

async function fixtures(api) {
  const ops = await createV140Operations(api);
  const tasks = Object.fromEntries(Object.entries(ops).filter(([id]) =>
    /^(date\.cron|text|money|crypto\.(sign|verify|generate|encode)|date.nextCronOccurrences)/.test(id)));
  const usd = { currency: "USD" };
  for (const months of [12, 360, 1200]) tasks["loan." + months] = () => api.amortizeLoan("10000", ".05", months, usd);
  tasks.compound = () => api.compoundInterest("10000", ".05", 10, usd);
  tasks.uint256 = () => api.formatTokenUnits(2n ** 256n - 1n, 18);
  const digits = "9".repeat(1024);
  tasks.parseMax = () => api.parseTokenUnits(digits, 0);
  for (const n of [100, 1000, 10000]) {
    const rows = Array(n).fill(["東京", 'a"b', "Việt".repeat(12)]);
    const csv = api.stringifyCsv(rows);
    tasks["csv.write." + n] = () => api.stringifyCsv(rows);
    tasks["csv.read." + n] = () => api.parseCsv(csv);
  }
  const upper = "A".repeat(65536);
  tasks.upper = () => api.countWords(upper);
  tasks.graphemes = () => api.reverseText("👩‍🔧é".repeat(1024));
  const wide = Object.fromEntries(Array.from({ length: 1000 }, (_, i) => [i, i]));
  const deep = Array.from({ length: 100 }).reduce(obj => ({ child: obj }), wide);
  const copy = api.deepClone(deep);
  const cycle = {};
  cycle.self = cycle;
  tasks.clone = () => api.deepClone(cycle);
  tasks.equal = () => api.deepEqual(deep, copy);
  tasks.merge = () => api.deepMerge(wide, { other: 1 });
  tasks.path = () => api.hasByPath(deep, "child.child.child");
  const items = Array.from({ length: 100 }, (_, i) => i);
  tasks["async.limit"] = () => {
    const limit = api.createConcurrencyLimiter(4);
    return Promise.all(items.map(i => limit(() => i)));
  };
  tasks["async.cancel"] = async () => {
    const controller = new AbortController();
    const stream = api.mapAsyncIterable(items, x => x, { signal: controller.signal });
    await stream.next();
    controller.abort();
    await stream.return();
  };
  tasks["async.stream"] = async () => {
    const mapped = api.mapAsyncIterable(items, x => x, { concurrency: 4 });
    for await (const batch of api.batchAsyncIterable(mapped, { batchSize: 10 })) {
      if (batch.length !== 10) throw new Error("Incomplete batch");
    }
  };
  tasks.bucket = () => api.createTokenBucket({ capacity: 100, refillTokens: 1, refillIntervalMs: 1000 }).tryAcquire();
  return tasks;
}

async function measure(fn) {
  for (let i = 0; i < 2; i++) await fn();
  const samples = [];
  for (let i = 0; i < 5; i++) {
    global.gc();
    const start = process.memoryUsage();
    const time = performance.now();
    for (let j = 0; j < 3; j++) await fn();
    const ms = performance.now() - time;
    const end = process.memoryUsage();
    global.gc();
    samples.push({ ms, heapDelta: end.heapUsed - start.heapUsed, retained: process.memoryUsage().heapUsed - start.heapUsed,
      external: end.external, arrayBuffers: end.arrayBuffers, rss: end.rss, peakRss: process.resourceUsage().maxRSS * 1024 });
  }
  return samples;
}

const [mode, entry, output] = process.argv.slice(2);
if (mode === "--worker") {
  const tasks = await fixtures(await import(pathToFileURL(entry)));
  const rows = {};
  for (const [id, fn] of Object.entries(tasks)) rows[id] = await measure(fn);
  console.log(JSON.stringify({ artifact: createHash("sha256").update(readFileSync(entry)).digest("hex"),
    environment: { node: process.version, arch: process.arch, platform: process.platform, cpu: cpus()[0].model, gc: true }, rows }));
} else {
  function run(path) {
    const child = spawnSync(process.execPath, ["--expose-gc", fileURLToPath(import.meta.url), "--worker", resolve(path)],
      { timeout: 180000, encoding: "utf8" });
    if (child.error || child.status !== 0) throw child.error ?? new Error(child.stderr || "Memory worker failed");
    return JSON.parse(child.stdout);
  }
  if (mode && mode !== "--base") throw new Error("Expected --base ENTRY [OUTPUT]");
  const base = mode === "--base" ? run(entry) : undefined;
  const current = run("dist/index.mjs");
  const summary = base ? compare(base, current, Object.keys(current.rows)) :
    Object.entries(current.rows).map(([id, samples]) => ({ id, ...Object.fromEntries(
      Object.entries(summarize(samples)).map(([key, stats]) => [key, stats.value])) }));
  console.table(summary);
  writeFileSync(output ?? "memory-report.json", JSON.stringify({ base, current, summary }, null, 2) + "\n");
}
