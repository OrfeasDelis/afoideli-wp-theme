// The enquiry form (components/ui/EnquiryForm: LiveEnquiryForm, useLiveEnquiryForm; the theme's enquiry-form.js and
// its routes, theme/afoideli/inc/enquiry/), on each target: the compact band of a record's page and its #enquiry links,
// the checks before sending and the summary that names each problem (keyboard and focus included), Contact's address
// (?type=, ?showroom=, ?category=) and the saved list it attaches, and the answers once the form sends: sent (one email
// to the owner, read back from the target's mailbox: the oracle's through the test mail server of tools/smtp-sink.mjs,
// the theme's through the test WordPress's catching plugin, tools/wp/mu-mail.php), refused by the mail server, and an
// attached item the site does not name. Greek and English. Words from the messages.
//
// Sending needs targets that send: the oracle of tools/parity/enquiry-oracle.mjs (AFD_ORACLE=http://localhost:3206) and
// the test WordPress (AFD_DEV=http://localhost:<AFD_WP_PORT>); a target that cannot send (an oracle without mail
// settings, the dev server, which has no routes) skips those tests. The mail server's refusal is a file in the target's
// mailbox (refuse, fail) that every send sees while it exists: run with one worker (AFD_WORKERS=1). Each test comes from a
// network of its own (X-Forwarded-For, which both targets read as their front proxy's here), so that no limit of the
// site's stops the next; the oracle's limits are per process (restart it after many runs), the theme's are transients
// (php tools/wp/enquiry-store.php .work/wp clear).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, words } from "./fixtures.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const MAILBOX = {
  oracle: process.env.AFD_SINK_DIR ?? path.join(ROOT, ".work", "smtp-sink"),
  dev: process.env.AFD_WP_MAIL_DIR ?? path.join(ROOT, ".work", "wp-mail"),
};
/** The file whose presence makes the target's mail refuse every message. */
const REFUSE = { oracle: "refuse", dev: "fail" };
/** The form waits out its minimum time before it sends: an answer may take that long. */
const ANSWER = { timeout: 15_000 };
const SAVED = "afoideli:saved-list:v1";
const PRODUCT = "/products/fantini-nostromo-24028436";
const KORE = "/collections/kronos-kore";

let network = Math.floor(Math.random() * 50_000);
/** A network of the test's own: every request of its page comes from it. */
async function visitor(page) {
  network += 1;
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": `10.${200 + (Math.floor(network / 250) % 50)}.${network % 250}.7` });
}

/** Opens a page and waits until its form can be used: hydrated, or the theme's enquiry script started. */
async function openForm(page, site, sitePath) {
  await site.open(page, sitePath);
  if (!site.isOracle) await page.waitForFunction(() => window.AFD.enquiry !== undefined && window.AFD.enquiry.ready === true);
  return page.locator("#enquiry form");
}

/** Whether the target's form sends: the oracle draws no caption beside its button then, the theme names its route. */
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

const mailFiles = (site) => {
  const dir = MAILBOX[site.target];
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((file) => file.endsWith(".eml")).sort() : [];
};
/** Encoded words (RFC 2047, B and Q) read back as text. */
const decodeWords = (value) =>
  value.replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=(?:\s+(?==\?))?/gu, (_, charset, encoding, text) =>
    encoding.toUpperCase() === "B" ? Buffer.from(text, "base64").toString("utf8") : Buffer.from(text.replace(/_/gu, " ").replace(/=([0-9A-Fa-f]{2})/gu, (__, hex) => String.fromCharCode(parseInt(hex, 16))), "latin1").toString("utf8"),
  );
/** The messages the target's mailbox received since `before`, each as the owner reads it. */
function received(site, before) {
  const dir = MAILBOX[site.target];
  return mailFiles(site)
    .filter((file) => !before.includes(file))
    .map((file) => {
      const raw = fs.readFileSync(path.join(dir, file), "latin1");
      const cut = raw.indexOf("\r\n\r\n");
      const head = raw.slice(0, cut).replace(/\r\n[ \t]+/gu, " ").split("\r\n");
      const header = (name) => head.find((line) => line.toLowerCase().startsWith(`${name}:`))?.slice(name.length + 1).trim() ?? null;
      return {
        to: header("to"),
        replyTo: header("reply-to"),
        subject: decodeWords(header("subject") ?? ""),
        body: Buffer.from(raw.slice(cut + 4).replace(/\s+/gu, ""), "base64").toString("utf8"),
      };
    });
}

async function fill(form, lang, { name, email, message }) {
  const t = words(lang).tpl.enquiryForm;
  if (await form.locator(".site-enquiry__fields").isHidden()) await form.locator(".ad-choice").first().click();
  await form.getByLabel(t.name, { exact: true }).fill(name);
  await form.getByLabel(t.email, { exact: true }).fill(email);
  await form.locator("textarea[name='message']").fill(message);
  await form.locator("input[name='consent']").check();
}

const LANGS = [
  ["el", ""],
  ["en", "/en"],
];

test.use({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 } });

// The picture store cannot be reached from the test machine: its pictures are answered here, as in the comparisons.
test.beforeEach(async ({ page, site }) => {
  await site.stubPictures(page.context());
});

for (const [lang, prefix] of LANGS) {
  test(`${lang}: a record's band is compact: closed, the four types; a type opens its fields`, async ({ page, site }) => {
    await visitor(page);
    const form = await openForm(page, site, `${prefix}${PRODUCT}`);
    await expect(form.locator(".site-enquiry__fields")).toBeHidden();
    await expect(form.locator(".ad-choice")).toHaveCount(4);
    await form.locator(".ad-choice").nth(1).click();
    await expect(form.locator("input[name='type'][value='samples']")).toBeChecked();
    await expect(form.locator(".site-enquiry__fields")).toBeVisible();
    await expect(form.getByLabel(words(lang).tpl.enquiryForm.name, { exact: true })).toBeVisible();
  });

  test(`${lang}: the page's own #enquiry link opens the band on information, focused`, async ({ page, site }) => {
    await visitor(page);
    const form = await openForm(page, site, `${prefix}${PRODUCT}`);
    await page.locator("main a[href='#enquiry']").first().click();
    const info = form.locator("input[name='type'][value='info']");
    await expect(info).toBeChecked();
    await expect(info).toBeFocused();
    await expect(form.locator(".site-enquiry__fields")).toBeVisible();
  });

  test(`${lang}: a page opened at #enquiry opens its band on the page's own type (a tile collection's: samples)`, async ({ page, site }) => {
    await visitor(page);
    const form = await openForm(page, site, `${prefix}${KORE}#enquiry`);
    await expect(form.locator(".site-enquiry__fields")).toBeVisible();
    await expect(form.locator("input[name='type']:checked")).toHaveCount(1);
    await expect(form.locator("input[name='type'][value='samples']")).toBeChecked();
  });

  test(`${lang}: Enter in an empty form names every problem at the top, focused; its links and the keyboard reach each field`, async ({ page, site }) => {
    const t = words(lang).tpl.enquiryForm;
    await visitor(page);
    const form = await openForm(page, site, `${prefix}/contact`);
    const name = form.getByLabel(t.name, { exact: true });
    await name.focus();
    await page.keyboard.press("Enter");
    const summary = form.locator(":scope > .ad-notice--error:not([role])");
    await expect(summary).toBeVisible();
    await expect(summary).toBeFocused();
    await expect(summary).toContainText(t.errorSummaryTitle);
    await expect(summary).toContainText(t.errorConsent);
    await expect(name).toHaveAttribute("aria-invalid", "true");
    const links = summary.locator("a[href^='#']");
    expect(await links.count()).toBeGreaterThanOrEqual(3);
    // The first link, from the keyboard: Tab to it, Enter follows it to its field, and the address stays as it is.
    const address = page.url();
    await page.keyboard.press("Tab");
    await expect(links.first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(name).toBeFocused();
    expect(page.url()).toBe(address);
    // A field fixed clears its error as it is typed; one left wrong keeps it when focus leaves.
    await page.keyboard.type("Ελένη");
    await expect(name).not.toHaveAttribute("aria-invalid", "true");
    const email = form.getByLabel(t.email, { exact: true });
    await email.fill("not-an-address");
    await email.blur();
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(form.locator(`#${await email.getAttribute("aria-describedby").then((ids) => ids.split(" ").at(-1))}`)).toContainText(t.errorEmail);
  });

  test(`${lang}: the type radios move with the arrow keys and change what the form asks for`, async ({ page, site }) => {
    await visitor(page);
    const form = await openForm(page, site, `${prefix}/contact`);
    const types = form.locator("input[name='type']");
    await types.first().focus();
    await page.keyboard.press("ArrowDown");
    await expect(types.nth(1)).toBeChecked();
    await expect(types.nth(1)).toBeFocused();
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(form.locator("input[name='type'][value='showroom']")).toBeChecked();
  });

  test(`${lang}: Contact's address presets the form with what the site offers, and ignores the rest`, async ({ page, site }) => {
    await visitor(page);
    const cases = [
      ["?type=samples", { type: "samples" }],
      ["?type=showroom&showroom=kolonaki", { type: "showroom", showroom: "kolonaki" }],
      ["?showroom=peristeri", { showroom: "peristeri" }],
      ["?type=info&category=enclosures", { type: "info", category: "enclosures" }],
      ["?category=tiles", { category: "tiles" }],
      ["?type=complaint&showroom=athens&category=cars", {}],
      ["?type=samples&type=project", {}],
    ];
    const bare = await openForm(page, site, `${prefix}/contact`);
    const bareType = await bare.locator("input[name='type']:checked").getAttribute("value").catch(() => null);
    const bareRoom = await bare.locator("select[name='showroom']").inputValue();
    for (const [query, expected] of cases) {
      const form = await openForm(page, site, `${prefix}/contact${query}`);
      const checked = form.locator("input[name='type']:checked");
      if (expected.type === undefined && bareType === null) await expect(checked).toHaveCount(0);
      else await expect(checked).toHaveAttribute("value", expected.type ?? bareType);
      await expect(form.locator("select[name='showroom']"), query).toHaveValue(expected.showroom ?? bareRoom);
      if (expected.category === undefined) await expect(form.locator("input[name='category']"), query).toHaveCount(0);
      else await expect(form.locator("input[type='hidden'][name='category']"), query).toHaveValue(expected.category);
    }
  });

  test(`${lang}: Contact attaches the saved list; a chip removes its item, and focus moves on`, async ({ page, site }) => {
    const t = words(lang).tpl.enquiryForm;
    await visitor(page);
    const list = [
      { id: "kronos-kore", kind: "collection", name: "Kore", brand: "Kronos", href: `${prefix}${KORE}` },
      { id: "nostromo", kind: "model", name: "Nostromo", brand: "Fantini", href: `${prefix}${PRODUCT}` },
    ];
    await page.addInitScript(([key, items]) => window.localStorage.setItem(key, JSON.stringify(items)), [SAVED, list]);
    const form = await openForm(page, site, `${prefix}/contact`);
    const chips = form.locator(".ad-chiprow").getByRole("button");
    await expect(chips).toHaveCount(2);
    await expect(chips.first()).toContainText("Kronos Kore");
    await expect(chips.first()).toHaveAttribute("aria-label", t.removeItem.replace("{item}", (await chips.first().textContent()).trim()));
    await chips.first().click();
    await expect(chips).toHaveCount(1);
    await expect(chips.first()).toBeFocused();
    await chips.first().press("Enter");
    await expect(chips).toHaveCount(0);
    await expect(form.locator("select[name='showroom']")).toBeFocused();
    await expect(form.locator(".ad-chiprow")).toHaveText(t.noContextShort);
  });

  test(`${lang}: sent: one email to the owner with what the visitor wrote; the notice says so, focused; the form is empty again`, async ({ page, site }) => {
    const { tpl, site: siteWords } = words(lang);
    await visitor(page);
    const pagePath = lang === "el" ? KORE : "/en/contact";
    const form = await openForm(page, site, pagePath);
    test.skip(!(await sends(page, site)), "this target does not send");
    const before = mailFiles(site);
    await fill(form, lang, { name: "Ελένη Δοκιμή", email: "eleni@example.com", message: "Καλησπέρα,\nθα ήθελα δείγματα." });
    await form.getByRole("button", { name: tpl.enquiryForm.submit }).click();
    const notice = form.locator(":scope > .ad-notice[role='status']");
    await expect(notice).toContainText(siteWords.enquiry.sentTitle, ANSWER);
    await expect(notice).toBeFocused();
    await expect(form.getByLabel(tpl.enquiryForm.name, { exact: true })).toHaveValue("");
    await expect(form.locator("textarea[name='message']")).toHaveValue("");
    await expect.poll(() => received(site, before).length).toBe(1);
    const [mail] = received(site, before);
    expect(mail.replyTo).toMatch(/^<?eleni@example\.com>?$/u);
    expect(mail.to).not.toContain("eleni@example.com");
    expect(mail.subject).toMatch(/^Αίτημα από τον ιστότοπο: /u);
    expect(mail.body).toContain("Ονοματεπώνυμο: Ελένη Δοκιμή\r\n");
    expect(mail.body).toContain("Μήνυμα:\r\nΚαλησπέρα,\r\nθα ήθελα δείγματα.\r\n");
    expect(mail.body).toContain(`Γλώσσα της σελίδας: ${lang === "el" ? "Ελληνικά" : "Αγγλικά"}\r\n`);
    if (lang === "el") expect(mail.body).toContain("Σχετικά με: Kronos Kore\r\n");
  });
}

test("Contact's saved list and its category reach the email, each page once at its Greek address", async ({ page, site }) => {
  const { tpl, site: siteWords } = words("en");
  await visitor(page);
  const list = Array.from({ length: 3 }, (_, index) => ({ id: `kore-${index}`, kind: "collection", name: "Kore", brand: "Kronos", href: index === 0 ? KORE : `/en${KORE}` }));
  await page.addInitScript(([key, items]) => window.localStorage.setItem(key, JSON.stringify(items)), [SAVED, list]);
  const form = await openForm(page, site, "/en/contact?type=info&category=enclosures");
  test.skip(!(await sends(page, site)), "this target does not send");
  // The category is a chip of its own; the copies of one address are one chip, the Greek and the English address two.
  const chips = form.locator(".ad-chiprow").getByRole("button");
  await expect(chips).toHaveText(["Shower enclosures", "Kronos Kore", "Kronos Kore"]);
  const before = mailFiles(site);
  await fill(form, "en", { name: "List Visitor", email: "list@example.com", message: "Enclosures and Kore" });
  await form.getByRole("button", { name: tpl.enquiryForm.submit }).click();
  await expect(form.locator(":scope > .ad-notice[role='status']")).toContainText(siteWords.enquiry.sentTitle, ANSWER);
  await expect.poll(() => received(site, before).length).toBe(1);
  const [mail] = received(site, before);
  expect(mail.body).toContain("Αίτημα: Πληροφορίες\r\nΚατηγορία: Καμπίνες\r\n");
  expect(mail.body).toMatch(/Από τη λίστα επιλογών:\r\n- Kronos Kore \([^)]*\/collections\/kronos-kore\)\r\n(?!- )/u);
});

test("the mail server refuses: the notice says nothing was sent, gives the phones and the email address, and keeps the message", async ({ page, site }) => {
  const { tpl, site: siteWords } = words("el");
  await visitor(page);
  const form = await openForm(page, site, "/contact");
  test.skip(!(await sends(page, site)), "this target does not send");
  const refuse = path.join(MAILBOX[site.target], REFUSE[site.target]);
  fs.mkdirSync(MAILBOX[site.target], { recursive: true });
  fs.writeFileSync(refuse, "");
  try {
    const before = mailFiles(site);
    await fill(form, "el", { name: "Ελένη Δοκιμή", email: "eleni@example.com", message: "Δοκιμή" });
    await form.getByRole("button", { name: tpl.enquiryForm.submit }).click();
    const notice = form.locator(":scope > .ad-notice[role='status']");
    await expect(notice).toContainText(siteWords.enquiry.notSentTitle, ANSWER);
    await expect(notice).toContainText(siteWords.enquiry.failed);
    await expect(notice).toBeFocused();
    await expect(notice.locator("a[href^='tel:']").first()).toBeVisible();
    await expect(notice.locator("a[href^='mailto:']")).toBeVisible();
    await expect(form.locator("textarea[name='message']")).toHaveValue("Δοκιμή");
    expect(received(site, before)).toHaveLength(0);
  } finally {
    fs.rmSync(refuse, { force: true });
  }
});

test("an attached item the site does not name: refused with a notice that says so, nothing sent", async ({ page, site }) => {
  const { tpl, site: siteWords } = words("el");
  await visitor(page);
  const invented = [{ id: "itaca-invented", kind: "selection", name: "Itaca", brand: "Ceramica Cielo", sel: "Lavabo", href: "/collections/ceramica-cielo-itaca?t=EVIL&cc=PHISH&o=without&a=none" }];
  await page.addInitScript(([key, items]) => window.localStorage.setItem(key, JSON.stringify(items)), [SAVED, invented]);
  const form = await openForm(page, site, "/contact");
  test.skip(!(await sends(page, site)), "this target does not send");
  await expect(form.locator(".ad-chiprow").getByRole("button")).toHaveCount(1);
  const before = mailFiles(site);
  await fill(form, "el", { name: "Ελένη Δοκιμή", email: "eleni@example.com", message: "Itaca" });
  await form.getByRole("button", { name: tpl.enquiryForm.submit }).click();
  const notice = form.locator(":scope > .ad-notice[role='status']");
  await expect(notice).toContainText(siteWords.enquiry.notSentTitle, ANSWER);
  await expect(notice).toContainText(siteWords.enquiry.unknownItem.replace("{submit}", tpl.enquiryForm.submit));
  expect(received(site, before)).toHaveLength(0);
});

test("a showroom's page asks for a visit to that showroom", async ({ page, site }) => {
  await visitor(page);
  const form = await openForm(page, site, "/showrooms/kolonaki");
  await page.locator("main a[href='#enquiry']").first().click();
  await expect(form.locator(".site-enquiry__fields")).toBeVisible();
  const checked = await form.locator("input[name='type']:checked").getAttribute("value");
  expect(["info", "showroom"]).toContain(checked);
  await expect(form.locator("select[name='showroom']")).toHaveValue(/^(kolonaki|any)$/u);
});

test("without scripts the form is never lost silently: the site sends it; the theme sends nothing and says so, with the phones", async ({ browser, site }) => {
  const { tpl, site: siteWords } = words("el");
  network += 1;
  const context = await browser.newContext({
    javaScriptEnabled: false,
    reducedMotion: "reduce",
    viewport: { width: 1440, height: 900 },
    extraHTTPHeaders: { "x-forwarded-for": `10.${200 + (Math.floor(network / 250) % 50)}.${network % 250}.7` },
  });
  try {
    await site.stubPictures(context);
    const page = await context.newPage();
    await site.open(page, "/contact", { wait: false });
    const form = page.locator("#enquiry form");
    // Whether the target sends: the oracle draws no caption beside its button then; the theme's page names its route.
    const config = site.isOracle ? {} : JSON.parse((await page.locator("#afoideli-config").textContent()) ?? "{}");
    const sending = site.isOracle ? (await form.locator(".ad-btnrow .ad-caption").count()) === 0 && servedBySink(site) : Boolean(config.enquiry && config.enquiry.send);
    test.skip(!sending, "this target does not send");
    const before = mailFiles(site);
    await fill(form, "el", { name: "Χωρίς Σενάρια", email: "noscript@example.com", message: "Χωρίς σενάρια" });
    // The site's form must have been open for its minimum time.
    await page.waitForTimeout(3_200);
    await form.getByRole("button", { name: tpl.enquiryForm.submit }).click();
    const notice = page.locator("#enquiry .ad-notice[role='status']");
    if (site.isOracle) {
      await expect(notice).toContainText(siteWords.enquiry.sentTitle, ANSWER);
      await expect.poll(() => received(site, before).length).toBe(1);
    } else {
      await expect(notice).toContainText(siteWords.enquiry.notSentTitle, ANSWER);
      await expect(notice).toContainText(siteWords.enquiry.refused);
      await expect(notice.locator("a[href^='tel:']").first()).toBeVisible();
      await expect(notice.locator("a[href^='mailto:']")).toBeVisible();
      // Nothing of the request comes back in the page.
      await expect(page.locator("#enquiry input[name='name']")).toHaveValue("");
      expect(await page.content()).not.toContain("noscript@example.com");
      expect(received(site, before)).toHaveLength(0);
    }
  } finally {
    await context.close();
  }
});
