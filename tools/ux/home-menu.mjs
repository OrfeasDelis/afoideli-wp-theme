// Run from the repository root with node tools/ux/home-menu.mjs. No generated pack required.
import assert from "node:assert/strict";
import { chromium } from "@playwright/test";

const menu = {
  columns: [], library: { title: "Library", links: [] }, spaces: { links: [] },
  showrooms: { title: "Stores", links: [] }, enquiry: { href: "/contact", label: "Contact" },
  allProducts: { href: "/products", label: "Products" },
};
const worlds = [{ src: "a", alt: "A" }, { src: null }, { src: "b", alt: "B" }];
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const lang of ["el", "en"]) {
    for (const width of [390, 1440]) {
      const page = await browser.newPage({ viewport: { width, height: 844 }, hasTouch: true });
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      await page.route("**/*", route => {
        const path = new URL(route.request().url()).pathname;
        if (path.endsWith(".json")) return route.fulfill({ json: path.includes("shell-") ? { FrameNav: { menu } } : {} });
        return route.fulfill({ contentType: "text/html", body: `<!doctype html><html lang="${lang}">
          <style>@media(min-width:1051px){.menu-search{display:none}}</style>
          <header class="header"><button id="menu-toggle">Menu</button></header>
          <script id="afoideli-islands" type="application/json">${JSON.stringify({ Hero: [{ worlds }] })}</script>
          <section data-afd="Hero"><img class="fb-home-hero__image" data-active="true" alt="A">
          <img class="fb-home-hero__image" data-active="false"><div class="fb-home-worlds">
          ${worlds.map((_, i) => `<a href="#${i}" class="fb-home-world">${i}</a>`).join("")}</div></section>` });
      });
      await page.goto("https://theme.test/");
      for (const name of ["core", "home"]) await page.addScriptTag({ path: `theme/afoideli/assets/js/${name}.js` });
      const toggle = page.locator("#menu-toggle");
      for (const touch of [true, false]) {
        if (touch) await toggle.tap();
        else await toggle.press("Enter");
        await page.locator("#menu-panel").waitFor();
        assert.equal(await page.locator(touch || width > 1050 ? ".menu-top a:focus" : "#panel-search:focus").count(), 1);
        await page.keyboard.press("Escape");
        assert.equal(await page.locator("#menu-toggle:focus").count(), 1);
      }
      for (const [index, alt] of [[2, "B"], [1, ""], [0, "A"]]) {
        await page.locator(".fb-home-world").nth(index).focus();
        const active = page.locator('img[data-active="true"]');
        assert.equal(await active.count(), 1);
        assert.equal(await active.getAttribute("alt"), alt);
        assert.equal(await active.getAttribute("aria-hidden"), alt ? null : "true");
      }
      assert.deepEqual(errors, []);
      await page.close();
      console.log("Passed", lang, width);
    }
  }
} finally {
  await browser.close();
}
