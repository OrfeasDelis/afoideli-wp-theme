// crawl: fetches every page of the instrumented site from `next start` (port 3201), breadth-first from / and /en over
// <a>/<area> links, at most 6 requests in flight, and stores each answer raw under .work/crawl/raw/ (status, the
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
  const enqueue = (p, from) => {
    if (seen.has(p)) return;
    seen.set(p, from);
    queue.push(p);
  };
  const seeds = seedsFile ? readJson(seedsFile) : ["/", "/en"];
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
    storeRaw({ sitePath, lang, key, status: res.status, headers: res.headers, html: res.body });
    pages++;
    if (follow) {
      const { links } = processPage(res.body, { mediaBase: LOCK.mediaBase });
      for (const l of links) enqueue(l, sitePath);
    }
    if (pages % 200 === 0) log(`${pages} pages, ${queue.length} queued, ${((Date.now() - started) / 1000).toFixed(0)} s`);
  }

  try {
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

    // The Not found page of each language. An address that does not exist must answer 404, but its server HTML has
    // an empty body (Next.js sends the not-found tree only to the browser), so the record is the exporter's route that
    // renders the same not-found.tsx as a page (runtime/not-found-page.tsx); their titles must agree.
    const titleOf = (html) => html.match(/<title>([^<]*)<\/title>/)?.[1] ?? null;
    for (const lang of LANGS) {
      const missingPath = lang === "el" ? MISSING : `/en${MISSING}`;
      const missingRes = await fetchPage(origin, missingPath);
      if (missingRes.status !== 404) fail(`${missingPath} answered ${missingRes.status}, expected 404`);
      const sitePath = lang === "el" ? NOT_FOUND_PAGE : `/en${NOT_FOUND_PAGE}`;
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
  } finally {
    await server.stop();
  }
  const seconds = (Date.now() - started) / 1000;
  writeJson(path.join(CRAWL, "redirects.json"), redirects);
  writeJson(path.join(CRAWL, "crawl-report.json"), { seconds, pages, seeds: seedsFile ?? null, redirects: redirects.length, missing, others });
  log(`crawled ${pages} pages, ${redirects.length} redirects, ${missing.length} not found, ${others.length} other answers, in ${seconds.toFixed(0)} s`);
}

/** Processes every raw page into the crawl store, and writes the islands report. */
function processAll() {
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
  const report = [...islands.values()].sort((a, b) => b.propsBytes - a.propsBytes);
  writeJson(path.join(CRAWL, "islands-report.json"), { pages: counts, islands: report });
  writeJson(path.join(CRAWL, "process-report.json"), { counts, htmlClasses: [...htmlClasses], problems });
  log(`processed ${Object.entries(counts).map(([l, n]) => `${n} ${l}`).join(", ")} pages in ${((Date.now() - started) / 1000).toFixed(1)} s; ${islands.size} island names; ${problems.length} problems`);
  if (problems.length) for (const p of problems.slice(0, 20)) log(`  ${p.path}: ${p.problem}`);
}

if (!processOnly) await crawl();
processAll();
