// The product sheet (sheet.js; components/templates/product, components/site/FinishLink) as a visitor uses it, on sheets
// of every kind the pack holds: the one selection the stage and the finishes share (a finish chosen shows its
// photograph, or the status line says it has none; a photograph chosen selects the finish that shows it, keeping the
// current one when it shows it too; the finish already chosen brings its photograph back), the stage opening on the
// first finish's photograph or on the product's own (`opens: "product"`), several groups holding one choice, the
// caption following the photograph, the articles sold separately holding their own choice, the finishes chosen one
// part at a time; by mouse and keyboard, in both languages, and at phone width.
import { expect, test, words } from "./fixtures.mjs";

const LANGS = [
  ["el", ""],
  ["en", "/en"],
];

// The picture store is out of reach from the test machine: its pictures are answered with a small stub.
test.beforeEach(async ({ context, site }) => {
  await site.stubPictures(context);
});

const groups = (page) => page.locator(".fb-product-options > fieldset.ad-optiongroup, .fb-product-axes > fieldset.ad-optiongroup");
const radiosOf = (page, group) => groups(page).nth(group).locator('[role="radio"]');
const status = (page) => page.locator(".fb-product-options > p.fb-product-status");
const counter = (page) => page.locator(".fb-product-stage .ad-gallery__counter");
const thumb = (page, index) => page.locator(".fb-product-stage .ad-gallery__thumb").nth(index);

/** The status line's words for a notice (site.finishLink). */
const notice = (lang, kind, finish) => words(lang).site.finishLink[kind].replace("{finish}", finish);

/**
 * Each group's checked radio (-1: none) and tab stop. The theme draws a change once the site's words are there (they load
 * at the visitor's first sign of use): on the theme the state is read once they are; on the Node site there is no wait.
 */
const choices = async (page) => {
  await page.evaluate(() => (window.AFD && window.AFD.messages ? window.AFD.messages().catch(() => undefined) : undefined));
  return groups(page).evaluateAll((all) =>
    all.map((fieldset) => {
      const radios = Array.from(fieldset.querySelectorAll('[role="radio"]'));
      return {
        checked: radios.findIndex((radio) => radio.getAttribute("aria-checked") === "true"),
        stop: radios.findIndex((radio) => radio.getAttribute("tabindex") === "0"),
        output: fieldset.querySelector(":scope > legend > output")?.textContent ?? "",
      };
    }),
  );
};

for (const [lang, prefix] of LANGS) {
  test(`${lang}: a finish chosen shows its photograph and the status line says so; a photograph chosen selects its finish`, async ({ page, site }) => {
    await site.open(page, `${prefix}/products/wow-design-vestige-vestige-pixel`);
    await expect(counter(page)).toHaveText("1 / 8");
    await expect(status(page)).toHaveText("");
    expect((await choices(page))[0]).toEqual({ checked: 0, stop: 0, output: "Carrara" });
    await radiosOf(page, 0).nth(3).click();
    await expect(counter(page)).toHaveText("4 / 8");
    await expect(thumb(page, 3)).toHaveAttribute("aria-current", "true");
    await expect(status(page)).toHaveText(notice(lang, "shown", "Bluette"));
    expect((await choices(page))[0]).toEqual({ checked: 3, stop: 3, output: "Bluette" });
    // The gallery's choice moves the finish; the gallery announces its own move, not the finish's.
    await thumb(page, 1).click();
    await expect(status(page)).toHaveText(notice(lang, "shown", "Arabescato"));
    expect((await choices(page))[0]).toEqual({ checked: 1, stop: 1, output: "Arabescato" });
    const announced = await page.locator(".fb-product-stage p.ad-sr[aria-live]").textContent();
    expect(announced).toContain("2");
    await radiosOf(page, 0).nth(5).click();
    await expect(counter(page)).toHaveText("6 / 8");
    await expect(page.locator(".fb-product-stage p.ad-sr[aria-live]")).toHaveText(announced ?? "");
  });
}

test("two finishes show the same photograph: choosing it in the gallery keeps the current one; the finish already chosen brings its photograph back", async ({ page, site }) => {
  await site.open(page, "/products/wow-design-vestige-vestige-pixel");
  await page.locator(".fb-product-options .ad-swatches__more").click();
  // Sagano R11, in the rest, shows the sixth photograph, as Sagano does.
  await radiosOf(page, 0).nth(8).click();
  await expect(counter(page)).toHaveText("6 / 8");
  await thumb(page, 0).click();
  await expect(counter(page)).toHaveText("1 / 8");
  expect((await choices(page))[0].output).toBe("Carrara");
  await radiosOf(page, 0).nth(8).click();
  await thumb(page, 5).click();
  expect((await choices(page))[0]).toEqual({ checked: 8, stop: 8, output: "Sagano R11" });
  await expect(status(page)).toHaveText(notice("el", "shown", "Sagano R11"));
  // A thumbnail shows another photograph; the finish's own photograph comes back when it is chosen again.
  await thumb(page, 2).click();
  await expect(counter(page)).toHaveText("3 / 8");
  expect((await choices(page))[0].output).toBe("Tivolino");
  await radiosOf(page, 0).nth(2).click();
  await thumb(page, 7).click();
  await expect(counter(page)).toHaveText("8 / 8");
  expect((await choices(page))[0].output).toBe("Bluette R11");
  await radiosOf(page, 0).nth(7).click();
  await expect(counter(page)).toHaveText("8 / 8");
  await thumb(page, 4).click();
  expect((await choices(page))[0].output).toBe("Brescia");
  await radiosOf(page, 0).nth(4).click();
  await expect(counter(page)).toHaveText("5 / 8");
  await thumb(page, 0).click();
  await radiosOf(page, 0).nth(0).click();
  await expect(counter(page)).toHaveText("1 / 8");
  await expect(status(page)).toHaveText(notice("el", "shown", "Carrara"));
  // The rest hidden again with its option chosen: the tab stop goes to the first.
  await radiosOf(page, 0).nth(8).click();
  await page.locator(".fb-product-options .ad-swatches__more").click();
  await expect.poll(async () => (await choices(page))[0]).toEqual({ checked: 8, stop: 0, output: "Sagano R11" });
});

test("a finish without a photograph: the status line says so and the stage stays; a photograph no finish shows leaves the finish and clears the line", async ({ page, site }) => {
  // The first finish (Terra) shows no photograph; others show the second and third.
  await site.open(page, "/products/ceramica-cielo-itaca-floor-standing-bidet");
  await expect(counter(page)).toHaveText("1 / 3");
  await expect(status(page)).toHaveText("");
  const first = await choices(page);
  expect(first[0].checked).toBe(0);
  await thumb(page, 1).click();
  await expect(counter(page)).toHaveText("2 / 3");
  const shownFinish = (await choices(page)).find((group) => group.checked >= 0);
  expect(shownFinish?.output).not.toBe(first[0].output);
  await expect(status(page)).toHaveText(notice("el", "shown", shownFinish?.output ?? ""));
  // The finish without a photograph: the stage stays where it is.
  await radiosOf(page, 0).nth(0).click();
  await expect(counter(page)).toHaveText("2 / 3");
  await expect(status(page)).toHaveText(notice("el", "none", first[0].output));
  // The first photograph no finish shows: the finish stays, the line empties.
  await thumb(page, 0).click();
  await expect(counter(page)).toHaveText("1 / 3");
  await expect(status(page)).toHaveText("");
  expect((await choices(page))[0].checked).toBe(0);
});

test("the stage opens on the first finish's photograph, which may not be the gallery's first", async ({ page, site }) => {
  await site.open(page, "/products/ceramica-cielo-itaca-oval-washbasin");
  await expect(counter(page)).toHaveText("2 / 3");
  await expect(thumb(page, 1)).toHaveAttribute("aria-current", "true");
  await expect(status(page)).toHaveText("");
  await thumb(page, 0).click();
  await expect(counter(page)).toHaveText("1 / 3");
});

for (const [lang, prefix] of LANGS) {
  test(`${lang}: a sheet that opens on the product's own photograph: no finish chosen until the visitor chooses one`, async ({ page, site }) => {
    // Bathroom furniture (opens: "product"): ten finishes, each with a photograph from the fourth on.
    await site.open(page, `${prefix}/products/inda-testadura-caravaggio-free`);
    await expect(counter(page)).toHaveText("1 / 13");
    expect((await choices(page))[0]).toEqual({ checked: -1, stop: 0, output: "" });
    await expect(status(page)).toHaveText("");
    // Tab enters at the first option; the arrows choose.
    await radiosOf(page, 0).nth(0).focus();
    await page.keyboard.press("ArrowRight");
    await expect(radiosOf(page, 0).nth(1)).toBeFocused();
    await expect(counter(page)).toHaveText("5 / 13");
    const name = (await choices(page))[0].output;
    await expect(status(page)).toHaveText(notice(lang, "shown", name));
    // The product's own photographs show no finish: the finish stays.
    await thumb(page, 0).click();
    await expect(counter(page)).toHaveText("1 / 13");
    await expect(status(page)).toHaveText("");
    expect((await choices(page))[0].output).toBe(name);
    // The checked radio, chosen again, brings its photograph back.
    await radiosOf(page, 0).nth(1).click();
    await expect(counter(page)).toHaveText("5 / 13");
  });
}

test("several groups hold one choice: a finish chosen in one leaves the others without a choice, their tab stop on their first", async ({ page, site }) => {
  // Three groups (27, 18 and 5 options), small chips, four each then «Εμφάνιση όλων»; the last shows its five.
  await site.open(page, "/products/ceramica-cielo-ares-cabinet-unit-with-washbasin");
  expect(await choices(page)).toEqual([
    { checked: -1, stop: 0, output: "" },
    { checked: -1, stop: 0, output: "" },
    { checked: -1, stop: 0, output: "" },
  ]);
  await expect(groups(page).nth(0).locator(".ad-swatch--sm")).toHaveCount(27);
  await expect(groups(page).nth(2).locator(".ad-swatches__more")).toHaveCount(0);
  await radiosOf(page, 1).nth(2).click();
  let state = await choices(page);
  expect(state[0]).toEqual({ checked: -1, stop: 0, output: "" });
  expect(state[1].checked).toBe(2);
  await expect(status(page)).toHaveText(notice("el", "none", state[1].output));
  await radiosOf(page, 2).nth(4).click();
  state = await choices(page);
  expect(state[1]).toEqual({ checked: -1, stop: 0, output: "" });
  expect(state[2]).toMatchObject({ checked: 4, stop: 4 });
  // Keys in one group choose there; Tab passes to the next group's tab stop.
  await page.keyboard.press("ArrowRight");
  await expect(radiosOf(page, 2).nth(0)).toBeFocused();
  await groups(page).nth(0).locator(".ad-swatches__more").click();
  await radiosOf(page, 0).nth(20).click();
  state = await choices(page);
  expect(state[0]).toMatchObject({ checked: 20, stop: 20 });
  expect(state[2]).toEqual({ checked: -1, stop: 0, output: "" });
  await page.keyboard.press("Tab");
  await expect(groups(page).nth(0).locator(".ad-swatches__more")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(radiosOf(page, 1).nth(0)).toBeFocused();
});

test("the articles sold separately hold their own choice, nothing chosen at first, and never touch the finish or the status line", async ({ page, site }) => {
  // Six finishes by name, then eight handles: small chips, four, then the rest.
  await site.open(page, "/products/fima-slide-f5801");
  const before = await choices(page);
  expect(before[0].checked).toBe(0);
  expect(before[1]).toEqual({ checked: -1, stop: 0, output: "" });
  await radiosOf(page, 1).nth(2).click();
  let state = await choices(page);
  expect(state[0]).toEqual(before[0]);
  expect(state[1].checked).toBe(2);
  await expect(status(page)).toHaveText("");
  // Chosen again: still nothing on the status line.
  await radiosOf(page, 1).nth(2).click();
  await expect(status(page)).toHaveText("");
  await radiosOf(page, 0).nth(3).click();
  state = await choices(page);
  expect(state[1].checked).toBe(2);
  await expect(status(page)).toHaveText(notice("el", "none", state[0].output));
  await page.keyboard.press("ArrowLeft");
  expect((await choices(page))[0].checked).toBe(2);
  expect((await choices(page))[1].checked).toBe(2);
});

for (const [lang, prefix] of LANGS) {
  test(`${lang}: the finish chosen one part at a time: a pair the maker does not list is asked for`, async ({ page, site }) => {
    await site.open(page, `${prefix}/products/decor-walther-accessories-kr-tab`);
    const readout = page.locator(".fb-product-axes > p.fb-product-axes__readout");
    const ask = words(lang).ds.onRequest;
    await expect(readout).toHaveText("Crystal clear / Chrome · 0942456");
    expect(await choices(page)).toEqual([
      { checked: 0, stop: 0, output: "Crystal clear" },
      { checked: 0, stop: 0, output: "Chrome" },
    ]);
    await radiosOf(page, 0).nth(1).click();
    await expect(readout).toHaveText("Pink / Chrome · 0942461");
    // Pink is not listed with Matte Black: that handle reads «Κατόπιν ερωτήματος», and can be chosen.
    await expect(radiosOf(page, 1).nth(3)).toHaveText(`Matte Black · ${ask}`);
    await radiosOf(page, 1).nth(3).click();
    await expect(readout).toHaveText(`Pink / Matte Black · ${ask}`);
    expect((await choices(page))[1]).toEqual({ checked: 3, stop: 3, output: "Matte Black" });
    await expect(radiosOf(page, 0).nth(0)).toHaveText("Crystal clear");
    await expect(radiosOf(page, 0).nth(1)).toHaveText(`Pink · ${ask}`);
    // The keys move through the parts as through any group.
    await page.keyboard.press("ArrowLeft");
    await expect(readout).toHaveText("Pink / 24-karat matte gold · 0942661");
    await radiosOf(page, 0).nth(4).focus();
    await page.keyboard.press("ArrowRight");
    await expect(radiosOf(page, 0).nth(5)).toBeFocused();
    await expect(readout).toHaveText(/^Capri Blue \/ 24-karat matte gold · \d+$/u);
  });
}

test("the finish parts with the legends «Επιλογή 1», «Επιλογή 2», and with three parts", async ({ page, site }) => {
  await site.open(page, "/products/decor-walther-accessories-brownie-ssp");
  const legends = await groups(page).evaluateAll((all) => all.map((fieldset) => fieldset.querySelector("legend")?.firstChild?.textContent));
  expect(legends).toEqual([`${words("el").site.product.axis.replace("{number}", "1")} `, `${words("el").site.product.axis.replace("{number}", "2")} `]);
  const readout = page.locator(".fb-product-axes > p.fb-product-axes__readout");
  const before = await readout.textContent();
  await radiosOf(page, 1).nth(1).click();
  await expect(readout).not.toHaveText(before ?? "");
  await site.open(page, "/products/decor-walther-accessories-stone-hte");
  await expect(groups(page)).toHaveCount(3);
  await radiosOf(page, 2).nth(3).click();
  expect((await choices(page))[2].checked).toBe(3);
  await expect(page.locator(".fb-product-axes > p.fb-product-axes__readout")).toHaveText(/ \/ .* \/ /u);
});

test("the caption under the gallery follows the photograph shown", async ({ page, site }) => {
  await site.open(page, "/products/ceramica-cielo-itaca-fitting-bidet-dispenser");
  const caption = page.locator(".fb-product-stage > p.fb-product-caption");
  await expect(caption).toHaveCount(0);
  await thumb(page, 1).click();
  await expect(caption).toHaveText("Αξεσουάρ για επιδαπέδιο μπιντέ, με οπή βρύσης και θέση για διανομέα");
  await page.keyboard.press("ArrowLeft");
  await expect(caption).toHaveCount(0);
});

test("one photograph, its caption: a finish chosen changes the status line only", async ({ page, site }) => {
  await site.open(page, "/products/fantini-nostromo-24028436");
  const figure = page.locator(".fb-product-stage > figure.fb-product-figure");
  await expect(figure).toHaveCount(1);
  const before = await figure.innerHTML();
  await radiosOf(page, 0).nth(1).click();
  await expect(status(page)).toHaveText(notice("el", "none", "Matt Black"));
  await radiosOf(page, 0).nth(0).click();
  await expect(status(page)).toHaveText(notice("el", "shown", "Chrome"));
  expect(await figure.innerHTML()).toBe(before);
});

test("no photograph: the placeholder stays; two groups still hold one choice", async ({ page, site }) => {
  await site.open(page, "/products/ceramica-sant-agostino-lunaris-battiscopa-60");
  await expect(page.locator(".fb-product-stage .ad-media--empty")).toHaveCount(1);
  await radiosOf(page, 1).nth(1).click();
  await expect(status(page)).toHaveText(notice("el", "none", (await choices(page))[1].output));
  expect((await choices(page))[0].checked).toBe(-1);
  await expect(page.locator(".fb-product-stage .ad-media--empty")).toHaveCount(1);
});

test("a sheet without options, and one whose options are the parts of a finish, hold no status line", async ({ page, site }) => {
  await site.open(page, "/products/4design-bark-ash");
  await expect(page.locator(".fb-product-options, .fb-product-axes")).toHaveCount(0);
  await expect(page.locator(".fb-product-stage figure img")).toHaveCount(1);
  await site.open(page, "/products/decor-walther-accessories-kr-tab");
  await expect(page.locator(".fb-product-options")).toHaveCount(0);
  await expect(page.locator(".fb-product-status")).toHaveCount(0);
});

test("by keyboard: the gallery's arrows move the finish, the finish's arrows move the stage; focus stays where the visitor is", async ({ page, site }) => {
  await site.open(page, "/products/wow-design-vestige-vestige-pixel");
  await thumb(page, 0).focus();
  await page.keyboard.press("ArrowRight");
  await expect(counter(page)).toHaveText("2 / 8");
  await expect(thumb(page, 0)).toBeFocused();
  expect((await choices(page))[0].output).toBe("Arabescato");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await expect(counter(page)).toHaveText("8 / 8");
  expect((await choices(page))[0]).toEqual({ checked: 7, stop: 7, output: "Bluette R11" });
  await page.locator(".fb-product-options .ad-swatches__more").click();
  await radiosOf(page, 0).nth(7).focus();
  await page.keyboard.press("ArrowRight");
  await expect(radiosOf(page, 0).nth(8)).toBeFocused();
  await expect(counter(page)).toHaveText("6 / 8");
  await page.keyboard.press("Home");
  await expect(counter(page)).toHaveText("1 / 8");
  await page.keyboard.press("Space");
  await expect(status(page)).toHaveText(notice("el", "shown", "Carrara"));
});

test("at phone width the stage and the finishes keep one selection", async ({ page, site }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await site.open(page, "/products/wow-design-vestige-vestige-pixel");
  await radiosOf(page, 0).nth(4).click();
  await expect(counter(page)).toHaveText("5 / 8");
  await thumb(page, 6).click();
  expect((await choices(page))[0].output).toBe("Calatorao");
  await page.locator(".fb-product-stage .ad-gallery__nav > button").nth(1).click();
  await expect(counter(page)).toHaveText("8 / 8");
  await expect(status(page)).toHaveText(notice("el", "shown", "Bluette R11"));
});
