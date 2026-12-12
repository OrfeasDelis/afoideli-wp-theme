# afoideli-wp-theme: the contract

This specification describes the existing exported-pack runtime. The current design workflow and planned WordPress catalogue editing integration are documented in [docs/WORKFLOW.md](docs/WORKFLOW.md). That planned integration is not implemented by this specification. Approved design changes can differ from the original visual reference while retaining the applicable runtime contracts.

This repository turns a build of the Afoi Deli website (`OrfeasDelis/afoideli-web`, a Next.js application) into a
WordPress theme. WordPress is a second place the same site is served from: every page's content is exported
ready-made from the Node site, so it matches by construction, and the theme adds what WordPress needs around it
(routing, head tags, the frame for WordPress's own pages, forms, search, plain-JavaScript behaviour).

Three parts are built by different hands and meet only through this file:

| Part | Folder | Does |
| --- | --- | --- |
| Exporter | `tools/export/` | Builds the site at the pinned commit, crawls every page, writes the **pack** and the generated assets into the theme |
| Theme | `theme/afoideli/` (PHP) | Serves each address from the pack; WordPress pages, posts and Not found in the site's frame |
| Scripts | `theme/afoideli/assets/js/` | The behaviour React gives the Node site, in plain JavaScript on the same markup |

`afoideli-web` is never changed by this repository. The exporter works on a copy.

## 1. Words

- **Site**: `afoideli-web` at the commit in `site.lock.json`.
- **Oracle**: the unmodified site, built and served by `next start`. What it answers is the truth every check compares against.
- **Site path**: an address as the site writes it: `/collections/kronos-rocks`, `/en/collections/kronos-rocks`, `/`, `/en`. Never a trailing slash.
- **Key**: a page inside one language: the site path without the `/en` prefix. `/` for both home pages.
- **Languages**: `el` (default, no prefix) and `en` (prefix `/en`).
- **Stage**: `review` or `production`, the site's own notion. Today every record is `review`; the pack is built at the review stage and the theme then asks search engines not to index.

## 2. Repository layout

```
site.lock.json            { "repo": "OrfeasDelis/afoideli-web", "commit": "<sha>", "mediaBase": "https://….public.blob.vercel-storage.com" }
theme/afoideli/           the theme: exactly what the zip contains
  data/                   the pack (generated, not in git)
  assets/css/site.css     generated from the site's build
  assets/fonts/ img/ media/   generated
  assets/js/gen/          generated: logic compiled from the site's TypeScript
  assets/js/*.js          hand-written behaviour
tools/export/             the exporter
tools/wp/                 a local WordPress for tests (WordPress from its GitHub mirror, SQLite)
tools/parity/             comparisons between the oracle and WordPress
.work/                    scratch, ignored: site copy, crawl store, test WordPress
dist/                     built zips, ignored
```

## 3. The pack (`theme/afoideli/data/`)

| File | Content |
| --- | --- |
| `manifest.json` | `{ format: 1, site: {commit, stage}, built, mediaBase, langs: ["el","en"], htmlClass, css: [{id, file}], fonts: [file…], counts: {el, en}, files: {name: {bytes, sha256}} }` |
| `pages-el.pack`, `pages-en.pack` | Page records, concatenated |
| `pages-el.idx.php`, `pages-en.idx.php` | `<?php defined( 'ABSPATH' ) || exit; return [ '<key>' => [offset, length], … ];`, one entry a line (every PHP file of the pack begins with that guard: asked for directly over HTTP it runs nothing; a command-line reader defines ABSPATH first) |
| `frags.pack`, `frags.idx.php` | Shared HTML fragments by id (`sha1` of the fragment, first 16 hex) |
| `shell-el.json`, `shell-en.json` | Data of frame components that is the same on every page (menu, search settings…): `{ "<IslandName>": <props> }` |
| `messages-el.json`, `messages-en.json` | The site's interface words (`messages/*.json`) |
| `search-el.json`, `search-en.json` | The site's search lists, as `/search/index/<version>` answers them |
| `search-cards-el.json`, `search-cards-en.json` | The card the results page (`/search?q=`) draws for each search-list entry: `{ format: 1, version, lang, cards: { "<entry href>": { kind, html, item? } } }`, `html` in pack form, `item` its save toggle's props (site forms) |
| `redirects.json` | `[{from, to}]` site paths: `content/site/redirects.json` plus every internal redirect the crawl met |
| `enquiry.json` | What the enquiry's email writes beside the visitor's words (section 6.1): `{ format: 1, version, sender, consent: {el, en}, showrooms: {id: Greek name}, categories: {el: {id: label}, en: {…}}, mail: { words, date: { parts, months } } }`, from the site's own code |
| `enquiry-pages.php`, `enquiry-selections.php` | Every address the site's lookup of a page or an item answers (`sitePage`, `components/pages/enquiry-pages.ts`): `<?php defined( 'ABSPATH' ) || exit; return [ '<Greek address, its query's keys in name order>' => [label\|null(, the address the site writes)], … ];`, the records' pages and the site's own pages in the first, every exact tile and configurator selection in the second. Read only by an enquiry |

A record in a `.pack` is the raw DEFLATE (`zlib.deflateRawSync`, PHP `gzinflate`) of UTF-8 JSON; in `frags.pack` that JSON is the fragment's HTML as one string. Offsets and lengths are bytes.

A **page record**:

```json
{
  "key": "/collections/kronos-rocks", "lang": "el", "status": 200,
  "head": {
    "title": "…", "description": "…or null",
    "canonical": "/collections/kronos-rocks",
    "alternates": { "el": "/collections/kronos-rocks", "en": "/en/collections/kronos-rocks", "x-default": "/collections/kronos-rocks" },
    "og": { "og:title": "…" },
    "preload": [ { "as": "image", "href": "%%MEDIA%%/media/…" } ]
  },
  "css": ["a"],
  "pre": "<frag id>", "main": "<main …>…</main>", "post": "<frag id>",
  "islands": { "SheetOptions": [ { …props… } ] }
}
```

- `pre` is everything inside `<body>` before `<main`, `post` everything after `</main>`. Printed one after the other they are the site's whole body. They are stored in `frags.pack` because most pages share them.
- `head` values are site paths and plain text, never markup. The theme escapes them.
- Special keys, present in both languages: `/__not-found` (the site's Not found page, `status: 404`) and `/__frame` (a neutral page's `pre` and `post`, with `main` holding only the opening tag the site gives a text page, for WordPress's own pages).
- `/search` and `/contact` are stored without a query. What a query changes is the scripts' and the theme's work.

### 3.1 What the exporter guarantees about HTML in `pre`, `main`, `post`

1. No `<script>`, no comments, no Next.js or React leftovers that only its runtime reads (the leading hidden boundary `<div hidden>`, `$ACTION…` inputs, `nonce`), and nothing written for one request: the enquiry form's `token` input (the Node server's signature of the time it wrote the form) stays, with an empty value, and that value is emptied in the form's island props too. The enquiry form (the site's Server Action form, `action="#enquiry"`) carries `data-afd-form="enquiry"`; it is the form of a site that sends (the exporter's servers run with mail settings that reach no one, and none of their values is in the pack), never the one that says sending is not set up.
2. Every internal link and form action is a token: `%%URL:<site path>%%` followed by the original `?query` and `#hash`, e.g. `href="%%URL:/en/contact%%?type=samples#enquiry"`. A language switch in `pre`/`post` (an `<a hreflang="<lang>">`: the footer's language links, marked `FooterLanguages`) to this page in that language is `%%ALT:<lang>%%` instead, also on `/__frame` and `/__not-found`. Links to other sites, `mailto:`, `tel:` and bare `#hash` are untouched.
3. Every picture address is direct, with no optimizer in between:
   - a record's picture: `%%MEDIA%%/media/…` (the picture store);
   - a file of the site's `public/` folder: `%%THEME%%/assets/img/…` (same sub-path);
   - a file the build emitted under `/_next/static/media/`: `%%THEME%%/assets/media/…`.
   An address on the picture store is `%%MEDIA%%…` wherever it stands in an attribute (a link to a colour chart, a `data-*` value), not only on `<img>`; island props keep the site's own forms. `srcset` and `sizes` are removed in pack format 1 (one file per picture). Everything else on the `<img>` stays (`alt`, `width`, `height`, `class`, `style`, `loading`, `decoding`, `data-*`).
4. Islands (section 4) are marked with `data-afd` and `data-afd-i`.
5. Otherwise the markup is byte for byte what the oracle sends: same elements, order, classes, attributes, text. Ids React generates stay.

Tokens are the only non-HTML in a fragment. The theme replaces them when it prints: `%%URL:…%%` by `afoideli_url()`, `%%ALT:<lang>%%` by `afoideli_url()` of the record's `head.alternates[<lang>]` on a pack page and by that language's home on WordPress's own pages and on Not found (section 7), `%%THEME%%` by the theme's address, `%%MEDIA%%` by the picture store's address.

## 4. Islands: the data interactive components need

On the Node site, a component that reacts to the visitor is a React client component, and the data it works with (the other finishes of a product, the menu's groups) travels as its props, not in the markup. The exporter collects those props:

- In its copy of the site, every exported component of a `"use client"` file is wrapped so that, when the server renders it, a marker with its name and its props (as JSON; functions, React elements and `children` dropped) stands before its output and an end marker after it.
- After the crawl, each marker pair is removed. The first element between them gets `data-afd="<Name>"` and `data-afd-i="<n>"`; `n` counts that name's instances on the page from 0. A component that rendered no element leaves `<template data-afd-slot="<Name>" data-afd-i="<n>"></template>` in its place. When two kept islands share their first element (one draws the other at its top), the innermost takes the element and each enclosing one leaves a slot where it starts.
- `tools/export/islands.config.json` lists which names go into the pack: `page` names into each record's `islands`, `shell` names once per language into `shell-<lang>.json` (their props must be the same on every page of the language; the exporter says so when they are not). A name in neither list is unmarked and left out. The crawl store keeps everything, so changing the list needs no new crawl.
- `.work/crawl/islands-report.json` lists every name met, how many pages and instances, and the size of its props.

## 5. Generated assets

- `assets/css/site.css`: the stylesheets the site's pages link, in their order, with font and image addresses rewritten to `../fonts/…` and `../media/…`. If pages link different sets, one file per set member and each record's `css` names its files in order.
- `assets/fonts/`: the font files those sheets name. `manifest.fonts` lists the ones the site preloads.
- `assets/img/`: the site's `public/` folders that pages use (`floor-bath`, `brands`, `categories`, `showrooms`).
- `assets/media/`: `/_next/static/media/` files that pages or sheets name.
- `assets/js/gen/`: logic compiled from the site's own TypeScript with esbuild as classic scripts that add to `window.AFD.lib`, one script per entry of `tools/export/gen-entries/`: the search matcher (`lib/search`), the saved-list store, the enquiry form's rules, and each page family's rules and models (section 8.1). Never edited by hand.

## 6. The theme at run time

Request flow, front end only (never in wp-admin, REST, AJAX, cron or feeds):

1. `do_parse_request`: take the request's path relative to the site's home path. `/en` or `/en/…` is English, anything else Greek. Paths under `/wp-` are left alone. So is a request whose query names one of WordPress's public query variables (`?p=`, `?page_id=`, `?preview=`, `?feed=`, `?rest_route=`, a plugin's own) on a language's home, where WordPress's own addresses hang, or on an address that is not a page of the site. A page of the site other than a home answers at its address whatever its query: its own parameters (`q`, `type`, `showroom`, `category`, a configurator's selection: `t`, `c`, `w`, `cc`, `cf`, `o`, `a`, `af`, `fn`, `g`, `m`, `f`) include names WordPress also knows (`w`, `m`). WordPress's `?s=` on a language's home goes to that language's `/search` with `q`.
2. A path in `redirects.json` answers 301 to its target.
3. A key in the language's index is a **pack page**: WordPress's own parsing and its main database query are skipped, the answer is 200, and `views/pack-page.php` prints the record. When the address is not in its canonical form (section 7), GET and HEAD answer 301 to it, query kept.
4. Anything else is WordPress's: pages, posts, WooCommerce, in the frame of `/__frame`. What WordPress cannot find is `404.php`, which prints `/__not-found`.

The enquiry's own REST routes and the enquiry form posted without scripts to a pack page are section 6.1.

Functions other parts may rely on (all in `inc/`):

| Function | Answers |
| --- | --- |
| `afoideli_lang()` | `'el'` or `'en'` for this request |
| `afoideli_url( $site_path )` | The WordPress address of a site path, query and hash kept, trailing slash by the permalink setting |
| `afoideli_page()` | The current pack page's record, or null |
| `afoideli_pack_get( $lang, $key )` | A record, or null |
| `afoideli_frag( $id )` | A shared fragment |
| `afoideli_render( $html )` | A fragment with its tokens replaced |
| `afoideli_shell( $lang )`, `afoideli_messages( $lang )` | The decoded JSON files |

Every page of the theme prints, in this order: `<!DOCTYPE html>`, `<html lang="el|en" class="<manifest.htmlClass>">`, `<head>` with `wp_head()`, `<body <?php body_class(); ?>>`, `wp_body_open()`, `pre`, `main`, `post`, the two JSON blocks below, `wp_footer()`.

Head tags of a pack page come from the record: title (`pre_get_document_title`), description, canonical, `hreflang` alternates, Open Graph, robots (`noindex, nofollow` whenever the manifest's stage is not `production`). WordPress's own canonical, shortlink and feed links are not printed there. `wp-block-library`, global styles and the emoji script are not loaded on pack pages; they are on WordPress's own pages.

Data for the scripts, printed before `wp_footer()`:

```html
<script type="application/json" id="afoideli-config">{ "lang": "el", "home": "https://example.gr", "theme": "…/wp-content/themes/afoideli", "media": "https://….public.blob.vercel-storage.com", "slash": true, "data": "…/themes/afoideli/data", "version": "<manifest.site.commit, 8 chars>", "stage": "review", "key": "/collections/kronos-rocks", "enquiry": { "send": "…/wp-json/afoideli/v1/enquiry", "token": "…/wp-json/afoideli/v1/enquiry/token" } }</script>
<script type="application/json" id="afoideli-islands">{ "SheetOptions": [ … ] }</script>
```

`enquiry` is printed only on a page whose record holds a `LiveEnquiryForm`. The config passes through the filter `afoideli_config` (`$config`, the record or null) before it is printed; the theme's own parts add their members there.

### 6.1 The enquiry

The enquiry form sends from the browser to the owner's inbox through two REST routes of the theme (`inc/enquiry.php`, `inc/enquiry/`), doing what the Node site's action does (`lib/mail/enquiry.ts`), in its order. By the owner's decision nothing is kept: an enquiry is one email.

| Route | Answers |
| --- | --- |
| `GET  /wp-json/afoideli/v1/enquiry/token` | `{"token": "…"}`: a fresh token that dates the form. 403 `{"outcome":"refused"}` from another site's page (`Origin`, `Sec-Fetch-Site`) or with a query. |
| `POST /wp-json/afoideli/v1/enquiry` | The form's fields as `application/x-www-form-urlencoded` (UTF-8), as the form posts them: `type`, `showroom`, `role`, `name`, `email`, `phone`, `area`, `message`, `consent=on`, `page`, `lang`, `token`, each `item` (JSON: `{"kind":"page"}` or `{"kind":"choice"\|"saved","href":"<item address>"}`), `category`, `website` (the honeypot); `$ACTION…` keys are read past. The answer is JSON, `{ outcome, problems?, token?, sent?, entered? }`. |

- **Outcomes** are the site's (`lib/mail/result.ts`): `sent` (with `sent: {type, items}`, the items' labels), `invalid` (`problems: [{field, problem}]` in the form's order), `early`, `expired`, `refused`, `limited`, `busy`, `unknownItem`, `unconfigured`, `failed`. Where the site's answer carries the visitor's entries (`values`, for a page drawn without scripts), this one says `entered: true` and the script takes them from what it sent; the theme never repeats a request's words. A new `token` comes where the site gives one. There is no `uncertain` (`wp_mail()` answers only true or false). Every answer is `Cache-Control: no-store` and `X-Robots-Tag: noindex`; a refusal says only `refused`.
- **Before a field is read**: a body over 256 KB, or of unstated size, is refused with 413, at `rest_api_init` for the route as WordPress's REST server matches it (any letter case, the method from `?_method=` or `X-HTTP-Method-Override`) and again in the route's callback; the early answer only spares WordPress's REST server a second read of the body: PHP has already read it (up to `post_max_size`) before any WordPress code runs, so the web server's own limit is what keeps a large body out; the content type must be the form's; the `Origin` must be one of the site's own (the home address's and the request's host; filter `afoideli_enquiry_origins`) and `Sec-Fetch-Site`, where the browser sends it, `same-origin`; no query parameter but `rest_route`; no file. Then the order of `lib/mail/enquiry.ts`: the client address's limits, the request read with the site's rules (`inc/enquiry/rules.php`, a port of `lib/mail/rules.ts` and `request.ts` held to the TypeScript by `tools/wp/enquiry-rules-test.mjs`), the honeypot, the token's shape, the fields (the visitor's address also as WordPress's mail takes it, `is_email()`: one the site's rule takes and WordPress refuses, such as `a@b.c`, is `invalid`), the token's time, the page and each item looked up in `enquiry-pages.php` and `enquiry-selections.php`, the recipients, the network's and the site's limits and the token spent, under one lock; then one email.
- **Token**: `<issued, ms since 1970, base 36>.<base64url HMAC-SHA256 of "afoideli enquiry form <issued>">`, as `lib/mail/form-token.ts` writes it, with a key derived from WordPress's salt (`hash_hkdf('sha256', wp_salt('nonce'), 32, 'afoideli/enquiry/form-token/v1')`). The script asks for one when the visitor first touches the form (a page may come from a cache). A token is good from 3 s to 24 h after it was issued, sends one message (spent in a transient for a day), and one too old or signed with another key is answered with a new one. WordPress nonces are not used: every visitor who is not logged in shares one per action, so a nonce in a page protects nothing here.
- **Limits** (`lib/mail/limits.ts`, fixed windows): every request counts for its client address, 5 in 10 minutes and 20 a day (an IPv6 address by its /64); a message about to be sent counts for its network (IPv4 /24, IPv6 /48), 10 an hour and 30 a day, and for the site, 30 an hour and 150 a day. The client address is `REMOTE_ADDR`, through the filter `afoideli_enquiry_client_address`: behind a proxy or CDN, return the visitor's address from a header only that proxy can set; `X-Forwarded-For` is never read by default. A full network window answers `limited`, a full site window `busy` and spends no token.
- **The lock**: each step that reads a count and changes it (the address's windows; the full check, the token and the counting) holds a lock, so that requests running side by side cannot pass a limit together or send twice with one token. It is an empty file, `lock`, in a folder of the theme's own, `afoideli-enquiry-<16 hex>` (a keyed hash: no other account can guess the name and make it first), under `WP_TEMP_DIR` when it is defined, else under the uploads folder. The folder is made 0700 and the file 0600, private from the moment they are created (under `umask 077`, given back at once). Ownership is what keeps other accounts out: a folder or file there that is a link, of the wrong type, or not owned by the user PHP runs as is never used; one that is the site's own but open to others (a host's "fix permissions", a security plugin's hardening or a restore set 755/644) is put back to 0700/0600 and used, and refused only when the `chmod` does not take. The lock is tried without waiting (`LOCK_EX | LOCK_NB`) every 25 ms for 2.5 s at most; a request that cannot have it, or whose lock cannot be made, is answered `busy` with a new token, its own unspent, and no step ever runs without it. Administrators are told on the dashboard and on Settings, General when it cannot be kept (a link, another owner, the wrong type, or a folder that cannot be made). A file rather than MySQL's `GET_LOCK`: it works on every database WordPress runs on (SQLite has no such lock), and its name is no one else's, where `GET_LOCK` names are shared by every database of a MySQL server. Several web servers behind one site share the transients through an object cache but not the lock: there, two requests on two servers can still pass a window together.
- **The email** (`inc/enquiry/mail.php`): subject and text as `lib/mail/enquiry-mail.ts` writes them, in Greek, with the page and each item named and linked only from the lookup (the request's words never name a page), the date in Athens time; plain text, UTF-8, base64. One `wp_mail()` to the recipients; From WordPress's own address (what an SMTP plugin or the host sets with `wp_mail_from`; filter `afoideli_enquiry_from`) with the site's sender name («Ιστότοπος Αφοί Δελή Ε.Ε.», filter `afoideli_enquiry_from_name`); Reply-To the visitor's address, which stands in no other header. At `phpmailer_init` the message is checked as PHPMailer holds it (To exactly the recipients, Reply-To the visitor alone, no copy to the visitor) or nothing is sent. `sent` only when `wp_mail()` returned true. A plugin that replaces the pluggable `wp_mail()`, or answers `pre_wp_mail` (to queue mail), never runs `phpmailer_init`: the guard, the plain-text base64 body and the sender's name are then that plugin's to keep; the visitor's address still passes both checks (the site's rule and `is_email()`) before it reaches a header.
- **Recipients**: the constant `AFOIDELI_ENQUIRY_TO` in `wp-config.php` when defined; else the field «Enquiries go to» under Settings, General (option `afoideli_enquiry_to`, written only when the owner saves it); else the site's administration email address. One to five addresses separated by commas, each once, as `lib/env.ts` reads `ENQUIRY_TO`, each taken by `is_email()`. A setting that is not answers `unconfigured`, and administrators are told on the dashboard and on Settings, General.
- **Writes**: in the database, only the transients `afoideli_enq_<a|n|s|t>_<32 hex>` (limits' windows and spent tokens; names are HMACs, no address stands in clear), none autoloaded, each gone within a day (WordPress deletes expired ones with its daily scheduled task, so WP-Cron or a system cron must run). On disk, only the lock's empty file and its folder (`<uploads>/afoideli-enquiry-<16 hex>/lock`, or under `WP_TEMP_DIR`), made at the first enquiry and left in place. No log line, no option the owner did not save.
- **Without scripts** the form posts itself (multipart) to its page's own address. A POST to a pack page holding the form, with the form's `lang` and `token` fields, answers the page itself with the form's notice saying the enquiry was not sent (the site's `refused` words) and the showrooms' phones and the email address, and `nocache_headers()`. Nothing else of the request is read, nothing is sent or kept. The Node site sends a form posted without scripts; the theme cannot, since the token must be fresh and the page may come from a cache.
- Pack pages are as cheap as before: the routes are registered on `rest_api_init`, the lookup files are read only by an enquiry, and a page adds two addresses to its config block.

## 7. Addresses in WordPress

`afoideli_url('/en/collections/x?y=1#z')` is `<home>/en/collections/x/?y=1#z` when the permalink structure ends in `/` (WordPress's default and the live site's), `<home>/en/collections/x?y=1#z` otherwise. `/` is `<home>/`, `/en` is `<home>/en/`. `<home>` is the site's home address without WPML's language folder.

`%%ALT:<lang>%%` is, on a pack page, `afoideli_url()` of the record's `head.alternates[<lang>]`; on WordPress's own pages, on the Not found page and when the record has no such alternate, the language's home (`afoideli_url('/')` for `el`, `afoideli_url('/en')` for `en`). The result passes through the filter `afoideli_alt_url` (`$url`, `$lang`, the record or null), so that a multilingual plugin can give a WordPress page's own translation.

## 8. Scripts

- Classic scripts, `defer`, no framework, no dependencies, ES2020. One global, `window.AFD`.
- `AFD.config` (the config block), `AFD.url(sitePath)`, `AFD.media(src)` (a record's `/media/…` or a `public/` path to its address), `AFD.t('ns.key', vars)` (the site's words, with its plural rule; it reads the words `AFD.messages()` loaded, and a message whose tag `vars` draws with a function gives a DocumentFragment), `AFD.island(el)` and `AFD.islands(name)` (a page island's props, from the islands block; shell islands' props come from `AFD.shell()`), `AFD.shell()` and `AFD.messages()` (promises of the JSON files, fetched once, versioned by `config.version`).
- `core.js` also gives the page families what the frame is built from: `AFD.ui` (the Escape stack, focus moves and the Tab trap, the page lock, a drawer over its markup, a roving radio group, a disclosure, the toast, the search field) and `AFD.saved` (the saved list's store; `AFD.saved.toggle(button, props)` makes a button a save toggle of `SaveToggle`'s props).
- A script changes nothing a visitor sees until they act, but where the Node site itself changes the page once it runs, and as it does: the saved list read from storage (the header's count, saved toggles), the results of `/search?q=`, the line of brands' button left out under reduced motion, a picture that fails showing its alt text. With scripts off, every page still reads and every link works.
- Behaviour, markup, classes, ARIA attributes, focus handling and wording are the Node site's. Where React builds markup only when something opens (the menu panel, search results), the script builds the same markup.
- `core.js` loads on every page (frame: header, menu, search, saved list, toast, breadcrumb). Page families load their own file only where a record has the islands for it: `home.js` with `Hero`, `BrandLine` or `HomeBrowse`; `search-page.js`, which has no island, on the key `/search`. Order: `assets/js/gen/*.js`, `core.js`, then the page's files.
- Which files load is data: `assets/js/scripts.json`, written with the scripts (or else a `scripts` member of the manifest, in the same shape): `{ "core": ["gen/search.js", …, "core.js"], "islands": { "<Name>": ["<file>.js"] }, "keys": { "<key>": ["<file>.js"] } }`, paths relative to `assets/js/`. The theme loads `core` on every page of the theme (pack pages and WordPress's own), then the files of each island the record holds and of its key, each once, in the listed order, deferred; a listed file that does not exist is skipped. Without a map: `gen/*.js` in name order, then `core.js`.
- `search-page.js` draws each result's card from `data/search-cards-<lang>.json`: `{ format: 1, version, lang, cards: { "<entry href>": { kind: "brand"|"collection"|"product", html, item? } } }`, `html` the card as the results page draws it, in pack form, `item` its save toggle's. A result without a card there is drawn as the Node site draws a match no listing draws.

### 8.1 Page families

Each family of pages has one hand-written file, and one entry of `tools/export/gen-entries/` for the logic it takes from the site's own TypeScript (rules, models, selections: compiled, never rewritten by hand). `scripts.json` names them all; a file that does not exist yet is skipped.

| File | `AFD.lib` entry | Loads with | The Node site's components |
| --- | --- | --- | --- |
| `parts.js` | `parts` | before every family file below that draws them | Pieces several families share, as `AFD.parts` (8.2): swatch groups (`components/ui/Swatch`: SwatchGroup, Swatch, NameOption, OptionGroup, the option note) and the gallery (`components/ui/Gallery`); it wires the technical table's disclosure (TechDisclosure) and the collection head's gallery (HeadGallery) wherever the page holds them |
| `sheet.js` | `sheet` | FinishLinkProvider, SheetStage, SheetOptions, SheetAxes | The product sheet (`components/templates/product`): the one selection its stage and finish groups share (`components/site/FinishLink`), the stage and its gallery, the finishes, the articles sold separately, the axes |
| `listing.js` | `listing` | FilterBar | The listings (`components/ui/FilterBar`): facets, the filter sheet, sort, counts, the empty state, grouped grids and their «Εμφάνιση όλων» |
| `collection.js` | `collection` | SectionNav, TileTabs, TileColours | The collection pages (`components/templates/collection`, `components/templates/detail`): section links, tile tabs and colours, photo and chart rows, the fittings pages' finish lists |
| `configurator.js` | `configurator` | ItacaConfigurator, OctoXConfigurator | The two configurators (`components/pages/configurator`) |
| `enquiry-form.js` | `enquiry` | LiveEnquiryForm | The enquiry form (`components/ui/EnquiryForm`): its checks, what an enquiry action attaches, the saved list on Contact, sending and its result |
| `pictures.js` | `pictures` | every page (`core`) | What a contained picture and a swatch chip's picture mark on their frame once loaded (`components/ui/Media/ContainedImage`, `components/ui/Swatch/ChipImage`) |

`pictures.js` reads a picture as those components, and the fittings layout's trim test (`TrimProbe`), read it: once it has loaded, drawn small on a canvas at their sizes, the marks set on the same elements. A canvas may read only a picture of the page's origin or one asked for in CORS mode; the Node site's pictures come from its own optimizer, the theme's straight from the picture store, another origin. The page's own `<img>` therefore stays as the pack has it, with no `crossorigin` (should the store ever stop allowing other origins, its pictures still show): once it has loaded, `pictures.js` asks for the same address again with an `Image` whose `crossOrigin` is `"anonymous"`, which the store allows and the browser answers from its cache, draws that one, and reads everything about layout (a chip's box and `object-fit`, `naturalWidth`, the parent) from the page's `<img>`. A probe that fails leaves the picture unmarked, as the Node site leaves a picture the browser cannot read.

- A family file owns its components and touches no other family's markup. What two families need is in `core.js` (`AFD.ui`: behaviour, as `components/ui/behaviour` is on the Node site; `AFD.ui.disclosure(button, panel?, { onChange })` is useDisclosure) or in `parts.js` (`AFD.parts`: components).
- A file reaches another family's file only through `AFD`, and only when a visitor acts, so the order the files load in never matters beyond `core.js` first and `parts.js` before the files that draw its pieces. An enquiry action (a link to `#enquiry` that also sets the request type and what is attached: the Node site's `prefillEnquiry`) calls `AFD.enquiry.prefill(request)` (`{ type?, context?: [{ id, label, href?, kind? }], showroom?, focus? }`, `EnquiryPrefill`), which `enquiry-form.js` gives; without that file on the page nothing happens, as on the Node site without a form. `AFD.enquiry.ready` is true once every form of the page is set up and drawn as it starts (Contact at a `?category=` waits for `data/enquiry.json`; a form that draws at its start, for the site's words). A save button whose item changes with a choice is given its new props with `AFD.saved.toggle(button, props)`.
- State is carried as the Node site carries it: `hidden`, `aria-*`, the classes and `data-*` its stylesheet reads, the address where the site keeps a choice in it. A family file keeps nothing in storage the Node site does not keep.
- Each family has its specs in `tools/parity/behaviour/`: `<family>.spec.mjs` (interactions, proved on the oracle, then run on the theme) and `compare-<family>.spec.mjs` (what the script draws against what React draws, as trees).
- **Words.** A family draws a change once the site's words are there (`AFD.ui.withWords`). `core.js` fetches them at the visitor's first sign of use and, at the latest, once the page has loaded and the browser is idle; a family whose first draw needs them (a listing's chips, the colours band, a photograph row's buttons, the configurators) asks for them as it starts. On the Node site the words are in the page, so the only difference left is a change asked for in the first moments after the page appears, which is drawn when the words arrive.
- **What changes before a visitor acts**, as the Node site changes it when it runs, and nothing else: the saved list read from storage (the header's count, saved toggles); a grouped listing's grids take `data-ready` and fold their cards past the eighth, which the stylesheet already hid by position; a photograph row that overflows gets its two step buttons, and the chart row's buttons their `aria-disabled`; the section links mark the section in view when a page opens at a `#hash` or scrolled; a configurator opened with a query draws that selection, and its phone bar takes the observer's first answer; Contact opened with `?type=`, `?showroom=` or `?category=` sets its form as the Node server draws it; pictures take their marks once loaded.

### 8.2 AFD.parts

`parts.js` (after `gen/parts.js`, before the family files that use it) sets `window.AFD.parts`, a frozen object. Its
pieces either **drive** markup the server drew, or **draw** new markup from the component's props: node for node what
the server gives for the same props, in pack form (a picture is next/image's `<img>` with one file, no `srcset` or
`sizes`, its address through `AFD.media()`). A piece patches its markup as React does: only what changed, children kept
by key, attributes it does not draw (a picture's marks, which `pictures.js` sets) left alone. Words come from the site's
messages: a change is drawn once they are loaded (`AFD.ui.withWords`, at once when they are); a piece drawn before then
shows the messages' keys until they arrive and is drawn again, so draw in answer to a visitor or inside
`AFD.ui.withWords`. Ids a piece makes are `afd-<letters><n>`. No function throws; a call on an element that is not the
piece returns `null`. Calling a function again on an element it already drives returns the same handle, its props
unchanged: one consumer per piece.

**Wired by `parts.js` itself when it loads**, on every page that loads it: each technical table's disclosure
(`div.ad-accordion.fb-collection-disclosure`, TechDisclosure) and each collection head's gallery
(`[data-afd="HeadGallery"]`, its island's `images`). A family file never wires them again; `techDisclosure()` and
`headGallery()` return their handles.

**`AFD.parts.swatchGroup(target, props?)`**: drives the swatch group the page holds. `target`: its
`fieldset.ad-optiongroup`, or an element inside it (or around it: its first group). Returns a group handle, or `null`.
**`AFD.parts.drawSwatchGroup(props)`**: draws a new one; the consumer puts `handle.node` in the page. Both take
SwatchGroup's props (`components/ui/Swatch/SwatchGroup.tsx`), by name; a prop left `undefined` counts as not given:

| Prop | Meaning |
| --- | --- |
| `legend` | The group's name; `ds.colour` («Χρώμα») when empty or left out |
| `options` | `[{ value, name, swatch: { src, width, height, alt } \| null, status?: "documented" \| "unavailable" \| "unknown", note? }]`, in order (SwatchOption). No option has a picture: the names, as a segmented control (NameOption), each unavailable one's reason once under it. Left out when driving: read from the markup, each value being the option's position (`"0"`, `"1"`…), with the legend, size, limit and lazy chips the markup shows |
| `size` | `"sm"` (32 px), `"lg"` (64 px), or left out (48 px) |
| `max` | Options shown before «Εμφάνιση όλων (n)»: a positive whole number; left out, all of up to eight, else eight |
| `defaultValue` | The first choice of a group that holds its own: a value, or `null` for none; left out, the first option that can be chosen. Read only at first |
| `value` | Given (a value, or `null` for none), the consumer holds the choice: the group shows that value and draws another only when `update({ value })` gives it |
| `onValueChange(value)` | Called synchronously, before the group draws, when the visitor (click, Space, Enter, an arrow key, Home, End) or `select()` chooses a value other than the current one |
| `imageSizes` | Given (any string), the chips load lazily (`loading="lazy"`; the pack keeps no `sizes`), as on the colours band's slabs |

The group behaves as SwatchGroup and useRovingRadioGroup: one radio holds the tab stop (`tabindex="0"`): the chosen one,
else the first that can be chosen, also when the chosen one waits in the hidden rest (checked again whenever the group's
markup changes); the arrow keys move and choose, wrapping, Home and End go to the ends, all skipping unavailable options
and those hidden in the rest, and only from a radio (a key on «Εμφάνιση όλων» is the browser's); a click on an unavailable
option does nothing; «Εμφάνιση όλων (n)» shows and hides the rest (`hidden`, `aria-expanded`); the legend's `<output>`
names the chosen option. The group handle:

| Member | Is |
| --- | --- |
| `element` | The fieldset; `null` while the group has no option (it then draws nothing) |
| `node` | What stands in the page for the group: the fieldset, or, while it has no option, an empty comment keeping its place (`update()` with options puts the fieldset back there) |
| `value`, `options` | The chosen value (`null`: none), the options |
| `select(value)` | Chooses as the visitor does: held when the group holds its own choice, `onValueChange` when the value changes |
| `update(props)` | A re-render with these props merged in, as React re-renders the component: options swapped (each radio keeps its element, focus and marks while its value stays), a new `value`, legend, size, limit… `value: undefined` gives the choice back to the group |

**`AFD.parts.gallery(target, props?)`**: drives the gallery the page holds. `target`: its `.ad-gallery`, or an element
inside or around it. Returns a gallery handle, or `null` (no gallery, no image). **`AFD.parts.drawGallery(props)`**:
draws a new one (`handle.element`), or `null` without an image. Both take Gallery's props (`components/ui/Gallery`):

| Prop | Meaning |
| --- | --- |
| `images` | `[{ image: { src, width, height, alt, position? }, shown?: [{ role, product, size?, href? }] }]` (GalleryImage, the «Στη φωτογραφία» rows of Shown: `role` a key of `ds.roles` or words as they are, `href` a site path). Left out when driving: read from the thumbnails, with no rows |
| `className` | The page's modifier after `ad-gallery` (`fb-product-gallery site-gallery--contain`); read from the markup when driving |
| `current` | Given, the consumer holds the image shown: the gallery moves only when `update({ current })` gives it, without announcing it |
| `onCurrentChange(index)` | Called synchronously with the position the visitor moved to (a thumbnail, previous, next, ← or →), wrapped into range, before the gallery draws |

The gallery behaves as Gallery: a thumbnail shows its image; previous and next wrap; ← and → step while focus is on the
gallery or inside it (a click on the stage focuses the gallery, `tabindex="-1"`), not with Alt, Ctrl or Meta; every move
by the visitor, also to the image already shown, is announced in the polite region («Εικόνα 2 από 5: <alt>»), held or
not. Each move redraws the stage's picture (one `<img>`, its attributes changed), the counter, `aria-current` and the
rows. The gallery handle: `element`; `current`; `images`; `show(index)` (moves as the visitor does: told, announced);
`update(props)` (a re-render with these props merged in).

| Function | Returns |
| --- | --- |
| `AFD.parts.shown(rows)` | The «Στη φωτογραφία» list (`div.ad-shown`) for Shown's `items`, or `null` for none |
| `AFD.parts.optionNote(option)` | The line under an option's name (useOptionNote): its `note`, else `tpl.swatch.unavailable` or `ds.onRequest` for its state, else `undefined` |
| `AFD.parts.techDisclosure(target)` | The technical disclosure's `AFD.ui.disclosure` handle (`button`, `panel`, `open`, `setOpen`, `toggle`, `subscribe`), or `null`; `target`: its `.fb-collection-disclosure` or an element inside or around it |
| `AFD.parts.headGallery(target)` | `{ element, gallery }` of a `[data-afd="HeadGallery"]`: the gallery holding its choice, the record's caption of the image shown after it (`p.fb-collection-caption`), or `null` |

`AFD.lib.parts` (`gen/parts.js`, `components/ui/Swatch/options.ts`): `radioOptions(options)`, `firstChoice(options)`,
`listsNamesOnly(options)`, `splitAtMax(options, max?)` (throws on a `max` that is not a positive whole number). What a
chip's and a contained picture's pixels mark on their frame once loaded (ChipImage, ContainedImage) is `pictures.js`'s,
also for pictures these pieces draw.

## 9. Checks

- **Markup**: `tools/parity/dom.mjs <site path…>` loads each path from the oracle and from WordPress and compares the body as trees. Ignored: scripts, comments, the hidden boundary, `$ACTION…` inputs, the enquiry form's `token` value and `data-afd-form`, `src`/`srcset`/`sizes` of `<img>`, island marks and slots, a trailing slash and the origin in `href`/`action`. A 404's server HTML has an empty body (Next.js draws Not found in the browser from its payload): the oracle's side of a 404 is the page as the browser draws it. `%%ALT:<lang>%%` compares as the record's `head.alternates[<lang>]`; on a 404 the oracle's language links name the missing address and the theme's the language's home, a difference accepted by rule.
- **Picture**: `tools/parity/shots.mjs` screenshots both at 390, 768, 1280 and 1440 px and counts differing pixels.
- **Behaviour**: Playwright specs per script, each run against the oracle first (to prove the spec) and then against WordPress. The enquiry's specs send for real: an oracle with mail settings pointing at a test mail server (`tools/parity/enquiry-oracle.mjs`) and the test WordPress, whose mail is caught (`tools/wp/mu-mail.php`).
- **The enquiry's server**: `tools/wp/enquiry-test.mjs` sends every kind of request to the test WordPress and to the Node site's own handler with its content (`tools/wp/enquiry-node.mjs`) and compares the answers and the emails; `tools/wp/enquiry-rules-test.mjs` holds the PHP rules to the TypeScript.

## 10. Rules of this repository

- Commits are authored as OrfeasDelis, with no attribution or co-author lines. Small commits with plain messages.
- No secret, token or password in any file. The picture store's address is public.
- Generated files are never edited by hand; change the generator.
- PHP: WordPress coding conventions, every dynamic value escaped where it is printed (`esc_html`, `esc_attr`, `esc_url`, `wp_json_encode`), prefix `afoideli_`, text domain `afoideli`, no closing `?>`, works on PHP 8.0 to 8.4 and WordPress 6.4 or later. Fragments from the pack are the theme's own templates, built from the owner's repository: they are printed through `afoideli_render()` only.
