# Afoi Deli: the website as a WordPress theme

## Shared design and publishing workflow

Start with [AGENTS.md](AGENTS.md) and [docs/WORKFLOW.md](docs/WORKFLOW.md). These files record the agreed design process, the proposed catalogue field contract, page specifications, pilot collections and search/media guidance. Claude Code can load the same rules through [CLAUDE.md](CLAUDE.md).

The current runtime described below serves an exported catalogue. The agreed target is to manage collections, products and media through WordPress Admin, with a companion catalogue plugin and repeatable JSON imports. That integration has not been implemented. Installing the current theme ZIP does not create editable WordPress catalogue records. Keep the current implementation and future requirements distinct when planning or reporting work.

## Current export implementation

This repository builds **afoideli**, a WordPress theme that serves the Afoi Deli website
([`OrfeasDelis/afoideli-web`](https://github.com/OrfeasDelis/afoideli-web)) from a WordPress installation.

In the current export implementation, the Node site is where the catalogue and the pages are made. This repository takes a build of it at
the commit named in `site.lock.json`, exports every page in both languages into a compact **pack**, and wraps it in a
theme: routing, head tags, WordPress's own pages in the site's frame, and the site's behaviour in plain JavaScript.
Nothing is written to WordPress's database, so switching back to another theme returns that site as it was.

- **[`SPEC.md`](SPEC.md)** is the contract: the pack's format, what the theme does at run time, what the scripts may rely on.
- `theme/afoideli/` is the theme. `tools/export/` builds the pack. `tools/wp/` runs a local WordPress for tests. `tools/parity/` compares WordPress with the Node site.

## Status (11 December 2026, theme 0.3.0)

| Part | State |
| --- | --- |
| Every page in both languages, served by WordPress | Done: 1,280 pages per language from `afoideli-web` at `241fcdc`, each compared with the Node site (2,562 records, 0 differences) and with what WordPress serves (0 differences) |
| WordPress's own pages and posts in the site's frame, Not found, redirects | Done |
| Behaviour of the frame: menu on wide screens and phones, search field with live results, the search results page, saved list, toast, breadcrumb, Home's opener and line of brands | Done (theme 0.2.0) |
| Behaviour of the pages: the listings' filters and sort; the product sheet's finishes, option pickers, picture stage and gallery; the collection pages' section links, tabs, colours band, photograph rows and technical table; the two configurators; the grounds isolated pictures take once loaded | Done (theme 0.3.0): one file per family in `theme/afoideli/assets/js/`, its rules compiled from the site's own TypeScript (SPEC 8.1) |
| The enquiry form | Done (theme 0.3.0): the form's checks in the browser, and sending through WordPress's own mail from two routes of the theme (SPEC 6.1). Reviewed twice by an independent reviewer: what it found in the code is fixed, each fix with a test. Left as the Node site has it: the site's own limit of 30 messages an hour and 150 a day, which a few networks can fill (SPEC 6.1). Where enquiries go is set under Settings, General |
| Browser tests | 259 interactions run on the theme in WordPress, 252 of them proved on the Node site first (the other 7 are about the picture script's own ways and one state no record brings the Node site to); 327 comparisons of what the scripts draw with what React draws (0 differences); every page of the pack opened in WordPress with no script error |
| With the live site's plugins (WPML, Yoast, WP Rocket, WooCommerce, Elementor) | Not tested: needs a copy of the live site |

The pack is built at the site's **review** stage, as the Vercel test site shows it, so the theme asks search engines not to index its pages.

## Preview it in Local

1. In [Local](https://localwp.com), create a site (the "Preferred" environment is fine) and open its **WP Admin**.
2. **Appearance → Themes → Add Theme → Upload Theme**, choose `afoideli.zip` (about 25 MB), **Install Now**, then **Activate**.
3. Open the site. `/` is the Greek Home, `/en/` the English one. Nothing else has to be set: no pages to create, no permalinks to save.

To update, upload a newer zip the same way and choose **Replace active with uploaded**. To leave, activate any other theme: nothing of this one stays in the database.

The pictures come from the picture store named in `site.lock.json`, so the computer needs the internet to show them.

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

The enquiry has two more: `tools/wp/enquiry-test.mjs` (the endpoint against the Node site's own handler on the same
requests, every branch; the harness catches each message, none is sent) and `tools/wp/enquiry-rules-test.mjs` (the
rules in PHP against the site's TypeScript, outside WordPress). `tools/wp/scripts-test.mjs` checks the scripts map.
`tools/wp/db-test.mjs` and `tools/wp/upload-test.mjs` set up a WordPress of their own: run `npm run wp:setup` again
before the other checks.

## Browser tests of behaviour (`tools/parity/behaviour/`)

`npm run behaviour` starts the Node site and the dev server (`npm run dev`) and runs three Playwright projects:
`oracle` (each `<family>.spec.mjs` on the Node site, which proves the test), `dev` (the same tests on the theme's
pages) and `compare` (`compare-<family>.spec.mjs`: what the scripts draw against what React draws; 0 differences is
the bar). `pages.spec.mjs` opens every page of the pack and fails on any script error.

Against WordPress, with the test WordPress up, name the two addresses and the spec files by path (a bare word is a
pattern over the whole path):

```
AFD_ORACLE=http://localhost:3206 AFD_DEV=http://localhost:8881 npx playwright test \
  -c tools/parity/behaviour/playwright.config.mjs --project=dev --project=compare tools/parity/behaviour/listing.spec.mjs
```

The enquiry's specs need the Node site that sends, `node tools/parity/enquiry-oracle.mjs` (port 3206, its mail caught
by `tools/smtp-sink.mjs`), as `AFD_ORACLE`, and one worker (`AFD_WORKERS=1`). `pages.spec.mjs` takes about 15 minutes
on WordPress. The specs answer the picture store's addresses themselves, so they run without it.

## Focused design catalogue

For the current design phase, use `npm run design:preview` or `npm run design:zip` after preparing the full export. These commands create a separate review build with the selected collection in each populated category, preserving all products and configurations within it. Thirteen categories have a pilot; enclosures is still awaiting collection data.

`npm run design:verify` checks the reduced pack against the complete source. The original catalogue is preserved, and normal `npm run dev` / `npm run zip` still use it. See [docs/PILOTS.md](docs/PILOTS.md) for selections, scope and restoration.
