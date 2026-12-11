// node tools/wp/enquiry-rules-test.mjs: the theme's enquiry rules in PHP against the Node site's own TypeScript, on the
// same inputs. The site's code is compiled from the unmodified copy (tools/wp/enquiry-node.mjs); the theme's PHP runs
// outside WordPress (tools/wp/enquiry-rules.php). Every answer must be the same:
//   - each text rule for every Unicode code point (a name and a message holding it), JavaScript's trim and its format
//     characters (Unicode's Cf), as PCRE and V8 each know them;
//   - the constants (fields, limits, types, roles, windows);
//   - text problems, email addresses, the site's and the items' addresses, lengths in UTF-16 units, on a corpus of
//     edge cases;
//   - the reading of a request: a valid one and each way one can break (every key twice, unknown keys, languages,
//     pages, categories, the consent box's value, the token's and the honeypot's lengths, items of every shape, too many
//     items, two page items, each field's problem), problems in the form's order, values and the request as read;
//   - the urlencoded body read as the URL standard reads it;
//   - tokens issued and checked with one key at many times (ok, early, expired, from the future, forged, shapes);
//   - client addresses normalized, and which addresses share a limit key and a network (the keys' spelling differs);
//   - the recipients' setting read as lib/env.ts reads ENQUIRY_TO;
//   - the email's subject and text, for requests of every kind, at many times of the year (summer and winter time).
// Exits 1 on any difference.
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";
import { ROOT, THEME } from "./lib.mjs";
import { siteMail } from "./enquiry-node.mjs";

const site = await siteMail();
const RUNNER = path.join(ROOT, "tools/wp/enquiry-rules.php");
const enquiry = JSON.parse(fs.readFileSync(path.join(THEME, "data/enquiry.json"), "utf8"));

function php(task) {
  const file = path.join(os.tmpdir(), `afd-enquiry-rules-${process.pid}.json`);
  fs.writeFileSync(file, JSON.stringify(task));
  try {
    return JSON.parse(execFileSync("php", ["-d", "memory_limit=1G", RUNNER, file], { encoding: "utf8", maxBuffer: 1 << 28 }));
  } finally {
    fs.rmSync(file, { force: true });
  }
}

let failures = 0;
let compared = 0;
function report(name, differences, total) {
  compared += total;
  if (differences.length === 0) {
    console.log(`ok   ${name}: ${total} compared`);
    return;
  }
  failures += differences.length;
  console.log(`FAIL ${name}: ${differences.length} of ${total} differ`);
  for (const line of differences.slice(0, 12)) console.log(`     ${line}`);
}

// ---------- every code point ----------
{
  const codes = { null: "n", required: "r", long: "l", characters: "c", email: "e" };
  const node = { name: "", message: "", trim: [], format: [] };
  for (let point = 0; point <= 0x10ffff; point += 1) {
    if (point >= 0xd800 && point <= 0xdfff) continue;
    const char = String.fromCodePoint(point);
    node.name += codes[String(site.textProblem("name", `a${char}b`))];
    node.message += codes[String(site.textProblem("message", `a${char}b`))];
    if (char.trim() === "") node.trim.push(point);
    if (/\p{Cf}/u.test(char)) node.format.push(point);
  }
  const theme = php({ points: true });
  const points = [];
  for (let point = 0; point <= 0x10ffff; point += 1) if (point < 0xd800 || point > 0xdfff) points.push(point);
  for (const field of ["name", "message"]) {
    const differences = [];
    for (let index = 0; index < points.length; index += 1) {
      if (node[field][index] !== theme[field][index]) differences.push(`U+${points[index].toString(16).toUpperCase().padStart(4, "0")}: site ${node[field][index]}, theme ${theme[field][index]}`);
    }
    report(`every code point in a ${field}`, differences, points.length);
  }
  for (const list of ["trim", "format"]) {
    const a = new Set(node[list]);
    const b = new Set(theme[list]);
    const differences = [...new Set([...a, ...b])].filter((point) => a.has(point) !== b.has(point)).map((point) => `U+${point.toString(16).toUpperCase()}: site ${a.has(point)}, theme ${b.has(point)}`);
    report(list === "trim" ? "JavaScript's white space (trim)" : "format characters (Cf)", differences, points.length);
  }
}

// ---------- cases ----------
const cases = [];
const add = (group, fn, args, node) => cases.push({ group, fn, args, node });

add("constants", "constants", [], () => ({
  types: [...site.ENQUIRY_TYPES],
  roles: [...site.ENQUIRY_ROLES],
  any: site.ANY_SHOWROOM,
  carried: site.CARRIED,
  fields: [...site.ENQUIRY_FIELDS],
  textFields: [...site.TEXT_FIELDS],
  limits: site.FIELD_LIMITS,
  attachment: site.ATTACHMENT_LIMITS,
  minFill: site.MIN_FILL_MS,
  maxAge: site.MAX_FORM_AGE_MS,
  windows: Object.fromEntries(Object.entries(site.ENQUIRY_LIMITS).map(([set, list]) => [set, list.map((w) => [w.limit, w.windowMs])])),
  recipients: 5,
}));

const SAMPLES = [
  "", " ", "  \t ", " ", "　", "​", "‌", "‍", "﻿", "⁠", "­", "؜", "᠎", "a", "α", "Ελένη Παπαδοπούλου", " Ελένη ",
  "a\tb", "a\nb", "a\r\nb", "a\rb", "a b", "a b", "a\u0085b", "a\u0007b", "a\u0000b", "a\u007fb", "a\u009fb", "a‮b", "a⁦b", "a⁩b", "a‎b",
  "\u{1F600}", "a\u{E0041}b", "​​", " ​ ", " ", "\n", "\t", "\r\n", "x".repeat(40), "x".repeat(41), "😀".repeat(20), "😀".repeat(21), "α".repeat(120), "α".repeat(121),
  "a".repeat(4999), "a".repeat(5000), "a".repeat(5001), `${"a".repeat(4998)}\r\n`, `${"a".repeat(4999)}\r\n`, "😀".repeat(2500), `${"😀".repeat(2500)}a`,
  "eleni@example.com", "ELENI@EXAMPLE.COM", "eleni@example", "eleni@@example.com", "@example.com", "eleni@", "eleni@example.c", "a@b.co", "a.b.c@d.e.f", "a..b@c.de",
  ".a@b.co", "a.@b.co", "a b@c.de", "a@b c.de", "\"a\"@b.co", "a@-b.co", "a@b-.co", "a@b.co.", "a@b..co", "o'brien@example.ie", "a+tag@example.com", "a!#$%&'*+/=?^_`{|}~-b@c.de",
  `${"a".repeat(64)}@b.co`, `${"a".repeat(65)}@b.co`, `a@${"b".repeat(63)}.co`, `a@${"b".repeat(64)}.co`, `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(57)}`,
  `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(58)}`, "ελένη@example.com", "eleni@παράδειγμα.gr", "eleni@example.com\n", "eleni@example.com\r\nBcc: x@y.z", "eleni@example.com, x@y.z",
  "<eleni@example.com>", "Eleni <eleni@example.com>", "eleni@[127.0.0.1]", "eleni@127.0.0.1", "a@b.c1", "a@1.2", "a@b_c.de",
];
for (const field of ["name", "email", "phone", "area", "message"]) for (const value of SAMPLES) add("textProblem", "textProblem", [field, value], () => site.textProblem(field, value));
for (const value of SAMPLES) {
  add("isEmailAddress", "isEmailAddress", [value], () => site.isEmailAddress(value));
  add("hasUnsendableCharacter", "hasUnsendableCharacter", [value, false], () => site.hasUnsendableCharacter(value, false));
  add("hasUnsendableCharacter", "hasUnsendableCharacter", [value, true], () => site.hasUnsendableCharacter(value, true));
  add("length", "length", [value], () => value.length);
}
const PATHS = [
  "/", "/contact", "/en", "/en/contact", "/collections/kronos-kore", "/en/collections/kronos-kore", "/products/fantini-nostromo-24028436", "/brands/effe", "/showrooms/kolonaki",
  "/collections/kronos-kore?col=kaolin&sur=groove", "/en/collections/kronos-kore?col=kaolin&sur=groove", "/collections/ceramica-cielo-itaca?t=on-top&cc=ceramic-bl&o=with&a=none",
  "/collections/x?a=1&b=2&c=3&d=4&e=5&f=6&g=7&h=8&i=9&j=10", "/collections/x?a=1&b=2&c=3&d=4&e=5&f=6&g=7&h=8&i=9&j=10&k=11", "/collections/x?abcd=1", "/collections/x?a=", "/collections/x?a=1&",
  "/collections/x?a=%20", "/collections/x?A=1", "/collections/x?a=1#y", "/collections/x#y", "/collections/X", "/collections/κ", "/collections/a_b", "/collections/a.b", "/collections//a", "//evil.com",
  "/collections/a/", "/contact/", "contact", "", "/stories/x", "/categories/tiles", "/en/en/contact", "/en/", "https://evil.com/contact", "/collections/x?a=1&a=2", `/${"a".repeat(299)}`, `/${"a".repeat(300)}`,
  `/collections/${"a".repeat(286)}`, `/collections/${"a".repeat(287)}`, `/collections/x?a=${"b".repeat(60)}`, `/collections/x?a=${"b".repeat(61)}`, "/products/a?b=c", "/showrooms/a?b=c.d-e_f",
];
for (const value of PATHS) {
  add("isSitePath", "isSitePath", [value], () => site.isSitePath(value));
  add("isItemPath", "isItemPath", [value], () => site.isItemPath(value));
}

// The urlencoded body.
const BODIES = ["", "a=1", "a=1&b=2", "a=1&&b=2", "&a=1&", "=x", "a", "a=", "a=b=c", "+=+", "a+b=c+d", "a%20b=c%20d", "a=%2B", "a=%25", "a=%zz", "a=%2", "a=%", "%41=%42", "a=%CE%B1", "a=1&a=2", "item=%7B%22kind%22%3A%22page%22%7D&item=x"];
for (const body of BODIES) add("body", "body", [body], () => [...new URLSearchParams(body)]);

// Reading a request.
const SHOWROOMS = Object.keys(enquiry.showrooms);
const CATEGORIES = Object.keys(enquiry.categories.el);
const BASE = [
  ["type", "info"], ["lang", "el"], ["token", "abc.def"], ["page", "/collections/kronos-kore"], ["item", '{"kind":"page"}'], ["website", ""], ["showroom", "any"], ["role", "homeowner"],
  ["name", "Ελένη"], ["email", "eleni@example.com"], ["phone", ""], ["area", ""], ["message", ""], ["consent", "on"],
];
const read = (pairs) => {
  const data = new FormData();
  for (const [key, value] of pairs) data.append(key, value);
  return site.readEnquiry(data, new Set(SHOWROOMS), new Set(CATEGORIES));
};
const addRead = (pairs) => add("read", "read", [pairs, SHOWROOMS, CATEGORIES], () => read(pairs));
const without = (key) => BASE.filter(([name]) => name !== key);
const replaced = (key, value) => BASE.map(([name, old]) => [name, name === key ? value : old]);
addRead(BASE);
addRead([]);
for (const [key] of BASE) {
  addRead(without(key));
  addRead([...BASE, [key, BASE.find(([name]) => name === key)[1]]]);
  addRead(replaced(key, ""));
}
for (const extra of [["x", "1"], ["$ACTION_ID_abc", ""], ["$ACTION_KEY", "k"], ["", ""], ["Type", "info"], ["items", "{}"], ["category", CATEGORIES[0] ?? "tiles"], ["category", "terrazzo"], ["category", "Καθρέπτες"]]) addRead([...BASE, extra]);
for (const lang of ["en", "EL", "de", "", "el "]) addRead(replaced("lang", lang));
for (const page of ["/contact", "/en/contact", "", "/contact?x=1", "/a b", "/Contact", "//evil.com", "/collections/kronos-kore#x"]) addRead(replaced("page", page));
for (const consent of ["on", "", "off", "On", "true", "1"]) addRead(replaced("consent", consent));
for (const token of ["", "x", "a".repeat(200), "a".repeat(201), "😀".repeat(100), "😀".repeat(101)]) addRead(replaced("token", token));
for (const trap of ["", "x", "a".repeat(1000), "a".repeat(1001)]) addRead(replaced("website", trap));
for (const type of ["info", "samples", "project", "showroom", "", "INFO", "other"]) addRead(replaced("type", type));
for (const showroom of [...SHOWROOMS, "any", "", "athens", "ANY"]) addRead(replaced("showroom", showroom));
for (const role of ["homeowner", "designer", "engineer", "hotel", "other", "", "owner"]) addRead(replaced("role", role));
for (const field of ["name", "email", "phone", "area", "message"]) for (const value of ["", " ", "​", "a\nb", "x".repeat(6000), "eleni@example", "α"]) addRead(replaced(field, value));
addRead([["name", ""], ["email", "bad"], ["type", ""], ["showroom", "nowhere"], ["role", ""], ["lang", "el"], ["message", "a\u0007"], ["phone", "x".repeat(41)], ["area", "\t"]]);
const ITEMS = [
  '{"kind":"page"}', '{"kind":"page","href":null}', '{"kind":"page","href":"/products/x"}', '{"kind":"choice","href":"/products/x"}', '{"kind":"saved","href":"/en/collections/kronos-kore?col=a&sur=b"}',
  '{"kind":"saved"}', '{"kind":"saved","href":"/contact"}', '{"kind":"saved","href":"/products/x","x":1}', '{"kind":"other","href":"/products/x"}', '{"href":"/products/x"}', '["page"]', '"page"', "page",
  "", "{}", "[]", "null", "1", '{"kind":"page","kind":"page"}', '{"kind":"page","kind":"saved","href":"/products/x"}', ' {"kind":"page"} ', '{"kind":"PAGE"}', '{"kind":"saved","href":5}',
  '{"kind":"saved","href":"/products/x\\u0000"}', '{"kind":"page","\\u00e9":1}', `{"kind":"saved","href":"/products/${"a".repeat(960)}"}`, `{"kind":"saved","href":"/products/x","p":"${"a".repeat(1000)}"}`,
];
for (const item of ITEMS) addRead([...without("item"), ["item", item]]);
addRead([...without("item"), ["item", '{"kind":"page"}'], ["item", '{"kind":"page"}']]);
for (const count of [49, 50, 51]) addRead([...without("item"), ...Array.from({ length: count }, (_, index) => ["item", JSON.stringify({ kind: "saved", href: `/products/p${index}` })])]);

// Tokens.
const KEY = randomBytes(32);
const OTHER = randomBytes(32);
const NOW = Date.UTC(2026, 11, 11, 12, 0, 0);
for (const issued of [0, 1, NOW - 86_400_001, NOW - 86_400_000, NOW - 3001, NOW - 3000, NOW - 2999, NOW, NOW + 86_400_000, NOW + 86_400_001]) {
  add("issue", "issue", [issued, KEY.toString("hex")], () => site.issueFormToken(issued, KEY));
  const token = site.issueFormToken(issued, KEY);
  add("check", "check", [token, NOW, KEY.toString("hex")], () => [site.isTokenShaped(token), site.checkFormToken(token, NOW, KEY)]);
  add("check", "check", [token, NOW, OTHER.toString("hex")], () => [site.isTokenShaped(token), site.checkFormToken(token, NOW, OTHER)]);
  const forged = `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`;
  add("check", "check", [forged, NOW, KEY.toString("hex")], () => [site.isTokenShaped(forged), site.checkFormToken(forged, NOW, KEY)]);
}
for (const token of ["", "x", "abc.def", `zzzzzzzzzzz.${"a".repeat(43)}`, `zzzzzzzzzzzz.${"a".repeat(43)}`, `a.${"a".repeat(42)}`, `a.${"a".repeat(44)}`, `A.${"a".repeat(43)}`, `a.${"+".repeat(43)}`, `a.${"a".repeat(43)}\n`]) {
  add("check", "check", [token, NOW, KEY.toString("hex")], () => [site.isTokenShaped(token), site.checkFormToken(token, NOW, KEY)]);
}

// Recipients, as lib/env.ts reads ENQUIRY_TO.
const RECIPIENTS = ["owner@afoideli.gr", " owner@afoideli.gr ", "a@b.co,c@d.co", "a@b.co, c@d.co", "a@b.co,,c@d.co", "a@b.co,", "", " ", "a@b.co,A@B.CO", "a@b.co,b@b.co,c@b.co,d@b.co,e@b.co", "a@b.co,b@b.co,c@b.co,d@b.co,e@b.co,f@b.co", "Owner <a@b.co>", "a@b.co;c@d.co", "a@b"];
const recipientsOf = (value) => {
  try {
    return [...site.parseEnv({ SMTP_HOST: "localhost", SMTP_SECURITY: "none", ENQUIRY_FROM: "from@example.com", ENQUIRY_TO: value }).MAIL.ENQUIRY_TO];
  } catch {
    return null;
  }
};
for (const value of RECIPIENTS) add("recipients", "recipients", [value], () => recipientsOf(value));

// The email's subject and text.
const ITEMS_NAMED = {
  page: { kind: "page", label: "Kronos Kore", href: "/collections/kronos-kore" },
  choice: { kind: "choice", label: "Kronos Kore · Forest · GROOVE · 5x30 cm - 2”x12” · 8 mm · KO012", href: "/collections/kronos-kore?col=forest&sur=groove" },
  saved: { kind: "saved", label: "Ceramica Cielo Back to wall one hole bidet", href: "/products/ceramica-cielo-enjoy-ejbi" },
};
const REQUESTS = [
  { type: "info", showroom: "any", role: "homeowner", name: "Ελένη", email: "eleni@example.com", phone: "", area: "", message: "", items: [], category: null, lang: "el" },
  { type: "samples", showroom: SHOWROOMS[0], role: "designer", name: "Jane Test", email: "jane@example.com", phone: "210 0000000", area: "Κηφισιά", message: "Hello\r\nthere\r\n", items: [ITEMS_NAMED.page, ITEMS_NAMED.choice], category: null, lang: "en" },
  { type: "project", showroom: SHOWROOMS[1] ?? "any", role: "engineer", name: "Α Β", email: "a@b.co", phone: "+30 1", area: "x", message: "   ", items: [ITEMS_NAMED.saved, { ...ITEMS_NAMED.saved, label: "Kronos Kore", href: "/collections/kronos-kore" }], category: CATEGORIES[0] ?? null, lang: "el" },
  { type: "showroom", showroom: "any", role: "hotel", name: "x", email: "x@y.zz", phone: "", area: "", message: "Μήνυμα\nμε γραμμές\n\nκαι κενά  ", items: [ITEMS_NAMED.page, ITEMS_NAMED.choice, ITEMS_NAMED.saved], category: CATEGORIES.at(-1) ?? null, lang: "en" },
  { type: "info", showroom: "unknown-room", role: "other", name: "x", email: "x@y.zz", phone: "", area: "", message: "", items: [], category: "no-such-category", lang: "el" },
];
const TIMES = [Date.UTC(2026, 0, 1, 0, 0), Date.UTC(2026, 2, 29, 0, 59), Date.UTC(2026, 2, 29, 1, 0), Date.UTC(2026, 9, 25, 0, 59), Date.UTC(2026, 9, 25, 1, 0), Date.UTC(2026, 4, 9, 21, 5), Date.UTC(2026, 11, 31, 22, 30), Date.UTC(2027, 1, 28, 9, 9), Date.UTC(2030, 6, 4, 23, 59)];
for (const [index, request] of REQUESTS.entries()) {
  for (const time of index === 0 ? TIMES : [TIMES[index]]) {
    for (const page of [null, "/collections/kronos-kore", "/en/contact"]) {
      const origin = index % 2 === 0 ? "http://localhost:8891" : "https://example.gr/sub";
      add("text", "text", [request, page, origin, time], () => [
        site.enquirySubject(request),
        site.enquiryText(
          { ...request, page },
          { siteUrl: origin, showroomName: (id) => enquiry.showrooms[id] ?? null, categoryName: (id) => enquiry.categories.el[id] ?? null, consent: enquiry.consent[request.lang], receivedAt: new Date(time) },
        ),
      ]);
    }
  }
}

// Client addresses: each normalized as the site writes it; which of them share a limit key, and a network.
const ADDRESSES = [
  "203.0.113.7", "203.0.113.8", "203.0.114.7", " 203.0.113.7 ", "::ffff:203.0.113.7", "::FFFF:203.0.113.9", "::ffff:cb00:7107", "2001:db8::1", "2001:DB8::2", "2001:db8:0:0:1::1", "2001:db8:0:1::1",
  "2001:db8:1::1", "2001:db9::1", "::1", "127.0.0.1", "0.0.0.0", "::", "fe80::1%eth0", "unknown", "", "localhost", "1.2.3", "1.2.3.4.5", "01.2.3.4", "256.1.1.1", "2001:db8::1:2:3:4:5:6:7",
  "::1.2.3.4", "::ffff:1.2.3.4", "2001:0db8:0000:0000:0000:0000:0000:0001", "2001:db8::", "2001:db8::1/64", "[2001:db8::1]",
];
const nodeAddress = (text) => {
  let normal;
  try {
    normal = site.clientAddress(new Headers({ "x-forwarded-for": text }));
  } catch {
    normal = "unknown";
  }
  return [normal, site.limitKeyOf(normal), site.networkKeyOf(normal)];
};
const addressCases = ADDRESSES.map((text) => ({ text, node: nodeAddress(text) }));
const addressTask = ADDRESSES.map((text) => ({ fn: "address", args: [text] }));

const answers = php({ cases: [...cases.map(({ fn, args }) => ({ fn, args })), ...addressTask] });
const groups = new Map();
cases.forEach((entry, index) => {
  const list = groups.get(entry.group) ?? [];
  let expected;
  try {
    expected = entry.node();
  } catch (error) {
    expected = { thrown: String(error) };
  }
  // JSON's view of each answer: PHP's arrays and objects against JavaScript's, keys in any order.
  const canon = (value) => JSON.parse(JSON.stringify(value === undefined ? null : value, (key, inner) => (inner instanceof Set ? [...inner] : inner && typeof inner === "object" && !Array.isArray(inner) ? Object.fromEntries(Object.entries(inner).sort(([a], [b]) => (a < b ? -1 : 1))) : inner)));
  const theme = canon(answers[index]);
  const node = canon(expected);
  if (!isDeepStrictEqual(theme, node)) list.push(`${entry.fn}(${JSON.stringify(entry.args).slice(0, 160)}): site ${JSON.stringify(node).slice(0, 300)}, theme ${JSON.stringify(theme).slice(0, 300)}`);
  groups.set(entry.group, list);
  groups.get(entry.group).total = (groups.get(entry.group).total ?? 0) + 1;
});
for (const [group, list] of groups) report(group, list, list.total);

// Addresses: the normal form must be the same; the keys are compared as partitions (their spellings differ by design).
{
  const themeAnswers = answers.slice(cases.length);
  const differences = [];
  addressCases.forEach(({ text, node }, index) => {
    if (themeAnswers[index][0] !== node[0]) differences.push(`${JSON.stringify(text)}: site ${node[0]}, theme ${themeAnswers[index][0]}`);
  });
  for (const part of [1, 2]) {
    for (let i = 0; i < addressCases.length; i += 1) {
      for (let j = i + 1; j < addressCases.length; j += 1) {
        const site = addressCases[i].node[part] === addressCases[j].node[part];
        const theme = themeAnswers[i][part] === themeAnswers[j][part];
        if (site !== theme) differences.push(`${part === 1 ? "limit key" : "network"} of ${JSON.stringify(ADDRESSES[i])} and ${JSON.stringify(ADDRESSES[j])}: the site ${site ? "shares" : "separates"} them, the theme ${theme ? "shares" : "separates"}`);
      }
    }
  }
  report("client addresses", differences, addressCases.length);
}

console.log(`\n${compared} answers compared, ${failures} differences`);
process.exit(failures === 0 ? 0 : 1);
