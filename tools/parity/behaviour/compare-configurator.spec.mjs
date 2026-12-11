// Structural comparisons of the two configurators (components/pages/configurator) with what React draws: the whole
// configurator (#site-config: the summary, the steps, the documents, the selection bar), the address and the length of
// the history, after every action of each walk, on both targets driven side by side. Zero differences is the bar.
// - Walks by mouse through every option of every step, the steps read again after each step (they come and go), from
//   several starting selections, first step to last and last to first, in both languages; an option the group's rest
//   hides is shown first by «Εμφάνιση όλων»; options the choices rule out are clicked too.
// - Walks by keyboard: Tab from «ask about it» into each step's tab stop in turn, the arrows round every option, End,
//   Home.
// - Pasted links (valid, stale, invented values, other parameters, a hash) as the page opens; a reload.
// - On a phone: the selection bar while scrolling, after choices, its link to the summary, then back, forward and a
//   reload.
// - Saving the selection: the configurator, the toast and the saved list's store, saved and removed.
// - Which elements are kept and which are made anew by each action (React keeps an element by its key or its place: the
//   stage's figure is keyed by its picture, so a new picture is a new figure and its fade runs again; focus and loaded
//   pictures stay with kept elements): every element of the configurator is marked before an action, and the marks
//   found after it must be the same on both targets.
import { Site, expect as baseExpect, test } from "./fixtures.mjs";
import { differences, snapshot } from "./tree.mjs";

const expect = baseExpect.configure({ timeout: 30_000 });

const ITACA = "/collections/ceramica-cielo-itaca";
const OCTO = "/collections/zucchetti-octo-x";
const COMPARED = ["#site-config"];
const STEPS = ".site-config__steps > .config-group";
const SAVED_LIST_KEY = "afoideli:saved-list:v1";

/** Two pages, one per target, opened at the same address and driven side by side. */
async function pairOf(browser, { oracleOrigin, devOrigin }, sitePath, { viewport = { width: 1440, height: 900 }, reducedMotion = "reduce" } = {}) {
  const open = async (site) => {
    const context = await browser.newContext({ viewport, reducedMotion });
    await site.stubPictures(context);
    const page = await context.newPage();
    // An action that cannot happen fails within a minute, even under load, rather than at the test's end.
    page.setDefaultTimeout(60_000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await site.open(page, sitePath);
    if (!site.isOracle) await page.waitForFunction(() => window.AFD.configurator !== undefined && window.AFD.configurator.ready === true);
    return { site, context, page, errors };
  };
  const sides = await Promise.all([open(new Site("oracle", oracleOrigin)), open(new Site("dev", devOrigin))]);
  const [oracle, dev] = sides;
  let compared = 0;

  /** Both pages once the browser has drawn and the observers have answered. */
  const settle = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 30)))));

  async function state(side, selectors) {
    await settle(side.page);
    const tree = await snapshot(side.page, selectors);
    const extra = await side.page.evaluate((key) => ({ entries: history.length, saved: localStorage.getItem(key) }), SAVED_LIST_KEY);
    return { tree, address: side.site.path(side.page.url()), ...extra };
  }

  return {
    oracle,
    dev,
    /** Runs the same action on both pages. */
    act: (action) => Promise.all(sides.map((side) => action(side.page, side.site))),
    /** The same question asked of both pages: { oracle, dev }. */
    async ask(question) {
      const [a, b] = await Promise.all(sides.map((side) => question(side.page, side.site)));
      return { oracle: a, dev: b };
    },
    /** Compares the configurator, the address, the history's length and the saved list; a difference is looked at again before it counts. */
    async same(label, selectors = COMPARED) {
      let found = [];
      for (let attempt = 0; attempt < 4; attempt += 1) {
        if (attempt > 0) await oracle.page.waitForTimeout(400);
        const [a, b] = await Promise.all(sides.map((side) => state(side, selectors)));
        found = differences(a.tree, b.tree);
        if (a.address !== b.address) found.push(`address: ${a.address} ≠ ${b.address}`);
        if (a.entries !== b.entries) found.push(`history entries: ${a.entries} ≠ ${b.entries}`);
        if (a.saved !== b.saved) found.push(`saved list: ${a.saved} ≠ ${b.saved}`);
        if (a.tree.roots.length === 0) found.push("the oracle drew nothing to compare");
        if (found.length === 0) break;
      }
      compared += 1;
      expect(found, `${found.length} differences (${label}):\n${found.slice(0, 40).join("\n")}`).toEqual([]);
    },
    /**
     * Which of the configurator's elements, in document order, were there before the last action (their mark) and which
     * are new (-1), the same on both targets; then marks them all again for the next action.
     */
    async kept(label) {
      const read = (page) =>
        page.evaluate(() => {
          const all = Array.from(document.querySelectorAll("#site-config, #site-config *"));
          const before = all.map((element) => (typeof element.__afdMark === "number" ? element.__afdMark : -1));
          all.forEach((element, index) => {
            element.__afdMark = index;
          });
          return before;
        });
      await Promise.all(sides.map((side) => settle(side.page)));
      const [a, b] = await Promise.all(sides.map((side) => read(side.page)));
      const found = [];
      if (a.length !== b.length) found.push(`elements: ${a.length} ≠ ${b.length}`);
      a.forEach((mark, index) => {
        if (b[index] !== mark) found.push(`element ${index}: ${mark === -1 ? "new" : `kept from ${mark}`} on the oracle, ${b[index] === -1 ? "new" : `kept from ${b[index]}`} on the theme`);
      });
      compared += 1;
      expect(found, `${found.length} differences in what is kept (${label}):\n${found.slice(0, 40).join("\n")}`).toEqual([]);
    },
    async close() {
      test.info().annotations.push({ type: "comparisons", description: `${compared}, 0 differences` });
      expect(dev.errors, "the theme's scripts throw nothing").toEqual([]);
      await Promise.all(sides.map((side) => side.context.close()));
    },
  };
}

/** The radios of the step at `index`, and how many there are, on both pages alike. */
async function radioCount(pair, index) {
  const counts = await pair.ask((page) => page.locator(STEPS).nth(index).locator('[role="radio"]').count());
  expect(counts.dev, `step ${index}: as many options on the theme`).toBe(counts.oracle);
  return counts.oracle;
}

/**
 * Clicks every option of every step, comparing after each click. `order`: "forward" (first step to last) or "back"
 * (last to first); the steps are read again after each step, as they come and go with the choices.
 */
async function walkByMouse(pair, label, order) {
  const stepCount = async () => {
    const counts = await pair.ask((page) => page.locator(STEPS).count());
    expect(counts.dev, "as many steps on the theme").toBe(counts.oracle);
    return counts.oracle;
  };
  let index = order === "forward" ? 0 : (await stepCount()) - 1;
  while (index >= 0 && index < (await stepCount())) {
    const legend = await pair.oracle.page.locator(STEPS).nth(index).locator("legend").evaluate((element) => element.firstChild?.textContent ?? "");
    const total = await radioCount(pair, index);
    for (let option = 0; option < total; option += 1) {
      const radio = (page) => page.locator(STEPS).nth(index).locator('[role="radio"]').nth(option);
      if (!(await radio(pair.oracle.page).isVisible())) {
        await pair.act((page) => page.locator(STEPS).nth(index).locator(".ad-swatches__more").click());
        await pair.same(`${label}: «${legend.trim()}», «show all»`);
      }
      // A ruled-out option is aria-disabled, which Playwright takes for disabled: the click is forced, as a visitor's lands.
      await pair.act((page) => radio(page).click({ force: true }));
      await pair.same(`${label}: «${legend.trim()}», option ${option + 1} of ${total}`);
    }
    index += order === "forward" ? 1 : -1;
  }
}

/** From «ask about it», Tab into each step's tab stop in turn; in each, the arrows round every option, then End and Home. */
async function walkByKeys(pair, label) {
  await pair.act((page) => page.locator(".site-config__actions > button").nth(1).focus());
  const where = () => pair.ask((page) => page.evaluate(() => {
    const active = document.activeElement;
    const group = active === null ? null : active.closest(".site-config__steps > .config-group");
    return group === null ? -1 : Array.from(group.parentElement.children).indexOf(group);
  }));
  let entered = false;
  for (let stop = 0; stop < 40; stop += 1) {
    await pair.act((page) => page.keyboard.press("Tab"));
    await pair.same(`${label}: Tab ${stop + 1}`);
    const at = await where();
    expect(at.dev, "focus in the same step on the theme").toBe(at.oracle);
    if (at.oracle === -1) {
      if (entered) break;
      continue;
    }
    entered = true;
    const onRadio = await pair.oracle.page.evaluate(() => document.activeElement?.getAttribute("role") === "radio");
    if (!onRadio) continue;
    const total = await radioCount(pair, at.oracle);
    for (const key of [...Array.from({ length: total }, () => "ArrowRight"), "ArrowLeft", "End", "Home"]) {
      await pair.act((page) => page.keyboard.press(key));
      await pair.same(`${label}: step ${at.oracle + 1}, ${key}`);
    }
  }
}

const WALKS = [
  ["el", ITACA, "", "forward"],
  ["el", ITACA, "?t=on-top&o=with&a=fit&af=fitting-ol", "back"],
  ["en", ITACA, "?t=cabinet&c=suspended&w=128&cc=ceramic-tp&cf=wood-rs&a=none", "back"],
  ["en", ITACA, "?t=round&cc=ceramic-cl&a=ask", "forward"],
  ["el", OCTO, "", "forward"],
  ["el", OCTO, "?fn=bidet&g=wc-bidet-hydrobrush-with-built-in-mixer&m=ZOX417&f=xp21", "back"],
  ["en", OCTO, "?fn=shower-bath&g=built-in-single-lever-bath-shower-mixer&m=ZOX776&f=xp81", "back"],
  ["en", OCTO, "?fn=basin&g=3-hole-built-in-basin-mixer&m=ZOX5761&f=xp41", "forward"],
];

for (const [lang, page, query, order] of WALKS) {
  const sitePath = `${lang === "en" ? "/en" : ""}${page}${query}`;
  test(`${sitePath}: every option of every step by mouse, ${order === "forward" ? "first step to last" : "last step to first"}`, async ({ browser, oracleOrigin, devOrigin }) => {
    test.setTimeout(900_000);
    const pair = await pairOf(browser, { oracleOrigin, devOrigin }, sitePath);
    await pair.same("opened");
    await walkByMouse(pair, sitePath, order);
    await pair.close();
  });
}

for (const sitePath of [ITACA, `/en${OCTO}`, `/en${ITACA}?t=cabinet&c=floor&w=128`, `${OCTO}?fn=shower-bath`]) {
  test(`${sitePath}: every step by keyboard`, async ({ browser, oracleOrigin, devOrigin }) => {
    test.setTimeout(900_000);
    const pair = await pairOf(browser, { oracleOrigin, devOrigin }, sitePath);
    await pair.same("opened");
    await walkByKeys(pair, sitePath);
    await pair.close();
  });
}

const PASTED = [
  `${ITACA}?t=cabinet&c=central&cc=ceramic-mu&cf=wood-eu&a=ask`,
  `/en${ITACA}?t=pedestal&cc=ceramic-co&o=with&a=fit&af=fitting-cm`,
  `${ITACA}?t=sideways&c=floor&w=200&cc=purple&cf=lacquer-zz&o=maybe&a=fit&af=gold`,
  `/en${ITACA}?utm_source=mail&t=cabinet&c=suspended&w=90&t=round#site-config`,
  `${OCTO}?fn=bidet&g=built-in-bidet-mixer-with-deck-mounted-spout&m=ZOX5737&f=xp81`,
  `/en${OCTO}?fn=bidet&g=nope&m=ZOX564&f=xp91`,
  `${OCTO}?fn=tap&g=&m=ZOX999&f=gold&ref=1#site-config-summary`,
  `/en${OCTO}?f=xp31`,
];

test("pasted links, valid, stale and invented, as the page opens, after a reload and after a first choice", async ({ browser, oracleOrigin, devOrigin }) => {
  test.setTimeout(900_000);
  for (const sitePath of PASTED) {
    const pair = await pairOf(browser, { oracleOrigin, devOrigin }, sitePath);
    await pair.same(`${sitePath}: opened`);
    await pair.act((page) => page.reload());
    await pair.act(async (page, site) => {
      if (site.isOracle) await site.ready(page);
      else await page.waitForFunction(() => window.AFD !== undefined && window.AFD.configurator !== undefined && window.AFD.configurator.ready === true);
    });
    await pair.same(`${sitePath}: reloaded`);
    // The last option shown that can be chosen and is not (an option in a group's hidden rest is not shown).
    await pair.act((page) => page.locator(`${STEPS} [role="radio"][aria-checked="false"]:not([aria-disabled])`).filter({ visible: true }).last().click());
    await pair.same(`${sitePath}: a first choice`);
    await pair.close();
  }
});

for (const [lang, page] of [
  ["el", OCTO],
  ["en", ITACA],
]) {
  const sitePath = `${lang === "en" ? "/en" : ""}${page}`;
  test(`${sitePath}: on a phone, the selection bar while scrolling and choosing, its link to the summary, back and forward`, async ({ browser, oracleOrigin, devOrigin }) => {
    test.setTimeout(600_000);
    const pair = await pairOf(browser, { oracleOrigin, devOrigin }, sitePath, { viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });
    await pair.same("opened");
    const scrollTo = (index) => pair.act((p) => p.evaluate((at) => document.querySelectorAll(".site-config__steps > .config-group")[at].scrollIntoView({ block: "center", behavior: "instant" }), index));
    // The fourth step is the colour (Itaca) or the finish (Octo X) on every product the walk meets.
    const choose = (step, option) => pair.act((p) => p.locator(STEPS).nth(step).locator('[role="radio"]').nth(option).click());
    await scrollTo(3);
    await pair.same("scrolled to the fourth step");
    await choose(3, 2);
    await pair.same("a choice there");
    await choose(0, 1);
    await pair.same("a choice in the first step");
    await scrollTo(3);
    await pair.same("scrolled to the fourth step again");
    await pair.act((p) => p.locator(".site-selectionbar a").click());
    await pair.act((p) => p.waitForTimeout(1200));
    await pair.same("followed the bar's link");
    await pair.act((p) => p.keyboard.press("Tab"));
    await pair.same("Tab after the link");
    await scrollTo(3);
    await choose(3, 4);
    await pair.same("a choice after the link");
    await pair.act((p) => p.goBack());
    await pair.same("back");
    await pair.act((p) => p.goForward());
    await pair.same("forward");
    // A reload: the browser brings the page back where it was scrolled, the bar as the observer then finds it.
    await scrollTo(3);
    await pair.act((p) => p.reload());
    await pair.act(async (p, site) => {
      if (site.isOracle) await site.ready(p);
      else await p.waitForFunction(() => window.AFD !== undefined && window.AFD.configurator !== undefined && window.AFD.configurator.ready === true);
      await p.waitForTimeout(800);
    });
    await pair.same("reloaded");
    await pair.close();
  });
}

for (const [lang, page] of [
  ["el", ITACA],
  ["en", OCTO],
]) {
  const sitePath = `${lang === "en" ? "/en" : ""}${page}`;
  test(`${sitePath}: saving the selection, another choice, and removing it, with the toast`, async ({ browser, oracleOrigin, devOrigin }) => {
    test.setTimeout(600_000);
    const pair = await pairOf(browser, { oracleOrigin, devOrigin }, sitePath);
    const withToast = [...COMPARED, ".ad-page > [role=status]:last-child"];
    const save = (p) => p.locator(".site-config__actions > button").first();
    await pair.act((p) => save(p).click());
    await pair.same("saved", withToast);
    // The fourth step: the colour (Itaca) or the finish (Octo X).
    await pair.act((p) => p.locator(STEPS).nth(3).locator('[role="radio"]').nth(1).click());
    await pair.same("another choice", withToast);
    await pair.act((p) => save(p).click());
    await pair.same("saved again", withToast);
    await pair.act((p) => p.locator(STEPS).nth(3).locator('[role="radio"]').nth(0).click());
    await pair.same("back to the first choice", withToast);
    await pair.act((p) => save(p).click());
    await pair.same("removed", withToast);
    await pair.close();
  });
}

for (const [sitePath, actions] of [
  [
    ITACA,
    [
      // A colour without its own photograph: the product's (another picture), then another such colour (the same one).
      ["the colour Μαύρο γυαλιστερό", (p) => p.locator(STEPS).nth(3).locator('[role="radio"]').nth(1).click()],
      ["the colour Fumo", (p) => p.locator(STEPS).nth(3).locator('[role="radio"]').nth(2).click()],
      ["«show all» colours", (p) => p.locator(STEPS).nth(3).locator(".ad-swatches__more").click()],
      ["a cabinet", (p) => p.locator(STEPS).nth(0).locator('[role="radio"]').nth(3).click()],
      ["the suspended cabinet", (p) => p.locator(STEPS).nth(1).locator('[role="radio"]').nth(1).click()],
      ["width 128", (p) => p.locator(STEPS).nth(2).locator('[role="radio"]').nth(1).click()],
      ["a cabinet finish", (p) => p.locator(STEPS).nth(4).locator('[role="radio"]').nth(3).click()],
      ["the symmetrical cabinet", (p) => p.locator(STEPS).nth(1).locator('[role="radio"]').nth(3).click()],
      ["the on-top washbasin", (p) => p.locator(STEPS).nth(0).locator('[role="radio"]').nth(0).click()],
      ["the fitting", (p) => p.locator(STEPS).nth(5).locator('[role="radio"]').nth(1).click()],
      ["a fitting finish", (p) => p.locator(STEPS).nth(6).locator('[role="radio"]').nth(2).click()],
      ["no fitting, by the keyboard", (p) => p.keyboard.press("Shift+Tab").then(() => p.keyboard.press("ArrowLeft"))],
    ],
  ],
  [
    `/en${OCTO}`,
    [
      ["another finish", (p) => p.locator(STEPS).nth(3).locator('[role="radio"]').nth(2).click()],
      ["another installation and type", (p) => p.locator(STEPS).nth(1).locator('[role="radio"]').nth(4).click()],
      ["the second model", (p) => p.locator(STEPS).nth(2).locator('[role="radio"]').nth(1).click()],
      ["the next row, by the keyboard", (p) => p.locator(STEPS).nth(1).locator('[role="radio"][aria-checked="true"]').press("ArrowDown")],
      ["the bidet", (p) => p.locator(STEPS).nth(0).locator('[role="radio"]').nth(1).click()],
      ["the shower and bath", (p) => p.locator(STEPS).nth(0).locator('[role="radio"]').nth(2).click()],
      ["a diverter", (p) => p.locator(STEPS).nth(1).locator('[role="radio"]').nth(3).click()],
      ["the first finish", (p) => p.locator(STEPS).nth(3).locator('[role="radio"]').nth(0).click()],
    ],
  ],
]) {
  test(`${sitePath}: the elements each action keeps and makes anew`, async ({ browser, oracleOrigin, devOrigin }) => {
    test.setTimeout(600_000);
    const pair = await pairOf(browser, { oracleOrigin, devOrigin }, sitePath);
    await pair.kept("opened");
    for (const [label, action] of actions) {
      await pair.act(action);
      await pair.same(label);
      await pair.kept(label);
    }
    await pair.close();
  });
}
