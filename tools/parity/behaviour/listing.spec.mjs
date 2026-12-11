// The listings (components/ui/FilterBar), adapted from the site's tests/e2e/filter-bar.spec.ts and its behaviour tests
// (tests/behaviour/filter-bar.test.tsx, filter-bar-groups.test.tsx, popover-group.test.tsx), on listings of the pack
// that differ in kind: collection cards with many facets (/categories/tiles), model cards with one facet
// (/categories/accessories), one item (/categories/tiles/bricklane), A–Z that moves cards (/collections,
// /categories/furniture), a selection that leaves nothing (/categories/tiles/concrete), grouped listings with and
// without a page index (/categories/sanitary, /categories/sanitary/washbasins) and the largest (/categories/taps).
// Wide (1440) the facets stand in the toolbar, each with its popover, one open at a time; on a phone (390) «Φίλτρα»
// opens the sheet, a modal dialog over the same state. What each count and option should be is worked out here from
// the pack's own props, independently of the theme's scripts: OR inside a facet, AND across facets.
import fs from "node:fs";
import zlib from "node:zlib";
import { expect, test, words } from "./fixtures.mjs";

const DATA = new URL("../../../theme/afoideli/data/", import.meta.url);
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

/** The FilterBar props of a pack page: the record's island, as the theme prints it. */
const records = new Map();
function listingOf(lang, key) {
  const id = `${lang}${key}`;
  if (!records.has(id)) {
    const index = fs.readFileSync(new URL(`pages-${lang}.idx.php`, DATA), "utf8");
    const entry = [...index.matchAll(/^'((?:[^'\\]|\\.)*)' => \[(\d+), (\d+)\],$/gmu)].find((match) => match[1].replace(/\\(['\\])/gu, "$1") === key);
    const pack = fs.readFileSync(new URL(`pages-${lang}.pack`, DATA));
    const record = JSON.parse(zlib.inflateRawSync(pack.subarray(Number(entry[2]), Number(entry[2]) + Number(entry[3]))).toString("utf8"));
    records.set(id, record.islands.FilterBar[0]);
  }
  return records.get(id);
}

// The rules, written out: an item is left when it holds a ticked option of every facet that has one.
const holds = (item, facetId, ticked) => (item.values[facetId] ?? []).some((value) => ticked.includes(value));
const left = (items, selection, skip) => items.filter((item) => Object.entries(selection).every(([facetId, ticked]) => facetId === skip || ticked.length === 0 || holds(item, facetId, ticked)));
const countOf = (items, selection, facetId, optionId) => left(items, selection, facetId).filter((item) => holds(item, facetId, [optionId])).length;
function offered(listing) {
  return listing.facets.filter((facet) => {
    const ids = new Set(facet.options.map((option) => option.id));
    return new Set(listing.items.flatMap((item) => item.values[facet.id] ?? []).filter((value) => ids.has(value))).size >= 2;
  });
}

/** Opens a listing and waits until its filters work: React hydrated, or listing.js has bound it. */
async function openListing(page, site, sitePath) {
  await site.stubPictures(page.context());
  await site.open(page, sitePath);
  if (site.isOracle) {
    await page.waitForFunction(() => {
      const bar = document.querySelector(".ad-filterbar");
      return bar !== null && Object.keys(bar).some((key) => key.startsWith("__reactProps"));
    });
  } else await page.waitForFunction(() => window.AFD !== undefined && window.AFD.listing !== undefined && window.AFD.listing.ready === true);
}

/** Collects the page's script errors; the theme's must be none. */
function watchErrors(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return errors;
}

const facetButton = (page, label) => page.locator(".ad-filterbar__facets").getByRole("button", { name: label, exact: true });
async function popoverOf(page, button) {
  return page.locator(`[id="${await button.getAttribute("aria-controls")}"]`);
}
const box = (scope, optionId) => scope.locator(`input[type="checkbox"][value="${optionId}"]`);
const resultCount = (page) => page.locator(".ad-listhead > .ad-resultcount");
const gridCards = (page) => page.locator(".ad-filterbar ~ .ad-grid > *");
const shownCards = (page) => page.locator(".ad-filterbar ~ .ad-grid > :not([hidden])");
const cardNames = (scope) => scope.evaluateAll((cards) => cards.map((card) => card.querySelector(".ad-card__name")?.textContent ?? ""));

/** Ticks or unticks options in a facet's popover as a visitor does: opens it, clicks each, then «Εμφάνιση» closes it. */
async function inPopover(page, label, optionIds, show) {
  const button = facetButton(page, label);
  await button.click();
  const popover = await popoverOf(page, button);
  for (const optionId of optionIds) await box(popover, optionId).click();
  await popover.getByRole("button", { name: new RegExp(`^${show} \\(\\d+\\)$`, "u") }).click();
  await expect(popover).toBeHidden();
}

/** Expects the page to hold what the selection leaves: the count, the cards shown, each option's count and state. */
async function expectSelection(page, listing, selection, lang) {
  const items = listing.items;
  const kept = left(items, selection);
  const unit = kept.length === 1 ? listing.countUnit.one : listing.countUnit.other;
  await expect(resultCount(page)).toHaveText(`${kept.length} ${unit}`);
  await expect(shownCards(page)).toHaveCount(kept.length);
  for (const facet of offered(listing)) {
    const ticked = selection[facet.id] ?? [];
    await expect(facetButton(page, facet.label).locator(".ad-filterbtn__n")).toHaveText(ticked.length > 0 ? String(ticked.length) : "");
    const popover = await popoverOf(page, facetButton(page, facet.label));
    const states = await popover.locator(".ad-check").evaluateAll((labels) =>
      labels.map((label) => ({ id: label.querySelector("input").value, checked: label.querySelector("input").checked, disabled: label.querySelector("input").disabled, n: label.querySelector(".ad-check__n").textContent })),
    );
    const wanted = facet.options.map((option) => {
      const n = countOf(items, selection, facet.id, option.id);
      const checked = ticked.includes(option.id);
      return { id: option.id, checked, disabled: n === 0 && !checked, n: String(n) };
    });
    expect(states, `${lang}: ${facet.id}'s options`).toEqual(wanted);
  }
  const chips = offered(listing).flatMap((facet) => facet.options.filter((option) => (selection[facet.id] ?? []).includes(option.id)).map((option) => option.label));
  await expect(page.locator(".ad-chiprow > .ad-chip")).toHaveText(chips);
}

test.describe("the facets' popovers (wide)", () => {
  for (const [lang, prefix] of [
    ["el", ""],
    ["en", "/en"],
  ]) {
    test(`${lang}: one opens at a time and closes from its button, Escape, a click outside and «${words(lang).ds.show}»`, async ({ page, site }) => {
      const errors = watchErrors(page);
      const listing = listingOf(lang, "/categories/tiles");
      const [brand, look] = offered(listing);
      const { ds } = words(lang);
      await page.setViewportSize(WIDE);
      await openListing(page, site, `${prefix}/categories/tiles`);
      for (const facet of offered(listing)) {
        const button = facetButton(page, facet.label);
        await expect(button).toHaveAttribute("aria-expanded", "false");
        await expect(await popoverOf(page, button)).toBeHidden();
      }
      const brandButton = facetButton(page, brand.label);
      const lookButton = facetButton(page, look.label);
      const brandPopover = await popoverOf(page, brandButton);
      const lookPopover = await popoverOf(page, lookButton);
      await expect(brandPopover).toHaveAttribute("role", "group");
      await expect(brandPopover).toHaveAttribute("aria-label", brand.label);

      // One at a time: opening Όψη closes Brand; its own button closes it.
      await brandButton.click();
      await expect(brandButton).toHaveAttribute("aria-expanded", "true");
      await expect(brandPopover).toBeVisible();
      await lookButton.click();
      await expect(lookPopover).toBeVisible();
      await expect(brandPopover).toBeHidden();
      await expect(brandButton).toHaveAttribute("aria-expanded", "false");
      await expect(lookButton).toBeFocused();
      await lookButton.click();
      await expect(lookPopover).toBeHidden();
      await expect(lookButton).toHaveAttribute("aria-expanded", "false");

      // Escape closes it and returns focus to its button.
      await brandButton.click();
      await box(brandPopover, brand.options[0].id).click();
      await expect(box(brandPopover, brand.options[0].id)).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(brandPopover).toBeHidden();
      await expect(brandButton).toBeFocused();

      // A click outside on the page's text closes it, and focus goes back to the button.
      await brandButton.click();
      await box(brandPopover, brand.options[0].id).click();
      await page.locator("main h1").click();
      await expect(brandPopover).toBeHidden();
      await expect(brandButton).toBeFocused();

      // A click outside on another control closes it, and that control keeps focus.
      await brandButton.click();
      const save = shownCards(page).first().locator("button.ad-savebtn");
      await save.click();
      await expect(brandPopover).toBeHidden();
      await expect(save).toBeFocused();

      // «Εμφάνιση (n)» closes it, focus back on its button.
      await brandButton.click();
      await brandPopover.getByRole("button", { name: new RegExp(`^${ds.show} \\(\\d+\\)$`, "u") }).click();
      await expect(brandPopover).toBeHidden();
      await expect(brandButton).toBeFocused();
      if (!site.isOracle) expect(errors).toEqual([]);
    });
  }
});

test.describe("filtering (wide)", () => {
  test("OR inside a facet, AND across facets; each option's count; an option that would leave nothing disabled but kept", async ({ page, site }) => {
    const errors = watchErrors(page);
    const lang = "el";
    const listing = listingOf(lang, "/categories/tiles");
    const { ds } = words(lang);
    const [brand, , app] = offered(listing);
    await page.setViewportSize(WIDE);
    await openListing(page, site, "/categories/tiles");
    await expectSelection(page, listing, {}, lang);
    await inPopover(page, brand.label, ["florim", "kronos"], ds.show);
    await expectSelection(page, listing, { brand: ["florim", "kronos"] }, lang);
    await inPopover(page, app.label, ["pool"], ds.show);
    const selection = { brand: ["florim", "kronos"], app: ["pool"] };
    await expectSelection(page, listing, selection, lang);
    // Some option is now worth nothing: disabled, still listed, with its 0.
    const disabled = offered(listing).flatMap((facet) => facet.options.filter((option) => countOf(listing.items, selection, facet.id, option.id) === 0 && !(selection[facet.id] ?? []).includes(option.id)).map((option) => [facet, option]));
    expect(disabled.length).toBeGreaterThan(0);
    const [facet, option] = disabled[0];
    const button = facetButton(page, facet.label);
    await button.click();
    const popover = await popoverOf(page, button);
    await expect(box(popover, option.id)).toBeDisabled();
    await expect(box(popover, option.id)).toBeVisible();
    await expect(popover.locator(".ad-check").filter({ has: page.locator(`input[value="${option.id}"]`) }).locator(".ad-check__n")).toHaveText("0");
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
    // The cards the filters leave out carry hidden.
    const hidden = await gridCards(page).evaluateAll((cards) => cards.filter((card) => card.hasAttribute("hidden")).length);
    expect(hidden).toBe(listing.items.length - left(listing.items, selection).length);
    if (!site.isOracle) expect(errors).toEqual([]);
  });

  test("«Επαναφορά» clears its own facet only, and focus stays on it", async ({ page, site }) => {
    const errors = watchErrors(page);
    const lang = "el";
    const listing = listingOf(lang, "/categories/tiles");
    const { ds } = words(lang);
    const [brand, , app] = offered(listing);
    await page.setViewportSize(WIDE);
    await openListing(page, site, "/categories/tiles");
    await inPopover(page, app.label, ["outdoor", "pool"], ds.show);
    await inPopover(page, brand.label, ["kronos"], ds.show);
    const button = facetButton(page, app.label);
    await button.click();
    const reset = (await popoverOf(page, button)).getByRole("button", { name: ds.reset, exact: true });
    await reset.click();
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await expect(reset).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
    await expectSelection(page, listing, { brand: ["kronos"] }, lang);
    if (!site.isOracle) expect(errors).toEqual([]);
  });

  for (const [lang, prefix] of [
    ["el", ""],
    ["en", "/en"],
  ]) {
    test(`${lang}: each chip removes its filter and «${words(lang).ds.clearAll}» all of them; focus goes to the count`, async ({ page, site }) => {
      const errors = watchErrors(page);
      const listing = listingOf(lang, "/categories/tiles");
      const { ds } = words(lang);
      const [brand, , app] = offered(listing);
      const label = (facet, id) => facet.options.find((option) => option.id === id).label;
      await page.setViewportSize(WIDE);
      await openListing(page, site, `${prefix}/categories/tiles`);
      const count = resultCount(page);
      const clear = page.locator(".ad-listhead > button.ad-clear");
      await expect(count).toHaveAttribute("role", "status");
      await expect(count).toHaveAttribute("aria-live", "polite");
      await expect(count).not.toHaveAttribute("tabindex", /./u);
      await expect(clear).toBeHidden();
      await inPopover(page, brand.label, ["kronos"], ds.show);
      await inPopover(page, app.label, ["outdoor"], ds.show);
      await expect(clear).toBeVisible();
      const chip = page.getByRole("button", { name: `${ds.removeFilter}: ${label(brand, "kronos")}`, exact: true });
      await expect(chip).toHaveText(label(brand, "kronos"));
      await chip.click();
      await expect(count).toBeFocused();
      await expect(count).toHaveAttribute("tabindex", "-1");
      await expectSelection(page, listing, { app: ["outdoor"] }, lang);
      await inPopover(page, brand.label, ["florim"], ds.show);
      await clear.click();
      await expect(count).toBeFocused();
      await expect(clear).toBeHidden();
      await expectSelection(page, listing, {}, lang);
      if (!site.isOracle) expect(errors).toEqual([]);
    });

    test(`${lang}: the count names its unit, in the singular for one`, async ({ page, site }) => {
      const listing = listingOf(lang, "/categories/tiles");
      const { ds } = words(lang);
      const [brand] = offered(listing);
      await page.setViewportSize(WIDE);
      await openListing(page, site, `${prefix}/categories/tiles`);
      await expect(resultCount(page)).toHaveText(`${listing.items.length} ${listing.countUnit.other}`);
      await inPopover(page, brand.label, ["provenza"], ds.show);
      await expect(resultCount(page)).toHaveText(`1 ${listing.countUnit.one}`);
      await expect(shownCards(page)).toHaveCount(1);
    });
  }
});

test.describe("the sort", () => {
  for (const [lang, key] of [
    ["el", "/collections"],
    ["en", "/collections"],
    ["el", "/categories/furniture"],
  ]) {
    test(`${lang} ${key}: A–Z moves the cards, «Προτεινόμενα» puts them back, and their save buttons still work`, async ({ page, site }) => {
      const errors = watchErrors(page);
      const listing = listingOf(lang, key);
      const { ds } = words(lang);
      const sitePath = lang === "en" ? `/en${key}` : key;
      await page.setViewportSize(WIDE);
      await openListing(page, site, sitePath);
      const sort = page.getByRole("combobox", { name: ds.sort, exact: true });
      await expect(sort.locator("option")).toHaveText([`${ds.sort}: ${ds.sortRec}`, `${ds.sort}: ${ds.sortAZ}`]);
      const names = listing.items.map((item) => item.name);
      expect(await cardNames(gridCards(page))).toEqual(names);
      // A–Z by the page language's collator, equal names in the listing's order.
      const az = await page.evaluate(
        ([list, language]) => {
          const collator = new Intl.Collator(language, { sensitivity: "base" });
          return [...list].sort((a, b) => collator.compare(a, b));
        },
        [names, lang],
      );
      expect(az).not.toEqual(names);
      const firstCard = await gridCards(page).first().evaluateHandle((card) => card);
      await sort.selectOption("az");
      await expect.poll(() => cardNames(gridCards(page))).toEqual(az);
      // The cards are the page's own elements, moved: the first one is still in the page.
      expect(await firstCard.evaluate((card) => card.isConnected)).toBe(true);
      const save = gridCards(page).first().locator("button.ad-savebtn");
      await expect(save).toHaveAttribute("aria-pressed", "false");
      await save.click();
      await expect(save).toHaveAttribute("aria-pressed", "true");
      await save.click();
      await expect(save).toHaveAttribute("aria-pressed", "false");
      await sort.selectOption("rec");
      await expect.poll(() => cardNames(gridCards(page))).toEqual(names);
      if (!site.isOracle) expect(errors).toEqual([]);
    });
  }

  test("A–Z sorts the cards the filters hide too, and keeps them hidden", async ({ page, site }) => {
    const lang = "el";
    const listing = listingOf(lang, "/collections");
    const { ds } = words(lang);
    const [brand] = offered(listing);
    await page.setViewportSize(WIDE);
    await openListing(page, site, "/collections");
    await inPopover(page, brand.label, ["kronos"], ds.show);
    await page.getByRole("combobox", { name: ds.sort, exact: true }).selectOption("az");
    const kept = left(listing.items, { brand: ["kronos"] }).map((item) => item.name);
    const azKept = await page.evaluate((list) => {
      const collator = new Intl.Collator("el", { sensitivity: "base" });
      return [...list].sort((a, b) => collator.compare(a, b));
    }, kept);
    await expect.poll(() => cardNames(shownCards(page))).toEqual(azKept);
    await expect(gridCards(page)).toHaveCount(listing.items.length);
  });
});

test.describe("the empty state", () => {
  for (const [lang, prefix] of [
    ["el", ""],
    ["en", "/en"],
  ]) {
    test(`${lang}: a selection that leaves nothing shows it, with its clear button and the showroom visit`, async ({ page, site }) => {
      const errors = watchErrors(page);
      const listing = listingOf(lang, "/categories/tiles/concrete");
      const { ds } = words(lang);
      const [brand, app] = offered(listing);
      await page.setViewportSize(WIDE);
      await openListing(page, site, `${prefix}/categories/tiles/concrete`);
      const empty = page.locator(".ad-empty");
      await expect(empty).toBeHidden();
      // Ticking never leaves nothing; unticking can: Florim or Kronos, for pools, then Kronos goes.
      await inPopover(page, brand.label, ["florim", "kronos"], ds.show);
      await inPopover(page, app.label, ["pool"], ds.show);
      await inPopover(page, brand.label, ["kronos"], ds.show);
      await expectSelection(page, listing, { brand: ["florim"], app: ["pool"] }, lang);
      await expect(empty).toBeVisible();
      await expect(empty.getByRole("heading", { level: 3 })).toHaveText(listing.emptyTitle);
      await expect(empty.getByRole("link", { name: ds.visit })).toHaveAttribute("href", new RegExp(`${listing.visitHref}/?$`, "u"));
      await expect(gridCards(page)).toHaveCount(listing.items.length);
      await expect(shownCards(page)).toHaveCount(0);
      await empty.getByRole("button", { name: ds.clearAll, exact: true }).click();
      await expect(resultCount(page)).toBeFocused();
      await expect(empty).toBeHidden();
      await expectSelection(page, listing, {}, lang);
      if (!site.isOracle) expect(errors).toEqual([]);
    });
  }
});

test.describe("the filter sheet (phone)", () => {
  for (const [lang, prefix] of [
    ["el", ""],
    ["en", "/en"],
  ]) {
    test(`${lang}: «${words(lang).ds.filters}» opens a modal sheet over the same state; «${words(lang).ds.show}», Escape and the scrim close it`, async ({ page, site }) => {
      const errors = watchErrors(page);
      const listing = listingOf(lang, "/categories/tiles");
      const { ds } = words(lang);
      const [brand, look] = offered(listing);
      await page.setViewportSize(PHONE);
      await openListing(page, site, `${prefix}/categories/tiles`);
      const opener = page.getByRole("button", { name: ds.filters, exact: true });
      await expect(opener).toBeVisible();
      await expect(page.locator(".ad-filterbar__facets")).toBeHidden();
      await opener.click();
      const sheet = page.getByRole("dialog", { name: ds.filters, exact: true });
      await expect(sheet).toBeVisible();
      await expect(sheet).toHaveAttribute("aria-modal", "true");
      await expect(sheet.locator(".ad-drawer__head .ad-iconbtn")).toBeFocused();
      await expect(page.locator("header.header")).toHaveAttribute("inert", "");
      expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("hidden");

      // The accordion: the first facet open, the others closed; each opens and closes.
      const accordionButtons = sheet.locator(".ad-accordion__btn");
      await expect(accordionButtons).toHaveCount(offered(listing).length);
      await expect(accordionButtons.nth(0)).toHaveAttribute("aria-expanded", "true");
      await expect(accordionButtons.nth(1)).toHaveAttribute("aria-expanded", "false");
      const lookPanel = page.locator(`[id="${await accordionButtons.nth(1).getAttribute("aria-controls")}"]`);
      await expect(lookPanel).toBeHidden();
      await accordionButtons.nth(1).click();
      await expect(accordionButtons.nth(1)).toHaveAttribute("aria-expanded", "true");
      await expect(lookPanel).toBeVisible();

      // Ticking in the sheet ticks in the popover too: one state.
      await box(sheet, "florim").click();
      await box(lookPanel, look.options.find((option) => countOf(listing.items, { brand: ["florim"] }, look.id, option.id) > 0).id).click();
      // The popovers are not displayed on a phone; their boxes follow the same state.
      await expect(box(page.locator(`.ad-popover[aria-label="${brand.label}"]`), "florim")).toBeChecked();
      await expect(accordionButtons.nth(0).locator(".ad-accordion__val")).toHaveText(brand.options.find((option) => option.id === "florim").label);
      await expect(opener.locator(".ad-filterbtn__n")).toHaveText("2");
      // Tab stays inside.
      for (let step = 0; step < 6; step += 1) {
        await page.keyboard.press("Tab");
        expect(await sheet.evaluate((element) => element.contains(document.activeElement))).toBe(true);
      }
      await sheet.getByRole("button", { name: new RegExp(`^${ds.show} \\(\\d+\\)$`, "u") }).click();
      await expect(sheet).toBeHidden();
      await expect(opener).toBeFocused();
      await expect(page.locator("header.header")).not.toHaveAttribute("inert", /.*/u);

      // Escape closes it, and the scrim.
      await opener.click();
      await expect(sheet).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(sheet).toBeHidden();
      await expect(opener).toBeFocused();
      await opener.click();
      await sheet.locator(".ad-drawer__scrim").click({ position: { x: 20, y: 20 } });
      await expect(sheet).toBeHidden();
      await expect(opener).toBeFocused();

      // Its own «Καθαρισμός φίλτρων» clears everything, stays where it is and keeps focus.
      await opener.click();
      const clear = sheet.locator(".ad-drawer__foot").getByRole("button", { name: ds.clearAll, exact: true });
      await clear.click();
      await expect(clear).toBeFocused();
      await expect(sheet).toBeVisible();
      await expect(opener.locator(".ad-filterbtn__n")).toHaveText("");
      await expect(box(sheet, "florim")).not.toBeChecked();
      await expect(resultCount(page)).toHaveText(`${listing.items.length} ${listing.countUnit.other}`);
      if (!site.isOracle) expect(errors).toEqual([]);
    });
  }

  test("a sheet still open when the page grows to the wide layout stays modal, and closes onto the first facet", async ({ page, site }) => {
    const errors = watchErrors(page);
    const { ds } = words("el");
    await page.setViewportSize({ width: 900, height: 900 });
    await openListing(page, site, "/categories/tiles");
    const inertAtRest = await page.locator("[inert]").count();
    const opener = page.getByRole("button", { name: ds.filters, exact: true });
    await opener.click();
    const sheet = page.getByRole("dialog", { name: ds.filters, exact: true });
    await expect(sheet).toBeVisible();
    await page.setViewportSize(WIDE);
    await expect(opener).toBeHidden();
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute("aria-modal", "true");
    expect(await page.locator("[inert]").count()).toBeGreaterThan(inertAtRest);
    await page.keyboard.press("Escape");
    await expect(sheet).toBeHidden();
    await expect(page.locator("[inert]")).toHaveCount(inertAtRest);
    await expect(page.locator(".ad-filterbar__facets .ad-filterbtn").first()).toBeFocused();
    if (!site.isOracle) expect(errors).toEqual([]);
  });
});

test.describe("from the keyboard (wide)", () => {
  test("Tab passes «Φίλτρα» by; Enter opens a facet, Tab reaches its first option, Space ticks, Escape closes", async ({ page, site }) => {
    const errors = watchErrors(page);
    const lang = "el";
    const listing = listingOf(lang, "/categories/tiles");
    const [brand] = offered(listing);
    await page.setViewportSize(WIDE);
    await openListing(page, site, "/categories/tiles");
    const first = facetButton(page, brand.label);
    await first.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(page.locator(".ad-filterbar__sheetbtn")).not.toBeFocused();
    await expect(first).not.toBeFocused();
    await page.keyboard.press("Tab");
    await expect(first).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(first).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    const popover = await popoverOf(page, first);
    await expect(box(popover, brand.options[0].id)).toBeFocused();
    await page.keyboard.press("Space");
    await expect(box(popover, brand.options[0].id)).toBeChecked();
    await expect(resultCount(page)).toHaveText(`${left(listing.items, { brand: [brand.options[0].id] }).length} ${listing.countUnit.other}`);
    await page.keyboard.press("Escape");
    await expect(first).toHaveAttribute("aria-expanded", "false");
    await expect(first).toBeFocused();
    if (!site.isOracle) expect(errors).toEqual([]);
  });
});

test.describe("listings with few facets", () => {
  test("one facet offered (model cards) and one item: the toolbar holds what is offered", async ({ page, site }) => {
    const errors = watchErrors(page);
    const { ds } = words("el");
    await page.setViewportSize(WIDE);
    for (const key of ["/categories/accessories", "/categories/tiles/bricklane"]) {
      const listing = listingOf("el", key);
      const facets = offered(listing);
      await openListing(page, site, key);
      await expect(page.locator(".ad-filterbar__facets > .ad-filter")).toHaveCount(facets.length);
      await expect(page.locator(".ad-filterbar__facets .ad-filterbtn")).toHaveText(facets.map((facet) => facet.label));
      await expect(resultCount(page)).toHaveText(`${listing.items.length} ${listing.items.length === 1 ? listing.countUnit.one : listing.countUnit.other}`);
      const [facet] = facets;
      const option = facet.options.find((candidate) => countOf(listing.items, {}, facet.id, candidate.id) > 0);
      await inPopover(page, facet.label, [option.id], ds.show);
      await expectSelection(page, listing, { [facet.id]: [option.id] }, "el");
    }
    if (!site.isOracle) expect(errors).toEqual([]);
  });
});

/** A grouped listing's sections as the visitor sees them: id, shown or hidden, count, cards shown, «Εμφάνιση όλων». */
function groupsNow(page) {
  return page.locator(".site-groups > .site-group").evaluateAll((sections) =>
    sections.map((section) => {
      const more = section.querySelector(":scope > .site-group__more");
      return {
        id: section.id,
        hidden: section.hidden,
        count: section.querySelector(".ad-resultcount").textContent,
        shown: Array.from(section.querySelector(".ad-grid").children).filter((card) => !card.hidden).length,
        more: more === null ? null : `${more.textContent} ${more.getAttribute("aria-expanded")}`,
      };
    }),
  );
}
const navNow = (page) => page.locator("nav.ad-pagenav a").evaluateAll((links) => links.map((link) => link.getAttribute("href")));

test.describe("grouped listings", () => {
  test("sections with their counts and first eight cards, «Εμφάνιση όλων», and a page index of the groups showing", async ({ page, site }) => {
    const errors = watchErrors(page);
    const lang = "el";
    const listing = listingOf(lang, "/categories/sanitary");
    const { ds } = words(lang);
    const showAll = (count) => words(lang).tpl.swatchGroup.showAll.replace("{count}", String(count));
    const [brand, func] = offered(listing);
    await page.setViewportSize(WIDE);
    await openListing(page, site, "/categories/sanitary");
    const unit = (n) => `${n} ${n === 1 ? listing.countUnit.one : listing.countUnit.other}`;
    const groupIds = [...new Set(listing.items.map((item) => item.group.id))];
    const sizes = groupIds.map((id) => listing.items.filter((item) => item.group.id === id).length);
    // The grids are marked ready once the page runs, and a group of products shows its first eight.
    await expect(page.locator(".site-groups .ad-grid[data-ready]")).toHaveCount(groupIds.length);
    expect(await groupsNow(page)).toEqual(groupIds.map((id, index) => ({ id, hidden: false, count: unit(sizes[index]), shown: Math.min(8, sizes[index]), more: sizes[index] > 8 ? `${showAll(sizes[index])} false` : null })));
    expect(await navNow(page)).toEqual(groupIds.map((id) => `#${id}`));
    await expect(page.getByRole("navigation", { name: words(lang).tpl.pageNav.label })).toBeVisible();

    // «Εμφάνιση όλων» shows the rest, and keeps focus.
    const more = page.locator(`[id="${groupIds[0]}"] > .site-group__more`);
    await more.click();
    await expect(more).toHaveAttribute("aria-expanded", "true");
    await expect(more).toBeFocused();
    expect((await groupsNow(page))[0].shown).toBe(sizes[0]);

    // A brand that leaves one group empty: its section and its link go; a group left with eight loses its button.
    await inPopover(page, brand.label, ["ceramica-cielo"], ds.show);
    const kept = (selection) => groupIds.map((id) => left(listing.items, selection).filter((item) => item.group.id === id).length);
    let counts = kept({ brand: ["ceramica-cielo"] });
    expect(counts).toEqual([24, 8, 2, 0]);
    expect(await groupsNow(page)).toEqual([
      { id: groupIds[0], hidden: false, count: unit(24), shown: 24, more: `${showAll(24)} true` },
      { id: groupIds[1], hidden: false, count: unit(8), shown: 8, more: null },
      { id: groupIds[2], hidden: false, count: unit(2), shown: 2, more: null },
      { id: groupIds[3], hidden: true, count: unit(0), shown: 0, more: null },
    ]);
    expect(await navNow(page)).toEqual(groupIds.slice(0, 3).map((id) => `#${id}`));

    // One group left: no page index at all.
    await inPopover(page, func.label, [groupIds[1]], ds.show);
    counts = kept({ brand: ["ceramica-cielo"], function: [groupIds[1]] });
    expect(counts).toEqual([0, 8, 0, 0]);
    await expect(page.locator("nav.ad-pagenav")).toHaveCount(0);

    // Clearing brings every group back, the open one still open, the others at their first eight.
    await page.locator(".ad-listhead > button.ad-clear").click();
    expect(await groupsNow(page)).toEqual(groupIds.map((id, index) => ({ id, hidden: false, count: unit(sizes[index]), shown: index === 0 ? sizes[0] : Math.min(8, sizes[index]), more: sizes[index] > 8 ? `${showAll(sizes[index])} ${index === 0}` : null })));
    expect(await navNow(page)).toEqual(groupIds.map((id) => `#${id}`));
    if (!site.isOracle) expect(errors).toEqual([]);
  });

  test("A–Z orders the groups by their first card and the cards inside each, and «Προτεινόμενα» puts them back", async ({ page, site }) => {
    const errors = watchErrors(page);
    const lang = "el";
    const listing = listingOf(lang, "/categories/sanitary");
    const { ds } = words(lang);
    await page.setViewportSize(WIDE);
    await openListing(page, site, "/categories/sanitary");
    const groupIds = [...new Set(listing.items.map((item) => item.group.id))];
    const sorted = await page.evaluate((list) => {
      const collator = new Intl.Collator("el", { sensitivity: "base" });
      return [...list].sort((a, b) => collator.compare(a.name, b.name));
    }, listing.items);
    const azGroups = [...new Set(sorted.map((item) => item.group.id))];
    expect(azGroups).not.toEqual(groupIds);
    const sectionsNow = () => page.locator(".site-groups > .site-group").evaluateAll((sections) => sections.map((section) => section.id));
    const namesIn = (id) => cardNames(page.locator(`[id="${id}"] .ad-grid > *`));
    await page.getByRole("combobox", { name: ds.sort, exact: true }).selectOption("az");
    await expect.poll(sectionsNow).toEqual(azGroups);
    expect(await navNow(page)).toEqual(azGroups.map((id) => `#${id}`));
    for (const id of azGroups) expect(await namesIn(id)).toEqual(sorted.filter((item) => item.group.id === id).map((item) => item.name));
    // The first eight of the sorted group show.
    const firstGroup = sorted.filter((item) => item.group.id === azGroups[0]).map((item) => item.name);
    expect(await cardNames(page.locator(`[id="${azGroups[0]}"] .ad-grid > :not([hidden])`))).toEqual(firstGroup.slice(0, 8));
    await page.getByRole("combobox", { name: ds.sort, exact: true }).selectOption("rec");
    await expect.poll(sectionsNow).toEqual(groupIds);
    for (const id of groupIds) expect(await namesIn(id)).toEqual(listing.items.filter((item) => item.group.id === id).map((item) => item.name));
    if (!site.isOracle) expect(errors).toEqual([]);
  });

  test("a grouped listing of one group has no page index", async ({ page, site }) => {
    await page.setViewportSize(WIDE);
    await openListing(page, site, "/en/categories/sanitary/washbasins");
    await expect(page.locator("nav.ad-pagenav")).toHaveCount(0);
    await expect(page.locator(".site-groups > .site-group")).toHaveCount(1);
    await expect(page.locator(".site-groups .ad-grid > :not([hidden])")).toHaveCount(8);
  });

  test("the largest listing filters and sorts at once", async ({ page, site }) => {
    const errors = watchErrors(page);
    const lang = "el";
    const listing = listingOf(lang, "/categories/taps");
    const [brand] = offered(listing);
    await page.setViewportSize(WIDE);
    await openListing(page, site, "/categories/taps");
    const button = facetButton(page, brand.label);
    await button.click();
    const popover = await popoverOf(page, button);
    // From the tick to the page drawn from it, the frame after.
    const tickTime = await box(popover, "fantini").evaluate(
      (input) =>
        new Promise((resolve) => {
          const started = performance.now();
          input.click();
          requestAnimationFrame(() => resolve(performance.now() - started));
        }),
    );
    const selection = { brand: ["fantini"] };
    await expect(resultCount(page)).toHaveText(`${left(listing.items, selection).length} ${listing.countUnit.other}`);
    const groupIds = [...new Set(listing.items.map((item) => item.group.id))];
    const shownGroups = groupIds.filter((id) => left(listing.items, selection).some((item) => item.group.id === id));
    expect(await navNow(page)).toEqual(shownGroups.map((id) => `#${id}`));
    const sortTime = await page.locator(".ad-filterbar__sort select").evaluate(
      (select) =>
        new Promise((resolve) => {
          const started = performance.now();
          select.value = "az";
          select.dispatchEvent(new Event("change", { bubbles: true }));
          requestAnimationFrame(() => resolve(performance.now() - started));
        }),
    );
    test.info().annotations.push({ type: "timing", description: `tick ${tickTime.toFixed(0)} ms, sort ${sortTime.toFixed(0)} ms` });
    expect(tickTime).toBeLessThan(500);
    expect(sortTime).toBeLessThan(500);
    if (!site.isOracle) expect(errors).toEqual([]);
  });
});
