// Structural comparisons of the listings (components/ui/FilterBar): after the same actions on both targets, the listing
// (the parent of the toolbar: the page index, the toolbar with its popovers, the list head, the sheet, the grid or the
// groups, the empty state) is serialised and compared, with what the tree does not hold: each checkbox's checked
// state (a property, not an attribute), the elements made inert outside the listing, the page lock and the focus.
// Every listing page of both languages at load; then the states a visitor reaches: a popover open, options ticked in
// one and in several facets, chips, the count and its singular, the sort A–Z and back, the sheet on a phone, the
// sheet when the page grows to the wide layout, the empty state, grouped listings filtered until a section empties
// and «Εμφάνιση όλων», the keyboard. Zero differences is the bar.
import fs from "node:fs";
import { both, expect, test, words } from "./fixtures.mjs";
import { differences, snapshot } from "./tree.mjs";

const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const LISTING = "main :has(> .ad-filterbar)";

/** The listing pages of the pack: the keys whose record holds the FilterBar island, from the scripts' own map. */
const LISTINGS = [
  "/categories/accessories",
  "/categories/furniture",
  "/categories/sanitary",
  "/categories/sanitary/washbasins",
  "/categories/sanitary/wc",
  "/categories/taps",
  "/categories/tiles",
  "/categories/tiles/artistic",
  "/categories/tiles/bricklane",
  "/categories/tiles/concrete",
  "/categories/tiles/decorative",
  "/categories/tiles/marble",
  "/categories/tiles/metal",
  "/categories/tiles/patterned",
  "/categories/tiles/stone",
  "/categories/tiles/terracotta",
  "/categories/tiles/terrazzo",
  "/categories/tiles/wood",
  "/collections",
];
const KEYS = new Set(
  [...fs.readFileSync(new URL("../../../theme/afoideli/data/pages-el.idx.php", import.meta.url), "utf8").matchAll(/^'((?:[^'\\]|\\.)*)' => \[/gmu)].map((match) => match[1]),
);

/** Waits until the listing's filters work: React hydrated it, or listing.js bound it. */
async function ready(page, site) {
  if (site.isOracle) {
    await page.waitForFunction(() => {
      const bar = document.querySelector(".ad-filterbar");
      return bar !== null && Object.keys(bar).some((key) => key.startsWith("__reactProps"));
    });
  } else await page.waitForFunction(() => window.AFD !== undefined && window.AFD.listing !== undefined && window.AFD.listing.ready === true);
}

/** Two frames, so that what an action started is drawn on both targets. */
const settle = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

/** What is compared after each step. */
async function state(page) {
  await settle(page);
  const tree = await snapshot(page, [LISTING]);
  const rest = await page.evaluate((selector) => {
    const listing = document.querySelector(selector);
    const name = (element) => `${element.localName}${Array.from(element.classList, (part) => `.${part}`).join("")}`;
    return {
      checked: listing === null ? [] : Array.from(listing.querySelectorAll('input[type="checkbox"]'), (input) => `${input.value}:${input.checked}`),
      inert: Array.from(document.querySelectorAll("[inert]"))
        .filter((element) => listing === null || !listing.contains(element))
        .map(name),
    };
  }, LISTING);
  return { tree, ...rest };
}

function expectSame(oracle, dev, label) {
  expect(oracle.tree.roots.length, `${label}: the oracle drew the listing`).toBeGreaterThan(0);
  const found = differences(oracle.tree, dev.tree);
  if (JSON.stringify(oracle.checked) !== JSON.stringify(dev.checked)) found.push(`checked: ${oracle.checked.filter((value, index) => value !== dev.checked[index]).join(", ")} ≠ ${dev.checked.filter((value, index) => value !== oracle.checked[index]).join(", ")}`);
  if (JSON.stringify(oracle.inert) !== JSON.stringify(dev.inert)) found.push(`inert outside the listing: ${JSON.stringify(oracle.inert)} ≠ ${JSON.stringify(dev.inert)}`);
  test.info().annotations.push({ type: "differences", description: `${label}: ${found.length}` });
  expect(found, `${found.length} differences (${label}):\n${found.slice(0, 40).join("\n")}`).toEqual([]);
}

/**
 * Opens the page on both targets, runs the steps on each ([name, action(page, site)]), and compares the state after
 * the load and after every step.
 */
async function compareSteps({ browser, oracleOrigin, devOrigin }, sitePath, steps, options = {}) {
  const shots = await both(
    browser,
    { oracleOrigin, devOrigin },
    async (page, site) => {
      await site.open(page, sitePath);
      await ready(page, site);
      const taken = [["load", await state(page)]];
      for (const [name, action] of steps) {
        await action(page, site);
        taken.push([name, await state(page)]);
      }
      return taken;
    },
    { viewport: WIDE, ...options },
  );
  expect(shots.dev.map(([name]) => name)).toEqual(shots.oracle.map(([name]) => name));
  shots.oracle.forEach(([name, oracle], index) => expectSame(oracle, shots.dev[index][1], `${sitePath} ${name}`));
}

// Actions, written once for both targets; facets and options are named by their ids, as the markup holds them.
const facetButton = (page, index) => page.locator(".ad-filterbar__facets > .ad-filter > .ad-filterbtn").nth(index);
const openPopover = (page) => page.locator(".ad-popover:not([hidden])");
const tick = (optionId) => async (page) => openPopover(page).locator(`input[value="${optionId}"]`).click();
const press = (key) => async (page) => page.keyboard.press(key);
const click = (selector) => async (page) => page.locator(selector).first().click();
const toggleFacet = (index) => async (page) => facetButton(page, index).click();
const sortBy = (value) => async (page) => page.locator(".ad-filterbar__sort select").selectOption(value);

test("every listing page in both languages, as it stands once the page runs", async ({ browser, oracleOrigin, devOrigin }) => {
  test.setTimeout(600_000);
  for (const key of LISTINGS) expect(KEYS.has(key), key).toBe(true);
  const paths = [...LISTINGS, ...LISTINGS.map((key) => `/en${key}`)];
  const shots = await both(
    browser,
    { oracleOrigin, devOrigin },
    async (page, site) => {
      const taken = [];
      for (const sitePath of paths) {
        await site.open(page, sitePath);
        await ready(page, site);
        taken.push([sitePath, await state(page)]);
      }
      return taken;
    },
    { viewport: WIDE },
  );
  shots.oracle.forEach(([name, oracle], index) => expectSame(oracle, shots.dev[index][1], name));
});

for (const [lang, prefix] of [
  ["el", ""],
  ["en", "/en"],
]) {
  test(`${lang}: popovers, ticks in one facet and in several, a click outside, chips and clearing (tiles)`, async ({ browser, oracleOrigin, devOrigin }) => {
    test.setTimeout(180_000);
    await compareSteps({ browser, oracleOrigin, devOrigin }, `${prefix}/categories/tiles`, [
      ["brand open", toggleFacet(0)],
      ["florim ticked", tick("florim")],
      ["kronos ticked too", tick("kronos")],
      ["«show» closes", async (page) => openPopover(page).locator(".ad-btn--primary").click()],
      ["look open from brand", async (page) => {
        await toggleFacet(0)(page);
        await toggleFacet(1)(page);
      }],
      ["use open", toggleFacet(2)],
      ["pool ticked", tick("pool")],
      ["escape", press("Escape")],
      ["thickness open", toggleFacet(4)],
      ["click outside", click("main h1")],
      ["kronos chip removed", async (page) => page.locator(".ad-chip").nth(1).click()],
      ["use reset", async (page) => {
        await toggleFacet(2)(page);
        await openPopover(page).locator(".ad-clear").click();
      }],
      ["closed by its button", toggleFacet(2)],
      ["clear all", click(".ad-listhead > .ad-clear")],
      ["provenza alone: one", async (page) => {
        await toggleFacet(0)(page);
        await tick("provenza")(page);
      }],
      ["click outside on a control", click(".ad-filterbar ~ .ad-grid > :not([hidden]) .ad-savebtn")],
    ]);
  });

  test(`${lang}: the sheet on a phone`, async ({ browser, oracleOrigin, devOrigin }) => {
    test.setTimeout(180_000);
    await compareSteps(
      { browser, oracleOrigin, devOrigin },
      `${prefix}/categories/tiles`,
      [
        ["sheet open", click(".ad-filterbar__sheetbtn")],
        ["look's accordion open", async (page) => page.locator(".ad-drawer--bottom .ad-accordion__btn").nth(1).click()],
        ["brand's accordion closed", async (page) => page.locator(".ad-drawer--bottom .ad-accordion__btn").nth(0).click()],
        ["stone ticked in the sheet", async (page) => page.locator('.ad-drawer--bottom input[value="stone"]').click()],
        ["marble ticked too", async (page) => page.locator('.ad-drawer--bottom input[value="marble"]').click()],
        ["tab", press("Tab")],
        ["«show» closes", async (page) => page.locator(".ad-drawer--bottom .ad-drawer__foot .ad-btn--primary").click()],
        ["open again", click(".ad-filterbar__sheetbtn")],
        ["sheet's clear", async (page) => page.locator(".ad-drawer--bottom .ad-drawer__foot .ad-btn--secondary").click()],
        ["escape", press("Escape")],
        ["open, scrim", async (page) => {
          await page.locator(".ad-filterbar__sheetbtn").click();
          await page.locator(".ad-drawer--bottom .ad-drawer__scrim").click({ position: { x: 20, y: 20 } });
        }],
        ["open, close button", async (page) => {
          await page.locator(".ad-filterbar__sheetbtn").click();
          await page.locator('.ad-drawer--bottom input[value="wood"]').click();
          await page.locator(".ad-drawer--bottom .ad-drawer__head .ad-iconbtn").click();
        }],
        ["chip removed", click(".ad-chip")],
      ],
      { viewport: PHONE },
    );
  });

  test(`${lang}: a selection that leaves nothing, and clearing it (concrete)`, async ({ browser, oracleOrigin, devOrigin }) => {
    await compareSteps({ browser, oracleOrigin, devOrigin }, `${prefix}/categories/tiles/concrete`, [
      ["florim and kronos", async (page) => {
        await toggleFacet(0)(page);
        await tick("florim")(page);
        await tick("kronos")(page);
        await press("Escape")(page);
      }],
      ["pools", async (page) => {
        await toggleFacet(1)(page);
        await tick("pool")(page);
        await press("Escape")(page);
      }],
      ["kronos chip removed: nothing left", async (page) => page.locator(".ad-chip").nth(1).click()],
      ["the empty state's clear", click(".ad-empty .ad-btn--secondary")],
    ]);
  });
}

test("el: the sort A–Z and back, with a filter (collections, furniture)", async ({ browser, oracleOrigin, devOrigin }) => {
  test.setTimeout(180_000);
  for (const sitePath of ["/collections", "/categories/furniture"]) {
    await compareSteps({ browser, oracleOrigin, devOrigin }, sitePath, [
      ["A–Z", sortBy("az")],
      ["back", sortBy("rec")],
      ["brand ticked", async (page) => {
        await toggleFacet(0)(page);
        await openPopover(page).locator("input:not([disabled])").nth(1).click();
        await press("Escape")(page);
      }],
      ["A–Z filtered", sortBy("az")],
      ["back filtered", sortBy("rec")],
    ]);
  }
});

test("en: the sort A–Z and back (collections)", async ({ browser, oracleOrigin, devOrigin }) => {
  await compareSteps({ browser, oracleOrigin, devOrigin }, "/en/collections", [
    ["A–Z", sortBy("az")],
    ["back", sortBy("rec")],
  ]);
});

test("el: a grouped listing filtered until sections empty, «Εμφάνιση όλων», and the sort (sanitary)", async ({ browser, oracleOrigin, devOrigin }) => {
  test.setTimeout(180_000);
  await compareSteps({ browser, oracleOrigin, devOrigin }, "/categories/sanitary", [
    ["washbasins' «show all»", click("#sanitary-group-washbasin > .site-group__more")],
    ["toilets' «show all»", click("#sanitary-group-wc > .site-group__more")],
    ["Ceramica Cielo: «other» empties, toilets down to eight", async (page) => {
      await toggleFacet(0)(page);
      await tick("ceramica-cielo")(page);
      await press("Escape")(page);
    }],
    ["and toilets only: one group left", async (page) => {
      await toggleFacet(1)(page);
      await tick("sanitary-group-wc")(page);
      await press("Escape")(page);
    }],
    ["A–Z", sortBy("az")],
    ["clear all", click(".ad-listhead > .ad-clear")],
    ["toilets' «show all» closed", click("#sanitary-group-wc > .site-group__more")],
    ["back", sortBy("rec")],
  ]);
});

test("en: the largest listing, grouped (taps)", async ({ browser, oracleOrigin, devOrigin }) => {
  test.setTimeout(180_000);
  await compareSteps({ browser, oracleOrigin, devOrigin }, "/en/categories/taps", [
    ["Fantini", async (page) => {
      await toggleFacet(0)(page);
      await tick("fantini")(page);
      await press("Escape")(page);
    }],
    ["basin's «show all»", click("#taps-group-basin > .site-group__more")],
    ["A–Z", sortBy("az")],
    ["bidet only", async (page) => {
      await toggleFacet(0)(page);
      await openPopover(page).locator(".ad-clear").click();
      await press("Escape")(page);
      await toggleFacet(1)(page);
      await tick("taps-group-bidet")(page);
      await press("Escape")(page);
    }],
    ["chip removed", click(".ad-chip")],
    ["back", sortBy("rec")],
  ]);
});

test("el: grouped listings without a page index (washbasins, toilets)", async ({ browser, oracleOrigin, devOrigin }) => {
  test.setTimeout(180_000);
  await compareSteps({ browser, oracleOrigin, devOrigin }, "/categories/sanitary/washbasins", [
    ["A–Z", sortBy("az")],
    ["«show all»", click(".site-group__more")],
    ["back", sortBy("rec")],
  ]);
  await compareSteps({ browser, oracleOrigin, devOrigin }, "/categories/sanitary/wc", [
    ["first option of the first facet", async (page) => {
      await toggleFacet(0)(page);
      await openPopover(page).locator("input:not([disabled])").first().click();
      await press("Escape")(page);
    }],
    ["A–Z", sortBy("az")],
  ]);
});

test("el: one facet (accessories) and one item (bricklane)", async ({ browser, oracleOrigin, devOrigin }) => {
  test.setTimeout(180_000);
  await compareSteps({ browser, oracleOrigin, devOrigin }, "/categories/accessories", [
    ["a finish", async (page) => {
      await toggleFacet(0)(page);
      await openPopover(page).locator("input:not([disabled])").nth(2).click();
    }],
    ["A–Z", sortBy("az")],
    ["«show» closes", async (page) => openPopover(page).locator(".ad-btn--primary").click()],
  ]);
  await compareSteps({ browser, oracleOrigin, devOrigin }, "/categories/tiles/bricklane", [
    ["floors", async (page) => {
      await toggleFacet(0)(page);
      await tick("floor")(page);
    }],
    ["escape", press("Escape")],
    ["clear all", click(".ad-listhead > .ad-clear")],
  ]);
});

test("el: a sheet still open when the page grows to the wide layout closes onto the first facet", async ({ browser, oracleOrigin, devOrigin }) => {
  await compareSteps(
    { browser, oracleOrigin, devOrigin },
    "/categories/tiles",
    [
      ["sheet open", click(".ad-filterbar__sheetbtn")],
      ["a tick", async (page) => page.locator('.ad-drawer--bottom input[value="kronos"]').click()],
      ["the page grows", async (page) => page.setViewportSize(WIDE)],
      ["escape", press("Escape")],
    ],
    { viewport: { width: 900, height: 900 } },
  );
});

test("el: from the keyboard (tiles)", async ({ browser, oracleOrigin, devOrigin }) => {
  const { ds } = words("el");
  await compareSteps({ browser, oracleOrigin, devOrigin }, "/categories/tiles", [
    ["first facet focused", async (page) => facetButton(page, 0).focus()],
    ["enter", press("Enter")],
    ["tab", press("Tab")],
    ["space", press("Space")],
    ["tab, space", async (page) => {
      await page.keyboard.press("Tab");
      await page.keyboard.press("Space");
    }],
    ["escape", press("Escape")],
    ["tab to the next facet, enter, escape", async (page) => {
      await page.keyboard.press("Tab");
      await page.keyboard.press("Enter");
      await page.keyboard.press("Escape");
    }],
    ["shift+tab", press("Shift+Tab")],
    ["the chip from the keyboard", async (page) => {
      await page.getByRole("button", { name: new RegExp(`^${ds.removeFilter}: `, "u") }).first().focus();
      await page.keyboard.press("Enter");
    }],
  ]);
});
