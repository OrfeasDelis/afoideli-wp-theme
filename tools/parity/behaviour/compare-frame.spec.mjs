// Structural comparisons of the frame: the same interaction on the oracle and on the dev server, then the subtree it
// changed, serialised and compared as trees (tree.mjs says what is ignored). Zero differences is the bar.
import { both, expect, MEDIA_BASE as MEDIA, test } from "./fixtures.mjs";
import { differences, snapshot } from "./tree.mjs";

/** Fails with the first differences; records their number on the test for the report. */
function expectSame(shots, label = "") {
  expect(shots.oracle.roots.length, `the oracle drew what is compared${label ? ` (${label})` : ""}`).toBeGreaterThan(0);
  const found = differences(shots.oracle, shots.dev);
  test.info().annotations.push({ type: "differences", description: `${label ? `${label}: ` : ""}${found.length}` });
  expect(found, `${found.length} differences${label ? ` (${label})` : ""}:\n${found.slice(0, 40).join("\n")}`).toEqual([]);
}

/** The header and what FrameNav draws after it while the menu is open. */
const FRAME = ["header", "body > .ad-page > .panel-scrim", "#menu-panel"];

const LANGS = [
  { lang: "el", prefix: "" },
  { lang: "en", prefix: "/en" },
];

/** Waits until the search document has loaded in the page, whichever target serves it. */
async function documentLoaded(page, site, trigger) {
  const loaded = page.waitForResponse((response) => site.isSearchDocument(response.url()));
  await trigger();
  await loaded;
}

/** Types a query into a search field and waits until its picks or its status have followed. */
async function ask(page, field, query) {
  await page.locator(field).fill(query);
  const asking = query.trim().length >= 2;
  const container = page.locator(field).locator("xpath=..");
  if (asking) await expect(container.locator("[role=status]")).not.toHaveText("");
  else await expect(container.locator("[role=listbox]")).toHaveCount(0);
}

for (const { lang, prefix } of LANGS) {
  test(`${lang}: the menu panel open at 1440px`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
      await site.open(page, `${prefix}/categories/tiles/artistic`);
      await page.locator("#menu-toggle").click();
      await expect(page.locator("#menu-panel.open")).toBeVisible();
      return snapshot(page, FRAME);
    });
    expectSame(shots);
  });

  test(`${lang}: the phone navigation open at 390px with an accordion expanded`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        await site.open(page, `${prefix}/categories/tiles/artistic`);
        await page.locator("#menu-toggle").click();
        await expect(page.locator("#menu-panel.open")).toBeVisible();
        await page.locator(".menu-col summary").nth(1).click();
        await expect(page.locator(".menu-col").nth(1)).toHaveAttribute("open", "");
        const first = await snapshot(page, FRAME);
        // And the first one opened and closed again.
        await page.locator(".menu-col summary").first().click();
        await page.locator(".menu-col summary").first().click();
        return { first, second: await snapshot(page, FRAME) };
      },
      { viewport: { width: 390, height: 844 } },
    );
    expectSame({ oracle: shots.oracle.first, dev: shots.dev.first }, "one open");
    expectSame({ oracle: shots.oracle.second, dev: shots.dev.second }, "toggled twice");
  });

  test(`${lang}: the menu panel follows the window from 390px to 1440px and back`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        await site.open(page, `${prefix}/contact`);
        await page.locator("#menu-toggle").click();
        await expect(page.locator("#menu-panel.open")).toBeVisible();
        await page.locator(".menu-col summary").nth(2).click();
        await page.setViewportSize({ width: 1440, height: 900 });
        await expect(page.locator(".menu-col").nth(0)).toHaveAttribute("open", "");
        const wide = await snapshot(page, FRAME);
        await page.setViewportSize({ width: 390, height: 844 });
        await expect(page.locator(".menu-col").nth(0)).not.toHaveAttribute("open", "");
        return { wide, narrow: await snapshot(page, FRAME) };
      },
      { viewport: { width: 390, height: 844 } },
    );
    expectSame({ oracle: shots.oracle.wide, dev: shots.dev.wide }, "at 1440px");
    expectSame({ oracle: shots.oracle.narrow, dev: shots.dev.narrow }, "back at 390px");
  });
}

/** Queries per language: accented and unaccented Greek, capitals, synonyms, codes, a code typed on the Greek keyboard
 * layout, a brand, two words, Latin letters for a Greek word, one letter, and nothing found. */
const QUERIES = {
  el: ["kron", "Kronos", "νιπτήρας", "νιπτηρας", "ΝΙΠΤΗΡΑΣ", "βρυσες", "24028436", "ζοχ564", "5x30", "έπιπλο μπάνιου", "koyzina", "Sant'Agostino", "zqxjw", "k", "  kron  "],
  en: ["kron", "Kronos", "basin", "washbasin", "tiles", "sauna", "wall tiles", "24028436", "ζοχ564", "ΖΟΧ564", "5x30", "νιπτηρας", "Sant'Agostino", "zqxjw", "k"],
};

for (const { lang, prefix } of LANGS) {
  for (const query of QUERIES[lang]) {
    test(`${lang}: the header's search open with ${JSON.stringify(query)}`, async ({ browser, oracleOrigin, devOrigin }) => {
      const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
        await site.open(page, `${prefix}/contact`);
        await documentLoaded(page, site, () => page.locator("button.hbtn--search").click());
        await ask(page, "#header-search", query);
        const typed = await snapshot(page, ["header"]);
        const options = await page.locator(".header-picks [role=option]").count();
        if (options > 1) {
          await page.keyboard.press("ArrowDown");
          await page.keyboard.press("ArrowDown");
        }
        return { typed, moved: await snapshot(page, ["header"]) };
      });
      expectSame({ oracle: shots.oracle.typed, dev: shots.dev.typed }, "typed");
      expectSame({ oracle: shots.oracle.moved, dev: shots.dev.moved }, "after ArrowDown twice");
    });
  }
}

for (const { lang, prefix } of LANGS) {
  for (const query of [QUERIES[lang][0], QUERIES[lang][3], "zqxjw"]) {
    test(`${lang}: the menu's search at 390px with ${JSON.stringify(query)}`, async ({ browser, oracleOrigin, devOrigin }) => {
      const shots = await both(
        browser,
        { oracleOrigin, devOrigin },
        async (page, site) => {
          await site.open(page, `${prefix}/contact`);
          await documentLoaded(page, site, () => page.locator("#menu-toggle").click());
          await ask(page, "#panel-search", query);
          return snapshot(page, FRAME);
        },
        { viewport: { width: 390, height: 844 } },
      );
      expectSame(shots);
    });
  }
}

/** Saves the first `count` cards' items with their toggles. */
async function saveCards(page, count) {
  const toggles = page.locator("main button.ad-savebtn");
  for (let index = 0; index < count; index += 1) {
    await toggles.nth(index).click();
    await expect(toggles.nth(index)).toHaveAttribute("aria-pressed", "true");
  }
}

for (const { lang, prefix } of LANGS) {
  test(`${lang}: the saved list with three items, its drawer open`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
      await site.open(page, `${prefix}/brands/kronos`);
      await saveCards(page, 3);
      const saved = await snapshot(page, ["header", "main button.ad-savebtn", "#list-drawer", ".ad-page > [role=status]:last-child"]);
      await page.locator("header button[aria-haspopup=dialog]").click();
      await expect(page.locator("#list-drawer")).toBeVisible();
      await page.waitForFunction(() => Array.from(document.querySelectorAll("#list-drawer img")).every((image) => image.complete));
      const open = await snapshot(page, ["header", "#list-drawer", "[inert]"]);
      // Remove the middle item: focus moves to the row that takes its place.
      await page.locator("#list-drawer li button").nth(1).click();
      const removed = await snapshot(page, ["#list-drawer"]);
      await page.keyboard.press("Escape");
      await expect(page.locator("#list-drawer")).toBeHidden();
      const closed = await snapshot(page, ["header", "#list-drawer", "[inert]"]);
      return { saved, open, removed, closed, storage: await page.evaluate(() => localStorage.getItem("afoideli:saved-list:v1")) };
    });
    expectSame({ oracle: shots.oracle.saved, dev: shots.dev.saved }, "three saved");
    expectSame({ oracle: shots.oracle.open, dev: shots.dev.open }, "drawer open");
    expectSame({ oracle: shots.oracle.removed, dev: shots.dev.removed }, "one removed");
    expectSame({ oracle: shots.oracle.closed, dev: shots.dev.closed }, "closed");
    expect(shots.dev.storage, "the same stored list").toBe(shots.oracle.storage);
  });

  test(`${lang}: the toast after a save and after an unsave`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
      await site.open(page, `${prefix}/collections/kronos-rocks`);
      const toggle = page.locator("main button[aria-pressed]").first();
      await toggle.click();
      await expect(page.locator(".ad-toast")).toBeVisible();
      const shown = await snapshot(page, [".ad-page > [role=status]:last-child", "main button[aria-pressed]"]);
      await toggle.click();
      await expect(page.locator(".ad-toast")).toContainText(":");
      const again = await snapshot(page, [".ad-page > [role=status]:last-child", "main button[aria-pressed]"]);
      await expect(page.locator(".ad-toast")).toBeHidden({ timeout: 5000 });
      const hidden = await snapshot(page, [".ad-page > [role=status]:last-child"]);
      return { shown, again, hidden };
    });
    expectSame({ oracle: shots.oracle.shown, dev: shots.dev.shown }, "shown");
    expectSame({ oracle: shots.oracle.again, dev: shots.dev.again }, "unsaved");
    expectSame({ oracle: shots.oracle.hidden, dev: shots.dev.hidden }, "hidden after 2.6 s");
  });

  test(`${lang}: a list saved on one site renders on the other`, async ({ browser, oracleOrigin, devOrigin }) => {
    const items = [
      { id: "kronos-rocks", kind: "collection", name: "Rocks", brand: "Kronos", href: "/collections/kronos-rocks", image: `${MEDIA}/media/kronos/rocks/rocks-2.webp` },
      { id: "x-model", kind: "model", name: "Model «X»", brand: "Brand & Co", href: "/products/x", sel: "Loire · Noble · 120×280 cm · 6 mm" },
      { id: "bad", kind: "model", name: "Bad", brand: "B", href: "//evil.example/x" },
      { id: "kronos-rocks", kind: "collection", name: "Twice", brand: "Kronos", href: "/collections/kronos-rocks" },
    ];
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        await site.open(page, `${prefix}/collections/kronos-rocks`);
        await expect(page.locator("header button[aria-haspopup=dialog]")).toHaveAttribute("aria-label", /\(2\)$/u);
        const loaded = await snapshot(page, ["header", "main button[aria-pressed]", "#list-drawer"]);
        await page.locator("header button[aria-haspopup=dialog]").click();
        await expect(page.locator("#list-drawer")).toBeVisible();
        return { loaded, open: await snapshot(page, ["#list-drawer"]) };
      },
      { setup: (context) => context.addInitScript((list) => localStorage.setItem("afoideli:saved-list:v1", JSON.stringify(list)), items) },
    );
    expectSame({ oracle: shots.oracle.loaded, dev: shots.dev.loaded }, "after load");
    expectSame({ oracle: shots.oracle.open, dev: shots.dev.open }, "drawer open");
  });
}

for (const width of [390, 900]) {
  test(`the breadcrumb's «…» at ${width}px`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        await site.open(page, "/products/zucchetti-z94281");
        await page.locator("nav.crumb li.crumb-more button").click();
        await expect(page.locator("nav.crumb")).toHaveClass(/expanded/u);
        return snapshot(page, ["nav.crumb"]);
      },
      { viewport: { width, height: 900 } },
    );
    expectSame(shots);
  });
}

/** Page types whose frame is compared as it stands once the scripts have run: they change nothing until the visitor acts. */
const AT_LOAD = ["/", "/contact", "/collections", "/brands/kronos", "/products/zucchetti-z94281", "/categories/taps", "/search", "/en/showrooms/kolonaki"];

for (const sitePath of AT_LOAD) {
  test(`the frame of ${sitePath} once the scripts have run`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
      await site.open(page, sitePath);
      return snapshot(page, ["body > .ad-page > a.ad-skip", "header", "footer", "#list-drawer", ".ad-page > [role=status]:last-child"]);
    });
    expectSame(shots);
  });
}

test("the frame of a page that is not found once the scripts have run (the footer's language links are the theme's to set)", async ({ browser, oracleOrigin, devOrigin }) => {
  const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
    const response = await site.open(page, "/no-such-page");
    expect(response.status()).toBe(404);
    return snapshot(page, ["header", "#list-drawer", ".ad-page > [role=status]:last-child"]);
  });
  expectSame(shots);
});
