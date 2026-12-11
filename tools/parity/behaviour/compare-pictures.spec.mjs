// Structural comparisons of what pictures mark once they have loaded: a page's picture frames (Media's contained frames,
// the gallery's stage and thumbnails, the swatch chips), each with its picture, serialised as trees (tree.mjs) after the
// same pictures loaded on both targets, the Node site's components (ContainedImage, ChipImage, TrimProbe) against
// pictures.js. Every address of the picture store is answered on both targets with the same bytes: a test picture chosen
// by the address (pictures-fixtures.mjs), so that each page holds cut-outs, light objects, photographs, transparent
// grounds, renders and drawings side by side. Zero differences is the bar: on each kind of page, in both languages, on a
// phone, with the stage moving on to other pictures, with folded renders once shown, and on the results page, whose
// cards the theme draws in the browser. The slabs are compared with pictures the Node site's chip judges alike on its
// part and on the part shown; with the others, the comparison must find exactly the known difference (NODE_SHRUNK).
import { both, expect, test } from "./fixtures.mjs";
import { differences, snapshot } from "./tree.mjs";
import { answerPictures, EXPECTED, FRAMES, loadPictures, marked, marksOf, NODE_SHRUNK, pictureAddresses, regionFree, rotated, showOnStage } from "./pictures-fixtures.mjs";

const WIDE = { width: 1440, height: 900 };
const NARROWER = { width: 1000, height: 900 };
const PHONE = { width: 390, height: 844 };

function expectSame(shots, label = "") {
  expect(shots.oracle.roots.length, "the oracle drew what is compared").toBeGreaterThan(0);
  const found = differences(shots.oracle, shots.dev);
  test.info().annotations.push({ type: "differences", description: `${label ? `${label}: ` : ""}${found.length} of ${shots.oracle.roots.length} frames` });
  expect(found, `${found.length} differences${label ? ` (${label})` : ""}:\n${found.slice(0, 40).join("\n")}`).toEqual([]);
}

/**
 * Opens the page on both targets, every store address answered (`every`, `chosen` first), brings its pictures in and
 * serialises its frames as `loaded`; `act(page, site)` may go on and return more snapshots by name.
 */
function compare(browser, origins, sitePath, { viewport = WIDE, every = rotated, chosen = new Map(), act } = {}) {
  return both(
    browser,
    origins,
    async (page, site) => {
      await site.open(page, sitePath);
      await page.waitForFunction(() => !(window.AFD && window.AFD.searchPage) || window.AFD.searchPage.ready === true);
      await loadPictures(page);
      await marked(page);
      const shots = { loaded: await snapshot(page, FRAMES), entries: await marksOf(page) };
      if (act) Object.assign(shots, await act(page, site));
      return shots;
    },
    { viewport, setup: (context, site) => answerPictures(context, site, { every, chosen }) },
  );
}

const pick = (shots, name) => ({ oracle: shots.oracle[name], dev: shots.dev[name] });

const PAGES = [
  { label: "a product sheet with a contained stage, thumbnails and finish chips", path: "/products/zucchetti-z95340" },
  { label: "the same in English", path: "/en/products/zucchetti-z95340" },
  { label: "a bathroom-furniture sheet inside the trim test", path: "/products/ceramica-cielo-ares-cabinet-unit-with-washbasin" },
  { label: "a washbasin's sheet of many thumbnails inside the trim test", path: "/products/inda-testadura-raffaello" },
  { label: "a Zebis Smile model's sheet inside the trim test", path: "/products/zebis-smile-100" },
  { label: "a fittings collection of wide renders", path: "/collections/inda-testadura", viewport: NARROWER },
  { label: "the same in English", path: "/en/collections/inda-testadura", viewport: NARROWER },
  { label: "a fittings collection with one wide render", path: "/collections/ceramica-cielo-ares", viewport: NARROWER },
  { label: "Zebis Smile's collection and its charts", path: "/collections/zebis-smile" },
  { label: "a tile collection's slabs", path: "/collections/florim-i-filati", every: regionFree },
  { label: "a collection with Octo X's configurator", path: "/collections/zucchetti-octo-x" },
  { label: "a collection with Itaca's configurator", path: "/collections/ceramica-cielo-itaca" },
  { label: "a listing of model cards", path: "/categories/accessories" },
  { label: "the largest listing", path: "/categories/taps" },
  { label: "a brand page", path: "/brands/zucchetti" },
  { label: "a brand page in English", path: "/en/brands/4design" },
  { label: "the results page's model cards", path: "/search?q=z95" },
  { label: "the results page in English", path: "/en/search?q=z95" },
];

for (const { label, path, viewport, every } of PAGES) {
  test(`${path}: ${label}`, async ({ browser, oracleOrigin, devOrigin }) => {
    test.setTimeout(240_000);
    const shots = await compare(browser, { oracleOrigin, devOrigin }, path, { viewport, every });
    expect(shots.oracle.entries.filter((entry) => entry.loaded).length, "pictures loaded on the oracle").toBeGreaterThan(0);
    expect(shots.dev.entries.filter((entry) => entry.loaded).length, "the same pictures loaded on the theme").toBe(shots.oracle.entries.filter((entry) => entry.loaded).length);
    expect(shots.oracle.entries.some((entry) => entry.frame.length > 0 || entry.trim || entry.contain), "something is marked").toBe(true);
    expectSame(pick(shots, "loaded"));
  });
}

test("on a phone: a product sheet's chips and stage, and a tile collection's slabs", async ({ browser, oracleOrigin, devOrigin }) => {
  test.setTimeout(240_000);
  expectSame(pick(await compare(browser, { oracleOrigin, devOrigin }, "/products/zucchetti-z95340", { viewport: PHONE }), "loaded"), "sheet");
  expectSame(pick(await compare(browser, { oracleOrigin, devOrigin }, "/collections/florim-i-filati", { viewport: PHONE, every: regionFree }), "loaded"), "slabs");
});

test("the trim test's stage moving on: a render, a wider render, a drawing, a photograph, and back", async ({ browser, oracleOrigin, devOrigin }) => {
  test.setTimeout(240_000);
  const path = "/products/ceramica-cielo-ares-cabinet-unit-with-washbasin";
  const { stage, thumbs } = pictureAddresses(path);
  const chosen = new Map([
    [stage[0], "render"],
    [thumbs[1], "renderWide"],
    [thumbs[2], "drawing"],
    [thumbs[3], "photo"],
  ]);
  const shots = await compare(browser, { oracleOrigin, devOrigin }, path, {
    chosen,
    act: async (page) => {
      const steps = {};
      for (const [name, address] of [
        ["wider", thumbs[1]],
        ["drawing", thumbs[2]],
        ["photograph", thumbs[3]],
        ["back", stage[0]],
      ]) {
        await showOnStage(page, address);
        steps[name] = await snapshot(page, FRAMES);
      }
      return steps;
    },
  });
  for (const step of ["loaded", "wider", "drawing", "photograph", "back"]) expectSame(pick(shots, step), step);
});

test("a Smile model's stage moving on to its drawing", async ({ browser, oracleOrigin, devOrigin }) => {
  const path = "/products/zebis-smile-100";
  const { stage, thumbs } = pictureAddresses(path);
  const shots = await compare(browser, { oracleOrigin, devOrigin }, path, {
    chosen: new Map([
      [stage[0], "photo"],
      [thumbs[2], "drawing"],
    ]),
    act: async (page) => {
      await showOnStage(page, thumbs[2]);
      return { drawing: await snapshot(page, FRAMES) };
    },
  });
  expectSame(pick(shots, "loaded"), "photograph");
  expectSame(pick(shots, "drawing"), "drawing");
});

test("a fittings collection's folded renders, once «Εμφάνιση όλων» shows them", async ({ browser, oracleOrigin, devOrigin }) => {
  test.setTimeout(240_000);
  const shots = await compare(browser, { oracleOrigin, devOrigin }, "/collections/inda-testadura", {
    viewport: NARROWER,
    act: async (page) => {
      await page.locator("#products details.fb-rest > summary").first().click();
      await loadPictures(page);
      await marked(page);
      return { opened: await snapshot(page, FRAMES), openedEntries: await marksOf(page) };
    },
  });
  expect(shots.oracle.openedEntries.filter((entry) => entry.loaded).length).toBeGreaterThan(shots.oracle.entries.filter((entry) => entry.loaded).length);
  expectSame(pick(shots, "opened"), "opened");
});

test("the known difference: slabs whose pictures the Node site judges on another part differ in exactly those marks", async ({ browser, oracleOrigin, devOrigin }) => {
  const shots = await compare(browser, { oracleOrigin, devOrigin }, "/collections/florim-i-filati");
  const chips = shots.oracle.entries.filter((entry) => entry.role === "chip");
  expect(chips.every((entry) => entry.slab && entry.rendered && entry.loaded)).toBe(true);
  const expected = [];
  chips.forEach((entry, index) => {
    const name = rotated(entry.address);
    const node = new Set(NODE_SHRUNK[name]);
    const theme = new Set(EXPECTED[name].slab);
    for (const mark of ["data-cutout", "data-ground"]) {
      if (node.has(mark) !== theme.has(mark)) expected.push(`span.ad-swatch__chip[${index}] @${mark}: ${node.has(mark) ? '""' : "null"} ≠ ${theme.has(mark) ? '""' : "null"}`);
    }
  });
  const found = differences(shots.oracle.loaded, shots.dev.loaded);
  test.info().annotations.push({ type: "known differences", description: `${found.length} marks on ${new Set(found.map((line) => line.split(" ")[0])).size} of ${chips.length} slabs` });
  expect(expected.length, "the pictures include some the Node site judges on another part").toBeGreaterThan(0);
  expect([...found].sort()).toEqual([...expected].sort());
});
