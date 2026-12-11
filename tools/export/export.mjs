// export: every step in order, each as its own process, with its wall time (.work/export-timings.json).
//   npm run export               the whole site
//   npm run export -- --sample   only the keys of tools/export/sample-keys.json, in both languages (a few minutes)
//   npm run export -- --force    build both copies even when their sources have not changed
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { EXPORT_DIR, log, WORK, writeJson } from "./lib/common.mjs";

const sample = process.argv.includes("--sample");
const force = process.argv.includes("--force");
const steps = [
  ["site:prepare", "prepare.mjs", []],
  ["site:instrument", "instrument.mjs", []],
  ["site:build", "build.mjs", force ? ["--force"] : []],
  ["crawl", "crawl.mjs", []],
  ["assets", "assets.mjs", []],
  ["pack", "pack.mjs", []],
];
if (sample) {
  const keys = JSON.parse(fs.readFileSync(path.join(EXPORT_DIR, "sample-keys.json"), "utf8"));
  const paths = keys.flatMap((k) => [k, k === "/" ? "/en" : `/en${k}`]);
  fs.mkdirSync(WORK, { recursive: true });
  fs.writeFileSync(path.join(WORK, "sample-paths.json"), JSON.stringify(paths));
  steps[3][2] = [`--seeds=${path.join(WORK, "sample-paths.json")}`];
}
const timings = {};
const started = Date.now();
for (const [name, file, args] of steps) {
  const t = Date.now();
  log(`== ${name}`);
  const res = spawnSync(process.execPath, [path.join(EXPORT_DIR, file), ...args], { stdio: "inherit" });
  timings[name] = (Date.now() - t) / 1000;
  if (res.status !== 0) {
    log(`${name} failed (exit ${res.status})`);
    process.exit(res.status ?? 1);
  }
}
timings.total = (Date.now() - started) / 1000;
writeJson(path.join(WORK, "export-timings.json"), { sample, force, ...timings });
log(`export done in ${timings.total.toFixed(0)} s: ${Object.entries(timings).filter(([k]) => k !== "total").map(([k, v]) => `${k} ${v.toFixed(0)} s`).join(", ")}`);
