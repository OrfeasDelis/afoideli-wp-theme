// The header and the menu panel (components/shell/Header, MenuPanel, MenuGroupView): what the visitor does with them
// and what follows, on whichever target the project names. The words come from the site's messages.
import { expect, test, words } from "./fixtures.mjs";

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const LANGS = [
  ["el", ""],
  ["en", "/en"],
];

for (const [lang, prefix] of LANGS) {
  test(`${lang}: «menu» opens the panel as a modal dialog; focus moves in and stays in; Escape closes it and focus returns`, async ({ page, site }) => {
    const { ds, site: siteWords } = words(lang);
    await page.setViewportSize(DESKTOP);
    await site.open(page, `${prefix}/contact`);
    const toggle = page.locator("#menu-toggle");
    await expect(toggle).toHaveText(`${ds.menu} +`);
    await expect(page.locator("#menu-panel")).toHaveCount(0);
    await toggle.click();
    const panel = page.getByRole("dialog", { name: siteWords.shell.menuLabel, exact: true });
    await expect(panel).toBeVisible();
    await expect(panel).toHaveAttribute("aria-modal", "true");
    await expect(panel).toHaveClass("menu-panel open");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(toggle).toHaveText(`${ds.close} +`);
    await expect(page.locator("body")).toHaveClass(/(^|\s)panel-open(\s|$)/u);
    // The first control that is drawn: the panel's own search field is not drawn from 1051px.
    const first = panel.locator(".menu-top .editorial-link");
    await expect(first).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(panel.locator(".menu-lib > .sub:last-child a")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(first).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(panel).toHaveCount(0);
    await expect(page.locator(".panel-scrim")).toHaveCount(0);
    await expect(toggle).toBeFocused();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toHaveText(`${ds.menu} +`);
    await expect(page.locator("body")).not.toHaveClass(/(^|\s)panel-open(\s|$)/u);
  });
}

test("the scrim, the panel's «Κλείσιμο» and the toggle each close the panel", async ({ page, site }) => {
  const { ds } = words("el");
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/contact");
  const toggle = page.locator("#menu-toggle");
  await toggle.click();
  await expect(page.locator("#menu-panel")).toBeVisible();
  await page.locator(".panel-scrim").click({ position: { x: 20, y: 880 } });
  await expect(page.locator("#menu-panel")).toHaveCount(0);
  await toggle.click();
  await page.locator(".menu-top button.hbtn").click();
  await expect(page.locator("#menu-panel")).toHaveCount(0);
  await expect(toggle).toBeFocused();
  await toggle.click();
  await expect(page.locator(".menu-top button.hbtn")).toHaveText(`${ds.close} +`);
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator("#menu-panel")).toHaveCount(0);
});

test("a link in the panel closes it and leads to its page", async ({ page, site }) => {
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/contact");
  await page.locator("#menu-toggle").click();
  await page.locator("#menu-panel .menu-lib a").nth(1).click();
  await expect.poll(() => site.path(page.url())).toBe("/brands");
  await site.ready(page);
  await expect(page.locator("#menu-panel")).toHaveCount(0);
});

test("from 1051px every category is open and its summary's link leads to the category", async ({ page, site }) => {
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/contact");
  await page.locator("#menu-toggle").click();
  const groups = page.locator("#menu-panel details.menu-col");
  const count = await groups.count();
  expect(count).toBeGreaterThan(3);
  for (let index = 0; index < count; index += 1) await expect(groups.nth(index)).toHaveAttribute("open", "");
  // A click beside the summary's link does not close its category.
  await groups.first().locator("summary .xplus").evaluate((plus) => plus.parentElement.click());
  await expect(groups.first()).toHaveAttribute("open", "");
  await groups.first().locator("summary a").click();
  await expect.poll(() => site.path(page.url())).toBe("/categories/tiles");
});

for (const [lang, prefix] of LANGS) {
  test(`${lang}: below 1050px the field takes focus and the categories are accordions with a row that opens each`, async ({ page, site }) => {
    const { site: siteWords } = words(lang);
    await page.setViewportSize(PHONE);
    await site.open(page, `${prefix}/contact`);
    await page.locator("#menu-toggle").click();
    await expect(page.locator("#panel-search")).toBeFocused();
    await expect(page.locator("#panel-search")).toHaveAttribute("placeholder", siteWords.shell.panelSearch);
    const groups = page.locator("#menu-panel details.menu-col");
    const count = await groups.count();
    for (let index = 0; index < count; index += 1) await expect(groups.nth(index)).not.toHaveAttribute("open", "");
    const tiles = groups.first();
    const name = (await tiles.locator("summary a").textContent()) ?? "";
    // The summary's link is inert here: a click on it opens the category's rows instead of leading away.
    await tiles.locator("summary a").click({ force: true });
    await expect(tiles).toHaveAttribute("open", "");
    expect(site.path(page.url())).toBe(`${prefix}/contact`);
    const opener = tiles.locator(".menu-row").first();
    await expect(opener).toHaveText(siteWords.shell.openCategory.replace("{name}", name).replace(/\s*↗\s*$/u, ""));
    await expect(opener.locator("i.fb-go")).toHaveCount(1);
    // The keyboard: Enter on the focused summary closes it again.
    await tiles.locator("summary").focus();
    await page.keyboard.press("Enter");
    await expect(tiles).not.toHaveAttribute("open", "");
    // A row's link leads to its page and closes the panel.
    await tiles.locator("summary").click();
    await tiles.locator(".menu-row a").nth(1).click();
    await expect.poll(() => site.path(page.url())).toBe(`${prefix}/categories/tiles/concrete`);
  });
}

test("the panel keeps its open categories across the phone and desktop layouts", async ({ page, site }) => {
  await page.setViewportSize(PHONE);
  await site.open(page, "/contact");
  await page.locator("#menu-toggle").click();
  const groups = page.locator("#menu-panel details.menu-col");
  await groups.nth(1).locator("summary").click();
  await expect(groups.nth(1).locator(".menu-row").first()).toContainText(":");
  await page.setViewportSize(DESKTOP);
  await expect(groups.nth(0)).toHaveAttribute("open", "");
  await expect(groups.nth(1).locator(".menu-row").first()).not.toContainText(":");
  await page.setViewportSize(PHONE);
  await expect(groups.nth(0)).not.toHaveAttribute("open", "");
  await expect(groups.nth(1)).toHaveAttribute("open", "");
});

test("Escape in the panel's field clears the query first, then closes the panel", async ({ page, site }) => {
  await page.setViewportSize(PHONE);
  await site.open(page, "/contact");
  await page.locator("#menu-toggle").click();
  await page.locator("#panel-search").fill("kron");
  await page.keyboard.press("Escape");
  await expect(page.locator("#panel-search")).toHaveValue("");
  await expect(page.locator("#menu-panel")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#menu-panel")).toHaveCount(0);
  await expect(page.locator("#menu-toggle")).toBeFocused();
});

test("the current page's links are marked in the panel", async ({ page, site }) => {
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/categories/tiles/artistic");
  await page.locator("#menu-toggle").click();
  const row = page.locator("#menu-panel .menu-row.is-current");
  await expect(row).toHaveCount(1);
  await expect(row.locator("a")).toHaveAttribute("aria-current", "page");
  expect(site.path(await row.locator("a").getAttribute("href"))).toBe("/categories/tiles/artistic");
  await page.keyboard.press("Escape");
  await site.open(page, "/contact");
  await page.locator("#menu-toggle").click();
  const current = page.locator('#menu-panel [aria-current="page"]');
  await expect(current).toHaveCount(1);
  expect(site.path(await current.getAttribute("href"))).toBe("/contact");
});

test("on Home the header lies over the opener in paper, and its search field is the light one", async ({ page, site }) => {
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/");
  await expect(page.locator("header")).toHaveClass("header header--over header--light");
  await page.locator("button.hbtn--search").click();
  await expect(page.locator(".header-search-field")).toHaveClass("header-search-field is-light");
  await site.open(page, "/contact");
  await expect(page.locator("header")).toHaveClass("header");
});
