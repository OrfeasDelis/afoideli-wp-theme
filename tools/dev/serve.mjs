// A test stand for the theme, not a product: serves pack pages as SPEC 6 says the theme prints them, so the scripts of
// theme/afoideli/assets/js can be run and tested before WordPress is there. Reads the pack (theme/afoideli/data), prints
// <!DOCTYPE html>, <html lang class>, a head with the title and the stylesheets, then pre, main and post with their
// tokens replaced (SPEC 7 with slash: true), the two JSON blocks and the scripts with defer, chosen as the theme chooses
// them (SPEC 8): by assets/js/scripts.json, read on every request, its core files, then the files of each island the
// record holds and of its key, each once and only when the file exists; without a map, assets/js/gen/*.js, core.js,
// then the page's own files. /theme/… serves theme/afoideli/…; /en and /en/… are English; an address without its
// trailing slash answers 301 to the slash form; a path of redirects.json answers 301; an unknown key answers
// /__not-found with status 404. data/search-cards-<lang>.json comes from .work/dev when the pack has none.
//
//   node tools/dev/serve.mjs [--port=3205] [--theme=theme/afoideli]
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const THEME = path.resolve(ROOT, process.argv.find((a) => a.startsWith("--theme="))?.slice(8) ?? "theme/afoideli");
const DATA = path.join(THEME, "data");
/** The stand-in for the cards the exporter does not make yet (tools/dev/search-cards.mjs), served when the pack has none. */
const STAND_IN = path.join(ROOT, ".work", "dev");
const PORT = Number(process.argv.find((a) => a.startsWith("--port="))?.slice(7) ?? process.env.PORT ?? 3205);

const TYPES = {
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".woff2": "font/woff2",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".avif": "image/avif",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".pdf": "application/pdf",
  ".txt": "text/plain; charset=utf-8",
};
/** Without a scripts map: page files and the islands that make a record load them; search-page.js goes with the key /search. */
const PAGE_FILES = [{ file: "home.js", islands: ["Hero", "BrandLine", "HomeBrowse"] }];
const SEARCH_KEY = "/search";
const SCRIPTS_DIR = path.join(THEME, "assets", "js");
const SCRIPTS_MAP = path.join(SCRIPTS_DIR, "scripts.json");

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

/** `'<key>' => [offset, length],` lines of an .idx.php, as a Map. */
function readIndex(file) {
  const index = new Map();
  const line = /^'((?:[^'\\]|\\.)*)' => \[(\d+), (\d+)\],$/gmu;
  for (const [, key, offset, length] of fs.readFileSync(file, "utf8").matchAll(line)) {
    index.set(key.replace(/\\(['\\])/gu, "$1"), [Number(offset), Number(length)]);
  }
  return index;
}

/** One record of a pack: raw DEFLATE of UTF-8 JSON. */
function readRecord(pack, [offset, length]) {
  return JSON.parse(zlib.inflateRawSync(pack.subarray(offset, offset + length)).toString("utf8"));
}

const manifest = readJson(path.join(DATA, "manifest.json"));
const frags = { index: readIndex(path.join(DATA, "frags.idx.php")), pack: fs.readFileSync(path.join(DATA, "frags.pack")) };
const pages = Object.fromEntries(
  manifest.langs.map((lang) => [lang, { index: readIndex(path.join(DATA, `pages-${lang}.idx.php`)), pack: fs.readFileSync(path.join(DATA, `pages-${lang}.pack`)) }]),
);
const redirects = new Map(readJson(path.join(DATA, "redirects.json")).map(({ from, to }) => [from, to]));
const genScripts = fs.readdirSync(path.join(THEME, "assets/js/gen")).filter((name) => name.endsWith(".js")).sort();

const fragment = (id) => readRecord(frags.pack, frags.index.get(id));
const escapeHtml = (text) => String(text).replace(/[&<>"]/gu, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** JSON safe inside a script element, as wp_json_encode leaves it. */
const scriptJson = (value) => JSON.stringify(value).replace(/[<>&\u2028\u2029]/gu, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`);

/** SPEC 7 with a permalink structure ending in /: the WordPress address of a site path (query and hash kept). */
function wpUrl(home, sitePath) {
  const cut = sitePath.search(/[?#]/u);
  const pathPart = cut === -1 ? sitePath : sitePath.slice(0, cut);
  const rest = cut === -1 ? "" : sitePath.slice(cut);
  return `${home}${pathPart === "/" ? "/" : `${pathPart}/`}${rest}`;
}

/** A fragment with its tokens replaced (SPEC 3.1, SPEC 7); `record` gives %%ALT:<lang>%% its page in that language. */
function render(html, ctx, record) {
  const alternates = record?.head?.alternates ?? {};
  return html
    .replace(/%%URL:(.*?)%%/gu, (_, sitePath) => wpUrl(ctx.home, sitePath))
    .replace(/%%ALT:([a-z-]+)%%/gu, (_, lang) => wpUrl(ctx.home, typeof alternates[lang] === "string" ? alternates[lang] : lang === "en" ? "/en" : "/"))
    .replaceAll("%%THEME%%", ctx.theme)
    .replaceAll("%%MEDIA%%", manifest.mediaBase);
}

/**
 * The script files of a record, relative to assets/js, as inc/enqueue.php lists them (afoideli_script_files): the map's
 * core files, the files of each island the record holds, in the map's order, and those of its key; each once, and only
 * files that exist. The map is read on every request, so a change to it shows without a restart.
 */
function scriptFiles(record) {
  let map = null;
  try {
    map = readJson(SCRIPTS_MAP);
  } catch {
    map = null;
  }
  const islands = Object.keys(record.islands ?? {});
  const list = (value) => (Array.isArray(value) ? value.filter((file) => typeof file === "string") : []);
  let files;
  if (map === null || typeof map !== "object") {
    files = [...genScripts.map((name) => `gen/${name}`), "core.js", ...PAGE_FILES.filter(({ islands: names }) => names.some((name) => islands.includes(name))).map(({ file }) => file)];
    if (record.key === SEARCH_KEY) files.push("search-page.js");
  } else {
    files = list(map.core);
    for (const [name, own] of Object.entries(map.islands ?? {})) if (islands.includes(name)) files.push(...list(own));
    files.push(...list((map.keys ?? {})[record.key]));
  }
  return [...new Set(files)].filter((file) => file.endsWith(".js") && fs.existsSync(path.join(SCRIPTS_DIR, file)));
}

function page(record, lang, ctx) {
  const config = {
    lang,
    home: ctx.home,
    theme: ctx.theme,
    media: manifest.mediaBase,
    slash: true,
    data: `${ctx.theme}/data`,
    version: manifest.version ?? manifest.site.commit.slice(0, 8),
    stage: manifest.site.stage,
    key: record.key,
    contacts: readJson(path.join(DATA, `shell-${lang}.json`)).EnquirySiteProvider?.value?.contacts,
  };
  const sheets = (record.css ?? []).map((id) => manifest.css.find((sheet) => sheet.id === id)).filter(Boolean);
  const scripts = scriptFiles(record);
  return [
    "<!DOCTYPE html>",
    `<html lang="${lang}" class="${escapeHtml(manifest.htmlClass)}"><head><meta charset="utf-8"/>`,
    '<meta name="viewport" content="width=device-width, initial-scale=1"/>',
    `<title>${escapeHtml(record.head.title)}</title>`,
    ...sheets.map((sheet) => `<link rel="stylesheet" href="${ctx.theme}/${sheet.file}"/>`),
    `<link rel="stylesheet" href="${ctx.theme}/assets/css/menu.css"/>`,
    ...(record.key === "/contact" ? [`<link rel="stylesheet" href="${ctx.theme}/assets/css/contact.css"/>`] : []),
    ...(record.key === "/" ? [`<link rel="stylesheet" href="${ctx.theme}/assets/css/home.css"/>`] : []),
    "</head><body>",
    render(fragment(record.pre), ctx, record),
    render(record.main, ctx, record),
    render(fragment(record.post), ctx, record),
    `<script type="application/json" id="afoideli-config">${scriptJson(config)}</script>`,
    `<script type="application/json" id="afoideli-islands">${scriptJson(record.islands ?? {})}</script>`,
    ...scripts.map((file) => `<script defer src="${ctx.theme}/assets/js/${file}?v=${config.version}"></script>`),
    "</body></html>",
  ].join("");
}

function sendFile(res, file) {
  fs.readFile(file, (error, body) => {
    if (error) {
      res.writeHead(404, { "content-type": "text/plain" }).end("not found");
      return;
    }
    res.writeHead(200, { "content-type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-cache" }).end(body);
  });
}

function handle(req, res) {
  const url = new URL(req.url, `http://${req.headers.host ?? `localhost:${PORT}`}`);
  const ctx = { home: url.origin, theme: `${url.origin}/theme` };
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    res.writeHead(400).end();
    return;
  }
  if (pathname.startsWith("/theme/")) {
    const file = path.join(THEME, path.normalize(pathname.slice("/theme".length)));
    const standIn = /^\/theme\/data\/(search-cards-(?:el|en)\.json)$/u.exec(pathname);
    if (!file.startsWith(`${THEME}${path.sep}`)) res.writeHead(403).end();
    else sendFile(res, standIn !== null && !fs.existsSync(file) ? path.join(STAND_IN, standIn[1]) : file);
    return;
  }
  if (!pathname.endsWith("/")) {
    res.writeHead(301, { location: `${url.pathname}/${url.search}` }).end();
    return;
  }
  const sitePath = pathname === "/" ? "/" : pathname.slice(0, -1);
  const english = sitePath === "/en" || sitePath.startsWith("/en/");
  const lang = english ? "en" : "el";
  const key = english ? sitePath.slice(3) || "/" : sitePath;
  if (redirects.has(sitePath)) {
    res.writeHead(301, { location: wpUrl(ctx.home, redirects.get(sitePath)) }).end();
    return;
  }
  const { index, pack } = pages[lang];
  const known = !key.startsWith("/__") && index.has(key);
  const record = readRecord(pack, index.get(known ? key : "/__not-found"));
  const body = page(record, lang, ctx);
  res.writeHead(known ? 200 : 404, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(req.method === "HEAD" ? undefined : body);
}

http.createServer(handle).listen(PORT, "localhost", () => {
  console.log(`dev server: http://localhost:${PORT} (pid ${process.pid})`);
});
