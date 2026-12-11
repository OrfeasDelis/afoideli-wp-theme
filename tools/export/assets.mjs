// assets: the theme's generated assets (SPEC 5), from the crawl store and the instrumented build (whose stylesheets and
// /_next/static/media/ files are byte-identical to the oracle's; the check is below):
//   assets/css/   the stylesheets the pages link, url()s rewritten (fonts to ../fonts/, build media to ../media/)
//   assets/fonts/ the font files those sheets name; manifest.fonts lists the ones the site preloads
//   assets/img/   the public/ folders pages use (their picture files)
//   assets/media/ the /_next/static/media/ files pages, kept islands' props or sheets name
//   assets/js/gen the site's logic compiled with esbuild (lib/gen.mjs)
// and .work/assets.json, which the pack reads (css ids, fonts, htmlClass).
import fs from "node:fs";
import path from "node:path";
import { ASSETS, CRAWL, EXPORT_DIR, fail, LANGS, log, ORACLE, readJson, sha256, SITE, WORK, writeJson } from "./lib/common.mjs";
import { compileGen } from "./lib/gen.mjs";

const PAGES = path.join(CRAWL, "pages");
const PICTURE = /\.(jpe?g|png|webp|gif|svg|avif|pdf)$/i;

function records() {
  const out = [];
  for (const lang of LANGS) {
    const dir = path.join(PAGES, lang);
    if (!fs.existsSync(dir)) fail(`no crawl store for ${lang} (npm run crawl)`);
    for (const f of fs.readdirSync(dir).sort()) out.push(readJson(path.join(dir, f)));
  }
  return out;
}

function emptyDir(dir) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
}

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
for (const href of sheetOrder) {
  const name = href.replace(/^\/_next\/static\/chunks\//, "");
  const a = fs.readFileSync(path.join(SITE, ".next/static/chunks", name));
  const b = fs.readFileSync(path.join(ORACLE, ".next/static/chunks", name));
  if (!a.equals(b)) fail(`${name} differs between the instrumented build and the oracle`);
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

const cssDir = path.join(ASSETS, "css");
emptyDir(cssDir);
let cssList;
let cssIdsBySet;
if (sets.size === 1) {
  // Every page links the same sheets: one file, site.css, in their order.
  const text = sheetOrder.map((href) => rewriteCss(fs.readFileSync(path.join(SITE, ".next/static/chunks", href.replace(/^\/_next\/static\/chunks\//, "")), "utf8"))).join("\n");
  fs.writeFileSync(path.join(cssDir, "site.css"), text);
  cssList = [{ id: "site", file: "assets/css/site.css", from: sheetOrder }];
  cssIdsBySet = { [JSON.stringify(sheetOrder)]: ["site"] };
} else {
  // Pages link different sets: one file per sheet, each record names its files in order.
  cssList = sheetOrder.map((href, i) => {
    const name = href.replace(/^\/_next\/static\/chunks\//, "");
    fs.writeFileSync(path.join(cssDir, name), rewriteCss(fs.readFileSync(path.join(SITE, ".next/static/chunks", name), "utf8")));
    return { id: `s${i}`, file: `assets/css/${name}`, from: [href] };
  });
  cssIdsBySet = Object.fromEntries([...sets.keys()].map((k) => [k, JSON.parse(k).map((href) => cssList.find((c) => c.from[0] === href).id)]));
}

// Fonts named by the sheets.
const fontDir = path.join(ASSETS, "fonts");
emptyDir(fontDir);
for (const f of fonts) fs.copyFileSync(path.join(SITE, ".next/static/media", f), path.join(fontDir, f));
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

// assets/img: the public/ folders pages or props use, their picture files.
const imgDir = path.join(ASSETS, "img");
emptyDir(imgDir);
const folders = new Set();
for (const r of all) for (const p of r.used.img) folders.add(p.split("/")[1]);
for (const p of propsImg) folders.add(p.split("/")[1]);
let imgFiles = 0;
for (const folder of [...folders].sort()) {
  const src = path.join(SITE, "public", folder);
  if (!fs.existsSync(src)) fail(`pages use /${folder}/, which public/ does not have`);
  for (const f of fs.readdirSync(src, { recursive: true })) {
    const from = path.join(src, f);
    if (!fs.statSync(from).isFile() || !PICTURE.test(f)) continue;
    fs.mkdirSync(path.dirname(path.join(imgDir, folder, f)), { recursive: true });
    fs.copyFileSync(from, path.join(imgDir, folder, f));
    imgFiles++;
  }
}
for (const r of all) for (const p of r.used.img) if (!fs.existsSync(path.join(imgDir, p))) fail(`${r.sitePath} uses ${p}, which is not a picture file of public/`);

// assets/media: build media that pages, props or sheets name.
const mediaDir = path.join(ASSETS, "media");
emptyDir(mediaDir);
const media = new Set([...sheetMedia, ...propsMedia]);
for (const r of all) for (const m of r.used.media) media.add(m);
for (const m of media) {
  const a = path.join(SITE, ".next/static/media", m);
  const b = path.join(ORACLE, ".next/static/media", m);
  if (!fs.existsSync(a)) fail(`no build file ${m}`);
  if (!fs.existsSync(b) || sha256(fs.readFileSync(a)) !== sha256(fs.readFileSync(b))) fail(`${m} differs between the builds`);
  fs.copyFileSync(a, path.join(mediaDir, m));
}

// <html class>.
const classes = new Set(all.map((r) => r.htmlClass));
if (classes.size !== 1) fail(`pages carry different <html class>: ${[...classes].join(" | ")}`);

const gen = await compileGen(path.join(ASSETS, "js", "gen"));

const dirBytes = (dir) => fs.readdirSync(dir, { recursive: true }).reduce((n, f) => n + (fs.statSync(path.join(dir, f)).isFile() ? fs.statSync(path.join(dir, f)).size : 0), 0);
const summary = {
  css: cssList,
  cssIdsBySet,
  fonts: [...fonts].sort(),
  preloadedFonts: [...preloaded].sort(),
  htmlClass: [...classes][0],
  img: { folders: [...folders].sort(), files: imgFiles },
  media: [...media].sort(),
  gen,
  bytes: { css: dirBytes(cssDir), fonts: dirBytes(fontDir), img: dirBytes(imgDir), media: dirBytes(mediaDir), gen: gen.reduce((n, g) => n + g.bytes, 0) },
};
writeJson(path.join(WORK, "assets.json"), summary);
log(
  `assets: ${cssList.length} css file(s) from ${sheetOrder.length} sheet(s) in ${sets.size} set(s), ${fonts.size} fonts (${preloaded.size} preloaded), ${imgFiles} pictures in ${folders.size} public folders, ${media.size} build media, ${gen.length} compiled scripts, in ${((Date.now() - started) / 1000).toFixed(1)} s`,
);
