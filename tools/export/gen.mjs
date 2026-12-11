// gen: only assets/js/gen/ (SPEC 5), compiled from the unmodified copy of the site (.work/oracle), without the crawl
// store. `npm run assets` makes the same files with everything else; this is for work on a page family's scripts, when
// an entry of tools/export/gen-entries/ changed and nothing else did. It follows the assets step's rule: it writes only
// files the exporter wrote before (.work/assets.json lists them) or that are new, and adds what it writes to that list.
//   npm run gen                    every entry
//   npm run gen -- sheet listing   only the entries of those names (AFD.lib.<name>)
import fs from "node:fs";
import path from "node:path";
import { fail, fmtBytes, log, ORACLE, readJson, THEME, WORK, writeJson } from "./lib/common.mjs";
import { compileGen, genEntries } from "./lib/gen.mjs";

if (!fs.existsSync(path.join(ORACLE, "tsconfig.json"))) fail("no copy of the site in .work/oracle (npm run site:prepare)");
const names = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
const entries = await genEntries();
for (const name of names) if (!entries.some((entry) => entry.name === name)) fail(`no entry named ${name} in tools/export/gen-entries (${entries.map((entry) => entry.name).join(", ")})`);

const SUMMARY = path.join(WORK, "assets.json");
const summary = fs.existsSync(SUMMARY) ? readJson(SUMMARY) : null;
const listed = new Set(summary?.generated ?? []);
const started = Date.now();
const gen = await compileGen(names.length > 0 ? names : null);
let written = 0;
for (const g of gen) {
  const rel = `assets/js/gen/${g.file}`;
  const file = path.join(THEME, rel);
  const data = Buffer.from(g.code);
  if (fs.existsSync(file) && !fs.readFileSync(file).equals(data) && summary !== null && !listed.has(rel)) {
    fail(`${rel} exists and the exporter did not write it (.work/assets.json does not list it): move it away, then run again`);
  }
  if (!fs.existsSync(file) || !fs.readFileSync(file).equals(data)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
    written++;
  }
  listed.add(rel);
}
// With every entry compiled: files of entries that no longer exist go, as the assets step removes them.
let removed = 0;
if (names.length === 0) {
  const made = new Set(entries.map((entry) => `assets/js/gen/${entry.file}`));
  for (const rel of [...listed]) {
    if (!rel.startsWith("assets/js/gen/") || made.has(rel)) continue;
    fs.rmSync(path.join(THEME, rel), { force: true });
    listed.delete(rel);
    removed++;
  }
}
if (summary !== null) {
  const known = new Map((summary.gen ?? []).map((g) => [g.name, g]));
  for (const { code, ...rest } of gen) known.set(rest.name, rest);
  const kept = [...known.values()].filter((g) => entries.some((entry) => entry.name === g.name));
  writeJson(SUMMARY, { ...summary, gen: kept, generated: [...listed].sort() });
}
log(`gen: ${gen.map((g) => `${g.file} ${fmtBytes(g.bytes)} (${g.exports.length} exports)`).join(", ")}; ${written} written, ${removed} removed, in ${((Date.now() - started) / 1000).toFixed(1)} s`);
