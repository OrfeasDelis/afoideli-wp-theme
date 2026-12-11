// The two configurators (components/pages/configurator) as a visitor uses them, on Itaca's and Octo X's collection
// pages, in both languages: the selection in the address (a choice writes it over the current history entry, keeping
// the page's other parameters and the hash; a reload, back and forward, a pasted link with valid, stale and invented
// values), options the choices so far rule out (unavailable, with their reason, left alone by a click and skipped by the
// arrows), steps that appear and disappear, the summary and the documents that follow, the keyboard (Tab enters each
// step at its choice, the arrows choose, focus stays where it is while the steps redraw), the phone's selection bar,
// saving the selection, and asking about it: on the Node site the page's form takes the request; on the theme the call
// to AFD.enquiry.prefill is checked with a stand-in, the enquiry form's script being another file's.
import fs from "node:fs";
import zlib from "node:zlib";
import { expect as baseExpect, test, words } from "./fixtures.mjs";

// The machine is shared: the Node site answers slowly at times.
const expect = baseExpect.configure({ timeout: 30_000 });
test.describe.configure({ timeout: 180_000 });

const ITACA = "/collections/ceramica-cielo-itaca";
const OCTO = "/collections/zucchetti-octo-x";
const LANGS = [
  ["el", ""],
  ["en", "/en"],
];
const SAVED_LIST_KEY = "afoideli:saved-list:v1";

/** A page island's props as the pack holds them (the configurators' data, the save toggle's item). */
const DATA = new URL("../../../theme/afoideli/data/", import.meta.url);
function islandsOf(lang, key) {
  const index = fs.readFileSync(new URL(`pages-${lang}.idx.php`, DATA), "utf8");
  const quoted = key.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const line = new RegExp(`^'${quoted}' => \\[(\\d+), (\\d+)\\],$`, "mu").exec(index);
  const pack = fs.readFileSync(new URL(`pages-${lang}.pack`, DATA));
  const start = Number(line[1]);
  return JSON.parse(zlib.inflateRawSync(pack.subarray(start, start + Number(line[2]))).toString("utf8")).islands;
}
const itacaData = (lang) => islandsOf(lang, ITACA).ItacaConfigurator[0].data;
const octoData = (lang) => islandsOf(lang, OCTO).OctoXConfigurator[0].data;

/** Opens a configurator's page; on the theme, until the configurator runs (its words loaded, its markup bound). */
async function openConfigurator(page, site, sitePath) {
  await site.open(page, sitePath);
  if (!site.isOracle) await page.waitForFunction(() => window.AFD.configurator !== undefined && window.AFD.configurator.ready === true);
}

const status = (page) => page.locator("#site-config-summary > p.ad-sr[role=status]");
const title = (page) => page.locator("#site-config-summary .site-config__id > h2");
const groups = (page) => page.locator(".site-config__steps > .config-group");
const readout = (page) => page.locator("#site-config-summary .config-readout > div > b");
const legends = (page) =>
  groups(page)
    .locator("legend")
    .evaluateAll((all) => all.map((legend) => Array.from(legend.childNodes).filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.data).join("").trim()));

/** The step whose legend reads `legend` (its own words, before the choice it repeats). */
async function stepNamed(page, legend) {
  const all = await legends(page);
  const index = all.indexOf(legend);
  expect(index, `a step named «${legend}» among ${all.join(", ")}`).toBeGreaterThanOrEqual(0);
  return groups(page).nth(index);
}
const radiosOf = (group) => group.locator('[role="radio"]');
const checkedOf = (group) => group.locator('[role="radio"][aria-checked="true"]');
const address = (page, site) => site.path(page.url());
const exactly = (text) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}$`, "u");

/** The configurator's other words: site.configurator and the component library's. */
const say = (lang) => words(lang).site.configurator;
const ds = (lang) => words(lang).ds;

test.beforeEach(async ({ context, site }) => {
  await site.stubPictures(context);
});

for (const [lang, prefix] of LANGS) {
  test.describe(`${lang}: the selection in the address`, () => {
    test("a choice writes the whole selection over the current history entry, keeping the page's other parameters and its hash", async ({ page, site }) => {
      const words = say(lang);
      const data = itacaData(lang);
      await openConfigurator(page, site, `${prefix}${ITACA}?ref=mail#site-config`);
      const entries = await page.evaluate(() => history.length);
      await expect(status(page)).toHaveText(`${data.products["343"].name}, ${data.overflowCodes.without}`);
      const type = await stepNamed(page, words.type);
      await radiosOf(type).filter({ hasText: words.itaca.types.cabinet }).click();
      await expect.poll(() => address(page, site)).toBe(`${prefix}${ITACA}?ref=mail&t=cabinet&c=floor&w=90&cc=ceramic-bl&cf=lacquer-tl&a=none#site-config`);
      await expect(status(page)).toHaveText(data.products["350"].name);
      expect(await page.evaluate(() => history.length)).toBe(entries);
      // A key the next product does not have leaves the address; one it has takes its place.
      await radiosOf(type).filter({ hasText: words.itaca.types.pedestal }).click();
      await expect.poll(() => address(page, site)).toBe(`${prefix}${ITACA}?ref=mail&t=pedestal&cc=ceramic-bl&a=none#site-config`);
      await radiosOf(type).filter({ hasText: words.itaca.types.onTop }).click();
      await expect.poll(() => address(page, site)).toBe(`${prefix}${ITACA}?ref=mail&t=on-top&cc=ceramic-bl&a=none&o=without#site-config`);
      expect(await page.evaluate(() => history.length)).toBe(entries);
      // Choosing what is chosen changes nothing.
      await radiosOf(type).filter({ hasText: words.itaca.types.onTop }).click();
      await expect.poll(() => address(page, site)).toBe(`${prefix}${ITACA}?ref=mail&t=on-top&cc=ceramic-bl&a=none&o=without#site-config`);
    });

    test("a pasted link: a valid selection shows as given; a stale or invented value reads as the first real option until the first choice completes the address", async ({ page, site }) => {
      const data = octoData(lang);
      const bidet = data.groups.find((group) => group.id === "single-lever-bidet-mixer");
      await openConfigurator(page, site, `${prefix}${OCTO}?fn=bidet&g=nope&m=ZOX564&f=xp91`);
      // Bidet is kept; the group and the model (not a bidet's) are replaced by the first; the finish is kept.
      await expect(status(page)).toHaveText("ZOX379, ZOX379.XP91");
      await expect(page.locator("#site-config-summary .type-body").first()).toHaveText(bidet.label);
      expect(address(page, site)).toBe(`${prefix}${OCTO}?fn=bidet&g=nope&m=ZOX564&f=xp91`);
      const finish = await stepNamed(page, say(lang).finish);
      await expect(checkedOf(finish)).toHaveCount(1);
      await radiosOf(finish).first().click();
      await expect.poll(() => address(page, site)).toBe(`${prefix}${OCTO}?fn=bidet&g=single-lever-bidet-mixer&m=ZOX379&f=x`);
      await expect(status(page)).toHaveText("ZOX379, ZOX379.X");
      // A valid link shows its product in its finish.
      await openConfigurator(page, site, `${prefix}${OCTO}?fn=shower-bath&g=built-in-single-lever-bath-shower-mixer&m=ZOX776&f=xp81`);
      await expect(status(page)).toHaveText("ZOX776, ZOX776.XP81");
      // Values that name nothing: the page's defaults, the address as pasted.
      await openConfigurator(page, site, `${prefix}${ITACA}?t=sideways&c=floor&cc=purple&a=fit&af=gold`);
      await expect(status(page)).toHaveText(`${itacaData(lang).products["343"].name}, ${itacaData(lang).overflowCodes.without}`);
      expect(address(page, site)).toBe(`${prefix}${ITACA}?t=sideways&c=floor&cc=purple&a=fit&af=gold`);
      // a=fit is the oval washbasin's: its finishes' step is there, on its first finish.
      expect(await legends(page)).toContain(say(lang).itaca.fittingFinish);
    });

    test("a reload keeps the choices; back and forward follow the address", async ({ page, site }) => {
      const words = say(lang);
      const data = itacaData(lang);
      await page.setViewportSize({ width: 390, height: 844 });
      await openConfigurator(page, site, `${prefix}${ITACA}`);
      await radiosOf(await stepNamed(page, words.type)).filter({ hasText: words.itaca.types.cabinet }).click();
      await radiosOf(await stepNamed(page, words.itaca.width)).filter({ hasText: "128" }).click();
      const first = `${prefix}${ITACA}?t=cabinet&c=floor&w=128&cc=ceramic-bl&cf=lacquer-tl&a=none`;
      await expect.poll(() => address(page, site)).toBe(first);
      await expect(status(page)).toHaveText(data.products["352"].name);
      // The selection bar's link adds an entry to the history; a choice then replaces that entry.
      const colour = await stepNamed(page, words.itaca.ceramicColour);
      await colour.scrollIntoViewIfNeeded();
      await expect(page.locator(".site-selectionbar")).toBeVisible();
      await page.locator(".site-selectionbar a").click();
      await expect.poll(() => address(page, site)).toBe(`${first}#site-config-summary`);
      await radiosOf(colour).nth(1).click();
      const second = `${prefix}${ITACA}?t=cabinet&c=floor&w=128&cc=ceramic-n&cf=lacquer-tl&a=none#site-config-summary`;
      await expect.poll(() => address(page, site)).toBe(second);
      await expect(checkedOf(colour)).toContainText(data.finishes["ceramic-n"].name);
      await page.goBack();
      await expect.poll(() => address(page, site)).toBe(first);
      await expect(checkedOf(await stepNamed(page, words.itaca.ceramicColour))).toContainText(data.finishes["ceramic-bl"].name);
      await expect(status(page)).toHaveText(data.products["352"].name);
      await page.goForward();
      await expect.poll(() => address(page, site)).toBe(second);
      await expect(checkedOf(await stepNamed(page, words.itaca.ceramicColour))).toContainText(data.finishes["ceramic-n"].name);
      await page.reload();
      if (!site.isOracle) await page.waitForFunction(() => window.AFD.configurator !== undefined && window.AFD.configurator.ready === true);
      await expect(checkedOf(await stepNamed(page, words.itaca.ceramicColour))).toContainText(data.finishes["ceramic-n"].name);
      await expect(status(page)).toHaveText(data.products["352"].name);
      expect(address(page, site)).toBe(second);
    });

    test("leaving for another page and coming back restores the choices", async ({ page, site }) => {
      const words = say(lang);
      await openConfigurator(page, site, `${prefix}${OCTO}`);
      await radiosOf(await stepNamed(page, words.octo.function)).nth(2).click();
      await radiosOf(await stepNamed(page, words.finish)).nth(4).click();
      const chosen = `${prefix}${OCTO}?fn=shower-bath&g=4-hole-bath-tub-single-lever-mixer&m=ZOX508&f=xp81`;
      await expect.poll(() => address(page, site)).toBe(chosen);
      await page.locator("nav.crumb li.crumb-parent > a").click();
      await expect.poll(() => address(page, site)).not.toBe(chosen);
      await page.goBack();
      await expect.poll(() => address(page, site)).toBe(chosen);
      await expect(status(page)).toHaveText("ZOX508, ZOX508.XP81");
    });
  });

  test.describe(`${lang}: steps, options and the summary`, () => {
    test("Itaca: options the choices so far rule out stay in their step, unavailable, with their reason; a click leaves them, the arrows skip them", async ({ page, site }) => {
      const words = say(lang);
      const data = itacaData(lang);
      await openConfigurator(page, site, `${prefix}${ITACA}`);
      const reason = words.unavailableWith.replace("{label}", words.itaca.types.onTop);
      const cabinet = await stepNamed(page, words.itaca.cabinet);
      await expect(radiosOf(cabinet)).toHaveCount(4);
      for (const [index, key] of ["floor", "suspended", "central", "symmetrical"].entries()) {
        await expect(radiosOf(cabinet).nth(index)).toHaveAttribute("aria-disabled", "true");
        await expect(radiosOf(cabinet).nth(index)).toHaveAttribute("aria-label", `${words.itaca.cabinets[key]} · ${reason}`);
      }
      await expect(cabinet.locator("p.ad-optiongroup__note")).toHaveText(reason);
      // No option of the step can be chosen: Tab passes it.
      await expect(cabinet.locator('[tabindex="0"]')).toHaveCount(0);
      // Playwright holds an aria-disabled button for one it cannot click: the click is forced, as a visitor's lands.
      await radiosOf(cabinet).first().click({ force: true });
      expect(address(page, site)).toBe(`${prefix}${ITACA}`);
      await expect(checkedOf(cabinet)).toHaveCount(0);
      // The colours the oval washbasin does not list: struck through, their reason as their note.
      const colour = await stepNamed(page, words.itaca.ceramicColour);
      const unlisted = Object.values(data.finishes).filter((finish) => finish.group === "ceramic" && !data.products["343"].finishes.some((entry) => entry.id === finish.id));
      await expect(colour.locator(".ad-swatch--unavailable")).toHaveCount(unlisted.length);
      for (const finish of unlisted) {
        const swatch = colour.locator(".ad-swatch").filter({ hasText: finish.name });
        await expect(swatch).toHaveAttribute("aria-disabled", "true");
        await expect(swatch.locator(".ad-swatch__note")).toHaveText(reason);
      }
      // The arrows skip them: from the last listed colour, the next is the first.
      await colour.locator(".ad-swatches__more").click();
      await colour.locator(".ad-swatch--unavailable").last().click({ force: true });
      await expect(colour.locator(".ad-swatch").first()).toHaveAttribute("aria-checked", "true");
      expect(address(page, site)).toBe(`${prefix}${ITACA}`);
      const lastListed = colour.locator(".ad-swatch:not(.ad-swatch--unavailable)").last();
      await expect(lastListed).toBeVisible();
      await lastListed.click();
      await page.keyboard.press("ArrowRight");
      await expect(colour.locator(".ad-swatch").first()).toBeFocused();
      await expect(colour.locator(".ad-swatch").first()).toHaveAttribute("aria-checked", "true");
      await page.keyboard.press("End");
      await expect(lastListed).toBeFocused();
      // Choosing a cabinet type makes them available, with the reason gone.
      await radiosOf(await stepNamed(page, words.type)).filter({ hasText: words.itaca.types.cabinet }).click();
      await expect(radiosOf(await stepNamed(page, words.itaca.cabinet)).first()).not.toHaveAttribute("aria-disabled", /./u);
      await expect((await stepNamed(page, words.itaca.cabinet)).locator("p.ad-optiongroup__note")).toHaveCount(0);
      await expect((await stepNamed(page, words.itaca.ceramicColour)).locator(".ad-swatch--unavailable")).toHaveCount(0);
      // A cabinet with one width rules out both widths, with the cabinet as the reason.
      await radiosOf(await stepNamed(page, words.itaca.cabinet)).filter({ hasText: words.itaca.cabinets.symmetrical }).click();
      const width = await stepNamed(page, words.itaca.width);
      await expect(width.locator("p.ad-optiongroup__note")).toHaveText(words.unavailableWith.replace("{label}", words.itaca.cabinets.symmetrical));
      await expect(width.locator('[aria-disabled="true"]')).toHaveCount(2);
    });

    test("Itaca: steps appear and disappear with the choices, and the summary says what the source does not", async ({ page, site }) => {
      const words = say(lang);
      const itaca = words.itaca;
      const data = itacaData(lang);
      await openConfigurator(page, site, `${prefix}${ITACA}`);
      expect(await legends(page)).toEqual([words.type, itaca.cabinet, itaca.width, itaca.ceramicColour, itaca.overflow, itaca.fitting]);
      await expect(page.locator("#site-config-summary .site-config__code .ad-tech")).toHaveText(data.overflowCodes.without);
      await radiosOf(await stepNamed(page, itaca.overflow)).nth(1).click();
      await expect(page.locator("#site-config-summary .site-config__code .ad-tech")).toHaveText(data.overflowCodes.with);
      await radiosOf(await stepNamed(page, itaca.fitting)).filter({ hasText: itaca.ovalFitting }).click();
      await expect.poll(() => legends(page)).toEqual([words.type, itaca.cabinet, itaca.width, itaca.ceramicColour, itaca.overflow, itaca.fitting, itaca.fittingFinish]);
      await expect(readout(page).nth(3)).toHaveText(itaca.fittingValue.replace("{finish}", `${data.finishes["fitting-nm"].name} · ${data.finishes["fitting-nm"].code}`));
      // A cabinet: its finish step comes, the overflow and the fitting's finish go, the fitting is on request.
      await radiosOf(await stepNamed(page, words.type)).filter({ hasText: itaca.types.cabinet }).click();
      await expect.poll(() => legends(page)).toEqual([words.type, itaca.cabinet, itaca.width, itaca.ceramicColour, itaca.cabinetFinish, itaca.fitting]);
      const fitting = await stepNamed(page, itaca.fitting);
      await expect(radiosOf(fitting).nth(1)).toHaveText(`${itaca.withFitting} · ${ds(lang).onRequest}`);
      await expect(page.locator("#site-config-summary .site-config__code")).toHaveCount(0);
      const codeAsk = itaca.codeAsk.replace("{ask}", ds(lang).onRequest).replace("{contents}", itaca.contents.replace("{ask}", ds(lang).onRequest));
      await expect(page.locator("#site-config-summary .site-config__note > span")).toHaveText(words.notInSource.replace("{note}", codeAsk));
      // The symmetrical cabinet names its six printed codes, unmatched.
      await radiosOf(await stepNamed(page, itaca.cabinet)).filter({ hasText: itaca.cabinets.symmetrical }).click();
      await expect(page.locator("#site-config-summary .site-config__note > span")).toContainText(data.symmetricalCodes.join(", "));
      await expect(title(page)).toHaveText(data.products["382"].name);
      // The documents follow the product: the symmetrical cabinet's, then the round washbasin's.
      await expect(page.locator(".site-config__documents .ad-download")).toHaveCount(data.products["382"].downloads.length);
      await radiosOf(await stepNamed(page, words.type)).filter({ hasText: itaca.types.round }).click();
      await expect(page.locator(".site-config__documents .ad-download")).toHaveCount(data.products["345"].downloads.length);
      await expect(page.locator(".site-config__documents .ad-download__name")).toHaveText(data.products["345"].downloads.map((item) => item.label));
    });

    test("Octo X: the steps list only what the choices before them allow; the summary's lists and notes follow the model", async ({ page, site }) => {
      const words = say(lang);
      const data = octoData(lang);
      await openConfigurator(page, site, `${prefix}${OCTO}`);
      expect(await legends(page)).toEqual([words.octo.function, words.octo.installationType, words.octo.model, words.finish]);
      const kinds = await stepNamed(page, words.octo.installationType);
      const basin = data.groups.filter((group) => group.fn === "basin");
      await expect(kinds.locator(".site-optionlist__row")).toHaveText(basin.map((group) => group.label));
      await expect(page.locator("#site-config-summary section > h3")).toHaveText([words.octo.included, words.octo.separate]);
      await expect(page.locator("#site-config-summary .site-config__note")).toHaveCount(0);
      // A built-in mixer whose source names nothing sold separately says so once.
      const builtIn = data.groups.find((group) => group.id === "2-hole-built-in-single-lever-basin-mixer");
      await kinds.locator(".site-optionlist__row").filter({ hasText: exactly(builtIn.label) }).click();
      await expect(page.locator("#site-config-summary .site-config__note > span")).toHaveText(words.notInSource.replace("{note}", words.octo.builtIn));
      await expect(page.locator("#site-config-summary section > h3")).toHaveText([words.octo.included]);
      await expect(radiosOf(await stepNamed(page, words.octo.model))).toHaveText(builtIn.models.map((model) => model.code));
      await expect(readout(page).nth(2)).toHaveText(builtIn.installations.map((entry) => entry.label).join(" · "));
      // Another function: its groups, its first group's first model; the finish is kept.
      await radiosOf(await stepNamed(page, words.finish)).nth(3).click();
      await radiosOf(await stepNamed(page, words.octo.function)).nth(2).click();
      const shower = data.groups.filter((group) => group.fn === "shower-bath");
      await expect((await stepNamed(page, words.octo.installationType)).locator(".site-optionlist__row")).toHaveText(shower.map((group) => group.label));
      await expect(status(page)).toHaveText(`${shower[0].models[0].code}, ${shower[0].models[0].code}.XP41`);
      // A diverter: «Συνδυασμός», and no other list.
      const diverter = shower.find((group) => group.id === "2-3-way-diverter");
      await (await stepNamed(page, words.octo.installationType)).locator(".site-optionlist__row").filter({ hasText: exactly(diverter.label) }).click();
      await expect(page.locator("#site-config-summary section > h3")).toHaveText([words.octo.combine]);
      await expect(page.locator("#site-config-summary section .site-config__list > li")).toHaveText(diverter.models[0].combine);
    });
  });

  test.describe(`${lang}: the keyboard`, () => {
    test("Itaca: Tab enters each step at its choice; the arrows choose, and focus stays on the option while the steps redraw", async ({ page, site }) => {
      const words = say(lang);
      await openConfigurator(page, site, `${prefix}${ITACA}`);
      await page.locator(".site-config__actions > button").nth(1).focus();
      await page.keyboard.press("Tab");
      const type = await stepNamed(page, words.type);
      await expect(radiosOf(type).first()).toBeFocused();
      await page.keyboard.press("ArrowRight");
      await expect(radiosOf(type).nth(1)).toBeFocused();
      await expect(radiosOf(type).nth(1)).toHaveAttribute("aria-checked", "true");
      await expect.poll(() => legends(page)).not.toContain(words.itaca.overflow);
      await expect(radiosOf(type).nth(1)).toBeFocused();
      await page.keyboard.press("End");
      await expect(radiosOf(type).nth(3)).toBeFocused();
      await expect.poll(() => legends(page)).toContain(words.itaca.cabinetFinish);
      await expect(radiosOf(type).nth(3)).toBeFocused();
      await page.keyboard.press("ArrowRight");
      await expect(radiosOf(type).first()).toBeFocused();
      await expect(status(page)).toHaveText(`${itacaData(lang).products["343"].name}, ${itacaData(lang).overflowCodes.without}`);
      // The cabinet and width steps have no option to choose here: Tab goes on to the colour's choice, then «Εμφάνιση όλων».
      await page.keyboard.press("Tab");
      const colour = await stepNamed(page, words.itaca.ceramicColour);
      await expect(checkedOf(colour)).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(colour.locator(".ad-swatches__more")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(colour.locator(".ad-swatches__more")).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("ArrowLeft");
      await expect(colour.locator(".ad-swatch").nth(20)).toBeFocused();
      await expect(colour.locator(".ad-swatch").nth(20)).toHaveAttribute("aria-checked", "true");
    });

    test("Octo X: the option list is a radio group: the arrows choose its rows, wrapping, Home and End; the next steps redraw around the focus", async ({ page, site }) => {
      const words = say(lang);
      const data = octoData(lang);
      const basin = data.groups.filter((group) => group.fn === "basin");
      await openConfigurator(page, site, `${prefix}${OCTO}`);
      const kinds = await stepNamed(page, words.octo.installationType);
      const rows = kinds.locator(".site-optionlist__row");
      await radiosOf(await stepNamed(page, words.octo.function)).first().focus();
      await page.keyboard.press("Tab");
      await expect(rows.first()).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(rows.nth(1)).toBeFocused();
      await expect(rows.nth(1)).toHaveAttribute("aria-checked", "true");
      await expect(rows.nth(1)).toHaveAttribute("tabindex", "0");
      await expect(kinds.locator("legend > output")).toHaveText(basin[1].label);
      await expect(status(page)).toHaveText(`${basin[1].models[0].code}, ${basin[1].models[0].code}.X`);
      await page.keyboard.press("End");
      await expect(rows.last()).toBeFocused();
      await expect(radiosOf(await stepNamed(page, words.octo.model))).toHaveText(basin[basin.length - 1].models.map((model) => model.code));
      await page.keyboard.press("ArrowDown");
      await expect(rows.first()).toBeFocused();
      await page.keyboard.press("ArrowUp");
      await expect(rows.last()).toBeFocused();
      await page.keyboard.press("Home");
      await expect(rows.first()).toBeFocused();
      await expect(rows.first()).toHaveAttribute("aria-checked", "true");
      // The model step follows; Tab reaches it at its choice, and the finish step after it.
      await page.keyboard.press("Tab");
      await expect(checkedOf(await stepNamed(page, words.octo.model))).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(checkedOf(await stepNamed(page, words.finish))).toBeFocused();
      await page.keyboard.press("ArrowLeft");
      await expect(radiosOf(await stepNamed(page, words.finish)).last()).toBeFocused();
      await expect(status(page)).toHaveText(`${basin[0].models[0].code}, ${basin[0].models[0].code}.XP91`);
    });
  });

  test.describe(`${lang}: the selection bar`, () => {
    test("on a phone it shows while the steps are on screen and the summary is not, follows the choices, and leads back to the summary", async ({ page, site }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await openConfigurator(page, site, `${prefix}${OCTO}`);
      const bar = page.locator(".site-selectionbar");
      await expect(bar).toBeHidden();
      await expect(bar).toHaveAttribute("aria-label", say(lang).yourSelection);
      const finish = await stepNamed(page, say(lang).finish);
      await finish.scrollIntoViewIfNeeded();
      await expect(bar).toBeVisible();
      await expect(bar.locator(".ad-caption")).toHaveText("ZOX564");
      await expect(bar.locator(".ad-tech")).toHaveText("ZOX564.X");
      await radiosOf(finish).nth(2).click();
      await expect(bar.locator(".ad-tech")).toHaveText("ZOX564.XP31");
      await expect(bar.locator("img")).toHaveAttribute("alt", "");
      await bar.locator("a").click();
      await expect.poll(() => address(page, site)).toBe(`${prefix}${OCTO}?fn=basin&g=single-lever-basin-mixer&m=ZOX564&f=xp31#site-config-summary`);
      await expect(page.locator("#site-config-summary")).toBeInViewport();
      await expect(bar).toBeHidden();
      await expect(bar).toHaveAttribute("hidden", "");
    });

    test("on a wide screen it never shows: the summary stands beside the steps", async ({ page, site }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await openConfigurator(page, site, `${prefix}${ITACA}`);
      await (await stepNamed(page, say(lang).itaca.fitting)).scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollBy(0, 400));
      await expect(page.locator(".site-selectionbar")).toBeHidden();
    });
  });

  test.describe(`${lang}: saving and asking`, () => {
    test("the save button saves the selection with every choice, and follows each new choice", async ({ page, site }) => {
      const words = say(lang);
      const item = islandsOf(lang, ITACA).SaveToggle.find((props) => props.item.kind === "selection").item;
      await openConfigurator(page, site, `${prefix}${ITACA}`);
      const save = page.locator(".site-config__actions > button").first();
      await expect(save).toHaveAttribute("aria-pressed", "false");
      await save.click();
      await expect(save).toHaveAttribute("aria-pressed", "true");
      await expect(save.locator("span")).toHaveText(ds(lang).saved);
      await expect(page.locator(".ad-toast")).toHaveText(`${ds(lang).addedToast}: ${item.name}`);
      const stored = () => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "[]"), SAVED_LIST_KEY);
      expect(await stored()).toEqual([item]);
      // Another colour is another selection: not saved; back to the first, saved again.
      const colour = await stepNamed(page, words.itaca.ceramicColour);
      await radiosOf(colour).nth(1).click();
      await expect(save).toHaveAttribute("aria-pressed", "false");
      await expect(save.locator("span")).toHaveText(ds(lang).save);
      await save.click();
      await expect(save).toHaveAttribute("aria-pressed", "true");
      const both = await stored();
      expect(both).toHaveLength(2);
      expect(both[1]).toMatchObject({ id: "ceramica-cielo-itaca:343:ceramic-n:without:none", kind: "selection", name: item.name, brand: "Ceramica Cielo" });
      expect(both[1].href).toBe(`${prefix}${ITACA}?t=on-top&cc=ceramic-n&o=without&a=none`);
      expect(both[1].sel).toContain(itacaData(lang).finishes["ceramic-n"].name);
      await radiosOf(colour).first().click();
      await expect(save).toHaveAttribute("aria-pressed", "true");
      await save.click();
      await expect(save).toHaveAttribute("aria-pressed", "false");
      await expect(page.locator(".ad-toast")).toHaveText(`${ds(lang).removedToast}: ${item.name}`);
      expect((await stored()).map((entry) => entry.id)).toEqual(["ceramica-cielo-itaca:343:ceramic-n:without:none"]);
    });

    for (const [name, sitePath, choose] of [
      [
        "Itaca",
        ITACA,
        async (page, lang) => {
          await radiosOf(await stepNamed(page, say(lang).type)).nth(1).click();
          await radiosOf(await stepNamed(page, say(lang).itaca.ceramicColour)).nth(1).click();
        },
      ],
      [
        "Octo X",
        OCTO,
        async (page, lang) => {
          await radiosOf(await stepNamed(page, say(lang).octo.function)).nth(1).click();
          await radiosOf(await stepNamed(page, say(lang).finish)).nth(5).click();
        },
      ],
    ]) {
      test(`${name}: «ask about it» hands the selection, every choice named, to the page's enquiry form`, async ({ page, site }) => {
        await openConfigurator(page, site, `${prefix}${sitePath}`);
        if (!site.isOracle) {
          // The enquiry form's script is another file's: a stand-in takes its place and records what the configurator sends.
          const standing = await page.evaluate(() => {
            window.__prefills = [];
            const stand = { prefill: (request) => window.__prefills.push(JSON.parse(JSON.stringify(request))) };
            try {
              window.AFD.enquiry = stand;
            } catch {
              // A read-only member: defined again below.
            }
            if (window.AFD.enquiry !== stand) Object.defineProperty(window.AFD, "enquiry", { configurable: true, writable: true, value: stand });
            return window.AFD.enquiry === stand;
          });
          expect(standing, "the stand-in for AFD.enquiry is in place").toBe(true);
        }
        await choose(page, lang);
        const href = address(page, site);
        const values = await readout(page).allTextContents();
        const rowsLabel = (await page.locator("#site-config-summary .config-readout > div > small").allTextContents()).map((label, index) => [label, values[index]]);
        const code = (await page.locator("#site-config-summary .site-config__code .ad-tech").count()) === 0 ? null : await page.locator("#site-config-summary .site-config__code .ad-tech").textContent();
        const heading = await title(page).textContent();
        // The label names the collection, the model and every choice as the summary writes it (itacaSummary, octoSummary).
        const label =
          name === "Itaca"
            ? `Itaca · ${heading} · ${rowsLabel.filter(([key]) => key !== say(lang).dimensions).map(([, value]) => value).join(" · ")}${code === null ? "" : ` · ${code}`}`
            : `Octo X · ${heading} · ${[values[0], values[1], `${values[values.length - 1].replace(/ · (\w+)$/u, " ($1)")}`, code].join(" · ")}`;
        await page.locator(".site-config__actions > button").nth(1).click();
        if (site.isOracle) {
          const form = page.locator("#enquiry form");
          await expect(form.locator('input[name="type"][value="info"]')).toBeChecked();
          await expect(form.locator('input[name="type"][value="info"]')).toBeFocused();
          await expect(form).toContainText(label);
          const items = await form.locator('input[type="hidden"][name="item"]').evaluateAll((inputs) => inputs.map((input) => JSON.parse(input.value)));
          expect(items).toContainEqual({ kind: "choice", href });
        } else {
          await expect.poll(() => page.evaluate(() => window.__prefills.length)).toBe(1);
          const [request] = await page.evaluate(() => window.__prefills);
          expect(request).toEqual({ type: "info", context: [{ id: expect.any(String), label, href }], focus: true });
        }
      });
    }
  });
}
