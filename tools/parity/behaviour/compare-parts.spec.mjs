// Structural comparisons of the shared pieces (parts.js, AFD.parts) with what React draws. Zero differences is the bar.
// - Drawing: on the theme every swatch group of a page is drawn anew from its component's props by
//   AFD.parts.drawSwatchGroup and put in the server's group's place; the page's groups must then be the Node site's,
//   node for node. Props come from the page's islands as the components take them (SheetOptions, SheetAxes, TileColours),
//   and, for the configurators' steps, from the markup the server drew. Pages chosen for every kind of group the pack
//   holds: one group and several (small chips, four each and the rest), names only, the unknown option, articles sold
//   separately, the parts of a finish, the colours band's large lazy slabs with unavailable ones, a configurator's names
//   with the reasons they cannot be chosen; both languages.
// - The gallery drawn from its props and holding its own choice (Gallery without `current`), against the Node site's
//   component gallery (/ds-preview/gallery), which draws the same five pictures and rows as the Highline product: at
//   first, after a thumbnail, ←, → from the gallery a click on the stage focused, previous and next; both languages.
// - A colours band's group driven through the API on the theme (as collection.js will), after clicks and arrows; and
//   given another surface's slabs with update(), the choice moving off a colour the surface marks unavailable.
// - The technical table's disclosure opened and closed again, on product and collection pages.
import { both, expect, test } from "./fixtures.mjs";
import { differences, snapshot } from "./tree.mjs";

function expectSame(shots, label = "") {
  expect(shots.oracle.roots.length, "the oracle drew what is compared").toBeGreaterThan(0);
  const found = differences(shots.oracle, shots.dev);
  test.info().annotations.push({ type: "differences", description: `${label ? `${label}: ` : ""}${found.length}` });
  expect(found, `${found.length} differences${label ? ` (${label})` : ""}:\n${found.slice(0, 40).join("\n")}`).toEqual([]);
}

const LANGS = [
  ["el", ""],
  ["en", "/en"],
];

/**
 * The swatch groups of a page (SwatchGroup: a legend with an id names a group of swatches or of names); not the surface
 * control (named by aria-label) nor a configurator's option lists (.site-optionlist).
 */
const GROUPS = "main fieldset.ad-optiongroup:has(> legend[id]):has(> :is(.ad-swatches, .ad-segmented)[role=radiogroup][aria-labelledby])";

/** Runs in a theme page: draws every swatch group anew from its props and puts it in the server's group's place. */
function redrawGroups(css) {
  const { AFD } = window;
  const display = (count, size) => AFD.lib.sheet.groupDisplay(count, size);
  const linkOf = (element) => {
    const provider = element.closest('[data-afd="FinishLinkProvider"]');
    const props = AFD.island(provider);
    return AFD.lib.sheet.initialLink(props.finishes, props.opens);
  };
  /** A configurator step's props, read from the markup the server drew (the configurators' own data is theirs to read). */
  function fromMarkup(fieldset) {
    const reader = AFD.parts.swatchGroup(fieldset.cloneNode(true));
    const legend = Array.from(fieldset.querySelector(":scope > legend").childNodes)
      .filter((node) => node.nodeType === Node.TEXT_NODE)
      .map((node) => node.data)
      .join("")
      .replace(/ $/u, "");
    const group = fieldset.querySelector(':scope > [role="radiogroup"]');
    const first = group.querySelector(":scope > .ad-swatch");
    const size = first === null ? undefined : ["sm", "lg"].find((name) => first.classList.contains(`ad-swatch--${name}`));
    const rest = group.querySelector(":scope > .ad-swatches__rest") !== null;
    const image = group.querySelector(".ad-swatch__chip > img");
    return {
      legend,
      options: reader.options,
      size,
      max: rest ? group.querySelectorAll(':scope > [role="radio"]').length : Math.max(reader.options.length, 1),
      value: reader.value,
      ...(image !== null && image.getAttribute("loading") === "lazy" ? { imageSizes: "" } : {}),
    };
  }
  function propsOf(fieldset) {
    const sheet = fieldset.closest('[data-afd="SheetOptions"]');
    if (sheet !== null) {
      const { groups, separate } = AFD.island(sheet);
      const position = Array.from(sheet.querySelectorAll(":scope > fieldset")).indexOf(fieldset);
      const group = [...groups, ...separate][position];
      const shape = display(groups.length + separate.length, group.options.length);
      return { legend: group.legend, options: group.options, ...shape, ...(position < groups.length ? { value: linkOf(sheet).finish } : { defaultValue: null }) };
    }
    const axes = fieldset.closest('[data-afd="SheetAxes"]');
    if (axes !== null) {
      const { model, parts } = AFD.island(axes);
      const axis = Array.from(axes.querySelectorAll(":scope > fieldset")).indexOf(fieldset);
      const link = linkOf(axes);
      const choice = (model.finishes.find((finish) => finish.id === link.finish) ?? model.finishes[0]).parts;
      const states = AFD.lib.sheet.axisStates(model, choice);
      const fallback = AFD.t("site.product.axis", { number: String(axis + 1) });
      return {
        legend: parts?.length === model.axes.length ? (parts[axis] ?? fallback) : fallback,
        options: states[axis].map((value) => ({ value: value.value, name: value.value, swatch: null, status: value.status })),
        value: choice[axis] ?? null,
      };
    }
    const colours = fieldset.closest('[data-afd="TileColours"]');
    if (colours !== null) {
      const { explorer, slabs, legend } = AFD.island(colours);
      const options = slabs[explorer.surfaces[0]?.id ?? ""] ?? [];
      return { legend, options, size: "lg", max: Math.max(options.length, 1), value: AFD.lib.parts.firstChoice(options) ?? explorer.colours[0]?.id ?? "", imageSizes: "slabs" };
    }
    return fromMarkup(fieldset);
  }
  let drawn = 0;
  for (const fieldset of Array.from(document.querySelectorAll(css))) {
    const handle = AFD.parts.drawSwatchGroup(propsOf(fieldset));
    fieldset.replaceWith(handle.node);
    drawn += 1;
  }
  return drawn;
}

const DRAWN = [
  ["one group, its rest", "/products/fantini-nostromo-24028436"],
  ["three groups, small chips, four each", "/products/ceramica-cielo-ares-cabinet-unit-with-washbasin"],
  ["the unknown option", "/products/dave-cabinet-highline"],
  ["articles sold separately", "/products/fima-slide-f5801"],
  ["names only, more than eight", "/products/fima-snap-f3111"],
  ["two groups of names", "/products/ceramica-sant-agostino-lunaris-lunaris-deco"],
  ["no photograph, two groups", "/products/ceramica-sant-agostino-lunaris-battiscopa-60"],
  ["the parts of a finish", "/products/decor-walther-accessories-kr-tab"],
  ["a colours band: large lazy slabs, unavailable ones", "/collections/florim-atmospheres"],
  ["a colours band beginning with unavailable slabs", "/collections/florim-buildtech20"],
  ["a configurator's steps: names with their reasons", "/collections/ceramica-cielo-itaca"],
  ["a configurator's steps", "/collections/zucchetti-octo-x"],
];

for (const [lang, prefix] of LANGS) {
  for (const [kind, sitePath] of DRAWN) {
    test(`${lang}: ${kind} (${sitePath}): every swatch group drawn from its props is the server's`, async ({ browser, oracleOrigin, devOrigin }) => {
      const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
        await site.open(page, `${prefix}${sitePath}`);
        if (!site.isOracle) {
          await page.evaluate(() => window.AFD.messages());
          const drawn = await page.evaluate(redrawGroups, GROUPS);
          expect(drawn).toBeGreaterThan(0);
        }
        return snapshot(page, [GROUPS]);
      });
      expectSame(shots);
    });
  }
}

/**
 * The Highline product's pictures, drawn as a gallery that holds its own choice, in the sheet's gallery's place. The
 * preview's props are the product's but for one thing: its demo rows link to "#", the record's to the collection page;
 * the drawn gallery is given the preview's rows.
 */
function drawHighlineGallery() {
  const stage = document.querySelector('[data-afd="SheetStage"]');
  const images = window.AFD.island(stage).pictures.map((picture) => ({ ...picture, shown: (picture.shown ?? []).map((row) => ({ ...row, href: "#" })) }));
  const handle = window.AFD.parts.drawGallery({ images });
  stage.replaceWith(handle.element);
  return handle !== null;
}

for (const [lang, prefix] of LANGS) {
  test(`${lang}: a gallery drawn from its props, holding its own choice, as the Node site's component gallery draws and drives it`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
      if (site.isOracle) {
        await page.goto(site.address(`${prefix}/ds-preview/gallery`));
        await site.ready(page);
      } else {
        await site.open(page, `${prefix}/products/dave-cabinet-highline`);
        await page.evaluate(() => window.AFD.messages());
        expect(await page.evaluate(drawHighlineGallery)).toBe(true);
      }
      // The gallery compared is marked alike on both targets (the preview page holds a second one).
      const gallery = page.locator(".ad-gallery").first();
      await gallery.evaluate((element) => element.setAttribute("data-compared", ""));
      const take = () => snapshot(page, ["[data-compared]"]);
      const states = { first: await take() };
      await gallery.locator(".ad-gallery__thumb").nth(3).click();
      states.thumbnail = await take();
      await page.keyboard.press("ArrowRight");
      states.arrowRight = await take();
      await gallery.locator(".ad-gallery__stage > img").click();
      await page.keyboard.press("ArrowLeft");
      await page.keyboard.press("ArrowLeft");
      states.stageFocused = await take();
      await gallery.locator(".ad-gallery__nav > button").nth(0).click();
      await gallery.locator(".ad-gallery__nav > button").nth(0).click();
      states.previous = await take();
      await gallery.locator(".ad-gallery__nav > button").nth(1).click();
      states.next = await take();
      return states;
    });
    for (const state of Object.keys(shots.oracle)) expectSame({ oracle: shots.oracle[state], dev: shots.dev[state] }, state);
  });
}

test("a colours band's group driven through the API, after clicks, the arrows, Home and End", async ({ browser, oracleOrigin, devOrigin }) => {
  const css = ".fb-tile-slabs fieldset.ad-optiongroup";
  const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
    await site.open(page, "/collections/florim-atmospheres");
    if (!site.isOracle) await page.evaluate((selector) => window.AFD.parts.swatchGroup(document.querySelector(selector)), css);
    const radios = page.locator(`${css} [role="radio"]`);
    const states = { first: await snapshot(page, [css]) };
    await radios.nth(1).click({ force: true });
    states.unavailable = await snapshot(page, [css]);
    await radios.nth(3).click();
    states.clicked = await snapshot(page, [css]);
    await page.keyboard.press("ArrowRight");
    states.wrapped = await snapshot(page, [css]);
    await page.keyboard.press("End");
    states.end = await snapshot(page, [css]);
    await page.keyboard.press("Home");
    states.home = await snapshot(page, [css]);
    return states;
  });
  for (const state of Object.keys(shots.oracle)) expectSame({ oracle: shots.oracle[state], dev: shots.dev[state] }, state);
});

/**
 * Runs in a theme page: the colours band's slab group driven through the API as TileColours holds it (its choice is the
 * band's: `value`, `onValueChange`), and the surfaces' radios given TileColours's rule: the slabs of the surface chosen,
 * and a colour that surface marks unavailable moved to the first it offers (`update`). collection.js's work, played here.
 */
function holdColoursBand() {
  const { AFD } = window;
  const band = document.querySelector('[data-afd="TileColours"]');
  const { explorer, slabs, legend } = AFD.island(band);
  const options = slabs[explorer.surfaces[0].id] ?? [];
  let colour = AFD.lib.parts.firstChoice(options) ?? explorer.colours[0]?.id ?? "";
  let handle = null;
  handle = AFD.parts.swatchGroup(band.querySelector(".fb-tile-slabs fieldset.ad-optiongroup"), {
    legend,
    options,
    size: "lg",
    max: Math.max(options.length, 1),
    value: colour,
    imageSizes: "slabs",
    onValueChange(value) {
      colour = value;
      handle.update({ value });
    },
  });
  const surfaces = Array.from(band.querySelectorAll('.fb-tile-colours__detail fieldset.ad-optiongroup [role="radio"]'));
  surfaces.forEach((radio, index) =>
    radio.addEventListener("click", () => {
      const next = slabs[explorer.surfaces[index].id] ?? [];
      if (next.find((option) => option.value === colour)?.status === "unavailable") colour = AFD.lib.parts.firstChoice(next) ?? colour;
      handle.update({ options: next, max: Math.max(next.length, 1), value: colour });
    }),
  );
  return surfaces.length;
}

for (const [lang, prefix] of LANGS) {
  test(`${lang}: a colours band's group given another surface's slabs (update), as React swaps them`, async ({ browser, oracleOrigin, devOrigin }) => {
    const css = ".fb-tile-slabs fieldset.ad-optiongroup";
    const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
      await site.open(page, `${prefix}/collections/florim-atmospheres`);
      if (!site.isOracle) {
        await page.evaluate(() => window.AFD.messages());
        expect(await page.evaluate(holdColoursBand)).toBe(5);
      }
      const slab = (index) => page.locator(`${css} [role="radio"]`).nth(index);
      const surface = (index) => page.locator('.fb-tile-colours__detail fieldset.ad-optiongroup [role="radio"]').nth(index);
      const states = {};
      await slab(3).click();
      states.colour = await snapshot(page, [css]);
      // Matte - R10 marks the fourth colour unavailable: the choice moves to the first it offers.
      await surface(3).click();
      states.surfaceMovesChoice = await snapshot(page, [css]);
      await surface(2).click();
      states.surfaceAllAvailable = await snapshot(page, [css]);
      await slab(6).click();
      await surface(0).click();
      states.backToFirst = await snapshot(page, [css]);
      await slab(0).focus();
      await page.keyboard.press("ArrowRight");
      states.arrow = await snapshot(page, [css]);
      return states;
    });
    for (const state of Object.keys(shots.oracle)) expectSame({ oracle: shots.oracle[state], dev: shots.dev[state] }, state);
  });
}

for (const sitePath of ["/products/fantini-nostromo-24028436", "/en/products/fantini-nostromo-24028436", "/collections/florim-araldica", "/en/collections/kronos-rocks"]) {
  test(`${sitePath}: the technical table's disclosure opened, and closed again`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
      await site.open(page, sitePath);
      const button = page.locator(".fb-collection-disclosure .ad-accordion__btn");
      await button.click();
      const open = await snapshot(page, [".fb-collection-disclosure"]);
      await page.keyboard.press("Enter");
      return { open, closed: await snapshot(page, [".fb-collection-disclosure"]) };
    });
    expectSame({ oracle: shots.oracle.open, dev: shots.dev.open }, "open");
    expectSame({ oracle: shots.oracle.closed, dev: shots.dev.closed }, "closed");
  });
}
