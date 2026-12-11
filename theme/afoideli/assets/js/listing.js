/*
 * Afoi Deli theme: listing.js, loaded on pages whose record has the FilterBar island: the catalogue listings
 * (components/ui/FilterBar). It works over the listing the page already holds, its cards in the items' order, as the
 * Node site's FilterBar does in the browser: a popover per facet on wide screens, one open at a time (FacetPopover,
 * usePopoverGroup); one bottom sheet on phones over the same filter state (FilterSheet, SheetButton: AFD.ui.drawer and
 * AFD.ui.disclosure); OR inside a facet and AND across facets, each option's count, an option that would leave nothing
 * disabled but kept (FacetChecks); a chip per ticked option and «Καθαρισμός φίλτρων», which send focus to the result
 * count (ListHead, useFilterState); the count in its polite status line, with the unit's singular and plural; the
 * sort, «Προτεινόμενα» or A–Z, which moves the cards (SortSelect); `hidden` on the cards the filters leave out
 * (useHiddenCards); the empty state (EmptyState); and on a grouped listing a titled section per group with its own
 * grid, count and «Εμφάνιση όλων», and the page index of the groups that have cards showing (GroupedGrids, GroupNav).
 * The rules are the site's own (AFD.lib.listing: filtering.ts, group-first.ts); the filters keep nothing in the
 * address. Classic script, defer, after core.js; nothing throws when an element or its props are missing.
 */
(() => {
  "use strict";

  const w = window;
  const d = document;
  const AFD = w.AFD;
  if (AFD === undefined || AFD.ui === undefined || AFD.listing !== undefined) return;
  AFD.listing = { started: true };

  const { h, icon, setAttr, withWords, escapeLayer, drawer, disclosure } = AFD.ui;
  const lib = AFD.lib ? AFD.lib.listing : undefined;
  const LANG = AFD.config.lang;

  // ------------------------------------------------------------------------------------------------------------------
  // Writes that change the page only where the value differs, as React's commit does.

  function setText(element, text) {
    if (element.textContent !== text) element.textContent = text;
  }

  function setHidden(element, hidden) {
    if (element.hasAttribute("hidden") !== hidden) element.toggleAttribute("hidden", hidden);
  }

  /** A count line (ListHead, a group's head): <strong>n</strong> then the unit, singular for one. */
  function setCount(strong, value, unit) {
    setText(strong, String(value));
    const words = ` ${value === 1 ? unit.one : unit.other}`;
    const tail = strong.nextSibling;
    if (tail !== null && tail.nodeType === Node.TEXT_NODE) {
      if (tail.data !== words) tail.data = words;
    } else strong.after(words);
  }

  /** Puts `elements` in this order among `parent`'s children from `start` on, moving only those out of place. */
  function placeInOrder(parent, elements, start) {
    let reference = start === undefined ? parent.firstElementChild : start;
    for (const element of elements) {
      if (element === reference) reference = reference.nextElementSibling;
      else parent.insertBefore(element, reference);
    }
  }

  // ------------------------------------------------------------------------------------------------------------------
  // The facets' popovers, one open at a time (behaviour/usePopoverGroup.ts).

  /** A click on one of these went to another control, which keeps the focus it took. */
  const CONTROL = "a[href], button, input, select, textarea, label, summary, [tabindex], [contenteditable]";

  /** Sends focus back to the popover's button when the popover held it or it has fallen back to the page. */
  function returnFocus(button, popover) {
    const active = d.activeElement;
    const lost = active === null || active === d.body || popover.contains(active);
    if (lost) button.focus();
  }

  /**
   * A group of popovers over markup the page holds: each entry's button carries aria-expanded and aria-controls, its
   * popover `hidden`. A button opens its popover and closes the open one, or closes its own; Escape closes the open
   * one and returns focus to its button; a click outside it and its button closes it, and focus goes back to the button
   * unless the click went to another control, which keeps the focus it took. `close()` is the popover's «Εμφάνιση».
   */
  function popoverGroup(entries) {
    let open = null;
    let removeLayer = null;
    function setOpen(next) {
      if (next === open) return;
      open = next;
      for (const entry of entries) {
        setAttr(entry.button, "aria-expanded", entry === open ? "true" : "false");
        setHidden(entry.popover, entry !== open);
      }
      if (removeLayer !== null) removeLayer();
      removeLayer = null;
      if (open !== null) {
        const entry = open;
        removeLayer = escapeLayer(entry.popover, () => {
          entry.button.focus();
          setOpen(null);
        });
      }
    }
    for (const entry of entries) entry.button.addEventListener("click", () => setOpen(open === entry ? null : entry));
    // The click that opened a popover reaches this listener too, from inside its button, and is left alone.
    d.addEventListener("click", (event) => {
      const entry = open;
      const target = event.target;
      if (entry === null || !(target instanceof Element)) return;
      if (entry.popover.contains(target) || entry.button.contains(target)) return;
      if (target.closest(CONTROL) === null) returnFocus(entry.button, entry.popover);
      setOpen(null);
    });
    return {
      close() {
        if (open === null) return;
        returnFocus(open.button, open.popover);
        setOpen(null);
      },
    };
  }

  // ------------------------------------------------------------------------------------------------------------------
  // Groups (GroupedGrids.tsx: groupsOf, shownInGroup).

  /** The groups in the order they first appear, each with its items in the order given. */
  function groupsOf(items) {
    const order = [];
    const byId = new Map();
    for (const item of items) {
      const members = byId.get(item.group.id);
      if (members === undefined) {
        order.push(item.group);
        byId.set(item.group.id, [item]);
      } else members.push(item);
    }
    return order.map((group) => ({ group, items: byId.get(group.id) }));
  }

  /** The items a group shows: those the filters leave, the first GROUP_FIRST of them while the rest is closed. */
  function shownInGroup(items, visible, open) {
    const kept = items.filter((item) => visible.has(item.id)).map((item) => item.id);
    return new Set(open ? kept : kept.slice(0, lib.GROUP_FIRST));
  }

  // ------------------------------------------------------------------------------------------------------------------
  // One listing.

  const isRecord = (value) => value !== null && typeof value === "object";
  const isText = (value) => typeof value === "string";

  /** Props as FilterBar takes them, checked as checkListing checks them; null when they cannot drive the listing. */
  function readProps(props) {
    if (!isRecord(props) || !Array.isArray(props.facets) || !Array.isArray(props.items)) return null;
    if (!isRecord(props.countUnit) || !isText(props.countUnit.one) || !isText(props.countUnit.other)) return null;
    const facetsOk = props.facets.every((facet) => isRecord(facet) && isText(facet.id) && isText(facet.label) && Array.isArray(facet.options) && facet.options.every((option) => isRecord(option) && isText(option.id) && isText(option.label)));
    const valuesOk = (values) => isRecord(values) && Object.values(values).every((held) => held === undefined || (Array.isArray(held) && held.every(isText)));
    const groupOk = (group) => group === undefined || (isRecord(group) && isText(group.id) && isText(group.title));
    const itemsOk = props.items.every((item) => isRecord(item) && isText(item.id) && isText(item.name) && valuesOk(item.values) && groupOk(item.group));
    if (!facetsOk || !itemsOk) return null;
    const grouped = props.items.some((item) => item.group !== undefined);
    if (grouped && !props.items.every((item) => item.group !== undefined)) return null;
    try {
      lib.checkListing(props.facets, props.items);
    } catch {
      return null;
    }
    return { ...props, grouped };
  }

  /** A facet's checkboxes in a popover or a sheet panel: [{ input, n }] in its options' order, or null. */
  function checksOf(container, facet) {
    const labels = Array.from(container.querySelectorAll(":scope > label.ad-check"));
    if (labels.length !== facet.options.length) return null;
    const checks = labels.map((label) => ({ input: label.querySelector(':scope > input[type="checkbox"]'), n: label.querySelector(":scope > .ad-check__n") }));
    const fits = checks.every(({ input, n }, index) => input !== null && n !== null && input.value === facet.options[index].id);
    return fits ? checks : null;
  }

  /**
   * Binds one FilterBar: `root` is its marked element, the toolbar or, on a grouped listing with a page index, the
   * index before it. Returns nothing; leaves the listing as it is when its markup and props do not fit together.
   */
  function initListing(root, rawProps) {
    const props = readProps(rawProps);
    if (props === null) return;
    const items = props.items;
    const unit = props.countUnit;

    // The markup FilterBar draws, in its order: [GroupNav], toolbar, ListHead, [FilterSheet], the grid or the groups,
    // EmptyState.
    let nav = root.matches("nav.ad-pagenav") ? root : null;
    const toolbar = nav === null ? root : root.nextElementSibling;
    if (toolbar === null || !toolbar.classList.contains("ad-filterbar")) return;
    const facets = lib.offeredFacets(props.facets, items);
    const filtered = facets.length > 0;
    const sheetButton = toolbar.querySelector(":scope > button.ad-filterbar__sheetbtn");
    const sheetCount = sheetButton === null ? null : sheetButton.querySelector(":scope > .ad-filterbtn__n");
    const facetBox = toolbar.querySelector(":scope > .ad-filterbar__facets");
    const filters = facetBox === null ? [] : Array.from(facetBox.querySelectorAll(":scope > .ad-filter"));
    const select = toolbar.querySelector(":scope > .ad-filterbar__sort > select");
    if (filtered && (sheetCount === null || filters.length !== facets.length)) return;

    const listHead = toolbar.nextElementSibling;
    if (listHead === null || !listHead.classList.contains("ad-listhead")) return;
    const count = listHead.querySelector(":scope > p.ad-resultcount");
    const countStrong = count === null ? null : count.querySelector(":scope > strong");
    const chipRow = listHead.querySelector(":scope > .ad-chiprow");
    const clear = listHead.querySelector(":scope > button.ad-clear");
    if (countStrong === null || chipRow === null || clear === null) return;

    const sheet = filtered ? listHead.nextElementSibling : null;
    if (filtered && (sheet === null || !sheet.classList.contains("ad-drawer"))) return;
    const accordion = sheet === null ? null : sheet.querySelector(":scope > .ad-drawer__panel > .ad-drawer__body > .ad-accordion");
    const sheetFoot = sheet === null ? null : sheet.querySelector(":scope > .ad-drawer__panel > .ad-drawer__foot");
    const sheetClear = sheetFoot === null ? null : sheetFoot.querySelector(":scope > button.ad-btn--secondary");
    const sheetShow = sheetFoot === null ? null : sheetFoot.querySelector(":scope > button.ad-btn--primary");
    const sheetShowCount = sheetShow === null ? null : sheetShow.querySelector(":scope > span");
    if (filtered && (accordion === null || accordion.children.length !== facets.length || sheetClear === null || sheetShowCount === null)) return;

    const body = (sheet || listHead).nextElementSibling;
    if (body === null) return;
    const groupsBox = props.grouped ? body.querySelector(":scope > .site-groups") : null;
    const grid = props.grouped ? null : body;
    if (props.grouped ? groupsBox === null : !grid.classList.contains("ad-grid")) return;
    const empty = body.nextElementSibling;
    const emptyClear = empty === null ? null : empty.querySelector(":scope > .ad-btnrow > button.ad-btn--secondary");
    if (empty === null || !empty.classList.contains("ad-empty") || emptyClear === null) return;

    // Each item's card: in the one grid, the nth child is the nth item's; in a grouped listing, each section's grid
    // holds its group's items in the listing's order.
    const cards = new Map();
    const groups = props.grouped ? groupsOf(items) : [];
    const groupViews = new Map();
    if (props.grouped) {
      const sections = Array.from(groupsBox.children);
      if (sections.length !== groups.length) return;
      for (const [index, { group, items: members }] of groups.entries()) {
        const section = sections[index];
        const head = section.querySelector(":scope > .site-headrow > p.ad-resultcount > strong");
        const groupGrid = section.querySelector(":scope > .ad-grid");
        if (section.id !== group.id || head === null || groupGrid === null || groupGrid.children.length !== members.length) return;
        members.forEach((item, position) => cards.set(item.id, groupGrid.children[position]));
        const more = section.querySelector(":scope > button.site-group__more");
        groupViews.set(group.id, { group, section, head, grid: groupGrid, more, rest: null });
      }
    } else {
      if (grid.children.length !== items.length) return;
      items.forEach((item, position) => cards.set(item.id, grid.children[position]));
    }

    // The facets: each option's checkbox in its popover and in the sheet, one filter state for both.
    const inputs = new Map();
    const facetViews = [];
    for (const [index, facet] of facets.entries()) {
      const filter = filters[index];
      const button = filter.querySelector(":scope > button.ad-filterbtn");
      const popover = filter.querySelector(":scope > .ad-popover");
      const ticked = button === null ? null : button.querySelector(":scope > .ad-filterbtn__n");
      const foot = popover === null ? null : popover.querySelector(":scope > .ad-popover__foot");
      const reset = foot === null ? null : foot.querySelector(":scope > button.ad-clear");
      const show = foot === null ? null : foot.querySelector(":scope > button.ad-btn--primary");
      const showCount = show === null ? null : show.querySelector(":scope > span");
      const panelItem = accordion.children[index];
      const accordionButton = panelItem.querySelector(":scope > button.ad-accordion__btn");
      const summary = accordionButton === null ? null : accordionButton.querySelector(":scope > .ad-accordion__val");
      const panel = panelItem.querySelector(":scope > .ad-accordion__panel");
      if (ticked === null || reset === null || showCount === null || summary === null || panel === null) return;
      const inPopover = checksOf(popover, facet);
      const inSheet = checksOf(panel, facet);
      if (inPopover === null || inSheet === null) return;
      const options = facet.options.map((option, position) => {
        const views = [inPopover[position], inSheet[position]];
        for (const view of views) inputs.set(view.input, { facet, option });
        return { option, views };
      });
      facetViews.push({ facet, button, popover, ticked, reset, show, showCount, accordionButton, summary, options });
    }

    // The state (useFilterState): the ticked options, the sort, and whether the count has taken focus once.
    let selection = lib.NO_SELECTION;
    let order = "recommended";
    let countFocusable = false;
    const collator = new Intl.Collator(LANG, { sensitivity: "base" });
    // The site's words name the chips and «Εμφάνιση όλων (n)»: asked for as the listing starts, so that the first
    // action finds them; an action before they arrive is drawn at once, those words as soon as they are there.
    let wordsLoaded = false;
    let acted = false;
    let sorted = items;

    // Chips, one per ticked option, keyed as ListHead keys them; a chip removed is drawn anew if ticked again.
    const chips = new Map();
    function chipFor(facet, option) {
      const key = `${facet.id}:${option.id}`;
      let chip = chips.get(key);
      if (chip === undefined) {
        chip = h("button", { type: "button", class: "ad-chip", "aria-label": `${AFD.t("ds.removeFilter")}: ${option.label}` }, option.label, icon("close"));
        chip.addEventListener("click", () =>
          act(() => {
            selection = lib.withOption(selection, facet, option.id, false);
            countFocusable = true;
          }, count),
        );
        chips.set(key, chip);
      }
      return chip;
    }

    // The page index (GroupNav, PageNav): a link per group with cards showing, none while fewer than two show.
    const navLinks = new Map();
    if (nav !== null) for (const link of nav.querySelectorAll(":scope > a[href]")) navLinks.set(link.getAttribute("href"), link);
    function navLinkFor(group) {
      const href = `#${group.id}`;
      let link = navLinks.get(href);
      if (link === undefined) {
        link = h("a", { href }, icon("chevron-down", "ad-icon--sm"), h("span", {}, group.title));
        navLinks.set(href, link);
      }
      return link;
    }
    function renderNav(sortedGroups, visible) {
      if (!props.groupNav) return;
      const shown = sortedGroups.filter(({ items: members }) => members.some((item) => visible.has(item.id)));
      if (shown.length < 2) {
        if (nav !== null) nav.remove();
        return;
      }
      if (nav === null) {
        if (!wordsLoaded) return;
        const label = AFD.t("tpl.pageNav.label");
        nav = h("nav", { class: "ad-pagenav site-pagenav", "aria-label": label }, h("span", { class: "ad-pagenav__label" }, label));
      }
      if (nav.nextElementSibling !== toolbar) toolbar.before(nav);
      const wanted = shown.map(({ group }) => navLinkFor(group));
      for (const link of Array.from(nav.querySelectorAll(":scope > a"))) if (!wanted.includes(link)) link.remove();
      const label = nav.querySelector(":scope > .ad-pagenav__label");
      placeInOrder(nav, wanted, label === null ? nav.firstElementChild : label.nextElementSibling);
    }

    // A group's «Εμφάνιση όλων (n)»: a disclosure of the cards past the first eight, drawn only while there are more.
    function moreOf(view) {
      if (view.more === null) {
        view.more = h("button", { type: "button", class: "ad-btn ad-btn--ghost site-group__more", "aria-expanded": "false" });
      }
      if (view.rest === null) view.rest = disclosure(view.more, null, { onChange: () => act(() => undefined) });
      return view.more;
    }
    for (const view of groupViews.values()) if (view.more !== null) moreOf(view);

    const limited = props.grid === "models";

    /** The groups' sections and cards in the sorted order, a group of products showing its first eight (GroupSection). */
    function placeGroupCards(visible, sortedGroups) {
      placeInOrder(
        groupsBox,
        sortedGroups.map(({ group }) => groupViews.get(group.id).section),
      );
      for (const { group, items: members } of sortedGroups) {
        const view = groupViews.get(group.id);
        const open = view.rest !== null && view.rest.open;
        const shown = limited ? shownInGroup(members, visible, open) : visible;
        placeInOrder(
          view.grid,
          members.map((item) => cards.get(item.id)),
        );
        for (const item of members) setHidden(cards.get(item.id), !shown.has(item.id));
      }
    }

    /** Each group's section, count and «Εμφάνιση όλων (n)», drawn while more than eight of its cards are left. */
    function renderGroupHeads(visible, sortedGroups) {
      for (const { group, items: members } of sortedGroups) {
        const view = groupViews.get(group.id);
        const kept = members.filter((item) => visible.has(item.id)).length;
        setHidden(view.section, kept === 0);
        setCount(view.head, kept, unit);
        if (limited && kept > lib.GROUP_FIRST) {
          const more = moreOf(view);
          if (wordsLoaded) setText(more, AFD.t("tpl.swatchGroup.showAll", { count: String(kept) }));
          if (more.parentElement !== view.section || more.previousElementSibling !== view.grid) view.grid.after(more);
        } else if (view.more !== null && view.more.parentElement !== null) view.more.remove();
      }
    }

    /** Everything the filter state and the sort decide, in one pass. */
    function render() {
      const visible = lib.visibleIds(items, selection);
      const resultCount = visible.size;
      const chosen = lib.selectedOptions(selection, facets);

      for (const view of facetViews) {
        const facetId = view.facet.id;
        const inFacet = (selection[facetId] || []).length;
        setText(view.ticked, inFacet > 0 ? String(inFacet) : "");
        for (const { option, views } of view.options) {
          const isTicked = lib.isTicked(selection, facetId, option.id);
          const optionCount = lib.optionCount(items, selection, facetId, option.id);
          const disabled = optionCount === 0 && !isTicked;
          for (const { input, n } of views) {
            if (input.checked !== isTicked) input.checked = isTicked;
            if (input.disabled !== disabled) input.disabled = disabled;
            setText(n, String(optionCount));
          }
        }
        setText(view.showCount, `(${resultCount})`);
        const labels = chosen.filter((chip) => chip.facet.id === facetId).map((chip) => chip.option.label);
        setText(view.summary, labels.join(", "));
      }
      if (filtered) {
        setText(sheetCount, chosen.length > 0 ? String(chosen.length) : "");
        setText(sheetShowCount, `(${resultCount})`);
      }

      // ListHead: the count, its tabindex once a control that hid itself sent focus there, the chips, clear all.
      setCount(countStrong, resultCount, unit);
      setAttr(count, "tabindex", countFocusable ? "-1" : null);
      if (wordsLoaded) {
        const wanted = chosen.map(({ facet, option }) => chipFor(facet, option));
        for (const [key, chip] of chips) {
          if (wanted.includes(chip)) continue;
          chip.remove();
          chips.delete(key);
        }
        placeInOrder(chipRow, wanted);
      }
      setHidden(clear, chosen.length === 0);

      // The cards: in the sorted order, those the filters leave out hidden.
      if (props.grouped) {
        const sortedGroups = groupsOf(sorted);
        placeGroupCards(visible, sortedGroups);
        renderGroupHeads(visible, sortedGroups);
        renderNav(sortedGroups, visible);
      } else {
        placeInOrder(
          grid,
          sorted.map((item) => cards.get(item.id)),
        );
        for (const item of items) setHidden(cards.get(item.id), !visible.has(item.id));
      }

      // EmptyState.
      setHidden(empty, resultCount !== 0);
      setHidden(emptyClear, chosen.length === 0);
    }

    /** A visitor's action: the change, then the page drawn from it, then focus where the action sends it. */
    function act(change, focusTarget) {
      acted = true;
      change();
      render();
      if (focusTarget) focusTarget.focus();
    }

    // Ticking, in a popover or in the sheet: the browser has ticked the box; the state follows it.
    const onCheck = (event) => {
      const target = inputs.get(event.target);
      if (target === undefined) return;
      const checked = event.target.checked;
      act(() => {
        selection = lib.withOption(selection, target.facet, target.option.id, checked);
      });
    };

    if (filtered) {
      const popovers = popoverGroup(facetViews.map((view) => ({ button: view.button, popover: view.popover })));
      facetBox.addEventListener("change", onCheck);
      for (const view of facetViews) {
        view.reset.addEventListener("click", () =>
          act(() => {
            selection = lib.withoutFacet(selection, view.facet.id);
          }),
        );
        view.show.addEventListener("click", () => popovers.close());
      }

      // The sheet: a modal drawer that «Φίλτρα» opens; closing once «Φίλτρα» is no longer displayed (the page grew to
      // the wide layout) hands focus to the toolbar's first control.
      const sheetDrawer = drawer(sheet, { fallbackFocus: () => toolbar });
      sheetButton.addEventListener("click", () => sheetDrawer.show(sheetButton));
      sheet.addEventListener("change", onCheck);
      for (const view of facetViews) if (view.accordionButton !== null) disclosure(view.accordionButton);
      sheetClear.addEventListener("click", () =>
        act(() => {
          selection = lib.NO_SELECTION;
        }),
      );
      sheetShow.addEventListener("click", () => sheetDrawer.close());
    }

    // «Καθαρισμός φίλτρων» in the list head and in the empty state hide themselves: focus goes to the count.
    const clearAll = () =>
      act(() => {
        selection = lib.NO_SELECTION;
        countFocusable = true;
      }, count);
    clear.addEventListener("click", clearAll);
    emptyClear.addEventListener("click", clearAll);

    if (select !== null) {
      select.addEventListener("change", () =>
        act(() => {
          order = select.value === "az" ? "az" : "recommended";
          sorted = lib.sortEntries(items, order, collator);
        }),
      );
    }

    // What the Node site changes as it hydrates a grouped listing: each group's grid is marked ready, so that the
    // hidden attributes rule instead of the stylesheet's count by position, and a group of products shows its first
    // eight cards.
    if (props.grouped) {
      for (const view of groupViews.values()) view.grid.setAttribute("data-ready", "");
      placeGroupCards(lib.visibleIds(items, selection), groups);
    }
    withWords(() => {
      wordsLoaded = true;
      if (acted) render();
    });
  }

  function start() {
    if (lib !== undefined) for (const root of d.querySelectorAll('[data-afd="FilterBar"]')) initListing(root, AFD.island(root));
    AFD.listing.ready = true;
  }

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
