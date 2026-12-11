// The shared pieces (parts.js, AFD.parts) as a visitor uses them, on pages of the pack: the swatch group
// (components/ui/Swatch, useRovingRadioGroup): Tab enters at the chosen option, the arrows move and choose, wrapping and
// skipping what cannot be chosen, Home and End, the legend repeating the choice, «Εμφάνιση όλων (n)» and the tab stop
// leaving a chosen option the rest hides again, keys on that button left alone, the unknown and unavailable states; the
// gallery (components/ui/Gallery): thumbnails with aria-current, the counter, previous and next wrapping, ← and → while it
// has focus (a click on the stage gives it focus), the polite announcement; the technical table's disclosure
// (TechDisclosure) on product and collection pages. The groups of the collection pages' colours band are driven by
// collection.js; on the theme this spec drives one through the API (AFD.parts.swatchGroup) where that file is not there,
// as it will.
import { expect, test, words } from "./fixtures.mjs";

const FANTINI = "/products/fantini-nostromo-24028436";
const VESTIGE = "/products/wow-design-vestige-vestige-pixel";
const HIGHLINE = "/products/dave-cabinet-highline";
const ARALDICA = "/collections/florim-araldica";
const ATMOSPHERES = "/collections/florim-atmospheres";
const BUILDTECH = "/collections/florim-buildtech20";
const ITACA = "/collections/ceramica-cielo-itaca";

const sheetGroup = (page, index = 0) => page.locator(".fb-product-options > fieldset.ad-optiongroup").nth(index);
const radiosOf = (group) => group.locator('[role="radio"]');

/**
 * The checked radio's position in a group, and the one holding the tab stop. The theme draws a change once the site's
 * words are there (they load at the visitor's first sign of use): on the theme the state is read once they are.
 */
const stateOf = async (group) => {
  await group.page().evaluate(() => (window.AFD && window.AFD.messages ? window.AFD.messages().catch(() => undefined) : undefined));
  return group.evaluate((fieldset) => {
    const radios = Array.from(fieldset.querySelectorAll('[role="radio"]'));
    return {
      checked: radios.findIndex((radio) => radio.getAttribute("aria-checked") === "true"),
      stop: radios.findIndex((radio) => radio.getAttribute("tabindex") === "0"),
      stops: radios.filter((radio) => radio.getAttribute("tabindex") === "0").length,
      output: fieldset.querySelector(":scope > legend > output")?.textContent ?? null,
    };
  });
};

/** On the theme, drives a group that a family file not in this build would drive, through the API, as it will. */
async function driven(page, site, selector) {
  if (site.isOracle) return;
  await page.evaluate((css) => {
    const fieldset = document.querySelector(css);
    if (fieldset !== null) window.AFD.parts.swatchGroup(fieldset);
  }, selector);
}

// The picture store is out of reach from the test machine: its pictures are answered with a small stub.
test.beforeEach(async ({ context, site }) => {
  await site.stubPictures(context);
});

test.describe("the swatch group", () => {
  test("Tab enters at the chosen option; the arrows move and choose, wrapping over the options shown; Home and End", async ({ page, site }) => {
    await site.open(page, FANTINI);
    const group = sheetGroup(page);
    const radios = radiosOf(group);
    await expect(radios).toHaveCount(11);
    expect(await stateOf(group)).toEqual({ checked: 0, stop: 0, stops: 1, output: "Chrome" });
    await page.locator('.fb-product-action [data-afd="SaveToggle"], .fb-product-action button.ad-btn--secondary').first().focus();
    await page.keyboard.press("Tab");
    await expect(radios.nth(0)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(radios.nth(1)).toBeFocused();
    expect(await stateOf(group)).toEqual({ checked: 1, stop: 1, stops: 1, output: "Matt Black" });
    await page.keyboard.press("ArrowDown");
    await expect(radios.nth(2)).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowLeft");
    await expect(radios.nth(0)).toBeFocused();
    // Wrapping skips the options the rest hides: from the first, the last one shown.
    await page.keyboard.press("ArrowLeft");
    await expect(radios.nth(7)).toBeFocused();
    expect((await stateOf(group)).checked).toBe(7);
    await page.keyboard.press("ArrowRight");
    await expect(radios.nth(0)).toBeFocused();
    await page.keyboard.press("End");
    await expect(radios.nth(7)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(radios.nth(0)).toBeFocused();
    // With Alt the key is left to the browser.
    await page.keyboard.press("Alt+ArrowRight");
    expect((await stateOf(group)).checked).toBe(0);
    // Tab leaves the group: the next stop is «Εμφάνιση όλων».
    await page.keyboard.press("Tab");
    await expect(group.locator(".ad-swatches__more")).toBeFocused();
  });

  test("«Εμφάνιση όλων (n)» shows the rest; a chosen option the rest hides again gives the tab stop to the first", async ({ page, site }) => {
    await site.open(page, FANTINI);
    const group = sheetGroup(page);
    const radios = radiosOf(group);
    const more = group.locator(".ad-swatches__more");
    const rest = group.locator(".ad-swatches__rest");
    await expect(more).toHaveText(words("el").tpl.swatchGroup.showAll.replace("{count}", "11"));
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect(rest).toBeHidden();
    await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expect(rest).not.toHaveAttribute("hidden", /.*/u);
    await expect(radios.nth(9)).toBeVisible();
    await radios.nth(9).click();
    expect(await stateOf(group)).toEqual({ checked: 9, stop: 9, stops: 1, output: "Raw Metal PVD" });
    await page.keyboard.press("ArrowRight");
    await expect(radios.nth(10)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(radios.nth(0)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(radios.nth(10)).toBeFocused();
    // Keys on «Εμφάνιση όλων» do not move the choice.
    await more.focus();
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Home");
    expect((await stateOf(group)).checked).toBe(10);
    await more.click();
    await expect(rest).toBeHidden();
    await expect(more).toHaveAttribute("aria-expanded", "false");
    await expect.poll(() => stateOf(group)).toEqual({ checked: 10, stop: 0, stops: 1, output: "Brushed Stainless Steel" });
    await more.click();
    await expect.poll(() => stateOf(group)).toEqual({ checked: 10, stop: 10, stops: 1, output: "Brushed Stainless Steel" });
  });

  for (const [lang, prefix] of [
    ["el", ""],
    ["en", "/en"],
  ]) {
    test(`${lang}: an unknown option reads its note, is dashed and can be chosen`, async ({ page, site }) => {
      await site.open(page, `${prefix}${HIGHLINE}`);
      const group = sheetGroup(page);
      const unknown = group.locator(".ad-swatch--unknown");
      await expect(unknown).toHaveCount(1);
      await expect(unknown.locator(".ad-swatch__note")).toHaveText(words(lang).ds.onRequest);
      await expect(unknown.locator(".ad-swatch__chip > svg.ad-icon--sm")).toHaveCount(1);
      await unknown.click();
      await expect(unknown).toHaveAttribute("aria-checked", "true");
      await expect(unknown).toHaveAttribute("tabindex", "0");
      await expect(group.locator("legend > output")).toHaveText((await unknown.locator(".ad-swatch__name").evaluate((name) => name.firstChild?.textContent)) ?? "");
    });
  }

  test("an unavailable option is struck through and aria-disabled: a click leaves the choice, the arrows and Home and End skip it", async ({ page, site }) => {
    // The first surface's slabs: available, two unavailable, available, three unavailable.
    await site.open(page, ATMOSPHERES);
    const css = ".fb-tile-slabs fieldset.ad-optiongroup";
    await driven(page, site, css);
    const group = page.locator(css);
    const radios = radiosOf(group);
    await expect(radios).toHaveCount(7);
    for (const index of [1, 2, 4, 5, 6]) {
      await expect(radios.nth(index)).toHaveClass(/ad-swatch--unavailable/u);
      await expect(radios.nth(index)).toHaveAttribute("aria-disabled", "true");
      await expect(radios.nth(index).locator(".ad-swatch__note")).toHaveText(/./u);
    }
    expect(await stateOf(group)).toMatchObject({ checked: 0, stop: 0, stops: 1 });
    // An aria-disabled option still takes the click (the browser does not refuse it): nothing changes.
    await radios.nth(1).click({ force: true });
    expect(await stateOf(group)).toMatchObject({ checked: 0, stop: 0, stops: 1 });
    await radios.nth(0).click();
    await page.keyboard.press("ArrowRight");
    await expect(radios.nth(3)).toBeFocused();
    expect(await stateOf(group)).toMatchObject({ checked: 3, stop: 3, stops: 1 });
    await page.keyboard.press("ArrowRight");
    await expect(radios.nth(0)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(radios.nth(3)).toBeFocused();
    await page.keyboard.press("End");
    await expect(radios.nth(3)).toBeFocused();
    await page.keyboard.press("Home");
    await expect(radios.nth(0)).toBeFocused();
  });

  test("a group whose first options are unavailable chooses the first it can; Home goes there", async ({ page, site }) => {
    await site.open(page, BUILDTECH);
    const css = ".fb-tile-slabs fieldset.ad-optiongroup";
    await driven(page, site, css);
    const group = page.locator(css);
    const radios = radiosOf(group);
    expect(await stateOf(group)).toMatchObject({ checked: 4, stop: 4, stops: 1 });
    await radios.nth(9).click();
    await page.keyboard.press("Home");
    await expect(radios.nth(4)).toBeFocused();
    expect(await stateOf(group)).toMatchObject({ checked: 4, stop: 4, stops: 1 });
    await page.keyboard.press("ArrowLeft");
    await expect(radios.nth(13)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(radios.nth(4)).toBeFocused();
  });

  test("a group of names: unavailable names keep their reason in their name, said once under the group, and cannot be chosen", async ({ page, site }) => {
    await site.open(page, ITACA);
    const css = ".config-group fieldset.ad-optiongroup:has(.ad-optiongroup__note)";
    await driven(page, site, css);
    const group = page.locator(css).first();
    const names = group.locator(".ad-segmented > button[aria-disabled='true']");
    expect(await names.count()).toBeGreaterThan(0);
    const label = await names.first().getAttribute("aria-label");
    const text = await names.first().textContent();
    expect(label?.startsWith(`${text} · `)).toBe(true);
    await expect(group.locator(".ad-optiongroup__note")).toHaveAttribute("aria-hidden", "true");
    await names.first().click({ force: true });
    await expect(names.first()).toHaveAttribute("aria-checked", "false");
    await expect(group.locator(".ad-segmented > [tabindex='0']")).toHaveCount(await group.locator(".ad-segmented > button:not([aria-disabled='true'])").count() > 0 ? 1 : 0);
  });
});

test.describe("the gallery", () => {
  test("thumbnails are buttons with aria-current: a click shows the image and its number, and announces it", async ({ page, site }) => {
    await site.open(page, HIGHLINE);
    const gallery = page.locator(".ad-gallery");
    const thumbs = gallery.locator(".ad-gallery__thumb");
    const live = gallery.locator("p.ad-sr[aria-live='polite']");
    await expect(thumbs).toHaveCount(5);
    await expect(thumbs.nth(0)).toHaveAttribute("aria-current", "true");
    await expect(gallery.locator(".ad-gallery__counter")).toHaveText("1 / 5");
    await expect(live).toHaveText("");
    await thumbs.nth(2).click();
    await expect(thumbs.nth(2)).toHaveAttribute("aria-current", "true");
    await expect(thumbs.nth(0)).toHaveAttribute("aria-current", "false");
    await expect(gallery.locator(".ad-gallery__counter")).toHaveText("3 / 5");
    const label = await thumbs.nth(2).getAttribute("aria-label");
    await expect(live).toHaveText(label ?? "");
    await expect(gallery.locator(".ad-gallery__stage > img")).toHaveAttribute("alt", (label ?? "").replace(/^[^:]+: /u, ""));
    await expect(thumbs.nth(2)).toBeFocused();
    // The image's rows: the first photograph has them, the third none.
    await expect(gallery.locator(".ad-figcaption > .ad-shown")).toHaveCount(0);
    await thumbs.nth(0).click();
    await expect(gallery.locator(".ad-figcaption > .ad-shown li")).toHaveCount(4);
  });

  test("← and → step while it has focus, from a thumbnail or from the gallery a click on the stage focuses; previous and next wrap", async ({ page, site }) => {
    await site.open(page, HIGHLINE);
    const gallery = page.locator(".ad-gallery");
    const counter = gallery.locator(".ad-gallery__counter");
    await gallery.locator(".ad-gallery__stage > img").click();
    await expect(gallery).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await expect(counter).toHaveText("5 / 5");
    await page.keyboard.press("ArrowRight");
    await expect(counter).toHaveText("1 / 5");
    await page.keyboard.press("ArrowRight");
    await expect(counter).toHaveText("2 / 5");
    await page.keyboard.press("Alt+ArrowRight");
    await expect(counter).toHaveText("2 / 5");
    await gallery.locator(".ad-gallery__thumb").nth(3).focus();
    await page.keyboard.press("ArrowRight");
    await expect(counter).toHaveText("3 / 5");
    await expect(gallery.locator(".ad-gallery__thumb").nth(3)).toBeFocused();
    const [previous, next] = [gallery.locator(".ad-gallery__nav > button").nth(0), gallery.locator(".ad-gallery__nav > button").nth(1)];
    await previous.click();
    await previous.click();
    await expect(counter).toHaveText("1 / 5");
    await previous.click();
    await expect(counter).toHaveText("5 / 5");
    await next.click();
    await expect(counter).toHaveText("1 / 5");
    await expect(next).toBeFocused();
  });

  for (const [lang, prefix] of [
    ["el", ""],
    ["en", "/en"],
  ]) {
    test(`${lang}: the announcement names the image moved to, in the page's language`, async ({ page, site }) => {
      await site.open(page, `${prefix}${VESTIGE}`);
      const gallery = page.locator(".ad-gallery");
      const label = words(lang).tpl.gallery.imageLabel;
      await gallery.locator(".ad-gallery__nav > button").nth(1).click();
      const alt = await gallery.locator(".ad-gallery__stage > img").getAttribute("alt");
      await expect(gallery.locator("p.ad-sr[aria-live='polite']")).toHaveText(label.replace("{index}", "2").replace("{total}", "8").replace("{alt}", alt ?? ""));
      await expect(gallery).toHaveAttribute("aria-roledescription", words(lang).tpl.gallery.roleDescription);
    });
  }
});

test.describe("the technical table's disclosure", () => {
  for (const sitePath of [FANTINI, "/en/products/fantini-nostromo-24028436", ARALDICA, "/en/collections/kronos-rocks"]) {
    test(`${sitePath}: closed at first; its button opens and closes it, by click and by key, and keeps focus`, async ({ page, site }) => {
      await site.open(page, sitePath);
      const button = page.locator(".fb-collection-disclosure .ad-accordion__btn");
      await expect(button).toHaveCount(1);
      const panel = page.locator(`[id="${await button.getAttribute("aria-controls")}"]`);
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await expect(panel).toBeHidden();
      await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await expect(panel).toBeVisible();
      await expect(panel.locator("table.ad-table")).toBeVisible();
      await expect(button).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await expect(panel).toBeHidden();
      await page.keyboard.press("Space");
      await expect(panel).toBeVisible();
      await button.click();
      await expect(panel).toBeHidden();
    });
  }
});
