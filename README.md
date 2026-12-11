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
