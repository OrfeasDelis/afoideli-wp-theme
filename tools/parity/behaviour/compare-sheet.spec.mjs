// Structural comparisons of the product sheet (sheet.js with parts.js) with what React draws: the sheet (stage, caption,
// panel) and its technical disclosure after every step of a visitor's flow, on sheets of every kind the pack holds, in
// both languages where the scripts draw words (the status line, the announcement, the parts' readout and notes), and at
// phone width. Before any step: the page's main, which the scripts leave as the server drew it, but for the enquiry band
// (enquiry-form.js's; its form carries the pack's data-afd-form) and the files' list beside the technical disclosure (a
// file the build emitted is the theme's assets/media/… in the pack, SPEC 3.1, which tree.mjs does not map back); the
// disclosure itself is compared. Zero differences is the bar.
import { both, expect, test } from "./fixtures.mjs";
import { differences, snapshot } from "./tree.mjs";

function expectSame(shots, label = "") {
  expect(shots.oracle.roots.length, "the oracle drew what is compared").toBeGreaterThan(0);
  const found = differences(shots.oracle, shots.dev);
  test.info().annotations.push({ type: "differences", description: `${label ? `${label}: ` : ""}${found.length}` });
  expect(found, `${found.length} differences${label ? ` (${label})` : ""}:\n${found.slice(0, 40).join("\n")}`).toEqual([]);
}

const SHEET = [".fb-product-sheet", ".fb-collection-disclosure"];
const PHONE = { width: 390, height: 844 };

const groupOf = (page, index) => page.locator(".fb-product-options > fieldset.ad-optiongroup, .fb-product-axes > fieldset.ad-optiongroup").nth(index);
const radio = (page, group, index) => groupOf(page, group).locator('[role="radio"]').nth(index);
const more = (page, group) => groupOf(page, group).locator(".ad-swatches__more");
const thumb = (page, index) => page.locator(".fb-product-stage .ad-gallery__thumb").nth(index);
const nav = (page, index) => page.locator(".fb-product-stage .ad-gallery__nav > button").nth(index);
const press = (key) => (page) => page.keyboard.press(key);

/** Each flow: a sheet of one kind, and the steps a visitor takes there. */
const FLOWS = [
  {
    kind: "a gallery whose finishes name photographs, two the same; the rest; the finish chosen again",
    path: "/products/wow-design-vestige-vestige-pixel",
    langs: ["el", "en"],
    phone: true,
    steps: [
      (p) => thumb(p, 3).click(),
      (p) => radio(p, 0, 0).click(),
      (p) => thumb(p, 0).click(),
      press("ArrowRight"),
      (p) => more(p, 0).click(),
      (p) => radio(p, 0, 8).click(),
      (p) => thumb(p, 5).click(),
      (p) => more(p, 0).click(),
      (p) => radio(p, 0, 0).focus(),
      press("ArrowLeft"),
      press("End"),
      press("Home"),
      (p) => nav(p, 0).click(),
      (p) => nav(p, 1).click(),
    ],
  },
  {
    kind: "a gallery whose first finish has no photograph; captions",
    path: "/products/ceramica-cielo-itaca-floor-standing-bidet",
    langs: ["el", "en"],
    steps: [(p) => thumb(p, 1).click(), (p) => radio(p, 0, 0).click(), (p) => thumb(p, 2).click(), (p) => thumb(p, 0).click(), (p) => radio(p, 0, 3).click(), press("ArrowRight")],
  },
  {
    kind: "a gallery opening on its second photograph",
    path: "/products/ceramica-cielo-itaca-oval-washbasin",
    langs: ["el"],
    steps: [(p) => thumb(p, 0).click(), (p) => radio(p, 0, 0).click(), (p) => nav(p, 1).click()],
  },
  {
    kind: "a sheet that opens on the product's own photograph",
    path: "/products/inda-testadura-caravaggio-free",
    langs: ["el", "en"],
    steps: [(p) => radio(p, 0, 0).focus(), press("ArrowRight"), (p) => thumb(p, 0).click(), (p) => radio(p, 0, 1).click(), (p) => more(p, 0).click(), (p) => radio(p, 0, 9).click(), (p) => thumb(p, 12).click(), (p) => more(p, 0).click()],
  },
  {
    kind: "three groups of small chips, no finish photograph, opening on the product",
    path: "/products/ceramica-cielo-ares-cabinet-unit-with-washbasin",
    langs: ["el", "en"],
    phone: true,
    steps: [
      (p) => radio(p, 0, 2).click(),
      (p) => radio(p, 1, 1).click(),
      (p) => more(p, 0).click(),
      (p) => radio(p, 0, 9).click(),
      (p) => thumb(p, 2).click(),
      (p) => radio(p, 0, 9).click(),
      press("ArrowDown"),
      (p) => more(p, 0).click(),
      press("Shift+Tab"),
      (p) => radio(p, 2, 4).click(),
      press("ArrowRight"),
      (p) => thumb(p, 0).click(),
    ],
  },
  {
    kind: "the unknown finish, the photograph's rows, a stage not contained",
    path: "/products/dave-cabinet-highline",
    langs: ["el", "en"],
    steps: [(p) => thumb(p, 2).click(), (p) => radio(p, 0, 1).click(), (p) => radio(p, 0, 0).click(), press("ArrowRight"), (p) => thumb(p, 4).focus(), press("ArrowRight"), press("ArrowLeft")],
  },
  {
    kind: "finishes by name and articles sold separately",
    path: "/products/fima-slide-f5801",
    langs: ["el", "en"],
    steps: [(p) => radio(p, 0, 3).click(), (p) => radio(p, 1, 3).click(), (p) => radio(p, 0, 3).click(), (p) => more(p, 1).click(), (p) => radio(p, 1, 6).click(), press("ArrowRight"), (p) => more(p, 1).click()],
  },
  {
    kind: "finishes by name in a gallery whose photographs they name",
    path: "/products/florim-araldica-blasone",
    langs: ["el"],
    steps: [(p) => radio(p, 0, 2).click(), (p) => thumb(p, 3).click(), press("ArrowLeft"), (p) => radio(p, 0, 1).focus(), press("End")],
  },
  {
    kind: "a gallery whose finishes name no photograph",
    path: "/products/ceramica-cielo-enjoy-ejbi",
    langs: ["el"],
    steps: [(p) => radio(p, 0, 2).click(), (p) => thumb(p, 2).click(), (p) => radio(p, 0, 2).click()],
  },
  {
    kind: "the parts of a finish, a pair the maker does not list",
    path: "/products/decor-walther-accessories-kr-tab",
    langs: ["el", "en"],
    phone: true,
    steps: [(p) => radio(p, 0, 1).click(), (p) => radio(p, 1, 3).click(), (p) => radio(p, 0, 7).click(), press("ArrowRight"), (p) => radio(p, 1, 0).click(), (p) => thumb(p, 4).click(), (p) => radio(p, 0, 3).click(), (p) => radio(p, 1, 3).click(), press("Home")],
  },
  {
    kind: "the parts of a finish, unnamed parts",
    path: "/products/decor-walther-accessories-brownie-ssp",
    langs: ["el", "en"],
    steps: [(p) => radio(p, 1, 1).click(), (p) => radio(p, 0, 3).click(), press("ArrowLeft"), (p) => thumb(p, 3).click()],
  },
  {
    kind: "the parts of a finish, three parts",
    path: "/products/decor-walther-accessories-stone-hte",
    langs: ["el"],
    steps: [(p) => radio(p, 2, 3).click(), (p) => radio(p, 0, 1).click(), press("ArrowLeft"), (p) => radio(p, 1, 1).click()],
  },
  {
    kind: "one photograph with its caption, one group and its rest, the technical disclosure",
    path: "/products/fantini-nostromo-24028436",
    langs: ["el", "en"],
    steps: [
      (p) => radio(p, 0, 2).click(),
      (p) => radio(p, 0, 0).click(),
      (p) => p.locator(".fb-collection-disclosure .ad-accordion__btn").click(),
      (p) => more(p, 0).click(),
      (p) => radio(p, 0, 9).click(),
      (p) => more(p, 0).click(),
      (p) => p.locator(".fb-collection-disclosure .ad-accordion__btn").click(),
    ],
  },
  {
    kind: "no photograph, two groups",
    path: "/products/ceramica-sant-agostino-lunaris-battiscopa-60",
    langs: ["el", "en"],
    steps: [(p) => radio(p, 1, 1).click(), (p) => radio(p, 0, 2).click(), press("ArrowRight")],
  },
  {
    kind: "the caption following the photograph",
    path: "/products/ceramica-cielo-itaca-fitting-bidet-dispenser",
    langs: ["el", "en"],
    steps: [(p) => thumb(p, 1).click(), press("ArrowLeft"), (p) => radio(p, 0, 4).click(), (p) => nav(p, 1).click()],
  },
  {
    kind: "no options",
    path: "/products/4design-bark-ash",
    langs: ["el", "en"],
    steps: [],
  },
];

for (const flow of FLOWS) {
  const runs = [
    ...flow.langs.map((lang) => ({ lang, viewport: undefined })),
    ...(flow.phone ? [{ lang: "el", viewport: PHONE }] : []),
  ];
  for (const { lang, viewport } of runs) {
    const label = `${lang}${viewport ? ", phone" : ""}`;
    test(`${label}: ${flow.kind} (${flow.path}): the sheet after each step`, async ({ browser, oracleOrigin, devOrigin }) => {
      const shots = await both(
        browser,
        { oracleOrigin, devOrigin },
        async (page, site) => {
          await site.open(page, `${lang === "en" ? "/en" : ""}${flow.path}`);
          await page.mouse.move(0, 0);
          const states = [await snapshot(page, ["main > :not(section#enquiry):not(section#documents)", ".fb-collection-disclosure"])];
          for (const step of flow.steps) {
            await step(page);
            // A change is drawn once the site's words are there: wait for them on the theme.
            if (!site.isOracle) await page.evaluate(() => window.AFD.messages());
            states.push(await snapshot(page, SHEET));
          }
          return states;
        },
        viewport === undefined ? {} : { viewport },
      );
      expect(shots.dev.length).toBe(shots.oracle.length);
      shots.oracle.forEach((oracle, index) => expectSame({ oracle, dev: shots.dev[index] }, index === 0 ? "main, before any step" : `after step ${index}`));
    });
  }
}
