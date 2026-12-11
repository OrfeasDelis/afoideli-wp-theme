// The results page's cards (/search?q=…, components/pages/SearchResultsView.tsx): what data/search-cards-<lang>.json
// holds for search-page.js. A results page's <main>, in pack form, is cut into its cards by group: the brand
// directory's cells, then the collections' and the products' <article>s. Each group's cards stand in the order of the
// site's matcher (findAll) restricted to that kind, which pairs each card with its search entry; the card's own link is
// checked against the entry's address.
import { attr, childNodesOf, isElement, parseBodyFragment, walk } from "./html.mjs";
import { decodeAttr } from "./islands.mjs";

/** Single characters to start the cover from: Greek, Latin, digits. */
const CANDIDATES = [..."αεαοιυηωρτνσκμπδγβφχθζξψλ", ..."eaoiutnsrlcdmpbgfhkvwyxzjq", ..."0123456789"];

/** The query as the results page reads it: the first q, trimmed, at most 100 characters, trimmed again (readQuery). */
export const readQuery = (q) => Array.from((q ?? "").trim()).slice(0, 100).join("").trim();

/** Queries that together find every entry: a greedy cover over single characters, then each entry left by its name. */
export function coveringQueries(lib, prepared, entries) {
  const index = new Map(entries.map((entry, i) => [entry, i]));
  const sets = [...new Set(CANDIDATES)].map((query) => ({ query, found: new Set(lib.findAll(prepared, query).map((e) => index.get(e))) }));
  const left = new Set(entries.map((_, i) => i));
  const chosen = [];
  for (;;) {
    let best = null;
    let gain = 0;
    for (const set of sets) {
      let count = 0;
      for (const i of set.found) if (left.has(i)) count++;
      if (count > gain) [best, gain] = [set, count];
    }
    if (best === null) break;
    chosen.push(best.query);
    for (const i of best.found) left.delete(i);
  }
  for (const i of left) {
    const name = entries[i].name;
    if (!chosen.includes(name)) chosen.push(name);
  }
  return chosen;
}

const classes = (node) => (attr(node, "class") ?? "").split(/\s+/);
const isMarker = (n) => isElement(n) && n.tagName === "template" && (attr(n, "data-afd-start") !== null || attr(n, "data-afd-end") !== null);

/** A results page's cards, by group, as slices of `main` (pack form, with or without island markers). */
export function cutCards(main) {
  const fragment = parseBodyFragment(main);
  const groups = { brand: [], collection: [], product: [] };
  const slice = (node) => main.slice(node.sourceCodeLocation.startOffset, node.sourceCodeLocation.endOffset);
  walk(fragment, (node) => {
    if (!isElement(node)) return true;
    if (node.tagName === "section" && classes(node).includes("brand-directory")) {
      for (const cell of childNodesOf(node)) if (isElement(cell) && !isMarker(cell)) groups.brand.push(slice(cell));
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

/** The save toggle's item of a card still holding its island markers, or null. */
export function cardItem(html) {
  const m = html.match(/<template data-afd-start="SaveToggle" data-afd-props="([^"]*)"><\/template>/);
  return m ? (JSON.parse(decodeAttr(m[1])).item ?? null) : null;
}

/** A card without island markers: the card as the Node site draws it. */
export const stripMarkers = (html) => html.replace(/<template data-afd-(?:start|end)="[^"]*"(?: data-afd-props="[^"]*")?><\/template>/g, "");

/** The address a card links to, as a site path: a brand cell's own href, else its name's link. */
export function cardHref(html) {
  const m = html.match(/^<a\b[^>]*\bhref="([^"]*)"/) ?? html.match(/<h3 class="ad-card__name"><a\b[^>]*\bhref="([^"]*)"/) ?? html.match(/\bhref="([^"]*)"/);
  if (!m) return null;
  return decodeAttr(m[1]).replace(/%%URL:(.*?)%%/, "$1");
}

/**
 * Pairs a results page's cards with the matcher's entries for the query: [{ entry, kind, html }], and the problems
 * (a group whose card count is not the entries', a card whose link is not its entry's address).
 */
export function pairCards(lib, prepared, query, groups) {
  const found = lib.findAll(prepared, readQuery(query));
  const pairs = [];
  const problems = [];
  for (const kind of ["brand", "collection", "product"]) {
    const entries = found.filter((e) => e.kind === kind);
    if (entries.length !== groups[kind].length) {
      problems.push(`${JSON.stringify(query)}: ${entries.length} ${kind} entries, ${groups[kind].length} cards`);
      continue;
    }
    entries.forEach((entry, i) => {
      const html = groups[kind][i];
      const href = cardHref(stripMarkers(html));
      if (href !== null && href.split("#")[0] !== entry.href.split("#")[0]) problems.push(`${JSON.stringify(query)}: the ${kind} card for ${entry.href} links to ${href}`);
      pairs.push({ entry, kind, html });
    });
  }
  return { pairs, problems, found: found.length };
}
