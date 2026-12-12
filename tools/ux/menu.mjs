// With the review pack and npm run dev running, use node tools/ux/menu.mjs.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const lang of ["el", "en"]) {
    const { FrameNav: { menu } } = JSON.parse(readFileSync(`theme/afoideli/data/shell-${lang}.json`, "utf8"));
    const categories = menu.columns.flat();
    const expected = [menu.allProducts, ...categories.flatMap(c => [c.title, ...c.links]),
      ...menu.library.links, ...menu.spaces.links, ...menu.showrooms.links, menu.enquiry].map(e => e.href).sort();
    for (const width of [320, 390, 768, 1050, 1051, 1440]) {
      const touch = width <= 1050;
      const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: touch });
      page.setDefaultTimeout(4500);
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.route("https://**", route => route.abort());
      await page.goto("http://localhost:3205/" + (lang === "en" ? "en/" : ""), { waitUntil: "domcontentloaded" });
      const toggle = page.locator("#menu-toggle");
      if (touch) await toggle.tap();
      else await toggle.press("Enter");
      const panel = page.locator("#menu-panel.open");
      await panel.waitFor();
      const links = await panel.locator("a").evaluateAll(rows => rows.map(a => (a.pathname.replace(/\/$/, "") || "/") + a.hash));
      assert.deepEqual(links.sort(), expected);
      assert.equal(await panel.locator(".nav-title a:visible").count(), categories.length);
      assert.equal(await panel.locator(".nav-title button:visible").count(), touch ? categories.filter(g => g.links.length).length : 0);
      assert.ok(await panel.evaluate(e => e.scrollWidth <= e.clientWidth));
      if (touch) {
        const expand = panel.locator(".nav-title button").first();
        await expand.tap();
        assert.equal(await panel.locator(".nav-children a:visible").count(), categories.find(g => g.id === "tiles").links.length);
        await panel.locator(".nav-switches button").last().tap();
        assert.equal(await panel.locator(".nav-explore a:visible").count(), menu.library.links.length + menu.spaces.links.length + menu.showrooms.links.length + 1);
        await panel.locator("#panel-search").fill("kron");
        await panel.locator('[role="option"]').first().waitFor();
        await page.keyboard.press("Escape");
        assert.equal(await panel.locator("#panel-search").inputValue(), "");
      } else {
        await page.keyboard.press("Shift+Tab");
        assert.equal(await panel.locator(".nav-enquiry a:focus").count(), 1);
      }
      await page.keyboard.press("Escape");
      assert.ok(await toggle.evaluate(e => e === document.activeElement));
      await toggle.click();
      await page.locator(".nav-title a").first().click();
      await page.waitForURL("**/categories/tiles/");
      assert.deepEqual(errors, []);
      console.log(lang, width, expected.length, "destinations passed");
      await page.close();
    }
  }
} finally {
  await browser.close();
}
