// node tools/wp/enquiry-test.mjs: the theme's enquiry endpoint (theme/afoideli/inc/enquiry/) on the running test
// WordPress (npm run wp:setup, npm run wp:start; AFD_WP_PORT) against the Node site's own handler on the same requests:
// lib/mail/enquiry.ts with the site's content behind it (the twin of tools/wp/enquiry-node.mjs). The harness's must-use
// plugin (tools/wp/mu-mail.php) writes every message wp_mail() would send to .work/wp-mail and takes each request's
// client address from X-Forwarded-For, so that each case comes from an address of its own. Every branch:
//   - a valid enquiry of each kind (a product's page, a collection's with a tile selection, each configurator's
//     selection, a brand's, a showroom's, Contact bare and with a category and a saved list, in English, without a
//     page, with the most items a request attaches, words that look like headers): the answer is the site's, and the
//     email caught is the site's message (the subject, the text to the byte, To, Reply-To, the sender's name), but for
//     the address it comes from, which is WordPress's own;
//   - each rule broken, each way a request is not the form's, the honeypot; the token too soon, too old, from another
//     key, from the future, not a token, too long, used twice; each window of the limits (the address's two, its /64,
//     the network's two, the site's two, and a full window spending no token); an unknown page, an unknown item, a
//     selection the site does not name; header injection; a body too large or of unstated size; another method,
//     content type, origin, Sec-Fetch-Site or query; the token route; wp_mail() failing; the three sources of the
//     recipients and an invalid value in each; the visitor's address as WordPress's mail takes it; the client address
//     without the harness's filter; the form posted without scripts;
//   - the database: before and after, nothing but the enquiry's transients (afoideli_enq_*), none of them autoloaded.
// Answers are compared field by field: the outcome, the problems in order, a new token where the site gives one (and
// one the site's own check takes), `entered: true` where the site's answer carries the visitor's values, what was sent.
// Exits 1 on any failure.
import { execFileSync, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { MAIL_DIR, PASSWORD_FILE, ROOT, harness, startServer } from "./lib.mjs";
import { siteMail, siteTwin } from "./enquiry-node.mjs";

const wp = harness();
const THEME_DATA = path.join(ROOT, "theme/afoideli/data");
const STORE = path.join(ROOT, "tools/wp/enquiry-store.php");
const store = (...args) => execFileSync("php", [STORE, wp.wpDir, ...args], { encoding: "utf8" }).trim();
const snapshot = () => JSON.parse(execFileSync("php", [path.join(ROOT, "tools/wp/db-snapshot.php"), wp.wpDir, "snapshot"], { encoding: "utf8", maxBuffer: 1 << 26 }));
const MU = path.join(wp.wpDir, "wp-content/mu-plugins");
const WORK_DIR = path.join(ROOT, ".work");
const FAIL = path.join(MAIL_DIR, "fail");

const KEY = Buffer.from(store("key", "form-token"), "hex");
const site = await siteMail();
const twin = await siteTwin({ origin: wp.url, key: KEY.toString("hex") });
/** The address the twin's messages come from (the site's ENQUIRY_FROM); WordPress sends from its own. */
const TWIN_FROM = "site@afoideli.test";
const WORDPRESS_FROM = "wordpress@example.test";
const ADMIN = JSON.parse(store("get", "admin_email"));

let passed = 0;
let failed = 0;
function check(name, ok, detail = "") {
  if (ok) passed += 1;
  else failed += 1;
  if (!ok || process.env.AFD_VERBOSE) console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
}
function section(title) {
  console.log(`\n${title}`);
}

// The routes, as the pages' config block names them (SPEC 6).
const config = JSON.parse(/<script type="application\/json" id="afoideli-config">([^<]*)<\/script>/.exec(await (await fetch(`${wp.url}/contact/`)).text())?.[1] ?? "{}");
const SEND = config.enquiry?.send;
const TOKEN = config.enquiry?.token;
const ORIGIN = new URL(wp.url).origin;
check("Contact's config block names the two routes", typeof SEND === "string" && typeof TOKEN === "string" && SEND.startsWith(wp.url) && TOKEN.startsWith(wp.url), JSON.stringify(config.enquiry));
const productConfig = JSON.parse(/<script type="application\/json" id="afoideli-config">([^<]*)<\/script>/.exec(await (await fetch(`${wp.url}/brands/`)).text())?.[1] ?? "{}");
check("a page without a form names no route", productConfig.enquiry === undefined, JSON.stringify(productConfig.enquiry));

// ---------- helpers ----------

const products = [...fs.readFileSync(path.join(THEME_DATA, "enquiry-pages.php"), "utf8").matchAll(/^'(\/products\/[a-z0-9-]+)' => \[/gm)].map((match) => match[1]);
let addressCount = 0;
/** An address of a network of its own (/24), for one case. */
const nextAddress = () => {
  addressCount += 1;
  return `10.${20 + Math.floor(addressCount / 250)}.${addressCount % 250}.1`;
};
const token = (age = 5000, key = KEY) => site.issueFormToken(Date.now() - age, key);
const BASE_FIELDS = {
  type: "info",
  showroom: "any",
  role: "homeowner",
  name: "Ελένη Παπαδοπούλου",
  email: "eleni@example.com",
  phone: "+30 210 000 0000",
  area: "Αθήνα",
  message: "Καλησπέρα,\nθα ήθελα πληροφορίες.\r\nΕυχαριστώ 🙂",
  consent: "on",
};
/** The form's pairs in its order: the fields, then what it carries. A field set to undefined is left out. */
function form({ fields = {}, page = "/contact", lang = "el", token: value = token(), items = [], category = "", website = "", extra = [] } = {}) {
  const all = { ...BASE_FIELDS, ...fields };
  const list = [];
  for (const key of ["type", "showroom", "role", "name", "email", "phone", "area", "message", "consent"]) if (all[key] !== undefined) list.push([key, all[key]]);
  list.push(["page", page], ["lang", lang], ["token", value]);
  for (const item of items) list.push(["item", typeof item === "string" ? item : JSON.stringify(item)]);
  if (category !== "") list.push(["category", category]);
  list.push(["website", website], ...extra);
  return list;
}
const mailFiles = () => (fs.existsSync(MAIL_DIR) ? fs.readdirSync(MAIL_DIR).filter((file) => file.endsWith(".eml")).sort() : []);

/** One request to the send route (or another), as the form's script sends it unless told otherwise. */
async function send(list, { address = nextAddress(), origin = ORIGIN, headers = {}, body, type = "application/x-www-form-urlencoded;charset=UTF-8", url = SEND, method = "POST", duplex } = {}) {
  const before = new Set(mailFiles());
  const init = {
    method,
    redirect: "manual",
    headers: { "X-Forwarded-For": address, ...(origin === null ? {} : { Origin: origin }), ...(type === null ? {} : { "Content-Type": type }), ...headers },
  };
  if (method !== "GET" && method !== "HEAD") init.body = body ?? new URLSearchParams(list).toString();
  if (duplex) init.duplex = duplex;
  const response = await fetch(url, init);
  const text = await response.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    // Not JSON: the check says so.
  }
  const mails = mailFiles()
    .filter((file) => !before.has(file))
    .map((file) => fs.readFileSync(path.join(MAIL_DIR, file), "utf8"));
  return { status: response.status, json, headers: response.headers, mails, text };
}

/** A request as written, through node:http: any Host, any method with a body, any header. */
function raw(url, { method = "GET", headers = {}, body = null } = {}) {
  const before = new Set(mailFiles());
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const request = http.request({ host: target.hostname, port: target.port, path: `${target.pathname}${target.search}`, method, headers: { ...headers, ...(body === null ? {} : { "Content-Length": Buffer.byteLength(body) }) } }, (response) => {
      const chunks = [];
      response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let json = null;
        try {
          json = JSON.parse(text);
        } catch {
          // Not JSON.
        }
        resolve({ status: response.statusCode, headers: response.headers, text, json, mails: mailFiles().filter((file) => !before.has(file)) });
      });
    });
    request.on("error", reject);
    if (body !== null) request.write(body);
    request.end();
  });
}

/** The answer the site's handler gives the same pairs; with `fresh`, limits and spent tokens of its own. */
const node = (list, { address, now = Date.now(), to = [ADMIN], fail = false, fresh = true } = {}) => twin.call({ op: "handle", pairs: list, address, now, to, from: TWIN_FROM, fail, fresh });

/** The theme's answer is the site's: outcome, problems, token, entered (values), sent; the token one the site takes. */
function sameAnswer(name, php, twinAnswer) {
  const problems = [];
  const a = php.json;
  const b = twinAnswer.result;
  if (a === null || typeof a !== "object") {
    check(name, false, `not JSON: ${php.status} ${php.text.slice(0, 120)}`);
    return;
  }
  if (php.status !== 200) problems.push(`status ${php.status}`);
  if (a.outcome !== b.outcome) problems.push(`outcome ${a.outcome}, the site's ${b.outcome}`);
  if (JSON.stringify(a.problems ?? null) !== JSON.stringify(b.problems ?? null)) problems.push(`problems ${JSON.stringify(a.problems)}, the site's ${JSON.stringify(b.problems)}`);
  if ((a.entered === true) !== ("values" in b)) problems.push(`entered ${a.entered}, the site's values ${"values" in b}`);
  if (("token" in a) !== ("token" in b)) problems.push(`token ${"token" in a}, the site's ${"token" in b}`);
  if (JSON.stringify(a.sent ?? null) !== JSON.stringify(b.sent ?? null)) problems.push(`sent ${JSON.stringify(a.sent)}, the site's ${JSON.stringify(b.sent)}`);
  const extra = Object.keys(a).filter((key) => !["outcome", "problems", "token", "sent", "entered"].includes(key));
  if (extra.length > 0) problems.push(`more keys: ${extra.join(", ")}`);
  if (typeof a.token === "string" && site.checkFormToken(a.token, Date.now() + 3100, KEY) !== "ok") problems.push("its new token is not one the site's check takes");
  if (php.headers.get("cache-control") !== "no-store") problems.push(`Cache-Control ${php.headers.get("cache-control")}`);
  check(name, problems.length === 0, problems.join("; "));
}

/** Encoded words (RFC 2047, B and Q, UTF-8) read back as text. */
function decodeWords(value) {
  return value.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=(?:\s+(?==\?))?/g, (_, charset, encoding, text) => {
    if (!/^utf-8$/i.test(charset)) return `[${charset}]`;
    if (encoding.toUpperCase() === "B") return Buffer.from(text, "base64").toString("utf8");
    return Buffer.from(text.replace(/_/g, " ").replace(/=([0-9A-Fa-f]{2})/g, (__, hex) => String.fromCharCode(parseInt(hex, 16))), "latin1").toString("utf8");
  });
}
function parseMail(raw) {
  const cut = raw.indexOf("\r\n\r\n");
  const head = raw.slice(0, cut).replace(/\r\n[ \t]+/g, " ");
  const headers = head.split("\r\n").map((line) => {
    const colon = line.indexOf(":");
    return [line.slice(0, colon).toLowerCase(), line.slice(colon + 1).trim()];
  });
  const get = (name) => headers.filter(([key]) => key === name).map(([, value]) => value);
  return { raw, headers, get, text: Buffer.from(raw.slice(cut + 4).replace(/\s+/g, ""), "base64").toString("utf8") };
}
const addressesOf = (value) => (value.match(/[^\s<>,"]+@[^\s<>,"]+/g) ?? []).map((entry) => entry.toLowerCase()).sort();
const nameOf = (value) => decodeWords(value.replace(/<[^>]*>\s*$/, "")).trim().replace(/^"(.*)"$/, "$1");

/** The email caught is the site's message: one of the twin's, written at the minute the email names. */
function sameMail(name, raw, twinMessages, { to, visitor, words = [] }) {
  const problems = [];
  const mail = parseMail(raw);
  const twins = twinMessages.map(parseMail);
  const one = (header) => {
    const values = mail.get(header);
    if (values.length !== 1) problems.push(`${values.length} ${header} headers`);
    return values[0] ?? "";
  };
  const subject = decodeWords(one("subject"));
  if (twins.length === 0) problems.push("the site sent nothing");
  else if (!twins.some((entry) => decodeWords(entry.get("subject")[0] ?? "") === subject)) problems.push(`subject ${JSON.stringify(subject)}, the site's ${JSON.stringify(decodeWords(twins[0].get("subject")[0] ?? ""))}`);
  if (!twins.some((entry) => entry.text === mail.text)) {
    const other = twins[1]?.text ?? twins[0]?.text ?? "";
    const lines = mail.text.split("\r\n");
    const theirs = other.split("\r\n");
    const at = lines.findIndex((line, index) => line !== theirs[index]);
    problems.push(`text differs at line ${at + 1}: ${JSON.stringify(lines[at])} / the site's ${JSON.stringify(theirs[at])}`);
  }
  if (JSON.stringify(addressesOf(one("to"))) !== JSON.stringify([...to].map((entry) => entry.toLowerCase()).sort())) problems.push(`To ${one("to")}`);
  if (twins[0] && JSON.stringify(addressesOf(twins[0].get("to")[0] ?? "")) !== JSON.stringify(addressesOf(one("to")))) problems.push("To is not the site's");
  if (JSON.stringify(addressesOf(one("reply-to"))) !== JSON.stringify([visitor.toLowerCase()])) problems.push(`Reply-To ${one("reply-to")}`);
  const from = one("from");
  if (JSON.stringify(addressesOf(from)) !== JSON.stringify([WORDPRESS_FROM])) problems.push(`From ${from}`);
  if (twins[0] && nameOf(from) !== nameOf(twins[0].get("from")[0] ?? "")) problems.push(`From's name ${JSON.stringify(nameOf(from))}, the site's ${JSON.stringify(nameOf(twins[0].get("from")[0] ?? ""))}`);
  if (!/^text\/plain;\s*charset=utf-8$/i.test(one("content-type"))) problems.push(`Content-Type ${one("content-type")}`);
  if (one("content-transfer-encoding").toLowerCase() !== "base64") problems.push(`Content-Transfer-Encoding ${one("content-transfer-encoding")}`);
  for (const header of ["cc", "bcc"]) if (mail.get(header).length > 0) problems.push(`a ${header} header`);
  const head = mail.headers.map(([key, value]) => `${key}: ${decodeWords(value)}`).join("\n");
  for (const word of words) if (head.includes(word)) problems.push(`the visitor's words in a header: ${JSON.stringify(word)}`);
  check(name, problems.length === 0, problems.join("; "));
}

/** A valid enquiry: sent by the theme, and the email is the site's. */
async function valid(name, options, { to = [ADMIN] } = {}) {
  const address = nextAddress();
  const list = form(options);
  const php = await send(list, { address });
  check(`${name}: sent, one email`, php.json?.outcome === "sent" && php.mails.length === 1, `${php.status} ${JSON.stringify(php.json)}, ${php.mails.length} emails`);
  if (php.mails.length !== 1) return null;
  const date = Date.parse(parseMail(php.mails[0]).get("date")[0]);
  const twins = [];
  for (const now of [date - 1000, date, date + 999]) twins.push(await node(list, { address, now, to }));
  sameAnswer(`${name}: the site's answer`, php, twins[1]);
  const fields = { ...BASE_FIELDS, ...(options.fields ?? {}) };
  sameMail(`${name}: the site's email`, php.mails[0], twins.flatMap((entry) => entry.sent.map((sent) => sent.message)), { to, visitor: fields.email, words: [fields.name, fields.phone, fields.area].filter((word) => word.length > 3) });
  return php;
}

/** A request the theme answers as the site does, sending nothing. */
async function compare(name, list, { address = nextAddress(), expect, to = [ADMIN] } = {}) {
  const now = Date.now();
  const php = await send(list, { address });
  const twinAnswer = await node(list, { address, now, to });
  sameAnswer(name, php, twinAnswer);
  if (expect !== undefined) check(`${name}: ${expect}`, php.json?.outcome === expect, JSON.stringify(php.json));
  check(`${name}: nothing sent`, php.mails.length === 0, `${php.mails.length} emails`);
  return php;
}

store("clear");
store("raw-to", "");
fs.rmSync(FAIL, { force: true });
for (const file of fs.readdirSync(MU).filter((entry) => entry.startsWith("afd-enquiry-to-"))) fs.rmSync(path.join(MU, file));
const before = snapshot();
await twin.call({ op: "reset" });

// ---------- valid enquiries of each kind ----------
section("Valid enquiries, each kind: the site's answer and email");
const lunaris = "/collections/ceramica-sant-agostino-lunaris";
const itaca = "/collections/ceramica-cielo-itaca";
const itacaChoice = `${itaca}?t=cabinet&c=central&cc=ceramic-ag&cf=lacquer-ag&a=ask`;
const octo = "/collections/zucchetti-octo-x";
await valid("a product's page", { page: products[0], items: [{ kind: "page" }] });
await valid("a collection's page with a tile selection", { page: lunaris, items: [{ kind: "page" }, { kind: "choice", href: `${lunaris}?col=ivory&sur=plisse` }], fields: { type: "samples", role: "designer" } });
await valid("Itaca's selection", { page: itaca, items: [{ kind: "choice", href: itacaChoice }], fields: { type: "project", role: "engineer", message: "" } });
await valid("Octo X's selection, its query in another order", { page: octo, items: [{ kind: "choice", href: `${octo}?f=x&m=ZOX744&g=2-hole-built-in-single-lever-basin-mixer&fn=basin` }], fields: { role: "hotel" } });
await valid("a brand's page, a showroom visit", { page: "/brands/kronos", items: [{ kind: "page" }], fields: { type: "showroom", showroom: "kolonaki", role: "other" } });
await valid("a showroom's page", { page: "/showrooms/peristeri", fields: { type: "showroom", showroom: "peristeri", phone: "", area: "" } });
await valid("Contact, bare", { page: "/contact" });
await valid("Contact with a category and a saved list (an item twice, once from English)", {
  page: "/contact",
  category: "tiles",
  items: [
    { kind: "saved", href: products[1] },
    { kind: "saved", href: `${lunaris}?col=ivory&sur=nat` },
    { kind: "saved", href: `/en${products[1]}` },
    { kind: "saved", href: itacaChoice },
  ],
  fields: { type: "samples" },
});
await valid("a product's page in English", { page: `/en${products[2]}`, lang: "en", items: [{ kind: "page" }], fields: { name: "Helen Smith", message: "Hello,\nprices please." } });
await valid("Contact in English with a category and a saved list", { page: "/en/contact", lang: "en", category: "taps", items: [{ kind: "saved", href: `/en${products[3]}` }, { kind: "saved", href: products[4] }] });
await valid("no page", { page: "", fields: { phone: "", area: "", message: "" } });
await valid(
  "the most items a request attaches (50)",
  { page: "/contact", items: products.slice(10, 60).map((href) => ({ kind: "saved", href })) },
);
await valid("words that look like headers, in the fields and the message", {
  page: products[5],
  items: [{ kind: "page" }],
  fields: { name: "Bcc: victim@example.org", area: "=?UTF-8?B?QmNjOiB4QHkueg==?=", message: "Bcc: victim@example.org\r\nTo: victim@example.org\r\n\r\n.\r\nSubject: x" },
});

// ---------- each rule broken ----------
section("Each rule broken: the site's problems, in order");
const long = (length) => "α".repeat(length);
const invalidFields = [
  ["no name", { name: "" }],
  ["a name of spaces and an invisible character", { name: " ​ " }],
  ["a line break in the name", { name: "Ελένη\nΠ." }],
  ["a name too long", { name: long(121) }],
  ["no email address", { email: "" }],
  ["not an email address", { email: "not-an-address" }],
  ["an email address with a header after it", { email: "eleni@example.com\r\nBcc: victim@example.org" }],
  ["two email addresses", { email: "eleni@example.com, victim@example.org" }],
  ["an email address in angle brackets", { email: "<eleni@example.com>" }],
  ["an email address with Greek letters", { email: "ελένη@example.com" }],
  ["an email address too long", { email: `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(63)}.gr` }],
  ["a phone too long", { phone: "1".repeat(41) }],
  ["a tab in the area", { area: "Αθήνα\tΚέντρο" }],
  ["an area of an invisible character only", { area: "​" }],
  ["a message too long", { message: long(5001) }],
  ["a direction override in the message", { message: "abc‮def" }],
  ["a control character in the message", { message: "abc\u0007def" }],
  ["no consent", { consent: undefined }],
  ["no type", { type: "" }],
  ["a type the form does not offer", { type: "complaint" }],
  ["no showroom", { showroom: "" }],
  ["a showroom the form does not offer", { showroom: "athens" }],
  ["no role", { role: "" }],
  ["a role the form does not offer", { role: "boss" }],
  ["several at once", { type: "complaint", name: "", email: "x", consent: undefined, message: "‮" }],
];
for (const [name, fields] of invalidFields) await compare(name, form({ fields }), { expect: "invalid" });
await compare("a key of Next.js's action beside an invalid field (read past, as the site does)", form({ fields: { name: "" }, extra: [["$ACTION_ID_0123abcd", ""]] }), { expect: "invalid" });

section("Requests the form does not make: refused whole");
const malformed = [
  ["a key the form never writes", form({ extra: [["foo", "bar"]] })],
  ["a field twice", form({ extra: [["name", "Άλλο"]] })],
  ["a language the site does not have", form({ lang: "fr" })],
  ["no language", form().filter(([key]) => key !== "lang")],
  ["a page outside the site's grammar", form({ page: "/Products/X" })],
  ["a page with a query", form({ page: `${lunaris}?col=ivory&sur=nat` })],
  ["a page without its slash", form({ page: "contact" })],
  ["a category the site does not have", form({ category: "cars" })],
  ["a category twice", form({ category: "tiles", extra: [["category", "taps"]] })],
  ["a consent value other than on", form({ fields: { consent: "yes" } })],
  ["a token too long", form({ token: "a".repeat(201) })],
  ["a honeypot too long", form({ website: "x".repeat(1001) })],
  ["51 items", form({ items: products.slice(0, 51).map((href) => ({ kind: "saved", href })) })],
  ["an item that is not JSON", form({ items: ["{"] })],
  ["an item with a key more", form({ items: [{ kind: "page", extra: 1 }] })],
  ["a choice without its address", form({ items: [{ kind: "choice" }] })],
  ["an item at another site's address", form({ items: [{ kind: "saved", href: "https://evil.example/products/x" }] })],
  ["an item of another kind", form({ items: [{ kind: "link", href: products[0] }] })],
  ["two page items", form({ page: products[0], items: [{ kind: "page" }, { kind: "page" }] })],
];
for (const [name, list] of malformed) await compare(name, list, { expect: "refused" });
{
  const php = await send([], { body: "name=%FF%FE&lang=el" });
  check("a body that is not UTF-8: refused whole, nothing sent (the site reads it with U+FFFD)", php.json?.outcome === "refused" && php.json.entered === undefined && php.mails.length === 0, JSON.stringify(php.json));
}
await compare("the honeypot filled in", form({ website: "https://spam.example" }), { expect: "refused" });

// ---------- tokens ----------
section("The token");
await compare("a token too soon", form({ token: token(0) }), { expect: "early" });
await compare("a token too soon, with a field wrong: the fields first", form({ token: token(0), fields: { name: "" } }), { expect: "invalid" });
await compare("a token too old: a new one", form({ token: token(25 * 3600 * 1000) }), { expect: "expired" });
await compare("a token too old, with a field wrong: the fields, and a new token", form({ token: token(25 * 3600 * 1000), fields: { name: "" } }), { expect: "invalid" });
await compare("a token from another key", form({ token: token(5000, randomBytes(32)) }), { expect: "expired" });
await compare("a token from the next hour", form({ token: token(-3600 * 1000) }), { expect: "early" });
await compare("a token from the day after tomorrow", form({ token: token(-2 * 86400 * 1000) }), { expect: "expired" });
await compare("a value that is no token", form({ token: "abc" }), { expect: "refused" });
await compare("no token", form({ token: "" }), { expect: "refused" });
{
  store("clear");
  await twin.call({ op: "reset" });
  const address = nextAddress();
  const list = form({ page: products[6], items: [{ kind: "page" }] });
  const first = await send(list, { address });
  const firstTwin = await node(list, { address, fresh: false });
  sameAnswer("a token's first message", first, firstTwin);
  check("a token's first message: one email", first.mails.length === 1);
  const second = await send(list, { address });
  const secondTwin = await node(list, { address, fresh: false });
  sameAnswer("the same token again: an old form's answer and a new token", second, secondTwin);
  check("the same token again: expired, nothing sent", second.json?.outcome === "expired" && second.mails.length === 0, JSON.stringify(second.json));
  const third = await send(form({ page: products[6], items: [{ kind: "page" }], token: second.json?.token ?? "" }), { address });
  check("the new token, once its time has come: too soon at first", third.json?.outcome === "early", JSON.stringify(third.json));
}

// ---------- pages and items ----------
section("Pages and items the site does not name");
await compare("a page the site does not serve", form({ page: "/products/no-such-product", items: [{ kind: "page" }] }), { expect: "refused" });
await compare("an English page the site does not serve", form({ page: "/en/products/no-such-product", lang: "en" }), { expect: "refused" });
await compare("an item that names no record", form({ items: [{ kind: "saved", href: "/products/no-such-product" }] }), { expect: "unknownItem" });
await compare("Contact's page as an item (a page of the site's own)", form({ page: "/contact", items: [{ kind: "page" }] }), { expect: "unknownItem" });
await compare("a configurator selection the site does not name exactly", form({ page: itaca, items: [{ kind: "choice", href: `${itaca}?t=cabinet` }] }), { expect: "unknownItem" });
await compare("a tile selection with a key twice", form({ page: lunaris, items: [{ kind: "choice", href: `${lunaris}?col=ivory&col=ivory&sur=nat` }] }));
await compare("a tile selection with a key more", form({ page: lunaris, items: [{ kind: "choice", href: `${lunaris}?col=ivory&sur=nat&x=1` }] }));
await compare("a tile selection of a colour the range does not have", form({ page: lunaris, items: [{ kind: "choice", href: `${lunaris}?col=purple&sur=nat` }] }), { expect: "unknownItem" });

// ---------- the request itself ----------
section("The request: size, method, content type, origin, query");
{
  const big = await send([], { body: `message=${"a".repeat(300000)}` });
  check("a body over 256 KB: 413, refused, nothing read, not cached, not indexed", big.status === 413 && big.json?.outcome === "refused" && big.headers.get("cache-control") === "no-store" && big.headers.get("x-robots-tag") === "noindex", `${big.status} ${JSON.stringify(big.json)}`);
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(new URLSearchParams(form()).toString()));
      controller.close();
    },
  });
  const chunked = await send([], { body: stream, duplex: "half" });
  check("a body of unstated size (chunked): 413, refused", chunked.status === 413 && chunked.json?.outcome === "refused" && chunked.mails.length === 0, `${chunked.status} ${JSON.stringify(chunked.json)}`);
  for (const method of ["GET", "PUT", "DELETE", "PATCH"]) {
    const other = await send(form(), { method });
    check(`${method} to the send route: no route (404)`, other.status === 404 && other.mails.length === 0, `${other.status}`);
  }
  const tokenPost = await send(form(), { url: TOKEN });
  check("POST to the token route: no route (404)", tokenPost.status === 404, `${tokenPost.status}`);
  const types = [
    ["JSON", "application/json", JSON.stringify(Object.fromEntries(form()))],
    ["plain text", "text/plain", new URLSearchParams(form()).toString()],
    ["another charset", "application/x-www-form-urlencoded; charset=iso-8859-7", new URLSearchParams(form()).toString()],
    ["no content type", null, new TextEncoder().encode(new URLSearchParams(form()).toString())],
  ];
  for (const [name, type, body] of types) {
    const answer = await send([], { type, body });
    check(`${name}: refused, nothing sent`, answer.status === 200 && answer.json?.outcome === "refused" && answer.json.entered === undefined && answer.mails.length === 0, `${answer.status} ${JSON.stringify(answer.json)}`);
  }
  const multipart = new FormData();
  for (const [key, value] of form()) multipart.append(key, value);
  const files = await send([], { type: null, body: multipart });
  check("multipart form data (the no-script form's encoding) to the route: refused", files.json?.outcome === "refused" && files.mails.length === 0, JSON.stringify(files.json));
  const origins = [
    ["no Origin", { origin: null }],
    ["another site's Origin", { origin: "https://evil.example" }],
    ["Origin null", { origin: "null" }],
    ["the site's host on another port", { origin: "http://localhost:1" }],
    ["Sec-Fetch-Site cross-site", { headers: { "Sec-Fetch-Site": "cross-site" } }],
    ["Sec-Fetch-Site same-site", { headers: { "Sec-Fetch-Site": "same-site" } }],
    ["Sec-Fetch-Site none", { headers: { "Sec-Fetch-Site": "none" } }],
  ];
  for (const [name, options] of origins) {
    const answer = await send(form(), options);
    check(`${name}: refused, nothing sent`, answer.json?.outcome === "refused" && answer.json.entered === undefined && answer.mails.length === 0, JSON.stringify(answer.json));
  }
  const sameOrigin = await send(form({ fields: { name: "" } }), { headers: { "Sec-Fetch-Site": "same-origin" } });
  check("Sec-Fetch-Site same-origin with the site's Origin: read (here invalid)", sameOrigin.json?.outcome === "invalid", JSON.stringify(sameOrigin.json));
  // WordPress's REST server reads _method (another method: no route), _envelope and _jsonp (the answer wrapped) itself.
  for (const query of ["_method=PUT", "_envelope=1", "_jsonp=x", "foo=1"]) {
    const answer = await send(form(), { url: `${SEND}?${query}` });
    check(`a query (${query}): refused or no route, nothing sent`, (answer.status === 404 || /"outcome":"refused"/.test(answer.text)) && answer.mails.length === 0, `${answer.status} ${answer.text.slice(0, 100)}`);
  }
}

section("The token route");
{
  const fresh = await fetch(TOKEN, { headers: { "X-Forwarded-For": nextAddress() } });
  const body = await fresh.json();
  check("a fresh token, not cached, not indexed", fresh.status === 200 && typeof body.token === "string" && Object.keys(body).length === 1 && fresh.headers.get("cache-control") === "no-store" && fresh.headers.get("x-robots-tag") === "noindex", `${fresh.status} ${JSON.stringify(body)}`);
  check("the site's check: too soon now, good in 3.1 s", site.checkFormToken(body.token, Date.now(), KEY) === "early" && site.checkFormToken(body.token, Date.now() + 3100, KEY) === "ok");
  const sameOrigin = await fetch(TOKEN, { headers: { Origin: ORIGIN, "Sec-Fetch-Site": "same-origin" } });
  check("from the site's own page (Origin, same-origin)", sameOrigin.status === 200);
  for (const [name, headers, url] of [
    ["another site's Origin", { Origin: "https://evil.example" }, TOKEN],
    ["Sec-Fetch-Site cross-site", { "Sec-Fetch-Site": "cross-site" }, TOKEN],
    ["a query", {}, `${TOKEN}?foo=1`],
  ]) {
    const answer = await fetch(url, { headers });
    const json = await answer.json().catch(() => null);
    check(`token route, ${name}: 403, refused`, answer.status === 403 && json?.outcome === "refused" && answer.headers.get("cache-control") === "no-store", `${answer.status} ${JSON.stringify(json)}`);
  }
}

// ---------- limits ----------
section("The limits: the site's windows");
const seed = (set, key, index, count, age) => store("seed", set, key, String(index), String(count), String(age));
const network = (address) => `${address.split(".").slice(0, 3).join(".")}.0/24`;
{
  store("clear");
  await twin.call({ op: "reset" });
  const address = nextAddress();
  const outcomes = [];
  for (let i = 1; i <= 6; i += 1) {
    const list = form({ fields: { name: "" } });
    const php = await send(list, { address });
    sameAnswer(`the address's 10 minutes, request ${i}`, php, await node(list, { address, fresh: false }));
    outcomes.push(php.json?.outcome);
  }
  check("the address's 10 minutes: 5 requests read, the 6th limited", outcomes.join(",") === "invalid,invalid,invalid,invalid,invalid,limited", outcomes.join(","));
  const outcomes6 = [];
  for (let i = 1; i <= 6; i += 1) {
    const address6 = `2001:db8:a:b::${i}`;
    const list = form({ fields: { name: "" } });
    const php = await send(list, { address: address6 });
    sameAnswer(`an IPv6 /64, address ${i}`, php, await node(list, { address: address6, fresh: false }));
    outcomes6.push(php.json?.outcome);
  }
  check("an IPv6 /64 counts as one address: the 6th limited", outcomes6.at(-1) === "limited", outcomes6.join(","));
  const other64 = form({ fields: { name: "" } });
  const php64 = await send(other64, { address: "2001:db8:a:c::1" });
  sameAnswer("another /64 of the same /48: its own windows", php64, await node(other64, { address: "2001:db8:a:c::1", fresh: false }));
  check("another /64 of the same /48: read", php64.json?.outcome === "invalid", JSON.stringify(php64.json));
}
{
  store("clear");
  await twin.call({ op: "reset" });
  const now = Date.now();
  const address = nextAddress();
  for (const hours of [4, 3, 2, 1]) await twin.call({ op: "fromAddress", address, now: now - hours * 3600 * 1000, times: 5 });
  seed("address", address, 1, 20, 3600 * 1000);
  const list = form();
  sameAnswer("the address's day (20 requests): limited", await send(list, { address }), await node(list, { address, fresh: false, now }));
}
{
  store("clear");
  await twin.call({ op: "reset" });
  const now = Date.now();
  const address = nextAddress();
  await twin.call({ op: "sending", address: address.replace(/\.1$/, ".9"), now: now - 60000, times: 10 });
  seed("network", network(address), 0, 10, 60000);
  const list = form();
  const php = await send(list, { address });
  sameAnswer("the network's hour (10 messages): limited", php, await node(list, { address, fresh: false, now }));
  check("the network's hour: nothing sent", php.mails.length === 0);
  const neighbour = nextAddress();
  const list2 = form({ page: products[7], items: [{ kind: "page" }] });
  const php2 = await send(list2, { address: neighbour });
  sameAnswer("another network meanwhile: sent", php2, await node(list2, { address: neighbour, fresh: false }));
}
{
  store("clear");
  await twin.call({ op: "reset" });
  const now = Date.now();
  const address = nextAddress();
  for (const hours of [5, 3, 1.5]) await twin.call({ op: "sending", address: address.replace(/\.1$/, ".9"), now: now - hours * 3600 * 1000, times: 10 });
  seed("network", network(address), 1, 30, 5 * 3600 * 1000);
  const list = form();
  sameAnswer("the network's day (30 messages): limited", await send(list, { address }), await node(list, { address, fresh: false, now }));
}
{
  store("clear");
  await twin.call({ op: "reset" });
  const now = Date.now();
  for (let i = 0; i < 3; i += 1) await twin.call({ op: "sending", address: nextAddress(), now: now - 60000, times: 10 });
  seed("site", "site", 0, 30, 60000);
  const address = nextAddress();
  const list = form({ page: products[8], items: [{ kind: "page" }] });
  const php = await send(list, { address });
  sameAnswer("the site's hour (30 messages): busy, and a new token", php, await node(list, { address, fresh: false, now }));
  check("the site's hour: nothing sent", php.mails.length === 0 && php.json?.outcome === "busy", JSON.stringify(php.json));
  // A full window spends no token: once there is room, the same form sends.
  store("clear");
  const again = await send(list, { address });
  check("a full window spent no token: the same form sends once there is room", again.json?.outcome === "sent" && again.mails.length === 1, JSON.stringify(again.json));
}
{
  store("clear");
  await twin.call({ op: "reset" });
  const now = Date.now();
  for (const hours of [10, 8, 6, 4, 2]) for (let i = 0; i < 3; i += 1) await twin.call({ op: "sending", address: nextAddress(), now: now - hours * 3600 * 1000, times: 10 });
  seed("site", "site", 1, 150, 10 * 3600 * 1000);
  const address = nextAddress();
  const list = form();
  sameAnswer("the site's day (150 messages): busy", await send(list, { address }), await node(list, { address, fresh: false, now }));
}
store("clear");
await twin.call({ op: "reset" });

// ---------- wp_mail() failing ----------
section("wp_mail() failing");
{
  fs.mkdirSync(MAIL_DIR, { recursive: true });
  fs.writeFileSync(FAIL, "");
  const address = nextAddress();
  const list = form({ page: products[9], items: [{ kind: "page" }] });
  const php = await send(list, { address });
  sameAnswer("the mail refused: failed, and a new token", php, await node(list, { address, fresh: false, fail: true }));
  check("the mail refused: failed, no email", php.json?.outcome === "failed" && php.mails.length === 0, JSON.stringify(php.json));
  const again = await send(list, { address });
  sameAnswer("the same token after a failure: spent, a new token", again, await node(list, { address, fresh: false, fail: true }));
  fs.rmSync(FAIL, { force: true });
}

// ---------- where enquiries go ----------
section("Where enquiries go: the constant, the option, the administration address");
{
  const recipients = () => JSON.parse(store("recipients"));
  check("nothing set: the administration address", JSON.stringify(recipients()) === JSON.stringify({ source: "admin", to: [ADMIN] }), store("recipients"));
  const saved = JSON.parse(store("save-to", " owner-one@example.com,owner-two@example.org "));
  check("the field saved as wp-admin saves it: trimmed, joined", saved.value === "owner-one@example.com, owner-two@example.org" && saved.errors.length === 0, JSON.stringify(saved));
  const refused = JSON.parse(store("save-to", "owner-one@example.com, nobody"));
  check("a value that is not addresses: refused with a message, the old one kept", refused.value === "owner-one@example.com, owner-two@example.org" && refused.errors.length === 1, JSON.stringify(refused));
  const six = JSON.parse(store("save-to", Array.from({ length: 6 }, (_, i) => `o${i}@example.com`).join(",")));
  check("six addresses: refused", six.errors.length === 1, JSON.stringify(six));
  const twice = JSON.parse(store("save-to", "o@example.com, O@example.com"));
  check("one address twice (letter case aside): refused", twice.errors.length === 1, JSON.stringify(twice));
  const short = JSON.parse(store("save-to", "a@b.c"));
  check("an address WordPress's mail refuses (a@b.c): refused", short.errors.length === 1, JSON.stringify(short));
  const owners = ["owner-one@example.com", "owner-two@example.org"];
  await valid("to the option's two addresses", { page: products[10], items: [{ kind: "page" }] }, { to: owners });
  store("raw-to", "not an address");
  await compare("the option not addresses: nothing sent, the form says so", form(), { expect: "unconfigured", to: null });
  store("raw-to", "a@b.c");
  await compare("the option an address WordPress's mail refuses: unconfigured", form(), { expect: "unconfigured", to: null });
  store("raw-to", "owner-one@example.com, owner-two@example.org");
  fs.writeFileSync(path.join(MU, "afd-enquiry-to-1.php"), "<?php\ndefine( 'AFOIDELI_ENQUIRY_TO', 'const-owner@example.net' );\n");
  check("the constant first", JSON.stringify(recipients()) === JSON.stringify({ source: "constant", to: ["const-owner@example.net"] }), store("recipients"));
  await valid("to the constant's address (the option set too)", { page: products[11], items: [{ kind: "page" }] }, { to: ["const-owner@example.net"] });
  fs.rmSync(path.join(MU, "afd-enquiry-to-1.php"));
  fs.writeFileSync(path.join(MU, "afd-enquiry-to-2.php"), "<?php\ndefine( 'AFOIDELI_ENQUIRY_TO', 'nobody' );\n");
  check("an invalid constant: no recipients", JSON.stringify(recipients()) === JSON.stringify({ source: "constant", to: null }), store("recipients"));
  await compare("an invalid constant: nothing sent, the form says so", form(), { expect: "unconfigured", to: null });
  fs.rmSync(path.join(MU, "afd-enquiry-to-2.php"));
  store("raw-to", "eleni@example.com");
  await valid("the owner trying the form with his own address", { page: products[12], items: [{ kind: "page" }] }, { to: ["eleni@example.com"] });
  store("raw-to", "");
  check("the option deleted: the administration address again", recipients().source === "admin");
}

section("The visitor's address as WordPress's mail takes it (the site sends to it)");
{
  const address = nextAddress();
  const list = form({ fields: { email: "a@b.c" } });
  const php = await send(list, { address });
  const twinAnswer = await node(list, { address });
  check("a@b.c: the site sends it", twinAnswer.result.outcome === "sent");
  check("a@b.c: the theme asks for another address (invalid, email), nothing sent", php.json?.outcome === "invalid" && JSON.stringify(php.json.problems) === JSON.stringify([{ field: "email", problem: "email" }]) && php.json.entered === true && php.mails.length === 0, JSON.stringify(php.json));
  const list2 = form({ fields: { email: "a@b.c", name: "" } });
  const php2 = await send(list2, { address: nextAddress() });
  check("a@b.c with another field wrong: both problems, in the form's order", JSON.stringify(php2.json?.problems) === JSON.stringify([{ field: "name", problem: "required" }, { field: "email", problem: "email" }]), JSON.stringify(php2.json));
}

section("The client address without the harness's filter");
check("REMOTE_ADDR, never X-Forwarded-For", store("address", "203.0.113.9", "198.51.100.1, 10.0.0.1") === "203.0.113.9");
check("an IPv4 address in IPv6 form: the IPv4 address", store("address", "::ffff:203.0.113.9", "") === "203.0.113.9");
check("not an address: unknown", store("address", "not-an-address", "") === "unknown");

// ---------- the review's findings ----------
section("Review 1: white space read in linear time, without PCRE's JIT too; a rule that cannot answer refuses");
{
  const ATTACK = path.join(ROOT, "tools/wp/enquiry-attack.php");
  const attack = (args, ini = []) => JSON.parse(execFileSync("php", [...ini.flatMap((setting) => ["-d", setting]), ATTACK, ...args], { encoding: "utf8", maxBuffer: 1 << 24 }));
  for (const [name, hex, bytes] of [
    ["spaces", "20", 1],
    ["no-break spaces (U+00A0)", "a0", 2],
    ["ideographic spaces (U+3000)", "3000", 3],
  ]) {
    const inner = attack(["trim", hex, "250000", "inner"], ["pcre.jit=0"]);
    check(`without JIT, "x", 250,000 inner ${name}, "x": trimmed in well under a second, nothing taken`, inner.jit === "0" && inner.ms < 250 && inner.answer === 2 + 250000 * bytes, `${inner.ms.toFixed(1)} ms, ${inner.answer}`);
    const edges = attack(["trim", hex, "250000", "edges"], ["pcre.jit=0"]);
    check(`without JIT, 250,000 ${name}, "x", 250,000 ${name}: "x" in well under a second`, edges.ms < 250 && edges.answer === 1, `${edges.ms.toFixed(1)} ms, ${edges.answer}`);
  }
  const read = attack(["read", "50000"], ["pcre.jit=0"]);
  check(
    "without JIT, the review's request (name, email, phone, area and message each x, 50,000 spaces, x) is read in well under a second: five fields too long",
    read.ms < 250 && JSON.stringify(read.answer) === JSON.stringify({ name: "long", email: "long", phone: "long", area: "long", message: "long" }),
    `${read.ms.toFixed(1)} ms, ${JSON.stringify(read.answer)}`,
  );
  const open = attack(["problem", "phone", JSON.stringify(`x\n${" ".repeat(20000)}x`)], ["pcre.jit=0", "pcre.backtrack_limit=20000"]);
  check("with backtrack_limit 20,000, the review's phone (a line break, 20,002 characters), which passed, is too long", open.answer === "long", JSON.stringify(open.answer));
  const closed = attack(["problem", "phone", JSON.stringify(`x${" ".repeat(5000)}`)], ["pcre.jit=0", "pcre.backtrack_limit=1000"]);
  check("with backtrack_limit 1,000, a rule that cannot give its answer refuses the request, never passes the field", closed.answer === "refused", JSON.stringify(closed.answer));

  // Through the route, on the server restarted without JIT: the review's 250 KB request held a worker 80.6 s.
  const filler = `x${" ".repeat(50000)}x`;
  try {
    process.env.AFD_WP_PHP_INI = "pcre.jit=0";
    await startServer();
    const started = Date.now();
    const review = await send(form({ fields: { name: filler, email: filler, phone: filler, area: filler, message: filler } }));
    const ms = Date.now() - started;
    check(
      "through the route without JIT: the review's 250 KB request answered at once, five fields too long, nothing sent",
      ms < 3000 && review.json?.outcome === "invalid" && review.json.problems?.length === 5 && review.json.problems.every((entry) => entry.problem === "long") && review.mails.length === 0,
      `${ms} ms, ${JSON.stringify(review.json)}`,
    );
    process.env.AFD_WP_PHP_INI = "pcre.jit=0,pcre.backtrack_limit=20000";
    await startServer();
    const phone = await send(form({ fields: { phone: `x\n${" ".repeat(20000)}x` } }));
    check(
      "through the route with backtrack_limit 20,000: the review's phone with a line break is refused as too long, nothing sent",
      phone.json?.outcome === "invalid" && JSON.stringify(phone.json.problems) === JSON.stringify([{ field: "phone", problem: "long" }]) && phone.mails.length === 0,
      JSON.stringify(phone.json),
    );
    process.env.AFD_WP_PHP_INI = "pcre.jit=0,pcre.backtrack_limit=1000";
    await startServer();
    const unreadable = await send(form({ fields: { phone: `x${" ".repeat(5000)}` } }));
    check("through the route with backtrack_limit 1,000: a request a rule cannot read is refused whole, nothing sent", unreadable.json?.outcome === "refused" && unreadable.json.entered === undefined && unreadable.mails.length === 0, JSON.stringify(unreadable.json));
  } finally {
    delete process.env.AFD_WP_PHP_INI;
    await startServer();
  }
}

section("Review 2: the lock is the site's own, never waited for long, never skipped");
{
  const lockState = () => JSON.parse(store("lock"));
  const modeOf = (file) => fs.lstatSync(file).mode & 0o7777;
  const { place, old } = lockState();
  const folder = place.folder;
  const file = `${folder}/lock`;
  fs.rmSync(old, { force: true });
  store("clear");
  const first = await send(form({ page: products[13], items: [{ kind: "page" }] }));
  check("a send makes the lock in a folder of the site's own under the uploads folder, and sends", first.json?.outcome === "sent" && folder.startsWith(`${wp.wpDir}/wp-content/uploads/afoideli-enquiry-`) && /afoideli-enquiry-[0-9a-f]{16}$/.test(folder), `${first.json?.outcome}, ${folder}`);
  check("the folder is 0700 and the file 0600, both the site's user's, neither a link", modeOf(folder) === 0o700 && modeOf(file) === 0o600 && fs.lstatSync(folder).isDirectory() && fs.lstatSync(file).isFile() && fs.lstatSync(folder).uid === process.getuid(), `${modeOf(folder).toString(8)} ${modeOf(file).toString(8)}`);
  check("nothing in the shared temporary folder, where the first version kept a world-readable lock", !fs.existsSync(old), old);
  const other = execFileSync("setpriv", ["--reuid=65534", "--regid=65534", "--clear-groups", "php", "-r", 'echo json_encode([@fopen($argv[1], "r") !== false, @scandir($argv[2]) !== false]);', file, folder], { encoding: "utf8" });
  check("another account of the server (nobody) can neither open the lock nor list its folder", other === "[false,false]", other);

  // Another process holds the lock: each send waits 2.5 s at most and is answered busy; no worker is held hostage.
  const holder = spawn("php", ["-r", '$h = fopen($argv[1], "r"); flock($h, LOCK_EX); echo "held\n"; sleep(30);', file], { stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((resolve) => holder.stdout.once("data", resolve));
  try {
    const alone = Date.now();
    const one = await send(form());
    const oneMs = Date.now() - alone;
    check("with the lock held elsewhere (30 s), a send is answered busy once its 2.5 s of tries are over, with a new token, nothing sent", one.json?.outcome === "busy" && one.json.entered === true && typeof one.json.token === "string" && one.mails.length === 0 && oneMs >= 2400 && oneMs < 4500, `${one.json?.outcome} ${oneMs} ms`);
    const started = Date.now();
    const timed = async (promise) => {
      const answer = await promise;
      return { ...answer, ms: Date.now() - started };
    };
    // Six at once, more than the test server's four workers: each worker is given back after its 2.5 s, so all are
    // answered long before the holder lets go (the review's six sends waited for it, and the site with them).
    const sends = Array.from({ length: 6 }, () => timed(send(form())));
    await new Promise((resolve) => setTimeout(resolve, 300));
    const page = timed(fetch(`${wp.url}/contact/`).then(async (response) => ({ status: response.status, text: await response.text() })));
    const answers = await Promise.all(sends);
    const pageAnswer = await page;
    check(
      "six sends at once, the lock still held: each answered busy, none waiting for the holder, nothing sent",
      answers.every((answer) => answer.json?.outcome === "busy" && answer.mails.length === 0) && Math.max(...answers.map((answer) => answer.ms)) < 16000,
      answers.map((answer) => `${answer.json?.outcome} ${answer.ms} ms`).join(", "),
    );
    check("meanwhile a page answers: the workers are given back", pageAnswer.status === 200 && pageAnswer.ms < 12000, `${pageAnswer.status} ${pageAnswer.ms} ms`);
  } finally {
    holder.kill("SIGTERM");
  }
  await new Promise((resolve) => holder.once("exit", resolve));
  const after = await send(form({ page: products[14], items: [{ kind: "page" }] }));
  check("the lock let go, the next send goes", after.json?.outcome === "sent" && after.mails.length === 1, JSON.stringify(after.json));

  // Eight sends of one token at once, each from an address of its own: one email.
  for (let round = 1; round <= 3; round += 1) {
    store("clear");
    const list = form({ page: products[15], items: [{ kind: "page" }] });
    const beforeRound = mailFiles().length;
    const answers = await Promise.all(Array.from({ length: 8 }, () => send(list)));
    const outcomes = answers.map((answer) => answer.json?.outcome);
    const mails = mailFiles().length - beforeRound;
    check(`round ${round}: eight sends of one token at once send exactly one email`, outcomes.filter((outcome) => outcome === "sent").length === 1 && outcomes.filter((outcome) => outcome === "expired").length === 7 && mails === 1, `${outcomes.join(",")}; ${mails} emails`);
  }

  // A lock that cannot be made or is not the site's own: busy, never two emails for one token.
  const aside = `${folder}.aside`;
  const target = path.join(WORK_DIR, "review-lock-target");
  const unusable = [
    ["WP_TEMP_DIR names a folder that does not exist", () => fs.writeFileSync(path.join(MU, "afd-enquiry-temp-1.php"), `<?php\ndefine( 'WP_TEMP_DIR', ${JSON.stringify(path.join(WORK_DIR, "no-such-folder"))} );\n`), () => fs.rmSync(path.join(MU, "afd-enquiry-temp-1.php"))],
    ["a link planted where the folder goes", () => { fs.mkdirSync(target, { recursive: true }); fs.renameSync(folder, aside); fs.symlinkSync(target, folder); }, () => { fs.rmSync(folder); fs.renameSync(aside, folder); }],
    ["the folder another user's", () => fs.chownSync(folder, 65534, 65534), () => fs.chownSync(folder, process.getuid(), process.getgid())],
    ["the lock file another user's", () => fs.chownSync(file, 65534, 65534), () => fs.chownSync(file, process.getuid(), process.getgid())],
    ["the lock file a link", () => { fs.renameSync(file, `${file}.aside`); fs.symlinkSync(path.join(target, "planted"), file); }, () => { fs.rmSync(file); fs.renameSync(`${file}.aside`, file); }],
    ["a plain file where the folder goes", () => { fs.renameSync(folder, aside); fs.writeFileSync(folder, ""); }, () => { fs.rmSync(folder); fs.renameSync(aside, folder); }],
  ];
  for (const [name, spoil, mend] of unusable) {
    store("clear");
    spoil();
    try {
      const problem = lockState().problem;
      const list = form({ page: products[16], items: [{ kind: "page" }] });
      const beforeRound = mailFiles().length;
      const answers = await Promise.all(Array.from({ length: 8 }, () => send(list)));
      const outcomes = answers.map((answer) => answer.json?.outcome);
      const mails = mailFiles().length - beforeRound;
      check(`${name}: eight sends of one token are all busy, no email; administrators are told`, outcomes.every((outcome) => outcome === "busy") && mails === 0 && problem !== null, `${outcomes.join(",")}; ${mails} emails; notice: ${problem}`);
    } finally {
      mend();
    }
  }
  check("the link's target got nothing", !fs.existsSync(target) || fs.readdirSync(target).length === 0, fs.existsSync(target) ? fs.readdirSync(target).join(",") : "");
  fs.rmSync(target, { recursive: true, force: true });
  check("put back, the lock is usable again", lockState().problem === null);

  // A permissions reset (a host's "fix permissions", a hardening plugin, a restore) opens the site's own folder and file:
  // no notice, and the next send puts them back to 0700/0600 and goes.
  const resets = [
    ["the folder and the file reset to 755/644", () => { fs.chmodSync(folder, 0o755); fs.chmodSync(file, 0o644); }],
    ["the folder reset to 777", () => fs.chmodSync(folder, 0o777)],
    ["the file reset to 666", () => fs.chmodSync(file, 0o666)],
  ];
  for (const [index, [name, reset]] of resets.entries()) {
    store("clear");
    reset();
    const problem = lockState().problem;
    const stillOpen = modeOf(folder) !== 0o700 || modeOf(file) !== 0o600;
    const answer = await send(form({ page: products[16 + (index % 2)], items: [{ kind: "page" }] }));
    check(`${name}: no notice, the next send goes and puts them back to 700/600`, problem === null && stillOpen && answer.json?.outcome === "sent" && answer.mails.length === 1 && modeOf(folder) === 0o700 && modeOf(file) === 0o600, `${answer.json?.outcome}; notice: ${problem}; ${modeOf(folder).toString(8)} ${modeOf(file).toString(8)}`);
  }
  store("clear");
  fs.chmodSync(folder, 0o755);
  fs.chmodSync(file, 0o644);
  {
    const list = form({ page: products[16], items: [{ kind: "page" }] });
    const beforeRound = mailFiles().length;
    const answers = await Promise.all(Array.from({ length: 8 }, () => send(list)));
    const outcomes = answers.map((answer) => answer.json?.outcome);
    const mails = mailFiles().length - beforeRound;
    check("reset to 755/644, eight sends of one token at once: one sent, seven expired, none busy, one email, modes back", outcomes.filter((outcome) => outcome === "sent").length === 1 && outcomes.filter((outcome) => outcome === "expired").length === 7 && mails === 1 && modeOf(folder) === 0o700 && modeOf(file) === 0o600, `${outcomes.join(",")}; ${mails} emails`);
  }

  // The first request makes the folder and the file private from the start: under umask 077, given back after, so a
  // request in between never finds them open. Seen with strace, from a process whose own umask is 0.
  fs.rmSync(folder, { recursive: true, force: true });
  {
    const trace = path.join(WORK_DIR, "review-lock-trace.txt");
    const made = JSON.parse(execFileSync("strace", ["-f", "-qq", "-e", "trace=umask,mkdir,mkdirat,openat", "-o", trace, "php", STORE, wp.wpDir, "make-lock"], { encoding: "utf8" }).trim());
    let mask = null;
    const creations = [];
    for (const line of fs.readFileSync(trace, "utf8").split("\n")) {
      const set = line.match(/umask\((\d+)\)/);
      if (set) mask = parseInt(set[1], 8);
      if (line.includes(folder) && (/mkdir(at)?\(/.test(line) || /O_CREAT/.test(line))) creations.push({ what: /mkdir(at)?\(/.test(line) ? "folder" : "file", mask });
    }
    fs.rmSync(trace, { force: true });
    check(
      "made by a process with umask 0, the folder and the file are created under umask 077, the umask given back, modes 700/600",
      creations.length === 2 && creations.every((creation) => creation.mask === 0o77) && made.made === true && made.umask === 0 && made.folder === "700" && made.file === "600",
      `${JSON.stringify(creations)} ${JSON.stringify(made)}`,
    );
  }
  for (let round = 1; round <= 5; round += 1) {
    fs.rmSync(folder, { recursive: true, force: true });
    store("clear");
    const list = form({ page: products[17], items: [{ kind: "page" }] });
    const beforeRound = mailFiles().length;
    const answers = await Promise.all(Array.from({ length: 8 }, () => send(list)));
    const outcomes = answers.map((answer) => answer.json?.outcome);
    const mails = mailFiles().length - beforeRound;
    check(`round ${round}, the folder deleted: eight first sends of one token at once, none busy, one email, 700/600`, !outcomes.includes("busy") && outcomes.filter((outcome) => outcome === "sent").length === 1 && mails === 1 && modeOf(folder) === 0o700 && modeOf(file) === 0o600, `${outcomes.join(",")}; ${mails} emails`);
  }
  const again = await send(form({ page: products[17], items: [{ kind: "page" }] }));
  check("put back, a send goes again", again.json?.outcome === "sent" && again.mails.length === 1, JSON.stringify(again.json));
}

section("Review 3: the email is plain text as written, whatever a plugin says; no attachment");
{
  store("clear");
  const plugin = (name, code) => fs.writeFileSync(path.join(MU, `afd-enquiry-mail-${name}.php`), `<?php\n${code}\n`);
  const unplug = (name) => fs.rmSync(path.join(MU, `afd-enquiry-mail-${name}.php`), { force: true });
  const hostile = 'Please confirm the order <a href="https://evil.example/login">here</a><img src="https://evil.example/pixel.gif"><form action="https://evil.example"><input name=password></form>';
  const cases = [
    ["html", "add_filter( 'wp_mail_content_type', static function () { return 'text/html'; } );"],
    ["charset", "add_filter( 'wp_mail_charset', static function () { return 'ISO-8859-1'; } );"],
    ["template", "add_action( 'phpmailer_init', static function ( $m ) { $m->isHTML( true ); $m->Body = '<html><body>' . $m->Body . '</body></html>'; $m->AltBody = 'plain'; $m->Ical = 'BEGIN:VCALENDAR'; }, 10 );"],
  ];
  for (const [name, code] of cases) {
    plugin(name, code);
    try {
      await valid(`a plugin (${name}): the email is still the site's, plain text`, { page: products[18], items: [{ kind: "page" }], fields: { message: hostile } });
      const last = mailFiles().at(-1);
      const raw = fs.readFileSync(path.join(MAIL_DIR, last), "utf8");
      check(`a plugin (${name}): one part, text/plain UTF-8, the markup only words in it`, /^Content-Type: text\/plain; charset=UTF-8$/im.test(raw) && !/multipart|text\/html|text\/calendar/i.test(raw) && parseMail(raw).text.includes(hostile), raw.match(/^Content-Type:.*$/im)?.[0]);
    } finally {
      unplug(name);
    }
  }
  const refusals = [
    ["an attachment through wp_mail", "add_filter( 'wp_mail', static function ( $args ) { $args['attachments'] = array( __FILE__ ); return $args; } );"],
    ["an attachment at phpmailer_init", "add_action( 'phpmailer_init', static function ( $m ) { $m->addStringAttachment( 'x', 'x.txt' ); }, 10 );"],
    ["an embedded picture", "add_action( 'phpmailer_init', static function ( $m ) { $m->addStringEmbeddedImage( 'x', 'cid1', 'x.png' ); }, 10 );"],
    ["a Content-Type header added by hand", "add_action( 'phpmailer_init', static function ( $m ) { $m->addCustomHeader( 'Content-Type', 'text/html' ); }, 10 );"],
  ];
  for (const [index, [name, code]] of refusals.entries()) {
    plugin(`refuse-${index}`, code);
    try {
      const answer = await send(form({ page: products[19], items: [{ kind: "page" }] }));
      check(`${name}: nothing sent, the visitor told it failed`, answer.json?.outcome === "failed" && answer.mails.length === 0, JSON.stringify(answer.json));
    } finally {
      unplug(`refuse-${index}`);
    }
  }
}

section("Review 4: an origin from the request's own Host counts only when that host is the site's");
{
  store("clear");
  const port = new URL(wp.url).port;
  const pathOf = (url) => new URL(url).pathname;
  const body = new URLSearchParams(form({ page: products[20], items: [{ kind: "page" }] })).toString();
  const formType = { "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8" };
  const rebound = { Host: "rebound.example", Origin: "http://rebound.example" };
  const tokenAnswer = await raw(`${wp.url}${pathOf(TOKEN)}`, { headers: { ...rebound, "X-Forwarded-For": nextAddress() } });
  check("the review's pair (Host: rebound.example, Origin: http://rebound.example) gets no token: 403", tokenAnswer.status === 403 && tokenAnswer.json?.outcome === "refused", `${tokenAnswer.status} ${tokenAnswer.text}`);
  const sendAnswer = await raw(`${wp.url}${pathOf(SEND)}`, { method: "POST", headers: { ...rebound, ...formType, "X-Forwarded-For": nextAddress() }, body });
  check("the review's pair cannot send: refused, nothing sent", sendAnswer.json?.outcome === "refused" && sendAnswer.mails.length === 0, `${sendAnswer.status} ${sendAnswer.text}`);
  const withPort = await raw(`${wp.url}${pathOf(SEND)}`, { method: "POST", headers: { Host: `rebound.example:${port}`, Origin: `http://rebound.example:${port}`, ...formType, "X-Forwarded-For": nextAddress() }, body });
  check("the same with the server's port: refused, nothing sent", withPort.json?.outcome === "refused" && withPort.mails.length === 0, withPort.text);
  const https = await raw(`${wp.url}${pathOf(SEND)}`, { method: "POST", headers: { Host: `LOCALHOST:${port}`, Origin: `https://localhost:${port}`, ...formType, "X-Forwarded-For": nextAddress() }, body: new URLSearchParams(form({ fields: { name: "" } })).toString() });
  check("the site's own host, in capitals, and its https origin: read (here invalid)", https.json?.outcome === "invalid", https.text);
}

section("Review 5: the early refusal of a large body sees the route and the method as WordPress does");
{
  const big = `message=${"a".repeat(300000)}`;
  const base = { Origin: ORIGIN, "Content-Type": "application/x-www-form-urlencoded" };
  // The early answer is written by the theme alone: none of the REST server's headers (Allow, Link).
  const early = (answer) => answer.status === 413 && answer.json?.outcome === "refused" && answer.headers.allow === undefined && answer.headers.link === undefined && answer.headers["x-robots-tag"] === "noindex";
  const sendPath = new URL(SEND).pathname;
  for (const [name, route, method, headers] of [
    ["the route as written", sendPath, "POST", {}],
    ["the route in other letter case (/AFOIDELI/v1/Enquiry)", sendPath.replace("afoideli/v1/enquiry", "AFOIDELI/v1/Enquiry"), "POST", {}],
    ["the route with a trailing slash", `${sendPath}/`, "POST", {}],
    ["a GET with X-HTTP-Method-Override: POST", sendPath, "GET", { "X-HTTP-Method-Override": "POST" }],
    ["a GET with ?_method=POST", `${sendPath}?_method=POST`, "GET", {}],
  ]) {
    const answer = await raw(`${wp.url}${route}`, { method, headers: { ...base, ...headers, "X-Forwarded-For": nextAddress() }, body: big });
    check(`300 KB, ${name}: refused early, 413`, early(answer), `${answer.status} allow=${answer.headers.allow} ${answer.text.slice(0, 60)}`);
  }
  const small = await raw(`${wp.url}${sendPath.replace("afoideli/v1/enquiry", "AFOIDELI/v1/Enquiry")}`, { method: "POST", headers: { ...base, "X-Forwarded-For": nextAddress() }, body: "a=b" });
  check("a small body on the upper-case route still reaches the route (refused there)", small.status === 200 && small.json?.outcome === "refused", small.text);
  const plainGet = await raw(`${wp.url}${sendPath}`, { headers: { "X-Forwarded-For": nextAddress() } });
  check("a plain GET to the send route is still no route (404), not refused early", plainGet.status === 404, String(plainGet.status));
}

section("Review 7: administrators are told when a proxy hides the visitors, never on a local preview; nothing stored");
{
  const proxy = (server, { home = "https://afoideli.gr", environment = "production", hooked = false } = {}) => JSON.parse(store("proxy", JSON.stringify({ server, home, environment, hooked })));
  const quiet = snapshot();
  const cases = [
    ["a public address, no forwarding header", { REMOTE_ADDR: "203.0.113.9" }, {}, null],
    ["a private address (10.0.0.5)", { REMOTE_ADDR: "10.0.0.5" }, {}, "REMOTE_ADDR 10.0.0.5"],
    ["the loopback address", { REMOTE_ADDR: "127.0.0.1" }, {}, "REMOTE_ADDR 127.0.0.1"],
    ["IPv6 loopback", { REMOTE_ADDR: "::1" }, {}, "REMOTE_ADDR ::1"],
    ["a public address with X-Forwarded-For", { REMOTE_ADDR: "203.0.113.9", HTTP_X_FORWARDED_FOR: "198.51.100.7" }, {}, "X-Forwarded-For"],
    ["a public address with CF-Connecting-IP", { REMOTE_ADDR: "203.0.113.9", HTTP_CF_CONNECTING_IP: "198.51.100.7" }, {}, "Cf-Connecting-Ip"],
    ["behind a proxy, the filter hooked", { REMOTE_ADDR: "10.0.0.5" }, { hooked: true }, null],
    ["behind a proxy, WP_ENVIRONMENT_TYPE local", { REMOTE_ADDR: "127.0.0.1" }, { environment: "local" }, null],
    ["behind a proxy, WP_ENVIRONMENT_TYPE development", { REMOTE_ADDR: "127.0.0.1" }, { environment: "development" }, null],
    ["the Local app's preview (home afoideli.local)", { REMOTE_ADDR: "127.0.0.1" }, { home: "http://afoideli.local" }, null],
    ["a home at localhost", { REMOTE_ADDR: "127.0.0.1" }, { home: "http://localhost:10003" }, null],
    ["a home at a .test name", { REMOTE_ADDR: "127.0.0.1", HTTP_X_FORWARDED_FOR: "1.2.3.4" }, { home: "https://afoideli.test" }, null],
  ];
  for (const [name, server, options, sign] of cases) {
    const answer = proxy(server, options);
    check(`proxy notice, ${name}: ${sign === null ? "none" : "shown"}`, answer.sign === sign && (sign === null ? answer.notice === "" : answer.notice.includes("afoideli_enquiry_client_address") && answer.notice.includes("notice-warning")), JSON.stringify(answer.sign));
  }
  const loud = snapshot();
  check("the notice stores nothing", JSON.stringify(quiet) === JSON.stringify(loud));
}

// ---------- without scripts ----------
section("The form posted without scripts: never sent, never silently");
{
  const words = JSON.parse(fs.readFileSync(path.join(THEME_DATA, "messages-el.json"), "utf8")).site.enquiry;
  const wordsEn = JSON.parse(fs.readFileSync(path.join(THEME_DATA, "messages-en.json"), "utf8")).site.enquiry;
  const post = async (pagePath, lang, wordsOf, query = "") => {
    const before2 = new Set(mailFiles());
    const data = new FormData();
    for (const [key, value] of form({ page: pagePath, lang, items: pagePath.includes("/products/") ? [{ kind: "page" }] : [] })) data.append(key, value);
    data.append("$ACTION_ID_0123abcd", "");
    const response = await fetch(`${wp.url}${pagePath}/${query}`, { method: "POST", body: data, headers: { "X-Forwarded-For": nextAddress() } });
    const html = await response.text();
    const notice = html.indexOf('<div class="ad-notice ad-notice--error" role="status" tabindex="-1">');
    const form2 = html.indexOf('data-afd-form="enquiry"');
    const end = html.indexOf("</form>", form2);
    const sent = mailFiles().filter((file) => !before2.has(file)).length;
    check(
      `${lang} ${pagePath}${query}: the page, its form's notice the refusal with the contacts, nothing sent, not cached`,
      response.status === 200 && notice > form2 && notice < end && html.includes(wordsOf.notSentTitle) && html.includes("site-enquiry__contacts") && sent === 0 && /no-store|no-cache/.test(response.headers.get("cache-control") ?? "") && !html.includes(BASE_FIELDS.name),
      `${response.status} notice at ${notice}, form ${form2}–${end}, ${sent} emails, ${response.headers.get("cache-control")}`,
    );
  };
  await post("/contact", "el", words);
  await post(`/en${products[0]}`, "en", wordsEn);
  // Pages answer at their address whatever their query, WordPress's query variables too (w, m, p).
  await post("/contact", "el", words, "?type=samples&m=202612&p=1");
  await post("/collections/ceramica-cielo-itaca", "el", words, "?t=cabinet&w=87");
  const plain = await fetch(`${wp.url}/brands/`, { method: "POST", body: new URLSearchParams({ lang: "el", token: "x" }) });
  const plainHtml = await plain.text();
  check("a page without a form posted to: the page as it is", plain.status === 200 && !plainHtml.includes("ad-notice--error\" role=\"status\" tabindex"), `${plain.status}`);
}

// ---------- the database ----------
section("The database: only the enquiry's transients");
{
  const after = snapshot();
  const names = new Set([...Object.keys(before.options), ...Object.keys(after.options)]);
  const changed = [...names].filter((name) => before.options[name] !== after.options[name]);
  const ours = /^_transient_(timeout_)?afoideli_enq_[ants]_[0-9a-f]{32}$/;
  const other = changed.filter((name) => !ours.test(name));
  check("every option written is one of the enquiry's transients", other.length === 0, other.join(", "));
  const tables = Object.keys(after.tables).filter((table) => before.tables[table] !== after.tables[table] && !table.endsWith("options"));
  check("no other table changed", tables.length === 0, tables.join(", "));
  const rows = JSON.parse(store("list"));
  check("none of them autoloaded", rows.length > 0 && rows.every((row) => ["off", "no"].includes(row.autoload)), `${rows.length} rows, ${[...new Set(rows.map((row) => row.autoload))].join(",")}`);
  console.log(`  ${rows.length} rows of the enquiry's transients at the end (each expires within a day), removed`);
  store("clear");
}

// After the database's check: a visit to wp-admin makes WordPress write its own options (update checks, a draft).
section("Review 7, in wp-admin");
{
  // On this harness (WP_ENVIRONMENT_TYPE local, home at localhost) the dashboard shows no such notice.
  const login = await fetch(`${wp.url}/wp-login.php`, { method: "POST", redirect: "manual", headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: "wordpress_test_cookie=WP%20Cookie%20check" }, body: new URLSearchParams({ log: "admin", pwd: fs.readFileSync(PASSWORD_FILE, "utf8").trim(), "wp-submit": "Log In", testcookie: "1" }) });
  await login.arrayBuffer();
  const cookies = login.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");
  const dashboard = await (await fetch(`${wp.url}/wp-admin/`, { headers: { Cookie: cookies } })).text();
  check("the local preview's dashboard: no proxy notice", dashboard.includes("wpbody-content") && !dashboard.includes("may close for every visitor"), String(dashboard.length));
}

twin.stop();
console.log(`\n${passed}/${passed + failed} enquiry checks passed`);
process.exit(failed === 0 ? 0 : 1);
