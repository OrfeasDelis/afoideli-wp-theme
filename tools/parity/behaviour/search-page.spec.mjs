// The search's results page, /search?q=… (components/pages/SearchResultsView.tsx): the count and the query over the
// one h1, the field holding the query, a section per kind with every match a link, «Εμφάνιση όλων (n)» opening in
// place, the form that asks again, the words that say nothing was found with their link to a visit, a save from a
// result, and no sideways scroll (from the site's tests/e2e/search.spec.ts). Queries and counts come from the search
// document; words from the messages.
import { readFileSync } from "node:fs";
import { expect, searchDocument, test, words } from "./fixtures.mjs";

/** The site's matcher as the theme ships it, run here with a window of its own. */
const shim = {};
new Function("window", readFileSync(new URL("../../../theme/afoideli/assets/js/gen/search.js", import.meta.url), "utf8"))(shim);
const search = shim.AFD.lib.search;
const matches = (lang, query) => search.findAll(search.prepareSearch(search.parseSearchDocument(searchDocument(lang))), query);

async function openResults(page, site, sitePath) {
  await site.open(page, sitePath);
  if (!site.isOracle) await page.waitForFunction(() => window.AFD.searchPage !== undefined && window.AFD.searchPage.ready === true);
}

for (const [lang, prefix, query] of [
  ["el", "", "kron"],
  ["en", "/en", "basin"],
]) {
  test(`${lang}: the results of «${query}»: the count, the field, a section per kind, every match a link`, async ({ page, site }) => {
    const found = matches(lang, query);
    const page_ = words(lang).site;
    await page.setViewportSize({ width: 1440, height: 900 });
    await openResults(page, site, `${prefix}/search?q=${encodeURIComponent(query)}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    const kicker = page_.searchPage.kicker.replace(/\{count, plural, one \{# [^}]*\} other \{# ([^}]*)\}\}/u, `${found.length} $1`).replace("{query}", query);
    await expect(page.locator(".fb-page-hero .kicker")).toHaveText(kicker);
    await expect(page.locator("#search-page-query")).toHaveValue(query);
    const links = await page.locator("main section .ad-grid a[href], main .brand-directory a[href]").evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href")));
    // Grouped by kind, brands first, each group in the document's order.
    const grouped = ["brand", "collection", "product"].flatMap((kind) => found.filter((entry) => entry.kind === kind));
    expect(links.map((href) => site.path(href))).toEqual(grouped.map((entry) => entry.href));
    for (const kind of ["collection", "product"]) {
      const count = found.filter((entry) => entry.kind === kind).length;
      if (count === 0) continue;
      const section = page.locator(`main section[aria-labelledby="search-${kind}s"]`);
      await expect(section.locator(".kicker").first()).toContainText(String(count));
      if (count > 8) await expect(section.locator("details.fb-rest > summary")).toHaveText(words(lang).tpl.swatchGroup.showAll.replace("{count}", String(count)));
    }
  });
}

test("«show all» opens the rest of a group in place, and a link inside it leads to its page", async ({ page, site }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openResults(page, site, "/search?q=kron");
  const rest = page.locator('main section[aria-labelledby="search-products"] details.fb-rest');
  await expect(rest).not.toHaveAttribute("open", "");
  await rest.locator("summary").click();
  await expect(rest).toHaveAttribute("open", "");
  const link = rest.locator(".ad-card__name a").first();
  const target = site.path(await link.getAttribute("href"));
  await link.click();
  await expect.poll(() => site.path(page.url())).toBe(target);
});

test("the form asks again: the results of the new query, in the same language", async ({ page, site }) => {
  await openResults(page, site, "/en/search?q=kron");
  await page.locator("#search-page-query").fill("sauna");
  await page.locator("main form button[type=submit]").click();
  await page.waitForURL((address) => site.path(address.pathname) === "/en/search" && address.searchParams.get("q") === "sauna");
  await openResults(page, site, `/en/search?q=sauna`);
  await expect(page.locator(".fb-page-hero .kicker")).toContainText("«sauna»");
});

for (const [lang, prefix] of [
  ["el", ""],
  ["en", "/en"],
]) {
  test(`${lang}: a query that finds nothing says so, with a link to ask an adviser`, async ({ page, site }) => {
    const panel = words(lang).tpl.searchPanel;
    await openResults(page, site, `${prefix}/search?q=zqxjw`);
    const section = page.locator("main > section.shell.fb-brand-section").first();
    await expect(section.locator("p").first()).toHaveText(panel.noResults.replace("{query}", "zqxjw"));
    await expect(section.locator("p").nth(1)).toHaveText(panel.noResultsHelp.replace(/<\/?link>/gu, ""));
    const link = section.locator("a.ad-link");
    expect(site.path(await link.getAttribute("href"))).toBe(`${prefix}/contact`);
  });
}

test("a blank query is the page with no query; a long one is cut to 100 characters", async ({ page, site }) => {
  await openResults(page, site, "/search?q=%20%20");
  await expect(page.locator(".fb-page-hero .kicker")).toHaveCount(0);
  await expect(page.locator("#search-page-query")).toHaveValue("");
  await expect(page.locator("main > section")).toHaveCount(1);
  await openResults(page, site, `/search?q=${"x".repeat(150)}`);
  await expect(page.locator("#search-page-query")).toHaveValue("x".repeat(100));
});

test("a result's save toggle saves it, as on a listing", async ({ page, site }) => {
  const { ds } = words("el");
  await openResults(page, site, "/search?q=rocks");
  const toggle = page.locator("main button.ad-savebtn").first();
  const label = (await toggle.getAttribute("aria-label")) ?? "";
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(toggle).toHaveAttribute("aria-label", label.replace(ds.save, ds.removeFrom));
  await expect(page.locator(".ad-page > [role=status]:last-child")).toContainText(ds.addedToast);
  await expect(page.locator("header button[aria-haspopup=dialog]")).toHaveAttribute("aria-label", `${ds.shortlist} (1)`);
});

for (const width of [390, 1440]) {
  test(`the results page has no sideways scroll at ${width}px, in Greek and English`, async ({ page, site }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const path of ["/search?q=%CE%BD%CE%B9%CF%80%CF%84%CE%AE%CF%81%CE%B1%CF%82", "/en/search?q=basin"]) {
      await openResults(page, site, path);
      const sideways = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(sideways, path).toBeLessThanOrEqual(0);
    }
  });
}
