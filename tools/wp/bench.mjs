// node tools/wp/bench.mjs: time to first byte (median of 20 sequential requests, after 3 to warm up) and peak memory
// of the request (memory_get_peak_usage(), recorded by the harness's mu-plugin) for a few pages of the running test
// WordPress, PHP's built-in server with opcache.
import { existsSync, readFileSync, rmSync } from "node:fs";
import { BENCH_LOG, harness } from "./lib.mjs";

const BASE = harness().url;
const RUNS = 20;
const pages = process.argv.slice(2).length > 0 ? process.argv.slice(2) : ["/products/fantini-nostromo-5002e903wf/", "/categories/taps/", "/en/collections/fantini-nostromo/", "/sxetika/", "/no-such-page/"];
const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length % 2 === 1 ? sorted[(sorted.length - 1) / 2] : (sorted[sorted.length / 2 - 1] + sorted[sorted.length / 2]) / 2;
};

rmSync(BENCH_LOG, { force: true });
const rows = [];
for (const path of pages) {
  for (let i = 0; i < 3; i += 1) await (await fetch(BASE + path)).arrayBuffer();
  const ttfb = [];
  const total = [];
  let bytes = 0;
  let status = 0;
  for (let i = 0; i < RUNS; i += 1) {
    const start = performance.now();
    const response = await fetch(BASE + path, { headers: { "X-Afoideli-Bench": "1", "Accept-Encoding": "identity" } });
    ttfb.push(performance.now() - start);
    bytes = (await response.arrayBuffer()).byteLength;
    total.push(performance.now() - start);
    status = response.status;
  }
  rows.push({ path, status, bytes, ttfb: median(ttfb), total: median(total), min: Math.min(...ttfb), max: Math.max(...ttfb) });
}
await new Promise((done) => setTimeout(done, 300));
const log = existsSync(BENCH_LOG) ? readFileSync(BENCH_LOG, "utf8").trim().split("\n").map((line) => JSON.parse(line)) : [];
console.log("| Page | Status | HTML | TTFB median (min-max) | Full response | Peak memory (median) |");
console.log("| --- | --- | --- | --- | --- | --- |");
for (const row of rows) {
  const peaks = log.filter((line) => line.uri === row.path).map((line) => line.peak);
  const peak = peaks.length > 0 ? `${(median(peaks) / 1024 / 1024).toFixed(1)} MB (${peaks.length} req.)` : "n/a";
  console.log(`| ${row.path} | ${row.status} | ${(row.bytes / 1024).toFixed(0)} KB | ${row.ttfb.toFixed(1)} ms (${row.min.toFixed(1)}-${row.max.toFixed(1)}) | ${row.total.toFixed(1)} ms | ${peak} |`);
}
