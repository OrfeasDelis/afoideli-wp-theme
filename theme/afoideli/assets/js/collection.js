/*
 * Afoi Deli theme: collection.js, loaded on the collection pages (/collections/<slug>: records holding SectionNav,
 * TileTabs or TileColours). What React gives those pages (components/templates/collection, components/templates/detail):
 * the page index's mark on the section in view (detail/SectionNav.tsx); the range band's tabs (tile/TileTabs.tsx) and
 * its colours band (tile/TileColours.tsx, with the range explorer's parts it draws, components/ui/RangeExplorer); the
 * row of photographs, a row or a grid at the visitor's choice, with its two step buttons (shared/PhotoRow.tsx,
 * shared/row-scroll.tsx); the row of colour charts (fittings/ChartRow.tsx); the fittings head's finishes past the first
 * ones, behind «Εμφάνιση όλων (n)» (fittings/FinishRest.tsx). The rules are the site's own, compiled
 * (AFD.lib.collection: tabKeyTarget, rowEdges, the range explorer's selection, the icons' shapes); the colours band's
 * slabs are the shared swatch group (AFD.parts, parts.js). The products' «Εμφάνιση όλων» (shared/ShowAllRest.tsx) is a
 * native <details> and needs nothing. Classic script, defer, after core.js and parts.js; nothing throws when an element,
 * its props, its words or the rules are missing.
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
  // The colours band (tile/TileColours.tsx), where material images tie the colours to the surfaces: the colours as large
  // slabs, which are the colour's choice (the swatch group, AFD.parts, its options those of the chosen surface: each
  // colour's material image for the pair, struck through where the surface does not offer it); the surface control (a
  // radio group with a roving tab stop), its legend giving the chosen surface's description; the sizes with the chosen
  // pair's codes and the record's legend (RangeExplorer's SizeList and FormatRows), not drawn for a surface with no size
  // row; «Ζητήστε δείγματα», an enquiry action for the chosen pair; and the save button for the exact pair. A surface
  // that does not offer the chosen colour moves the choice to the first colour it offers.

  /** An element's text, as React changes it: its one text node's data, or none for no text. */
  const setText = (element, text) => {
    const only = element.firstChild;
    if (text !== "" && only !== null && only === element.lastChild && only.nodeType === Node.TEXT_NODE) {
      if (only.data !== text) only.data = text;
    } else if (element.textContent !== text) element.textContent = text;
  };

  /** A size row's first cell (FormatRows): the size and thickness, then its badges. */
  const rowCell = (row) =>
    h(
      "span",
      {},
      `${lib.sizeWithUnit(row.format)} · ${row.thickness} `,
      row.grip ? h("span", { class: "ad-badge" }, row.grip) : null,
      row.grip ? " " : null,
      row.label ? h("span", { class: "ad-badge" }, row.label) : null,
    );

  /** A size row (FormatRows): its cell, the chosen colour's code or nothing, an empty cell. */
  const formatRow = (row) => h("div", { class: "ad-formatlist__row" }, rowCell(row), h("span", { class: "ad-formatlist__code" }, row.code === undefined ? "" : row.code), h("span", {}));

  /** The size list (SizeList): «Διαθέσιμα μεγέθη» with the pair, the rows, the record's legend when it has one. */
  const sizeList = (tag, rows, legend) =>
    h(
      "div",
      {},
      h("p", { class: "ad-label", style: "margin-bottom:8px" }, `${AFD.t("tpl.explorer.availableSizes")} `, h("span", { class: "ad-muted" }, `(${tag})`)),
      h("div", { class: "ad-formatlist" }, rows.map(formatRow)),
      legend ? h("p", { class: "ad-caption", style: "margin-top:8px" }, legend) : null,
    );

  /** A size list the page holds, patched as React patches it: the pair, then each row by its place. */
  function patchSizeList(list, tag, rows) {
    const muted = list.querySelector(":scope > p.ad-label > span.ad-muted");
    const box = list.querySelector(":scope > .ad-formatlist");
    if (muted !== null) setText(muted, `(${tag})`);
    if (box === null) return;
    const present = Array.from(box.children);
    rows.forEach((row, index) => {
      const element = present[index];
      if (element === undefined) {
        box.append(formatRow(row));
        return;
      }
      const cell = element.firstElementChild;
      const next = rowCell(row);
      if (cell === null) element.prepend(next);
      else if (!cell.isEqualNode(next)) cell.replaceChildren(...Array.from(next.childNodes));
      const code = element.querySelector(":scope > .ad-formatlist__code");
      if (code !== null) setText(code, row.code === undefined ? "" : row.code);
    });
    for (const element of present.slice(rows.length)) element.remove();
  }

  function initColours(root) {
    const props = AFD.island(root);
    const parts = AFD.parts;
    if (props === null || lib === null || typeof lib.choiceOf !== "function" || parts === undefined || typeof parts.swatchGroup !== "function") return;
    const explorer = props.explorer;
    const slabs = props.slabs !== null && typeof props.slabs === "object" ? props.slabs : {};
    if (explorer === null || typeof explorer !== "object" || !Array.isArray(explorer.colours) || !Array.isArray(explorer.surfaces)) return;
    const formats = explorer.formats !== null && typeof explorer.formats === "object" ? explorer.formats : {};
    const material = explorer.material !== null && typeof explorer.material === "object" ? explorer.material : {};
    const slabsBox = root.querySelector(":scope > .fb-tile-slabs--choose");
    const detail = root.querySelector(":scope > .fb-tile-colours__detail");
    const surfaceSet = detail === null ? null : detail.querySelector(":scope > fieldset.ad-optiongroup");
    const surfaceGroup = surfaceSet === null ? null : surfaceSet.querySelector(':scope > .ad-segmented[role="radiogroup"]');
    const output = surfaceSet === null ? null : surfaceSet.querySelector(":scope > legend > output");
    const sizes = detail === null ? null : detail.querySelector(":scope > .fb-tile-colours__sizes");
    const actions = sizes === null ? null : sizes.querySelector(":scope > .fb-actions");
    if (slabsBox === null || surfaceGroup === null || output === null || actions === null) return;
    const surfaceRadios = Array.from(surfaceGroup.querySelectorAll(':scope > [role="radio"]'));
    if (surfaceRadios.length !== explorer.surfaces.length) return;
    const saveButton = actions.querySelector(":scope > button[aria-pressed]");

    const optionsOf = (surface) => (Array.isArray(slabs[surface]) ? slabs[surface] : []);
    let surfaceId = explorer.surfaces[0] === undefined ? "" : explorer.surfaces[0].id;
    let colourId = lib.firstChoice(optionsOf(surfaceId)) ?? (explorer.colours[0] === undefined ? "" : explorer.colours[0].id);
    const statusOf = (options, colour) => {
      const option = options.find((entry) => entry.value === colour);
      return option === undefined ? undefined : option.status;
    };
    const choiceNow = () => {
      try {
        return lib.choiceOf(explorer.colours, explorer.surfaces, colourId, surfaceId);
      } catch {
        return null;
      }
    };

    function render() {
      const options = optionsOf(surfaceId);
      swatches.update({ options, max: Math.max(options.length, 1), value: colourId });
      const choice = choiceNow();
      if (choice === null) return;
      setText(output, choice.surface.description);
      const rows = lib.rowsFor(formats[surfaceId], colourId);
      const tag = `${choice.colour.name} · ${choice.surface.name}`;
      const list = sizes.firstElementChild !== actions ? sizes.firstElementChild : null;
      if (rows.length === 0) {
        if (list !== null) list.remove();
      } else if (list !== null) patchSizeList(list, tag, rows);
      else {
        AFD.ui.withWords(() => {
          const present = sizes.firstElementChild !== actions ? sizes.firstElementChild : null;
          const now = choiceNow();
          if (present !== null || now === null) return;
          const current = lib.rowsFor(formats[surfaceId], colourId);
          if (current.length > 0) actions.before(sizeList(`${now.colour.name} · ${now.surface.name}`, current, explorer.legend));
        });
      }
      if (saveButton !== null && AFD.saved !== undefined && typeof AFD.saved.toggle === "function") {
        const pair = material[colourId] && material[colourId][surfaceId];
        const swatch = pair && pair.swatch ? pair.swatch : null;
        AFD.saved.toggle(saveButton, { variant: "secondary", item: lib.selectionItem(explorer, choice, swatch, formats[surfaceId]) });
      }
    }

    const swatches = parts.swatchGroup(slabsBox, {
      legend: props.legend,
      options: optionsOf(surfaceId),
      size: "lg",
      max: Math.max(optionsOf(surfaceId).length, 1),
      value: colourId,
      onValueChange(value) {
        colourId = value;
        render();
      },
      imageSizes: lib.SLAB_SIZES,
    });
    if (swatches === null) return;

    // The surface control: a surface that does not offer the chosen colour moves the choice to the first it offers.
    AFD.ui.radioGroup(surfaceGroup, {
      onChange(radio) {
        const surface = explorer.surfaces[surfaceRadios.indexOf(radio)];
        if (surface === undefined) return;
        surfaceId = surface.id;
        const options = optionsOf(surfaceId);
        if (statusOf(options, colourId) === "unavailable") colourId = lib.firstChoice(options) ?? colourId;
        render();
      },
    });

    // «Ζητήστε δείγματα»: following the link also sets the enquiry form to samples with the chosen pair attached, as
    // the visitor has it at that moment (a pair struck through is never attached), when the page has a form.
    actions.addEventListener(
      "click",
      (event) => {
        if (!(event.target instanceof Element) || event.target.closest("a[href]") === null) return;
        const enquiry = AFD.enquiry;
        const choice = choiceNow();
        if (enquiry === undefined || enquiry === null || typeof enquiry.prefill !== "function" || choice === null) return;
        const struck = statusOf(optionsOf(surfaceId), colourId) === "unavailable";
        enquiry.prefill({ type: "samples", context: struck ? [] : [lib.selectionEnquiry(explorer, choice, formats[surfaceId])], focus: true });
      },
      true,
    );
  }

  // ------------------------------------------------------------------------------------------------------------------
  // Start.

  function start() {
    for (const nav of d.querySelectorAll("main nav.section-nav")) initSectionNav(nav);
    for (const root of d.querySelectorAll("main div.fb-tile-tabs")) initTabs(root);
    for (const root of d.querySelectorAll('main [data-afd="TileColours"]')) initColours(root);
    for (const section of d.querySelectorAll("main section.fb-tile-photos")) {
      if (section.classList.contains("fb-tile-photos--charts")) initChartRow(section);
      else initPhotoRow(section);
    }
    for (const button of d.querySelectorAll("main button.fb-fit-finishes__more[aria-controls]")) initFinishRest(button);
  }

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
