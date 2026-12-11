// export:verify: checks the pack against the oracle and against itself. Writes .work/verify-report.json.
//   a) For every key of sample-keys.json and /__not-found, in both languages (every key with --all): the body rebuilt from the pack
//      (pre + main + post, tokens resolved back to the site's addresses) against the oracle's body (port 3202, the
//      unmodified build), as trees, under SPEC 9's ignore list; React's ids (_R_…_) are equal when used in the same
//      pattern; <img src> is compared too, mapped back to the optimizer's original. Also the record's status and head.
//      The oracle's side of /__not-found is its 404 as Chromium draws it (its server HTML has an empty body).
//   b) PHP: verify-pack.php requires each index, reads every record and fragment, checks pre/post ids.
//   c) Every %%URL: target is a key of the pack in its language, or a redirect source, or is listed with its reason.
//   d) Every %%MEDIA%%/media/… path is in the site's generated/media-manifest.json; every %%THEME%%/… file exists.
//   e) Sizes and timings: export wall time, pack bytes per file, the theme folder's total and its zip -9 size.
//   f) The enquiry: every form is the sending one (no «nothing is sent» caption, live.sending true); no value of the mail
//      settings the servers ran with is in the pack or the generated assets; the lookup data (enquiry.json,
//      enquiry-pages.php, enquiry-selections.php), read by PHP, equals what the site's own code answers now.
// The oracle starts on port 3202, or on AFD_ORACLE_PORT, with the mail settings of serverEnv() (lib/common.mjs).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { isDeepStrictEqual } from "node:util";
import { ASSETS, CRAWL, DATA, EXPORT_DIR, EXPORT_MAIL, fmtBytes, keyFile, LANGS, LOCK, log, ORACLE, PORTS, readJson, sitePathOf, splitPath, THEME, WORK, writeJson } from "./lib/common.mjs";
import { attr, childNodesOf, isComment, isElement, isText, parseDocument } from "./lib/html.mjs";
import { cutCards, pairCards } from "./lib/cards.mjs";
import { enquiryData } from "./lib/enquiry-data.mjs";
import { searchLib } from "./lib/gen.mjs";
import { headOf, unoptimized } from "./lib/page.mjs";
import { startServer } from "./lib/server.mjs";

const NOT_FOUND_PAGE = "/afd-export-not-found";
const MAX_DIFFS_PER_PAGE = 20;
const report = { a: {}, b: {}, c: {}, d: {}, e: {}, f: {} };
let failed = false;

// ---------- the pack, read as the theme reads it ----------
function readIndex(file) {
  const out = new Map();
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^'((?:[^'\\]|\\.)*)' => \[(\d+), (\d+)\],$/);
    if (m) out.set(m[1].replace(/\\(.)/g, "$1"), [Number(m[2]), Number(m[3])]);
  }
  return out;
}
const packs = {};
for (const lang of LANGS) packs[lang] = { index: readIndex(path.join(DATA, `pages-${lang}.idx.php`)), data: fs.readFileSync(path.join(DATA, `pages-${lang}.pack`)) };
const frags = { index: readIndex(path.join(DATA, "frags.idx.php")), data: fs.readFileSync(path.join(DATA, "frags.pack")) };
const inflate = (pack, [o, l]) => JSON.parse(zlib.inflateRawSync(pack.data.subarray(o, o + l)).toString("utf8"));
const record = (lang, key) => (packs[lang].index.has(key) ? inflate(packs[lang], packs[lang].index.get(key)) : null);
const frag = (id) => inflate(frags, frags.index.get(id));
const redirects = readJson(path.join(DATA, "redirects.json"));
const searchCards = Object.fromEntries(LANGS.map((l) => [l, readJson(path.join(DATA, `search-cards-${l}.json`))]));
const redirectFrom = new Set(redirects.map((r) => r.from));

/**
 * A pack address back to the site's: tokens resolved as the oracle writes them. %%ALT:<lang>%% is the record's
 * alternate in that language; where the record names none (Not found), the theme prints the language's home, and the
 * value is marked (ALT_MARK) for the comparison to accept by rule.
 */
const ALT_MARK = "\u0001ALT:";
function untoken(value, alternates = {}) {
  return value
    .replace(/%%ALT:(el|en)%%/g, (whole, lang) => alternates[lang] ?? `${ALT_MARK}${lang}\u0001`)
    .replace(/%%URL:(.*?)%%/g, "$1")
    .replace(/%%THEME%%\/assets\/img\//g, "/")
    .replace(/%%THEME%%\/assets\/media\//g, "/_next/static/media/")
    .replace(/%%MEDIA%%/g, LOCK.mediaBase);
}

// ---------- a) tree comparison ----------
const ID = /_[Rr]_[A-Za-z0-9]+_/g;
function sameWithIds(a, b, ctx) {
  const pa = a.split(ID);
  const pb = b.split(ID);
  if (pa.length !== pb.length || pa.some((x, i) => x !== pb[i])) return false;
  const ia = a.match(ID) ?? [];
  const ib = b.match(ID) ?? [];
  for (let i = 0; i < ia.length; i++) {
    const [x, y] = [ia[i], ib[i]];
    if (ctx.o2p.has(x)) {
      if (ctx.o2p.get(x) !== y) return false;
    } else {
      if (ctx.p2o.has(y)) return false;
      ctx.o2p.set(x, y);
      ctx.p2o.set(y, x);
    }
  }
  return true;
}

function normLink(value, origin) {
  let v = value.startsWith(origin) ? value.slice(origin.length) || "/" : value;
  const m = v.match(/^([^?#]*)(.*)$/);
  if (m[1].length > 1 && m[1].endsWith("/")) v = m[1].slice(0, -1) + m[2];
  return v;
}

function normStyle(value) {
  return value
    .split(";")
    .map((d) => d.trim())
    .filter(Boolean)
    .map((d) => {
      const i = d.indexOf(":");
      return `${d.slice(0, i).trim().toLowerCase()}:${d.slice(i + 1).trim()}`;
    })
    .join(";");
}

function children(node, side, isBody) {
  const out = [];
  let first = true;
  for (const c of childNodesOf(node)) {
    if (isComment(c)) continue;
    if (isElement(c)) {
      if (c.tagName === "script") continue;
      const wasFirst = first;
      first = false;
      if (isBody && wasFirst && c.tagName === "div" && attr(c, "hidden") !== null && !childNodesOf(c).some(isElement)) continue;
      if (side === "pack" && c.tagName === "template" && attr(c, "data-afd-slot") !== null) continue;
      if (c.tagName === "input" && (attr(c, "name") ?? "").startsWith("$ACTION")) continue;
      if (side === "oracle" && c.tagName === "next-route-announcer") continue;
      out.push(c);
    } else if (isText(c)) {
      const last = out[out.length - 1];
      if (last && last.text !== undefined) last.text += c.value;
      else out.push({ text: c.value });
    }
  }
  return out;
}

function attrs(el, side, origin, alternates) {
  const map = new Map();
  for (const a of el.attrs) {
    let { name, value } = a;
    if (name === "data-afd" || name === "data-afd-i" || name === "data-afd-form" || name === "nonce") continue;
    if (el.tagName === "img" && (name === "srcset" || name === "sizes")) continue;
    if (el.tagName === "input" && name === "value" && attr(el, "name") === "token") continue;
    if (el.tagName === "img" && name === "src") value = side === "pack" ? untoken(value, alternates) : unoptimized(value);
    else if (name === "href" || name === "action") value = normLink(side === "pack" ? untoken(value, alternates) : value, origin);
    else if (side === "pack" && value.includes("%%")) value = untoken(value, alternates);
    if (name === "style") value = normStyle(value);
    map.set(name, value);
  }
  return map;
}

function describe(n) {
  if (n.text !== undefined) return `text ${JSON.stringify(n.text.slice(0, 80))}`;
  const id = attr(n, "id");
  const cls = attr(n, "class");
  return `<${n.tagName}${id ? `#${id}` : ""}${cls ? `.${cls.split(/\s+/).slice(0, 2).join(".")}` : ""}>`;
}

function compareTrees(o, p, ctx, where, diffs, isBody = false) {
  const oc = children(o, "oracle", isBody);
  const pc = children(p, "pack", isBody);
  const n = Math.max(oc.length, pc.length);
  for (let i = 0; i < n && diffs.length < MAX_DIFFS_PER_PAGE; i++) {
    const a = oc[i];
    const b = pc[i];
    const at = `${where} > ${a ? describe(a) : describe(b)}[${i}]`;
    if (!a || !b) {
      diffs.push(`${at}: ${a ? "missing in the pack" : "extra in the pack"}`);
      continue;
    }
    if ((a.text !== undefined) !== (b.text !== undefined)) {
      diffs.push(`${at}: ${describe(a)} against ${describe(b)}`);
      continue;
    }
    if (a.text !== undefined) {
      if (a.text !== b.text) diffs.push(`${at}: text ${JSON.stringify(a.text.slice(0, 120))} against ${JSON.stringify(b.text.slice(0, 120))}`);
      continue;
    }
    if (a.tagName !== b.tagName || a.namespaceURI !== b.namespaceURI) {
      diffs.push(`${at}: <${a.tagName}> against <${b.tagName}>`);
      continue;
    }
    const aa = attrs(a, "oracle", ctx.origin, ctx.alternates);
    const ba = attrs(b, "pack", ctx.origin, ctx.alternates);
    for (const k of new Set([...aa.keys(), ...ba.keys()])) {
      if (!aa.has(k) || !ba.has(k)) diffs.push(`${at}: attribute ${k} ${aa.has(k) ? "missing in the pack" : "extra in the pack"}`);
      else if (ba.get(k).startsWith(ALT_MARK) && ctx.altAccept) {
        // Not found's language links: the oracle names the missing address in each language, the theme that
        // language's home. Accepted by rule (SPEC 9), counted, never silent.
        const lang = ba.get(k).slice(ALT_MARK.length, -1);
        if (aa.get(k) === ctx.altAccept[lang]) ctx.accepted.push(`${at}: ${k} ${aa.get(k)} (the missing address) against %%ALT:${lang}%% (the ${lang} home)`);
        else diffs.push(`${at}: ${k}=${JSON.stringify(aa.get(k))} against %%ALT:${lang}%%`);
      } else if (!sameWithIds(aa.get(k), ba.get(k), ctx)) diffs.push(`${at}: ${k}=${JSON.stringify(aa.get(k).slice(0, 150))} against ${JSON.stringify(ba.get(k).slice(0, 150))}`);
    }
    compareTrees(a, b, ctx, at, diffs);
  }
}

function bodyOf(html) {
  const doc = parseDocument(html);
  const htmlEl = doc.childNodes.find((x) => x.tagName === "html");
  return htmlEl.childNodes.find((x) => x.tagName === "body");
}

function packBody(rec) {
  return `<!DOCTYPE html><html><head></head><body>${frag(rec.pre)}${rec.main}${frag(rec.post)}</body></html>`;
}

function compareHead(packHead, oracleHead) {
  const diffs = [];
  const pairs = [
    ["title", packHead.title, oracleHead.title],
    ["description", packHead.description, oracleHead.description],
    ["canonical", packHead.canonical, oracleHead.canonical],
    ["alternates", JSON.stringify(packHead.alternates), JSON.stringify(oracleHead.alternates)],
    ["og", JSON.stringify(packHead.og), JSON.stringify(oracleHead.og)],
    ["preload", JSON.stringify(packHead.preload.map((p) => untoken(p.href))), JSON.stringify(oracleHead.preload.map((p) => untoken(p.href)))],
  ];
  for (const [k, a, b] of pairs) if (a !== b) diffs.push(`head ${k}: ${a} against the oracle's ${b}`);
  return diffs;
}

/** The comparator must see what it is meant to see: mutations of a pack body, each of which must be reported. */
function selfTest(oracleHtml, rec) {
  const mutations = [
    ["a class changed", (h) => h.replace(/class="([^"]+)"/, 'class="$1 afd-x"')],
    ["a text changed", (h) => h.replace(/>([^<>]{3,})</, (m, t) => `>${t.slice(1)}<`)],
    ["an element removed", (h) => h.replace(/<span\b[^>]*>[^<]*<\/span>/, "")],
    ["an attribute added", (h) => h.replace(/<a /, '<a data-x="1" ')],
    ["a link changed", (h) => h.replace(/href="%%URL:\/([^%]*)%%/, 'href="%%URL:/x$1%%')],
    ["an id swapped", (h) => h.replace(/_R_([A-Za-z0-9]+)_/, "_R_zz$1_")],
  ];
  const body = packBody(rec);
  const base = [];
  const fresh = () => ({ o2p: new Map(), p2o: new Map(), origin: "http://localhost:3202", alternates: rec.head.alternates, accepted: [] });
  compareTrees(bodyOf(oracleHtml), bodyOf(body), fresh(), "body", base, true);
  return mutations.map(([name, f]) => {
    const mutated = f(body);
    if (mutated === body) return { name, detected: null };
    const diffs = [];
    compareTrees(bodyOf(oracleHtml), bodyOf(mutated), fresh(), "body", diffs, true);
    return { name, detected: diffs.length > base.length };
  });
}

async function checkA() {
  const all = process.argv.includes("--all");
  const keys = all ? null : [...readJson(path.join(EXPORT_DIR, "sample-keys.json")), "/__not-found"];
  const selfTests = [];
  const server = await startServer("oracle", ORACLE, PORTS.oracle);
  const results = [];
  try {
    for (const lang of LANGS) {
      for (const key of keys ?? [...packs[lang].index.keys()].filter((k) => k !== "/__frame")) {
        const rec = record(lang, key);
        if (!rec) {
          results.push({ lang, key, diffs: ["not in the pack"] });
          continue;
        }
        const notFound = key === "/__not-found";
        const ctx = {
          o2p: new Map(),
          p2o: new Map(),
          origin: server.origin,
          alternates: rec.head.alternates,
          altAccept: notFound ? Object.fromEntries(LANGS.map((l) => [l, sitePathOf(l, NOT_FOUND_PAGE)])) : null,
          accepted: [],
        };
        let oracleHtml;
        let oracleStatus;
        let oracleHeadHtml;
        if (key === "/__not-found") {
          const sitePath = sitePathOf(lang, NOT_FOUND_PAGE);
          const res = await fetch(server.origin + sitePath, { redirect: "manual" });
          oracleStatus = res.status;
          oracleHeadHtml = await res.text();
          oracleHtml = await browserBody(server.origin + sitePath);
        } else {
          // Twice, as the crawl: the warm answer (the head's image preloads depend on what the process has computed).
          await (await fetch(server.origin + sitePathOf(lang, key), { redirect: "manual" })).text();
          const res = await fetch(server.origin + sitePathOf(lang, key), { redirect: "manual" });
          oracleStatus = res.status;
          oracleHtml = await res.text();
          oracleHeadHtml = oracleHtml;
        }
        const diffs = [];
        if (oracleStatus !== rec.status) diffs.push(`status ${rec.status} against the oracle's ${oracleStatus}`);
        const oracleHead = headOf(oracleHeadHtml, { mediaBase: LOCK.mediaBase }).head;
        // A 404's server head names no image: its body is drawn in the browser. The record's preloads are its frame's.
        diffs.push(...compareHead(key === "/__not-found" ? { ...rec.head, preload: [] } : rec.head, oracleHead));
        compareTrees(bodyOf(oracleHtml), bodyOf(packBody(rec)), ctx, "body", diffs, true);
        results.push({ lang, key, diffs, ids: ctx.o2p.size, accepted: ctx.accepted });
        if (selfTests.length < 2 && ["/products/zucchetti-z94281", "/collections/zucchetti-octo-x"].includes(key)) selfTests.push({ page: sitePathOf(lang, key), mutations: selfTest(oracleHtml, rec) });
      }
    }
    await checkCards(server.origin);
  } finally {
    await server.stop();
    await closeBrowser();
  }
  const differing = results.filter((r) => r.diffs.length);
  const missed = selfTests.flatMap((t) => t.mutations.filter((m) => m.detected === false).map((m) => `${t.page}: ${m.name}`));
  report.a = {
    selfTest: { tests: selfTests, missed },
    compared: results.length,
    perLang: Object.fromEntries(LANGS.map((l) => [l, results.filter((r) => r.lang === l).length])),
    pagesWithDifferences: differing.length,
    differences: differing.reduce((n, r) => n + r.diffs.length, 0),
    reactIdsMapped: results.reduce((n, r) => n + (r.ids ?? 0), 0),
    acceptedByRule: results.flatMap((r) => (r.accepted ?? []).map((a) => `${sitePathOf(r.lang, r.key)}: ${a}`)),
    details: differing.map((r) => ({ page: sitePathOf(r.lang, r.key), diffs: r.diffs })),
  };
  const tried = selfTests.flatMap((t) => t.mutations.filter((m) => m.detected !== null));
  log(`a) comparator self-test: ${tried.length - missed.length} of ${tried.length} planted differences found${missed.length ? ` (missed: ${missed.join("; ")})` : ""}`);
  if (missed.length || tried.length === 0) failed = true;
  log(`a) ${results.length} pages compared with the oracle: ${report.a.differences} differences on ${differing.length} pages (${report.a.reactIdsMapped} React ids mapped); ${report.a.acceptedByRule.length} accepted by rule`);
  for (const a of report.a.acceptedByRule) log(`   accepted: ${a}`);
  for (const d of report.a.details.slice(0, 10)) log(`   ${d.page}: ${d.diffs.slice(0, 3).join(" | ")}`);
  if (report.a.differences > 0) failed = true;
}

// ---------- the search's cards (data/search-cards-<lang>.json) against the oracle's results page ----------

/** The save toggles' items of a page of the oracle, by address: every {"item":{…}} of the page's client payload. */
function payloadItems(html) {
  const parts = [];
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) parts.push(JSON.parse(m[1]));
  const flight = parts.join("");
  const items = new Map();
  let at = 0;
  while ((at = flight.indexOf('{"item":{"id":', at)) !== -1) {
    let depth = 0;
    let end = at;
    let inString = false;
    for (; end < flight.length; end++) {
      const c = flight[end];
      if (inString) {
        if (c === "\\") end++;
        else if (c === '"') inString = false;
      } else if (c === '"') inString = true;
      else if (c === "{") depth++;
      else if (c === "}" && --depth === 0) break;
    }
    const item = JSON.parse(flight.slice(at, end + 1)).item;
    items.set(item.href, item);
    at = end + 1;
  }
  return items;
}

/** The parts of a card search-page.js sets by its place: a brand cell's number, a collection card's loading. */
function placeless(kind, html) {
  if (kind === "brand") return html.replace(/(<div class="brand-card-meta"><span>)[^<]*(<\/span>)/, "$1#$2");
  if (kind === "collection") return html.replace(/ loading="(?:eager|lazy)"/, "");
  return html;
}

const canonical = (value) => JSON.stringify(value, (k, v) => (v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v));

async function checkCards(origin) {
  const lib = await searchLib();
  const queries = readJson(path.join(EXPORT_DIR, "search-queries.json"));
  const out = { perLang: {}, differences: [], missing: [], itemDifferences: [], problems: [] };
  for (const lang of LANGS) {
    const document = lib.parseSearchDocument(readJson(path.join(DATA, `search-${lang}.json`)));
    const prepared = lib.prepareSearch(document);
    const file = searchCards[lang];
    const compared = new Set();
    let results = 0;
    for (const query of queries[lang]) {
      const res = await fetch(`${origin}${sitePathOf(lang, "/search")}?q=${encodeURIComponent(query)}`);
      const html = await res.text();
      const main = html.slice(html.indexOf("<main"), html.indexOf("</main>") + "</main>".length);
      const items = payloadItems(html);
      const paired = pairCards(lib, prepared, query, cutCards(main));
      out.problems.push(...paired.problems.map((p) => `${lang} ${p}`));
      results += paired.pairs.length;
      for (const { entry, kind, html: oracleCard } of paired.pairs) {
        const card = file.cards[entry.href];
        if (card === undefined) {
          out.missing.push(`${lang} ${JSON.stringify(query)}: ${entry.href}`);
          continue;
        }
        if (compared.has(entry.href)) continue;
        compared.add(entry.href);
        const diffs = [];
        if (card.kind !== kind) diffs.push(`kind ${card.kind} against ${kind}`);
        const ctx = { o2p: new Map(), p2o: new Map(), origin, alternates: {}, accepted: [] };
        const wrap = (h) => bodyOf(`<!DOCTYPE html><html><head></head><body>${h}</body></html>`);
        compareTrees(wrap(placeless(kind, oracleCard)), wrap(placeless(kind, card.html)), ctx, "card", diffs);
        for (const d of diffs) out.differences.push(`${lang} ${entry.href}: ${d}`);
        const oracleItem = kind === "brand" ? undefined : items.get(entry.href);
        if (canonical(card.item) !== canonical(oracleItem)) out.itemDifferences.push(`${lang} ${entry.href}: item ${canonical(card.item)?.slice(0, 120)} against ${canonical(oracleItem)?.slice(0, 120)}`);
      }
    }
    out.perLang[lang] = { queries: queries[lang].length, results, cardsCompared: compared.size, entries: document.entries.length, cardsInFile: Object.keys(file.cards).length };
  }
  report.cards = out;
  for (const lang of LANGS) {
    const p = out.perLang[lang];
    log(`a) ${lang} search cards: ${p.queries} queries, ${p.results} results on the oracle's pages, ${p.cardsCompared} distinct cards compared (${p.cardsInFile} in the file for ${p.entries} entries)`);
  }
  log(`a) search cards: ${out.missing.length} results without a card, ${out.differences.length} card differences, ${out.itemDifferences.length} item differences, ${out.problems.length} pairing problems`);
  for (const d of [...out.missing, ...out.differences, ...out.itemDifferences, ...out.problems].slice(0, 8)) log(`   ${d}`);
  if (out.missing.length || out.differences.length || out.itemDifferences.length || out.problems.length) failed = true;
}

// The oracle's page as Chromium draws it (for a 404, whose server HTML is empty).
let browser = null;
async function browserBody(url) {
  process.env.PLAYWRIGHT_BROWSERS_PATH ??= "/opt/pw-browsers";
  if (!browser) {
    const { chromium } = await import(path.join(ORACLE, "node_modules/playwright-core/index.mjs"));
    browser = await chromium.launch();
  }
  const page = await browser.newPage();
  await page.goto(url, { waitUntil: "networkidle" });
  await page.waitForSelector("main#main footer, footer.footer", { state: "attached" }).catch(() => {});
  const html = await page.evaluate(() => `<!DOCTYPE html>${document.documentElement.outerHTML}`);
  await page.close();
  return html;
}
async function closeBrowser() {
  if (browser) await browser.close();
  browser = null;
}

// ---------- b) PHP ----------
function checkB() {
  const out = execFileSync("php", [path.join(EXPORT_DIR, "verify-pack.php"), DATA], { encoding: "utf8", maxBuffer: 1 << 26 });
  const php = JSON.parse(out);
  const manifest = readJson(path.join(DATA, "manifest.json"));
  const problems = [...php.problems];
  for (const lang of LANGS) if (php.records[lang] !== manifest.counts[lang]) problems.push(`${lang}: ${php.records[lang]} records read, the manifest counts ${manifest.counts[lang]}`);
  for (const [f, v] of Object.entries(manifest.files)) {
    const bytes = fs.statSync(path.join(DATA, f)).size;
    if (bytes !== v.bytes) problems.push(`${f}: ${bytes} bytes, the manifest says ${v.bytes}`);
  }
  report.b = { ...php, problems };
  log(`b) PHP read ${php.records.el} el and ${php.records.en} en records and ${php.frags} fragments in ${php.ms} ms; ${problems.length} problems`);
  for (const p of problems.slice(0, 10)) log(`   ${p}`);
  if (problems.length) failed = true;
}

// ---------- c), d): every record and fragment ----------
function checkCD() {
  const media = new Set(readJson(path.join(ORACLE, "generated", "media-manifest.json")).files.map((f) => f.path));
  const crawlMissing = fs.existsSync(path.join(CRAWL, "crawl-report.json")) ? readJson(path.join(CRAWL, "crawl-report.json")).missing : [];
  const missingStatus = new Map(crawlMissing.map((m) => [m.path, 404]));
  const unknown = new Map(); // site path -> { from: [...], count }
  const badMedia = new Map();
  const badTheme = new Map();
  let urlTokens = 0;
  let mediaTokens = 0;
  let themeTokens = 0;
  let altTokens = 0;
  let formTokens = 0;
  const tokenLeaks = [];
  const altProblems = [];
  const absoluteStore = new Map();
  const mediaOutside = new Map();
  const scan = (html, from) => {
    for (const m of html.matchAll(/%%URL:(.*?)%%/g)) {
      urlTokens++;
      const sitePath = m[1].replace(/&amp;/g, "&");
      const { lang, key } = splitPath(sitePath);
      if (packs[lang].index.has(key) || redirectFrom.has(sitePath)) continue;
      const u = unknown.get(sitePath) ?? { count: 0, from: [] };
      u.count++;
      if (u.from.length < 3 && !u.from.includes(from)) u.from.push(from);
      unknown.set(sitePath, u);
    }
    for (const m of html.matchAll(/%%MEDIA%%([^"'\s)?#]*)/g)) {
      mediaTokens++;
      if (!m[1].startsWith("/media/")) mediaOutside.set(m[1], from);
      else if (!media.has(m[1])) badMedia.set(m[1], from);
    }
    if (html.includes(LOCK.mediaBase)) absoluteStore.set(from, (html.match(new RegExp(LOCK.mediaBase.replace(/[.]/g, "\\."), "g")) ?? []).length);
    for (const m of html.matchAll(/%%THEME%%\/([^"'\s)?#]+)/g)) {
      themeTokens++;
      if (!fs.existsSync(path.join(THEME, m[1]))) badTheme.set(m[1], from);
    }
  };
  for (const lang of LANGS) {
    for (const [key, loc] of packs[lang].index) {
      const rec = inflate(packs[lang], loc);
      const from = sitePathOf(lang, key);
      scan(rec.main, from);
      for (const p of rec.head.preload) scan(p.href, from);
      // The enquiry form's per-request token: empty in its island props too (SPEC 3.1, rule 1).
      for (const props of rec.islands?.LiveEnquiryForm ?? []) {
        formTokens++;
        if (props?.live?.token !== "") tokenLeaks.push(`${from}: LiveEnquiryForm live.token ${JSON.stringify(props?.live?.token)}`);
      }
      // %%ALT:<lang>%% in its frame: the record's alternate in that language is a key of that language (or the record
      // names none: /__frame and /__not-found, where the theme prints the language's home).
      for (const m of `${frag(rec.pre)}${rec.main}${frag(rec.post)}`.matchAll(/%%ALT:([a-z]+)%%/g)) {
        altTokens++;
        const alt = rec.head.alternates?.[m[1]];
        if (alt === undefined || alt === null) {
          if (key !== "/__frame" && key !== "/__not-found") altProblems.push(`${from}: %%ALT:${m[1]}%% but no ${m[1]} alternate`);
        } else if (!LANGS.includes(m[1]) || !packs[m[1]].index.has(splitPath(alt).key)) altProblems.push(`${from}: %%ALT:${m[1]}%% leads to ${alt}, not a key`);
      }
    }
  }
  for (const [id, loc] of frags.index) scan(inflate(frags, loc), `fragment ${id}`);
  for (const lang of LANGS) for (const [href, card] of Object.entries(searchCards[lang].cards)) scan(card.html, `search-cards-${lang} ${href}`);
  report.c = {
    urlTokens,
    altTokens,
    altProblems,
    unknownTargets: [...unknown].map(([p, v]) => ({
      path: p,
      count: v.count,
      from: v.from,
      reason: missingStatus.has(p)
        ? "answers 404 on the site (a link of the site's own)"
        : splitPath(p).key === NOT_FOUND_PAGE
          ? "the footer's language links on /__not-found: the page it was exported from, as the site links a 404's own address"
          : "not crawled",
    })),
  };
  const unexplained = report.c.unknownTargets.filter((u) => u.reason === "not crawled");
  log(`c) ${urlTokens} link tokens; ${unknown.size} targets neither a key nor a redirect source (${unexplained.length} without a reason); ${altTokens} %%ALT%% links, ${altProblems.length} problems`);
  for (const p of altProblems.slice(0, 5)) log(`   ${p}`);
  if (altProblems.length) failed = true;
  for (const u of report.c.unknownTargets.slice(0, 10)) log(`   ${u.path} (${u.count}×, ${u.reason}), e.g. from ${u.from[0]}`);
  if (unexplained.length) failed = true;
  report.b.formTokens = { checked: formTokens, notEmpty: tokenLeaks };
  log(`b) ${formTokens} LiveEnquiryForm props checked: ${tokenLeaks.length} with a token left`);
  for (const t of tokenLeaks.slice(0, 5)) log(`   ${t}`);
  if (tokenLeaks.length || formTokens === 0) failed = true;
  report.d = {
    mediaTokens,
    themeTokens,
    notInMediaManifest: [...badMedia].map(([p, f]) => ({ path: p, from: f })),
    mediaOutsideMediaFolder: [...mediaOutside].map(([p, f]) => ({ path: p, from: f })),
    absoluteStoreAddresses: [...absoluteStore].map(([f, n]) => ({ from: f, count: n })),
    missingThemeFiles: [...badTheme].map(([p, f]) => ({ path: p, from: f })),
  };
  log(
    `d) ${mediaTokens} %%MEDIA%% addresses (${badMedia.size} not in the media manifest, ${mediaOutside.size} outside /media/), ${absoluteStore.size} records or fragments still naming the picture store, ${themeTokens} %%THEME%% addresses (${badTheme.size} missing files)`,
  );
  if (badMedia.size || badTheme.size || mediaOutside.size || absoluteStore.size) failed = true;
}

// ---------- f) the enquiry: the sending form, nothing of the mail settings, the lookup data ----------
async function checkF() {
  const problems = [];
  // Every form is the sending one: live.sending in its props, and no caption saying that nothing is sent.
  const offNotes = LANGS.map((lang) => readJson(path.join(DATA, `messages-${lang}.json`)).site.enquiry.offNote);
  let forms = 0;
  const texts = []; // every record and fragment as text, for the search below
  for (const lang of LANGS) {
    for (const [key, loc] of packs[lang].index) {
      const rec = inflate(packs[lang], loc);
      const from = sitePathOf(lang, key);
      texts.push([from, JSON.stringify(rec)]);
      for (const props of rec.islands?.LiveEnquiryForm ?? []) {
        forms++;
        if (props?.live?.sending !== true) problems.push(`${from}: LiveEnquiryForm live.sending ${JSON.stringify(props?.live?.sending)}`);
      }
      for (const note of offNotes) if (rec.main.includes(note)) problems.push(`${from}: the caption «${note.slice(0, 40)}…»`);
    }
  }
  for (const [id, loc] of frags.index) texts.push([`fragment ${id}`, JSON.stringify(inflate(frags, loc))]);
  // No value of the servers' mail settings anywhere in the theme's generated files: the records and fragments inflated,
  // every other file of data/ and assets/ as it is.
  const values = [...new Set([...Object.values(EXPORT_MAIL), ...Object.values(EXPORT_MAIL).map((v) => v.split("@").pop())])];
  const files = [];
  for (const dir of [DATA, ASSETS]) for (const rel of fs.readdirSync(dir, { recursive: true })) if (fs.statSync(path.join(dir, rel)).isFile()) files.push(path.join(dir, rel));
  for (const file of files) texts.push([path.relative(THEME, file), fs.readFileSync(file).toString("latin1")]);
  const leaks = [];
  for (const [from, text] of texts) for (const value of values) if (text.includes(value)) leaks.push(`${from}: ${value}`);
  // The lookup data as PHP reads it, against what the site's own code answers now.
  const php = JSON.parse(
    execFileSync(
      "php",
      ["-r", `define('ABSPATH', $argv[1] . '/'); $d = $argv[1]; echo json_encode(array('pages' => include $d . '/enquiry-pages.php', 'selections' => include $d . '/enquiry-selections.php', 'site' => json_decode(file_get_contents($d . '/enquiry.json'), true)), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);`, DATA],
      { encoding: "utf8", maxBuffer: 1 << 28 },
    ),
  );
  const fresh = await enquiryData();
  problems.push(...fresh.problems.map((p) => `the site's lookup: ${p}`));
  const read = new Map();
  for (const part of ["pages", "selections"]) {
    for (const [sortedPath, entry] of Object.entries(php[part])) {
      if ((part === "selections") !== sortedPath.includes("?")) problems.push(`${part}: ${sortedPath} is in the wrong file`);
      read.set(sortedPath, [entry[0], entry[1] ?? sortedPath]);
    }
  }
  let differ = 0;
  for (const [sortedPath, label, key] of fresh.pages) {
    const entry = read.get(sortedPath);
    if (entry === undefined || entry[0] !== label || entry[1] !== key) {
      differ++;
      if (differ <= 5) problems.push(`${sortedPath}: the pack has ${JSON.stringify(entry ?? null)}, the site answers ${JSON.stringify([label, key])}`);
    }
    read.delete(sortedPath);
  }
  for (const sortedPath of [...read.keys()].slice(0, 5)) problems.push(`${sortedPath}: in the pack, the site answers nothing`);
  const { format, version, ...site } = php.site;
  if (format !== 1 || version !== LOCK.commit.slice(0, 8)) problems.push(`enquiry.json: format ${format}, version ${version}`);
  if (!isDeepStrictEqual(site, fresh.site)) problems.push("enquiry.json differs from what the site's code answers");
  report.f = { forms, leaks, valuesSearched: values, filesSearched: texts.length, addresses: fresh.pages.length, counts: fresh.counts, differing: differ + read.size, problems };
  log(`f) ${forms} enquiry forms, all sending: ${problems.filter((p) => p.includes("LiveEnquiryForm") || p.includes("caption")).length === 0 ? "yes" : "no"}; the mail settings' ${values.length} values searched in ${texts.length} records, fragments and files: ${leaks.length} found`);
  log(`f) lookup data: ${fresh.pages.length} addresses (${Object.entries(fresh.counts).map(([k, v]) => `${k} ${v}`).join(", ")}), ${differ + read.size} differing from the site's answers; ${problems.length} problems`);
  for (const p of [...leaks, ...problems].slice(0, 10)) log(`   ${p}`);
  if (leaks.length || problems.length || forms === 0) failed = true;
}

// ---------- e) sizes and timings ----------
function checkE() {
  const manifest = readJson(path.join(DATA, "manifest.json"));
  const dirBytes = (dir) => fs.readdirSync(dir, { recursive: true }).reduce((n, f) => n + (fs.statSync(path.join(dir, f)).isFile() ? fs.statSync(path.join(dir, f)).size : 0), 0);
  const zip = path.join(os.tmpdir(), `afoideli-${process.pid}.zip`);
  execFileSync("zip", ["-9", "-q", "-r", zip, "afoideli"], { cwd: path.dirname(THEME) });
  const zipBytes = fs.statSync(zip).size;
  fs.rmSync(zip);
  const timings = fs.existsSync(path.join(WORK, "export-timings.json")) ? readJson(path.join(WORK, "export-timings.json")) : null;
  const pack = fs.existsSync(path.join(WORK, "pack-report.json")) ? readJson(path.join(WORK, "pack-report.json")).sizes : null;
  report.e = {
    exportTimings: timings,
    dataFiles: Object.fromEntries(Object.entries(manifest.files).map(([f, v]) => [f, v.bytes])),
    dataBytes: dirBytes(DATA),
    pageRecordBytes: pack ? { withPageIslands: pack.recordsWithIslands, withoutPageIslands: pack.recordsWithoutPageIslands } : null,
    assetsBytes: Object.fromEntries(fs.readdirSync(path.join(THEME, "assets")).map((d) => [d, dirBytes(path.join(THEME, "assets", d))])),
    themeBytes: dirBytes(THEME),
    zipBytes,
  };
  log(`e) theme folder ${fmtBytes(report.e.themeBytes)} (data ${fmtBytes(report.e.dataBytes)}), zip -9 ${fmtBytes(zipBytes)}${timings ? `; export ${timings.total.toFixed(0)} s${timings.sample ? " (sample)" : ""}` : ""}`);
}

const started = Date.now();
checkB();
checkCD();
await checkF();
await checkA();
checkE();
report.seconds = (Date.now() - started) / 1000;
writeJson(path.join(WORK, "verify-report.json"), report);
log(failed ? "verify: FAILED (see .work/verify-report.json)" : "verify: all checks passed");
process.exit(failed ? 1 : 0);
