// Structural comparisons of the enquiry band (#enquiry: the form and what stands around it) on the oracle and the theme
// at once: a product's, a collection's, a brand's and a showroom's compact band, closed, opened by a type and by the
// page's own #enquiry link; Contact bare, at each query its address takes, and with a saved list, before and after a
// chip is removed; the checks before sending, from the keyboard (the summary, its links, a field fixed, a field left
// wrong); an enquiry action's prefill (the tile band's «request samples» on the oracle, AFD.enquiry.prefill with the
// same request on the theme); and the answers once both targets really send: sent (one email in each target's mailbox),
// refused by the mail server, an attached item the site does not name. Greek and English. Beside the tree, which keeps
// attributes and values, each radio's and checkbox's checked state is compared. Zero differences is the bar.
//
// Both targets must send: the oracle of tools/parity/enquiry-oracle.mjs (AFD_ORACLE=http://localhost:3206) and the test
// WordPress (AFD_DEV=http://localhost:<AFD_WP_PORT>); with a target that does not, the comparisons are skipped. Run
// with one worker (AFD_WORKERS=1): the mail servers' refusal is a file each send sees while it exists.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { both, expect, Site, test, words } from "./fixtures.mjs";
import { differences, snapshot } from "./tree.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const MAILBOX = {
  oracle: process.env.AFD_SINK_DIR ?? path.join(ROOT, ".work", "smtp-sink"),
  dev: process.env.AFD_WP_MAIL_DIR ?? path.join(ROOT, ".work", "wp-mail"),
};
const REFUSE = { oracle: "refuse", dev: "fail" };
const ANSWER = { timeout: 15_000 };
const SAVED = "afoideli:saved-list:v1";
const PRODUCT = "/products/fantini-nostromo-24028436";
const KORE = "/collections/kronos-kore";
const BAND = ["#enquiry"];

let network = Math.floor(Math.random() * 50_000);
/** Each test from a network of its own, the same on both targets; a saved list when given. */
const visitor =
  (saved = null) =>
  async (context) => {
    network += 1;
    await context.setExtraHTTPHeaders({ "x-forwarded-for": `10.${150 + (Math.floor(network / 250) % 50)}.${network % 250}.9` });
    if (saved !== null) await context.addInitScript(([key, list]) => window.localStorage.setItem(key, JSON.stringify(list)), [SAVED, saved]);
  };

/** Two frames: what the browser does after an event (following a fragment) is done. */
const frames = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function openForm(page, site, sitePath) {
  await site.open(page, sitePath);
  if (!site.isOracle) await page.waitForFunction(() => window.AFD.enquiry !== undefined && window.AFD.enquiry.ready === true);
  return page.locator("#enquiry form");
}

/** Whether the test mail server's launcher (tools/parity/enquiry-oracle.mjs) serves this oracle: its mail can be read. */
function servedBySink(site) {
  try {
    const marker = JSON.parse(fs.readFileSync(path.join(MAILBOX.oracle, "oracle.json"), "utf8"));
    return new URL(marker.origin).origin === new URL(site.origin).origin;
  } catch {
    return false;
  }
}

async function sends(page, site) {
  if (site.isOracle) return (await page.locator("#enquiry form .ad-btnrow .ad-caption").count()) === 0 && servedBySink(site);
  return page.evaluate(() => Boolean(window.AFD.config && window.AFD.config.enquiry && window.AFD.config.enquiry.send));
}

/** The band's tree, and each radio's and checkbox's checked state (a property the tree does not hold). */
async function shot(page) {
  const tree = await snapshot(page, BAND);
  tree.state.checked = (await page.evaluate(() => Array.from(document.querySelectorAll("#enquiry input[type=radio], #enquiry input[type=checkbox]"), (input) => `${input.name}=${input.value}:${input.checked}`))).join(" ");
  return tree;
}

function expectSame(shots, label = "") {
  expect(shots.oracle.roots.length, "the oracle drew what is compared").toBeGreaterThan(0);
  const found = differences(shots.oracle, shots.dev);
  test.info().annotations.push({ type: "differences", description: `${label ? `${label}: ` : ""}${found.length}` });
  expect(found, `${found.length} differences${label ? ` (${label})` : ""}:\n${found.slice(0, 40).join("\n")}`).toEqual([]);
}
/** Compares each named snapshot the scenario returned. */
function expectEach(shots) {
  for (const key of Object.keys(shots.oracle)) {
    if (key === "sends" || key === "mails") continue;
    expectSame({ oracle: shots.oracle[key], dev: shots.dev[key] }, key);
  }
}

const mailCount = (site) => {
  const dir = MAILBOX[site.target];
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((file) => file.endsWith(".eml")).length : 0;
};

async function fill(form, lang, { name, email, message }) {
  const t = words(lang).tpl.enquiryForm;
  if (await form.locator(".site-enquiry__fields").isHidden()) await form.locator(".ad-choice").first().click();
  await form.getByLabel(t.name, { exact: true }).fill(name);
  await form.getByLabel(t.email, { exact: true }).fill(email);
  await form.locator("textarea[name='message']").fill(message);
  await form.locator("input[name='consent']").check();
}

const OPTIONS = { reducedMotion: "reduce" };

// An oracle without mail settings draws the form that says sending is not set up, which the pack never holds: nothing
// of the band compares then. Asked once per origin, from Contact's markup.
const oracleSending = new Map();
test.beforeEach(async ({ oracleOrigin }) => {
  if (!oracleSending.has(oracleOrigin)) {
    const html = await (await fetch(`${oracleOrigin.replace(/\/+$/u, "")}/contact`)).text();
    // The caption beside the button (the words alone stand in the page's payload too).
    oracleSending.set(oracleOrigin, !html.includes(`<span class="ad-caption">${words("el").site.enquiry.offNote}</span>`));
  }
  test.skip(!oracleSending.get(oracleOrigin), "the oracle has no mail settings: start the one of tools/parity/enquiry-oracle.mjs (AFD_ORACLE)");
});
const LANGS = [
  ["el", ""],
  ["en", "/en"],
];

for (const [lang, prefix] of LANGS) {
  test(`${lang}: a product's band closed, a type chosen, and opened at the page's #enquiry link`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        const form = await openForm(page, site, `${prefix}${PRODUCT}`);
        const closed = await shot(page);
        await form.locator(".ad-choice").nth(2).click();
        const chosen = await shot(page);
        await openForm(page, site, `${prefix}${PRODUCT}`);
        await page.locator("main a.ad-btn[href='#enquiry']").first().click();
        await expect(page.locator("#enquiry input[name='type'][value='info']")).toBeFocused();
        await frames(page);
        return { closed, chosen, link: await shot(page) };
      },
      { ...OPTIONS, setup: visitor() },
    );
    expectEach(shots);
  });

  test(`${lang}: a collection's, a brand's and a showroom's band, closed and opened`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        const out = {};
        for (const [name, sitePath] of [
          ["collection", KORE],
          ["brand", "/brands/kronos"],
          ["showroom", "/showrooms/kolonaki"],
        ]) {
          await openForm(page, site, `${prefix}${sitePath}`);
          out[`${name} closed`] = await shot(page);
          // The first link to the band: a button (a Next.js link) on a collection's page, the content's plain link on a
          // brand's and a showroom's, which the browser follows (Chromium then clears the focus the form gave).
          await page.locator("main a[href='#enquiry']").first().click();
          await expect(page.locator("#enquiry .site-enquiry__fields")).toBeVisible();
          await frames(page);
          out[`${name} opened`] = await shot(page);
        }
        await openForm(page, site, `${prefix}${KORE}#enquiry`);
        out["collection at #enquiry"] = await shot(page);
        return out;
      },
      { ...OPTIONS, setup: visitor() },
    );
    expectEach(shots);
  });

  test(`${lang}: Contact bare and at each query its address takes`, async ({ browser, oracleOrigin, devOrigin }) => {
    const queries = ["", "?type=samples", "?type=showroom&showroom=kolonaki", "?showroom=peristeri", "?type=info&category=enclosures", "?category=tiles", "?type=complaint&showroom=athens&category=cars", "?type=samples&type=project", "?category=tiles&category=taps"];
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        const out = {};
        for (const query of queries) {
          await openForm(page, site, `${prefix}/contact${query}`);
          out[query || "bare"] = await shot(page);
        }
        return out;
      },
      { ...OPTIONS, setup: visitor() },
    );
    expectEach(shots);
  });

  test(`${lang}: Contact with a saved list, a chip removed, and the last`, async ({ browser, oracleOrigin, devOrigin }) => {
    const saved = [
      { id: "kronos-kore", kind: "collection", name: "Kore", brand: "Kronos", href: `${prefix}${KORE}` },
      { id: "nostromo", kind: "model", name: "Nostromo", brand: "Fantini", href: `${prefix}${PRODUCT}` },
      { id: "kore-forest", kind: "selection", name: "Kore", brand: "Kronos", sel: "Forest · GROOVE", href: `${prefix}${KORE}?col=forest&sur=groove` },
    ];
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        const form = await openForm(page, site, `${prefix}/contact?category=tiles`);
        const chips = form.locator(".ad-chiprow").getByRole("button");
        await expect(chips).toHaveCount(4);
        const start = await shot(page);
        await chips.nth(1).click();
        await expect(chips).toHaveCount(3);
        const removed = await shot(page);
        for (let left = 3; left > 0; left -= 1) {
          await chips.last().press("Enter");
          await expect(chips).toHaveCount(left - 1);
        }
        return { start, removed, none: await shot(page) };
      },
      { ...OPTIONS, setup: visitor(saved) },
    );
    expectEach(shots);
  });

  test(`${lang}: the checks before sending, from the keyboard: the summary, its links, a field fixed, a field left wrong`, async ({ browser, oracleOrigin, devOrigin }) => {
    const t = words(lang).tpl.enquiryForm;
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        const form = await openForm(page, site, `${prefix}/contact`);
        await form.getByLabel(t.name, { exact: true }).focus();
        await page.keyboard.press("Enter");
        await expect(form.locator(":scope > .ad-notice--error:not([role])")).toBeFocused();
        const summary = await shot(page);
        await page.keyboard.press("Tab");
        const link = await shot(page);
        await page.keyboard.press("Enter");
        await expect(form.getByLabel(t.name, { exact: true })).toBeFocused();
        const followed = await shot(page);
        await page.keyboard.type("Ελένη");
        const fixed = await shot(page);
        await form.getByLabel(t.email, { exact: true }).fill("not-an-address");
        await page.keyboard.press("Tab");
        const wrong = await shot(page);
        await form.locator("textarea[name='message']").fill("abc\u0007");
        await form.locator("button[type='submit']").click();
        await expect(form.locator(":scope > .ad-notice--error:not([role])")).toBeFocused();
        return { summary, link, followed, fixed, wrong, again: await shot(page) };
      },
      { ...OPTIONS, setup: visitor() },
    );
    expectEach(shots);
  });

  test(`${lang}: sent: both targets send one email; the notice, focused, and the form empty again`, async ({ browser, oracleOrigin, devOrigin }) => {
    const { tpl, site: siteWords } = words(lang);
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        const form = await openForm(page, site, lang === "el" ? `${KORE}` : `/en/contact?type=project&showroom=kolonaki`);
        if (!(await sends(page, site))) return { sends: false };
        const before = mailCount(site);
        await fill(form, lang, { name: "Ελένη Δοκιμή", email: "eleni@example.com", message: "Καλησπέρα,\nθα ήθελα δείγματα." });
        await form.getByRole("button", { name: tpl.enquiryForm.submit }).click();
        await expect(form.locator(":scope > .ad-notice[role='status']")).toContainText(siteWords.enquiry.sentTitle, ANSWER);
        await expect(form.locator(":scope > .ad-notice[role='status']")).toBeFocused();
        await expect.poll(() => mailCount(site)).toBe(before + 1);
        return { sends: true, sent: await shot(page) };
      },
      { ...OPTIONS, setup: visitor() },
    );
    test.skip(!shots.oracle.sends || !shots.dev.sends, "a target does not send");
    expectEach(shots);
  });
}

test("refused by the mail server: nothing sent on either; the notice with the phones and the email address; the message kept", async ({ browser, oracleOrigin, devOrigin }) => {
  const { tpl, site: siteWords } = words("el");
  const refusals = Object.entries(MAILBOX).map(([target, dir]) => path.join(dir, REFUSE[target]));
  for (const dir of Object.values(MAILBOX)) fs.mkdirSync(dir, { recursive: true });
  for (const file of refusals) fs.writeFileSync(file, "");
  try {
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        const form = await openForm(page, site, "/contact?type=samples");
        if (!(await sends(page, site))) return { sends: false };
        const before = mailCount(site);
        await fill(form, "el", { name: "Ελένη Δοκιμή", email: "eleni@example.com", message: "Δοκιμή" });
        await form.getByRole("button", { name: tpl.enquiryForm.submit }).click();
        await expect(form.locator(":scope > .ad-notice[role='status']")).toContainText(siteWords.enquiry.failed, ANSWER);
        await expect(form.locator(":scope > .ad-notice[role='status']")).toBeFocused();
        expect(mailCount(site)).toBe(before);
        return { sends: true, failed: await shot(page) };
      },
      { ...OPTIONS, setup: visitor() },
    );
    test.skip(!shots.oracle.sends || !shots.dev.sends, "a target does not send");
    expectEach(shots);
  } finally {
    for (const file of refusals) fs.rmSync(file, { force: true });
  }
});

test("an attached item the site does not name: refused on both, nothing sent", async ({ browser, oracleOrigin, devOrigin }) => {
  const { tpl, site: siteWords } = words("en");
  const invented = [{ id: "itaca-invented", kind: "selection", name: "Itaca", brand: "Ceramica Cielo", sel: "Lavabo", href: "/en/collections/ceramica-cielo-itaca?t=EVIL&cc=PHISH&o=without&a=none" }];
  const shots = await both(
    browser,
    { oracleOrigin, devOrigin },
    async (page, site) => {
      const form = await openForm(page, site, "/en/contact");
      if (!(await sends(page, site))) return { sends: false };
      const before = mailCount(site);
      await fill(form, "en", { name: "Invented Values", email: "invented@example.com", message: "Itaca" });
      await form.getByRole("button", { name: tpl.enquiryForm.submit }).click();
      await expect(form.locator(":scope > .ad-notice[role='status']")).toContainText(siteWords.enquiry.notSentTitle, ANSWER);
      expect(mailCount(site)).toBe(before);
      return { sends: true, unknownItem: await shot(page) };
    },
    { ...OPTIONS, setup: visitor(invented) },
  );
  test.skip(!shots.oracle.sends || !shots.dev.sends, "a target does not send");
  expectEach(shots);
});

/** One target alone, as both() runs each: a browser context of its own, the pictures answered, no script error on the theme. */
async function one(browser, site, scenario, { setup, reducedMotion } = {}) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion });
  try {
    await site.stubPictures(context);
    if (setup) await setup(context, site);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    const value = await scenario(page, site);
    if (!site.isOracle) expect(errors, "the theme's scripts throw nothing").toEqual([]);
    return value;
  } finally {
    await context.close();
  }
}

for (const [lang, prefix] of LANGS) {
  test(`${lang}: an enquiry action's prefill: the tile band's «request samples» on the oracle, AFD.enquiry.prefill with its request on the theme`, async ({ browser, oracleOrigin, devOrigin }) => {
    const ds = words(lang).ds;
    // The oracle first: the band's own action, and the request it made, read back from the form (the chip's words and
    // the item the form carries). Then the theme, given the same request as an action gives it.
    const oracle = await one(
      browser,
      new Site("oracle", oracleOrigin),
      async (page, site) => {
        await openForm(page, site, `${prefix}${KORE}`);
        const band = page.locator("#range");
        await band.getByRole("radiogroup", { name: ds.surface }).getByRole("radio", { name: "GROOVE" }).click();
        await band.getByRole("radiogroup", { name: ds.colour }).getByRole("radio", { name: /^Forest/u }).click();
        await band.getByRole("link", { name: ds.requestSamples }).click();
        await expect(page.locator("#enquiry input[name='type'][value='samples']")).toBeFocused();
        const label = ((await page.locator("#enquiry .ad-chiprow button").last().textContent()) ?? "").trim();
        const item = JSON.parse(await page.locator("#enquiry input[name='item']").last().inputValue());
        return { label, item, prefilled: await shot(page) };
      },
      { ...OPTIONS, setup: visitor() },
    );
    expect(oracle.item.kind).toBe("choice");
    const request = { type: "samples", context: [{ id: "choice:kronos-kore-forest-groove", label: oracle.label, href: oracle.item.href }], focus: true };
    const dev = await one(
      browser,
      new Site("dev", devOrigin),
      async (page, site) => {
        await openForm(page, site, `${prefix}${KORE}`);
        await page.evaluate((value) => window.AFD.enquiry.prefill(value), request);
        await expect(page.locator("#enquiry input[name='type'][value='samples']")).toBeFocused();
        return await shot(page);
      },
      { ...OPTIONS, setup: visitor() },
    );
    expectSame({ oracle: oracle.prefilled, dev }, "prefilled");
  });
}
