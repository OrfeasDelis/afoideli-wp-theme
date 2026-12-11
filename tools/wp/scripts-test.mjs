// node tools/wp/scripts-test.mjs: the scripts map (SPEC.md, section 8), with a fake assets/js/scripts.json and fake
// script files, against the running test WordPress; everything it writes is taken away afterwards, and the theme's own
// map, set aside for the test, is put back byte for byte. Core files on every page of the theme, an island's files
// where the record holds the island (Home's Hero), a key's files on that key (/search), each once, in the listed
// order, deferred, versioned by the pack's commit; listed files that do not exist are skipped; WordPress's own pages
// and Not found get the core files.
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { THEME, harness } from "./lib.mjs";

const site = harness();
const JS = join(THEME, "assets/js");
const manifest = JSON.parse(readFileSync(join(THEME, "data/manifest.json"), "utf8"));
const commit = manifest.site.commit.slice(0, 8);
const MAP = join(JS, "scripts.json");
const own = existsSync(MAP) ? readFileSync(MAP) : null;

const map = {
  core: ["gen/afd-test-search.js", "gen/afd-test-missing.js", "afd-test-core.js"],
  islands: { Hero: ["afd-test-home.js", "afd-test-core.js"], NoSuchIsland: ["afd-test-never.js"] },
  keys: { "/search": ["afd-test-search-page.js", "afd-test-missing-too.js"] },
};
const files = ["gen/afd-test-search.js", "afd-test-core.js", "afd-test-home.js", "afd-test-never.js", "afd-test-search-page.js"];
const madeGen = !existsSync(join(JS, "gen"));
mkdirSync(join(JS, "gen"), { recursive: true });
writeFileSync(MAP, JSON.stringify(map, null, 2));
for (const file of files) writeFileSync(join(JS, file), `/* ${file}: scripts-test */\n`);

const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};
const scriptsOf = async (path) => {
  const response = await fetch(site.url + path);
  const html = await response.text();
  const head = html.slice(0, html.indexOf("</head>"));
  const tags = [...head.matchAll(/<script\b[^>]*\bsrc="[^"]*\/themes\/afoideli\/assets\/js\/([^"?]+)\?ver=([^"]+)"[^>]*>/g)];
  return { status: response.status, files: tags.map((tag) => tag[1]), versions: tags.map((tag) => tag[2]), deferred: tags.every((tag) => /\sdefer[\s>]/.test(tag[0])) };
};

try {
  const core = ["gen/afd-test-search.js", "afd-test-core.js"];
  const cases = [
    ["/", [...core, "afd-test-home.js"], "Home: core, then Hero's file once (its core.js not repeated)"],
    ["/search/", [...core, "afd-test-search-page.js"], "/search: core, then the key's file"],
    ["/en/search/", [...core, "afd-test-search-page.js"], "/en/search: the key is the same in English"],
    ["/credits/", core, "a page without a listed island or key: core only"],
    [new URL(site.pages.greek).pathname.replace(new URL(site.url).pathname.replace(/\/$/, ""), "") + new URL(site.pages.greek).search, core, "a WordPress page: core (the frame is on it too)"],
    ["/no-such-page/", core, "Not found: core"],
  ];
  for (const [path, expected, label] of cases) {
    const got = await scriptsOf(path);
    check(`${label}: ${path}`, JSON.stringify(got.files) === JSON.stringify(expected), got.files.join(", "));
    check(`${path}: deferred, versioned by the pack's commit`, got.deferred && got.versions.every((version) => version.startsWith(`${commit}-`)), got.versions.join(", "));
  }
} finally {
  if (own === null) rmSync(MAP, { force: true });
  else writeFileSync(MAP, own);
  for (const file of files) rmSync(join(JS, file), { force: true });
  if (madeGen) rmSync(join(JS, "gen"), { recursive: true, force: true });
}

const after = await scriptsOf("/credits/");
check(`with ${own === null ? "no map" : "the theme's own map back"}: no fake file is loaded any more`, after.files.every((file) => !file.includes("afd-test")), after.files.join(", ") || "none");
if (own !== null) check("the theme's own map is as it was", readFileSync(MAP).equals(own));
console.log(`\n${results.filter(Boolean).length}/${results.length} scripts-map checks passed`);
process.exit(results.every(Boolean) ? 0 : 1);
