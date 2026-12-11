// crawl: fetches every page of the instrumented site from `next start` (port 3201), breadth-first from / and /en (and
// /search, which no link leads to) over <a>/<area> links, at most 6 requests in flight, each page twice (the second,
// warm answer is kept), and stores each answer raw under .work/crawl/raw/ (status, the
// headers that matter, the HTML, gzipped), so later steps never need the server. Every internal 3xx goes to
// .work/crawl/redirects.json. It also fetches each language's Not found page (an address that does not exist) and its
// search list (the address the search fields are given). Each page is then processed (lib/page.mjs) into a crawl-store
// record under .work/crawl/pages/<lang>/, island markers still in place, and .work/crawl/islands-report.json is written.
//
//   node tools/export/crawl.mjs                 the whole site
//   node tools/export/crawl.mjs --seeds=<file>  only the site paths listed in a JSON file (no following of links)
//   node tools/export/crawl.mjs --process-only  re-process the raw store, without a server
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { CRAWL, fail, keyFile, LANGS, LOCK, log, PORTS, readJson, sitePathOf, SITE, splitPath, writeJson } from "./lib/common.mjs";
import { cardItem, coveringQueries, cutCards, pairCards, stripMarkers } from "./lib/cards.mjs";
import { searchLib } from "./lib/gen.mjs";
import { processPage } from "./lib/page.mjs";
import { startServer } from "./lib/server.mjs";

const args = process.argv.slice(2);
const processOnly = args.includes("--process-only");
const seedsFile = args.find((a) => a.startsWith("--seeds="))?.slice(8);
const CONCURRENCY = 6;
const RAW = path.join(CRAWL, "raw");
const PAGES = path.join(CRAWL, "pages");
const MISSING = "/afd-export-no-such-page";
export const NOT_FOUND_PAGE = "/afd-export-not-found";
const KEPT_HEADERS = ["content-type", "location", "link", "x-robots-tag", "content-security-policy", "cache-control", "etag", "vary"];

function rawFile(lang, key) {
  return path.join(RAW, lang, `${keyFile(key)}.json.gz`);
}

function storeRaw(entry) {
  const file = rawFile(entry.lang, entry.key);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, zlib.gzipSync(JSON.stringify(entry), { level: 4 }));
}

function readRaw(file) {
  return JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString("utf8"));
}

/** A Location header as a site path, query and hash kept; null when it leaves the site. */
function locationPath(location, origin) {
  const u = new URL(location, `${origin}/`);
  if (u.origin !== origin) return null;
  return u.pathname + u.search + u.hash;
}

async function fetchPage(origin, sitePath) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(origin + sitePath, { redirect: "manual", headers: { "accept-encoding": "gzip" } });
      const headers = {};
      for (const h of KEPT_HEADERS) if (res.headers.get(h) !== null) headers[h] = res.headers.get(h);
      const body = await res.text();
      return { status: res.status, headers, body };
    } catch (error) {
      if (attempt >= 3) throw error;
      await new Promise((r) => setTimeout(r, 500 * attempt));
    }
  }
}

async function crawl() {
  const server = await startServer("site", SITE, PORTS.site);
  const origin = server.origin;
  const started = Date.now();
  fs.rmSync(RAW, { recursive: true, force: true });
  const seen = new Map(); // site path -> first referrer
  const queue = [];
  const redirects = [];
  const missing = [];
  const others = [];
  let pages = 0;
  const probed = { redirects: 0, orphans: [], notFound: 0 };
  const enqueue = (p, from) => {
    if (seen.has(p)) return;
    seen.set(p, from);
    queue.push(p);
  };
  // /search is a page no link leads to (the search fields and form lead to it with a query): a seed of its own.
  const seeds = seedsFile ? readJson(seedsFile) : ["/", "/en", "/search", "/en/search"];
  for (const s of seeds) enqueue(s, null);
  const follow = !seedsFile;

  async function visit(sitePath) {
    const { lang, key } = splitPath(sitePath);
    const res = await fetchPage(origin, sitePath);
    if (res.status >= 300 && res.status < 400) {
      const to = locationPath(res.headers.location ?? "", origin);
      redirects.push({ from: sitePath, to: to ?? res.headers.location, status: res.status, external: to === null, referrer: seen.get(sitePath) });
      if (to !== null && follow) enqueue(to.split(/[?#]/)[0], sitePath);
      return;
    }
    if (res.status === 404) {
      missing.push({ path: sitePath, referrer: seen.get(sitePath) });
      return;
    }
    const type = res.headers["content-type"] ?? "";
    if (res.status !== 200 || !type.startsWith("text/html")) {
      others.push({ path: sitePath, status: res.status, type, referrer: seen.get(sitePath) });
      return;
    }
    // The page again: the answer kept is the warm one. The head's image preloads depend on what the server process has
    // already computed (its first answers for a language preload more images); warm answers are the same every time and
    // the same as the oracle's.
    const warm = await fetchPage(origin, sitePath);
    if (warm.status !== 200) {
      others.push({ path: sitePath, status: warm.status, type, referrer: seen.get(sitePath), note: "answered 200, then not" });
      return;
    }
    storeRaw({ sitePath, lang, key, status: warm.status, headers: warm.headers, html: warm.body });
    pages++;
    if (follow) {
      const { links } = processPage(res.body, { mediaBase: LOCK.mediaBase });
      for (const l of links) enqueue(l, sitePath);
    }
    if (pages % 200 === 0) log(`${pages} pages, ${queue.length} queued, ${((Date.now() - started) / 1000).toFixed(0)} s`);
  }

  async function drain() {
    const running = new Set();
    while (queue.length > 0 || running.size > 0) {
      while (queue.length > 0 && running.size < CONCURRENCY) {
        const p = queue.shift();
        const job = visit(p)
          .catch((error) => others.push({ path: p, error: String(error?.stack ?? error) }))
          .finally(() => running.delete(job));
        running.add(job);
      }
      if (running.size > 0) await Promise.race(running);
    }
  }

  try {
    await drain();

    // Record addresses no link reached: every record's page address in both languages (and a kitchen composition's
    // /kitchens/ address, once its /products/ address redirects). A 3xx is a redirect the theme must know; a 200 is a
    // page nothing links to, stored and reported; a 404 is nothing.
    if (follow) {
      const records = (folder) => fs.readdirSync(path.join(SITE, "content", folder)).filter((f) => f.endsWith(".json")).map((f) => readJson(path.join(SITE, "content", folder, f)));
      const candidates = [];
      for (const [folder, route] of [["products", "products"], ["collections", "collections"], ["brands", "brands"], ["showrooms", "showrooms"]]) {
        for (const rec of records(folder)) if (typeof rec.slug === "string") for (const lang of LANGS) candidates.push(sitePathOf(lang, `/${route}/${rec.slug}`));
      }
      const probe = async (sitePath) => {
        if (seen.has(sitePath)) return null;
        seen.set(sitePath, "(probe)");
        const before = redirects.length;
        const pagesBefore = pages;
        const missingBefore = missing.length;
        await visit(sitePath);
        if (redirects.length > before) probed.redirects++;
        if (pages > pagesBefore) probed.orphans.push(sitePath);
        if (missing.length > missingBefore) {
          missing.pop(); // a record address that is not a page: not a broken link
          probed.notFound++;
        }
        return redirects.length > before ? redirects[redirects.length - 1] : null;
      };
      const kitchens = [];
      for (let i = 0; i < candidates.length; i += CONCURRENCY) {
        const done = await Promise.all(candidates.slice(i, i + CONCURRENCY).map(probe));
        for (const r of done) if (r && r.from.includes("/products/")) kitchens.push(r.from.replace("/products/", "/kitchens/"));
      }
      for (let i = 0; i < kitchens.length; i += CONCURRENCY) await Promise.all(kitchens.slice(i, i + CONCURRENCY).map(probe));
      await drain(); // what the pages no link reached link to
      log(`probed ${candidates.length + kitchens.length} record addresses: ${probed.redirects} redirect, ${probed.orphans.length} pages no link reached, ${probed.notFound} not found`);
    }

    // The Not found page of each language. An address that does not exist must answer 404, but its server HTML has
    // an empty body (Next.js sends the not-found tree only to the browser), so the record is the exporter's route that
    // renders the same not-found.tsx as a page (runtime/not-found-page.tsx); their titles must agree.
    const titleOf = (html) => html.match(/<title>([^<]*)<\/title>/)?.[1] ?? null;
    for (const lang of LANGS) {
      const missingPath = lang === "el" ? MISSING : `/en${MISSING}`;
      const missingRes = await fetchPage(origin, missingPath);
      if (missingRes.status !== 404) fail(`${missingPath} answered ${missingRes.status}, expected 404`);
      const sitePath = lang === "el" ? NOT_FOUND_PAGE : `/en${NOT_FOUND_PAGE}`;
      await fetchPage(origin, sitePath);
      const res = await fetchPage(origin, sitePath);
      if (res.status !== 200) fail(`${sitePath} answered ${res.status}, expected 200 (is the copy instrumented?)`);
      if (titleOf(res.body) !== titleOf(missingRes.body)) fail(`${sitePath} is titled ${titleOf(res.body)}, a 404 ${titleOf(missingRes.body)}`);
      storeRaw({ sitePath, lang, key: "/__not-found", status: 404, headers: res.headers, html: res.body, missing: { path: missingPath, status: missingRes.status } });
    }

    // The search list of each language: the address FrameNav hands the search fields.
    for (const lang of LANGS) {
      const home = readRaw(rawFile(lang, "/"));
      const m = home.html.match(/<template data-afd-start="FrameNav" data-afd-props="([^"]*)"/);
      if (!m) fail(`no FrameNav marker on ${sitePathOf(lang, "/")}`);
      const props = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&"));
      const index = props.search?.index;
      if (typeof index !== "string") fail(`FrameNav on ${lang} carries no search.index`);
      const res = await fetchPage(origin, index);
      if (res.status !== 200) fail(`${index} answered ${res.status}`);
      fs.mkdirSync(RAW, { recursive: true });
      fs.writeFileSync(path.join(RAW, `search-${lang}.json`), JSON.stringify({ address: index, headers: res.headers, body: res.body }));
    }

    // The results page (/search?q=) for queries that together find every entry of the search list: the cards
    // search-page.js draws (data/search-cards-<lang>.json) are cut from them when the store is processed.
    const lib = await searchLib();
    for (const lang of LANGS) {
      const document = lib.parseSearchDocument(JSON.parse(JSON.parse(fs.readFileSync(path.join(RAW, `search-${lang}.json`), "utf8")).body));
      if (document === null) fail(`the ${lang} search list is not one`);
      const queries = coveringQueries(lib, lib.prepareSearch(document), document.entries);
      const answers = [];
      for (let i = 0; i < queries.length; i += CONCURRENCY) {
        answers.push(
          ...(await Promise.all(
            queries.slice(i, i + CONCURRENCY).map(async (query) => {
              const res = await fetchPage(origin, `${sitePathOf(lang, "/search")}?q=${encodeURIComponent(query)}`);
              if (res.status !== 200) fail(`/search?q=${query} (${lang}) answered ${res.status}`);
              return { query, status: res.status, html: res.body };
            }),
          )),
        );
      }
      fs.writeFileSync(path.join(RAW, `search-pages-${lang}.json.gz`), zlib.gzipSync(JSON.stringify(answers), { level: 4 }));
      log(`${lang}: ${queries.length} results pages for the search's cards`);
    }
  } finally {
    await server.stop();
  }
  const seconds = (Date.now() - started) / 1000;
  writeJson(path.join(CRAWL, "redirects.json"), redirects);
  writeJson(path.join(CRAWL, "crawl-report.json"), { seconds, pages, seeds: seedsFile ?? null, redirects: redirects.length, missing, others, probed });
  log(`crawled ${pages} pages, ${redirects.length} redirects, ${missing.length} not found, ${others.length} other answers, in ${seconds.toFixed(0)} s`);
}

/**
 * The results pages' cards, by entry address: { cards: { href: { kind, html, item? } }, coverage }. A card is the first
 * one met for its entry; `html` in pack form without island markers, `item` its save toggle's props.
 */
async function searchCards(lang, lib) {
  const raw = path.join(RAW, `search-pages-${lang}.json.gz`);
  const document = lib.parseSearchDocument(JSON.parse(JSON.parse(fs.readFileSync(path.join(RAW, `search-${lang}.json`), "utf8")).body));
  const prepared = lib.prepareSearch(document);
  const cards = {};
  const problems = [];
  const answers = fs.existsSync(raw) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(raw)).toString("utf8")) : [];
  for (const { query, html } of answers) {
    const { main } = processPage(html, { mediaBase: LOCK.mediaBase });
    const paired = pairCards(lib, prepared, query, cutCards(main));
    problems.push(...paired.problems);
    for (const { entry, kind, html: card } of paired.pairs) {
      if (cards[entry.href] !== undefined) continue;
      const item = kind === "brand" ? null : cardItem(card);
      cards[entry.href] = item === null ? { kind, html: stripMarkers(card) } : { kind, html: stripMarkers(card), item };
    }
  }
  const missing = document.entries.filter((e) => cards[e.href] === undefined).map((e) => ({ href: e.href, kind: e.kind, name: e.name }));
  return { cards, coverage: { queries: answers.length, entries: document.entries.length, withCard: document.entries.length - missing.length, missing, problems } };
}

/** Processes every raw page into the crawl store, and writes the islands report. */
async function processAll() {
  const started = Date.now();
  fs.rmSync(PAGES, { recursive: true, force: true });
  const islands = new Map(); // name -> { pages, instances, propsBytes, maxPropsBytes, perLang }
  const problems = [];
  const htmlClasses = new Set();
  const counts = {};
  for (const lang of LANGS) {
    const dir = path.join(RAW, lang);
    if (!fs.existsSync(dir)) continue;
    counts[lang] = 0;
    for (const f of fs.readdirSync(dir).sort()) {
      const raw = readRaw(path.join(dir, f));
      let page;
      try {
        page = processPage(raw.html, { mediaBase: LOCK.mediaBase });
      } catch (error) {
        problems.push({ path: raw.sitePath, problem: `processing failed: ${error.message}` });
        continue;
      }
      htmlClasses.add(page.htmlClass);
      if (page.htmlLang !== lang) problems.push({ path: raw.sitePath, problem: `<html lang="${page.htmlLang}">` });
      for (const p of page.problems) problems.push({ path: raw.sitePath, problem: p });
      const record = {
        key: raw.key,
        lang,
        sitePath: raw.sitePath,
        status: raw.status,
        head: page.head,
        css: page.css,
        fontPreloads: (raw.headers.link ?? "").split(/,\s*(?=<)/).filter((l) => /rel=preload/.test(l) && /as="?font/.test(l)).map((l) => l.match(/^<([^>]+)>/)[1]),
        htmlClass: page.htmlClass,
        enquiryForms: page.enquiryForms,
        used: page.used,
        pre: page.pre,
        main: page.main,
        post: page.post,
      };
      writeJson(path.join(PAGES, lang, `${keyFile(raw.key)}.json`), record, false);
      counts[lang]++;
      // Islands met: names, pages, instances, props size.
      const body = page.pre + page.main + page.post;
      const seenHere = new Set();
      for (const m of body.matchAll(/<template data-afd-start="([^"]+)" data-afd-props="([^"]*)"><\/template>/g)) {
        const name = m[1];
        const bytes = Buffer.byteLength(m[2].replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">"));
        const s = islands.get(name) ?? { name, pages: 0, instances: 0, propsBytes: 0, maxPropsBytes: 0, examples: [] };
        s.instances++;
        s.propsBytes += bytes;
        s.maxPropsBytes = Math.max(s.maxPropsBytes, bytes);
        if (!seenHere.has(name)) {
          s.pages++;
          seenHere.add(name);
          if (s.examples.length < 3) s.examples.push(raw.sitePath);
        }
        islands.set(name, s);
      }
    }
  }
  // The search's cards.
  const lib = await searchLib();
  const cardCoverage = {};
  for (const lang of LANGS) {
    if (!fs.existsSync(path.join(RAW, `search-${lang}.json`))) continue;
    const { cards, coverage } = await searchCards(lang, lib);
    writeJson(path.join(CRAWL, `search-cards-${lang}.json`), { cards, coverage }, false);
    cardCoverage[lang] = { queries: coverage.queries, entries: coverage.entries, withCard: coverage.withCard, missing: coverage.missing.length, problems: coverage.problems.length };
    for (const p of coverage.problems) problems.push({ path: sitePathOf(lang, "/search"), problem: `cards: ${p}` });
    log(`${lang}: cards for ${coverage.withCard} of ${coverage.entries} search entries from ${coverage.queries} results pages${coverage.missing.length ? `; none for ${coverage.missing.slice(0, 5).map((m) => m.href).join(", ")}` : ""}`);
  }
  const report = [...islands.values()].sort((a, b) => b.propsBytes - a.propsBytes);
  writeJson(path.join(CRAWL, "islands-report.json"), { pages: counts, islands: report });
  writeJson(path.join(CRAWL, "process-report.json"), { counts, htmlClasses: [...htmlClasses], cards: cardCoverage, problems });
  log(`processed ${Object.entries(counts).map(([l, n]) => `${n} ${l}`).join(", ")} pages in ${((Date.now() - started) / 1000).toFixed(1)} s; ${islands.size} island names; ${problems.length} problems`);
  if (problems.length) for (const p of problems.slice(0, 20)) log(`  ${p.path}: ${p.problem}`);
}

if (!processOnly) await crawl();
await processAll();
