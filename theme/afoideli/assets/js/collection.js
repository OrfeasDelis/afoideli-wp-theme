/*
 * Afoi Deli theme: collection.js, loaded on the collection pages (/collections/<slug>: records holding SectionNav,
 * TileTabs or TileColours). What React gives those pages (components/templates/collection, components/templates/detail):
 * the page index's mark on the section in view (detail/SectionNav.tsx); the range band's tabs (tile/TileTabs.tsx); the
 * row of photographs, a row or a grid at the visitor's choice, with its two step buttons (shared/PhotoRow.tsx,
 * shared/row-scroll.tsx); the row of colour charts (fittings/ChartRow.tsx); the fittings head's finishes past the first
 * ones, behind «Εμφάνιση όλων (n)» (fittings/FinishRest.tsx). The rules are the site's own, compiled
 * (AFD.lib.collection: tabKeyTarget, rowEdges, the icons' shapes). The products' «Εμφάνιση όλων» (shared/ShowAllRest.tsx)
 * is a native <details> and needs nothing. Classic script, defer, after core.js; nothing throws when an element, its
 * words or the rules are missing.
 */
(() => {
  "use strict";

  const w = window;
  const d = document;
  const AFD = w.AFD;
  if (AFD === undefined || AFD.ui === undefined || AFD.collection !== undefined) return;
  AFD.collection = { started: true };

  const { h, setFlag, setAttr } = AFD.ui;
  const lib = AFD.lib && AFD.lib.collection ? AFD.lib.collection : null;

  // ------------------------------------------------------------------------------------------------------------------
  // The page index (detail/SectionNav.tsx): jump links under the head; the section that crosses a band of the window
  // (the observer's root margin) is the link marked aria-current, the first one until one does.

  const IN_VIEW = "-40% 0px -55% 0px";

  function initSectionNav(nav) {
    const links = Array.from(nav.querySelectorAll(":scope > a[href^='#']"));
    const ids = links.map((link) => link.getAttribute("href").slice(1));
    if (ids.length === 0) return;
    let current = ids[0];
    const elements = ids.flatMap((id) => {
      const element = d.getElementById(id);
      return element === null ? [] : [element];
    });
    if (elements.length === 0 || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        let next = current;
        for (const entry of entries) if (entry.isIntersecting) next = entry.target.id;
        if (next === current) return;
        current = next;
        links.forEach((link, index) => setAttr(link, "aria-current", ids[index] === current ? "true" : null));
      },
      { rootMargin: IN_VIEW },
    );
    for (const element of elements) observer.observe(element);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // The range band's tabs (tile/TileTabs.tsx): the WAI-ARIA tabs pattern. One tab stop, on the chosen tab; a click
  // chooses; the arrow keys move and choose, wrapping, and Home and End go to the ends (tabKeyTarget, counted from the
  // chosen tab); with Alt, Ctrl or Meta they are the browser's. The chosen tab's panel shows, the others are hidden. A
  // band with one panel has no tabs (nothing to do).

  function initTabs(root) {
    const list = root.querySelector(':scope > [role="tablist"]');
    if (list === null || lib === null || typeof lib.tabKeyTarget !== "function") return;
    const tabs = Array.from(list.querySelectorAll(':scope > [role="tab"]'));
    if (tabs.length < 2) return;
    const panels = tabs.map((tab) => d.getElementById(tab.getAttribute("aria-controls") || ""));
    let chosen = 0;
    function choose(index) {
      chosen = index;
      tabs.forEach((tab, position) => {
        setFlag(tab, "aria-selected", position === chosen);
        setAttr(tab, "tabindex", position === chosen ? "0" : "-1");
      });
      panels.forEach((panel, position) => {
        if (panel !== null) panel.hidden = position !== chosen;
      });
    }
    tabs.forEach((tab, index) => tab.addEventListener("click", () => choose(index)));
    list.addEventListener("keydown", (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const target = lib.tabKeyTarget(event.key, chosen, tabs.length);
      if (target === null || tabs[target] === undefined) return;
      event.preventDefault();
      choose(target);
      tabs[target].focus();
    });
  }

  // ------------------------------------------------------------------------------------------------------------------
  // A row that scrolls sideways (shared/row-scroll.tsx, useScrollRow and StepButtons), for the row of photographs and
  // the row of colour charts.

  /** A button steps by most of the row's visible width, so the picture cut at the edge stays in sight. */
  const STEP = 0.85;
  const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
  /** The edges before the row is measured, as the server draws them. */
  const STILL = Object.freeze({ overflows: false, atStart: true, atEnd: true });
  const sameEdges = (a, b) => a.overflows === b.overflows && a.atStart === b.atStart && a.atEnd === b.atEnd;

  /**
   * The row's edges (rowEdges), read when the row is resized (the observer reports once on start) and when it scrolls;
   * `onEdges(edges)` follows each change. `step(direction)` moves it by most of its visible width, smoothly only
   * without reduced motion, and does nothing at the end it would leave.
   */
  function scrollRow(viewport, onEdges) {
    let edges = STILL;
    const read = () => {
      const next = lib.rowEdges(viewport);
      if (sameEdges(edges, next)) return;
      edges = next;
      onEdges(edges);
    };
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(read).observe(viewport);
    viewport.addEventListener("scroll", read);
    return {
      get edges() {
        return edges;
      },
      step(direction) {
        if (typeof viewport.scrollBy !== "function" || (direction < 0 ? edges.atStart : edges.atEnd)) return;
        const reduced = typeof w.matchMedia === "function" && w.matchMedia(REDUCED_MOTION).matches;
        viewport.scrollBy({ left: direction * viewport.clientWidth * STEP, behavior: reduced ? "auto" : "smooth" });
      },
    };
  }

  /** An icon of the system's set (components/ui/Icon), drawn as Icon draws it, from its shapes. */
  function icon(name) {
    const shapes = (lib.ICON_SHAPES && lib.ICON_SHAPES[name]) || [];
    return h(
      "svg",
      { class: "ad-icon", viewBox: "0 0 20 20", "aria-hidden": "true", focusable: "false" },
      shapes.map((shape) => (shape.shape === "circle" ? h("circle", { cx: shape.cx, cy: shape.cy, r: shape.r }) : h("path", { d: shape.d, fill: shape.fill }))),
    );
  }

  /** The two step buttons (StepButtons, each an IconButton): previous, then next. */
  function stepButtons(previous, next, onStep) {
    const button = (name, label, direction) => {
      const element = h("button", { type: "button", class: "ad-iconbtn", "aria-label": label }, icon(name));
      element.addEventListener("click", () => onStep(direction));
      return element;
    };
    return h("div", { class: "fb-tile-photos__nav" }, button("chevron-left", previous, -1), button("chevron-right", next, 1));
  }

  /** At an end, the button that would leave it stays focusable and says it is unavailable (aria-disabled). */
  function markEnds(nav, edges) {
    const [previous, next] = Array.from(nav.querySelectorAll(":scope > button"));
    if (previous !== undefined) setAttr(previous, "aria-disabled", edges.atStart ? "true" : null);
    if (next !== undefined) setAttr(next, "aria-disabled", edges.atEnd ? "true" : null);
  }

  // The row of photographs (shared/PhotoRow.tsx): one sideways row or a grid, at the visitor's choice, through the
  // segmented control (a radio group with a roving tab stop: «Σειρά», «Πλέγμα»). As a row it is a labelled region the
  // keyboard can scroll, with the two step buttons while it overflows; as a grid it is a plain list, with no buttons.
  function initPhotoRow(section) {
    const tools = section.querySelector(":scope > .fb-tile-photos__tools");
    const group = tools === null ? null : tools.querySelector(':scope > .ad-segmented[role="radiogroup"]');
    const viewport = section.querySelector(":scope > .fb-tile-photos__viewport");
    if (group === null || viewport === null || lib === null || typeof lib.rowEdges !== "function") return;
    const radios = Array.from(group.querySelectorAll(':scope > [role="radio"]'));
    if (radios.length !== 2) return;
    const base = (section.getAttribute("class") || "").replace(/\s*\bfb-tile-photos--grid\b/gu, "");
    const label = viewport.getAttribute("aria-label");
    let grid = false;
    let nav = null;
    const row = scrollRow(viewport, () => render());

    function drawNav() {
      if (nav !== null || grid || !row.edges.overflows) return;
      nav = stepButtons(AFD.t("site.collection.photoRow.previous"), AFD.t("site.collection.photoRow.next"), (direction) => row.step(direction));
      markEnds(nav, row.edges);
      tools.append(nav);
    }
    function render() {
      setAttr(section, "class", grid ? `${base} fb-tile-photos--grid` : base);
      setAttr(viewport, "role", grid ? null : "region");
      setAttr(viewport, "aria-label", grid ? null : label);
      setAttr(viewport, "tabindex", grid ? null : "0");
      if (grid || !row.edges.overflows) {
        if (nav !== null) nav.remove();
        nav = null;
      } else if (nav === null) AFD.ui.withWords(drawNav);
      else markEnds(nav, row.edges);
    }
    AFD.ui.radioGroup(group, {
      onChange(radio) {
        grid = radios.indexOf(radio) === 1;
        render();
      },
    });
  }

  // The row of colour charts (fittings/ChartRow.tsx): the photograph row's behaviour with its two buttons always drawn;
  // from 1051px the charts stand across the column and the stylesheet leaves the buttons out.
  function initChartRow(section) {
    const nav = section.querySelector(":scope > .fb-tile-photos__tools > .fb-tile-photos__nav");
    const viewport = section.querySelector(":scope > .fb-tile-photos__viewport");
    if (nav === null || viewport === null || lib === null || typeof lib.rowEdges !== "function") return;
    const row = scrollRow(viewport, (edges) => markEnds(nav, edges));
    const [previous, next] = Array.from(nav.querySelectorAll(":scope > button"));
    if (previous !== undefined) previous.addEventListener("click", () => row.step(-1));
    if (next !== undefined) next.addEventListener("click", () => row.step(1));
  }

  // ------------------------------------------------------------------------------------------------------------------
  // The fittings head's finishes past the first ones (fittings/FinishRest.tsx): a list of their own, hidden until
  // «Εμφάνιση όλων (n)» shows it, a disclosure (useDisclosure): aria-expanded on the button, `hidden` on the list.

  function initFinishRest(button) {
    if (d.getElementById(button.getAttribute("aria-controls") || "") === null) return;
    AFD.ui.disclosure(button);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // Start.

  function start() {
    for (const nav of d.querySelectorAll("main nav.section-nav")) initSectionNav(nav);
    for (const root of d.querySelectorAll("main div.fb-tile-tabs")) initTabs(root);
    for (const section of d.querySelectorAll("main section.fb-tile-photos")) {
      if (section.classList.contains("fb-tile-photos--charts")) initChartRow(section);
      else initPhotoRow(section);
    }
    for (const button of d.querySelectorAll("main button.fb-fit-finishes__more[aria-controls]")) initFinishRest(button);
  }

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
