/*
 * Afoi Deli theme: configurator.js, loaded on the pages whose record holds a configurator (islands ItacaConfigurator,
 * OctoXConfigurator), after core.js, gen/parts.js, parts.js and gen/configurator.js. The two configurators of
 * components/pages/configurator, as React draws and drives them on the Node site:
 *
 * - The selection lives in the address (use-query.ts): the server draws the page for an empty query, and the browser's
 *   query applies once the page runs; a choice replaces the current history entry, keeping the page's other parameters
 *   and the hash; back and forward redraw from the address; a stale or invented value reads as a default (the logic's
 *   resolve), and the address is completed on the first choice.
 * - Every change redraws the summary (Summary: the picture in its frame, the caption, the name, the code, the choices,
 *   what is included and what is sold separately, the notes, the polite status line), the steps (Steps: each a swatch
 *   group, AFD.parts, or an option list, OptionList), the documents (Documents, Downloads) and the phone's selection bar
 *   (SelectionBar), shown while the configurator is on screen and its summary is not.
 * - The two actions: the save button holds the summary's item (AFD.saved), «ask about it» hands the selection to the
 *   page's enquiry form (AFD.enquiry.prefill, when the form's file is on the page).
 *
 * Markup is described as React describes it and patched as React patches it: only what changed, children kept by key
 * or by place, so an element keeps its identity (focus, a loaded picture, another script's marks) where React keeps it,
 * and is made anew where React makes it anew (the stage's figure, keyed by its picture). The rules are the site's own
 * (AFD.lib.configurator: itaca.ts, octo-x.ts, query.ts, types.ts); written here by hand, as the components hold them:
 * the stage's frame (Summary's frameOf), the documents' meta line (Downloads' metaLine), the bar's visibility
 * (SelectionBar's useBarVisible), the address's reading and writing (use-query.ts).
 *
 * Classic script, defer; nothing throws when an element, its props or the site's words are missing. It initialises once.
 */
(() => {
  "use strict";

  const w = window;
  const d = document;
  const AFD = w.AFD;
  if (AFD === undefined || AFD.ui === undefined || AFD.parts === undefined || AFD.configurator !== undefined) return;
  const lib = AFD.lib && AFD.lib.configurator;
  if (lib === undefined) return;
  AFD.configurator = { started: true };

  // ------------------------------------------------------------------------------------------------------------------
  // The site's words.

  /** A message as a string. */
  const words = (key, values) => {
    const value = AFD.t(key, values);
    return typeof value === "string" ? value : String(value.textContent || "");
  };
  const hasWords = () => AFD.t("site.configurator.code") !== "site.configurator.code";

  /**
   * The configurator's words as its logic takes them (ConfiguratorText): next-intl's translator of site.configurator,
   * and ds.onRequest. The logic and the components call it with plain keys, or with values that are strings, never a
   * plural or a tag; AFD.t answers those as next-intl does (ICU's arguments and quoting), and a missing message reads as
   * its full key, as next-intl's fallback writes it.
   */
  const configuratorText = () => ({ t: (key, values) => words(`site.configurator.${key}`, values), onRequest: words("ds.onRequest") });
  const say = (key, values) => words(`site.configurator.${key}`, values);

  // ------------------------------------------------------------------------------------------------------------------
  // Markup as React describes it: el(tag, attributes, ...children). Attributes keep their order; null, undefined and
  // false leave one out, true writes it empty. `key` is React's key. A child list given as an array is matched by key
  // inside it; any other child by its place among its siblings, as React matches unkeyed children.

  const SVG_NS = "http://www.w3.org/2000/svg";
  const SVG_TAGS = new Set(["svg", "path", "circle"]);

  function el(tag, attributes, ...children) {
    const node = { tag, key: undefined, attrs: [], children: [], dom: null };
    for (const [name, value] of Object.entries(attributes || {})) {
      if (name === "key") node.key = value === null || value === undefined ? undefined : String(value);
      else if (value !== null && value !== undefined && value !== false) node.attrs.push([name, value === true ? "" : String(value)]);
    }
    collect(children, "", node.children);
    return node;
  }

  /** An element another script keeps (the save toggle, which AFD.saved draws): bound and moved, never patched inside. */
  const kept = (element) => ({ tag: element.localName, key: undefined, attrs: [], children: [], dom: null, element });

  /**
   * Children as React renders them: nothing for null, booleans and "", adjacent text in one node (the pack's markup
   * holds it so), each child with the slot React keeps it by: its key within its list, else its place.
   */
  function collect(children, prefix, out) {
    children.forEach((child, index) => {
      if (child === null || child === undefined || typeof child === "boolean" || child === "") return;
      const place = `${prefix}${index}`;
      if (Array.isArray(child)) {
        collect(child, `${place}/`, out);
        return;
      }
      if (typeof child === "object") {
        child.slot = child.key !== undefined ? `${prefix}key:${child.key}` : place;
        out.push(child);
        return;
      }
      const last = out[out.length - 1];
      if (last !== undefined && last.text !== undefined) last.text += String(child);
      else out.push({ text: String(child), slot: place, dom: null });
    });
  }

  /** A new DOM node for the description, its children drawn too. */
  function create(node) {
    if (node.text !== undefined) return (node.dom = d.createTextNode(node.text));
    if (node.element !== undefined) return (node.dom = node.element);
    const element = SVG_TAGS.has(node.tag) ? d.createElementNS(SVG_NS, node.tag) : d.createElement(node.tag);
    for (const [name, value] of node.attrs) element.setAttribute(name, value);
    for (const child of node.children) element.append(create(child));
    return (node.dom = element);
  }

  /** Binds the description to markup the server drew, node for node; false when their shapes differ. */
  function bind(node, dom) {
    if (node.text !== undefined) {
      if (dom.nodeType !== Node.TEXT_NODE) return false;
      node.dom = dom;
      return true;
    }
    if (dom.nodeType !== Node.ELEMENT_NODE || dom.localName !== node.tag) return false;
    if (node.element !== undefined) {
      if (dom !== node.element) return false;
      node.dom = dom;
      return true;
    }
    const kids = Array.from(dom.childNodes).filter((child) => child.nodeType === Node.ELEMENT_NODE || (child.nodeType === Node.TEXT_NODE && child.data !== ""));
    if (kids.length !== node.children.length || !node.children.every((child, index) => bind(child, kids[index]))) return false;
    node.dom = dom;
    return true;
  }

  /**
   * After a bind, the bound markup takes the description's text and attributes where they differ, as hydration does; a
   * picture's address and style stay as the page has them (a failed picture already shows its alt text: core.js).
   */
  function settle(node) {
    if (node.text !== undefined) {
      if (node.dom.data !== node.text) node.dom.data = node.text;
      return;
    }
    if (node.element !== undefined) return;
    for (const [name, value] of node.attrs) {
      if (node.tag === "img" && (name === "src" || name === "style")) continue;
      if (node.dom.getAttribute(name) !== value) node.dom.setAttribute(name, value);
    }
    for (const child of node.children) settle(child);
  }

  /** Applies what changed from one description to the next; attributes neither names (another script's marks) stay. */
  function patch(old, next) {
    const dom = old.dom;
    next.dom = dom;
    if (next.text !== undefined) {
      if (old.text !== next.text) dom.data = next.text;
      return;
    }
    if (next.element !== undefined) return;
    const before = new Map(old.attrs);
    for (const [name, value] of next.attrs) {
      const was = before.has(name) ? before.get(name) : null;
      before.delete(name);
      if (was !== value) dom.setAttribute(name, value);
    }
    for (const name of before.keys()) dom.removeAttribute(name);
    patchChildren(dom, old.children, next.children);
  }

  const sameKind = (a, b) => (a.text !== undefined) === (b.text !== undefined) && a.tag === b.tag && a.element === b.element;

  function patchChildren(parent, before, after) {
    const known = new Map(before.map((item) => [item.slot, item]));
    const reused = new Set();
    for (const item of after) {
      const old = known.get(item.slot);
      if (old !== undefined && !reused.has(old) && old.dom !== null && sameKind(old, item)) {
        reused.add(old);
        patch(old, item);
      } else create(item);
    }
    for (const item of before) if (!reused.has(item) && item.dom !== null && item.dom.parentNode === parent && !after.some((next) => next.dom === item.dom)) item.dom.remove();
    let following = null;
    for (let index = after.length - 1; index >= 0; index -= 1) {
      const node = after[index].dom;
      if (node.parentNode !== parent || node.nextSibling !== following) parent.insertBefore(node, following);
      following = node;
    }
  }

  /**
   * A part of the page drawn from a description: bound to the server's element in the state it was drawn for, then
   * patched to each next description. Returns { element, draw(description) }.
   */
  function drawn(element, description) {
    let tree = description;
    if (bind(tree, element)) settle(tree);
    else {
      create(tree);
      if (element.parentNode !== null) element.parentNode.replaceChild(tree.dom, element);
    }
    return {
      get element() {
        return tree.dom;
      },
      draw(next) {
        patch(tree, next);
        tree = next;
      },
    };
  }

  let generated = 0;
  /** An id in the theme's own pattern (afd-<letters><number>), for the parts this file draws. */
  const newId = (prefix) => `afd-${prefix}${(generated += 1)}`;

  // ------------------------------------------------------------------------------------------------------------------
  // The component library's pieces the configurators draw.

  /** An icon (components/ui/Icon), from the site's own shapes. */
  function icon(name, className) {
    const shapes = (lib.ICON_SHAPES && lib.ICON_SHAPES[name]) || [];
    return el(
      "svg",
      { class: className ? `ad-icon ${className}` : "ad-icon", viewBox: "0 0 20 20", "aria-hidden": "true", focusable: "false" },
      shapes.map((shape, index) =>
        shape.shape === "circle" ? el("circle", { key: index, cx: shape.cx, cy: shape.cy, r: shape.r }) : el("path", { key: index, d: shape.d, fill: shape.fill }),
      ),
    );
  }

  /** next/image's <img> as the pack holds it (one file, no srcset or sizes), its address through AFD.media. */
  const picture = ({ src, alt, width, height, loading, position }) =>
    el("img", {
      alt,
      loading,
      width,
      height,
      decoding: "async",
      "data-nimg": "1",
      style: position ? `color:transparent;object-position:${position}` : "color:transparent",
      src: AFD.media(src),
    });

  /**
   * A frame of fixed ratio around one picture, or the placeholder when it is missing (components/ui/Media). A contained
   * picture is the same <img>: what its pixels mark on the frame once loaded is pictures.js's.
   */
  function media({ image, ratio, contain, eager }) {
    const frame = ["ad-media", `ad-media--${ratio}`, contain ? "ad-media--contain" : ""].filter(Boolean).join(" ");
    if (image === null || image === undefined || !image.src) {
      const label = words("ds.imagePending");
      return el("div", { class: `${frame} ad-media--empty`, role: "img", "aria-label": label }, el("span", { class: "ad-media__msg" }, icon("image", "ad-icon--sm"), label));
    }
    return el("div", { class: frame }, picture({ src: image.src, alt: image.alt, width: image.width, height: image.height, loading: eager ? "eager" : "lazy", position: image.position }));
  }

  /** The configuration readout (components/templates/detail/ConfigReadout): label over value; an empty value reads «—». */
  const readout = (entries) =>
    el(
      "div",
      { class: "config-readout" },
      entries.map((entry) => el("div", { key: entry.label }, el("small", {}, entry.label), el("b", {}, entry.value !== null && entry.value !== "" ? entry.value : "—"))),
    );

  /** A site path as the theme's address; a hash, another site's address or a file's as it is. */
  const linkAddress = (href) => (typeof href === "string" && href.startsWith("/") && !href.startsWith("//") ? AFD.url(href) : href);
  const fileAddress = (href) => (typeof href === "string" && href.startsWith("/") && !href.startsWith("//") ? AFD.media(href) : href);

  /** The value a view gives for a size or languages the source does not state (Downloads). */
  const NOT_STATED = "—";
  /** «PDF · 9,4 MB · IT · EN · Kronos»: the stated parts, in that order (Downloads' metaLine). */
  const metaLine = ({ type, size, lang, source }) => [type, size === NOT_STATED ? "" : size, lang === NOT_STATED ? "" : lang, source].filter((part) => part !== "").join(" · ");

  /**
   * A document's one action (Downloads' DownloadAction): «Λήψη» for a hosted file; for a document sent on request,
   * «Αίτημα», a link to the page's enquiry form (EnquiryAction), or a plain button without one.
   */
  function downloadAction(item, enquiryHref) {
    // Two components in React (Button with a file, EnquiryAction): a row that changes from one to the other gets a new element.
    if (item.status === "available") {
      return el(
        "a",
        { key: "download", class: "ad-btn ad-btn--secondary ad-download__action", href: fileAddress(item.url), download: true },
        icon("download"),
        el("span", {}, words("ds.download")),
        el("span", { class: "ad-sr" }, `: ${item.label}, ${item.type} ${item.size}`),
      );
    }
    const label = [words("ds.request"), el("span", { class: "ad-sr" }, `: ${item.label}`)];
    if (enquiryHref === undefined || enquiryHref === null) return el("button", { key: "request", type: "button", class: "ad-btn ad-btn--ghost ad-download__action" }, label);
    return el("a", { key: "request", class: "ad-btn ad-btn--ghost ad-download__action", href: linkAddress(enquiryHref) }, label);
  }

  // ------------------------------------------------------------------------------------------------------------------
  // The configurators' own pieces.

  /** An isolated product sits in the gallery frame, 4:5; a scene takes the frame of its own orientation (Summary's frameOf). */
  const frameOf = ({ image, imageMode }) => (imageMode === "context" && image !== null && image !== undefined && image.width >= image.height ? "3x2" : "4x5");

  /** The summary (Summary): `save` is the save toggle the page holds, which AFD.saved draws. */
  function summaryView(summary, save) {
    const { title, code } = summary;
    const image = summary.image === null || summary.image === undefined ? null : summary.image;
    return el(
      "div",
      { class: "site-config__summary", id: lib.SUMMARY_ID },
      el("p", { class: "ad-sr", role: "status" }, code === null ? title : `${title}, ${code}`),
      el(
        "figure",
        { key: image !== null && image.src !== undefined && image.src !== null ? image.src : "none", class: "site-config__stage" },
        media({ image, ratio: frameOf(summary), contain: summary.imageMode === "isolated", eager: true }),
        el("figcaption", { class: "ad-figcaption" }, el("p", { class: "ad-caption" }, summary.caption)),
      ),
      el(
        "div",
        { class: "site-config__id" },
        el("p", { class: "type-brand-label" }, summary.brand),
        el("h2", { class: "type-h2" }, title),
        el("p", { class: "type-body" }, summary.kind),
        code === null ? null : el("p", { class: "site-config__code type-body" }, `${say("code")} `, el("span", { class: "ad-tech" }, code)),
      ),
      readout(summary.rows),
      summary.lists.map((list) =>
        el(
          "section",
          { key: list.id, "aria-labelledby": `site-config-${list.id}` },
          el("h3", { id: `site-config-${list.id}`, class: "type-h3" }, list.title),
          el("ul", { class: "site-config__list type-body" }, list.items.map((item) => el("li", { key: item }, item))),
        ),
      ),
      summary.notes.map((note) => el("p", { key: note, class: "site-config__note ad-caption" }, icon("info", "ad-icon--sm"), el("span", {}, say("notInSource", { note })))),
      el("div", { class: "site-config__actions" }, kept(save), el("button", { type: "button", class: "ad-btn ad-btn--primary ad-btn--lg ad-btn--block" }, say("askAbout"))),
    );
  }

  /** The documents (Documents, with Downloads' list): one row per document, kept by its place. */
  const documentsView = (summary, enquiryHref) =>
    el(
      "section",
      { class: "site-config__documents", "aria-labelledby": "site-config-documents" },
      el("h3", { id: "site-config-documents", class: "type-h3" }, say("documents")),
      el(
        "ul",
        { class: "ad-downloads" },
        summary.downloads.map((item, index) =>
          el(
            "li",
            { key: index, class: "ad-download" },
            el("span", { class: "ad-download__type", "aria-hidden": "true" }, item.type),
            el("div", {}, el("p", { class: "ad-download__name" }, item.label), el("p", { class: "ad-download__meta" }, metaLine(item))),
            downloadAction(item, enquiryHref),
          ),
        ),
      ),
    );

  /** The selection bar (SelectionBar): the picture, the name, the code (else the kind), and the link back to the summary. */
  function barView(summary, visible) {
    const image = summary.image === null || summary.image === undefined ? null : summary.image;
    return el(
      "div",
      { class: "site-selectionbar", role: "region", "aria-label": say("yourSelection"), hidden: !visible },
      el("div", { class: "site-selectionbar__thumb" }, image === null ? null : picture({ src: image.src, alt: "", width: image.width, height: image.height, loading: "lazy" })),
      el("div", { class: "site-selectionbar__text" }, el("p", { class: "ad-caption" }, summary.title), el("p", { class: "ad-tech" }, summary.code !== null && summary.code !== undefined ? summary.code : summary.kind)),
      el("a", { class: "ad-btn ad-btn--secondary", href: `#${lib.SUMMARY_ID}` }, say("seeSelection")),
    );
  }

  /** The tab stop the options plan (useRovingRadioGroup): the chosen option when it can be chosen, else the first that can. */
  function plannedTabStop(options, chosen) {
    const available = options.filter((option) => option.status !== "unavailable");
    if (available.some((option) => option.value === chosen)) return chosen;
    return available.length > 0 ? available[0].value : null;
  }

  /**
   * An option list (OptionList): the option group's fieldset whose legend repeats the choice (OptionGroup), around
   * hairline-ruled rows that are a radio group with a roving tab stop (AFD.ui.radioGroup: arrows choose, wrapping,
   * Home and End, unavailable rows skipped). The parent holds the choice: a row chosen tells it (onValueChange), and the
   * list shows what the next `update({ value })` gives. `fieldset` is the server's (null: a new one); no option draws
   * nothing. Returns { node, update(props) }.
   */
  function optionList(fieldset, initial) {
    const props = { ...initial };
    const legend = fieldset === null ? null : fieldset.querySelector(":scope > legend");
    const legendId = legend !== null && legend.id ? legend.id : newId("ol");
    let part = null;
    let anchor = null;
    let group = null;
    let syncing = false;
    let rows = [];

    const optionsNow = () => (Array.isArray(props.options) ? props.options.filter((option) => option !== null && typeof option === "object") : []);

    function view() {
      const options = optionsNow();
      const chosen = props.value === undefined ? null : props.value;
      const stop = plannedTabStop(options, chosen);
      const found = options.find((option) => option.value === chosen);
      const choice = found !== undefined && found.name !== undefined && found.name !== null ? String(found.name) : "";
      return el(
        "fieldset",
        { class: "ad-optiongroup" },
        el("legend", { id: legendId }, `${props.legend} `, el("output", {}, choice)),
        el(
          "div",
          { class: "site-optionlist", role: "radiogroup", "aria-labelledby": legendId },
          options.map((option) => {
            const row = el(
              "button",
              {
                key: option.value,
                type: "button",
                class: "site-optionlist__row",
                role: "radio",
                "aria-checked": option.value === chosen ? "true" : "false",
                "aria-disabled": option.status === "unavailable" ? "true" : null,
                tabindex: option.value === stop ? "0" : "-1",
              },
              el("span", {}, option.name),
              option.note === undefined ? null : el("span", { class: "ad-caption" }, option.note),
              icon("check", "site-optionlist__check"),
            );
            row.value = option.value;
            return row;
          }),
        ),
      );
    }

    const radiosOf = (tree) => (tree.children[1] === undefined ? [] : tree.children[1].children.map((row) => ({ value: row.value, element: row.dom })));
    const listElement = () => (part === null ? null : part.element.querySelector(':scope > [role="radiogroup"]'));

    /** The radio group's behaviour on the list's rows; a row it chooses tells the parent, unless the parent's value moved it. */
    function wire() {
      const list = listElement();
      if (list === null) return;
      group = AFD.ui.radioGroup(list, {
        onChange(radio) {
          if (syncing) return;
          const entry = rows.find((candidate) => candidate.element === radio);
          if (entry !== undefined && typeof props.onValueChange === "function") props.onValueChange(entry.value);
        },
      });
    }

    /** The radio group holds the row of the parent's value. */
    function sync() {
      if (group === null) return;
      const entry = rows.find((candidate) => candidate.value === props.value);
      if (entry === undefined || group.value === entry.element) return;
      syncing = true;
      try {
        group.select(entry.element);
      } finally {
        syncing = false;
      }
    }

    function render() {
      if (optionsNow().length === 0) {
        if (part !== null && anchor === null) {
          anchor = d.createComment("");
          part.element.replaceWith(anchor);
        }
        return;
      }
      const tree = view();
      if (part === null) {
        create(tree);
        part = { tree, element: tree.dom };
        wire();
      } else {
        patch(part.tree, tree);
        part.tree = tree;
      }
      rows = radiosOf(tree);
      if (anchor !== null) {
        anchor.replaceWith(part.element);
        anchor = null;
      }
      sync();
    }

    if (fieldset !== null && optionsNow().length > 0) {
      const tree = view();
      if (bind(tree, fieldset)) {
        settle(tree);
        part = { tree, element: fieldset };
      } else {
        create(tree);
        part = { tree, element: tree.dom };
        if (fieldset.parentNode !== null) fieldset.parentNode.replaceChild(tree.dom, fieldset);
      }
      rows = radiosOf(tree);
      wire();
    } else {
      render();
      if (part === null) anchor = d.createComment("");
    }

    return {
      get node() {
        return anchor !== null ? anchor : part.element;
      },
      update(next) {
        Object.assign(props, next !== null && typeof next === "object" ? next : {});
        render();
      },
    };
  }

  /**
   * The steps (Steps): one div.config-group per step, kept by the step's id, holding the step's swatch group
   * (AFD.parts) or option list. Returns { draw(steps) }.
   */
  function stepsOf(container, initial, onChoose) {
    const entries = new Map();
    const kindOf = (step) => (step.display === "list" ? "list" : "swatch");
    const groupProps = (step) => ({ legend: step.legend, options: step.options, value: step.value === undefined ? null : step.value, size: step.size });
    const onValueChange = (id) => (value) => onChoose(id, value);

    /** A step's group: bound to the server's fieldset in `box`, or drawn anew into it. */
    function place(box, step) {
      const fieldset = box.querySelector(":scope > fieldset.ad-optiongroup");
      if (kindOf(step) === "list") {
        const handle = optionList(fieldset, { ...groupProps(step), onValueChange: onValueChange(step.id) });
        if (handle.node.parentNode !== box) box.replaceChildren(handle.node);
        return handle;
      }
      const props = { ...groupProps(step), onValueChange: onValueChange(step.id) };
      const driven = fieldset === null ? null : AFD.parts.swatchGroup(fieldset, props);
      if (driven !== null) {
        // A group something else drove first keeps its handle: the step's props, its callback with them, are given anew.
        driven.update(props);
        return driven;
      }
      const handle = AFD.parts.drawSwatchGroup(props);
      box.replaceChildren(handle.node);
      return handle;
    }

    const boxes = Array.from(container.children).filter((child) => child.matches("div.config-group"));
    initial.forEach((step, index) => {
      let box = boxes[index];
      if (box === undefined) {
        box = AFD.ui.h("div", { class: "config-group" });
        container.append(box);
      }
      entries.set(step.id, { kind: kindOf(step), box, handle: place(box, step) });
    });
    for (const extra of boxes.slice(initial.length)) extra.remove();

    function draw(steps) {
      const wanted = new Set(steps.map((step) => step.id));
      for (const [id, entry] of entries) {
        if (wanted.has(id)) continue;
        entry.box.remove();
        entries.delete(id);
      }
      let following = null;
      const ordered = steps.map((step) => {
        let entry = entries.get(step.id);
        if (entry !== undefined && entry.kind !== kindOf(step)) {
          entry.box.replaceChildren();
          entry.kind = kindOf(step);
          entry.handle = place(entry.box, step);
        } else if (entry !== undefined) entry.handle.update(groupProps(step));
        else {
          const box = AFD.ui.h("div", { class: "config-group" });
          entry = { kind: kindOf(step), box, handle: place(box, step) };
          entries.set(step.id, entry);
        }
        return entry.box;
      });
      for (let index = ordered.length - 1; index >= 0; index -= 1) {
        const box = ordered[index];
        if (box.parentNode !== container || box.nextSibling !== following) container.insertBefore(box, following);
        following = box;
      }
    }

    return { draw };
  }

  // ------------------------------------------------------------------------------------------------------------------
  // A configurator (ItacaConfigurator, OctoXConfigurator).

  const KINDS = {
    ItacaConfigurator: { keys: () => lib.ITACA_KEYS, resolve: lib.resolveItaca, steps: lib.itacaSteps, summary: lib.itacaSummary, choose: lib.chooseItaca },
    OctoXConfigurator: { keys: () => lib.OCTO_KEYS, resolve: lib.resolveOcto, steps: lib.octoSteps, summary: lib.octoSummary, choose: lib.chooseOcto },
  };

  const readQuery = () => lib.parseQuery(w.location.search);

  function initConfigurator(root, kind) {
    const props = AFD.island(root);
    if (props === null || props.data === null || typeof props.data !== "object" || typeof props.path !== "string") return;
    const { data, path, enquiryHref } = props;
    const text = configuratorText();

    /** What the component renders for a query: its steps and its summary (the logic's), or null when the data fails it. */
    function viewOf(query) {
      try {
        const resolved = kind.resolve(data, query);
        return { steps: kind.steps(data, resolved, text), summary: kind.summary(data, resolved, text, path) };
      } catch {
        return null;
      }
    }

    const summaryElement = root.querySelector(":scope > .site-config__summary");
    const stepsElement = root.querySelector(":scope > .site-config__steps");
    const documentsElement = root.querySelector(":scope > .site-config__documents");
    const barElement = root.querySelector(":scope > .site-selectionbar");
    const actions = summaryElement === null ? null : summaryElement.querySelector(":scope > .site-config__actions");
    const save = actions === null ? null : actions.querySelector(":scope > button:first-child");
    const ask = actions === null ? null : actions.querySelector(":scope > button:last-child");
    if (summaryElement === null || stepsElement === null || documentsElement === null || barElement === null || save === null || ask === null || save === ask) return;

    // The server drew the page for an empty query: each part is bound to that state, then drawn for the address's.
    let view = viewOf({});
    if (view === null) return;
    let barVisible = false;

    const summaryPart = drawn(summaryElement, summaryView(view.summary, save));
    const documentsPart = drawn(documentsElement, documentsView(view.summary, enquiryHref));
    const barPart = drawn(barElement, barView(view.summary, barVisible));
    const steps = stepsOf(stepsElement, view.steps, choose);

    function render(next) {
      const nextView = viewOf(next);
      if (nextView === null) return;
      view = nextView;
      summaryPart.draw(summaryView(view.summary, save));
      steps.draw(view.steps);
      documentsPart.draw(documentsView(view.summary, enquiryHref));
      barPart.draw(barView(view.summary, barVisible));
      // The save toggle (SaveToggle, secondary, the actions' width) holds the selection as it now stands.
      if (AFD.saved !== undefined && typeof AFD.saved.toggle === "function") AFD.saved.toggle(save, { variant: "secondary", block: true, item: view.summary.save });
    }

    /**
     * A choice (the component's choose and use-query's update): the logic's selection after it, written into the address
     * over the current entry, the page's other parameters and the hash kept; then the page follows the address.
     */
    function choose(stepId, value) {
      const key = kind.keys().find((entry) => entry === stepId);
      if (key === undefined) return;
      // The query is the address's as it stands (React's store reads it after every change of the history).
      let selection;
      try {
        selection = kind.choose(data, readQuery(), key, value);
        const next = lib.withQuery(w.location.search, { ...selection });
        w.history.replaceState(w.history.state, "", `${w.location.pathname}${next}${w.location.hash}`);
      } catch {
        return;
      }
      render(readQuery());
    }

    // Back and forward follow the address (use-query.ts listens to popstate).
    w.addEventListener("popstate", () => render(readQuery()));

    // «Ask about it»: the selection goes to the page's enquiry form, as prefillEnquiry sends it.
    ask.addEventListener("click", () => {
      if (AFD.enquiry !== undefined && AFD.enquiry !== null && typeof AFD.enquiry.prefill === "function") AFD.enquiry.prefill({ type: "info", context: [view.summary.enquiry], focus: true });
    });

    // The selection bar shows while the configurator is on screen and its summary is not (SelectionBar's useBarVisible).
    const container = d.getElementById(lib.CONFIG_ID);
    const summaryNode = d.getElementById(lib.SUMMARY_ID);
    if (container !== null && summaryNode !== null && typeof w.IntersectionObserver === "function") {
      const on = { container: false, summary: false };
      const observer = new w.IntersectionObserver((entries) => {
        for (const entry of entries) {
          if (entry.target === container) on.container = entry.isIntersecting;
          if (entry.target === summaryNode) on.summary = entry.isIntersecting;
        }
        const visible = on.container && !on.summary;
        if (visible === barVisible) return;
        barVisible = visible;
        barPart.draw(barView(view.summary, barVisible));
      });
      observer.observe(container);
      observer.observe(summaryNode);
    }

    // The browser's query applies once the page runs, as useSyncExternalStore's client snapshot does after hydration.
    render(readQuery());
  }

  function start() {
    const roots = Object.keys(KINDS).flatMap((name) => Array.from(d.querySelectorAll(`[data-afd="${name}"]`)).map((root) => ({ root, kind: KINDS[name] })));
    if (roots.length === 0) {
      AFD.configurator.ready = true;
      return;
    }
    let started = false;
    const begin = () => {
      if (started || !hasWords()) return false;
      started = true;
      for (const { root, kind } of roots) initConfigurator(root, kind);
      AFD.configurator.ready = true;
      return true;
    };
    AFD.ui.withWords(() => {
      if (begin()) return;
      // The words did not load: the configurators wait for the visitor's first sign of use to ask for them again.
      const again = () => {
        for (const type of ["pointerover", "focusin", "touchstart"]) d.removeEventListener(type, again, true);
        AFD.messages().then(begin, () => undefined);
      };
      for (const type of ["pointerover", "focusin", "touchstart"]) d.addEventListener(type, again, { capture: true, passive: true });
    });
  }

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
