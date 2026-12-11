// The enquiry's lookup data (SPEC 3): what the theme's enquiry endpoint writes in the owner's email in place of words a
// request carries, computed with the site's own code and never guessed from a page's title. On the Node site the action
// asks content (EnquirySite, lib/mail/enquiry.ts): the page the form stands on and each attached item are looked up
// (sitePage, components/pages/enquiry-pages.ts), and the email writes only the words and addresses content gives them.
// The theme has no content layer, so the exporter asks the site's code every question the theme can be asked, once, and
// writes the answers:
//   - data/enquiry.json: the email's own words (MAIL_WORDS) and the date's format as the site's Intl writes it, the
//     sender's name, each language's consent sentence as the visitor read it, the showrooms the form offers (id → Greek
//     name) and the categories a request may be about (id → label, per language);
//   - data/enquiry-pages.php: every address sitePage answers: the records' pages (brands, collections, products,
//     showrooms), the site's own pages it serves without a record (Home, the indexes, Contact), every tile selection a
//     range band names exactly and every selection the two configurators name exactly. Each by its Greek address, its
//     query's keys in name order (the site reads a query in any order), with the record's Greek words (null for a page of
//     the site's own) and, where it differs from the key, the address the site writes for it.
// The site's code is compiled from the unmodified copy (.work/oracle) with esbuild and run in a process of its own whose
// working folder is that copy, as `next start` runs it (the content layer reads content/ from there). The process also
// checks what the file leaves out: each English address answers the same words at the English form of the address, a
// selection's query in another order answers the same, and a sample of configurator queries outside the list names
// nothing. Any other answer stops the export.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import * as esbuild from "esbuild";
import { LOCK, ORACLE, siteEnv } from "./common.mjs";

/** The entry compiled from the site: its own functions, re-exported by their import paths. */
const ENTRY = `
export { sitePage } from "@/components/pages/enquiry-pages";
export { exactItaca, resolveItaca, selectionOf, selectionQuery, ITACA_KEYS, TYPES as ITACA_TYPES, CABINETS as ITACA_CABINETS, WIDTHS as ITACA_WIDTHS } from "@/components/pages/configurator/itaca";
export { ITACA_COLLECTION, itacaData } from "@/components/pages/configurator/itaca-data";
export { exactOcto } from "@/components/pages/configurator/octo-x";
export { OCTO_X_COLLECTION, octoXData } from "@/components/pages/configurator/octo-x-data";
export { selectionHref } from "@/components/ui/RangeExplorer/selection";
export { getCollection, getPage, getSite, listShowrooms } from "@/lib/content";
export { SERVED_PAGE_KEYS } from "@/lib/content/constants";
export { pagePath, pathFor } from "@/lib/content/routes";
export { enquiryCategory, enquiryCategoryNames } from "@/components/pages/enquiry-category";
export { navCategoryIds } from "@/components/pages/nav";
export { consentText, privacyLink } from "@/components/pages/enquiry-consent";
export { siteTranslator } from "@/components/pages/messages";
export { MAIL_WORDS } from "@/lib/mail/enquiry-mail";
`;

/**
 * What the process runs: it imports the compiled site (argv[2]), asks every question, and writes the answers as JSON
 * (argv[3]). Plain JavaScript, so that it needs no compiling of its own.
 */
const RUNNER = String.raw`
import fs from "node:fs";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
const site = await import(process.argv[2]);
const problems = [];
const LOCALES = ["el", "en"];
const english = (greek) => (greek === "/" ? "/en" : "/en" + greek);
/** A path with its query's keys in name order: the form the theme looks an address up by. */
function sorted(sitePath) {
  const cut = sitePath.indexOf("?");
  if (cut === -1) return sitePath;
  const pairs = sitePath.slice(cut + 1).split("&").map((pair) => pair.split("="));
  pairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  return sitePath.slice(0, cut) + "?" + pairs.map((pair) => pair.join("=")).join("&");
}
const answers = new Map();
const counts = { records: 0, served: 0, tiles: 0, itaca: 0, octo: 0 };
async function ask(greekPath, kind) {
  const found = await site.sitePage(greekPath);
  if (found === null) return null;
  if (found.key !== found.href || found.href !== greekPath) problems.push(greekPath + ": answered at " + found.href + " (key " + found.key + ")");
  const key = sorted(greekPath);
  if (!answers.has(key)) {
    answers.set(key, { path: greekPath, found });
    counts[kind] += 1;
  }
  return found;
}

// The records' pages: every record of content/, as the crawl probes them; a record the stage does not serve answers null.
const slugs = (folder) => fs.readdirSync(path.join("content", folder)).filter((file) => file.endsWith(".json")).map((file) => JSON.parse(fs.readFileSync(path.join("content", folder, file), "utf8")).slug).filter((slug) => typeof slug === "string");
for (const [folder, type] of [["brands", "brand"], ["collections", "collection"], ["products", "product"], ["showrooms", "showroom"]]) {
  for (const slug of slugs(folder)) await ask(site.pathFor(type, slug, "el"), "records");
}
// The pages the site serves without a record.
for (const key of site.SERVED_PAGE_KEYS) if ((await ask(site.pagePath(key, "el"), "served")) === null) problems.push("served page " + key + " answers nothing");
// Tile selections: every colour and surface of every collection, at the address the range band saves (selectionHref).
for (const slug of slugs("collections")) {
  const view = await site.getCollection("el", slug);
  if (view === null) continue;
  for (const colour of view.colours ?? []) for (const surface of view.surfaces ?? []) await ask(site.selectionHref(site.pathFor("collection", slug, "el"), colour.id, surface.id), "tiles");
}
// The configurators' selections. Octo X: every function, group, model and finish of its data. Itaca: every query the
// exact reader takes, found key by key in the configurator's own order (a key's value depends only on the keys before
// it), each kept only when exactItaca takes the whole query.
const octo = site.octoXData("el");
for (const fn of octo.functions) for (const group of octo.groups.filter((entry) => entry.fn === fn.id)) for (const model of group.models) for (const variant of model.variants) {
  const query = { fn: fn.id, g: group.id, m: model.code, f: variant.finish };
  if (site.exactOcto(octo, query) === null) continue;
  await ask(site.pathFor("collection", site.OCTO_X_COLLECTION, "el") + "?" + new URLSearchParams(query).toString(), "octo");
}
const itaca = site.itacaData("el");
const finishes = Object.keys(itaca.finishes);
const candidates = { t: site.ITACA_TYPES.map((entry) => entry.id), c: site.ITACA_CABINETS.map((entry) => entry.id), w: [...site.ITACA_WIDTHS], cc: finishes, cf: finishes, o: ["with", "without"], a: ["none", "fit", "ask"], af: finishes };
const exact = [];
function walk(depth, query) {
  if (depth === site.ITACA_KEYS.length) {
    if (site.exactItaca(itaca, query) !== null) exact.push(query);
    return;
  }
  const key = site.ITACA_KEYS[depth];
  for (const value of [undefined, ...(candidates[key] ?? [])]) {
    const next = value === undefined ? query : { ...query, [key]: value };
    const kept = site.selectionQuery(site.selectionOf(site.resolveItaca(itaca, next)))[key];
    if (kept === value) walk(depth + 1, next);
  }
}
walk(0, {});
const itacaPath = site.pathFor("collection", site.ITACA_COLLECTION, "el");
for (const query of exact) await ask(itacaPath + "?" + new URLSearchParams(query).toString(), "itaca");
// What the walk could have missed: random queries over every value the data holds, each key present or not.
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const known = new Set(exact.map((query) => sorted("?" + new URLSearchParams(query).toString())));
let sampled = 0;
for (let i = 0; i < 200000; i += 1) {
  const query = {};
  for (const key of site.ITACA_KEYS) {
    const value = pick([undefined, ...(candidates[key] ?? [])]);
    if (value !== undefined) query[key] = value;
  }
  if (site.exactItaca(itaca, query) === null) continue;
  sampled += 1;
  if (!known.has(sorted("?" + new URLSearchParams(query).toString()))) problems.push("Itaca: an exact query the walk missed: " + new URLSearchParams(query).toString());
}

// The English address of every answer: the same words and key, at the English form of the address.
for (const { path: greekPath, found } of answers.values()) {
  const en = await site.sitePage(english(greekPath));
  const expected = { href: english(found.href), key: found.key, label: found.label };
  if (!isDeepStrictEqual(en, expected)) problems.push(english(greekPath) + ": " + JSON.stringify(en) + ", expected " + JSON.stringify(expected));
}
// A selection's query in another order (reversed) answers the same.
let reordered = 0;
for (const { path: greekPath, found } of answers.values()) {
  const cut = greekPath.indexOf("?");
  if (cut === -1) continue;
  const reversed = greekPath.slice(0, cut) + "?" + greekPath.slice(cut + 1).split("&").reverse().join("&");
  reordered += 1;
  if (!isDeepStrictEqual(await site.sitePage(reversed), found)) problems.push(reversed + ": not the same answer as " + greekPath);
}

// The rest of what the action reads from content (enquirySite, components/pages/enquiry-action.ts) and the categories
// Contact's address may preset (enquiryCategory, components/pages/contact-preset.ts).
const [siteEl, siteEn, rooms, privacyEl, privacyEn] = await Promise.all([site.getSite("el"), site.getSite("en"), site.listShowrooms("el"), site.getPage("el", "privacy"), site.getPage("en", "privacy")]);
const categories = { el: {}, en: {} };
for (const id of site.navCategoryIds()) for (const lang of LOCALES) {
  const category = site.enquiryCategory(id, lang);
  if (category !== null) categories[lang][id] = category.label;
}
const names = site.enquiryCategoryNames();
if (!isDeepStrictEqual(Object.fromEntries(names), categories.el)) problems.push("the categories' Greek labels differ from enquiryCategoryNames()");

// The date the email writes (receivedAt, lib/mail/enquiry-mail.ts): its parts in order, the months' names, and which
// numbers are written with two digits, read from the same Intl format.
const format = new Intl.DateTimeFormat("el-GR", { dateStyle: "long", timeStyle: "short", hourCycle: "h23", timeZone: "Europe/Athens" });
const parts = format.formatToParts(new Date(Date.UTC(2026, 0, 3, 4, 5)));
const months = Array.from({ length: 12 }, (_, month) => format.formatToParts(new Date(Date.UTC(2026, month, 15, 10, 30))).find((part) => part.type === "month")?.value ?? null);
const date = {
  parts: parts.map((part) => (part.type === "literal" ? { literal: part.value } : { field: part.type, digits: part.type === "month" ? null : part.value.length })),
  months,
};

const result = {
  site: {
    sender: site.MAIL_WORDS.sender + " " + siteEl.company.name,
    consent: {
      el: site.consentText(siteEl.enquiry.consent, site.privacyLink(privacyEl, site.siteTranslator("el", "ds")("privacy"))),
      en: site.consentText(siteEn.enquiry.consent, site.privacyLink(privacyEn, site.siteTranslator("en", "ds")("privacy"))),
    },
    showrooms: Object.fromEntries(rooms.items.map((room) => [room.id, room.name])),
    categories,
    mail: { words: site.MAIL_WORDS, date },
  },
  pages: [...answers.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)).map(([key, { found }]) => [key, found.label, found.key]),
  counts: { ...counts, itacaSampled: sampled, reordered },
  problems,
};
fs.writeFileSync(process.argv[3], JSON.stringify(result));
`;

const stubServerOnly = {
  name: "stub-server-only",
  setup(build) {
    build.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "afd-stub" }));
    build.onLoad({ filter: /.*/, namespace: "afd-stub" }, () => ({ contents: "", loader: "js" }));
  },
};

/**
 * Compiles the site's code, runs the questions in a process of their own, and returns
 * { site, pages: [[sorted Greek path, label | null, key]], counts, problems }.
 */
export async function enquiryData() {
  if (!fs.existsSync(path.join(ORACLE, "tsconfig.json"))) throw new Error("no copy of the site in .work/oracle (npm run site:prepare)");
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "afd-enquiry-"));
  try {
    const out = await esbuild.build({
      stdin: { contents: ENTRY, resolveDir: ORACLE, sourcefile: "afd-enquiry-entry.ts", loader: "ts" },
      bundle: true,
      format: "esm",
      platform: "node",
      target: "node22",
      write: false,
      legalComments: "none",
      tsconfig: path.join(ORACLE, "tsconfig.json"),
      absWorkingDir: ORACLE,
      define: { "process.env.NODE_ENV": '"production"' },
      plugins: [stubServerOnly],
      logLevel: "silent",
    });
    const bundle = path.join(dir, "site.mjs");
    const runner = path.join(dir, "runner.mjs");
    const answers = path.join(dir, "answers.json");
    fs.writeFileSync(bundle, out.outputFiles[0].text);
    fs.writeFileSync(runner, RUNNER);
    execFileSync(process.execPath, [runner, bundle, answers], { cwd: ORACLE, env: { ...process.env, ...siteEnv(), MEDIA_BASE_URL: LOCK.mediaBase }, stdio: ["ignore", "inherit", "inherit"], maxBuffer: 1 << 26 });
    return JSON.parse(fs.readFileSync(answers, "utf8"));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const phpString = (s) => `'${s.replace(/\\/g, "\\\\").replace(/'/g, "\\'")}'`;

/**
 * The two PHP files of the answers, loaded with include (so that opcache keeps the arrays compiled) and only by an
 * enquiry: data/enquiry-pages.php, the addresses without a query (the records' pages and the site's own), which every
 * enquiry looks its page up in; data/enquiry-selections.php, the selections (a query), which only a request that attaches
 * one reads. Each: `<?php defined( 'ABSPATH' ) || exit; return [ '<sorted path>' => [label|null(, key)], … ];`: a direct
 * request for the file over HTTP runs nothing.
 */
export function enquiryPhpFiles(pages) {
  const file = (list) => {
    const lines = list.map(([sortedPath, label, key]) => `${phpString(sortedPath)} => [${label === null ? "null" : phpString(label)}${key === sortedPath ? "" : `, ${phpString(key)}`}],`);
    return `<?php\n// Generated by tools/export/pack.mjs from the site's own code (tools/export/lib/enquiry-data.mjs). Never edited by hand.\ndefined( 'ABSPATH' ) || exit;\nreturn [\n${lines.join("\n")}\n];\n`;
  };
  return {
    "enquiry-pages.php": file(pages.filter(([sortedPath]) => !sortedPath.includes("?"))),
    "enquiry-selections.php": file(pages.filter(([sortedPath]) => sortedPath.includes("?"))),
  };
}
