// What a picture marks once it has loaded (pictures.js on the theme; ContainedImage, ChipImage and TrimProbe on the Node
// site), written once and run on both targets: the picture store answers chosen addresses with pictures made in
// pictures-fixtures.mjs (a cut-out on white, a light object on white, a full-bleed photograph, a transparent ground, a
// piece reaching one corner, white margins a chip's crop leaves out, wide renders on a plain ground, a drawing a
// covering frame would crop), the rest with the stub. Each picture's frame, chip or own element then carries the marks
// the site's rules give it, on every kind of page: a product sheet's contained stage, thumbnails and finish chips; a
// bathroom-furniture sheet inside the trim test, its stage moving on to other pictures; a fittings collection's wide
// renders, folded ones included; Zebis Smile's charts and a model's drawing; a tile collection's slabs; listings,
// a brand page and the search page's cards. The stub marks nothing; a picture that fails stays unmarked. One known
// difference is pinned on each target, not hidden: a chip whose picture the Node site draws at a density other than 1
// (a slab; any chip at a device pixel ratio of 2) is judged there on a part shrunk towards the picture's top-left corner
// (NODE_SHRUNK), on the theme on the part the chip shows. On the theme only: a chip and a thumbnail drawn later by a
// script, pictures loaded before pictures.js ran, each address read once, a store that lets no other origin read its
// pictures, and a page without the compiled rules.
import fs from "node:fs";
import { expect, MEDIA_BASE, test } from "./fixtures.mjs";
import { answerPictures, EXPECTED, loadPictures, marked, marksOf, NODE_SHRUNK, pictureAddresses, regionFree, rotated, showOnStage } from "./pictures-fixtures.mjs";

const NONE = { frame: [], chip: [], slab: [], trim: { zoom: null, contain: false } };
const WIDE = { width: 1440, height: 900 };

/** A wide sample of the pack's pages in both languages: every 25th product, every 6th collection, every other page. */
const SAMPLE = (() => {
  const EVERY = { products: 25, collections: 6 };
  const keysOf = (lang) =>
    [...fs.readFileSync(new URL(`../../../theme/afoideli/data/pages-${lang}.idx.php`, import.meta.url), "utf8").matchAll(/^'((?:[^'\\]|\\.)*)' => \[/gmu)]
      .map((match) => match[1].replace(/\\(['\\])/gu, "$1"))
      .filter((key) => !key.startsWith("/__"));
  const paths = [];
  for (const lang of ["el", "en"]) {
    const counts = new Map();
    for (const key of keysOf(lang)) {
      const kind = key.split("/")[1] ?? "";
      const seen = counts.get(kind) ?? 0;
      counts.set(kind, seen + 1);
      if (seen % (EVERY[kind] ?? 1) === 0) paths.push(lang === "en" ? (key === "/" ? "/en" : `/en${key}`) : key);
    }
  }
  return paths;
})();


/** Opens the page with the store answered as `options` says (answerPictures); the results page's cards drawn on the theme. */
async function openOnly(page, site, sitePath, options = {}) {
  await site.stubPictures(page.context());
  await answerPictures(page.context(), site, options);
  await site.open(page, sitePath);
  await page.waitForFunction(() => !(window.AFD && window.AFD.searchPage) || window.AFD.searchPage.ready === true);
}

/** Opens the page (openOnly), brings every picture in, waits for the marks and returns them. */
async function open(page, site, sitePath, options = {}) {
  await openOnly(page, site, sitePath, options);
  await loadPictures(page);
  await marked(page);
  return marksOf(page);
}

/** Addresses paired with pictures, those the page does not have left out. */
const chosen = (pairs) => new Map(pairs.filter(([address]) => address !== undefined));

/**
 * The marks a picture's place should carry, by the picture it shows (null: the stub). A chip that is not drawn (a group's
 * hidden rest, whose pictures load at once) has no box when its picture loads: the whole picture is judged.
 */
function wanted(entry, name) {
  const picture = name === null ? NONE : EXPECTED[name];
  const chip = !entry.rendered ? picture.frame.filter((mark) => mark !== "data-light") : entry.slab ? picture.slab : picture.chip;
  const frame = entry.role === "chip" ? chip : picture.frame;
  const trimmed = entry.inTrim && (entry.role === "stage" || entry.role === "media");
  const trim = trimmed ? picture.trim : NONE.trim;
  return { frame, trim: trim.zoom !== null, contain: trim.contain, zoom: trim.zoom, transition: "" };
}

const actual = (entry) => ({ frame: entry.frame, trim: entry.trim, contain: entry.contain, zoom: entry.zoom, transition: entry.transition });

/** Every loaded picture carries what its picture earns, every other one nothing; returns how many were loaded. */
function expectMarks(entries, pictureOf) {
  let loaded = 0;
  for (const entry of entries) {
    const where = `${entry.role} ${entry.address.split("/media/")[1] ?? entry.address}`;
    if (!entry.loaded) {
      expect(actual(entry), `${where}, not loaded`).toEqual(wanted(entry, null));
      continue;
    }
    loaded += 1;
    expect(actual(entry), where).toEqual(wanted(entry, pictureOf(entry.address)));
  }
  return loaded;
}

/** The pictures the test chose by address, the stub for the rest. */
const by = (map) => (address) => map.get(address) ?? null;

const KINDS = [
  { name: "a product sheet with a contained stage, thumbnails and finish chips", path: "/products/zucchetti-z95340", viewport: WIDE },
  { name: "a bathroom-furniture sheet inside the trim test", path: "/products/ceramica-cielo-ares-cabinet-unit-with-washbasin", viewport: WIDE },
  { name: "a Zebis Smile model's sheet inside the trim test", path: "/products/zebis-smile-100", viewport: WIDE },
  { name: "a fittings collection of wide renders", path: "/collections/inda-testadura", viewport: { width: 1000, height: 900 } },
  { name: "a fittings collection with one wide render", path: "/collections/ceramica-cielo-ares", viewport: { width: 1000, height: 900 } },
  { name: "Zebis Smile's collection and its charts", path: "/collections/zebis-smile", viewport: WIDE },
  // The slabs' pictures: those the cut-out test marks alike on the part shown and on the Node site's part (NODE_SHRUNK).
  { name: "a tile collection with its slabs", path: "/collections/florim-i-filati", viewport: WIDE, every: regionFree },
  { name: "a listing of model cards", path: "/categories/accessories", viewport: WIDE },
  { name: "a brand page", path: "/brands/zucchetti", viewport: WIDE },
  { name: "a collection with a configurator", path: "/collections/zucchetti-octo-x", viewport: WIDE },
];

test.describe("the stub marks nothing", () => {
  for (const kind of KINDS) {
    test(kind.name, async ({ page, site }) => {
      await page.setViewportSize(kind.viewport);
      const entries = await open(page, site, kind.path);
      expect(expectMarks(entries, () => null)).toBeGreaterThan(0);
    });
  }
});

test.describe("every picture marked as the site's rules say", () => {
  for (const kind of KINDS) {
    test(`${kind.name}: every address answered with a test picture`, async ({ page, site }) => {
      await page.setViewportSize(kind.viewport);
      const every = kind.every ?? rotated;
      const entries = await open(page, site, kind.path, { every });
      const loaded = expectMarks(entries, every);
      expect(loaded).toBeGreaterThan(0);
      // Something is marked, and something is left unmarked, so that the test tells marks apart.
      expect(entries.some((entry) => entry.frame.length > 0)).toBe(true);
    });
  }

  test("the results page's model cards", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    const entries = await open(page, site, "/search?q=z95", { every: true });
    expect(entries.filter((entry) => entry.role === "media").length).toBeGreaterThan(3);
    expect(expectMarks(entries, rotated)).toBeGreaterThan(3);
  });

  test("in English too: a product sheet and a fittings collection", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    expect(expectMarks(await open(page, site, "/en/products/zucchetti-z95340", { every: true }), rotated)).toBeGreaterThan(10);
    await page.setViewportSize({ width: 1000, height: 900 });
    expect(expectMarks(await open(page, site, "/en/collections/inda-testadura", { every: true }), rotated)).toBeGreaterThan(5);
  });

  test("on a phone: a product sheet's chips and a tile collection's slabs", async ({ page, site }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const sheet = await open(page, site, "/products/zucchetti-z95340", { every: true });
    expect(expectMarks(sheet.filter((entry) => entry.role === "chip"), rotated)).toBeGreaterThan(10);
    const slabs = await open(page, site, "/collections/florim-i-filati", { every: regionFree });
    expect(expectMarks(slabs, regionFree)).toBeGreaterThan(10);
  });
});

test.describe("a chip drawn at a density other than 1: the known difference", () => {
  /** The chips' marks on this target: the part shown on the theme, the Node site's shrunk part on the oracle. */
  const chipMarks = (site, name, slab) => (site.isOracle ? NODE_SHRUNK[name] : slab ? EXPECTED[name].slab : EXPECTED[name].chip);

  test("a tile collection's slabs, whose files the Node site draws at 16/9", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    const { chips } = pictureAddresses("/collections/florim-i-filati");
    const names = ["cutout", "light", "margins", "transparent", "photo", "corner"];
    const pictures = chosen(names.map((name, index) => [chips[index], name]));
    const entries = await open(page, site, "/collections/florim-i-filati", { chosen: pictures });
    names.forEach((name, index) => {
      expect(entries[index].slab).toBe(true);
      expect(entries[index].frame, `${name} on a slab`).toEqual(chipMarks(site, name, true));
    });
  });

  test.describe("at a device pixel ratio of 2", () => {
    test.use({ deviceScaleFactor: 2 });

    test("a product sheet's chips, through their 2x file; its contained stage is read whole on both", async ({ page, site }) => {
      await page.setViewportSize(WIDE);
      const { stage, chips } = pictureAddresses("/products/zucchetti-z95340");
      const names = ["cutout", "light", "corner", "transparent", "photo", "margins"];
      const pictures = chosen([[stage[0], "light"], ...names.map((name, index) => [chips[index], name])]);
      const entries = await open(page, site, "/products/zucchetti-z95340", { chosen: pictures });
      const shown = entries.filter((entry) => entry.role === "chip");
      names.forEach((name, index) => {
        expect(shown[index].rendered).toBe(true);
        expect(shown[index].frame, `${name} on a chip`).toEqual(chipMarks(site, name, false));
      });
      expect(entries.find((entry) => entry.role === "stage").frame).toEqual(EXPECTED.light.frame);
    });
  });
});

test.describe("chosen pictures in chosen places", () => {
  test("a contained stage, its thumbnails and the finish chips mark their frames", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    const { stage, thumbs, chips } = pictureAddresses("/products/zucchetti-z95340");
    const pictures = chosen([
      [stage[0], "light"],
      [thumbs[1], "cutout"],
      [thumbs[2], "transparent"],
      [thumbs[3], "photo"],
      [thumbs[4], "corner"],
      [thumbs[5], "margins"],
      [chips[0], "cutout"],
      [chips[1], "light"],
      [chips[2], "margins"],
      [chips[3], "transparent"],
      [chips[4], "photo"],
      [chips[5], "corner"],
    ]);
    const entries = await open(page, site, "/products/zucchetti-z95340", { chosen: pictures });
    expectMarks(entries, by(pictures));
    // The light object on white: its stage and its own thumbnail keep their white ground; a chip shows the middle of
    // the margins' picture, the stage would have shown all of it.
    await expect(page.locator("div.ad-gallery__stage")).toHaveAttribute("data-light", "");
    await expect(page.locator("button.ad-gallery__thumb").first()).toHaveAttribute("data-light", "");
    await expect(page.locator("span.ad-swatch__chip").nth(0)).toHaveAttribute("data-cutout", "");
    await expect(page.locator("span.ad-swatch__chip").nth(2)).not.toHaveAttribute("data-ground", /.*/u);
    await expect(page.locator("button.ad-gallery__thumb").nth(5)).toHaveAttribute("data-cutout", "");
    // The marks are on the frames, never on the pictures.
    await expect(page.locator(":is(div.ad-gallery__stage, button.ad-gallery__thumb, span.ad-swatch__chip) > img:is([data-light], [data-cutout], [data-ground])")).toHaveCount(0);
  });

  test("the trim test: the stage's render trimmed, and each next picture marked again, its marks taken off", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    const path = "/products/ceramica-cielo-ares-cabinet-unit-with-washbasin";
    const { stage, thumbs } = pictureAddresses(path);
    const pictures = chosen([
      [stage[0], "render"],
      [thumbs[1], "renderWide"],
      [thumbs[2], "drawing"],
      [thumbs[3], "photo"],
    ]);
    const entries = await open(page, site, path, { chosen: pictures });
    expectMarks(entries, by(pictures));
    const picture = page.locator("div.ad-gallery__stage > img");
    await expect(picture).toHaveAttribute("data-trim", "");
    await expect(picture).toHaveCSS("object-fit", "cover");
    expect(await picture.evaluate((img) => img.style.getPropertyValue("--fb-trim-zoom"))).toBe("1.6");
    // The thumbnails are no frame the trim test reads.
    await expect(page.locator("button.ad-gallery__thumb > img[data-trim]")).toHaveCount(0);

    await showOnStage(page, thumbs[1]);
    expect(expectMarks(await marksOf(page), by(pictures))).toBeGreaterThan(0);
    expect(await picture.evaluate((img) => img.style.getPropertyValue("--fb-trim-zoom"))).toBe("1.5");

    await showOnStage(page, thumbs[2]);
    expectMarks(await marksOf(page), by(pictures));
    await expect(picture).toHaveAttribute("data-contain", "");
    await expect(picture).not.toHaveAttribute("data-trim", /.*/u);
    await expect(picture).toHaveCSS("object-fit", "contain");
    await expect(page.locator("div.ad-gallery__stage")).not.toHaveAttribute("data-cutout", /.*/u);

    await showOnStage(page, thumbs[3]);
    expectMarks(await marksOf(page), by(pictures));
    await expect(picture).not.toHaveAttribute("data-contain", /.*/u);
    await expect(page.locator("div.ad-gallery__stage")).not.toHaveAttribute("data-ground", /.*/u);

    await showOnStage(page, stage[0]);
    expectMarks(await marksOf(page), by(pictures));
    expect(await picture.evaluate((img) => img.style.getPropertyValue("--fb-trim-zoom"))).toBe("1.6");
  });

  test("a Smile model's drawing is contained on its stage, its room photograph left to cover it", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    const path = "/products/zebis-smile-100";
    const { stage, thumbs } = pictureAddresses(path);
    const pictures = chosen([
      [stage[0], "photo"],
      [thumbs[2], "drawing"],
    ]);
    const entries = await open(page, site, path, { chosen: pictures });
    expectMarks(entries, by(pictures));
    const picture = page.locator("div.ad-gallery__stage > img");
    await expect(picture).toHaveCSS("object-fit", "cover");
    await showOnStage(page, thumbs[2]);
    await expect(picture).toHaveAttribute("data-contain", "");
    await expect(picture).toHaveCSS("object-fit", "contain");
  });

  test("a fittings collection's wide renders, and those folded behind «Εμφάνιση όλων» once they load", async ({ page, site }) => {
    await page.setViewportSize({ width: 1000, height: 900 });
    const path = "/collections/inda-testadura";
    const { media } = pictureAddresses(path);
    const pictures = chosen([
      [media[0], "render"],
      [media[1], "renderWide"],
      [media[2], "drawing"],
      [media[3], "photo"],
      [media[4], "cutout"],
      [media[5], "light"],
      [media[9], "render"],
      [media[10], "transparent"],
    ]);
    const entries = await open(page, site, path, { chosen: pictures });
    expectMarks(entries, by(pictures));
    const cards = page.locator("#products div.ad-media--contain > img");
    await expect(cards.nth(0)).toHaveAttribute("data-trim", "");
    await expect(cards.nth(2)).toHaveAttribute("data-contain", "");
    // Folded: not loaded, not marked.
    expect(entries[9].loaded).toBe(false);
    await page.locator("#products details.fb-rest > summary").first().click();
    await loadPictures(page);
    await marked(page);
    const opened = await marksOf(page);
    expect(opened[9].loaded).toBe(true);
    expectMarks(opened, by(pictures));
    await expect(cards.nth(9)).toHaveAttribute("data-trim", "");
  });

  test("Zebis Smile's charts mark their contained frames", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    const { media } = pictureAddresses("/collections/zebis-smile");
    const pictures = chosen([
      [media[0], "light"],
      [media[1], "cutout"],
      [media[2], "drawing"],
      [media[3], "photo"],
    ]);
    const entries = await open(page, site, "/collections/zebis-smile", { chosen: pictures });
    expect(expectMarks(entries, by(pictures))).toBe(4);
    await expect(page.locator("#charts div.ad-media--contain").first()).toHaveAttribute("data-light", "");
  });

  test("the saved list's rows, drawn once an item is saved, are plain pictures that nothing marks", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    await open(page, site, "/brands/zucchetti", { every: true });
    await page.locator("main button.ad-savebtn").first().click();
    await page.locator('.header-cluster > button[aria-haspopup="dialog"]').click();
    const picture = page.locator("#list-drawer li.ad-shortlist__item img");
    await expect(picture).toHaveCount(1);
    await expect.poll(() => picture.evaluate((img) => img.complete && img.naturalWidth > 0)).toBe(true);
    await marked(page);
    await expect(page.locator("#list-drawer :is([data-light], [data-cutout], [data-ground], [data-trim], [data-contain])")).toHaveCount(0);
  });

  test("a picture that fails leaves its frame unmarked", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    const { stage, thumbs, chips } = pictureAddresses("/products/zucchetti-z95340");
    const pictures = chosen([
      [stage[0], "fail"],
      [thumbs[1], "cutout"],
      [chips[0], "fail"],
      [chips[1], "cutout"],
    ]);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const entries = await open(page, site, "/products/zucchetti-z95340", { chosen: pictures });
    expectMarks(entries, (address) => (pictures.get(address) === "fail" ? null : (pictures.get(address) ?? null)));
    await expect(page.locator("div.ad-gallery__stage")).not.toHaveAttribute("data-ground", /.*/u);
    await expect(page.locator("button.ad-gallery__thumb").nth(1)).toHaveAttribute("data-cutout", "");
    if (!site.isOracle) expect(errors).toEqual([]);
  });
});

test.describe("on the theme", () => {
  test.beforeEach(({ site }) => {
    test.skip(site.isOracle, "pictures.js's own ways: the Node site's components draw and read their pictures themselves");
  });

  test("a chip drawn later, as the server draws one, and a thumbnail drawn anew are marked when their pictures load", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    const path = "/products/zucchetti-z95340";
    // Addresses the page has not shown yet: their pictures are read for the first time when the new elements load them.
    const later = `${MEDIA_BASE.replace(/\/+$/u, "")}/media/tests/drawn-later-chip.webp`;
    const anew = `${MEDIA_BASE.replace(/\/+$/u, "")}/media/tests/drawn-anew-thumb.webp`;
    const pictures = chosen([
      [later, "cutout"],
      [anew, "light"],
    ]);
    await open(page, site, path, { chosen: pictures });
    // Nothing of those two is drawn yet: the stub's chips and thumbnails carry nothing.
    await page.evaluate(
      ([chipAddress, thumbAddress]) => {
        const picture = (src, from) => {
          const img = document.createElement("img");
          for (const { name, value } of Array.from(from.attributes)) if (name !== "src") img.setAttribute(name, value);
          img.setAttribute("src", src);
          return img;
        };
        const first = document.querySelector("span.ad-swatch__chip > img");
        const group = first.closest(".ad-swatches");
        const button = document.createElement("button");
        button.setAttribute("type", "button");
        button.setAttribute("role", "radio");
        button.setAttribute("class", "ad-swatch");
        button.setAttribute("aria-checked", "false");
        button.setAttribute("tabindex", "-1");
        button.id = "drawn-later";
        const chip = document.createElement("span");
        chip.setAttribute("class", "ad-swatch__chip");
        chip.append(picture(chipAddress, first));
        const name = document.createElement("span");
        name.setAttribute("class", "ad-swatch__name");
        name.textContent = "Drawn later";
        button.append(chip, name);
        group.append(button);
        const thumb = document.querySelectorAll("button.ad-gallery__thumb")[1];
        const fresh = thumb.cloneNode(false);
        fresh.id = "drawn-anew";
        fresh.append(picture(thumbAddress, thumb.querySelector("img")));
        thumb.replaceWith(fresh);
      },
      [later, anew],
    );
    await loadPictures(page);
    await marked(page);
    await expect(page.locator("#drawn-later > span.ad-swatch__chip")).toHaveAttribute("data-cutout", "");
    await expect(page.locator("#drawn-later > span.ad-swatch__chip")).toHaveAttribute("data-ground", "");
    await expect(page.locator("#drawn-anew")).toHaveAttribute("data-light", "");
  });

  test("pictures that loaded before pictures.js ran are marked at its start", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    const path = "/products/ceramica-cielo-ares-cabinet-unit-with-washbasin";
    const { stage, chips } = pictureAddresses(path);
    const pictures = chosen([
      [stage[0], "render"],
      [chips[0], "cutout"],
    ]);
    // Every load is noted as it happens, with whether pictures.js was there to hear it.
    await page.addInitScript(() => {
      window.__loads = [];
      document.addEventListener("load", (event) => window.__loads.push({ src: event.target.currentSrc || "", heard: Boolean(window.AFD && window.AFD.pictures) }), true);
    });
    await page.route("**/assets/js/pictures.js*", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await openOnly(page, site, path, { chosen: pictures });
    await page.waitForFunction(() => window.AFD.pictures !== undefined);
    await loadPictures(page);
    await marked(page);
    const entries = await marksOf(page);
    const loads = await page.evaluate(() => window.__loads);
    expect(loads.find((load) => load.src === stage[0])?.heard).toBe(false);
    expect(loads.find((load) => load.src === chips[0])?.heard).toBe(false);
    expectMarks(entries, by(pictures));
    await expect(page.locator("div.ad-gallery__stage > img")).toHaveAttribute("data-trim", "");
    await expect(page.locator("span.ad-swatch__chip").first()).toHaveAttribute("data-cutout", "");
  });

  test("each address is read once, through one probe in CORS mode, the page's own pictures without crossorigin", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    const path = "/products/ceramica-cielo-ares-cabinet-unit-with-washbasin";
    const { thumbs } = pictureAddresses(path);
    const requests = [];
    const entries = await open(page, site, path, { every: true, requests });
    expectMarks(entries, rotated);
    // The stage moves to pictures its thumbnails showed: nothing new to read.
    await showOnStage(page, thumbs[1]);
    await showOnStage(page, thumbs[2]);
    await showOnStage(page, thumbs[0]);
    const probes = new Map();
    for (const request of requests) if (request.cors) probes.set(request.address, (probes.get(request.address) ?? 0) + 1);
    const addresses = new Set(entries.filter((entry) => entry.loaded).map((entry) => entry.address));
    expect(probes.size).toBe(addresses.size);
    for (const [address, count] of probes) expect(count, address).toBe(1);
    await expect(page.locator("img[crossorigin]")).toHaveCount(0);
  });

  test("a store that lets no other origin read its pictures: they show, nothing is marked, nothing throws", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const path of ["/products/ceramica-cielo-ares-cabinet-unit-with-washbasin", "/collections/florim-i-filati", "/categories/accessories"]) {
      const entries = await open(page, site, path, { every: true, foreign: true });
      expect(entries.filter((entry) => entry.loaded).length, path).toBeGreaterThan(0);
      expectMarks(entries, () => null);
    }
    expect(errors).toEqual([]);
  });

  test("a wide sample of pages of every kind, in both languages: their pictures read, nothing throws", async ({ page, site }) => {
    const sample = SAMPLE;
    test.setTimeout(sample.length * 10_000);
    await page.setViewportSize(WIDE);
    const errors = [];
    page.on("pageerror", (error) => errors.push(`${site.path(page.url())}: ${error.message}`));
    await site.stubPictures(page.context());
    await answerPictures(page.context(), site, { every: true });
    let marks = 0;
    for (const sitePath of sample) {
      const response = await site.open(page, sitePath);
      expect(response.status(), sitePath).toBe(200);
      await marked(page);
      marks += await page.locator(":is([data-light], [data-cutout], [data-ground], [data-trim], [data-contain])").count();
    }
    test.info().annotations.push({ type: "sample", description: `${sample.length} pages, ${marks} marks set` });
    expect(marks).toBeGreaterThan(0);
    expect(errors).toEqual([]);
  });

  test("without the compiled rules, and with pictures that fail, nothing is marked and nothing throws", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.route("**/assets/js/gen/pictures.js*", (route) => route.fulfill({ status: 404, body: "" }));
    const entries = await open(page, site, "/products/ceramica-cielo-ares-cabinet-unit-with-washbasin", { every: true });
    expect(await page.evaluate(() => window.AFD.pictures)).toBeUndefined();
    expectMarks(entries, () => null);
    await page.unroute("**/assets/js/gen/pictures.js*");
    await site.failPictures(page.context());
    await site.open(page, "/collections/inda-testadura");
    await loadPictures(page);
    await marked(page);
    expectMarks(await marksOf(page), () => null);
    expect(errors).toEqual([]);
  });
});
