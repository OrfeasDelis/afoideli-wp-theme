// node tools/wp/failure-test.mjs: the theme with a damaged pack, against the running test WordPress (link mode; the
// pack itself in theme/afoideli/data, or a fixture linked there). For each damage: the front end answers a plain page
// (503, or 404 where only the Not found page is missing), never an error or a blank page; WordPress's REST API, login
// and feed are untouched; wp-admin loads and shows the reason in a notice; the debug log holds nothing from the
// theme. Every file is put back afterwards, and the test checks that it is, byte for byte.
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readlinkSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { DEBUG_LOG, PASSWORD_FILE, THEME, WORK, harness } from "./lib.mjs";

const site = harness();
const BASE = site.url;
const DATA = join(THEME, "data");
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const get = async (path, cookies = "") => {
  const response = await fetch(BASE + path, { redirect: "manual", headers: cookies ? { Cookie: cookies } : {} });
  return { status: response.status, text: await response.text() };
};

// The administrator's cookies.
const login = await fetch(`${BASE}/wp-login.php`, {
  method: "POST",
  redirect: "manual",
  headers: { "Content-Type": "application/x-www-form-urlencoded", Cookie: "wordpress_test_cookie=WP%20Cookie%20check" },
  body: new URLSearchParams({ log: "admin", pwd: readFileSync(PASSWORD_FILE, "utf8").trim(), "wp-submit": "Log In", testcookie: "1" }),
});
await login.arrayBuffer();
const cookies = login.headers.getSetCookie().map((cookie) => cookie.split(";")[0]).join("; ");

/**
 * Damages a data file for the duration of fn. The file itself is changed in place (a backup is kept in
 * .work/fixture-backup until it is restored), as a real upload leaves real files, so PHP's per-process realpath cache
 * cannot keep a worker on an older file. Where the data is a fixture linked into the theme, the link stays and the
 * file it names is the one changed.
 */
async function withFile(name, damage, fn) {
  const path = join(DATA, name);
  const target = lstatSync(path).isSymbolicLink() ? readlinkSync(path) : path;
  const original = readFileSync(target);
  const backup = join(WORK, "fixture-backup", name);
  mkdirSync(dirname(backup), { recursive: true });
  copyFileSync(target, backup);
  writeFileSync(target, damage(original));
  await wait(2200); // opcache checks a file's time every 2 seconds.
  try {
    await fn();
  } finally {
    writeFileSync(target, original);
    rmSync(backup);
    await wait(2200);
  }
}

async function frontAndAdmin(label, expect) {
  for (const [path, status] of expect.pages) {
    const res = await get(path);
    const plain = res.text.includes("<main><h1>") && !res.text.includes("Fatal error") && res.text.length > 200;
    check(`${label}: ${path} answers ${status} with a plain page`, res.status === status && (status === 200 ? res.text.includes("afoideli-config") : plain), `${res.status}, ${res.text.length} bytes`);
  }
  for (const path of ["/wp-json/", "/wp-login.php", "/feed/"]) {
    const res = await get(path);
    check(`${label}: ${path} untouched`, res.status === 200, String(res.status));
  }
  const admin = await get("/wp-admin/", cookies);
  check(`${label}: wp-admin loads and names the problem`, admin.status === 200 && admin.text.includes("Afoi Deli: the site&#039;s pages cannot be read") && expect.notice.every((words) => admin.text.includes(words)), `${admin.status}`);
  const themes = await get("/wp-admin/themes.php", cookies);
  check(`${label}: Themes screen loads`, themes.status === 200 && themes.text.includes("Afoi Deli Floor + Bath"), String(themes.status));
  const asAdmin = await get(expect.pages[0][0], cookies);
  if (expect.pages[0][1] !== 200) check(`${label}: administrators read the reason on the front end`, asAdmin.text.includes("For administrators"));
}

const logBefore = existsSync(DEBUG_LOG) ? readFileSync(DEBUG_LOG, "utf8").length : 0;

// What each damaged file is before the test: a link or a file, and its bytes.
const DAMAGED = ["manifest.json", "pages-el.pack", "pages-en.pack", "pages-el.idx.php", "pages-en.idx.php"];
const fingerprint = (name) => `${lstatSync(join(DATA, name)).isSymbolicLink() ? "link" : "file"} ${createHash("sha256").update(readFileSync(join(DATA, name))).digest("hex")}`;
const before = new Map(DAMAGED.map((name) => [name, fingerprint(name)]));

// 1. No data folder at all.
const aside = join(WORK, "data-aside");
rmSync(aside, { recursive: true, force: true });
renameSync(DATA, aside);
await wait(2200);
try {
  await frontAndAdmin("data folder missing", {
    pages: [["/", 503], ["/collections/kronos-rocks/", 503], ["/en/", 503], ["/sxetika/", 503], ["/no-such-page/", 503]],
    notice: ["The theme&#039;s data folder (data/) is missing."],
  });
} finally {
  renameSync(aside, DATA);
}

// 2. A pack cut in half: the pages before the cut still answer, those after it do not; the manifest's sizes tell.
const size = readFileSync(join(DATA, "pages-el.pack")).length;
await withFile("pages-el.pack", (bytes) => bytes.subarray(0, Math.floor(bytes.length / 2)), async () => {
  const index = readFileSync(join(DATA, "pages-el.idx.php"), "utf8");
  const entries = [...index.matchAll(/'([^']*)' => \[(\d+), (\d+)\]/g)].map((match) => ({ key: match[1], end: Number(match[2]) + Number(match[3]) }));
  const before = entries.find((entry) => entry.end <= size / 2 && !entry.key.startsWith("/__"));
  const after = entries.find((entry) => entry.end > size / 2 && !entry.key.startsWith("/__"));
  const path = (key) => (key === "/" ? "/" : `${key}/`);
  await frontAndAdmin("pack truncated", {
    pages: [[path(after.key), 503], [path(before.key), 200], ["/en/collections/kronos-rocks/", 200]],
    notice: ["data/pages-el.pack does not have the size the manifest records"],
  });
});

// 3. A manifest of another format.
await withFile("manifest.json", (bytes) => Buffer.from(bytes.toString("utf8").replace('"format": 1', '"format": 2')), async () => {
  await frontAndAdmin("wrong format", {
    pages: [["/", 503], ["/en/collections/fantini-nostromo/", 503], ["/sxetika/", 503]],
    notice: ["data/manifest.json is of format 2; this version of the theme reads format 1."],
  });
});

// 4. A manifest that is not JSON.
await withFile("manifest.json", (bytes) => bytes.subarray(0, 40), async () => {
  await frontAndAdmin("manifest not JSON", { pages: [["/", 503]], notice: ["data/manifest.json is not valid JSON."] });
});

// 5. An index cut in half (a PHP parse error).
await withFile("pages-en.idx.php", (bytes) => bytes.subarray(0, Math.floor(bytes.length / 2)), async () => {
  await frontAndAdmin("index damaged", {
    pages: [["/en/collections/kronos-rocks/", 503], ["/en/no-such-page/", 503], ["/collections/kronos-rocks/", 200]],
    notice: ["data/pages-en.idx.php cannot be read: it is damaged or incomplete."],
  });
});

// 6. A record whose bytes are damaged inside the pack (same size, so only the read tells).
await withFile("pages-en.pack", (bytes) => {
  const copy = Buffer.from(bytes);
  for (let i = 0; i < copy.length; i += 7) copy[i] ^= 0x5a;
  return copy;
}, async () => {
  await frontAndAdmin("records damaged", {
    pages: [["/en/collections/kronos-rocks/", 503], ["/collections/kronos-rocks/", 200]],
    notice: ["data/pages-en.pack"],
  });
});

// 7. The Not found page missing from its index: WordPress's 404 still answers 404, plainly.
await withFile("pages-el.idx.php", (bytes) => Buffer.from(bytes.toString("utf8").replace(/^\s*'\/__not-found' => .*\n/m, "")), async () => {
  const res = await get("/no-such-page/");
  check("Not found page missing: 404 with a plain page", res.status === 404 && res.text.includes("Η σελίδα δεν βρέθηκε"), String(res.status));
});

// Everything put back.
await wait(2200);
for (const path of ["/", "/collections/kronos-rocks/", "/en/collections/kronos-rocks/", "/sxetika/"]) {
  const res = await get(path);
  check(`restored: ${path} 200`, res.status === 200, String(res.status));
}
const changed = DAMAGED.filter((name) => fingerprint(name) !== before.get(name));
check("restored: every data file is as it was, byte for byte, and a link where it was one", changed.length === 0, changed.join(", "));

const log = existsSync(DEBUG_LOG) ? readFileSync(DEBUG_LOG, "utf8").slice(logBefore).split("\n").filter(Boolean) : [];
const ours = log.filter((line) => line.includes("/themes/afoideli/") || line.includes(THEME + "/") || line.includes("afoideli_"));
check("debug log: nothing from the theme during the damage", ours.length === 0, `${log.length} new line(s), ${ours.length} from the theme`);
for (const line of ours) console.log(`  ${line}`);

const failed = results.filter((result) => !result.ok).length;
console.log(`\n${results.length - failed}/${results.length} failure checks passed`);
process.exit(failed === 0 ? 0 : 1);
