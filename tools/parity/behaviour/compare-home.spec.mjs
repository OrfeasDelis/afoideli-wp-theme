// Structural comparisons of Home: its main as it stands once the scripts run (they change nothing until the visitor
// acts), the opener after the worlds were hovered and focused, the two ways in after «Ανά χώρο» and the arrows, and the
// line of brands paused and under reduced motion. Zero differences is the bar.
import { both, expect, test } from "./fixtures.mjs";
import { differences, snapshot } from "./tree.mjs";

function expectSame(shots, label = "") {
  expect(shots.oracle.roots.length, "the oracle drew what is compared").toBeGreaterThan(0);
  const found = differences(shots.oracle, shots.dev);
  test.info().annotations.push({ type: "differences", description: `${label ? `${label}: ` : ""}${found.length}` });
  expect(found, `${found.length} differences${label ? ` (${label})` : ""}:\n${found.slice(0, 40).join("\n")}`).toEqual([]);
}

for (const [lang, prefix] of [
  ["el", ""],
  ["en", "/en"],
]) {
  test(`${lang}: Home's main once the scripts run, and the frame around it`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
      await site.open(page, prefix || "/");
      await page.mouse.move(0, 0);
      return snapshot(page, ["header", "main", "footer", "#list-drawer", ".ad-page > [role=status]:last-child"]);
    });
    expectSame(shots);
  });

  test(`${lang}: the opener after its worlds were hovered and focused`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
      await site.open(page, prefix || "/");
      await page.locator(".fb-home-worlds a").nth(2).hover();
      const hovered = await snapshot(page, [".fb-home-hero"]);
      await page.locator(".fb-home-worlds a").nth(4).focus();
      return { hovered, focused: await snapshot(page, [".fb-home-hero"]) };
    });
    expectSame({ oracle: shots.oracle.hovered, dev: shots.dev.hovered }, "hovered");
    expectSame({ oracle: shots.oracle.focused, dev: shots.dev.focused }, "focused");
  });

  test(`${lang}: the two ways in after «by space» and the arrows`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
      await site.open(page, prefix || "/");
      await page.locator(".fb-home-browse [role=radio]").nth(1).click();
      const space = await snapshot(page, [".fb-home-categories"]);
      await page.keyboard.press("ArrowLeft");
      return { space, back: await snapshot(page, [".fb-home-categories"]) };
    });
    expectSame({ oracle: shots.oracle.space, dev: shots.dev.space }, "by space");
    expectSame({ oracle: shots.oracle.back, dev: shots.dev.back }, "back by type");
  });

  test(`${lang}: the line of brands paused, and played again`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(browser, { oracleOrigin, devOrigin }, async (page, site) => {
      await site.open(page, prefix || "/");
      await page.locator(".fb-home-brands__toggle").click();
      await expect(page.locator(".fb-home-brands")).toHaveAttribute("data-paused", "true");
      const paused = await snapshot(page, [".fb-home-brands"]);
      await page.locator(".fb-home-brands__toggle").click();
      return { paused, played: await snapshot(page, [".fb-home-brands"]) };
    });
    expectSame({ oracle: shots.oracle.paused, dev: shots.dev.paused }, "paused");
    expectSame({ oracle: shots.oracle.played, dev: shots.dev.played }, "played");
  });

  test(`${lang}: the line of brands under reduced motion`, async ({ browser, oracleOrigin, devOrigin }) => {
    const shots = await both(
      browser,
      { oracleOrigin, devOrigin },
      async (page, site) => {
        await site.open(page, prefix || "/");
        await expect(page.locator(".fb-home-brands__toggle")).toHaveCount(0);
        return snapshot(page, [".fb-home-brands"]);
      },
      { reducedMotion: "reduce" },
    );
    expectSame(shots);
  });
}
