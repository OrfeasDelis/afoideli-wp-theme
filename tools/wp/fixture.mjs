// npm run wp:fixture [-- --oracle=http://localhost:3203] [--no-fetch] [--link | --unlink]
//
// A small pack for the theme's tests while the real exporter (tools/export) is built: a few keys in both languages,
// read from a running oracle (the site's own build, `next start`), with crude regular-expression transforms. The FILE
// FORMATS follow SPEC.md, section 3 exactly, so the theme reads this pack as it will read the real one; the content
// is only as faithful as the transforms (islands are {}). Everything is written to .work/fixture/ and never
// committed; --link (the default after a build) links it into theme/afoideli/ (data/ and the generated assets, all
// ignored by git), --unlink takes the links away.
import { createHash } from "node:crypto";
import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { deflateRawSync } from "node:zlib";
import { ROOT, THEME, WORK } from "./lib.mjs";

const option = (name, fallback) => {
  const found = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  return found === undefined ? fallback : found.slice(name.length + 3);
};
const ORACLE = option("oracle", "http://localhost:3203");
const SITE = option("site", join(WORK, "site"));
// --from=<dir> links another pack laid out the same way (data/ and the generated assets), e.g. a copy of the real one.
const OUT = resolve(ROOT, option("from", join(WORK, "fixture")));
const LOCK = JSON.parse(readFileSync(join(ROOT, "site.lock.json"), "utf8"));
const MEDIA_HOST = new URL(LOCK.mediaBase).host;
const PUBLIC_FOLDERS = ["floor-bath", "brands", "categories", "showrooms"];

export const KEYS = ["/", "/collections", "/collections/kronos-rocks", "/collections/fantini-nostromo", "/products/fantini-nostromo-5002e903wf", "/categories/tiles", "/categories/taps", "/brands", "/showrooms/kolonaki", "/contact", "/search", "/credits"];
export const LANGS = ["el", "en"];
export const sitePath = (lang, key) => (lang === "el" ? key : key === "/" ? "/en" : `/en${key}`);

// The links the theme makes from the fixture's files: path in the theme -> path in .work/fixture.
const LINKS = [
  ["assets/css/site.css", "assets/css/site.css"],
  ["assets/fonts", "assets/fonts"],
  ["assets/img", "assets/img"],
  ["assets/media", "assets/media"],
  ["assets/js/gen", "assets/js/gen"],
];

function unlink() {
  for (const [inTheme] of LINKS) rmIfLink(join(THEME, inTheme));
  const data = join(THEME, "data");
  if (existsSync(data)) for (const name of readdirSync(data)) if (name !== ".gitkeep") rmSync(join(data, name), { recursive: true, force: true });
}

function rmIfLink(path) {
  try {
    if (lstatSync(path).isSymbolicLink()) rmSync(path);
  } catch {
    // Not there.
  }
}

function link() {
  if (!existsSync(join(OUT, "data/manifest.json"))) throw new Error("No fixture: run npm run wp:fixture with the oracle running");
  unlink();
  for (const [inTheme, inFixture] of LINKS) {
    if (!existsSync(join(OUT, inFixture))) continue;
    mkdirSync(dirname(join(THEME, inTheme)), { recursive: true });
    symlinkSync(join(OUT, inFixture), join(THEME, inTheme));
  }
  mkdirSync(join(THEME, "data"), { recursive: true });
  for (const name of readdirSync(join(OUT, "data"))) symlinkSync(join(OUT, "data", name), join(THEME, "data", name));
}

if (process.argv.includes("--unlink")) {
  unlink();
  console.log("Fixture unlinked from the theme");
  process.exit(0);
}
if (process.argv.includes("--link")) {
  link();
  console.log(`Linked ${OUT} into the theme; restart a running test server (npm run wp:stop, npm run wp:start): PHP's realpath cache keeps the old links for up to 2 minutes`);
  process.exit(0);
}

// ---------- Reading the oracle ----------

async function get(path, { binary = false } = {}) {
  const response = await fetch(ORACLE + path, { redirect: "manual" });
  if (!response.ok) throw new Error(`${path}: ${response.status}`);
  return binary ? Buffer.from(await response.arrayBuffer()) : response.text();
}

const decode = (text) =>
  text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#([0-9]+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");

const attr = (tag, name) => {
  const match = tag.match(new RegExp(`\\s${name}="([^"]*)"`, "i"));
  return match === null ? null : decode(match[1]);
};

/** The fixture's crude version of the exporter's address rules (SPEC.md, section 3.1). */
function mapAddress(raw, name, media) {
  const value = raw.replace(/&amp;/g, "&");
  const asset = (target) => {
    if (target.startsWith("https://" + MEDIA_HOST + "/")) return "%%MEDIA%%" + target.slice(("https://" + MEDIA_HOST).length);
    if (target.startsWith("/_next/static/media/")) {
      media.add(target.slice("/_next/static/media/".length));
      return "%%THEME%%/assets/media/" + target.slice("/_next/static/media/".length);
    }
    if (target.startsWith("/")) return "%%THEME%%/assets/img" + target;
    return null;
  };
  if (value.startsWith("/_next/image?")) {
    const target = new URLSearchParams(value.slice("/_next/image?".length)).get("url");
    return target === null ? null : asset(target);
  }
  if (value.startsWith("https://" + MEDIA_HOST + "/") || value.startsWith("/_next/static/media/")) return asset(value);
  if (!value.startsWith("/") || value.startsWith("//")) return null;
  const first = value.split(/[/?#]/)[1] ?? "";
  if (PUBLIC_FOLDERS.includes(first) && /\.[a-z0-9]+(?:[?#]|$)/i.test(value)) return asset(value);
  if (name === "src") return asset(value);
  // A page: the path becomes a token, the query and hash stay as they were written.
  const cut = raw.search(/[?#]/);
  return cut === -1 ? `%%URL:${raw}%%` : `%%URL:${raw.slice(0, cut)}%%${raw.slice(cut)}`;
}

/** The body of a page, cleaned as SPEC.md, section 3.1 says, split in pre, main and post. */
function bodyOf(html, media) {
  const open = html.match(/<body[^>]*>/i);
  let body = html.slice(open.index + open[0].length, html.lastIndexOf("</body>"));
  body = body
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
    .replace(/<next-route-announcer\b[\s\S]*?<\/next-route-announcer>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/^<div hidden="">\s*<\/div>/, "")
    .replace(/<input type="hidden" name="\$ACTION[^"]*"[^>]*>/g, "")
    .replace(/\snonce="[^"]*"/g, "");
  body = body.replace(/<(a|area|form|button|img|link|source)\b[^>]*>/gi, (tag) => {
    let out = tag;
    if (/^<img\b/i.test(tag)) out = out.replace(/\s(?:srcset|sizes)="[^"]*"/gi, "");
    return out.replace(/\s(href|action|formAction|src)="([^"]*)"/gi, (whole, name, value) => {
      const mapped = mapAddress(value, name.toLowerCase(), media);
      return mapped === null ? whole : ` ${name}="${mapped}"`;
    });
  });
  // The footer's language links: "this page in that language" (SPEC.md, section 3.1).
  body = body.replace(/<a\b[^>]*\shreflang="([a-z]{2,3})"[^>]*>/gi, (tag, lang) => tag.replace(/\shref="[^"]*"/i, ` href="%%ALT:${lang.toLowerCase()}%%"`));
  const start = body.search(/<main\b/i);
  const end = body.lastIndexOf("</main>") + "</main>".length;
  return { pre: body.slice(0, start), main: body.slice(start, end), post: body.slice(end) };
}

function headOf(html, media) {
  const head = html.slice(0, html.search(/<body/i));
  const title = head.match(/<title>([\s\S]*?)<\/title>/i);
  const meta = (name) => {
    const tag = head.match(new RegExp(`<meta[^>]*name="${name}"[^>]*>`, "i"));
    return tag === null ? null : attr(tag[0], "content");
  };
  const canonical = head.match(/<link[^>]*rel="canonical"[^>]*>/i);
  const alternates = {};
  for (const tag of head.match(/<link[^>]*rel="alternate"[^>]*>/gi) ?? []) alternates[attr(tag, "hrefLang") ?? attr(tag, "hreflang")] = attr(tag, "href");
  const og = {};
  for (const tag of head.match(/<meta[^>]*property="og:[^"]*"[^>]*>/gi) ?? []) og[attr(tag, "property")] = attr(tag, "content");
  const preload = [];
  for (const tag of head.match(/<link rel="preload" as="image"[^>]*>/gi) ?? []) {
    const set = attr(tag, "imageSrcSet") ?? attr(tag, "imagesrcset") ?? "";
    const last = set.split(",").pop()?.trim().split(/\s+/)[0];
    const href = last === undefined ? null : mapAddress(last.replace(/&/g, "&amp;"), "src", media);
    if (href !== null) preload.push({ as: "image", href });
  }
  return {
    title: title === null ? "" : decode(title[1]),
    description: meta("description"),
    canonical: canonical === null ? null : attr(canonical[0], "href"),
    alternates,
    og,
    preload,
  };
}

const htmlClassOf = (html) => attr(html.match(/<html[^>]*>/i)[0], "class") ?? "";
const sheetsOf = (html) => (html.match(/<link rel="stylesheet" href="[^"]*"/gi) ?? []).map((tag) => attr(tag, "href"));

// ---------- Building ----------

const started = Date.now();
rmSync(OUT, { recursive: true, force: true });
for (const dir of ["data", "assets/css", "assets/fonts", "assets/img", "assets/media"]) mkdirSync(join(OUT, dir), { recursive: true });

const media = new Set();
const records = { el: [], en: [] };
let htmlClass = "";
let sheets = null;
const searchVersions = {};

for (const lang of LANGS) {
  for (const key of KEYS) {
    const html = await get(sitePath(lang, key));
    htmlClass = htmlClassOf(html);
    sheets ??= sheetsOf(html);
    const version = html.match(/search\/index\/([0-9a-f]{8,})/);
    if (version !== null) searchVersions[lang] = version[1];
    // Islands are {} but on Home, which carries one name, so that the scripts map's islands can be tested.
    records[lang].push({ key, lang, status: 200, head: headOf(html, media), css: ["a"], ...bodyOf(html, media), islands: key === "/" ? { Hero: [{}] } : {} });
  }
  // The frame for WordPress's own pages: a neutral page's pre and post (the Credits page's), and its opening <main>.
  const credits = records[lang].find((record) => record.key === "/credits");
  const mainOpen = credits.main.match(/^<main\b[^>]*>/)[0];
  records[lang].push({ key: "/__frame", lang, status: 200, head: { title: "", description: null, canonical: null, alternates: {}, og: {}, preload: [] }, css: ["a"], pre: credits.pre, main: mainOpen, post: credits.post, islands: {} });
}

// The Not found page is drawn by the browser on the oracle (its server sends an empty body), so it is read from a
// browser's DOM.
const { chromium } = await import(join(SITE, "node_modules/@playwright/test/index.mjs"));
const browser = await chromium.launch();
for (const lang of LANGS) {
  const page = await browser.newPage();
  const response = await page.goto(`${ORACLE}${lang === "en" ? "/en" : ""}/__fixture-missing-page`, { waitUntil: "networkidle" });
  if (response.status() !== 404) throw new Error(`Not found page: ${response.status()}`);
  await page.waitForSelector("main");
  const html = await page.content();
  const title = await page.title();
  records[lang].push({
    key: "/__not-found",
    lang,
    status: 404,
    head: { title, description: null, canonical: null, alternates: {}, og: {}, preload: [] },
    css: ["a"],
    ...bodyOf(html, media),
    islands: {},
  });
  await page.close();
}
await browser.close();

// Records into the packs; pre and post into the shared fragments.
const frags = new Map();
const fragId = (html) => {
  const id = createHash("sha1").update(html).digest("hex").slice(0, 16);
  frags.set(id, html);
  return id;
};
const phpKey = (key) => `'${key.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;
function writePack(name, entries) {
  const chunks = [];
  const index = [];
  let offset = 0;
  for (const [key, value] of entries) {
    const chunk = deflateRawSync(Buffer.from(JSON.stringify(value), "utf8"), { level: 9 });
    index.push(`\t${phpKey(key)} => [${offset}, ${chunk.length}],`);
    chunks.push(chunk);
    offset += chunk.length;
  }
  writeFileSync(join(OUT, "data", `${name}.pack`), Buffer.concat(chunks));
  writeFileSync(join(OUT, "data", `${name}.idx.php`), `<?php return [\n${index.join("\n")}\n];\n`);
}
const sizes = {};
for (const lang of LANGS) {
  const entries = records[lang].map((record) => {
    sizes[`${lang} ${record.key}`] = record.main.length;
    return [record.key, { ...record, pre: fragId(record.pre), post: fragId(record.post) }];
  });
  writePack(`pages-${lang}`, entries);
}
writePack("frags", [...frags.entries()]);

// The stylesheets in their order, as one file; fonts to assets/fonts, other files to assets/media.
let css = "";
for (const href of sheets) css += (await get(href)) + "\n";
css = css.replace(/url\(\.\.\/media\/([^)]+)\)/g, (_, file) => {
  if (/\.(woff2?|ttf|otf)$/.test(file)) return `url(../fonts/${file})`;
  media.add(file);
  return `url(../media/${file})`;
});
writeFileSync(join(OUT, "assets/css/site.css"), css);
const fonts = [...css.matchAll(/url\(\.\.\/fonts\/([^)]+)\)/g)].map((match) => match[1]);
for (const font of new Set(fonts)) writeFileSync(join(OUT, "assets/fonts", font), await get(`/_next/static/media/${font}`, { binary: true }));
for (const file of media) writeFileSync(join(OUT, "assets/media", file), await get(`/_next/static/media/${file}`, { binary: true }));
for (const folder of PUBLIC_FOLDERS) cpSync(join(SITE, "public", folder), join(OUT, "assets/img", folder), { recursive: true });

// The JSON files of the pack.
for (const lang of LANGS) {
  writeFileSync(join(OUT, "data", `shell-${lang}.json`), "{}\n");
  writeFileSync(join(OUT, "data", `messages-${lang}.json`), readFileSync(join(SITE, "messages", `${lang}.json`)));
  const search = searchVersions[lang] === undefined ? "{}" : await get(`${lang === "en" ? "/en" : ""}/search/index/${searchVersions[lang]}`);
  writeFileSync(join(OUT, "data", `search-${lang}.json`), search);
}
writeFileSync(join(OUT, "data", "redirects.json"), JSON.stringify(JSON.parse(readFileSync(join(SITE, "content/site/redirects.json"), "utf8")), null, 1) + "\n");

const files = {};
for (const name of readdirSync(join(OUT, "data")).sort()) {
  const bytes = readFileSync(join(OUT, "data", name));
  files[name] = { bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}
const manifest = {
  format: 1,
  site: { repo: LOCK.repo, commit: LOCK.commit, stage: LOCK.stage ?? "review" },
  built: new Date().toISOString(),
  mediaBase: LOCK.mediaBase,
  langs: LANGS,
  htmlClass,
  css: [{ id: "a", file: "site.css" }],
  fonts: [...new Set(fonts)],
  counts: { el: records.el.length, en: records.en.length },
  files,
};
writeFileSync(join(OUT, "data", "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
link();

const largest = Object.entries(sizes).sort((a, b) => b[1] - a[1])[0];
console.log(`Fixture: ${records.el.length} + ${records.en.length} records, ${frags.size} fragments, ${media.size} media files, ${fonts.length} fonts`);
console.log(`Largest main: ${largest[0]} ${(largest[1] / 1024).toFixed(0)} KB; written to ${OUT} and linked into the theme in ${((Date.now() - started) / 1000).toFixed(1)} s`);
