// Structural comparisons of the collection pages: the same actions on the Node site and on the theme, then the
// affected parts serialised as trees (tree.mjs) and compared; zero differences is the bar. Each kind of page once the
// scripts run (what React changes as it hydrates: the step buttons of a row that overflows, the chart row's edges),
// wide and phone, in both languages: the whole <main> but the enquiry band (its form carries the exporter's
// data-afd-form, the enquiry form's own family), with the element that has focus. Then each state a visitor can reach:
// the page index as each section crosses the band and after a followed link; the range band's tabs after a click, the
// arrows, End, Home and Tab; the row of photographs stepped to either end, as a grid and back, under reduced motion, on a
// row that fits and across a resize; the row of colour charts stepped below 1051px and across it; the rest of the
// finishes opened and closed; the products' native «Εμφάνιση όλων» opened; the colours band through its surfaces and
// colours, by clicks and keys, struck-through slabs, the saved pair and the samples request. The pages stand for the
// kinds listed in collection.spec.mjs.
import { both, expect, test } from "./fixtures.mjs";
import { differences, snapshot } from "./tree.mjs";

const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
/** The page's main, but the enquiry band. */
const MAIN = ["main > :not(#enquiry)"];

function expectSame(shots, label = "") {
  expect(shots.oracle.roots.length, `the oracle drew what is compared${label ? ` (${label})` : ""}`).toBeGreaterThan(0);
  const found = differences(shots.oracle, shots.dev);
  test.info().annotations.push({ type: "differences", description: `${label ? `${label}: ` : ""}${found.length}` });
  expect(found, `${found.length} differences${label ? ` (${label})` : ""}:\n${found.slice(0, 40).join("\n")}`).toEqual([]);
}

/** Every named snapshot of a scenario's run, compared. */
function expectAllSame(shots) {
  const names = Object.keys(shots.oracle);
  expect(Object.keys(shots.dev)).toEqual(names);
  for (const name of names) expectSame({ oracle: shots.oracle[name], dev: shots.dev[name] }, name);
}

/**
 * Opens a page and waits until its scripts run: on the theme, collection.js too, and on a page with a colours band the
 * site's words, which the theme fetches as the page loads (the band's first change is drawn once they are there; React
 * draws it at once: see the report).
 */
async function open(page, site, sitePath) {
  await site.open(page, sitePath);
  if (site.isOracle) return;
  await page.waitForFunction(() => window.AFD.collection !== undefined);
  await page.waitForFunction(() => document.querySelector(".fb-tile-colours") === null || window.AFD.t("ds.colour") !== "ds.colour");
}

/**
 * Waits until the page stands still: every sideways row has stopped scrolling and shows what its edges say (the step
 * buttons while a row of photographs overflows, each button unavailable at its end), then two frames and a moment, so
 * that a pending observer's report (the page index, a row's edges) has landed.
 */
async function settle(page) {
  await page.waitForFunction(
    () => {
      const rows = Array.from(document.querySelectorAll("main section.fb-tile-photos"));
      const now = rows.map((section) => section.querySelector(".fb-tile-photos__viewport")?.scrollLeft ?? 0).join();
      const moving = window.__afdRows !== now;
      window.__afdRows = now;
      if (moving) return false;
      return rows.every((section) => {
        const row = section.querySelector(".fb-tile-photos__viewport");
        if (row === null) return true;
        const overflows = row.scrollWidth > row.clientWidth + 1;
        const nav = section.querySelector(".fb-tile-photos__nav");
        const listed = section.classList.contains("fb-tile-photos--charts") || (overflows && !section.classList.contains("fb-tile-photos--grid"));
        if ((nav !== null) !== listed) return false;
        if (nav === null) return true;
        const [previous, next] = nav.querySelectorAll(":scope > button");
        return (
          (previous.getAttribute("aria-disabled") === "true") === row.scrollLeft <= 1 &&
          (next.getAttribute("aria-disabled") === "true") === row.scrollLeft + row.clientWidth >= row.scrollWidth - 1
        );
      });
    },
    null,
    { polling: 150 },
  );
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 120)))));
}

const LANGS = [
  ["el", ""],
  ["en", "/en"],
];

// ---------------------------------------------------------------------------------------------------------------------
// Each kind of page once the scripts run.

for (const [lang, prefix] of LANGS) {
  for (const key of [
    "/collections/4design-arch",
    "/collections/ceramica-sant-agostino-lunaris",
    "/collections/wow-design-aqua",
    "/collections/florim-archeologie",
    "/collections/fima-slide",
    "/collections/ceramica-cielo-ares",
    "/collections/zucchetti-veloce",
    "/collections/zebis-smile",
    "/collections/kronos-kore",
    "/collections/scavolini-poetica",
    "/collections/antonio-lupi-collage",
    "/collections/ceramica-cielo-itaca",
    "/collections/zucchetti-octo-x",
    "/collections/florim-araldica",
    "/collections/florim-marble",
    "/collections/florim-buildtech20",
    "/collections/florim-i-filati",
    "/collections/florim-euridice",
    "/collections/mutina-faces-figures",
  ]) {
    test(`${lang}: ${key} once the scripts run, wide and phone`, async ({ browser, oracleOrigin, devOrigin }) => {
      for (const [name, viewport] of [
        ["wide", WIDE],
        ["phone", PHONE],
      ]) {
        const shots = await both(
          browser,
          { oracleOrigin, devOrigin },
          async (page, site) => {
            await open(page, site, `${prefix}${key}`);
            await page.mouse.move(0, 0);
            await settle(page);
            return snapshot(page, MAIN);
          },
          { viewport },
        );
        expectSame(shots, name);
      }
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The page index.

/** Scrolls at once so that the section's top stands just above the index's band (40% to 45% of the window's height). */
const intoBand = (page, id) =>
  page.evaluate((target) => {
    const section = document.getElementById(target);
    window.scrollTo({ top: section.getBoundingClientRect().top + window.scrollY - (window.innerHeight * 0.4 - 2), behavior: "instant" });
  }, id);

for (const [key, viewport] of [
  ["/collections/ceramica-sant-agostino-lunaris", WIDE],
  ["/collections/fima-slide", WIDE],
  ["/collections/4design-arch", PHONE],
  ["/collections/scavolini-poetica", WIDE],
]) {
  test(`${key} (${viewport.width}px): the page index as each section crosses the band, and back at the top`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        await open(page, site, key);
        await settle(page);
        const ids = await page.locator("main nav.section-nav a").evaluateAll((links) => links.map((link) => link.getAttribute("href").slice(1)));
        const states = {};
        for (const id of ids) {
          await intoBand(page, id);
          await settle(page);
          states[id] = await snapshot(page, ["main nav.section-nav"]);
        }
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        await settle(page);
        states.top = await snapshot(page, ["main nav.section-nav"]);
        return states;
      },
      { viewport },
    );
    expectAllSame(shots);
  });
}

test("the page index after a link followed with the keyboard, and a page opened at a section", async ({ browser, oracleOrigin, devOrigin }) => {
  const shots = await both(
    browser,
    { oracleOrigin, devOrigin },
    async (page, site) => {
      await open(page, site, "/collections/fima-slide");
      await page.locator('main nav.section-nav a[href="#products"]').focus();
      await page.keyboard.press("Enter");
      await settle(page);
      const followed = await snapshot(page, ["main nav.section-nav"]);
      await page.keyboard.press("Tab");
      await settle(page);
      const next = await snapshot(page, ["main nav.section-nav"]);
      await open(page, site, "/collections/ceramica-cielo-ares#similar");
      await settle(page);
      return { followed, next, opened: await snapshot(page, MAIN) };
    },
    { reducedMotion: "reduce" },
  );
  expectAllSame(shots);
});

// ---------------------------------------------------------------------------------------------------------------------
// The range band's tabs.

for (const [lang, prefix] of LANGS) {
  for (const key of ["/collections/ceramica-sant-agostino-lunaris", "/collections/wow-design-aqua"]) {
    test(`${lang}: ${key}: the tabs after a click, the arrows, End, Home and Tab`, async ({ browser, oracleOrigin, devOrigin }) => {
      const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
        await open(page, site, `${prefix}${key}`);
        const tabs = page.locator("main [role=tablist] > [role=tab]");
        const parts = ["main #range", "main nav.section-nav"];
        const states = {};
        await tabs.nth(1).click();
        await settle(page);
        states.clicked = await snapshot(page, parts);
        await page.keyboard.press("ArrowRight");
        await settle(page);
        states.right = await snapshot(page, parts);
        await page.keyboard.press("End");
        await settle(page);
        states.end = await snapshot(page, parts);
        await page.keyboard.press("Home");
        await settle(page);
        states.home = await snapshot(page, parts);
        await page.keyboard.press("ArrowLeft");
        await settle(page);
        states.left = await snapshot(page, parts);
        await page.keyboard.press("Tab");
        await settle(page);
        states.panel = await snapshot(page, parts);
        return states;
      });
      expectAllSame(shots);
    });
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The row of photographs.

/**
 * Takes a step button (the keyboard's Enter, or a click) and waits until its row has stopped: its scrollend, or 3 s
 * when it does not move; then until the page stands still.
 */
async function step(page, button, how = "Enter") {
  await button.evaluate((element) => {
    const row = element.closest("section").querySelector(".fb-tile-photos__viewport");
    window.__afdStepped = new Promise((resolve) => {
      row.addEventListener("scrollend", resolve, { once: true });
      setTimeout(resolve, 3000);
    });
  });
  if (how === "click") await button.click();
  else {
    await button.focus();
    await page.keyboard.press(how);
  }
  await page.evaluate(() => window.__afdStepped);
  await settle(page);
}

/** Takes a step button until its row reaches that end (at most `limit` times), snapshotting after each step. */
async function stepToEnd(page, button, states, prefix, parts, limit = 8) {
  for (let count = 1; count <= limit; count += 1) {
    if ((await button.getAttribute("aria-disabled")) === "true") return;
    await step(page, button);
    states[`${prefix} ${count}`] = await snapshot(page, parts);
  }
}

for (const [lang, prefix] of LANGS) {
  for (const [name, viewport] of [
    ["wide", WIDE],
    ["phone", PHONE],
  ]) {
    test(`${lang}, ${name}: the row of photographs stepped to either end, as a grid and back`, async ({ browser, oracleOrigin, devOrigin }) => {
      const shots = await both(
        browser,
        { oracleOrigin, devOrigin },
        async (page, site) => {
          await open(page, site, `${prefix}/collections/fima-slide`);
          await settle(page);
          const parts = ["main #photos", "main nav.section-nav"];
          const section = page.locator("main #photos");
          const states = {};
          await stepToEnd(page, section.locator(".fb-tile-photos__nav > button").nth(1), states, "next", parts);
          await stepToEnd(page, section.locator(".fb-tile-photos__nav > button").nth(0), states, "previous", parts);
          await step(page, section.locator(".fb-tile-photos__nav > button").nth(1), "click");
          states.clicked = await snapshot(page, parts);
          await section.locator("[role=radio]").nth(1).click();
          await settle(page);
          states.grid = await snapshot(page, parts);
          await page.keyboard.press("ArrowLeft");
          await settle(page);
          states["row by the arrow"] = await snapshot(page, parts);
          await page.keyboard.press("End");
          await settle(page);
          states["grid by End"] = await snapshot(page, parts);
          await page.keyboard.press("Home");
          await settle(page);
          states["row by Home"] = await snapshot(page, parts);
          await page.keyboard.press("Tab");
          await settle(page);
          states["Tab to the buttons"] = await snapshot(page, parts);
          await page.keyboard.press("Tab");
          await page.keyboard.press("Tab");
          await settle(page);
          states["Tab to the row"] = await snapshot(page, parts);
          await page.evaluate(() => {
            window.__afdStepped = new Promise((resolve) => {
              document.querySelector("main #photos .fb-tile-photos__viewport").addEventListener("scrollend", resolve, { once: true });
              setTimeout(resolve, 3000);
            });
          });
          await page.keyboard.press("ArrowRight");
          await page.evaluate(() => window.__afdStepped);
          await settle(page);
          states["the row scrolled by its keys"] = await snapshot(page, parts);
          return states;
        },
        { viewport },
      );
      expectAllSame(shots);
    });
  }
}

test("the row of photographs under reduced motion", async ({ browser, oracleOrigin, devOrigin }) => {
  const shots = await both(
    browser,
    { oracleOrigin, devOrigin },
    async (page, site) => {
      await open(page, site, "/collections/ceramica-cielo-ares");
      await settle(page);
      const parts = ["main #photos"];
      const states = { load: await snapshot(page, parts) };
      await stepToEnd(page, page.locator("main #photos .fb-tile-photos__nav > button").nth(1), states, "next", parts);
      await stepToEnd(page, page.locator("main #photos .fb-tile-photos__nav > button").nth(0), states, "previous", parts);
      return states;
    },
    { viewport: PHONE, reducedMotion: "reduce" },
  );
  expectAllSame(shots);
});

for (const key of ["/collections/4design-arch", "/collections/kronos-kore"]) {
  test(`${key}: a row of photographs that fits, as a grid and back, then across a resize to a phone and back`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
      await open(page, site, key);
      await settle(page);
      const parts = ["main #photos"];
      const states = { wide: await snapshot(page, parts) };
      await page.locator("main #photos [role=radio]").nth(1).click();
      await settle(page);
      states.grid = await snapshot(page, parts);
      await page.locator("main #photos [role=radio]").nth(0).click();
      await settle(page);
      states.row = await snapshot(page, parts);
      await page.setViewportSize(PHONE);
      await settle(page);
      states.phone = await snapshot(page, parts);
      await step(page, page.locator("main #photos .fb-tile-photos__nav > button").nth(1), "click");
      states["phone, stepped"] = await snapshot(page, parts);
      await page.setViewportSize(WIDE);
      await settle(page);
      states["wide again"] = await snapshot(page, parts);
      return states;
    });
    expectAllSame(shots);
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The row of colour charts.

for (const [lang, prefix] of LANGS) {
  test(`${lang}: the row of colour charts stepped below 1051px, then across it and back`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        await open(page, site, `${prefix}/collections/zebis-smile`);
        await settle(page);
        const parts = ["main #charts"];
        const states = { load: await snapshot(page, parts) };
        await stepToEnd(page, page.locator("main #charts .fb-tile-photos__nav > button").nth(1), states, "next", parts);
        await page.setViewportSize({ width: 1200, height: 900 });
        await settle(page);
        states["1200px"] = await snapshot(page, parts);
        await page.setViewportSize(PHONE);
        await settle(page);
        states["back to a phone"] = await snapshot(page, parts);
        await stepToEnd(page, page.locator("main #charts .fb-tile-photos__nav > button").nth(0), states, "previous", parts);
        return states;
      },
      { viewport: PHONE },
    );
    expectAllSame(shots);
  });
}

test("the row of colour charts under reduced motion", async ({ browser, oracleOrigin, devOrigin }) => {
  const shots = await both(
    browser,
    { oracleOrigin, devOrigin },
    async (page, site) => {
      await open(page, site, "/collections/zebis-smile");
      await settle(page);
      const states = {};
      await stepToEnd(page, page.locator("main #charts .fb-tile-photos__nav > button").nth(1), states, "next", ["main #charts"]);
      return states;
    },
    { viewport: PHONE, reducedMotion: "reduce" },
  );
  expectAllSame(shots);
});

// ---------------------------------------------------------------------------------------------------------------------
// The rest of the finishes, and the products' «Εμφάνιση όλων».

for (const [lang, prefix] of LANGS) {
  for (const key of ["/collections/ceramica-cielo-ares", "/collections/ceramica-cielo-enjoy", "/collections/zebis-smile", "/collections/zucchetti-veloce", "/collections/ceramica-cielo-itaca"]) {
    test(`${lang}: ${key}: the rest of the finishes opened, closed and opened again`, async ({ browser, oracleOrigin, devOrigin }) => {
      const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
        await open(page, site, `${prefix}${key}`);
        const parts = ["main .fb-fit-finishes"];
        const button = page.locator("main button.fb-fit-finishes__more");
        await button.click();
        await settle(page);
        const opened = await snapshot(page, parts);
        await page.keyboard.press("Enter");
        await settle(page);
        const closed = await snapshot(page, parts);
        await page.keyboard.press("Space");
        await settle(page);
        return { opened, closed, again: await snapshot(page, parts) };
      });
      expectAllSame(shots);
    });
  }
}

test("the products' «Εμφάνιση όλων» opened in place", async ({ browser, oracleOrigin, devOrigin }) => {
  const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
    await open(page, site, "/collections/fima-slide");
    const rests = page.locator("main details.fb-rest > summary");
    for (let index = 0; index < (await rests.count()); index += 1) await rests.nth(index).click();
    await settle(page);
    return snapshot(page, ["main #products"]);
  });
  expectSame(shots);
});

// ---------------------------------------------------------------------------------------------------------------------
// The colours band.

for (const [lang, prefix, key, viewport] of [
  ["el", "", "/collections/ceramica-sant-agostino-lunaris", WIDE],
  ["en", "/en", "/collections/ceramica-sant-agostino-lunaris", PHONE],
  ["el", "", "/collections/florim-araldica", WIDE],
  ["el", "", "/collections/florim-marble", WIDE],
  ["el", "", "/collections/florim-buildtech20", PHONE],
  ["en", "/en", "/collections/florim-i-filati", WIDE],
  ["el", "", "/collections/mutina-faces-figures", WIDE],
]) {
  test(`${lang}, ${viewport.width}px: ${key}: the colours band through its surfaces and colours, by clicks and keys`, async ({ browser, oracleOrigin, devOrigin }) => {
    test.setTimeout(240_000);
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        await open(page, site, `${prefix}${key}`);
        const band = page.locator("main .fb-tile-colours");
        const slabs = band.locator(".fb-tile-slabs--choose [role=radio]");
        const surfaces = band.locator(".fb-tile-colours__detail [role=radio]");
        const parts = ["main #range"];
        const states = {};
        const count = await surfaces.count();
        for (let index = 0; index < count; index += 1) {
          if (index > 0) {
            await surfaces.nth(index).click();
            states[`surface ${index}`] = await snapshot(page, parts);
          }
          // A struck-through slab, clicked: nothing changes.
          const struck = band.locator(".fb-tile-slabs--choose [role=radio].ad-swatch--unavailable");
          if ((await struck.count()) > 0) {
            await struck.first().click({ force: true });
            states[`surface ${index}, a struck-through slab`] = await snapshot(page, parts);
          }
          await band.locator(".fb-tile-slabs--choose [role=radio]:not(.ad-swatch--unavailable)").last().click();
          states[`surface ${index}, the last colour`] = await snapshot(page, parts);
          await page.keyboard.press("ArrowRight");
          states[`surface ${index}, ArrowRight`] = await snapshot(page, parts);
          await page.keyboard.press("End");
          await page.keyboard.press("ArrowLeft");
          states[`surface ${index}, End and ArrowLeft`] = await snapshot(page, parts);
        }
        if (count > 1) {
          await surfaces.nth(count - 1).focus();
          await page.keyboard.press("ArrowRight");
          states["the first surface by the arrow"] = await snapshot(page, parts);
          await page.keyboard.press("End");
          states["the last surface by End"] = await snapshot(page, parts);
        }
        expect(await slabs.count()).toBeGreaterThan(0);
        return states;
      },
      { viewport },
    );
    expectAllSame(shots);
  });
}

for (const [lang, prefix] of LANGS) {
  test(`${lang}: the colours band's saved pair, another pair, and the samples request`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        await open(page, site, `${prefix}/collections/ceramica-sant-agostino-lunaris`);
        const band = page.locator("main .fb-tile-colours");
        const parts = ["main #range", "header"];
        await band.locator(".fb-tile-colours__detail [role=radio]").nth(2).click();
        await band.locator(".fb-tile-slabs--choose [role=radio]").nth(1).click();
        await band.locator(".fb-actions > button").click();
        await expect(band.locator(".fb-actions > button")).toHaveAttribute("aria-pressed", "true");
        const saved = await snapshot(page, parts);
        await band.locator(".fb-tile-slabs--choose [role=radio]").nth(3).click();
        await expect(band.locator(".fb-actions > button")).toHaveAttribute("aria-pressed", "false");
        const other = await snapshot(page, parts);
        await band.locator(".fb-actions > a").click();
        await expect.poll(() => site.path(page.url())).toMatch(/#enquiry$/u);
        // Where focus goes next is the enquiry form's (its prefill moves it into the form, enquiry-form.js on the theme,
        // not loaded here): the band is compared, not the focus.
        const samples = await snapshot(page, ["main #range"]);
        delete samples.state.focus;
        return { saved, other, samples };
      },
      { reducedMotion: "reduce" },
    );
    expectAllSame(shots);
  });
}
