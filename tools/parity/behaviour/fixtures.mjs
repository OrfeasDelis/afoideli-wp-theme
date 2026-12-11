// What every behaviour spec shares. A spec runs against one target, the oracle (the unmodified Node site, `next start`)
// or the dev server (tools/dev/serve.mjs, the pack as the theme prints it, with the theme's scripts), named by the
// Playwright project; the same spec must pass on both. Addresses are written as the site writes them (site paths:
// /contact, /en/contact); `site.address()` turns one into the target's address (the dev server's end in /, as
// WordPress's do), and `site.path()` turns an address read from the page back into a site path. The compare specs use
// both targets at once (`both`).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test as base, expect } from "@playwright/test";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const DATA = path.join(ROOT, "theme", "afoideli", "data");
const LOCK = JSON.parse(fs.readFileSync(path.join(ROOT, "site.lock.json"), "utf8"));

/**
 * The picture store: unreachable from the test machine, so its pictures are answered with one small opaque picture: 2 × 2
 * pixels of two dark tones, black and rgb(40, 40, 40), crosswise. It is chosen so that no pixel test marks anything on
 * either target: the Node site runs them in its components, the theme in pictures.js, which reads each picture again in
 * CORS mode. Dark, so that its corners are no white or transparent ground (ContainedImage: data-light, data-cutout,
 * data-ground; ChipImage: data-ground, data-cutout); two tones at the corners, so that it stands on no plain ground for
 * the trim test (TrimProbe: data-trim, data-contain), which takes a picture of one colour for a ground with nothing on it
 * and marks it data-trim. The theme-side stub answers as the store does, with Access-Control-Allow-Origin.
 */
export const MEDIA_BASE = LOCK.mediaBase;
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR42mNgYGDQ0NAAYwYGAAaeAPH+/QhtAAAAAElFTkSuQmCC", "base64");

/** The site's words in a language (the pack's copy of messages/<lang>.json, as is). */
const wordsCache = new Map();
export function words(lang) {
  if (!wordsCache.has(lang)) wordsCache.set(lang, JSON.parse(fs.readFileSync(path.join(DATA, `messages-${lang}.json`), "utf8")));
  return wordsCache.get(lang);
}

/** A language's search document as the site serves it. */
const documents = new Map();
export function searchDocument(lang) {
  if (!documents.has(lang)) documents.set(lang, JSON.parse(fs.readFileSync(path.join(DATA, `search-${lang}.json`), "utf8")));
  return documents.get(lang);
}

/** A target: its kind and its origin. */
export class Site {
  constructor(target, origin) {
    this.target = target;
    this.origin = origin.replace(/\/+$/u, "");
  }

  get isOracle() {
    return this.target === "oracle";
  }

  /** The target's address of a site path (query and hash kept). */
  address(sitePath) {
    if (this.isOracle) return `${this.origin}${sitePath}`;
    const cut = sitePath.search(/[?#]/u);
    const pathPart = cut === -1 ? sitePath : sitePath.slice(0, cut);
    const rest = cut === -1 ? "" : sitePath.slice(cut);
    return `${this.origin}${pathPart === "/" ? "/" : `${pathPart}/`}${rest}`;
  }

  /** A site path from an address the page holds or the browser shows (origin and trailing slash dropped). */
  path(address) {
    if (address === null || address === undefined) return address;
    let value = String(address);
    if (value.startsWith(this.origin)) value = value.slice(this.origin.length);
    const cut = value.search(/[?#]/u);
    const pathPart = cut === -1 ? value : value.slice(0, cut);
    const rest = cut === -1 ? "" : value.slice(cut);
    return `${pathPart.length > 1 && pathPart.endsWith("/") ? pathPart.slice(0, -1) : pathPart}${rest}`;
  }

  /** Whether a response is the search document: /search/index/<version> on the site, data/search-<lang>.json in the theme. */
  isSearchDocument(responseUrl) {
    const { pathname } = new URL(responseUrl);
    return this.isOracle ? /\/search\/index\/[0-9a-f]{16}$/u.test(pathname) : /\/data\/search-(?:el|en)\.json$/u.test(pathname);
  }

  /** Opens a page and waits until its scripts run: React hydrated (Next.js's route announcer), or AFD started. */
  async open(page, sitePath, { wait = true } = {}) {
    const response = await page.goto(this.address(sitePath));
    if (wait) await this.ready(page);
    return response;
  }

  async ready(page) {
    if (this.isOracle) await page.locator("next-route-announcer").waitFor({ state: "attached" });
    else await page.waitForFunction(() => window.AFD !== undefined && window.AFD.ready === true);
  }

  /** Answers the picture store's pictures with a small PNG, so that every picture loads, as in production. */
  async stubPictures(context) {
    const media = MEDIA_BASE.replace(/\/+$/u, "");
    if (this.isOracle) {
      await context.route(/\/_next\/image\?/u, (route) => {
        const source = new URL(route.request().url()).searchParams.get("url") ?? "";
        if (source.startsWith(media)) return route.fulfill({ status: 200, contentType: "image/png", body: PNG });
        return route.continue();
      });
    } else {
      // The store lets any origin read its pictures (pictures.js reads them in CORS mode): it says so in every answer.
      await context.route(`${media}/**`, (route) =>
        route.fulfill({ status: 200, contentType: "image/png", headers: { "access-control-allow-origin": "*" }, body: PNG }),
      );
    }
  }

  /** Makes the picture store's pictures fail at once, as they do from this machine but without waiting for a timeout. */
  async failPictures(context) {
    const media = MEDIA_BASE.replace(/\/+$/u, "");
    if (this.isOracle) {
      await context.route(/\/_next\/image\?/u, (route) => {
        const source = new URL(route.request().url()).searchParams.get("url") ?? "";
        if (source.startsWith(media)) return route.fulfill({ status: 404, body: "" });
        return route.continue();
      });
    } else {
      await context.route(`${media}/**`, (route) => route.fulfill({ status: 404, body: "" }));
    }
  }
}

export const test = base.extend({
  target: ["oracle", { option: true }],
  origin: ["http://localhost:3204", { option: true }],
  oracleOrigin: ["http://localhost:3204", { option: true }],
  devOrigin: ["http://localhost:3205", { option: true }],
  site: async ({ target, origin }, use) => {
    await use(new Site(target, origin));
  },
});

/**
 * Runs the same scenario on both targets, each in its own browser context, and returns what each returned:
 * { oracle, dev }. `setup(context, site)` may prepare a context first (routes, storage).
 */
export async function both(browser, { oracleOrigin, devOrigin }, scenario, { viewport = { width: 1440, height: 900 }, setup, reducedMotion } = {}) {
  const run = async (site) => {
    const context = await browser.newContext({ viewport, reducedMotion });
    try {
      await site.stubPictures(context);
      if (setup) await setup(context, site);
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      const value = await scenario(page, site);
      if (!site.isOracle) expect(errors, "the theme's scripts throw nothing").toEqual([]);
      return value;
    } finally {
      await context.close();
    }
  };
  const [oracle, dev] = await Promise.all([run(new Site("oracle", oracleOrigin)), run(new Site("dev", devOrigin))]);
  return { oracle, dev };
}

export { expect };
