// Structural comparison of the search's results page: /search?q=… drawn on the server by the Node site, and the pack's
// /search drawn by search-page.js in the browser. The whole <main> is compared, for the queries the header's search is
// compared with, and for empty, blank, very long, repeated and odd ones. Zero differences is the bar.
import { both, expect, test } from "./fixtures.mjs";
import { differences, snapshot } from "./tree.mjs";

function expectSame(shots, label = "") {
  expect(shots.oracle.roots.length, "the oracle drew what is compared").toBeGreaterThan(0);
  const found = differences(shots.oracle, shots.dev);
  test.info().annotations.push({ type: "differences", description: `${label ? `${label}: ` : ""}${found.length}` });
  expect(found, `${found.length} differences${label ? ` (${label})` : ""}:\n${found.slice(0, 40).join("\n")}`).toEqual([]);
}

/** The queries of compare-frame.spec.mjs, and the odd ones the results page reads in its own way. */
const QUERIES = {
  el: ["kron", "Kronos", "νιπτήρας", "νιπτηρας", "ΝΙΠΤΗΡΑΣ", "βρυσες", "24028436", "ζοχ564", "5x30", "έπιπλο μπάνιου", "koyzina", "Sant'Agostino", "zqxjw", "k", "  kron  "],
  en: ["kron", "Kronos", "basin", "washbasin", "tiles", "sauna", "wall tiles", "24028436", "ζοχ564", "ΖΟΧ564", "5x30", "νιπτηρας", "Sant'Agostino", "zqxjw", "k"],
};
/** Raw query strings, as an address carries them. */
const ODD = ["q=", "q=%20%20%20", "q=kron&q=florim", `q=${"ab".repeat(80)}`, `q=${"κ".repeat(99)}%20x`, "q=%3Cb%3Ex%3C%2Fb%3E", "q=%25", "q=a%26b", "q=%F0%9F%98%80kron", "q=a%00b", "q=a%0D%0Ab%09c", "q=kron+giant", "q=%E2%80%A8x"];

async function resultsMain(page, site, search) {
  await site.open(page, `${search.path}?${search.query}`);
  if (!site.isOracle) await page.waitForFunction(() => window.AFD.searchPage !== undefined && window.AFD.searchPage.ready === true);
  return snapshot(page, ["main"]);
}

for (const [lang, prefix] of [
  ["el", ""],
  ["en", "/en"],
]) {
  for (const query of QUERIES[lang]) {
    test(`${lang}: /search?q=${query}`, async ({ browser, oracleOrigin, devOrigin }) => {
      const search = { path: `${prefix}/search`, query: `q=${encodeURIComponent(query)}` };
      const shots = await both(browser, { oracleOrigin, devOrigin }, (page, site) => resultsMain(page, site, search));
      expectSame(shots);
    });
  }
}

for (const query of ODD) {
  test(`el: /search?${query.length > 40 ? `${query.slice(0, 40)}…` : query}`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(browser, { oracleOrigin, devOrigin }, (page, site) => resultsMain(page, site, { path: "/search", query }));
    expectSame(shots);
  });
}

test("el: a results page with saved items: its toggles read as saved", async ({ browser, oracleOrigin, devOrigin }) => {
  const shots = await both(
    browser,
    { oracleOrigin, devOrigin },
    async (page, site) => {
      const main = await resultsMain(page, site, { path: "/search", query: "q=rocks" });
      await expect(page.locator('main button.ad-savebtn[aria-pressed="true"]')).toHaveCount(1);
      await page.locator("main button.ad-savebtn").nth(1).click();
      return { main, after: await snapshot(page, ["main", "header"]) };
    },
    {
      setup: (context) =>
        context.addInitScript(() =>
          localStorage.setItem(
            "afoideli:saved-list:v1",
            JSON.stringify([{ id: "kronos-rocks", kind: "collection", name: "Rocks", brand: "Kronos", href: "/collections/kronos-rocks" }]),
          ),
        ),
    },
  );
  expectSame({ oracle: shots.oracle.after, dev: shots.dev.after }, "after a save");
});
