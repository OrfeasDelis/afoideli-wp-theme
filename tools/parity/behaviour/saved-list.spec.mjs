// The saved list (components/ui/SaveButton, SavedCount, Shortlist, behaviour/saved-list.ts) and the toast
// (components/ui/Toast): the save toggles, the header's count, the drawer, removing, the link to the enquiry, the list
// kept in localStorage under the site's key and in its format, another tab's change, storage that is blocked, and the
// toast's 2.6 s. Words from the messages.
import { expect, MEDIA_BASE, test, words } from "./fixtures.mjs";

const KEY = "afoideli:saved-list:v1";
const DESKTOP = { width: 1440, height: 900 };

const listButton = (page) => page.locator("header button[aria-haspopup=dialog]");
const toastRegion = (page) => page.locator(".ad-page > [role=status]:last-child");

for (const [lang, prefix] of [
  ["el", ""],
  ["en", "/en"],
]) {
  test(`${lang}: a card's toggle saves its item, says so in the toast and counts it in the header`, async ({ page, site }) => {
    const { ds, site: siteWords } = words(lang);
    await page.setViewportSize(DESKTOP);
    await site.open(page, `${prefix}/brands/kronos`);
    const toggle = page.locator("main button.ad-savebtn").first();
    const label = (await toggle.getAttribute("aria-label")) ?? "";
    expect(label.startsWith(`${ds.save}: `)).toBe(true);
    const name = label.slice(ds.save.length + 2);
    await expect(listButton(page)).toHaveText(`${siteWords.shell.listShort} +`);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "true");
    await expect(toggle).toHaveAttribute("aria-label", `${ds.removeFrom}: ${name}`);
    await expect(toastRegion(page)).toHaveText(`${ds.addedToast}: ${name}`);
    await expect(page.locator(".ad-toast")).toBeVisible();
    await expect(listButton(page)).toHaveAttribute("aria-label", `${ds.shortlist} (1)`);
    await expect(listButton(page)).toHaveText(`${siteWords.shell.listShort} (1) +`);
    await expect(page.locator("#list-drawer .ad-h3")).toHaveText(`${ds.shortlist} (1)`);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-pressed", "false");
    await expect(toastRegion(page)).toHaveText(`${ds.removedToast}: ${name}`);
    await expect(listButton(page)).toHaveAttribute("aria-label", ds.shortlist);
  });
}

test("the list is kept under the site's key, in its format, and read again on the next page", async ({ page, site }) => {
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/brands/kronos");
  const toggles = page.locator("main button.ad-savebtn");
  await toggles.nth(0).click();
  await toggles.nth(2).click();
  const stored = JSON.parse((await page.evaluate((key) => localStorage.getItem(key), KEY)) ?? "null");
  expect(Array.isArray(stored)).toBe(true);
  expect(stored).toHaveLength(2);
  for (const item of stored) {
    expect(Object.keys(item).sort()).toEqual(expect.arrayContaining(["brand", "href", "id", "kind", "name"]));
    expect(item.href.startsWith("/")).toBe(true);
    expect(item.href.endsWith("/")).toBe(false);
    if (item.image !== undefined) expect(item.image.startsWith(MEDIA_BASE) || item.image.startsWith("/")).toBe(true);
  }
  const { ds } = words("el");
  await site.open(page, "/brands/kronos");
  await expect(listButton(page)).toHaveAttribute("aria-label", `${ds.shortlist} (2)`);
  await expect(toggles.nth(0)).toHaveAttribute("aria-pressed", "true");
  await expect(toggles.nth(1)).toHaveAttribute("aria-pressed", "false");
  await expect(toggles.nth(2)).toHaveAttribute("aria-pressed", "true");
  for (const item of stored) await expect(page.locator(`main button.ad-savebtn[aria-label="${ds.removeFrom}: ${item.name}"]`).first()).toHaveAttribute("aria-pressed", "true");
});

test("a list written by the other site, in the site's format, shows in the drawer; what fails the site's checks is left out", async ({ page, site }) => {
  const { ds, tpl } = words("el");
  const items = [
    { id: "kronos-rocks", kind: "collection", name: "Rocks", brand: "Kronos", href: "/collections/kronos-rocks", image: `${MEDIA_BASE}/media/kronos/rocks/rocks-2.webp` },
    { id: "x", kind: "model", name: "Model X", brand: "Brand", href: "/products/x", sel: "Loire · Noble · 120×280 cm · 6 mm" },
    { id: "off-site", kind: "model", name: "Off", brand: "B", href: "//example.com/x" },
    { id: "bad-image", kind: "model", name: "Bad", brand: "B", href: "/products/b", image: "https://example.com/a.png" },
  ];
  await page.addInitScript(([key, list]) => localStorage.setItem(key, JSON.stringify(list)), [KEY, items]);
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/collections/kronos-rocks");
  await expect(listButton(page)).toHaveAttribute("aria-label", `${ds.shortlist} (2)`);
  // The collection's own toggle, the text button, reads as saved.
  const own = page.locator("main button.ad-btn[aria-pressed]").first();
  await expect(own).toHaveAttribute("aria-pressed", "true");
  await expect(own).toHaveText(ds.saved);
  await listButton(page).click();
  const drawer = page.getByRole("dialog", { name: ds.shortlist, exact: true });
  await expect(drawer).toBeVisible();
  const rows = drawer.locator("li.ad-shortlist__item");
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0).locator(".ad-brand-label")).toHaveText("Kronos");
  await expect(rows.nth(0).locator(".ad-label")).toHaveText("Rocks");
  await expect(rows.nth(0).locator("img")).toHaveAttribute("alt", "");
  await expect(rows.nth(1).locator(".ad-shortlist__thumb")).toHaveCount(1);
  await expect(rows.nth(1).locator(".ad-caption")).toHaveText("Loire · Noble · 120×280 cm · 6 mm");
  await expect(rows.nth(1).locator("button")).toHaveAttribute("aria-label", `${ds.removeFrom}: Model X`);
  await expect(drawer.locator(".ad-drawer__foot .ad-caption")).toHaveText(tpl.shortlistDrawer.notAnOrder);
});

test("the drawer is a modal dialog: focus moves in and stays in, the page behind is inert and still, Escape and the scrim close it", async ({ page, site }) => {
  const { ds } = words("el");
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/brands/kronos");
  await page.locator("main button.ad-savebtn").first().click();
  const opener = listButton(page);
  await opener.click();
  const drawer = page.getByRole("dialog", { name: ds.shortlist, exact: true });
  await expect(drawer).toBeVisible();
  await expect(drawer).toHaveAttribute("aria-modal", "true");
  await expect(opener).toHaveAttribute("aria-expanded", "true");
  const close = drawer.locator(".ad-drawer__head button");
  await expect(close).toBeFocused();
  await expect(close).toHaveAttribute("aria-label", ds.close);
  await expect(page.locator("header")).toHaveAttribute("inert", "");
  await expect(page.locator("footer")).toHaveAttribute("inert", "");
  await expect(page.locator(".ad-page > [role=status]:last-child")).not.toHaveAttribute("inert", "");
  expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("hidden");
  // Tab stays inside: close, the row's remove button, the enquiry link, then back.
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(drawer.locator(".ad-drawer__foot a")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(close).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(drawer.locator(".ad-drawer__foot a")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(opener).toBeFocused();
  await expect(opener).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator("header")).not.toHaveAttribute("inert", "");
  expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("");
  await opener.click();
  await page.locator("#list-drawer .ad-drawer__scrim").click({ position: { x: 10, y: 10 } });
  await expect(drawer).toBeHidden();
  await opener.click();
  await close.click();
  await expect(drawer).toBeHidden();
  await expect(opener).toBeFocused();
});

test("removing a row hands focus to the row that takes its place, then to the close button; the empty list says how to fill it", async ({ page, site }) => {
  const { ds, site: siteWords } = words("el");
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/brands/kronos");
  const toggles = page.locator("main button.ad-savebtn");
  for (let index = 0; index < 3; index += 1) await toggles.nth(index).click();
  await listButton(page).click();
  const rows = page.locator("#list-drawer li.ad-shortlist__item");
  await expect(rows).toHaveCount(3);
  const third = (await rows.nth(2).locator("button").getAttribute("aria-label")) ?? "";
  await rows.nth(1).locator("button").click();
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(1).locator("button")).toBeFocused();
  await expect(rows.nth(1).locator("button")).toHaveAttribute("aria-label", third);
  await rows.nth(1).locator("button").click();
  await expect(rows.nth(0).locator("button")).toBeFocused();
  await rows.nth(0).locator("button").click();
  await expect(rows).toHaveCount(0);
  await expect(page.locator("#list-drawer .ad-drawer__head button")).toBeFocused();
  await expect(page.locator("#list-drawer .ad-shortlist__empty")).toHaveText(siteWords.enquiry.listEmpty);
  await expect(page.locator("#list-drawer .ad-h3")).toHaveText(`${ds.shortlist} (0)`);
  // The toggles of the page follow.
  await expect(page.locator('main button.ad-savebtn[aria-pressed="true"]')).toHaveCount(0);
});

test("the drawer's enquiry link leads to the Contact page's form and closes the drawer on the way", async ({ page, site }) => {
  const { ds } = words("en");
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/en/brands/kronos");
  await page.locator("main button.ad-savebtn").first().click();
  await listButton(page).click();
  const link = page.getByRole("dialog", { name: ds.shortlist }).getByRole("link", { name: ds.sendList });
  expect(site.path(await link.getAttribute("href"))).toBe("/en/contact#enquiry");
  await link.click();
  await expect.poll(() => site.path(page.url())).toBe("/en/contact#enquiry");
});

test("a change in another tab is followed", async ({ page, site, context }) => {
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/brands/kronos");
  const other = await context.newPage();
  await site.open(other, "/brands/kronos");
  await other.locator("main button.ad-savebtn").first().click();
  await expect(listButton(page)).toHaveAttribute("aria-label", /\(1\)$/u);
  await expect(page.locator("main button.ad-savebtn").first()).toHaveAttribute("aria-pressed", "true");
  await other.evaluate(() => localStorage.clear());
  await expect(page.locator("main button.ad-savebtn").first()).toHaveAttribute("aria-pressed", "false");
  await other.close();
});

test("with storage blocked the list still works on the page and nothing is kept", async ({ page, site }) => {
  const { ds } = words("el");
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", {
      configurable: true,
      get() {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    });
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/brands/kronos");
  const toggle = page.locator("main button.ad-savebtn").first();
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(listButton(page)).toHaveAttribute("aria-label", `${ds.shortlist} (1)`);
  await expect(toastRegion(page)).toContainText(ds.addedToast);
  await listButton(page).click();
  await expect(page.locator("#list-drawer li.ad-shortlist__item")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await site.open(page, "/brands/kronos");
  await expect(page.locator("main button.ad-savebtn").first()).toHaveAttribute("aria-pressed", "false");
  await expect(listButton(page)).toHaveAttribute("aria-label", ds.shortlist);
  expect(errors).toEqual([]);
});

test("the toast shows for 2.6 s, keeps its last words once hidden, and writes the same words anew", async ({ page, site }) => {
  const { ds } = words("el");
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/collections/kronos-rocks");
  const toast = page.locator(".ad-toast");
  await expect(toast).toBeHidden();
  const toggle = page.locator("main button.ad-btn[aria-pressed]").first();
  await toggle.click();
  await expect(toast).toBeVisible();
  await expect(toast.locator("svg.ad-icon")).toHaveCount(1);
  const first = await toast.locator("span").elementHandle();
  const shownAt = Date.now();
  await toggle.click();
  await toggle.click();
  await expect(toast).toContainText(ds.addedToast);
  // A new message is new nodes, so that the same words are announced again.
  expect(await first.evaluate((node) => node.isConnected)).toBe(false);
  await expect(toast).toBeHidden({ timeout: 6000 });
  expect(Date.now() - shownAt).toBeGreaterThan(2000);
  await expect(toast).toHaveAttribute("hidden", "");
  await expect(toast.locator("span")).toContainText(ds.addedToast);
});

test("a saved item's picture that fails in the drawer shows its alt text", async ({ page, site, context }) => {
  await site.failPictures(context);
  await page.setViewportSize(DESKTOP);
  await site.open(page, "/brands/kronos");
  await page.locator("main button.ad-savebtn").first().click();
  await listButton(page).click();
  const image = page.locator("#list-drawer li img");
  await expect(image).toHaveAttribute("loading", "lazy");
  await page.waitForFunction(() => Array.from(document.querySelectorAll("#list-drawer li img")).every((node) => node.complete));
  await expect.poll(() => image.evaluate((node) => node.style.color)).toBe("");
});
