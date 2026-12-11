// The breadcrumb (components/shell/Breadcrumb), adapted from the site's tests/e2e/breadcrumb.spec.ts: from 1051px the
// trail draws every item; to 1050px «…», the parent and the current page; «…», from the keyboard or with the mouse,
// shows the rest, and focus moves on to the first item it revealed, with its ring when the keyboard used it.
import { expect, test, words } from "./fixtures.mjs";

const WORDS = words("el").site.shell;
const HEIGHT = 900;
const WIDE = 1440;
const PRODUCT = "/products/zucchetti-z94281";

function drawnItems(trail) {
  return trail.locator("li").evaluateAll((items) =>
    items.filter((item) => item.checkVisibility()).map((item) => ({ text: (item.textContent ?? "").trim(), separator: getComputedStyle(item, "::before").content })),
  );
}

async function tabTo(page, control) {
  for (let step = 0; step < 100; step += 1) {
    await page.keyboard.press("Tab");
    if (await control.evaluate((element) => element === document.activeElement)) return;
  }
  throw new Error("Tab did not reach the control");
}

for (const width of [390, 900]) {
  for (const way of ["keyboard", "mouse"]) {
    test(`at ${width}px, «…» used with the ${way} shows every item of the trail and hands focus to the first one it revealed`, async ({ page, site }) => {
      await page.setViewportSize({ width: WIDE, height: HEIGHT });
      await site.open(page, PRODUCT);
      const trail = page.getByRole("navigation", { name: WORDS.breadcrumb, exact: true });
      const more = trail.getByRole("button", { name: WORDS.breadcrumbMore, exact: true });
      const whole = await drawnItems(trail);
      await expect(more).toBeHidden();
      expect(whole.length).toBeGreaterThanOrEqual(3);
      expect(whole[0].separator).toBe("none");

      await page.setViewportSize({ width, height: HEIGHT });
      await expect(more).toBeVisible();
      const folded = await drawnItems(trail);
      expect(folded).toHaveLength(3);
      expect(folded.slice(1)).toEqual(whole.slice(-2));
      const firstRevealed = trail.getByRole("link", { name: whole[0].text, exact: true });
      await expect(firstRevealed).toBeHidden();

      if (way === "keyboard") {
        await tabTo(page, more);
        await page.keyboard.press("Enter");
      } else {
        await more.click();
      }
      await expect(more).toBeHidden();
      await expect(trail).toHaveClass("crumb expanded");
      expect(await drawnItems(trail)).toEqual(whole);
      await expect(firstRevealed).toBeFocused();
      const ring = await firstRevealed.evaluate((link) => link.matches(":focus-visible"));
      expect(ring).toBe(way === "keyboard");

      await page.setViewportSize({ width: WIDE, height: HEIGHT });
      expect(await drawnItems(trail)).toEqual(whole);
      await expect(more).toBeHidden();
    });
  }
}
