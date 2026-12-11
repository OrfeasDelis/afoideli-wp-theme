// assets: the theme's generated assets (SPEC 5), from the crawl store and the instrumented build (whose stylesheets and
// /_next/static/media/ files are byte-identical to the oracle's; the check is below):
//   assets/css/   the stylesheets the pages link, url()s rewritten (fonts to ../fonts/, build media to ../media/)
//   assets/fonts/ the font files those sheets name; manifest.fonts lists the ones the site preloads
//   assets/img/   the public/ folders pages use (their picture files)
//   assets/media/ the /_next/static/media/ files pages, kept islands' props or sheets name
//   assets/js/gen the site's logic compiled with esbuild (lib/gen.mjs)
// and .work/assets.json, which the pack reads (css ids, fonts, htmlClass) and which lists every file this step wrote.
//
// The theme's own files live beside these (assets/css/wp-content.css, the hand-written assets/js/*.js): this step
// writes only its own files, never overwrites a file it did not write (unless that file already holds exactly what it
// would write), and removes only files of its previous run's list that it no longer makes.
import fs from "node:fs";
import path from "node:path";
import { CRAWL, EXPORT_DIR, fail, LANGS, log, ORACLE, readJson, sha256, SITE, THEME, WORK, writeJson } from "./lib/common.mjs";
import { compileGen } from "./lib/gen.mjs";

const PAGES = path.join(CRAWL, "pages");
const PICTURE = /\.(jpe?g|png|webp|gif|svg|avif|pdf)$/i;
const SUMMARY = path.join(WORK, "assets.json");

function records() {
  const out = [];
  for (const lang of LANGS) {
    const dir = path.join(PAGES, lang);
    if (!fs.existsSync(dir)) fail(`no crawl store for ${lang} (npm run crawl)`);
    for (const f of fs.readdirSync(dir).sort()) out.push(readJson(path.join(dir, f)));
  }
  return out;
}

/** What this run writes: theme-relative path -> { data } or { from } (a file to copy). */
const outputs = new Map();
const emit = (rel, source) => {
  if (outputs.has(rel)) fail(`two outputs at ${rel}`);
  outputs.set(rel, source);
};

const started = Date.now();
const all = records();
const config = readJson(path.join(EXPORT_DIR, "islands.config.json"));
const kept = new Set([...config.page, ...config.shell]);

// Stylesheets: the ordered set each page links.
const sets = new Map();
for (const r of all) {
  const k = JSON.stringify(r.css);
  sets.set(k, (sets.get(k) ?? 0) + 1);
}
const sheetOrder = [];
for (const k of sets.keys()) for (const href of JSON.parse(k)) if (!sheetOrder.includes(href)) sheetOrder.push(href);
const chunk = (href) => path.join(SITE, ".next/static/chunks", href.replace(/^\/_next\/static\/chunks\//, ""));
for (const href of sheetOrder) {
  const name = href.replace(/^\/_next\/static\/chunks\//, "");
  if (!fs.readFileSync(chunk(href)).equals(fs.readFileSync(path.join(ORACLE, ".next/static/chunks", name)))) fail(`${name} differs between the instrumented build and the oracle`);
}

const fonts = new Set();
const sheetMedia = new Set();
function rewriteCss(css) {
  return css
    .replace(/\/\*# sourceMappingURL=[^*]*\*\//g, "")
    .replace(/url\((["']?)(?:\.\.\/media\/|\/_next\/static\/media\/)([^)"']+)\1\)/g, (whole, q, file) => {
      if (/\.(woff2?|ttf|otf|eot)$/i.test(file)) {
        fonts.add(file);
        return `url(${q}../fonts/${file}${q})`;
      }
      sheetMedia.add(file);
      return `url(${q}../media/${file}${q})`;
    });
}

let cssList;
let cssIdsBySet;
if (sets.size === 1) {
  // Every page links the same sheets: one file, site.css, in their order.
  emit("assets/css/site.css", { data: sheetOrder.map((href) => rewriteCss(fs.readFileSync(chunk(href), "utf8"))).join("\n") });
  cssList = [{ id: "site", file: "assets/css/site.css", from: sheetOrder }];
  cssIdsBySet = { [JSON.stringify(sheetOrder)]: ["site"] };
} else {
  // Pages link different sets: one file per sheet, each record names its files in order.
  cssList = sheetOrder.map((href, i) => {
    const name = href.replace(/^\/_next\/static\/chunks\//, "");
    emit(`assets/css/${name}`, { data: rewriteCss(fs.readFileSync(chunk(href), "utf8")) });
    return { id: `s${i}`, file: `assets/css/${name}`, from: [href] };
  });
  cssIdsBySet = Object.fromEntries([...sets.keys()].map((k) => [k, JSON.parse(k).map((href) => cssList.find((c) => c.from[0] === href).id)]));
}

// Fonts named by the sheets.
for (const f of fonts) emit(`assets/fonts/${f}`, { from: path.join(SITE, ".next/static/media", f) });
const preloaded = new Set();
for (const r of all) for (const href of r.fontPreloads ?? []) preloaded.add(href.replace(/^\/_next\/static\/media\//, ""));
for (const f of preloaded) if (!fonts.has(f)) fail(`a preloaded font is not in the sheets: ${f}`);

// Files that kept islands' props name (the scripts draw them: the saved list's pictures, the opener's photographs).
const propsImg = new Set();
const propsMedia = new Set();
const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
function scan(value) {
  if (typeof value === "string") {
    if (value.startsWith("/_next/static/media/")) propsMedia.add(value.slice("/_next/static/media/".length).split(/[?#]/)[0]);
    else if (/^\/(floor-bath|brands|categories|showrooms)\/[^/]+\.[a-z0-9]+$/i.test(value)) propsImg.add(value);
  } else if (Array.isArray(value)) value.forEach(scan);
  else if (value && typeof value === "object") Object.values(value).forEach(scan);
}
for (const r of all) {
  for (const m of (r.pre + r.main + r.post).matchAll(/<template data-afd-start="([^"]+)" data-afd-props="([^"]*)"><\/template>/g)) {
    if (kept.has(m[1])) scan(JSON.parse(decode(m[2])));
  }
}

// The search's cards (data/search-cards-<lang>.json): the files their markup and their items name.
const cardImg = new Set();
const cardMedia = new Set();
for (const lang of LANGS) {
  const file = path.join(CRAWL, `search-cards-${lang}.json`);
  if (!fs.existsSync(file)) continue;
  for (const card of Object.values(readJson(file).cards)) {
    for (const m of card.html.matchAll(/%%THEME%%\/assets\/(img|media)\/([^"'\s)?#]+)/g)) (m[1] === "img" ? cardImg : cardMedia).add(m[1] === "img" ? `/${m[2]}` : m[2]);
    if (card.item) scan(card.item);
  }
}

// assets/img: the public/ folders pages or props use, their picture files.
const folders = new Set();
for (const r of all) for (const p of r.used.img) folders.add(p.split("/")[1]);
for (const p of propsImg) folders.add(p.split("/")[1]);
for (const p of cardImg) folders.add(p.split("/")[1]);
let imgFiles = 0;
for (const folder of [...folders].sort()) {
  const src = path.join(SITE, "public", folder);
  if (!fs.existsSync(src)) fail(`pages use /${folder}/, which public/ does not have`);
  for (const f of fs.readdirSync(src, { recursive: true }).sort()) {
    const from = path.join(src, f);
    if (!fs.statSync(from).isFile() || !PICTURE.test(f)) continue;
    emit(`assets/img/${folder}/${f.split(path.sep).join("/")}`, { from });
    imgFiles++;
  }
}
for (const r of all) for (const p of r.used.img) if (!outputs.has(`assets/img${p}`)) fail(`${r.sitePath} uses ${p}, which is not a picture file of public/`);
for (const p of cardImg) if (!outputs.has(`assets/img${p}`)) fail(`a search card uses ${p}, which is not a picture file of public/`);

// assets/media: build media that pages, props or sheets name.
const media = new Set([...sheetMedia, ...propsMedia, ...cardMedia]);
for (const r of all) for (const m of r.used.media) media.add(m);
for (const m of [...media].sort()) {
  const a = path.join(SITE, ".next/static/media", m);
  const b = path.join(ORACLE, ".next/static/media", m);
  if (!fs.existsSync(a)) fail(`no build file ${m}`);
  if (!fs.existsSync(b) || sha256(fs.readFileSync(a)) !== sha256(fs.readFileSync(b))) fail(`${m} differs between the builds`);
  emit(`assets/media/${m}`, { from: a });
}

// <html class>.
const classes = new Set(all.map((r) => r.htmlClass));
if (classes.size !== 1) fail(`pages carry different <html class>: ${[...classes].join(" | ")}`);

const gen = await compileGen();
for (const g of gen) emit(`assets/js/gen/${g.file}`, { data: g.code });

// Write: only this step's own files. A file it did not write before is never overwritten (unless identical).
const previous = fs.existsSync(SUMMARY) ? (readJson(SUMMARY).generated ?? []) : [];
const previousSet = new Set(previous);
const bytesOf = (source) => (source.data !== undefined ? Buffer.from(source.data) : fs.readFileSync(source.from));
let written = 0;
for (const [rel, source] of outputs) {
  const file = path.join(THEME, rel);
  const data = bytesOf(source);
  if (fs.existsSync(file)) {
    const existing = fs.readFileSync(file);
    if (existing.equals(data)) continue;
    if (!previousSet.has(rel)) fail(`${rel} exists and the exporter did not write it (.work/assets.json does not list it): move it away, then run again`);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, data);
  written++;
}
// Remove what the previous run wrote and this one no longer makes, and the folders that leaves empty.
let removed = 0;
for (const rel of previous) {
  if (outputs.has(rel)) continue;
  const file = path.join(THEME, rel);
  if (!fs.existsSync(file)) continue;
  fs.rmSync(file);
  removed++;
  for (let dir = path.dirname(file); dir.startsWith(path.join(THEME, "assets") + path.sep) && fs.readdirSync(dir).length === 0; dir = path.dirname(dir)) fs.rmdirSync(dir);
}

const bytesBy = {};
for (const [rel, source] of outputs) {
  const top = rel.split("/")[1] === "js" ? "js/gen" : rel.split("/")[1];
  bytesBy[top] = (bytesBy[top] ?? 0) + bytesOf(source).length;
}
const summary = {
  css: cssList,
  cssIdsBySet,
  fonts: [...fonts].sort(),
  preloadedFonts: [...preloaded].sort(),
  htmlClass: [...classes][0],
  img: { folders: [...folders].sort(), files: imgFiles },
  media: [...media].sort(),
  gen: gen.map(({ code, ...rest }) => rest),
  bytes: bytesBy,
  generated: [...outputs.keys()].sort(),
};
writeJson(SUMMARY, summary);
log(
  `assets: ${cssList.length} css file(s) from ${sheetOrder.length} sheet(s) in ${sets.size} set(s), ${fonts.size} fonts (${preloaded.size} preloaded), ${imgFiles} pictures in ${folders.size} public folders, ${media.size} build media, ${gen.length} compiled scripts; ${outputs.size} files (${written} written, ${removed} stale removed), in ${((Date.now() - started) / 1000).toFixed(1)} s`,
);
