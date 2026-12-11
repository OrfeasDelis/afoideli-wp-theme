# tools/export: the exporter

Builds the site (`afoideli-web` at the commit of `site.lock.json`), crawls every page, and writes the **pack**
(`theme/afoideli/data/`) and the generated assets (`theme/afoideli/assets/css/site.css`, `fonts/`, `img/`, `media/`,
`js/gen/`); like the pack, they are not in git (the repository's `.gitignore`). `SPEC.md` sections 3, 4 and 5 are the contract; this file explains how the exporter meets it.

## Commands

| Command | Does | Needs |
| --- | --- | --- |
| `npm run site:prepare` | Copies the pristine clone (`AFD_SITE_SRC`, default `/home/claude/orfeasdelis/afoideli-web`) at the lock's commit into `.work/site` and `.work/oracle` (`git archive`; `node_modules` copied once; an empty `git init` so each copy is its own Git boundary, as the clone is, or Next.js takes this repository's lockfile as its workspace root). Refuses when the clone's HEAD is not the lock's commit. | the clone |
| `npm run site:instrument` | Re-extracts `.work/site` and wraps its client components (below) | |
| `npm run site:build` | `next build` in both copies with `MEDIA_BASE_URL` = the lock's `mediaBase`; skipped when a copy's sources are unchanged since its last good build (`--force`, `--only=site\|oracle`) | |
| `npm run crawl` | Serves `.work/site` on port 3201, crawls, stops it; processes every page into the crawl store (`--seeds=<json>` for a fixed list, `--process-only` to re-process the raw store without a server) | built site |
| `npm run assets` | `theme/afoideli/assets/*` and `.work/assets.json` | crawl store |
| `npm run gen` | Only `theme/afoideli/assets/js/gen/*` (`npm run gen -- sheet listing` for those entries alone), for work on a page family's scripts; adds what it writes to `.work/assets.json` | the oracle copy |
| `npm run pack` | `theme/afoideli/data/*` and `.work/pack-report.json`; fast, no server | crawl store, assets |
| `npm run export` | All of the above in order, with timings in `.work/export-timings.json`; `npm run export -- --sample` crawls only `sample-keys.json` in both languages | |
| `npm run export:verify` | `verify.mjs` and `verify-pack.php` (below) | pack, oracle build |

`node tools/export/serve.mjs site|oracle` serves one copy (3201 or 3202) until stopped, for looking at pages by hand.
Every server the exporter starts runs with the mail settings of `EXPORT_MAIL` (below, "Processing a page"). The
oracle's port is 3202, or `AFD_ORACLE_PORT` when another oracle holds it (`AFD_ORACLE_PORT=3206 npm run
export:verify`).

## Numbers at this commit (`241fcdc`, review stage)

| | |
| --- | --- |
| Pages | 1,280 per language, the same keys in both (1,279 reached by links, and `/search`); with `/__not-found` and `/__frame`, 1,282 records per language |
| Redirects | 62: the 26 of `content/site/redirects.json`, and 36 the crawl met (9 kitchen compositions × `/products/` and `/kitchens/` × 2 languages, each to its collection page's `#<slug>`) |
| Client components | 79 files, 64 exports wrapped, 44 names met on pages; kept: 6 shell names met (8 more listed, never met), 14 page names met (RangeExplorer, HeadGallery listed, never met) |
| Marks | FrameNav, EnquirySiteProvider (on `<main>`), Shortlist, SavedCount, Toast, FooterLanguages once per page; SaveToggle 9,444; FinishLinkProvider and SheetStage 2,074 each; SheetOptions 1,740 and 6 slots (sheets without options); LiveEnquiryForm 2,484; SectionNav 360 (every collection page); TileTabs 304; TileColours 154; FilterBar 38; SheetAxes 6; Home's three 2 each; the configurators 2 each. No two kept islands share an element. |
| `data/` | 19.81 MB: `pages-el.pack` 6.52 MB, `pages-en.pack` 5.58 MB, `frags.pack` 4.9 KB (6 fragments: per language 2 `pre`, 1 `post`), `search-cards-el.json` 1.70 MB (120 KB gzipped), `search-cards-en.json` 1.56 MB (108 KB gzipped), the enquiry's lookup data 3.69 MB (`enquiry-selections.php` 3.52 MB, `enquiry-pages.php` 0.08 MB, `enquiry.json` 2.4 KB), `search-*.json` 0.62 MB, page indexes 0.15 MB, the rest 0.07 MB |
| Search cards | 1,248 of 1,248 entries per language, from 2 results pages each |
| Page islands | page records 12.10 MB with page islands, 10.42 MB without (+1.68 MB, compressed) |
| Assets | `css` 0.14 MB, `fonts` 0.15 MB, `img` 3.20 MB, `media` 10.08 MB (9.4 MB of it one PDF, the Kronos journal the demo product `/products/dave-cabinet-highline` offers for download), `js/gen` 0.15 MB (the frame's three and one per page family) |
| Theme folder | 33.94 MB; `zip -9` 25.02 MB |
| Time | `npm run export -- --force`: 189 s on a quiet machine (prepare 2, instrument 1, both builds 34 with Turbopack's cache warm (40 and 47 s cold), crawl 136 including processing, assets 2, pack 13); 315 s while other builders' servers shared the 2 cores; `npm run export:verify` about 40 s, `--all` 2.5 to 6 min |

## Instrumentation (SPEC 4)

`instrument.mjs` parses each `.ts`/`.tsx` file of `app/`, `components/`, `lib/` and `i18n/` with the site copy's own
TypeScript, and in each file whose first statement is the `"use client"` directive wraps every exported binding with a
PascalCase name that holds a component: `export function Foo`, `export default function Foo`, `export const Foo =
<arrow or function>`, `export const Foo = memo(…)` / `forwardRef(…)`, and names listed in `export { Foo }` or
`export default Foo`. Only the declaration is renamed (`Foo` → `Foo$impl`) and loses its `export`; directly after that
statement comes `export const Foo = __afdIsland("Foo", Foo$impl);` (a local `const` plus the existing export list or
`export default` for the other forms), and the import of `__afdIsland` goes directly after the directive. Edits are
splices at the parser's positions, so the rest of each file is untouched.

Left as they are, by rule: hooks (`use…`), lower-case and ALL_CAPS names, types and interfaces, classes, consts that do
not hold a function or memo/forwardRef call (contexts, objects), re-exports from other files, a binding used at the
module's top level before its declaration (a function declaration's hoisting allowed that; the wrapper `const` would be
in its temporal dead zone), and every file under `app/` (Next.js route conventions: the three error boundaries, one of
which, `global-error.tsx`, draws `<html>`). At this commit: **79 client files, 64 exports wrapped, 3 left** (the three
`app/` error boundaries); no rule other than `app/` was needed, no name is exported by two files, and the instrumented
build passes `next build`'s TypeScript step. `.work/site/afd-instrumentation.json` lists every wrapped and left name.

`__afdIsland` (`runtime/afd-island.tsx`, copied to `lib/afd-island.tsx`) returns a component drawing
`<template data-afd-start=Name data-afd-props=JSON>`, the component, `<template data-afd-end=Name>`. The JSON drops
functions, `undefined`, symbols, React elements and other React objects (`$$typeof`), promises and the top-level
`children`; Dates become ISO strings, Maps objects, Sets and typed arrays arrays; a cycle is cut. memo and forwardRef
objects are wrapped too; anything else that is not a function is returned unchanged.

The wrapper adds a component level, so the ids `useId` makes (`_R_…_`) differ from the oracle's; the comparison
(`verify.mjs`) treats such ids as equal when they are used in the same pattern.

The exporter also adds one route to its copy, `/afd-export-not-found` (`runtime/not-found-page.tsx`), which renders the
site's own `not-found.tsx` (component and metadata) as a page. **A 404's server HTML has an empty body**: Next.js sends
the not-found tree only in its client payload and the browser draws it, so an address that does not exist gives the
exporter nothing to export. `/__not-found` is taken from that route (status 404 in the record); the crawl checks that a
missing address answers 404 with the same title, and `verify.mjs` compares the record with the oracle's 404 as Chromium
draws it.

## The crawl store (`.work/crawl/`)

- `raw/<lang>/<key file>.json.gz`: `{ sitePath, lang, key, status, headers, html }` as `next start` answered (headers:
  content-type, location, link, x-robots-tag, CSP, cache-control, etag, vary). `raw/search-<lang>.json`: the search list.
- `pages/<lang>/<key file>.json`: `{ key, lang, sitePath, status, head, css, fontPreloads, htmlClass, enquiryForms, used,
  pre, main, post }`, SPEC 3.1 rules 1 to 3 applied, island markers still in place.
- `redirects.json` (every internal 3xx: from, to with query and hash, status, referrer), `crawl-report.json` (pages,
  not found, other answers), `islands-report.json` (SPEC 4), `process-report.json` (problems; `<html class>` values).

Discovery is breadth-first from `/` and `/en` over `<a>`/`<area>` links (query and hash dropped), at most 6 requests in
flight, never into query variants. `/search` and `/en/search` are seeds too: no link leads to the results page (the
search fields and the search form reach it with a query). After the links, every record's page address
(`content/products|collections|brands|showrooms`, both languages) that no link reached is asked for, and the `/kitchens/`
address of every product whose `/products/` address redirected: a 3xx is a redirect the theme must know (the kitchen
compositions: no page links to them), a 200 would be a page no link reaches (stored, and reported), a 404 nothing.

**Each page is fetched twice and the second, warm answer is kept.** The body is the same either way, but the head's
image preloads are not: a server process's first answers for a language, while it computes its per-process data (the
frame's catalogue, the search document), preload more images (`/en` cold: 21, warm: 11). Warm answers are the same on
every request, and the same as the oracle's warm answers; `verify.mjs` fetches the oracle the same way.

## Processing a page (`lib/page.mjs`)

parse5 parses the page with source locations and **every change is a splice** into the text Node sent; nothing is
re-serialised. So the bytes no rule touches are exactly the oracle's: React's attribute spelling (`srcSet`,
`hrefLang`, `charSet`), `&quot;` in text, U+00A0 as a raw character, `/>` on void elements. (Measured on five oracle bodies: parse →
serialise with parse5 is never byte-identical. It lower-cases React's attribute names (`srcSet`, `hrefLang`,
`noValidate`, `encType`…), drops the `/` of void elements, writes U+00A0 as `&nbsp;` in text and attribute values,
and writes `&quot;` and `&#x27;` in text as raw characters: the same tree, other bytes.)

- Removed: comments, `<script>`, the body's first element when it is a `<div hidden>` holding no element, `nonce`
  attributes, `<input name="$ACTION…">`.
- The form that held `$ACTION` inputs (the enquiry form, `action="#enquiry"`) gets `data-afd-form="enquiry"`; its
  `token` input keeps its place with `value=""` (it was the Node server's per-request signature), and the same value
  is emptied in the form's island props (`LiveEnquiryForm`'s `live.token`).
- The form is the variant of a server that sends, the one the theme sends with: `live.sending` is true and the submit
  row has no caption (a server without mail settings writes `offNote` there, «Η αποστολή δεν έχει ρυθμιστεί σε αυτό
  το αντίγραφο του ιστότοπου: δεν αποστέλλεται τίποτα.»). The site draws it when `SMTP_HOST`, `ENQUIRY_FROM` and
  `ENQUIRY_TO` are in the environment of its `next start`, so every server the exporter and the checks start runs with
  `EXPORT_MAIL` (`lib/common.mjs`, `serverEnv()`): `SMTP_HOST=mail.invalid`, `ENQUIRY_FROM=sender@export.invalid`,
  `ENQUIRY_TO=owner@export.invalid`. No secret is needed to draw the form, nothing is sent while pages are only
  fetched, and the values reach no one (`.invalid` never resolves, RFC 2606). The builds never see them (`siteEnv()`
  is unchanged, so no build is made stale), and `verify.mjs` checks that none of them is in the pack (f). An oracle
  started by hand without them (`next start` with no mail settings) draws the other variant, and the pack no longer
  matches it.
- `href` of `<a>`/`<area>` and `action` of `<form>` starting with `/` (not `//`, not `/_next/`): `%%URL:<path>%%` +
  `?query` + `#hash`, re-escaped as React escapes. A language switch outside `<main>` (an `<a hreflang="<lang>">`)
  to this page in that language (its target is the record's `head.alternates[<lang>]`) is `%%ALT:<lang>%%`: the
  footer's language links (FooterLanguages), on every page, also on `/__frame` and on `/__not-found` (which names no
  alternates; the footer's links are switches by definition). A FooterLanguages link to another address would be
  reported (none). A path that names a file (`.pdf`, pictures…) or `/_next/…` is
  treated as a file instead (below). Bare `#hash`, `mailto:`, `tel:`, other sites: untouched.
- `<img src>`: the optimizer's `url` parameter, or the address itself, becomes `%%MEDIA%%/media/…` (picture store),
  `%%THEME%%/assets/media/<file>` (`/_next/static/media/`) or `%%THEME%%/assets/img/<path>` (`public/`). `srcset` and
  `sizes` are removed; every other attribute stays. `url(…)` in `style` attributes the same (none at this commit).
- Any other attribute whose value starts with the picture store's address (`mediaBase`) becomes `%%MEDIA%%…`: the
  colour-chart links of the tile layout (`<a class="fb-tile-figure__link" href=…>`), `data-*` values. Island props
  (`data-afd-props`, JSON) keep the site's own forms.
  `<source>`, `<picture>`, `<video>`, `<iframe>` and build addresses in other attributes are reported as problems (none).
- `head`: title, description, canonical and alternates as site paths, `og:*` properties and `twitter:*` names in `og`
  (none at this commit), image preloads (`href`, or the first `imageSrcSet` candidate, rewritten like pictures). Not
  carried: robots (the theme derives it from the stage), viewport, charset, `next-size-adjust`.
- `pre` / `main` / `post`: split at the one top-level `<main>`.

## Islands (`islands.config.json`)

`pack.mjs` turns marker pairs of listed names into `data-afd`/`data-afd-i` or slots (SPEC 4) and removes all other
markers. The choice, from `.work/crawl/islands-report.json` (a sample is committed as `islands-report.sample.json`):

| Name | List | Why |
| --- | --- | --- |
| FrameNav | shell | The menu's data (`menu`) and the search's addresses (`search.index`, `search.results`), `homeHref`, `listId`: everything the header and the menu panel need. Its mark is on `<header>` (its first element). |
| EnquirySiteProvider | shell | What every enquiry form takes from the site: showrooms' phones, email, consent line, Privacy link. Its first element is `<main>`, so `<main>` carries its mark. |
| Shortlist, SavedCount, Toast, FooterLanguages | shell | The saved-list drawer, its count, the toast region, the language links: props the same on every page (`{}` for the last three). |
| MobileNav, SearchDrawer, SearchPanel, SearchButton, ShortlistButton, MenuButton, HeaderPanels, ProductsPanel | shell | Frame components of `components/ui` that only the gallery (`/ds-preview`) draws; listed so that they are kept if a page ever draws them. Not met at this commit. |
| Hero, BrandLine, HomeBrowse | page | Home's opener (its worlds and photographs change by themselves and by its links), the line of brands, the by-type/by-space tiles. |
| SectionNav | page | The page index under a collection page's head (`components/templates/detail`), on every collection page. Its props (each section's id and label) are in its markup too; it is listed so that every collection page's record names an island of `collection.js` (`scripts.json`), which marks the section in view and drives the page's other parts. |
| TileColours, TileTabs, RangeExplorer | page | The tile layout's colours band and tabs, and the range explorer. |
| HeadGallery, SheetStage, FinishLinkProvider, SheetOptions, SheetAxes | page | Galleries and the product sheet: pictures, finishes, the finish-to-photograph links. `Gallery` itself is not listed: `SheetStage` and `HeadGallery` draw it at their top with the same pictures, and two marks cannot share one element. |
| FilterBar | page | Facets and every item's values: the listings' filters (up to 160 KB on the largest listing). `GroupedGrids`/`GroupNav` hold the same items again and are not listed. |
| ItacaConfigurator, OctoXConfigurator | page | The two configurators' data. Their parts (Steps, OptionList, SwatchGroup, Summary, Documents, SelectionBar) only redraw it. |
| LiveEnquiryForm | page | The form's settings (request types, item carried, sending or not). `EnquiryForm`, which it draws at its top with the same props, is not listed. |
| SaveToggle | page | The item a «+» saves (`id, kind, name, brand, href, image`), which the saved list stores. |

Not listed (their output is complete in the markup, or a parent's props hold their data): Header and MenuPanel (props
that change by page: `variant`, `currentHref`; FrameNav holds their data; the closed MenuPanel renders nothing and
React draws it, when opened, directly after the `<header>` marked FrameNav), Breadcrumb, PhotoRow, ChartRow and the
StepButtons they draw, TechDisclosure (its table is in the markup, hidden), ContainedImage, ChipImage, TrimProbe,
FinishRest, the providers SaveMarkProvider and ErrorContactProvider.

**Addresses inside props are the site's own**, never tokens: site paths (`/collections/…`), the picture store's pictures
as absolute addresses (`https://<mediaBase>/media/…`, as the site writes them with `MEDIA_BASE_URL` set, and as the
saved list stores and validates them), `public/` files as `/floor-bath/…`, `/brands/…`, and build files as
`/_next/static/media/<file>`, which is `assets/media/<file>` in the theme (the exporter copies every such file a kept
island names). `AFD.media()` needs all four forms. `FrameNav.search.index` is the Node site's `/search/index/<version>`:
in WordPress the same document is `data/search-<lang>.json`.

## The pack (`pack.mjs`)

- `pages-<lang>.pack` + `.idx.php`, keys sorted; `frags.pack` + `frags.idx.php` (each fragment's record is its HTML
  as a JSON string, id = first 16 hex of the SHA-1 of the HTML).
- `/__frame` from `/credits`: its `pre` and `post`, `main` = its opening `<main …>` tag, `head` with only the preloads
  the frame itself uses, `islands` empty. `/__not-found`: the route above, `status: 404`, no canonical.
- `shell-<lang>.json`: each shell name's props on the first page met; `.work/pack-report.json` lists every page whose
  props differ (none at this commit).
- `search-cards-<lang>.json`: for `search-page.js`, the card the results page draws for every entry of the search list
  (`{ format: 1, version, lang, cards: { "<entry href>": { kind, html, item? } } }`). The crawl asks the instrumented
  server's `/search?q=` for queries that together find every entry (a greedy cover over single characters with the
  site's own matcher: `α` and `a` in Greek, `i` and `ο` in English) and stores the answers raw; processing cuts each
  `<main>` (pack form) into the brand directory's cells and the collections' and products' `<article>`s, pairs them with
  the matcher's entries in its order (each card's own link checked against its entry's address), takes `item` from the
  card's `SaveToggle` marker, then drops the markers. `html` is in pack form (`%%URL%%`, `%%MEDIA%%`, `%%THEME%%`:
  `search-page.js` replaces exactly those three); `item` keeps the site's forms, as island props do (`search-page.js`
  hands it to the saved list). The two parts the script sets by a card's place (a brand cell's «01 / 20», a collection
  card's `loading`) are as the first results page drew them.
- `messages-<lang>.json`: the site's `messages/<lang>.json`, as is. `search-<lang>.json`: the search list exactly as
  `/search/index/<version>` answers it. `redirects.json`: `content/site/redirects.json`, then every internal redirect the
  crawl met (targets keep `?query` and `#hash`).
- `manifest.json`: SPEC 3, without the repository's name (anyone can read it once the theme is installed; `site`
  holds `commit` and `stage`); `css[].file` and `fonts[]` are paths inside the theme (`assets/css/site.css`,
  `assets/fonts/<file>`); `counts` are the index entries per language, the two special keys included.

### The enquiry's lookup data (`lib/enquiry-data.mjs`)

On the Node site the enquiry action writes the owner's email only from what content answers (`EnquirySite`,
`lib/mail/enquiry.ts`, step 5): the page the form stands on and each attached item are looked up by their address
(`sitePage`, `components/pages/enquiry-pages.ts`), never named by words the request carries. The theme has no content
layer, so the pack step asks the site's own code every question the theme's endpoint can be asked, once, and writes
the answers. The code is compiled from the unmodified copy (`.work/oracle`) with esbuild for Node (`server-only`
stubbed) and run in a process of its own whose working folder is that copy, with the builds' environment.

- `enquiry-pages.php`, `enquiry-selections.php`: `<?php return [ '<address>' => [label|null(, key)], … ];`, loaded
  with `include` (opcache keeps the arrays compiled), only by an enquiry. Every address `sitePage` answers, by its Greek
  form with its query's keys in name order (the site reads a query in any order): the record's Greek words (`null` for
  a page of the site's own), and, where it differs from the key, the address the site writes for it. The first file
  holds the addresses without a query (every record's page of `content/`, brands, collections, products and showrooms,
  that the stage serves: 1,247; and the 5 pages it serves without a record, Home, the three indexes and Contact); the
  second the selections: every colour and surface of every collection that its range band names exactly (1,282), every
  selection the Octo X configurator names exactly (186: every function, group, model and finish of its data), and every
  query Itaca's exact reader takes (7,698: found key by key in its own order, each kept only when `exactItaca` takes the
  whole query; 200,000 random queries over every value its data holds check that none was missed). English addresses
  are not written: the process checks that each English address answers the same words and key at the English form of
  the address, and that each selection's query read in reverse order answers the same; any other answer stops the pack.
  0.08 MB and 3.52 MB at this commit, 0.12 MB of the zip.
- `enquiry.json` (2.4 KB): `{ format: 1, version, sender, consent: {el, en}, showrooms: {id: Greek name}, categories:
  {el: {id: label}, en: {id: label}}, mail: { words, date: { parts, months } } }`: the email's sender name and own words
  (`MAIL_WORDS`), the consent sentence of each language as the visitor read it, the showrooms the form offers and the
  categories a request may be about (Contact's `?category=`, the scripts read the labels of the page's language), and
  the date as the email writes it: its parts in order and the months' names, read from the same `Intl` format
  (`el-GR`, long date, short time, 24 hours, Europe/Athens).

`verify.mjs` (f) reads the three files with PHP and compares them with a fresh run of the site's code.

**The footer's language links** are `%%ALT:el%%` and `%%ALT:en%%`, so `pre` and `post` are the same on every page of a
language: 6 fragments in all (per language, Home's `pre` with the header over the photograph, every other page's `pre`,
and one `post`). The theme resolves them per request (SPEC 3.1).

## Generated assets (`assets.mjs`, SPEC 5)

- `assets/css/site.css`: every page links the same three stylesheets, so one file, in their order; `url(../media/<font>)`
  becomes `../fonts/<font>`, other build media stay `../media/<file>`. The sheets are checked byte-identical between the
  instrumented build and the oracle.
- `assets/fonts/`: the five Manrope files (300 to 700), all five preloaded by the site (its `Link` header).
- `assets/img/`: the picture files of the `public/` folders pages use: `brands`, `categories`, `floor-bath`, `showrooms`.
- `assets/media/`: the `/_next/static/media/` files pages, sheets or kept islands' props name.
- `assets/js/gen/`: below.

The theme's own files live beside these (`assets/css/wp-content.css`, `assets/css/admin-bar.css`, the hand-written
`assets/js/*.js`). `assets.mjs` lists every file it writes in `.work/assets.json` (`generated`), never overwrites a file
that list does not name (unless the file already holds exactly what it would write; otherwise it stops and says so),
and removes only files of its previous list that it no longer makes.

### `assets/js/gen/` (window.AFD.lib)

One script per entry of `tools/export/gen-entries/` (`export default { name, file, doc, source }`: the member of
`window.AFD.lib`, the script's file name, a line of what it holds, and the entry module, which re-exports from the
site's own files by their import paths). A page family adds its own entry file and edits no other.

Classic scripts (IIFE, ES2020), compiled by esbuild from the unmodified copy, each setting one frozen object on
`window.AFD.lib` (creating `window.AFD` and `.lib` only when absent). `MEDIA_BASE_URL` is the lock's `mediaBase`, as the
site's own browser code has it. Load order does not matter; none depends on another.

**`search.js` → `AFD.lib.search`** (`lib/search/*`, `components/shell/SearchPicks/search-picks.ts`, `search-loader.ts`)

| Export | Signature |
| --- | --- |
| `loadSearchDocument(href)` | `(href: string) => Promise<SearchDocument>`: fetches once per address (`Accept: application/json`, same-origin credentials), validates with `parseSearchDocument`, rejects on failure (forgotten, so the next call retries) |
| `loadedSearchDocument(href)` | `(href: string) => SearchDocument \| null` |
| `parseSearchDocument(value)` | `(value: unknown) => SearchDocument \| null`; a document is `{ version, entries: [{ kind, name, meta, href, extra?, image? … }], synonyms … }` as `data/search-<lang>.json` holds it |
| `prepareSearch(doc)` | `(document: SearchDocument) => PreparedSearch` (do once per document) |
| `findPicks(prepared, query)` | `(prepared, query: string) => SearchAnswer`: the fields' answer (`MAX_PICKS` entries and the total) |
| `searchAnswer(prepared, query, limit)` | `(prepared, query: string, limit: number) => SearchAnswer` |
| `findAll(prepared, query)` | `(prepared, query: string) => SearchEntry[]`: every match, as the results page lists them |
| `isAsking(query)` | `(query: string) => boolean`: at least `MIN_QUERY_LENGTH` (2) characters after trimming |
| `pickOptions(state, query, results)` | `(state: { status: "idle"\|"loading"\|"failed", answer: null } \| { status: "ready", answer }, query, results: string) => PickOption[]`: the list's options (`{kind:"pick", entry}` and the final `{kind:"all", href, total}`) |
| `optionHref(option)` | `(option: PickOption) => string` |
| `enterHref(options, active, query, results)` | `(options, active: number, query: string, results: string) => string \| null`: where Enter leads |
| `nextActive(active, key, count)` | `(active: number, key: "ArrowDown"\|"ArrowUp", count: number) => number` |
| `pickLine(kindLabel, entry)` | `(kind: string, entry: { kind, meta }) => string`: an option's second line |
| `resultsAddress(results, query)` | `(results: string, query: string) => string`: the results page's address with `?q=` |
| `foldText(text)`, `queryTokens(query)`, `typedWords(query)` | the matcher's text folding and tokenising |
| `MIN_QUERY_LENGTH` (2), `MAX_PICKS` (8), `SEARCH_KINDS` (`["brand","collection","product"]`) | constants |

**`saved-list.js` → `AFD.lib.savedList`** (`components/ui/behaviour/saved-list.ts`, `lib/security/images.ts`)

| Export | Signature |
| --- | --- |
| `savedList` | the page's one store, as every save toggle, the header count, the drawer and the enquiry form share it |
| `createSavedListStore(getStorage?)` | `(getStorage?: () => Pick<Storage,"getItem"\|"setItem"> \| null) => SavedListStore` |
| store methods | `subscribe(listener): () => void` (also follows other tabs), `getSnapshot(): SavedItem[]`, `load()` (reads storage once), `add(item)`, `remove(id)`, `toggle(item): boolean` (saved afterwards?), `has(id): boolean` |
| `SAVED_LIST_KEY` | `"afoideli:saved-list:v1"` (localStorage key, shared with the Node site) |
| `isOptimizableImageAddress(address, base?)`, `isOptimizableImagePath(path)`, `IMAGE_FOLDERS` | the check a stored item's `image` must pass (a file of `/media/`, `/categories/`, `/showrooms/`, `/floor-bath/`, `/brands/`, `/_next/static/media/`, or of the picture store's `/media/`) |

A `SavedItem` is `{ id, kind: "collection"|"selection"|"model"|"programme", name, brand, image?, sel?, href }`
(`SaveToggle`'s `item` prop); `href` must be a site path.

**`enquiry.js` → `AFD.lib.enquiry`** (`lib/mail/rules.ts`, `components/ui/EnquiryForm/live-checks.ts`, `form-state.ts`,
`saved-items.ts`, `types.ts`, `form-result.ts`, `lib/mail/result.ts`, `components/ui/Icon/paths.ts`)

| Export | Signature |
| --- | --- |
| `liveProblems(form)` | `(form: HTMLFormElement) => { field, problem }[]`: no request type, each text field's rule, the consent box |
| `controlProblem(field, control)` | `(field: EnquiryField, control: HTMLInputElement \| HTMLTextAreaElement) => Problem \| null` |
| `problemMessages(problems, words)` | `(problems, words: (field, problem) => string) => Record<field, string>`: each field's first problem's message; `words` is the site's `useProblemWords` (messages `tpl.enquiryForm.*`, `site.enquiry.*`), which the scripts write with `AFD.t` |
| `controlPart(field)` | `(field) => string`: the id part of the control an error links to (`showroom` → `room`) |
| `textProblem(field, value)`, `isEmailAddress(value)`, `hasUnsendableCharacter(value, multiline)`, `isRequired(field)`, `isSitePath(value)`, `isItemPath(value)` | the rules the server applies again |
| `initialEnquiryFormState(init)`, `reduceEnquiryForm(state, action)` | the form's state (`{ type, context, emptied, detached, leftOut, showroom, fields, summary, summaryShown, busy }`) and how each action changes it (`type`, `open`, `showroom`, `remove`, `prefill`, `check`, `submit-failed`, `submit-started`, `send-finished`, `saved`, `reset`): the reducer `useLiveEnquiryForm` runs |
| `fieldState(state, field)`, `describedBy(base, errorId, field)` | a field's state (`{ checked, invalid, message }`), and the ids its `aria-describedby` names (`string \| undefined`) |
| `savedContextItem(item)`, `savedLabel(item)` | a saved-list item as Contact attaches it (`{ id, label, kind: "saved", href }`, or null for one the server would refuse), and its chip's words |
| `ENQUIRY_TYPE_MESSAGES`, `isEnquiryType(value)` | each request type's message keys, and whether a value is a type |
| `IDLE`, `NOT_SENT`, `CHANGED` | the answers the form starts with, gives when the server cannot be reached, and when the server no longer knows the form |
| `ICON_SHAPES` | the site's icons' shapes (the notices' and the chips' icons) |
| `ENQUIRY_FIELDS`, `TEXT_FIELDS`, `FIELD_LIMITS`, `ENQUIRY_TYPES`, `ENQUIRY_ROLES`, `ANY_SHOWROOM`, `CARRIED`, `ITEM_KINDS`, `ATTACHMENT_LIMITS`, `MIN_FILL_MS` | constants |

`Problem` is `"required" | "email" | "long" | "characters" | "choice" | "consent"`. The compile stubs `next-intl` and
`next/navigation` (what the form's modules import for React, never called by these exports).

## Verification (`npm run export:verify`)

- **a)** For the 47 keys of `sample-keys.json` and `/__not-found`, in both languages (`--all`: every key): the record's
  status and head against the oracle's warm answer, and the body rebuilt from the pack (`pre` + `main` + `post`, tokens
  resolved back to the site's addresses) against the oracle's body, as trees: same elements in the same order, same
  attributes and values, same text. Ignored, as SPEC 9 says: scripts, comments, the hidden boundary, `$ACTION…`
  inputs, the enquiry form's `token` value and `data-afd-form`, `srcset`/`sizes`, island marks and slots, a trailing
  slash and the origin in `href`/`action`; `style` values are compared declaration by declaration (the browser
  re-serialises them). React's ids (`_R_…_`, `_r_…_` in the browser) are equal when they map one to one through the
  page. Stricter than SPEC 9: `<img src>` is compared, the pack's address mapped back to the optimizer's original.
  `%%ALT:<lang>%%` resolves to the record's `head.alternates[<lang>]`. `/__not-found` is compared with the oracle's 404
  as Chromium draws it, and its head without preloads (a 404's server head has none: its body is drawn in the browser);
  there the oracle's language links name the missing address and the pack's are `%%ALT%%` (the theme prints the
  language's home): those 2 links per language are accepted by rule (SPEC 9) and listed in the report. Before it trusts a zero, the comparator is run on six planted
  differences (a class, a text, a removed element, an added attribute, a changed link, a swapped id) on two pages, and
  must report all twelve. **The search's cards:** for the 31 queries per language of `search-queries.json` (the scripts'
  behaviour checks' fifteen, fourteen more, and the two that find every entry), every result the oracle's
  `/search?q=` shows must have a card in `search-cards-<lang>.json` whose `html` equals the oracle's card as a tree
  (the brand number and a collection card's `loading`, which the script sets, aside) and whose `item` equals the save
  toggle's item in the oracle page's client payload.
- The enquiry form's `live.token` is empty in every `LiveEnquiryForm`'s props.
- **b)** `verify-pack.php`: requires each index, reads every record (fseek, fread, gzinflate, json_decode) and every
  fragment, checks `key`/`lang`, the fields, that `pre`/`post` name a fragment, the special keys, and the counts against
  the manifest; `verify.mjs` also checks each file's size against the manifest.
- **c)** Every `%%URL:` target in records and fragments is a key of its language, a redirect source, or listed with its
  reason (none at this commit). Every `%%ALT:<lang>%%` in a record's frame leads, through its `head.alternates`, to a
  key of that language (`/__frame` and `/__not-found` name none: the theme prints the language's home).
- **d)** Every `%%MEDIA%%` address is under `/media/` and in the site's `generated/media-manifest.json`; no record or
  fragment names the picture store's address outside a token; every `%%THEME%%/…` file exists in `theme/afoideli/`.
- **e)** Export wall time (`.work/export-timings.json`), data file sizes, the theme folder's total and its `zip -9` size.
- **f)** The enquiry form: every `LiveEnquiryForm` of every record is the sending one (`live.sending` true, and no
  `offNote` caption in any record, in either language); no value of `EXPORT_MAIL` (the three values and the domains of
  the two addresses) is in any record or fragment (inflated) or any other file of `data/` and `assets/`; and the
  lookup data, read with PHP, equals what the site's own code answers when the check runs (every address, its words and
  key; `enquiry.json`'s members).

`.work/verify-report.json` holds every detail.
