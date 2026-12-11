// node tools/wp/upload-test.mjs: the owner's path, on a fresh test WordPress with WordPress's default theme active.
// In wp-admin, with a browser: Appearance, Themes, Add New Theme, Upload Theme with dist/afoideli.zip, Install Now,
// Activate; the site's pages answer; then a modified zip (the same version with ".1" added) uploaded over it with "Replace active with
// uploaded", which must take. Finally the debug log. Leaves the test WordPress running with the uploaded theme.
import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { DEBUG_LOG, PASSWORD_FILE, ROOT, THEME, WORK, harness, startServer } from "./lib.mjs";
import { chromium, logIn } from "./browser.mjs";

const zip = join(ROOT, "dist/afoideli.zip");
if (!existsSync(zip)) throw new Error("No dist/afoideli.zip: run npm run zip first");
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${detail ? ` (${detail})` : ""}`);
};

// A fresh WordPress, its default theme active, no afoideli.
execFileSync("node", [join(ROOT, "tools/wp/setup.mjs"), "--theme=none"], { stdio: "inherit" });
await startServer();
const site = harness();
const themeDir = join(site.wpDir, "wp-content/themes/afoideli");
check("fresh WordPress: no afoideli theme, default theme active", !existsSync(themeDir));

// The second zip: the same theme with its version raised, as a later release would be.
const modified = join(WORK, "theme-modified/afoideli");
rmSync(join(WORK, "theme-modified"), { recursive: true, force: true });
cpSync(THEME, modified, { recursive: true, dereference: true });
const styleSheet = readFileSync(join(modified, "style.css"), "utf8");
const currentVersion = styleSheet.match(/^Version: (\S+)$/mu)?.[1];
if (currentVersion === undefined) throw new Error("style.css names no Version");
const nextVersion = `${currentVersion}.1`;
writeFileSync(join(modified, "style.css"), styleSheet.replace(`Version: ${currentVersion}`, `Version: ${nextVersion}`));
const zip2 = join(WORK, "afoideli-replacement.zip");
execFileSync("node", [join(ROOT, "tools/zip.mjs"), `--src=${modified}`, `--out=${zip2}`], { stdio: "inherit" });

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await logIn(context, site.url, readFileSync(PASSWORD_FILE, "utf8").trim());

const timings = {};
async function upload(file, label) {
  await page.goto(`${site.url}/wp-admin/theme-install.php`);
  await page.click(".upload-view-toggle");
  await page.setInputFiles("#themezip", file);
  const started = performance.now();
  await Promise.all([page.waitForURL(/update\.php\?action=upload-theme/, { timeout: 300000 }), page.click("#install-theme-submit")]);
  await page.waitForLoadState("load");
  timings[label] = performance.now() - started;
  return page.locator("#wpbody-content").innerText();
}

const first = await upload(zip, "install");
check("upload 1: Theme installed successfully", first.includes("Theme installed successfully"), first.match(/Theme [a-z ]+successfully\.?|Installation failed[^\n]*/)?.[0]);
await Promise.all([page.waitForURL(/themes\.php/), page.click("a.activatelink")]);
const activated = await page.locator("#wpbody-content").innerText();
check("activate: New theme activated", activated.includes("New theme activated"));
await page.screenshot({ path: join(WORK, "shots/wp-admin-themes.png") });
check("Themes screen: the active theme is Afoi Deli Floor + Bath", (await page.locator(".theme.active .theme-name").innerText()).includes("Afoi Deli Floor + Bath"));

for (const path of ["/", "/en/", "/collections/kronos-rocks/", "/en/collections/fantini-nostromo/", "/sxetika/", "/no-such-page/"]) {
  const response = await fetch(site.url + path, { redirect: "manual" });
  await response.arrayBuffer(); // Read every body: Node's fetch fails when a closed connection still holds one.
  const expected = path === "/no-such-page/" ? 404 : 200;
  check(`after upload 1: ${path} ${expected}`, response.status === expected, String(response.status));
}

const second = await upload(zip2, "upload of the second zip");
check("upload 2: WordPress offers to replace the installed theme", second.includes("This theme is already installed") && (await page.locator("a.update-from-upload-overwrite").count()) === 1);
const replaceStarted = performance.now();
await Promise.all([page.waitForURL(/overwrite=update-theme/, { timeout: 300000 }), page.click("a.update-from-upload-overwrite")]);
await page.waitForLoadState("load");
timings.replace = performance.now() - replaceStarted;
const replaced = await page.locator("#wpbody-content").innerText();
check("replace: Theme updated successfully", replaced.includes("Theme updated successfully"), replaced.match(/Theme [a-z ]+successfully\.?|failed[^\n]*/)?.[0]);
const installedVersion = readFileSync(join(themeDir, "style.css"), "utf8").match(/Version: (\S+)/)?.[1];
check(`replace: the installed theme is ${nextVersion}`, installedVersion === nextVersion, installedVersion);
await page.goto(`${site.url}/wp-admin/themes.php`);
check("replace: still active", (await page.locator(".theme.active .theme-name").innerText()).includes("Afoi Deli Floor + Bath"));
const home = await fetch(`${site.url}/`);
const homeText = await home.text();
check("after replace: / 200 with the new version in its addresses", home.status === 200 && homeText.includes("afoideli-config"));
await browser.close();

// WordPress's own unpacking alone (Theme_Upgrader with the upload skin, no browser and no transfer), over the theme.
const cli = JSON.parse(execFileSync("php", ["-d", "memory_limit=128M", join(ROOT, "tools/wp/install.php"), JSON.stringify({ wpDir: site.wpDir, url: site.url, action: "upload", zip, overwrite: "update-theme" })], { encoding: "utf8" }).match(/^AFD-RESULT (\{.*\})$/m)[1]);
check("Theme_Upgrader over the installed theme (command line)", cli.ok === true, `${cli.seconds} s with ${cli.unzip}`);
const size = readFileSync(zip).length;
console.log(`\nZip: ${(size / 1024 / 1024).toFixed(1)} MB (${size} bytes)`);
for (const [label, ms] of Object.entries(timings)) console.log(`wp-admin, ${label}: ${(ms / 1000).toFixed(1)} s from the click to the result page`);
console.log(`WordPress's unpacking and copying alone (Theme_Upgrader, command line, memory_limit 128M): ${cli.seconds} s`);

const log = existsSync(DEBUG_LOG) ? readFileSync(DEBUG_LOG, "utf8").trim().split("\n").filter(Boolean) : [];
const ours = log.filter((line) => line.includes("/themes/afoideli/") || line.includes("afoideli_"));
check("debug log: nothing from the theme", ours.length === 0, `${log.length} line(s) in all, ${ours.length} from the theme`);
for (const line of log) console.log(`  log: ${line.slice(0, 220)}`);

const failed = results.filter((result) => !result.ok).length;
console.log(`\n${results.length - failed}/${results.length} upload checks passed`);
process.exit(failed === 0 ? 0 : 1);
