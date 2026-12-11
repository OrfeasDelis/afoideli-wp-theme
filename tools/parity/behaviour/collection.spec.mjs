// The collection pages (components/templates/collection, components/templates/detail), from the components and their
// tests (tests/templates/collection-*.test.ts): the page index marks the section that crosses a band of the window, the
// first one at first (SectionNav); the range band's tabs are the WAI-ARIA tabs pattern (TileTabs, tabKeyTarget); the row
// of photographs is a row or a grid at the visitor's choice, a labelled region with two step buttons while it overflows,
// stepping by most of its width, smoothly only without reduced motion, unavailable at either end (PhotoRow,
// row-scroll); the row of colour charts keeps its buttons and stands across the page from 1051px (ChartRow); the
// fittings head's rest of the finishes is a disclosure (FinishRest); the products' «Εμφάνιση όλων» is a native
// <details> (ShowAllRest). Pages, by kind: the first collection page (/collections/4design-arch: tile layout, a row of
// two photographs that fits a wide window), the tile layout's reference page (ceramica-sant-agostino-lunaris: two tabs,
// the largest page index), three tabs (wow-design-aqua), one panel and no tabs (florim-archeologie), the fittings
// layout with a row of four photographs that overflows at every width (fima-slide), the rest of the finishes
// (ceramica-cielo-ares, -enjoy, zebis-smile, the largest page zucchetti-veloce, and ceramica-cielo-itaca beside its
// configurator), the row of colour charts (zebis-smile), a row of one photograph (kronos-kore), the kitchen layout
// (scavolini-poetica), the smallest page and a page index of two links (antonio-lupi-collage). The colours band
// (TileColours, with the range explorer's parts): the slabs choose the colour and the surfaces the slabs, the legend, the
// sizes and the codes follow, a surface that does not offer the colour moves the choice, «Ζητήστε δείγματα» sets the
// enquiry form to samples with the pair attached, the save button saves the exact pair; on the reference page (three
// surfaces), a page whose surfaces strike out most colours (florim-araldica), the largest band (florim-marble: 32
// colours on five surfaces), the most surfaces (florim-buildtech20: eight), one surface (florim-i-filati: 34 colours),
// one colour on one surface (florim-euridice) and surfaces with no size row (mutina-faces-figures). The expected values
// come from the record's props in the pack and the site's own rules as the theme ships them (gen/collection.js).
import fs from "node:fs";
import zlib from "node:zlib";
import { expect, test, words } from "./fixtures.mjs";

/** The collection pages' rules as the theme ships them (gen/collection.js), run here with a window of their own. */
const shim = {};
new Function("window", fs.readFileSync(new URL("../../../theme/afoideli/assets/js/gen/collection.js", import.meta.url), "utf8"))(shim);
const rules = shim.AFD.lib.collection;

/** A page's island props, as the pack holds what React was given: { <name>: [props…] }. */
const packs = new Map();
function islandsOf(lang, key) {
  if (!packs.has(lang)) {
    const index = new Map();
    for (const [, name, offset, length] of fs.readFileSync(new URL(`../../../theme/afoideli/data/pages-${lang}.idx.php`, import.meta.url), "utf8").matchAll(/^'((?:[^'\\]|\\.)*)' => \[(\d+), (\d+)\],$/gmu)) {
      index.set(name.replace(/\\(['\\])/gu, "$1"), [Number(offset), Number(length)]);
    }
    packs.set(lang, { index, pack: fs.readFileSync(new URL(`../../../theme/afoideli/data/pages-${lang}.pack`, import.meta.url)) });
  }
  const { index, pack } = packs.get(lang);
  const [offset, length] = index.get(key);
  return JSON.parse(zlib.inflateRawSync(pack.subarray(offset, offset + length)).toString("utf8")).islands;
}

const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

// The picture store is out of reach: its pictures are answered with a stub, on both targets.
test.beforeEach(async ({ page, site }) => {
  await site.stubPictures(page.context());
});

/** Opens a page and waits until its scripts run: on the theme, collection.js too. */
async function open(page, site, sitePath) {
  await site.open(page, sitePath);
  if (!site.isOracle) await page.waitForFunction(() => window.AFD.collection !== undefined);
}

/** Does `act` (a step, which scrolls the row smoothly) and waits until the row has stopped: its scrollend, or 3 s. */
async function scrolled(page, row, act) {
  await row.evaluate((element) => {
    window.__afdScrolled = new Promise((resolve) => {
      element.addEventListener("scrollend", resolve, { once: true });
      setTimeout(resolve, 3000);
    });
  });
  await act();
  await page.evaluate(() => window.__afdScrolled);
}

/** Whether a step button says it is unavailable (aria-disabled="true"). */
const unavailable = (button) => button.evaluate((element) => element.getAttribute("aria-disabled") === "true");

const position = (row) => row.evaluate((element) => ({ left: element.scrollLeft, width: element.clientWidth, scroll: element.scrollWidth }));
const atStart = (box) => box.left <= 1;
const atEnd = (box) => box.left + box.width >= box.scroll - 1;

test.describe("the page index", () => {
  /**
   * Scrolls the window at once (the page's own scrolling is smooth) so that the section's top stands just above the
   * band the index watches (40% to 45% of the window's height), the section before it just out of it; whether the
   * section is then the only one of the index in the band.
   */
  const intoBand = (page, id) =>
    page.evaluate((target) => {
      const section = document.getElementById(target);
      window.scrollTo({ top: section.getBoundingClientRect().top + window.scrollY - (window.innerHeight * 0.4 - 2), behavior: "instant" });
      const [high, low] = [window.innerHeight * 0.4, window.innerHeight * 0.45];
      const ids = Array.from(document.querySelectorAll("nav.section-nav a"), (link) => link.getAttribute("href").slice(1));
      const crossing = ids.filter((other) => {
        const box = document.getElementById(other)?.getBoundingClientRect();
        return box !== undefined && box.top < low && box.bottom > high;
      });
      return crossing.length === 1 && crossing[0] === target;
    }, id);

  for (const [sitePath, size] of [
    ["/collections/4design-arch", WIDE],
    ["/collections/ceramica-sant-agostino-lunaris", WIDE],
    ["/collections/ceramica-sant-agostino-lunaris", PHONE],
    ["/collections/fima-slide", WIDE],
    ["/collections/scavolini-poetica", WIDE],
    ["/collections/antonio-lupi-collage", PHONE],
    ["/en/collections/zebis-smile", WIDE],
  ]) {
    test(`${sitePath} (${size.width}px): the first link is marked at first, then the section that crosses the band`, async ({ page, site }) => {
      await page.setViewportSize(size);
      await open(page, site, sitePath);
      const nav = page.locator("main nav.section-nav");
      await expect(nav).toHaveAttribute("aria-label", words(sitePath.startsWith("/en/") ? "en" : "el").tpl.pageNav.label);
      const links = nav.locator("a");
      const ids = await links.evaluateAll((all) => all.map((link) => link.getAttribute("href").slice(1)));
      expect(ids.length).toBeGreaterThanOrEqual(2);
      await expect(links.first()).toHaveAttribute("aria-current", "true");
      await expect(nav.locator("a[aria-current]")).toHaveCount(1);
      let marked = null;
      for (const [index, id] of ids.entries()) {
        if (!(await intoBand(page, id))) continue;
        await expect(links.nth(index)).toHaveAttribute("aria-current", "true");
        await expect(nav.locator("a[aria-current]")).toHaveCount(1);
        marked = index;
      }
      expect(marked, "a section reached the band").toBeGreaterThanOrEqual(ids.length - 1);
      // Back at the top the head stands in the band, no section: the last one marked stays marked.
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await page.waitForTimeout(400);
      await expect(links.nth(marked)).toHaveAttribute("aria-current", "true");
      await expect(nav.locator("a[aria-current]")).toHaveCount(1);
    });
  }

  test("a link followed with the keyboard leads to its section, which is then marked", async ({ page, site }) => {
    // Under reduced motion the page jumps at once (its smooth scrolling can stop short on a loaded machine).
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(WIDE);
    await open(page, site, "/collections/fima-slide");
    const link = page.locator('main nav.section-nav a[href="#products"]');
    await link.focus();
    await page.keyboard.press("Enter");
    await expect.poll(() => site.path(page.url())).toBe("/collections/fima-slide#products");
    await expect(link).toHaveAttribute("aria-current", "true");
    await expect(page.locator("main nav.section-nav a[aria-current]")).toHaveCount(1);
    // The browser's own: Tab goes on from the section.
    await page.keyboard.press("Tab");
    await expect.poll(() => page.evaluate(() => document.activeElement?.closest("section#products") !== null)).toBe(true);
  });

  test("a page opened at a section marks it", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    await open(page, site, "/collections/fima-slide#products");
    await expect(page.locator('main nav.section-nav a[href="#products"]')).toHaveAttribute("aria-current", "true");
    await expect(page.locator("main nav.section-nav a[aria-current]")).toHaveCount(1);
  });
});

test.describe("the range band's tabs", () => {
  for (const [sitePath, count] of [
    ["/collections/ceramica-sant-agostino-lunaris", 2],
    ["/collections/wow-design-aqua", 3],
    ["/en/collections/wow-design-aqua", 3],
  ]) {
    test(`${sitePath}: ${count} tabs, one tab stop, arrows that wrap, Home and End`, async ({ page, site }) => {
      await page.setViewportSize(WIDE);
      await open(page, site, sitePath);
      const list = page.getByRole("tablist");
      await expect(list).toHaveAttribute("aria-labelledby", "range-title");
      const tabs = list.getByRole("tab");
      await expect(tabs).toHaveCount(count);
      const panels = [];
      for (let index = 0; index < count; index += 1) {
        const panel = page.locator(`[id="${await tabs.nth(index).getAttribute("aria-controls")}"]`);
        await expect(panel).toHaveAttribute("role", "tabpanel");
        await expect(panel).toHaveAttribute("aria-labelledby", (await tabs.nth(index).getAttribute("id")) ?? "");
        panels.push(panel);
      }
      async function chosen(index) {
        for (let other = 0; other < count; other += 1) {
          await expect(tabs.nth(other)).toHaveAttribute("aria-selected", other === index ? "true" : "false");
          await expect(tabs.nth(other)).toHaveAttribute("tabindex", other === index ? "0" : "-1");
          if (other === index) await expect(panels[other]).toBeVisible();
          else await expect(panels[other]).toHaveAttribute("hidden", "");
        }
      }
      await chosen(0);
      await tabs.nth(1).click();
      await chosen(1);
      await expect(tabs.nth(1)).toBeFocused();
      await page.keyboard.press("ArrowRight");
      await chosen(2 % count);
      await expect(tabs.nth(2 % count)).toBeFocused();
      await page.keyboard.press("End");
      await chosen(count - 1);
      await page.keyboard.press("ArrowRight");
      await chosen(0);
      await expect(tabs.nth(0)).toBeFocused();
      await page.keyboard.press("ArrowLeft");
      await chosen(count - 1);
      await expect(tabs.nth(count - 1)).toBeFocused();
      await page.keyboard.press("Home");
      await chosen(0);
      await expect(tabs.nth(0)).toBeFocused();
      // With Ctrl or Meta the keys are the browser's; the up and down arrows are not the tabs' keys.
      await page.keyboard.press("Control+ArrowRight");
      await page.keyboard.press("Meta+End");
      await page.keyboard.press("ArrowDown");
      await chosen(0);
      await expect(tabs.nth(0)).toBeFocused();
      // Tab leaves the list for the chosen panel; Shift+Tab comes back to the chosen tab.
      await page.keyboard.press("Tab");
      await expect(panels[0]).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(tabs.nth(0)).toBeFocused();
      await tabs.nth(count - 1).click();
      await page.keyboard.press("Tab");
      await expect(panels[count - 1]).toBeFocused();
    });
  }

  test("a band with one panel has no tabs", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    await open(page, site, "/collections/florim-archeologie");
    await expect(page.getByRole("tablist")).toHaveCount(0);
    const panel = page.locator("#range .fb-tile-tabs__panel");
    await expect(panel).toHaveCount(1);
    await expect(panel).toBeVisible();
    await expect(panel).not.toHaveAttribute("role", /./u);
  });
});

test.describe("the row of photographs", () => {
  for (const [lang, prefix] of [
    ["el", ""],
    ["en", "/en"],
  ]) {
    for (const size of [WIDE, PHONE]) {
      test(`${lang}, ${size.width}px: a row that overflows steps by its buttons to either end and back`, async ({ page, site }) => {
        const t = words(lang).site.collection.photoRow;
        await page.setViewportSize(size);
        await open(page, site, `${prefix}/collections/fima-slide`);
        const section = page.locator("main section#photos");
        const row = section.locator(".fb-tile-photos__viewport");
        await expect(row).toHaveAttribute("role", "region");
        await expect(row).toHaveAttribute("aria-label", t.label);
        await expect(row).toHaveAttribute("tabindex", "0");
        const previous = section.getByRole("button", { name: t.previous });
        const next = section.getByRole("button", { name: t.next });
        await expect(previous).toHaveAttribute("aria-disabled", "true");
        await expect(next).not.toHaveAttribute("aria-disabled", /./u);
        await expect(section.locator(".fb-tile-photos__tools > .fb-tile-photos__nav > button.ad-iconbtn")).toHaveCount(2);
        for (let steps = 0; !atEnd(await position(row)); steps += 1) {
          expect(steps, "steps to the end").toBeLessThan(8);
          const before = (await position(row)).left;
          await scrolled(page, row, () => next.click());
          expect((await position(row)).left).toBeGreaterThan(before);
          await expect(previous).not.toHaveAttribute("aria-disabled", /./u);
        }
        await expect(next).toHaveAttribute("aria-disabled", "true");
        // At an end the button stays focusable, says it is unavailable, and does nothing.
        const end = (await position(row)).left;
        await next.focus();
        await page.keyboard.press("Enter");
        await page.waitForTimeout(400);
        expect((await position(row)).left).toBe(end);
        await expect(next).toBeFocused();
        // Back to the start with the keyboard.
        await previous.focus();
        for (let steps = 0; !atStart(await position(row)); steps += 1) {
          expect(steps, "steps to the start").toBeLessThan(8);
          await scrolled(page, row, () => page.keyboard.press(steps % 2 === 0 ? "Enter" : "Space"));
        }
        await expect(previous).toHaveAttribute("aria-disabled", "true");
        await expect(next).not.toHaveAttribute("aria-disabled", /./u);
        await expect(previous).toBeFocused();
      });
    }

    test(`${lang}: «${words(lang).site.collection.photoRow.grid}» lays the photographs out as a grid without the buttons, «${words(lang).site.collection.photoRow.row}» brings the row back`, async ({ page, site }) => {
      const t = words(lang).site.collection.photoRow;
      await page.setViewportSize(WIDE);
      await open(page, site, `${prefix}/collections/fima-slide`);
      const section = page.locator("main section#photos");
      const row = section.locator(".fb-tile-photos__viewport");
      const group = section.getByRole("radiogroup", { name: t.view });
      const asRow = group.getByRole("radio", { name: t.row });
      const asGrid = group.getByRole("radio", { name: t.grid });
      const nav = section.locator(".fb-tile-photos__nav");
      await expect(asRow).toHaveAttribute("aria-checked", "true");
      await expect(asRow).toHaveAttribute("tabindex", "0");
      await expect(asGrid).toHaveAttribute("aria-checked", "false");
      await expect(asGrid).toHaveAttribute("tabindex", "-1");
      await expect(nav).toHaveCount(1);
      await scrolled(page, row, () => section.getByRole("button", { name: t.next }).click());
      await asGrid.click();
      await expect(asGrid).toHaveAttribute("aria-checked", "true");
      await expect(asGrid).toHaveAttribute("tabindex", "0");
      await expect(asRow).toHaveAttribute("tabindex", "-1");
      await expect(section).toHaveAttribute("class", "fb-collection-section fb-tile-photos fb-tile-photos--grid");
      for (const name of ["role", "aria-label", "tabindex"]) await expect(row).not.toHaveAttribute(name, /.*/u);
      await expect(nav).toHaveCount(0);
      await expect(asGrid).toBeFocused();
      // The arrows move and choose, wrapping; Home and End go to the ends.
      await page.keyboard.press("ArrowLeft");
      await expect(asRow).toHaveAttribute("aria-checked", "true");
      await expect(asRow).toBeFocused();
      await expect(section).toHaveAttribute("class", "fb-collection-section fb-tile-photos");
      await expect(row).toHaveAttribute("role", "region");
      await expect(row).toHaveAttribute("aria-label", t.label);
      await expect(row).toHaveAttribute("tabindex", "0");
      await expect(nav).toHaveCount(1);
      const box = await position(row);
      await expect.poll(() => unavailable(section.getByRole("button", { name: t.previous }))).toBe(atStart(box));
      await page.keyboard.press("ArrowLeft");
      await expect(asGrid).toHaveAttribute("aria-checked", "true");
      await expect(nav).toHaveCount(0);
      await page.keyboard.press("Home");
      await expect(asRow).toHaveAttribute("aria-checked", "true");
      await expect(nav).toHaveCount(1);
      await page.keyboard.press("End");
      await expect(asGrid).toHaveAttribute("aria-checked", "true");
      await page.keyboard.press("ArrowDown");
      await expect(asRow).toHaveAttribute("aria-checked", "true");
      await page.keyboard.press("ArrowUp");
      await expect(asGrid).toHaveAttribute("aria-checked", "true");
      // As a grid the list is no tab stop: Tab goes from the chosen view to the first link after the photographs.
      await page.keyboard.press("Tab");
      await expect.poll(() => page.evaluate(() => document.activeElement?.closest("section#photos") === null)).toBe(true);
      // As a row: Tab goes to the step buttons, then to the row itself.
      await asRow.click();
      await expect(nav).toHaveCount(1);
      await page.keyboard.press("Tab");
      await expect(section.getByRole("button", { name: t.previous })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(section.getByRole("button", { name: t.next })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(row).toBeFocused();
    });
  }

  for (const sitePath of ["/collections/4design-arch", "/collections/kronos-kore"]) {
    test(`${sitePath}: a row that fits the window draws no buttons; on a phone it overflows and has them`, async ({ page, site }) => {
      const t = words("el").site.collection.photoRow;
      await page.setViewportSize(WIDE);
      await open(page, site, sitePath);
      const section = page.locator("main section#photos");
      const row = section.locator(".fb-tile-photos__viewport");
      const nav = section.locator(".fb-tile-photos__nav");
      await expect(row).toHaveAttribute("role", "region");
      expect((await position(row)).scroll).toBeLessThanOrEqual((await position(row)).width + 1);
      await page.waitForTimeout(400);
      await expect(nav).toHaveCount(0);
      await section.getByRole("radio", { name: t.grid }).click();
      await expect(section).toHaveClass(/fb-tile-photos--grid/u);
      await section.getByRole("radio", { name: t.row }).click();
      await expect(section).not.toHaveClass(/fb-tile-photos--grid/u);
      await page.waitForTimeout(400);
      await expect(nav).toHaveCount(0);
      await page.setViewportSize(PHONE);
      await expect(nav).toHaveCount(1);
      await expect(section.getByRole("button", { name: t.previous })).toHaveAttribute("aria-disabled", "true");
      await expect(section.getByRole("button", { name: t.next })).not.toHaveAttribute("aria-disabled", /./u);
      await page.setViewportSize(WIDE);
      await expect(nav).toHaveCount(0);
    });
  }

  test("a step is smooth, and at once under reduced motion", async ({ page, site }) => {
    await page.setViewportSize(PHONE);
    await open(page, site, "/collections/fima-slide");
    const row = page.locator("main section#photos .fb-tile-photos__viewport");
    await expect(page.locator("main section#photos .fb-tile-photos__nav button")).toHaveCount(2);
    // The click and the reading in one task: a smooth scroll has not moved yet, an instant one has.
    const step = () =>
      page.evaluate(() => {
        const section = document.getElementById("photos");
        section.querySelectorAll(".fb-tile-photos__nav > button")[1].click();
        return section.querySelector(".fb-tile-photos__viewport").scrollLeft;
      });
    await scrolled(page, row, async () => expect(await step()).toBe(0));
    const first = (await position(row)).left;
    expect(first).toBeGreaterThan(0);
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await step()).toBeGreaterThan(first);
  });
});

test.describe("the row of colour charts", () => {
  test("from 1051px the charts stand across the page: no scrolling, both buttons unavailable and left out", async ({ page, site }) => {
    const t = words("el").site.collection.chartRow;
    await page.setViewportSize(WIDE);
    await open(page, site, "/collections/zebis-smile");
    const section = page.locator("main section#charts");
    const row = section.locator(".fb-tile-photos__viewport");
    await expect(row).toHaveAttribute("role", "region");
    await expect(row).toHaveAttribute("aria-label", t.label);
    await expect(section.locator(".fb-tile-photos__tools")).toBeHidden();
    await page.waitForTimeout(400);
    const buttons = section.locator(".fb-tile-photos__nav > button.ad-iconbtn");
    await expect(buttons).toHaveCount(2);
    await expect(buttons.nth(0)).toHaveAttribute("aria-label", t.previous);
    await expect(buttons.nth(1)).toHaveAttribute("aria-label", t.next);
    for (const index of [0, 1]) await expect(buttons.nth(index)).toHaveAttribute("aria-disabled", "true");
    const box = await position(row);
    expect(box.scroll).toBeLessThanOrEqual(box.width + 1);
  });

  for (const [lang, prefix] of [
    ["el", ""],
    ["en", "/en"],
  ]) {
    test(`${lang}: below 1051px the charts scroll sideways, stepped by the buttons to either end and back`, async ({ page, site }) => {
      const t = words(lang).site.collection.chartRow;
      await page.setViewportSize(PHONE);
      await open(page, site, `${prefix}/collections/zebis-smile`);
      const section = page.locator("main section#charts");
      const row = section.locator(".fb-tile-photos__viewport");
      // From 1051px the buttons are left out of the page (display: none): found by their place, named below it.
      const previous = section.locator(".fb-tile-photos__nav > button.ad-iconbtn").nth(0);
      const next = section.locator(".fb-tile-photos__nav > button.ad-iconbtn").nth(1);
      await expect(section.getByRole("button", { name: t.previous })).toHaveCount(1);
      await expect(section.getByRole("button", { name: t.next })).toHaveCount(1);
      await expect(section.locator(".fb-tile-photos__tools")).toBeVisible();
      await expect(next).not.toHaveAttribute("aria-disabled", /./u);
      await expect(previous).toHaveAttribute("aria-disabled", "true");
      await next.focus();
      for (let steps = 0; !atEnd(await position(row)); steps += 1) {
        expect(steps, "steps to the end").toBeLessThan(8);
        await scrolled(page, row, () => page.keyboard.press("Enter"));
        await expect(previous).not.toHaveAttribute("aria-disabled", /./u);
      }
      await expect(next).toHaveAttribute("aria-disabled", "true");
      await expect(next).toBeFocused();
      // Across 1051px and back: the row stops scrolling, then scrolls again where the browser left it.
      await page.setViewportSize({ width: 1200, height: 900 });
      await expect(previous).toHaveAttribute("aria-disabled", "true");
      await expect(next).toHaveAttribute("aria-disabled", "true");
      await page.setViewportSize(PHONE);
      await expect.poll(async () => (await position(row)).scroll).toBeGreaterThan(PHONE.width);
      const box = await position(row);
      await expect.poll(() => unavailable(previous)).toBe(atStart(box));
      await scrolled(page, row, () => previous.click());
      expect((await position(row)).left).toBeLessThan(box.left);
    });
  }

  test("a step is at once under reduced motion", async ({ page, site }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize(PHONE);
    await open(page, site, "/collections/zebis-smile");
    const next = page.locator("main section#charts .fb-tile-photos__nav > button").nth(1);
    await expect(next).not.toHaveAttribute("aria-disabled", /./u);
    const moved = await page.evaluate(() => {
      const section = document.getElementById("charts");
      section.querySelectorAll(".fb-tile-photos__nav > button")[1].click();
      return section.querySelector(".fb-tile-photos__viewport").scrollLeft;
    });
    expect(moved).toBeGreaterThan(0);
  });
});

test.describe("the rest of the finishes", () => {
  for (const sitePath of [
    "/collections/ceramica-cielo-ares",
    "/collections/ceramica-cielo-enjoy",
    "/collections/zebis-smile",
    "/collections/zucchetti-veloce",
    "/collections/ceramica-cielo-itaca",
    "/en/collections/ceramica-cielo-ares",
  ]) {
    test(`${sitePath}: «Εμφάνιση όλων (n)» shows and hides the finishes past the first ones`, async ({ page, site }) => {
      const lang = sitePath.startsWith("/en/") ? "en" : "el";
      await page.setViewportSize(WIDE);
      await open(page, site, sitePath);
      const button = page.locator("main .fb-fit-finishes > button.fb-fit-finishes__more");
      const rest = page.locator(`[id="${await button.getAttribute("aria-controls")}"]`);
      const total = await page.locator("main .fb-fit-finishes li.fb-fit-finish").count();
      await expect(button).toHaveText(words(lang).tpl.swatchGroup.showAll.replace("{count}", String(total)));
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await expect(rest).toHaveAttribute("hidden", "");
      await expect(rest).toBeHidden();
      await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await expect(rest).toBeVisible();
      await expect(rest).not.toHaveAttribute("hidden", /.*/u);
      await expect(button).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await expect(rest).toBeHidden();
      await page.keyboard.press("Space");
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await expect(rest).toBeVisible();
      await expect(button).toHaveText(words(lang).tpl.swatchGroup.showAll.replace("{count}", String(total)));
    });
  }
});

test("the products' «Εμφάνιση όλων» opens in place, a native disclosure", async ({ page, site }) => {
  await page.setViewportSize(WIDE);
  await open(page, site, "/collections/fima-slide");
  const rests = page.locator("main details.fb-rest");
  expect(await rests.count()).toBeGreaterThan(1);
  const rest = rests.first();
  await expect(rest).not.toHaveAttribute("open", /.*/u);
  await rest.locator(":scope > summary").focus();
  await page.keyboard.press("Enter");
  await expect(rest).toHaveAttribute("open", "");
  await expect(rest.locator(":scope > :not(summary)").first()).toBeVisible();
  await rest.locator(":scope > summary").click();
  await expect(rest).not.toHaveAttribute("open", /.*/u);
});

test.describe("beside the configurators", () => {
  for (const sitePath of ["/collections/ceramica-cielo-itaca", "/collections/zucchetti-octo-x"]) {
    test(`${sitePath}: the page's parts work and collection.js changes nothing in the configurator`, async ({ page, site }) => {
      // On the theme, only the scripts of the frame and of this family run here, so that any change in the configurator
      // would be collection.js's.
      const own = /\/assets\/js\/(?:gen\/(?:enquiry|saved-list|search|collection)\.js|core\.js|collection\.js)(?:\?|$)/u;
      if (!site.isOracle) await page.route(/\/assets\/js\/.*\.js(?:\?|$)/u, (route) => (own.test(route.request().url()) ? route.continue() : route.abort()));
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.addInitScript(() => {
        window.__configuratorChanges = 0;
        document.addEventListener("DOMContentLoaded", () => {
          const island = document.querySelector('[data-afd$="Configurator"]');
          if (island === null) return;
          new MutationObserver((records) => {
            window.__configuratorChanges += records.length;
          }).observe(island, { subtree: true, childList: true, attributes: true, characterData: true });
        });
      });
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize(WIDE);
      await open(page, site, sitePath);
      const links = page.locator("main nav.section-nav a");
      await expect(links.first()).toHaveAttribute("aria-current", "true");
      const more = page.locator("main button.fb-fit-finishes__more");
      if ((await more.count()) > 0) {
        await more.click();
        await expect(more).toHaveAttribute("aria-expanded", "true");
      }
      await page.locator('main nav.section-nav a[href="#configurator"]').click();
      await expect(page.locator('main nav.section-nav a[href="#configurator"]')).toHaveAttribute("aria-current", "true");
      if (!site.isOracle) {
        expect(await page.evaluate(() => document.querySelector('[data-afd$="Configurator"]') !== null)).toBe(true);
        expect(await page.evaluate(() => window.__configuratorChanges)).toBe(0);
        expect(errors).toEqual([]);
      }
    });
  }
});

test.describe("the colours band", () => {
  /** What the band shows for a pair, as TileColours draws it from its props. */
  function expected(props, surface, colour) {
    const { explorer } = props;
    const choice = rules.choiceOf(explorer.colours, explorer.surfaces, colour, surface);
    const rows = rules.rowsFor(explorer.formats[surface], colour);
    return {
      options: props.slabs[surface],
      colour: choice.colour.name,
      description: choice.surface.description,
      tag: `(${choice.colour.name} · ${choice.surface.name})`,
      rows: rows.map((row) => ({ text: `${rules.sizeWithUnit(row.format)} · ${row.thickness} ${row.grip ? `${row.grip} ` : ""}${row.label ?? ""}`, code: row.code ?? "" })),
    };
  }

  async function shows(band, props, surface, colour) {
    const want = expected(props, surface, colour);
    const slabs = band.locator(".fb-tile-slabs--choose [role=radio]");
    await expect(slabs).toHaveCount(want.options.length);
    const states = await slabs.evaluateAll((radios) => radios.map((radio) => ({ checked: radio.getAttribute("aria-checked"), disabled: radio.getAttribute("aria-disabled"), struck: radio.classList.contains("ad-swatch--unavailable") })));
    expect(states).toEqual(
      want.options.map((option) => ({ checked: option.value === colour ? "true" : "false", disabled: option.status === "unavailable" ? "true" : null, struck: option.status === "unavailable" })),
    );
    await expect(band.locator(".fb-tile-slabs--choose legend > output")).toHaveText(want.colour);
    await expect(band.locator(".fb-tile-colours__detail > fieldset > legend > output")).toHaveText(want.description);
    const surfaces = band.locator(".fb-tile-colours__detail [role=radio]");
    const chosen = props.explorer.surfaces.findIndex((entry) => entry.id === surface);
    await expect(surfaces.nth(chosen)).toHaveAttribute("aria-checked", "true");
    await expect(surfaces.nth(chosen)).toHaveAttribute("tabindex", "0");
    const sizes = band.locator(".fb-tile-colours__sizes > div:not(.fb-actions)");
    if (want.rows.length === 0) {
      await expect(sizes).toHaveCount(0);
      return;
    }
    await expect(sizes.locator(":scope > p.ad-label > .ad-muted")).toHaveText(want.tag);
    const rows = await sizes.locator(".ad-formatlist__row").evaluateAll((all) => all.map((row) => ({ text: row.children[0].textContent, code: row.children[1].textContent })));
    expect(rows).toEqual(want.rows);
  }

  for (const [lang, prefix, key] of [
    ["el", "", "/collections/ceramica-sant-agostino-lunaris"],
    ["en", "/en", "/collections/ceramica-sant-agostino-lunaris"],
    ["el", "", "/collections/florim-araldica"],
    ["el", "", "/collections/florim-marble"],
    ["el", "", "/collections/florim-buildtech20"],
    ["el", "", "/collections/florim-i-filati"],
    ["el", "", "/collections/florim-euridice"],
    ["el", "", "/collections/mutina-faces-figures"],
  ]) {
    test(`${lang}: ${key}: the slabs choose the colour, the surfaces the slabs; the legends, sizes and codes follow`, async ({ page, site }) => {
      test.setTimeout(180_000);
      const props = islandsOf(lang, key).TileColours[0];
      const { explorer } = props;
      await page.setViewportSize(WIDE);
      await open(page, site, `${prefix}${key}`);
      const band = page.locator("main .fb-tile-colours");
      const slabs = band.locator(".fb-tile-slabs--choose [role=radio]");
      const surfaces = band.locator(".fb-tile-colours__detail [role=radio]");
      await expect(band.locator(".fb-tile-slabs--choose legend")).toHaveText(`${props.legend} ${expected(props, explorer.surfaces[0].id, rules.firstChoice(props.slabs[explorer.surfaces[0].id])).colour}`);
      await expect(band.locator(".fb-tile-colours__detail > fieldset > .ad-segmented")).toHaveAttribute("aria-label", words(lang).ds.surface);
      let surface = explorer.surfaces[0].id;
      let colour = rules.firstChoice(props.slabs[surface]) ?? explorer.colours[0].id;
      await shows(band, props, surface, colour);
      for (const [index, entry] of explorer.surfaces.entries()) {
        // A surface: a colour it does not offer moves the choice to the first it offers.
        if (index > 0) {
          await surfaces.nth(index).click();
          surface = entry.id;
          if (props.slabs[surface].find((option) => option.value === colour)?.status === "unavailable") colour = rules.firstChoice(props.slabs[surface]) ?? colour;
          await shows(band, props, surface, colour);
        }
        // The last colour it offers, by a click.
        const offered = props.slabs[surface].map((option, position) => ({ option, position })).filter(({ option }) => option.status !== "unavailable");
        const last = offered[offered.length - 1];
        await slabs.nth(last.position).click();
        colour = last.option.value;
        await shows(band, props, surface, colour);
        await expect(slabs.nth(last.position)).toBeFocused();
        // A struck-through slab cannot be chosen.
        const struck = props.slabs[surface].findIndex((option) => option.status === "unavailable");
        if (struck >= 0) {
          await slabs.nth(struck).click({ force: true });
          await shows(band, props, surface, colour);
          await slabs.nth(last.position).focus();
        }
        // The arrow keys move and choose, wrapping and skipping struck-through slabs; Home and End go to the ends.
        await page.keyboard.press("ArrowRight");
        colour = offered[0].option.value;
        await shows(band, props, surface, colour);
        await expect(slabs.nth(offered[0].position)).toBeFocused();
        await page.keyboard.press("End");
        colour = last.option.value;
        await shows(band, props, surface, colour);
        await page.keyboard.press("Home");
        colour = offered[0].option.value;
        await shows(band, props, surface, colour);
        await page.keyboard.press("ArrowLeft");
        colour = last.option.value;
        await shows(band, props, surface, colour);
      }
      // The surfaces by the keyboard: the arrows move and choose, wrapping.
      if (explorer.surfaces.length > 1) {
        await surfaces.nth(explorer.surfaces.length - 1).focus();
        await page.keyboard.press("ArrowRight");
        surface = explorer.surfaces[0].id;
        if (props.slabs[surface].find((option) => option.value === colour)?.status === "unavailable") colour = rules.firstChoice(props.slabs[surface]) ?? colour;
        await shows(band, props, surface, colour);
        await expect(surfaces.nth(0)).toBeFocused();
      }
    });
  }

  for (const [lang, prefix] of [
    ["el", ""],
    ["en", "/en"],
  ]) {
    test(`${lang}: the save button saves the exact pair, and follows the choice`, async ({ page, site }) => {
      const key = "/collections/ceramica-sant-agostino-lunaris";
      const props = islandsOf(lang, key).TileColours[0];
      const { explorer } = props;
      const ds = words(lang).ds;
      await page.setViewportSize(WIDE);
      await open(page, site, `${prefix}${key}`);
      const band = page.locator("main .fb-tile-colours");
      const save = band.locator(".fb-actions > button");
      await band.locator(".fb-tile-colours__detail [role=radio]").nth(1).click();
      await band.locator(".fb-tile-slabs--choose [role=radio]").nth(2).click();
      await expect(save).toHaveAttribute("aria-pressed", "false");
      await save.click();
      const [colour, surface] = [explorer.colours[2], explorer.surfaces[1]];
      const item = rules.selectionItem(explorer, { colour, surface }, explorer.material[colour.id][surface.id].swatch, explorer.formats[surface.id]);
      await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("afoideli:saved-list:v1") ?? "[]"))).toEqual([item]);
      await expect(save).toHaveAttribute("aria-pressed", "true");
      await expect(save).toHaveText(ds.saved);
      await expect(page.locator(".ad-toast")).toHaveText(`${ds.addedToast}: ${item.name}`);
      // Another pair is not saved; back to the saved one, the button says so again.
      await band.locator(".fb-tile-slabs--choose [role=radio]").nth(3).click();
      await expect(save).toHaveAttribute("aria-pressed", "false");
      await expect(save).toHaveText(ds.save);
      await band.locator(".fb-tile-colours__detail [role=radio]").nth(0).click();
      await band.locator(".fb-tile-colours__detail [role=radio]").nth(1).click();
      await band.locator(".fb-tile-slabs--choose [role=radio]").nth(2).click();
      await expect(save).toHaveAttribute("aria-pressed", "true");
      // Removed from the band's button.
      await save.click();
      await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("afoideli:saved-list:v1") ?? "[]"))).toEqual([]);
      await expect(save).toHaveAttribute("aria-pressed", "false");
      await expect(page.locator(".ad-toast")).toHaveText(`${ds.removedToast}: ${item.name}`);
    });
  }

  for (const [key, surfaceAt] of [
    ["/collections/ceramica-sant-agostino-lunaris", 1],
    ["/collections/florim-araldica", 1],
    ["/collections/mutina-faces-figures", 1],
  ]) {
    test(`${key}: «Ζητήστε δείγματα» leads to the form, set to samples with the chosen pair attached`, async ({ page, site }) => {
      const props = islandsOf("el", key).TileColours[0];
      const { explorer } = props;
      // The surface's last colour it offers.
      const colourAt = props.slabs[explorer.surfaces[surfaceAt].id].findLastIndex((option) => option.status !== "unavailable");
      // Under reduced motion the page jumps to the form at once.
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.setViewportSize(WIDE);
      await open(page, site, key);
      // On the theme, a stand-in for the enquiry form's script records what the action asks of it.
      if (!site.isOracle) {
        await page.evaluate(() => {
          window.__afdPrefills = [];
          window.AFD.enquiry = { prefill: (request) => window.__afdPrefills.push(JSON.parse(JSON.stringify(request))) };
        });
      }
      const band = page.locator("main .fb-tile-colours");
      await band.locator(".fb-tile-colours__detail [role=radio]").nth(surfaceAt).click();
      await band.locator(".fb-tile-slabs--choose [role=radio]").nth(colourAt).click();
      const choice = { colour: explorer.colours[colourAt], surface: explorer.surfaces[surfaceAt] };
      const attached = rules.selectionEnquiry(explorer, choice, explorer.formats[choice.surface.id]);
      const link = band.locator(".fb-actions > a");
      await expect(link).toHaveText(words("el").ds.requestSamples);
      await link.click();
      await expect.poll(() => site.path(page.url())).toBe(`${key}#enquiry`);
      if (site.isOracle) {
        // The Node site's form: samples chosen, the pair attached as a choice, at the address a saved selection has.
        await expect(page.locator('#enquiry input[name="type"][value="samples"]')).toBeChecked();
        await expect(page.locator("#enquiry .ad-chip--context").filter({ hasText: attached.label })).toHaveCount(1);
        const items = await page.locator('#enquiry input[name="item"]').evaluateAll((inputs) => inputs.map((input) => JSON.parse(input.value)));
        expect(items).toContainEqual({ kind: "choice", href: attached.href });
      } else {
        expect(await page.evaluate(() => window.__afdPrefills)).toEqual([{ type: "samples", context: [attached], focus: true }]);
      }
    });
  }

  test("a pair struck through is never attached to the samples request (theme only)", async ({ page, site }) => {
    test.skip(site.isOracle, "no record has a surface that offers none of its colours, so the Node site cannot be brought there");
    // The reference page with its second surface offering none of the colours: choosing it keeps the colour, struck.
    await page.route(/\/collections\/ceramica-sant-agostino-lunaris\/$/u, async (route) => {
      const response = await route.fetch();
      const html = (await response.text()).replace(/(<script type="application\/json" id="afoideli-islands">)([\s\S]*?)(<\/script>)/u, (all, open, json, close) => {
        const islands = JSON.parse(json);
        for (const option of islands.TileColours[0].slabs.kry) option.status = "unavailable";
        return `${open}${JSON.stringify(islands).replace(/[<>&]/gu, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)}${close}`;
      });
      await route.fulfill({ response, body: html });
    });
    await page.setViewportSize(WIDE);
    await open(page, site, "/collections/ceramica-sant-agostino-lunaris");
    await page.evaluate(() => {
      window.__afdPrefills = [];
      window.AFD.enquiry = { prefill: (request) => window.__afdPrefills.push(JSON.parse(JSON.stringify(request))) };
    });
    const band = page.locator("main .fb-tile-colours");
    await band.locator(".fb-tile-colours__detail [role=radio]").nth(1).click();
    await expect(band.locator(".fb-tile-slabs--choose [role=radio].ad-swatch--unavailable")).toHaveCount(4);
    await expect(band.locator(".fb-tile-slabs--choose [role=radio]").first()).toHaveAttribute("aria-checked", "true");
    await band.locator(".fb-actions > a").click();
    expect(await page.evaluate(() => window.__afdPrefills)).toEqual([{ type: "samples", context: [], focus: true }]);
  });

  test("Tab goes from the chosen slab to the chosen surface, then to the samples request and the save button", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    await open(page, site, "/collections/florim-araldica");
    const band = page.locator("main .fb-tile-colours");
    const slabs = band.locator(".fb-tile-slabs--choose [role=radio]");
    const surfaces = band.locator(".fb-tile-colours__detail [role=radio]");
    // The second surface, then its last colour offered: one tab stop in each group, on the choice.
    await surfaces.nth(1).click();
    await band.locator(".fb-tile-slabs--choose [role=radio]:not(.ad-swatch--unavailable)").last().click();
    const chosen = band.locator('.fb-tile-slabs--choose [role=radio][aria-checked="true"]');
    await expect(band.locator('.fb-tile-slabs--choose [role=radio][tabindex="0"]')).toHaveCount(1);
    await expect(chosen).toHaveAttribute("tabindex", "0");
    await page.keyboard.press("Tab");
    await expect(surfaces.nth(1)).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(band.locator(".fb-actions > a")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(band.locator(".fb-actions > button")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(chosen).toBeFocused();
    expect(await slabs.count()).toBeGreaterThan(1);
  });

  test("without the enquiry form's script, «Ζητήστε δείγματα» is a plain link to the form", async ({ page, site }) => {
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize(WIDE);
    await open(page, site, "/collections/ceramica-sant-agostino-lunaris");
    if (!site.isOracle) await page.evaluate(() => delete window.AFD.enquiry);
    await page.locator("main .fb-tile-colours .fb-actions > a").click();
    await expect.poll(() => site.path(page.url())).toBe("/collections/ceramica-sant-agostino-lunaris#enquiry");
    expect(errors).toEqual([]);
  });
});
