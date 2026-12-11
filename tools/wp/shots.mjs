// node tools/wp/shots.mjs [--oracle=http://localhost:3203]: screenshots for looking, into .work/shots/.
// WordPress and the oracle at 1440 and 390 px wide (the window's first screen), the same pages: Home, a collection, an
// English collection and the Not found page from both, and a WordPress page from WordPress. Then a logged-in
// administrator's view of a collection scrolled down, to see the admin bar over the sticky header. Pictures from the
// picture store are not reachable from this machine; their requests are aborted, so their frames stay empty.
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PASSWORD_FILE, WORK, harness } from "./lib.mjs";
import { chromium, logIn } from "./browser.mjs";

const ORACLE = process.argv.find((arg) => arg.startsWith("--oracle="))?.slice(9) ?? "http://localhost:3203";
const WP = harness().url;
const OUT = join(WORK, "shots");
mkdirSync(OUT, { recursive: true });

const pages = [
  ["home", "/", "/"],
  ["kronos-rocks", "/collections/kronos-rocks/", "/collections/kronos-rocks"],
  ["en-fantini-nostromo", "/en/collections/fantini-nostromo/", "/en/collections/fantini-nostromo"],
  ["wp-page", "/sxetika/", null],
  ["not-found", "/no-such-page/", "/no-such-page"],
];
const widths = [
  [1440, 900],
  [390, 844],
];

const browser = await chromium.launch();
async function shot(context, url, file, { scroll = 0 } = {}) {
  const page = await context.newPage();
  await page.route(/blob\.vercel-storage\.com|_next\/image\?url=https/, (route) => route.abort());
  const response = await page.goto(url, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  if (scroll > 0) {
    await page.mouse.wheel(0, scroll);
    await page.waitForTimeout(400);
  }
  await page.screenshot({ path: join(OUT, file) });
  const status = response.status();
  await page.close();
  return status;
}

for (const [width, height] of widths) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
  for (const [name, wpPath, oraclePath] of pages) {
    console.log(`wp ${width} ${name}: ${await shot(context, WP + wpPath, `wp-${name}-${width}.png`)}`);
    if (oraclePath !== null) console.log(`oracle ${width} ${name}: ${await shot(context, ORACLE + oraclePath, `oracle-${name}-${width}.png`)}`);
  }
  await context.close();
}

// A logged-in administrator, scrolled: the admin bar and the sticky header.
for (const [width, height] of widths) {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await logIn(context, WP, readFileSync(PASSWORD_FILE, "utf8").trim());
  await page.close();
  console.log(`wp admin ${width}: ${await shot(context, `${WP}/collections/kronos-rocks/`, `wp-admin-bar-${width}.png`, { scroll: 1200 })}`);
  console.log(`wp admin home ${width}: ${await shot(context, `${WP}/`, `wp-admin-bar-home-${width}.png`)}`);
  await context.close();
}
await browser.close();
