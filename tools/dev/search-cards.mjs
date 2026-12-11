// STAND-IN FOR THE EXPORTER, not part of the theme: the card of every search entry as the Node site's results page
// draws it (/search?q=…, components/pages/SearchResultsView.tsx), which search-page.js needs and the exporter does not
// produce (see the scripts' report). It asks the oracle for the results pages of a few queries that together find every
// entry of the language's search document, puts each page's <main> in pack form with the exporter's own rules
// (tools/export/lib/page.mjs, read only), cuts it into cards, pairs each card with its entry (the matcher's order) and
// with the save toggle's item (the props React sends in the page's payload), and writes
// .work/dev/search-cards-<lang>.json:
//
//   { format: 1, version: "<commit, 8>", lang, cards: { "<entry href>": { kind, html, item? } } }
//
// `html` is the card's markup with the pack's tokens; two of its parts depend on the card's place and are set by
// search-page.js: a brand cell's «01 / 12» and a collection card's loading (eager for the first three). The dev server
// serves the file at data/search-cards-<lang>.json when the pack has none.
//
//   node tools/dev/search-cards.mjs [--origin=http://localhost:3204]
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { attr, isElement, parseBodyFragment, walk } from "../export/lib/html.mjs";
import { processPage } from "../export/lib/page.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const DATA = path.join(ROOT, "theme", "afoideli", "data");
const OUT = path.join(ROOT, ".work", "dev");
const ORIGIN = process.argv.find((a) => a.startsWith("--origin="))?.slice(9) ?? "http://localhost:3204";
const LOCK = JSON.parse(fs.readFileSync(path.join(ROOT, "site.lock.json"), "utf8"));
const CANDIDATES = [..."αεαοιυηωρ", ..."eaoiutnsrlcdmpbgfhkvwyxzjq", ..."τνσκμπδγβφχθζξψλ", ..."0123456789"];

// The site's own matcher, as the theme ships it.
globalThis.window = globalThis;
new Function(fs.readFileSync(path.join(ROOT, "theme/afoideli/assets/js/gen/search.js"), "utf8"))();
const search = globalThis.AFD.lib.search;

/** Queries that together find every entry: a greedy cover over single characters, then any entry's own name. */
function coveringQueries(prepared, entries) {
  const index = new Map(entries.map((entry, i) => [entry, i]));
  const hits = (query) => new Set(search.findAll(prepared, query).map((entry) => index.get(entry)));
  const sets = CANDIDATES.map((query) => ({ query, found: hits(query) }));
  const left = new Set(entries.map((_, i) => i));
  const chosen = [];
  while (left.size > 0) {
    let best = null;
    let gain = 0;
    for (const set of sets) {
      let count = 0;
      for (const i of set.found) if (left.has(i)) count += 1;
      if (count > gain) [best, gain] = [set, count];
    }
    if (best === null) break;
    chosen.push(best.query);
    for (const i of best.found) left.delete(i);
  }
  for (const i of left) chosen.push(entries[i].name);
  return chosen;
}

/** The save toggles' items in the order React sends them: every `{"item":{…}}` object of the page's payload. */
function payloadItems(html) {
  const parts = [];
  for (const match of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/gu)) parts.push(JSON.parse(match[1]));
  const flight = parts.join("");
  const items = [];
  let at = 0;
  while ((at = flight.indexOf('{"item":{"id":', at)) !== -1) {
    let depth = 0;
    let end = at;
    let inString = false;
    for (; end < flight.length; end += 1) {
      const c = flight[end];
      if (inString) {
        if (c === "\\") end += 1;
        else if (c === '"') inString = false;
      } else if (c === '"') inString = true;
      else if (c === "{") depth += 1;
      else if (c === "}" && --depth === 0) break;
    }
    items.push(JSON.parse(flight.slice(at, end + 1)).item);
    at = end + 1;
  }
  return items;
}

const classes = (node) => (attr(node, "class") ?? "").split(/\s+/u);

/** The cards of a results <main>, in pack form, by group: brand cells, then the collections' and the products' cards. */
function cardsOf(main) {
  const fragment = parseBodyFragment(main);
  const groups = { brand: [], collection: [], product: [] };
  const slice = (node) => main.slice(node.sourceCodeLocation.startOffset, node.sourceCodeLocation.endOffset);
  walk(fragment, (node) => {
    if (!isElement(node)) return true;
    if (node.tagName === "section" && classes(node).includes("brand-directory")) {
      for (const cell of node.childNodes.filter(isElement)) groups.brand.push(slice(cell));
      return false;
    }
    const labelled = attr(node, "aria-labelledby");
    if (node.tagName === "section" && (labelled === "search-collections" || labelled === "search-products")) {
      walk(node, (inner) => {
        if (isElement(inner) && inner.tagName === "article") {
          groups[labelled === "search-collections" ? "collection" : "product"].push(slice(inner));
          return false;
        }
        return true;
      });
      return false;
    }
    return true;
  });
  return groups;
}

async function language(lang) {
  const prefix = lang === "en" ? "/en" : "";
  const document = search.parseSearchDocument(JSON.parse(fs.readFileSync(path.join(DATA, `search-${lang}.json`), "utf8")));
  const prepared = search.prepareSearch(document);
  const cards = {};
  for (const query of coveringQueries(prepared, document.entries)) {
    const response = await fetch(`${ORIGIN}${prefix}/search?q=${encodeURIComponent(query)}`);
    if (!response.ok) throw new Error(`${prefix}/search?q=${query} answered ${response.status}`);
    const html = await response.text();
    const items = new Map(payloadItems(html).map((item) => [item.href, item]));
    const groups = cardsOf(processPage(html, { mediaBase: LOCK.mediaBase }).main);
    const found = search.findAll(prepared, query);
    for (const kind of ["brand", "collection", "product"]) {
      const entries = found.filter((entry) => entry.kind === kind);
      if (entries.length !== groups[kind].length) throw new Error(`${lang} ${query}: ${entries.length} ${kind} entries, ${groups[kind].length} cards`);
      entries.forEach((entry, i) => {
        if (cards[entry.href] !== undefined) return;
        const card = { kind, html: groups[kind][i] };
        if (kind !== "brand" && items.has(entry.href)) card.item = items.get(entry.href);
        cards[entry.href] = card;
      });
    }
    console.log(`${lang}: ${JSON.stringify(query)} → ${found.length} cards`);
  }
  const missing = document.entries.filter((entry) => cards[entry.href] === undefined);
  if (missing.length > 0) throw new Error(`${lang}: no card for ${missing.map((entry) => entry.href).join(", ")}`);
  const manifest = JSON.parse(fs.readFileSync(path.join(DATA, "manifest.json"), "utf8"));
  const file = path.join(OUT, `search-cards-${lang}.json`);
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ format: 1, version: manifest.site.commit.slice(0, 8), lang, cards }));
  console.log(`${path.relative(ROOT, file)}: ${Object.keys(cards).length} cards, ${fs.statSync(file).size} bytes`);
}

for (const lang of ["el", "en"]) await language(lang);
