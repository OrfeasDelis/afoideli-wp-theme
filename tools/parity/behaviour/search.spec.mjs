// The search field and its picks (components/shell/SearchPicks), adapted from the site's tests/e2e/search.spec.ts and
// extended: no page carries the search list, the field loads it once, the first time it is used; the picks, the count,
// the line that says nothing was found, the keyboard (arrows, Enter, Escape), a brand's line, the field in the menu
// below 1050px, and a list that cannot be loaded. Queries are read from the list itself; words from the messages.
import { expect, searchDocument, test, words } from "./fixtures.mjs";

const DESKTOP = { width: 1440, height: 900 };

/** Every answer the page receives for a search document, in order. */
function documentAnswers(page, site) {
  const seen = [];
  page.on("response", (response) => {
    if (site.isSearchDocument(response.url())) seen.push(response);
  });
  return seen;
}

/** Opens the header's field, which loads the list the first time. */
async function openSearch(page, site) {
  const loaded = page.waitForResponse((response) => site.isSearchDocument(response.url()));
  await page.locator("button.hbtn--search").click();
  await loaded;
}

/** A word of the products' lines found in more products than the picks show (as the site's own spec picks it). */
function manyWord(lang) {
  const counts = new Map();
  for (const entry of searchDocument(lang).entries.filter((item) => item.kind === "product")) {
    for (const word of new Set(entry.meta.toLowerCase().split(/[\s·,]+/u))) if (word.length >= 6) counts.set(word, (counts.get(word) ?? 0) + 1);
  }
  const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  if (best === undefined || best[1] <= 8) throw new Error("no word of the products' lines is in more than eight of them");
  return best[0];
}

test.describe("the search list leaves the pages", () => {
  test.use({ viewport: DESKTOP });
  for (const path of ["/contact", "/en/contact"]) {
    test(`${path} carries no search list; the field loads it once, when first opened`, async ({ page, site, request }) => {
      const html = await (await request.get(site.address(path))).text();
      expect(html.match(/\\?"kind\\?":\\?"(?:brand|collection|product)\\?"/gu) ?? []).toHaveLength(0);
      const answers = documentAnswers(page, site);
      await site.open(page, path);
      expect(answers).toHaveLength(0);
      await openSearch(page, site);
      const lang = path.startsWith("/en") ? "en" : "el";
      const named = searchDocument(lang).entries.find((entry) => entry.kind === "collection" && entry.name.length >= 3);
      await page.locator("#header-search").pressSequentially(named.name.slice(0, 3), { delay: 20 });
      await expect(page.locator(".header-picks [role=option]").first()).toBeVisible();
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await page.locator("button.hbtn--search").click();
      await page.locator("#header-search").pressSequentially(named.name.slice(0, 3), { delay: 20 });
      await expect(page.locator(".header-picks [role=option]").first()).toBeVisible();
      expect(answers).toHaveLength(1);
      expect(answers[0].status()).toBe(200);
    });
  }
});

test.describe("the search's answers", () => {
  test.use({ viewport: DESKTOP });

  test("a query that finds nothing says so on screen", async ({ page, site }) => {
    await site.open(page, "/contact");
    await openSearch(page, site);
    await page.locator("#header-search").pressSequentially("zqxjw", { delay: 20 });
    const line = page.locator(".header-search-field .fb-search-none");
    await expect(line).toBeVisible();
    await expect(line).toHaveText(words("el").site.shell.searchNone);
    await expect(line).toHaveAttribute("role", "status");
    await expect(page.locator("#header-search")).toHaveAttribute("aria-expanded", "false");
  });

  test("a query with more matches than picks shows eight, the true count, and leads to every match", async ({ page, site }) => {
    await site.open(page, "/contact");
    await openSearch(page, site);
    const query = manyWord("el");
    await page.locator("#header-search").pressSequentially(query, { delay: 20 });
    const options = page.locator(".header-picks [role=option]");
    await expect(options).toHaveCount(9);
    const all = options.nth(8);
    await expect(all).toContainText(words("el").site.shell.searchAll);
    const total = Number((await all.locator("small").textContent()) ?? "0");
    expect(total).toBeGreaterThan(8);
    await expect(page.locator(".header-search-field [role=status]")).toHaveText(`${total} αποτελέσματα`);
    expect(site.path(await all.getAttribute("href"))).toBe(`/search?q=${encodeURIComponent(query)}`);
    await all.click();
    await expect.poll(() => site.path(page.url())).toBe(`/search?q=${encodeURIComponent(query)}`);
  });

  test("one character finds nothing yet and offers no picks", async ({ page, site }) => {
    await site.open(page, "/contact");
    await openSearch(page, site);
    await page.locator("#header-search").pressSequentially("k", { delay: 20 });
    await expect(page.locator(".header-picks")).toHaveCount(0);
    await expect(page.locator(".header-search-field [role=status]")).toHaveText("");
    // Enter with a query too short to be matched leads nowhere.
    await page.keyboard.press("Enter");
    expect(site.path(page.url())).toBe("/contact");
  });
});

test.describe("the keyboard in the header's field", () => {
  test.use({ viewport: DESKTOP });

  test("the arrows move through the picks, Enter opens the chosen one", async ({ page, site }) => {
    await site.open(page, "/contact");
    await openSearch(page, site);
    const field = page.locator("#header-search");
    await field.pressSequentially("kron", { delay: 20 });
    const options = page.locator(".header-picks [role=option]");
    await expect(options).toHaveCount(9);
    await expect(field).toHaveAttribute("aria-expanded", "true");
    await expect(field).toHaveAttribute("aria-controls", "header-search-picks");
    await expect(field).not.toHaveAttribute("aria-activedescendant", /./u);
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("ArrowDown");
    await expect(options.nth(1)).toHaveAttribute("aria-selected", "true");
    await expect(field).toHaveAttribute("aria-activedescendant", (await options.nth(1).getAttribute("id")) ?? "");
    await expect(field).toBeFocused();
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("ArrowUp");
    await expect(field).not.toHaveAttribute("aria-activedescendant", /./u);
    // Down never goes past the last option.
    for (let step = 0; step < 12; step += 1) await page.keyboard.press("ArrowDown");
    await expect(options.nth(8)).toHaveAttribute("aria-selected", "true");
    await page.keyboard.press("ArrowUp");
    const chosen = site.path(await options.nth(7).getAttribute("href"));
    await page.keyboard.press("Enter");
    await expect.poll(() => site.path(page.url())).toBe(chosen);
  });

  test("Escape clears the query, then closes the field and gives focus back to its button", async ({ page, site }) => {
    const { ds } = words("el");
    await site.open(page, "/contact");
    const button = page.locator("button.hbtn--search");
    await expect(button).toHaveText(`${ds.search} +`);
    await openSearch(page, site);
    await expect(page.locator("#header-search")).toBeFocused();
    await expect(button).toHaveText(`${ds.close} +`);
    await expect(button).toHaveAttribute("aria-expanded", "true");
    await page.locator("#header-search").pressSequentially("kron", { delay: 20 });
    await page.keyboard.press("Escape");
    await expect(page.locator("#header-search")).toHaveValue("");
    await expect(page.locator(".header-picks")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.locator("#header-search")).toHaveCount(0);
    await expect(button).toBeFocused();
    await expect(button).toHaveText(`${ds.search} +`);
    await expect(button).toHaveAttribute("aria-expanded", "false");
    // The button closes it too, and a field opened again starts empty.
    await button.click();
    await page.locator("#header-search").fill("kron");
    await button.click();
    await expect(page.locator("#header-search")).toHaveCount(0);
    await button.click();
    await expect(page.locator("#header-search")).toHaveValue("");
  });

  test("a pick clicked opens its page; a click with a modifier key is left to the browser", async ({ page, site, context }) => {
    await site.open(page, "/contact");
    await openSearch(page, site);
    await page.locator("#header-search").pressSequentially("kron", { delay: 20 });
    const first = page.locator(".header-picks [role=option]").first();
    const target = site.path(await first.getAttribute("href"));
    const opened = context.waitForEvent("page");
    await first.click({ modifiers: ["ControlOrMeta"] });
    await (await opened).close();
    expect(site.path(page.url())).toBe("/contact");
    await expect(page.locator("#header-search")).toBeVisible();
    await first.click();
    await expect.poll(() => site.path(page.url())).toBe(target);
  });
});

// Enter in a search field with no pick chosen opens the results page with what was typed, in the page's language.
test.describe("Enter in the header's field", () => {
  test.use({ viewport: DESKTOP });
  for (const prefix of ["", "/en"]) {
    test(`with no pick chosen opens the results page with what was typed (${prefix || "/"})`, async ({ page, site }) => {
      await site.open(page, `${prefix}/contact`);
      await openSearch(page, site);
      const query = manyWord(prefix === "" ? "el" : "en");
      await page.locator("#header-search").pressSequentially(query, { delay: 20 });
      await expect(page.locator(".header-picks [role=option]").first()).toBeVisible();
      await page.keyboard.press("Enter");
      await page.waitForURL((address) => site.path(`${address.pathname}`) === `${prefix}/search` && address.searchParams.get("q") === query);
      await site.ready(page);
      await expect(page.locator("#search-page-query")).toHaveValue(query);
      await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    });
  }
});

test.describe("Enter in the menu's field below 1050px", () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const prefix of ["", "/en"]) {
    test(`opens the pick the arrows chose, and with none chosen the results page with what was typed (${prefix || "/"})`, async ({ page, site }) => {
      await site.open(page, `${prefix}/contact`);
      const loaded = page.waitForResponse((response) => site.isSearchDocument(response.url()));
      await page.locator("#menu-toggle").click();
      await loaded;
      const query = manyWord(prefix === "" ? "el" : "en");
      const first = page.locator(".menu-search .header-picks [role=option]").first();
      await page.locator("#panel-search").pressSequentially(query, { delay: 20 });
      await expect(first).toBeVisible();
      const chosen = site.path(await first.getAttribute("href"));
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("Enter");
      await expect.poll(() => site.path(page.url())).toBe(chosen);
      await site.ready(page);
      await expect(page.locator(".menu-panel")).toHaveCount(0);
      await site.open(page, `${prefix}/contact`);
      await page.locator("#menu-toggle").click();
      await page.locator("#panel-search").pressSequentially(query, { delay: 20 });
      await expect(first).toBeVisible();
      await page.keyboard.press("Enter");
      await page.waitForURL((address) => site.path(address.pathname) === `${prefix}/search` && address.searchParams.get("q") === query);
      await site.ready(page);
      await expect(page.locator("#search-page-query")).toHaveValue(query);
    });
  }
});

test.describe("a brand among the picks", () => {
  test.use({ viewport: DESKTOP });
  for (const [prefix, lang] of [
    ["", "el"],
    ["/en", "en"],
  ]) {
    test(`shows the word for a brand alone as its line (${prefix || "/"})`, async ({ page, site }) => {
      const word = words(lang).site.shell.kindBrand;
      await site.open(page, `${prefix}/contact`);
      await openSearch(page, site);
      const brand = searchDocument(lang).entries.find((entry) => entry.kind === "brand" && entry.meta.length > word.length);
      await page.locator("#header-search").pressSequentially(brand.name, { delay: 20 });
      const option = page.locator(".header-picks [role=option]").filter({ has: page.locator("span", { hasText: new RegExp(`^${brand.name}$`, "u") }) });
      await expect(option.first()).toBeVisible();
      expect(site.path(await option.first().getAttribute("href"))).toBe(brand.href);
      await expect(option.first().locator("small")).toHaveText(word);
    });
  }
});

test("a list that cannot be loaded leaves one option, every match on the results page, without a count", async ({ page, site }) => {
  await page.setViewportSize(DESKTOP);
  const isDocument = (address) => site.isSearchDocument(address.href);
  await page.route(isDocument, (route) => route.fulfill({ status: 500, body: "" }));
  await site.open(page, "/contact");
  await page.locator("button.hbtn--search").click();
  await page.locator("#header-search").pressSequentially("kron", { delay: 20 });
  const options = page.locator(".header-picks [role=option]");
  await expect(options).toHaveCount(1);
  await expect(options.first()).toHaveText(`${words("el").site.shell.searchAll} `);
  await expect(options.first().locator("small")).toHaveCount(0);
  expect(site.path(await options.first().getAttribute("href"))).toBe("/search?q=kron");
  await expect(page.locator(".header-search-field [role=status]")).toHaveText("");
  // The next use asks again.
  await page.unroute(isDocument);
  await page.keyboard.press("Escape");
  await page.locator("#header-search").pressSequentially("kron", { delay: 20 });
  await expect(options).toHaveCount(9);
});

test("the English field finds an English word and opens the English page", async ({ page, site }) => {
  const en = words("en");
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/en/contact");
  await page.getByRole("button", { name: en.ds.search }).click();
  const field = page.getByRole("combobox", { name: en.ds.searchLabel });
  await field.fill("tiles");
  await expect(page.getByRole("option").first()).toBeVisible();
  await field.press("ArrowDown");
  await field.press("Enter");
  await expect.poll(() => site.path(page.url())).toMatch(/^\/en\/collections\/[a-z-]+$/u);
});
