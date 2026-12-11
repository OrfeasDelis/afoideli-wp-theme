// The frame in English and the language switch, adapted from the site's tests/e2e/english.spec.ts: the footer's switch
// leads to the same page in the other language and back, the page's own language is marked, the frame's words are
// English, and the saved list leads to the English enquiry form.
import fs from "node:fs";
import { expect, test, words } from "./fixtures.mjs";

const EN = words("en");
const SHELL = JSON.parse(fs.readFileSync(new URL("../../../theme/afoideli/data/shell-en.json", import.meta.url), "utf8"));
const CATEGORIES = SHELL.FrameNav.menu.columns.reduce((total, column) => total + column.length, 0);

test("the footer's switch leads to the same page in Greek and back to English", async ({ page, site }) => {
  await site.open(page, "/en/collections/kronos-rocks");
  const footer = page.getByRole("contentinfo");
  await expect(footer.getByRole("link", { name: EN.tpl.header.langNameEn })).toHaveAttribute("aria-current", "true");
  await expect(footer.getByRole("link", { name: EN.tpl.header.langNameEl })).not.toHaveAttribute("aria-current", /./u);
  await footer.getByRole("link", { name: EN.tpl.header.langNameEl }).click();
  await expect.poll(() => site.path(page.url())).toBe("/collections/kronos-rocks");
  await site.ready(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "el");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Rocks");
  await page.getByRole("contentinfo").getByRole("link", { name: EN.tpl.header.langNameEn }).click();
  await expect.poll(() => site.path(page.url())).toBe("/en/collections/kronos-rocks");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("Home's switch leads to Home in the other language", async ({ page, site }) => {
  await site.open(page, "/en");
  const greek = page.getByRole("contentinfo").getByRole("link", { name: EN.tpl.header.langNameEl });
  expect(site.path(await greek.getAttribute("href"))).toBe("/");
  await greek.click();
  await expect.poll(() => site.path(page.url())).toBe("/");
});

test("the frame's controls read in English", async ({ page, site }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await site.open(page, "/en/contact");
  await expect(page.locator("button.hbtn--search")).toHaveText(`${EN.ds.search} +`);
  await expect(page.locator("#menu-toggle")).toHaveText(`${EN.ds.menu} +`);
  await page.locator("#menu-toggle").click();
  await expect(page.getByRole("dialog", { name: EN.site.shell.menuLabel })).toBeVisible();
  await expect(page.locator("#menu-toggle")).toHaveText(`${EN.ds.close} +`);
  await expect(page.locator(".menu-top .kicker")).toHaveText(EN.site.shell.categoriesCount.replace(/^\{count, plural, one \{# [^}]*\} other \{# ([^}]*)\}\}$/u, `${CATEGORIES} $1`));
});

test("the saved list holds an item saved on an English page and leads to the English enquiry form", async ({ page, site }) => {
  await site.open(page, "/en/products/zucchetti-z94281");
  await page.getByRole("button", { name: new RegExp(`^${EN.ds.save}`, "u") }).first().click();
  await page.getByRole("button", { name: `${EN.ds.shortlist} (1)` }).click();
  const list = page.getByRole("dialog", { name: EN.ds.shortlist });
  await expect(list.locator("li")).toHaveCount(1);
  expect(site.path(await list.getByRole("link", { name: EN.ds.sendList }).getAttribute("href"))).toBe("/en/contact#enquiry");
});
