// Playwright's Chromium for the harness's browser tests. Playwright is not a dependency of this repository: it is taken
// from a copy of the site with its node_modules (.work/site, made for the oracle), or from AFD_PLAYWRIGHT.
import { existsSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { WORK } from "./lib.mjs";

const candidates = [process.env.AFD_PLAYWRIGHT, join(WORK, "site/node_modules/@playwright/test/index.mjs"), "/home/claude/orfeasdelis/afoideli-web/node_modules/@playwright/test/index.mjs"].filter(Boolean);
const found = candidates.find((path) => existsSync(path));
if (found === undefined) throw new Error("Playwright not found: set AFD_PLAYWRIGHT to @playwright/test's index.mjs");
export const { chromium } = await import(pathToFileURL(found).href);

/** Logs the administrator in on a new page of the context, and returns the page. */
export async function logIn(context, base, password) {
  const page = await context.newPage();
  await page.goto(`${base}/wp-login.php`);
  await page.fill("#user_login", "admin");
  await page.fill("#user_pass", password);
  await Promise.all([page.waitForURL(/wp-admin/), page.click("#wp-submit")]);
  return page;
}
