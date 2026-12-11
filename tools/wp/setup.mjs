// npm run wp:setup [-- --theme=link|zip|none] [--path=/sub] [--permalink=/%postname%/]
//
// A fresh, disposable WordPress for tests in .work/: WordPress 7.2 from its GitHub mirror, SQLite through the
// sqlite-database-integration drop-in, a wp-config.php with fixed salts, WP_DEBUG and a known debug log, no automatic
// updates and no outgoing requests; an administrator whose password is generated into .work/wp-admin-password.txt;
// the permalink structure /%postname%/ (rewrite rules not flushed); a page in Greek, a page in English and a post.
// The theme is wp-content/themes/afoideli as a symlink to theme/afoideli (--theme=link, the default), installed from
// dist/afoideli.zip through WordPress's upload code (--theme=zip), or absent with WordPress's default theme active
// (--theme=none). --path=/sub installs WordPress under a sub-path of the host.
import { randomBytes } from "node:crypto";
import { chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { BENCH_LOG, DEBUG_LOG, MAIL_DIR, PASSWORD_FILE, ROOT, SOURCES, THEME, WORK, layout, php, stopServer, writeState } from "./lib.mjs";

const option = (name, fallback) => {
  const found = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  return found === undefined ? fallback : found.slice(name.length + 3);
};
const themeMode = option("theme", "link");
const subPath = option("path", "").replace(/\/+$/, "");
const permalink = option("permalink", "/%postname%/");
if (!["link", "zip", "none"].includes(themeMode)) throw new Error(`--theme must be link, zip or none, not ${themeMode}`);
if (subPath !== "" && !/^\/[a-z0-9-]+$/.test(subPath)) throw new Error("--path must look like /sub");

const started = Date.now();
await stopServer();
const site = layout(subPath);
for (const old of [join(WORK, "wp"), join(WORK, "wp-root"), site.dbDir]) rmSync(old, { recursive: true, force: true });
rmSync(DEBUG_LOG, { force: true });
rmSync(BENCH_LOG, { force: true });
rmSync(MAIL_DIR, { recursive: true, force: true });
mkdirSync(site.wpDir, { recursive: true });
mkdirSync(site.dbDir, { recursive: true });

// WordPress, without its git folder.
const wordpress = join(SOURCES, "wordpress");
cpSync(wordpress, site.wpDir, { recursive: true, filter: (path) => path !== join(wordpress, ".git") });

// The SQLite integration: the plugin, its database layer copied in (the repository links it), and the drop-in.
const sqlite = join(SOURCES, "sqlite-database-integration");
const plugin = join(site.wpDir, "wp-content/plugins/sqlite-database-integration");
const pluginSource = join(sqlite, "packages/plugin-sqlite-database-integration");
cpSync(pluginSource, plugin, { recursive: true, filter: (path) => path !== join(pluginSource, "wp-includes/database") });
cpSync(join(sqlite, "packages/mysql-on-sqlite/src"), join(plugin, "wp-includes/database"), { recursive: true });
const dropIn = readFileSync(join(pluginSource, "db.copy"), "utf8")
  .replaceAll("'{SQLITE_IMPLEMENTATION_FOLDER_PATH}'", "__DIR__.'/plugins/sqlite-database-integration'")
  .replaceAll("{SQLITE_PLUGIN}", "sqlite-database-integration/load.php");
writeFileSync(join(site.wpDir, "wp-content/db.php"), dropIn);

// Test harness only: peak memory and time of requests that ask for it (tools/wp/mu-bench.php).
mkdirSync(join(site.wpDir, "wp-content/mu-plugins"), { recursive: true });
copyFileSync(join(ROOT, "tools/wp/mu-bench.php"), join(site.wpDir, "wp-content/mu-plugins/afoideli-bench.php"));
// Test harness only: wp_mail() writes each message to .work/wp-mail instead of sending it (tools/wp/mu-mail.php), and
// the enquiry's limits read the client address from X-Forwarded-For.
copyFileSync(join(ROOT, "tools/wp/mu-mail.php"), join(site.wpDir, "wp-content/mu-plugins/afoideli-mail.php"));
mkdirSync(join(site.wpDir, "wp-content/mu-plugins/afoideli-mail"), { recursive: true });
copyFileSync(join(ROOT, "tools/wp/afd-test-mailer.php"), join(site.wpDir, "wp-content/mu-plugins/afoideli-mail/class-afd-test-mailer.php"));

// wp-config.php: fixed salts (a disposable site), debug log to a known file, nothing fetched from outside.
const salt = (name) => `afoideli-test-${name}-`.padEnd(64, "x");
const salts = ["AUTH_KEY", "SECURE_AUTH_KEY", "LOGGED_IN_KEY", "NONCE_KEY", "AUTH_SALT", "SECURE_AUTH_SALT", "LOGGED_IN_SALT", "NONCE_SALT"]
  .map((name) => `define( '${name}', '${salt(name.toLowerCase())}' );`)
  .join("\n");
writeFileSync(
  join(site.wpDir, "wp-config.php"),
  `<?php
// The test WordPress of tools/wp: disposable, written by tools/wp/setup.mjs.
define( 'DB_NAME', 'wordpress' );
define( 'DB_USER', '' );
define( 'DB_PASSWORD', '' );
define( 'DB_HOST', '' );
define( 'DB_CHARSET', 'utf8mb4' );
define( 'DB_COLLATE', '' );
define( 'DB_PATH', ${JSON.stringify(join(site.dbDir, ".ht.sqlite"))} );
${salts}
$table_prefix = 'wp_';
define( 'WP_DEBUG', true );
define( 'WP_DEBUG_LOG', ${JSON.stringify(DEBUG_LOG)} );
define( 'WP_DEBUG_DISPLAY', false );
define( 'SCRIPT_DEBUG', false );
define( 'WP_HTTP_BLOCK_EXTERNAL', true );
define( 'AUTOMATIC_UPDATER_DISABLED', true );
define( 'WP_AUTO_UPDATE_CORE', false );
define( 'DISABLE_WP_CRON', true );
define( 'WP_ENVIRONMENT_TYPE', 'local' );
define( 'AFD_BENCH_LOG', ${JSON.stringify(BENCH_LOG)} );
define( 'AFD_MAIL_DIR', ${JSON.stringify(MAIL_DIR)} );
if ( ! defined( 'ABSPATH' ) ) {
	define( 'ABSPATH', __DIR__ . '/' );
}
require_once ABSPATH . 'wp-settings.php';
`,
);

// The administrator's password: generated, kept outside git, readable by this user only.
writeFileSync(PASSWORD_FILE, randomBytes(18).toString("base64url") + "\n", { mode: 0o600 });
chmodSync(PASSWORD_FILE, 0o600);

if (themeMode === "link") symlinkSync(THEME, join(site.wpDir, "wp-content/themes/afoideli"));
const zip = join(ROOT, "dist/afoideli.zip");
if (themeMode === "zip" && !existsSync(zip)) throw new Error("No dist/afoideli.zip: run npm run zip first");

const output = php([join(ROOT, "tools/wp/install.php"), JSON.stringify({ wpDir: site.wpDir, url: site.url, passwordFile: PASSWORD_FILE, theme: themeMode, zip, permalink })]);
const result = JSON.parse(output.match(/^AFD-RESULT (\{.*\})$/m)[1]);
writeState({ ...site, theme: themeMode, permalink, pages: result.pages });
console.log(`Theme: ${result.theme}; permalinks: ${result.permalink === "" ? "Plain" : result.permalink}; pages: ${Object.values(result.pages).join(" ")}`);
console.log(`Test WordPress ready at ${site.url} (theme: ${themeMode}) in ${((Date.now() - started) / 1000).toFixed(1)} s`);
console.log(`Administrator: admin, password in ${PASSWORD_FILE}`);
