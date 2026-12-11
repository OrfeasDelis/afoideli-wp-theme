# Afoi Deli: the website as a WordPress theme

This repository builds **afoideli**, a WordPress theme that serves the Afoi Deli website
([`OrfeasDelis/afoideli-web`](https://github.com/OrfeasDelis/afoideli-web)) from a WordPress installation.

The Node site stays the one place where the catalogue and the pages are made. This repository takes a build of it at
the commit named in `site.lock.json`, exports every page in both languages into a compact **pack**, and wraps it in a
theme: routing, head tags, WordPress's own pages in the site's frame, and the site's behaviour in plain JavaScript.
Nothing is written to WordPress's database, so switching back to another theme returns that site as it was.

- **[`SPEC.md`](SPEC.md)** is the contract: the pack's format, what the theme does at run time, what the scripts may rely on.
- `theme/afoideli/` is the theme. `tools/export/` builds the pack. `tools/wp/` runs a local WordPress for tests. `tools/parity/` compares WordPress with the Node site.

Status: first build in progress (December 2026). How to build the zip and how to install it are added here as each part lands.

## The zip

`npm run zip` writes `dist/afoideli.zip`: the folder `afoideli/` as it stands in `theme/afoideli/`, its pack and generated
assets included, no dotfiles. It refuses a theme whose `data/` is missing or does not match its manifest. Install it in
wp-admin: Appearance, Themes, Add New Theme, Upload Theme; to update, upload the new zip and choose "Replace active with
uploaded". The server's upload limit (`upload_max_filesize`, `post_max_size`) must hold the zip.

## A WordPress for tests (`tools/wp/`)

WordPress 7.2 from its GitHub mirror on SQLite, in `.work/`, served by PHP's built-in server on port 8881.

| Command | Does |
| --- | --- |
| `npm run wp:setup` | A fresh install (about 5 s): the theme linked from `theme/afoideli/` (`-- --theme=zip` installs `dist/afoideli.zip` through WordPress's upload code instead, `--theme=none` leaves WordPress's default theme active), `--path=/sub` for a sub-folder install, `--permalink=` for "Plain" permalinks. The administrator is `admin`; the password is in `.work/wp-admin-password.txt`. |
| `npm run wp:start`, `npm run wp:stop` | The server, 4 workers, `http://localhost:8881`. |
| `npm run wp:log` | The debug log; fails if a line comes from the theme. |
| `npm run wp:fixture` | Until the exporter's pack exists: a small pack read from an oracle on port 3203 (`next start` of the site), written to `.work/fixture/` and linked into the theme (`-- --link`, `-- --unlink`). |

Checks, against the running test WordPress: `node tools/wp/check.mjs` (every key of the pack in both languages, body for
body against the pack, redirects, Not found, WordPress's pages, wp-admin, REST, feed), `tools/wp/failure-test.mjs` (a
missing, truncated, damaged or foreign pack), `tools/wp/upload-test.mjs` (the zip through wp-admin's own form, then a
replacement), `tools/wp/db-test.mjs` (nothing written on activation or switching away), `tools/wp/bench.mjs` (time to
first byte and peak memory), `tools/wp/shots.mjs` (screenshots of WordPress and the oracle). The browser tests take
Playwright from a copy of the site with its `node_modules` in `.work/site` (or `AFD_PLAYWRIGHT`).
