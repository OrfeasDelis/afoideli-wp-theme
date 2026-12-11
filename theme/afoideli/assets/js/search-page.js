/*
 * Afoi Deli theme: search-page.js, loaded on the search page (the pack's /search, stored without a query). With ?q= in
 * the address it draws the results into the page as the Node site draws /search?q=… on the server
 * (components/pages/SearchResultsView.tsx, search-results.ts): the query read as the site reads it (the first q,
 * trimmed, at most 100 characters), every match of the site's own matcher over the language's search document, the
 * count and the query as the hero's kicker, the field holding the query, then a section per kind in the document's order
 * (brands as the brand directory's cells, collections, products), each group's first eight and the rest behind
 * «Εμφάνιση όλων (n)», or the words that say nothing was found. Each card is the one the results page draws, from the
 * pack's data/search-cards-<lang>.json; a match without one gets the card the site gives a match no listing draws.
 * Classic script, defer, after core.js; nothing throws when an element or a file is missing.
 */
(() => {
  "use strict";

  const w = window;
  const d = document;
  const AFD = w.AFD;
  if (AFD === undefined || AFD.ui === undefined || AFD.searchPage !== undefined) return;
  AFD.searchPage = { started: true };

  /** The longest query the page reads (search-results.ts, MAX_QUERY_LENGTH). */
  const MAX_QUERY_LENGTH = 100;
  /** A group's first cards, before «Εμφάνιση όλων» (ShowAllRest, GROUP_FIRST). */
  const GROUP_FIRST = 8;
  /** The collection cards that load their picture at once. */
  const EAGER = 3;

  const { h, icon, go } = AFD.ui;
  const LANG = AFD.config.lang;
  const VERSION = AFD.config.version ? `?v=${encodeURIComponent(AFD.config.version)}` : "";
  const DATA = String(AFD.config.data || `${AFD.config.theme}/data`).replace(/\/+$/u, "");

  /** The page's query: the first q, trimmed, cut to MAX_QUERY_LENGTH characters, trimmed again (readQuery). */
  function readQuery() {
    const first = new URLSearchParams(w.location.search).get("q");
    return Array.from((first ?? "").trim()).slice(0, MAX_QUERY_LENGTH).join("").trim();
  }

  /** Text as the browser reads it from the server's HTML: no NUL, line breaks as \n. */
  const asParsed = (text) => String(text).replace(/\r\n?/gu, "\n").replace(/\0/gu, "");

  const countLabel = (value, unit) => `${value} ${value === 1 ? AFD.t(`site.units.${unit}.one`) : AFD.t(`site.units.${unit}.other`)}`;

  function loadCards() {
    return fetch(`${DATA}/search-cards-${LANG}.json${VERSION}`, { credentials: "same-origin", headers: { Accept: "application/json" } })
      .then((response) => (response.ok ? response.json() : null))
      .then((value) => (value !== null && typeof value === "object" && value.cards !== null && typeof value.cards === "object" ? value.cards : {}))
      .catch(() => ({}));
  }

  /** A card's markup from the pack: its tokens replaced, parsed, its element returned. */
  function cardFromPack(markup) {
    const escape = (text) => text.replace(/&/gu, "&amp;").replace(/"/gu, "&quot;");
    const html = String(markup)
      .replace(/%%URL:(.*?)%%/gu, (_, sitePath) => escape(AFD.url(sitePath)))
      .split("%%THEME%%")
      .join(escape(String(AFD.config.theme || "").replace(/\/+$/u, "")))
      .split("%%MEDIA%%")
      .join(escape(String(AFD.config.media || "").replace(/\/+$/u, "")));
    const parsed = new DOMParser().parseFromString(`<!DOCTYPE html><body>${html}`, "text/html");
    const element = parsed.body.firstElementChild;
    return element === null ? null : d.adoptNode(element);
  }

  /** The card the site gives a match no listing draws: a model card of its name and line (fallbackCard). */
  function fallbackCard(entry) {
    const pending = AFD.t("ds.imagePending");
    const toggle = h(
      "button",
      { type: "button", class: "ad-savebtn site-savebtn", "aria-pressed": "false", "aria-label": `${AFD.t("ds.save")}: ${entry.name}` },
      icon("plus"),
    );
    AFD.saved.toggle(toggle, { item: { id: entry.href, kind: "model", name: entry.name, brand: "", href: entry.href } });
    return h(
      "article",
      { class: "ad-card ad-card--model" },
      h(
        "div",
        { class: "ad-card__media" },
        h("div", { class: "ad-media ad-media--1x1 ad-media--contain ad-media--empty", role: "img", "aria-label": pending }, h("span", { class: "ad-media__msg" }, icon("image", "ad-icon--sm"), pending)),
        toggle,
      ),
      h("div", { class: "ad-card__body" }, h("p", { class: "ad-card__brand" }), h("h3", { class: "ad-card__name" }, h("a", { href: AFD.url(entry.href) }, entry.name)), h("p", { class: "ad-card__type" }, entry.meta)),
    );
  }

  /** A collection's or a product's card: the pack's, with its save toggle, else the fallback. */
  function card(entry, data, eager) {
    const element = data && data.kind !== "brand" ? cardFromPack(data.html) : null;
    if (element === null) return fallbackCard(entry);
    if (eager !== undefined) {
      const image = element.querySelector(":scope > .ad-card__media > .ad-media > img");
      if (image !== null) image.setAttribute("loading", eager ? "eager" : "lazy");
    }
    const toggle = element.querySelector("button.ad-savebtn");
    if (toggle !== null && data.item) AFD.saved.toggle(toggle, { item: data.item });
    return element;
  }

  /** A brand directory's cell: the pack's with its number, else the cell of the name alone. */
  function brandCell(entry, data, index, total) {
    const number = `${String(index + 1).padStart(2, "0")} / ${String(total).padStart(2, "0")}`;
    const element = data && data.kind === "brand" ? cardFromPack(data.html) : null;
    if (element !== null) {
      const span = element.querySelector(".brand-card-meta > span");
      if (span !== null) span.textContent = number;
      return element;
    }
    return h(
      "a",
      { class: "brand-card fb-brand-card", href: AFD.url(entry.href) },
      h(
        "div",
        { class: "brand-card-copy" },
        h("div", { class: "brand-card-meta" }, h("span", {}, number), h("span")),
        h("h2", {}, entry.name),
        h("span", { class: "brand-card-link" }, AFD.t("site.common.viewPage"), " ", h("b", {}, go())),
      ),
    );
  }

  /** A section's heading (SectionHeading): the count over the h2. */
  const heading = (id, kicker, title) => h("div", { class: "compact-heading fb-section-heading" }, h("div", {}, h("p", { class: "kicker" }, kicker), h("h2", { id }, title)));

  /** A group's cards: the first eight in a grid, the rest in a second grid behind «Εμφάνιση όλων (n)» (Grid). */
  function grid(cards, kind) {
    const parts = [h("div", { class: `ad-grid ad-grid--${kind}` }, cards.slice(0, GROUP_FIRST))];
    if (cards.length > GROUP_FIRST) {
      parts.push(
        h(
          "details",
          { class: "fb-rest" },
          h("summary", { class: "ad-btn ad-btn--ghost fb-rest__summary" }, AFD.t("tpl.swatchGroup.showAll", { count: String(cards.length) })),
          h("div", { class: `ad-grid ad-grid--${kind}` }, cards.slice(GROUP_FIRST)),
        ),
      );
    }
    return parts;
  }

  function render(main, query, matches, cards) {
    const total = matches.length;
    const of = (kind) => matches.filter((entry) => entry.kind === kind);
    const brands = of("brand");
    const collections = of("collection");
    const products = of("product");

    // The hero: the count and the query as the kicker, over the page's h1; the field holds the query.
    const title = main.querySelector(".fb-page-hero h1");
    if (title !== null && title.parentElement !== null && title.parentElement.querySelector(":scope > p.kicker") === null) {
      title.before(h("p", { class: "kicker" }, asParsed(AFD.t("site.searchPage.kicker", { count: total, query }))));
    }
    const field = d.getElementById("search-page-query");
    if (field instanceof HTMLInputElement) field.defaultValue = query;

    const sections = [];
    if (total === 0) {
      const contact = AFD.t("tpl.searchPanel.noResultsHelp", { link: (chunks) => h("a", { class: "ad-link", href: AFD.url(LANG === "en" ? "/en/contact" : "/contact") }, chunks) });
      sections.push(h("section", { class: "shell fb-brand-section" }, h("p", {}, asParsed(AFD.t("tpl.searchPanel.noResults", { query }))), h("p", {}, contact)));
    }
    if (brands.length > 0) {
      sections.push(h("div", { class: "shell fb-brand-section" }, heading("search-brands", countLabel(brands.length, "brands"), AFD.t("site.common.brands"))));
      sections.push(
        h(
          "section",
          { class: "shell brand-directory fb-brand-directory", "aria-label": AFD.t("site.common.brands") },
          brands.map((entry, index) => brandCell(entry, cards[entry.href], index, brands.length)),
        ),
      );
    }
    if (collections.length > 0) {
      sections.push(
        h(
          "section",
          { class: "shell fb-brand-section", "aria-labelledby": "search-collections" },
          heading("search-collections", countLabel(collections.length, "collections"), AFD.t("site.common.collections")),
          grid(
            collections.map((entry, index) => card(entry, cards[entry.href], index < EAGER)),
            "collections",
          ),
        ),
      );
    }
    if (products.length > 0) {
      sections.push(
        h(
          "section",
          { class: "shell fb-brand-section", "aria-labelledby": "search-products" },
          heading("search-products", countLabel(products.length, "products"), AFD.t("site.common.products")),
          grid(
            products.map((entry) => card(entry, cards[entry.href])),
            "models",
          ),
        ),
      );
    }
    main.append(...sections);
  }

  function start() {
    const query = readQuery();
    const main = d.querySelector("main");
    const lib = AFD.lib.search;
    if (query === "" || main === null || !lib) {
      AFD.searchPage.ready = true;
      return;
    }
    const documentHref = `${DATA}/search-${LANG}.json${VERSION}`;
    Promise.all([AFD.messages(), lib.loadSearchDocument(documentHref), loadCards()]).then(
      ([, document, cards]) => {
        const matches = lib.findAll(lib.prepareSearch(document), query);
        render(main, query, matches, cards);
        AFD.searchPage.ready = true;
      },
      () => {
        AFD.searchPage.ready = true;
      },
    );
  }

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
