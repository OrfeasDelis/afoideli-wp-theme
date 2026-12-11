// node tools/wp/check.mjs: the theme's checks against the running test WordPress and the fixture pack linked in it.
//
// For every key of the pack in both languages: status 200, <html lang> and class, the record's title, canonical and
// alternates, and the body WordPress serves (scripts and the JSON blocks removed) equal to the record's pre + main +
// post with its tokens resolved as SPEC.md says. Then the redirects, the Not found page of each language, WordPress's own
// page, English page and post in the frame, wp-admin's login and Themes screen, the admin bar, the REST API, the
// search and the feed. Exits 1 if any check fails.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inflateRawSync } from "node:zlib";
import { PASSWORD_FILE, THEME, harness } from "./lib.mjs";

const site = harness();
const BASE = site.url;
console.log(`Checking ${BASE} (permalinks: ${site.permalink === "" ? "Plain" : site.permalink})`);
const THEME_URL = `${BASE}/wp-content/themes/afoideli`;
const DATA = join(THEME, "data");
const manifest = JSON.parse(readFileSync(join(DATA, "manifest.json"), "utf8"));
const MEDIA = manifest.mediaBase;
const slash = site.permalink.endsWith("/");

// ---------- The pack, read independently of the theme ----------

function readIndex(name) {
  const text = readFileSync(join(DATA, `${name}.idx.php`), "utf8");
  const index = new Map();
  for (const match of text.matchAll(/^\s*'((?:[^'\\]|\\.)*)' => \[(\d+), (\d+)\],$/gm)) index.set(match[1].replace(/\\(.)/g, "$1"), [Number(match[2]), Number(match[3])]);
  return index;
}
const packs = {};
function record(name, key) {
  packs[name] ??= { index: readIndex(name), bytes: readFileSync(join(DATA, `${name}.pack`)) };
  const entry = packs[name].index.get(key);
  if (entry === undefined) return null;
  return JSON.parse(inflateRawSync(packs[name].bytes.subarray(entry[0], entry[0] + entry[1])).toString("utf8"));
}
const frag = (id) => {
  const value = record("frags", id);
  return typeof value === "string" ? value : value.html;
};
const page = (lang, key) => {
  const value = record(`pages-${lang}`, key);
  return value === null ? null : { ...value, pre: frag(value.pre), post: frag(value.post) };
};
const keys = (lang) => [...readIndex(`pages-${lang}`).keys()];

// ---------- Helpers ----------

const results = [];
function check(name, ok, detail = "") {
  results.push({ name, ok, detail });
  if (!ok) console.log(`FAIL ${name} ${detail}`);
}
async function get(path, init = {}) {
  const response = await fetch(path.startsWith("http") ? path : BASE + path, { redirect: "manual", ...init });
  return { status: response.status, location: response.headers.get("location"), headers: response.headers, text: await response.text() };
}
const url = (sitePath) => {
  const bare = sitePath.replace(/\/+$/, "");
  if (bare === "" || bare === "/en") return `${BASE}${bare}/`;
  return `${BASE}${bare}${slash ? "/" : ""}`;
};
const sitePath = (lang, key) => (lang === "el" ? key : key === "/" ? "/en" : `/en${key}`);
const decode = (text) => text.replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code))).replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** The body as served, its scripts (the JSON blocks among them) removed. */
function servedBody(html) {
  const open = html.match(/<body[^>]*>/);
  return html.slice(open.index + open[0].length, html.lastIndexOf("</body>")).replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, "").trim();
}
/**
 * The pack's HTML with its tokens resolved as SPEC.md, sections 3.1 and 7 say, independently of the theme, to compare
 * with what WordPress serves: a token counts only where the pack has one (an address the pack writes out stays as it is
 * on both sides), whether or not the pack carries %%ALT:…%% yet. %%ALT:<lang>%% is the record's alternate, or the
 * language's home where there is no record (WordPress's own pages, Not found) or no such alternate.
 */
function expand(html, rec) {
  return html.replace(/%%(?:URL:([^"'<>\s]*?)|ALT:([a-z]{2,3})|THEME|MEDIA)%%/g, (token, path, lang) => {
    if (token === "%%THEME%%") return THEME_URL;
    if (token === "%%MEDIA%%") return MEDIA;
    if (lang !== undefined) return url(rec?.head?.alternates?.[lang] || (lang === "en" ? "/en" : "/"));
    return url(path);
  });
}
function firstDifference(a, b) {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i += 1;
  return i === a.length && i === b.length ? null : `at ${i}: served «${a.slice(Math.max(0, i - 60), i + 60)}» / pack «${b.slice(Math.max(0, i - 60), i + 60)}»`;
}

// ---------- Every key of the pack, in both languages ----------

let compared = 0;
for (const lang of manifest.langs) {
  for (const key of keys(lang).filter((key) => !key.startsWith("/__"))) {
    const rec = page(lang, key);
    const res = await get(url(sitePath(lang, key)));
    const label = `${lang} ${key}`;
    check(`${label}: 200`, res.status === 200, String(res.status));
    const htmlTag = res.text.match(/<html lang="([^"]*)" class="([^"]*)">/);
    check(`${label}: <html lang="${lang}"> and the manifest's class`, htmlTag !== null && htmlTag[1] === lang && htmlTag[2] === manifest.htmlClass, htmlTag?.[0] ?? "none");
    const title = res.text.match(/<title>([\s\S]*?)<\/title>/);
    check(`${label}: title`, title !== null && decode(title[1]) === rec.head.title, title?.[1] ?? "none");
    if (rec.head.canonical) {
      check(`${label}: canonical`, res.text.includes(`<link rel="canonical" href="${url(rec.head.canonical)}">`), url(rec.head.canonical));
    }
    for (const [hreflang, target] of Object.entries(rec.head.alternates ?? {})) {
      check(`${label}: alternate ${hreflang}`, res.text.includes(`<link rel="alternate" hreflang="${hreflang}" href="${url(target)}">`), url(target));
    }
    check(`${label}: robots by stage`, res.text.includes("<meta name='robots' content='noindex, nofollow' />") === (manifest.site.stage !== "production"));
    check(`${label}: no block library, global styles, emoji, feed links, shortlink or WordPress canonical`, !/wp-block-library|global-styles|wp-emoji|application\/rss\+xml|rel='shortlink'/.test(res.text));
    const difference = firstDifference(servedBody(res.text), expand(rec.pre + rec.main + rec.post, rec));
    check(`${label}: body equals the pack's pre + main + post`, difference === null, difference ?? "");
    compared += 1;
  }
}

// ---------- Redirects ----------

const oneRedirect = async (path, expected, status = 301) => {
  const res = await get(path);
  check(`${path} -> ${status} ${expected}`, res.status === status && res.location === expected, `${res.status} ${res.location}`);
};
await oneRedirect("/en", `${BASE}/en/`);
await oneRedirect(slash ? "/collections/kronos-rocks" : "/collections/kronos-rocks/", url("/collections/kronos-rocks"));
await oneRedirect(slash ? "/en/credits?x=1" : "/en/credits/?x=1", `${url("/en/credits")}?x=1`);
const redirects = JSON.parse(readFileSync(join(DATA, "redirects.json"), "utf8"));
await oneRedirect(redirects[0].from, url(redirects[0].to));
await oneRedirect(`${redirects[1].from}?utm_source=test`, `${url(redirects[1].to)}?utm_source=test`);
await oneRedirect("/?s=tiles", `${url("/search")}?q=tiles`, 302);
await oneRedirect("/en/?s=tiles", `${url("/en/search")}?q=tiles`, 302);

// ---------- Not found, in each language ----------

for (const lang of manifest.langs) {
  for (const path of [lang === "en" ? "/en/no-such-page/" : "/no-such-page/", lang === "en" ? "/en/collections/no-such-collection/" : "/collections/no-such-collection/", lang === "en" ? "/en/__frame/" : "/__not-found/"]) {
    const res = await get(path);
    const rec = page(lang, "/__not-found");
    check(`${path}: 404`, res.status === 404, String(res.status));
    check(`${path}: <html lang="${lang}">`, res.text.includes(`<html lang="${lang}"`));
    const title = res.text.match(/<title>([\s\S]*?)<\/title>/);
    check(`${path}: the Not found title`, title !== null && decode(title[1]) === rec.head.title, title?.[1] ?? "none");
    const difference = firstDifference(servedBody(res.text), expand(rec.pre + rec.main + rec.post, null));
    check(`${path}: body equals /__not-found`, difference === null, difference ?? "");
    check(`${path}: no canonical, robots noindex`, !res.text.includes('rel="canonical"') && res.text.includes("noindex"));
  }
}

// ---------- WordPress's own pages, in the frame ----------

// Their addresses as WordPress gives them (with "Plain" permalinks, ?page_id=…, so in Greek, the path's language).
const langOf = (address) => (/^\/en(?:\/|$)/.test(new URL(address).pathname.slice(new URL(BASE).pathname.replace(/\/$/, "").length)) ? "en" : "el");
for (const [path, lang, kind] of [
  [site.pages.greek, langOf(site.pages.greek), "page"],
  [site.pages.english, langOf(site.pages.english), "page"],
  [site.pages.post, langOf(site.pages.post), "post"],
]) {
  const res = await get(path);
  const frame = page(lang, "/__frame");
  const body = servedBody(res.text);
  check(`${path}: 200`, res.status === 200, String(res.status));
  check(`${path}: <html lang="${lang}">`, res.text.includes(`<html lang="${lang}" class="${manifest.htmlClass}">`));
  check(`${path}: starts with the frame's pre and <main>`, body.startsWith(expand(frame.pre + frame.main.replace(/<\/main>$/, ""), null)));
  check(`${path}: ends with </main> and the frame's post`, body.endsWith("</main>" + expand(frame.post, null)));
  check(`${path}: the site's page hero and the content wrapper`, /<section class="[^"]*fb-page-hero/.test(body) && /<(?:div|article) class="[^"]*afoideli-wp/.test(body));
  check(`${path}: wp-content.css and the block library are loaded`, res.text.includes("/assets/css/wp-content.css") && res.text.includes("wp-block-library"));
  check(`${path}: ${kind} title`, /<title>[^<]+<\/title>/.test(res.text));
}

// ---------- wp-admin, REST, feed ----------

const password = readFileSync(PASSWORD_FILE, "utf8").trim();
const login = await fetch(`${BASE}/wp-login.php`, {
  method: "POST",
  redirect: "manual",
  headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: "wordpress_test_cookie=WP%20Cookie%20check" },
  body: new URLSearchParams({ log: "admin", pwd: password, "wp-submit": "Log In", redirect_to: `${BASE}/wp-admin/`, testcookie: "1" }),
});
await login.arrayBuffer();
const cookies = login.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");
check("wp-login.php: the administrator logs in", login.status === 302 && cookies.includes("wordpress_logged_in_"), `${login.status}`);
const themes = await get("/wp-admin/themes.php", { headers: { Cookie: cookies } });
check("wp-admin/themes.php: 200, lists the theme with its screenshot", themes.status === 200 && themes.text.includes("Afoi Deli Floor + Bath") && themes.text.includes("afoideli/screenshot.png"), String(themes.status));
const dashboard = await get("/wp-admin/", { headers: { Cookie: cookies } });
check("wp-admin/: 200, no notice about the pack", dashboard.status === 200 && !dashboard.text.includes("Afoi Deli: the site&#039;s pages cannot be read"), String(dashboard.status));
const asAdmin = await get(url("/collections/kronos-rocks"), { headers: { Cookie: cookies } });
check("pack page for a logged-in administrator: admin bar and its offsets", asAdmin.status === 200 && asAdmin.text.includes('id="wpadminbar"') && asAdmin.text.includes("assets/css/admin-bar.css") && /<body class="[^"]*admin-bar/.test(asAdmin.text));
const rest = await get(slash ? "/wp-json/" : "/?rest_route=/");
let restJson = null;
try {
  restJson = JSON.parse(rest.text);
} catch {
  // Checked below.
}
check(`${slash ? "/wp-json/" : "/?rest_route=/"}: 200 JSON, WordPress's own`, rest.status === 200 && restJson !== null && typeof restJson.name === "string" && Array.isArray(restJson.namespaces), String(rest.status));
const restRoute = await get("/?rest_route=/wp/v2/pages");
check("/?rest_route=/wp/v2/pages: REST answers on the home address", restRoute.status === 200 && restRoute.text.startsWith("["), String(restRoute.status));
const feed = await get(slash ? "/feed/" : "/?feed=rss2");
check(`${slash ? "/feed/" : "/?feed=rss2"}: 200 RSS`, feed.status === 200 && feed.text.includes("<rss"), String(feed.status));
const preview = await get("/?p=1");
check(
  "/?p=1: WordPress answers its own query on the home address",
  slash ? preview.status === 301 && (preview.location ?? "").includes("hello-world") : preview.status === 200 && /<title>[^<]*Hello world/.test(preview.text),
  `${preview.status} ${preview.location ?? ""}`,
);
// A page of the site answers at its address whatever its query: the configurators keep a selection there under names
// that are also query variables of WordPress's (w: a week, m: a month).
for (const [sitePath, query] of [
  ["/collections/ceramica-cielo-itaca", "t=cabinet&w=87&m=202612"],
  ["/en/collections/zucchetti-octo-x", "fn=basin&m=wall&p=1&page_id=2"],
  ["/contact", "type=samples&cat=3&preview=true"],
]) {
  const answer = await get(`${url(sitePath)}?${query}`);
  check(`${sitePath}?${query}: the site's page, 200, WordPress's variables left alone`, answer.status === 200 && answer.text.includes(`"key":${JSON.stringify(sitePath.replace(/^\/en(?=\/)/, ""))}`), `${answer.status} ${answer.location ?? ""}`);
}
const canonical = url("/collections/kronos-rocks");
const other = slash ? canonical.replace(/\/$/, "") : `${canonical}/`;
const post = await get(canonical, { method: "POST", body: "a=1", headers: { "Content-Type": "application/x-www-form-urlencoded" } });
check("POST to a pack page: the page, 200, no redirect", post.status === 200 && post.text.includes("afoideli-config"), String(post.status));
const postNonCanonical = await get(other, { method: "POST", body: "a=1", headers: { "Content-Type": "application/x-www-form-urlencoded" } });
check("POST to a pack page's other form: the page, 200, no redirect", postNonCanonical.status === 200, String(postNonCanonical.status));
const head = await fetch(canonical, { method: "HEAD" });
check("HEAD on a pack page: 200", head.status === 200, String(head.status));

// The pack's PHP files (the indexes and the enquiry's lookup) run nothing when asked for directly: each begins with
// defined( 'ABSPATH' ) || exit;
for (const name of readdirSync(DATA).filter((file) => file.endsWith(".php")).sort()) {
  const direct = await get(`${THEME_URL}/data/${name}`);
  check(`data/${name} asked for directly: an empty answer`, direct.text === "" && direct.status < 500, `${direct.status}, ${direct.text.length} bytes`);
}

const failed = results.filter((result) => !result.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed (${compared} pack pages compared body for body)`);
process.exit(failed.length === 0 ? 0 : 1);
