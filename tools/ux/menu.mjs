// With the review pack and npm run dev running, use node tools/ux/menu.mjs.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const lang of ["el", "en"]) {
    const {
      FrameNav: { menu },
    } = JSON.parse(readFileSync(`theme/afoideli/data/shell-${lang}.json`, "utf8"));
    const categories = menu.columns.flat();
    const expected = [
      menu.allProducts,
      ...categories.flatMap((c) => [c.title, ...c.links]),
      ...menu.library.links,
      ...menu.spaces.links,
      ...menu.showrooms.links,
      menu.enquiry,
    ]
      .map((e) => e.href)
      .sort();
    for (const width of [320, 390, 768, 850, 851, 1050, 1051, 1440]) {
      const touch = width <= 1050;
      const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: touch });
      page.setDefaultTimeout(4500);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.route("https://**", (route) => route.abort());
      await page.goto("http://localhost:3205/" + (lang === "en" ? "en/" : ""), { waitUntil: "domcontentloaded" });
      const toggle = page.locator("#menu-toggle");
      if (touch) await toggle.tap();
      else await toggle.press("Enter");
      const panel = page.locator("#menu-panel.open");
      await panel.waitFor();
      const destinations = new Set();
      const collect = async () => {
        for (const href of await panel
          .locator("a:visible")
          .evaluateAll((rows) => rows.map((a) => (a.pathname.replace(/\/$/, "") || "/") + a.hash)))
          destinations.add(href);
        assert.ok(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth));
      };
      assert.equal(await panel.locator(".line a:visible").count(), categories.length);
      const buttons = panel.locator(".line button");
      assert.equal(await buttons.count(), categories.filter((g) => g.links.length).length);
      const photo = await panel.locator(".still").boundingBox();
      for (const button of await buttons.all()) {
        await button.click();
        assert.equal(await button.getAttribute("aria-expanded"), "true");
        await collect();
        await button.press("Tab");
        assert.equal(await panel.locator(".choices a:focus").count(), 1);
        await page.keyboard.press("Escape");
        assert.equal(await button.getAttribute("aria-expanded"), "false");
      }
      assert.equal(!!photo, width > 850);
      const tabs = panel.locator(".top button");
      await tabs.nth(1).click();
      await collect();
      if (width <= 850) {
        await tabs.nth(2).click();
        await collect();
        await panel.locator("#panel-search").fill("kron");
        await panel.locator('[role="option"]').first().waitFor();
        await page.keyboard.press("Escape");
        assert.equal(await panel.locator("#panel-search").inputValue(), "");
      }
      assert.deepEqual([...destinations].sort(), expected);
      await page.keyboard.press("Escape");
      assert.ok(await toggle.evaluate((e) => e === document.activeElement));
      await toggle.click();
      await page.locator(".line a").first().click();
      await page.waitForURL("**/categories/tiles/");
      assert.deepEqual(errors, []);
      console.log(lang, width, expected.length, "destinations passed");
      await page.close();
    }
  }
} finally {
  await browser.close();
}
