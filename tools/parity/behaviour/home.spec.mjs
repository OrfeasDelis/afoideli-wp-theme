// Home (components/templates/home), adapted from the site's tests/e2e/home.spec.ts and extended to the opener's worlds
// and the two ways in: the opener at the top with the header over it; the line of brands slides, stops under the
// pointer and from its button, brings a focused brand whole into view and stands still under reduced motion without its
// button; a world's link brings its photograph forward; «Ανά είδος» / «Ανά χώρο» is a radio group that shows one set
// of tiles.
import { expect, test, words } from "./fixtures.mjs";

const EL = words("el");
const PAUSE = EL.site.common.pause;
const PLAY = EL.site.common.play;

function alphaOf(colour) {
  if (colour === "transparent") return 0;
  const channels = colour.match(/[\d.]+/gu) ?? [];
  return channels.length >= 4 ? Number(channels[3]) : 1;
}

for (const size of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "phone", width: 390, height: 844 },
]) {
  test(`the opener starts at the top of the window and the header lies over it (${size.name})`, async ({ page, site }) => {
    await page.setViewportSize({ width: size.width, height: size.height });
    await site.open(page, "/");
    const hero = await page.locator(".fb-home-hero").boundingBox();
    expect(hero?.y).toBe(0);
    const look = await page.locator("header.header").evaluate((element) => {
      const style = getComputedStyle(element);
      return { position: style.position, ground: style.backgroundColor, image: style.backgroundImage };
    });
    expect(look.position).toBe("absolute");
    expect(alphaOf(look.ground)).toBe(0);
    expect(look.image).toBe("none");
  });
}

function motionOf(track) {
  return track.evaluate((element) => {
    const style = getComputedStyle(element);
    return { name: style.animationName, play: style.animationPlayState, transform: style.transform };
  });
}

test.describe("the line of brands", () => {
  test("slides, and stops under the pointer and from its button", async ({ page, site }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await site.open(page, "/");
    const viewport = page.locator(".fb-home-brands__viewport");
    const track = page.locator(".fb-home-brands__track");
    await viewport.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    const before = await motionOf(track);
    expect(before.name).not.toBe("none");
    expect(before.play).toBe("running");
    await expect.poll(async () => (await motionOf(track)).transform).not.toBe(before.transform);
    await viewport.hover();
    expect((await motionOf(track)).play).toBe("paused");
    await page.mouse.move(0, 0);
    expect((await motionOf(track)).play).toBe("running");
    const button = page.getByRole("button", { name: PAUSE });
    await expect(button).toHaveAttribute("aria-controls", "home-brands-line");
    await button.click();
    await expect(page.locator(".fb-home-brands")).toHaveAttribute("data-paused", "true");
    expect((await motionOf(track)).play).toBe("paused");
    await page.getByRole("button", { name: PLAY }).click();
    await expect(page.locator(".fb-home-brands")).not.toHaveAttribute("data-paused", /./u);
    expect((await motionOf(track)).play).toBe("running");
  });

  test("shows each linked brand whole when it takes focus", async ({ page, site }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await site.open(page, "/");
    const viewport = page.locator(".fb-home-brands__viewport");
    await viewport.scrollIntoViewIfNeeded();
    await page.mouse.move(0, 0);
    await page.waitForTimeout(2500);
    const links = page.getByRole("list", { name: "Brands" }).getByRole("link");
    const count = await links.count();
    expect(count).toBeGreaterThan(0);
    for (let index = 0; index < count; index += 1) {
      const link = links.nth(index);
      await link.focus();
      const shown = await link.evaluate((element) => {
        const box = element.getBoundingClientRect();
        const clip = element.closest(".fb-home-brands__viewport")?.getBoundingClientRect();
        return clip !== undefined && box.left >= clip.left - 1 && box.right <= clip.right + 1;
      });
      expect(shown, `brand ${index}`).toBe(true);
    }
  });

  test("stands still under reduced motion, with no copy and no button", async ({ page, site }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1440, height: 900 });
    await site.open(page, "/");
    expect((await motionOf(page.locator(".fb-home-brands__track"))).name).toBe("none");
    await expect(page.locator(".fb-home-brands__line[aria-hidden='true']")).toBeHidden();
    await expect(page.getByRole("button", { name: PAUSE })).toHaveCount(0);
    const rights = await page
      .getByRole("list", { name: "Brands" })
      .getByRole("listitem")
      .evaluateAll((items) => items.map((item) => item.getBoundingClientRect().right));
    expect(rights.length).toBeGreaterThan(0);
    for (const right of rights) expect(right).toBeLessThanOrEqual(1440);
  });

  test("its button comes back when reduced motion is no longer asked for", async ({ page, site }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await site.open(page, "/");
    await expect(page.locator(".fb-home-brands__toggle")).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(page.getByRole("button", { name: PAUSE })).toHaveCount(1);
    await page.getByRole("button", { name: PAUSE }).click();
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".fb-home-brands__toggle")).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(page.getByRole("button", { name: PLAY })).toHaveCount(1);
    await expect(page.locator(".fb-home-brands")).toHaveAttribute("data-paused", "true");
  });
});

test.describe("the opener's worlds", () => {
  test("hovering or focusing a world brings its photograph forward and names it", async ({ page, site }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await site.open(page, "/");
    const worlds = page.locator(".fb-home-worlds a.fb-home-world");
    const images = page.locator(".fb-home-hero > img.fb-home-hero__image");
    await expect(worlds.first()).toHaveAttribute("data-active", "true");
    await expect(images.first()).toHaveAttribute("data-active", "true");
    const firstAlt = (await images.first().getAttribute("alt")) ?? "";
    expect(firstAlt.length).toBeGreaterThan(0);
    await worlds.nth(2).hover();
    await expect(worlds.nth(2)).toHaveAttribute("data-active", "true");
    await expect(worlds.first()).toHaveAttribute("data-active", "false");
    await expect(images.nth(2)).toHaveAttribute("data-active", "true");
    await expect(images.nth(2)).not.toHaveAttribute("aria-hidden", /./u);
    expect(((await images.nth(2).getAttribute("alt")) ?? "").length).toBeGreaterThan(0);
    await expect(images.first()).toHaveAttribute("alt", "");
    await expect(images.first()).toHaveAttribute("aria-hidden", "true");
    await worlds.nth(4).focus();
    await expect(images.nth(4)).toHaveAttribute("data-active", "true");
    await expect(images.nth(2)).toHaveAttribute("aria-hidden", "true");
  });
});

test.describe("by type, by space", () => {
  for (const [lang, prefix] of [
    ["el", ""],
    ["en", "/en"],
  ]) {
    test(`${lang}: a radio group with a roving tab stop that shows one set of tiles`, async ({ page, site }) => {
      const home = words(lang).site.home;
      await page.setViewportSize({ width: 1440, height: 900 });
      await site.open(page, prefix || "/");
      const group = page.getByRole("radiogroup", { name: home.browseLabel });
      const byType = group.getByRole("radio", { name: home.byType });
      const bySpace = group.getByRole("radio", { name: home.bySpace });
      const typePanel = page.locator(`[id="${await byType.getAttribute("aria-controls")}"]`);
      const spacePanel = page.locator(`[id="${await bySpace.getAttribute("aria-controls")}"]`);
      await expect(byType).toHaveAttribute("aria-checked", "true");
      await expect(byType).toHaveAttribute("tabindex", "0");
      await expect(bySpace).toHaveAttribute("tabindex", "-1");
      await expect(spacePanel).toBeHidden();
      await bySpace.click();
      await expect(bySpace).toHaveAttribute("aria-checked", "true");
      await expect(bySpace).toHaveAttribute("tabindex", "0");
      await expect(byType).toHaveAttribute("aria-checked", "false");
      await expect(typePanel).toHaveAttribute("hidden", "");
      await expect(spacePanel).toBeVisible();
      // The arrows move and choose, wrapping.
      await page.keyboard.press("ArrowRight");
      await expect(byType).toBeFocused();
      await expect(byType).toHaveAttribute("aria-checked", "true");
      await expect(typePanel).toBeVisible();
      await page.keyboard.press("ArrowLeft");
      await expect(bySpace).toBeFocused();
      await page.keyboard.press("Home");
      await expect(byType).toBeFocused();
      await page.keyboard.press("End");
      await expect(bySpace).toBeFocused();
      await expect(spacePanel).toBeVisible();
      // Tab leaves the group: the next stop is the first tile.
      await page.keyboard.press("Tab");
      await expect(spacePanel.locator("a").first()).toBeFocused();
    });
  }
});
