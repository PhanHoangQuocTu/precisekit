// Extended CSV & UTF-8 benchmark matrix (PK145-002 & PK145-003).
// Compares historical v1.4.3, baseline v1.4.4, and the current candidate on identical fixtures and runtime.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { performance } from "node:perf_hooks";

const ROOT = process.cwd();
const HISTORICAL_V143 = { version: "1.4.3", commit: "2f888c2d31926fbedf604d21a6a53d6b23606597" };
const BASELINE_V144 = { version: "1.4.4", commit: "6d8a65ac30edb0bc45a380ba36373af1c1fc417d" };
const encoder = new TextEncoder();

const median = (values) => {
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 === 1 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

const statsOf = (samples) => {
  const med = median(samples);
  const mad = median(samples.map((v) => Math.abs(v - med)));
  return { samplesCount: samples.length, median: med, mad, madPct: med > 0 ? (100 * mad) / med : 0 };
};

let sink;
function measureLatencyUs(fn, iterations, samples = 7, warmup = 3) {
  for (let i = 0; i < warmup; i++) sink = fn();
  const list = [];
  for (let s = 0; s < samples; s++) {
    const start = performance.now();
    let ops = 0;
    do {
      for (let i = 0; i < iterations; i++) sink = fn();
      ops += iterations;
    } while (performance.now() - start < 20);
    list.push(((performance.now() - start) * 1000) / ops);
  }
  if (sink === undefined) throw new Error("Benchmark produced undefined sink");
  return statsOf(list);
}

function buildRevision(rev) {
  const dir = mkdtempSync(resolve(os.tmpdir(), `precisekit-csv-${rev.version}-`));
  const archive = resolve(dir, "src.tar");
  execFileSync("git", ["archive", "--output", archive, rev.commit], { cwd: ROOT });
  execFileSync("tar", ["-xf", archive, "-C", dir]);
  symlinkSync(resolve(ROOT, "node_modules"), resolve(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
  execFileSync("npm", ["run", "build"], { cwd: dir, stdio: "ignore" });
  return dir;
}

function createMatrix(api) {
  const parseCases = [
    ["csv.parse.tinyAscii", "tiny ASCII", "a,b\n1,2", {}, 2, 2, 10_000],
    ["csv.parse.smallHeaders", "small headers", "name,amount\nAlice,10.50\nBob,20.00", { headers: true }, 3, 2, 5_000],
    ["csv.parse.rows100", "100 rows", Array.from({ length: 100 }, (_, i) => `r${i},v${i},${i}`).join("\n"), {}, 100, 3, 300],
    ["csv.parse.rows1000", "1,000 rows", Array.from({ length: 1000 }, (_, i) => `r${i},v${i},${i}`).join("\n"), {}, 1000, 3, 30],
    ["csv.parse.rows10000", "10,000 rows", Array.from({ length: 10000 }, (_, i) => `r${i},v${i},${i}`).join("\n"), {}, 10000, 3, 3],
    ["csv.parse.ascii32k", "single 32 KiB ASCII field", "a".repeat(32_768), {}, 1, 1, 200],
    ["csv.parse.ascii200k", "single 200k ASCII field", "a".repeat(200_000), {}, 1, 1, 30],
    ["csv.parse.ascii950k", "single 950k ASCII field", "a".repeat(950_000), {}, 1, 1, 8],
    ["csv.parse.manySmall200k", "20k small rows (~200k chars)", Array.from({ length: 20_000 }, (_, i) => `r${i},1234`).join("\n"), {}, 20000, 2, 5],
    ["csv.parse.vietnamese", "Vietnamese rows", "Nguyễn Văn An,Hà Nội,1.000₫\n".repeat(300), {}, 300, 3, 40],
    ["csv.parse.cjk", "CJK rows", "東京都,渋谷区,株式会社\n".repeat(300), {}, 300, 3, 40],
    ["csv.parse.emoji", "Emoji-heavy rows", "🚀,👨‍👩‍👧‍👦,🎉,✅\n".repeat(300), {}, 300, 4, 40],
    ["csv.parse.mixedUnicode", "Mixed Unicode rows", "Tiếng Việt,東京,ภาษาไทย,🚀,café\n".repeat(250), {}, 250, 5, 40],
    ["csv.parse.quotedMultiline", "Quoted multiline fields", Array.from({ length: 100 }, (_, i) => `"line1\nline2_${i}","val_${i}"`).join("\n"), {}, 100, 2, 150],
    ["csv.parse.escapedQuotes", "Escaped quotes", Array.from({ length: 100 }, (_, i) => `"a""b""c_${i}","d""e"`).join("\n"), {}, 100, 2, 150],
    ["csv.parse.emptyFields", "Empty fields", ",,,,\n".repeat(300), {}, 300, 5, 100],
    ["csv.parse.bom", "UTF-8 BOM input", "\uFEFFa,b,c\n" + "1,2,3\n".repeat(200), { stripBom: true }, 201, 3, 100],
    ["csv.parse.crlf", "CRLF line endings", "a,b,c\r\n".repeat(300), {}, 300, 3, 100],
    ["csv.parse.semicolon", "Custom semicolon delimiter", "a;b;c\n".repeat(300), { delimiter: ";" }, 300, 3, 100],
    ["csv.parse.nearMaxBytes", "Near default 1 MiB limit", "a,b,c,d,e\n".repeat(100_000), { maxRows: 100_001 }, 100000, 5, 1],
  ];

  const stringifyCases = [
    ["csv.stringify.smallArrays", "Small array rows", [["a", "b"], ["1", "2"]], {}, 2, 2, 5_000],
    ["csv.stringify.smallObjects", "Small object rows", [{ a: "1", b: "2" }, { a: "3", b: "4" }], {}, 2, 2, 5_000],
    ["csv.stringify.objects100", "100 object rows", Array.from({ length: 100 }, (_, i) => ({ id: i, name: `u${i}`, amt: "10.50" })), {}, 100, 3, 100],
    ["csv.stringify.objects1000", "1,000 object rows", Array.from({ length: 1000 }, (_, i) => ({ id: i, name: `Nguyễn ${i}`, note: "=1+1", amt: "10.50" })), {}, 1000, 4, 10],
    ["csv.stringify.objects10000", "10,000 object rows", Array.from({ length: 10000 }, (_, i) => ({ id: i, name: `u${i}`, amt: "10.50" })), {}, 10000, 3, 1],
    ["csv.stringify.explicitHeaders", "Explicit headers", Array.from({ length: 200 }, (_, i) => ({ a: i, b: "x", c: "y" })), { headers: ["c", "a"] }, 200, 2, 60],
    ["csv.stringify.inferredHeaders", "Inferred headers", Array.from({ length: 200 }, (_, i) => ({ a: i, b: "x", c: "y" })), {}, 200, 3, 60],
    ["csv.stringify.formulaOn", "Formula protection on", Array.from({ length: 200 }, () => ["=SUM(A1)", "+1", "@cmd"]), { protectFormulas: true }, 200, 3, 80],
    ["csv.stringify.formulaOff", "Formula protection off", Array.from({ length: 200 }, () => ["=SUM(A1)", "+1", "@cmd"]), { protectFormulas: false }, 200, 3, 80],
    ["csv.stringify.unicode", "Unicode-heavy rows", Array.from({ length: 200 }, (_, i) => ["Tiếng Việt", "東京", "🚀", i]), {}, 200, 4, 60],
    ["csv.stringify.escaped", "Escaped quotes & commas", Array.from({ length: 200 }, (_, i) => [`a, "b" ${i}`, "line1\nline2"]), {}, 200, 2, 60],
    ["csv.stringify.bom", "BOM-enabled output", Array.from({ length: 200 }, (_, i) => [i, "ok"]), { includeBom: true }, 200, 2, 80],
    ["csv.stringify.nearLimit", "Near byte-limit output", Array.from({ length: 500 }, (_, i) => [`row_${i}`, "x".repeat(40)]), { maxBytes: 30_000 }, 500, 2, 20],
  ];

  const utf8Samples = [
    ["utf8.shortAscii", "Short ASCII (32 chars)", "a".repeat(32), 20_000],
    ["utf8.longAscii", "Long ASCII (200k chars)", "a".repeat(200_000), 50],
    ["utf8.shortMultilingual", "Short multilingual (36 chars)", "Tiếng Việt 東京 ภาษาไทย 🚀 café", 10_000],
    ["utf8.longMultilingual", "Long multilingual (100k chars)", "Tiếng Việt 東京 ภาษาไทย 🚀 ".repeat(4000), 20],
    ["utf8.surrogateHeavy", "Surrogate-heavy emoji (40k chars)", "🚀𝄞😀🎉".repeat(5000), 40],
    ["utf8.mixedSurrogates", "Mixed valid & lone surrogates", ("a🚀\uD800b\uDC00c").repeat(4000), 40],
  ];

  const ops = [];
  for (const [id, inputRepresentation, text, options, rows, columns, iterations] of parseCases) {
    ops.push({
      id,
      operation: "parseCsv",
      inputRepresentation,
      charCount: text.length,
      utf8ByteCount: encoder.encode(text).byteLength,
      rows,
      columns,
      mode: options.headers ? "headers" : "matrix",
      iterations,
      run: (targetApi) => {
        const res = targetApi.parseCsv(text, options);
        if (!Array.isArray(res) || res.length === 0) throw new Error(`${id} returned empty result`);
        return res.length;
      },
    });
  }
  for (const [id, inputRepresentation, rowsData, options, rows, columns, iterations] of stringifyCases) {
    const sampleOut = api.stringifyCsv(rowsData, options);
    ops.push({
      id,
      operation: "stringifyCsv",
      inputRepresentation,
      charCount: sampleOut.length,
      utf8ByteCount: encoder.encode(sampleOut).byteLength,
      rows,
      columns,
      mode: options.headers ? "explicit-headers" : options.includeBom ? "bom" : "default",
      iterations,
      run: (targetApi) => {
        const out = targetApi.stringifyCsv(rowsData, options);
        if (typeof out !== "string") throw new Error(`${id} failed`);
        return out.length;
      },
    });
  }
  for (const [id, inputRepresentation, text, iterations] of utf8Samples) {
    const expectedBytes = encoder.encode(text).byteLength;
    ops.push({
      id,
      operation: "parseCsv (utf8 preflight)",
      inputRepresentation,
      charCount: text.length,
      utf8ByteCount: expectedBytes,
      rows: 1,
      columns: 1,
      mode: "preflight-boundary",
      iterations,
      run: (targetApi) => {
        // Force utf8ByteLength preflight by placing maxBytes exactly at expectedBytes
        const res = targetApi.parseCsv(text, { maxBytes: expectedBytes });
        if (res.length !== 1) throw new Error(`${id} preflight mismatch`);
        return res[0].length;
      },
    });
  }
  return ops;
}

const dirs = [];
try {
  const dir143 = buildRevision(HISTORICAL_V143);
  dirs.push(dir143);
  const dir144 = buildRevision(BASELINE_V144);
  dirs.push(dir144);

  const api143 = await import(pathToFileURL(resolve(dir143, "dist/index.mjs")));
  const api144 = await import(pathToFileURL(resolve(dir144, "dist/index.mjs")));
  const candidate = await import(pathToFileURL(resolve(ROOT, "dist/index.mjs")));
  const pkg = JSON.parse(readFileSync(resolve(ROOT, "package.json"), "utf8"));
  const candidateArtifact = createHash("sha256").update(readFileSync(resolve(ROOT, "dist/index.mjs"))).digest("hex");

  const matrix = createMatrix(candidate);
  const rows = [];
  for (const spec of matrix) {
    // Correctness pre-check on all 3 builds
    spec.run(api143);
    spec.run(api144);
    spec.run(candidate);

    const s143 = measureLatencyUs(() => spec.run(api143), spec.iterations);
    const s144 = measureLatencyUs(() => spec.run(api144), spec.iterations);
    const sCand = measureLatencyUs(() => spec.run(candidate), spec.iterations);
    const deltaVs144Pct = ((s144.median - sCand.median) / s144.median) * 100; // positive = faster
    const deltaVs143Pct = ((s143.median - sCand.median) / s143.median) * 100;
    rows.push({
      id: spec.id,
      operation: spec.operation,
      inputRepresentation: spec.inputRepresentation,
      charCount: spec.charCount,
      utf8ByteCount: spec.utf8ByteCount,
      rows: spec.rows,
      columns: spec.columns,
      mode: spec.mode,
      iterations: spec.iterations,
      samplesCount: sCand.samplesCount,
      v143Us: Number(s143.median.toFixed(3)),
      v144Us: Number(s144.median.toFixed(3)),
      candidateUs: Number(sCand.median.toFixed(3)),
      madPct: Number(sCand.madPct.toFixed(2)),
      speedupVs144Pct: Number(deltaVs144Pct.toFixed(2)),
      speedupVs143Pct: Number(deltaVs143Pct.toFixed(2)),
    });
  }

  const report = {
    schemaVersion: 1,
    metric: "median latency (microseconds per op, lower is better)",
    historicalReference: HISTORICAL_V143,
    baseline: BASELINE_V144,
    candidate: { version: pkg.version, artifact: candidateArtifact },
    environment: {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      cpuModel: os.cpus()[0]?.model ?? "unknown",
      build: "tsup ES2020 unminified",
    },
    workloadsCount: rows.length,
    rows,
  };
  console.table(rows.map(({ id, v143Us, v144Us, candidateUs, madPct, speedupVs144Pct, speedupVs143Pct }) => ({
    id, v143Us, v144Us, candidateUs, madPct, speedupVs144Pct, speedupVs143Pct,
  })));
  const outIdx = process.argv.indexOf("--output");
  if (outIdx !== -1 && process.argv[outIdx + 1]) {
    writeFileSync(resolve(process.argv[outIdx + 1]), JSON.stringify(report, null, 2) + "\n");
  }
} finally {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
}
