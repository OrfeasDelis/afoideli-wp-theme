/*
 * Afoi Deli theme: parts.js, loaded before the page families that draw its pieces (SPEC 8.1, 8.2). window.AFD.parts:
 * the components several families share, as the Node site's React components draw and drive them.
 *
 * - The swatch group (components/ui/Swatch: SwatchGroup, Swatch, NameOption, OptionGroup, useOptionNote): an option
 *   group whose legend repeats the choice, around a radio group with a roving tab stop (useRovingRadioGroup): Tab enters
 *   at the chosen option, the arrow keys move and choose, wrapping, Home and End reach the ends, all skipping what cannot
 *   be chosen; past the limit, «Εμφάνιση όλων (n)» shows the rest; the three states (documented; unavailable: struck
 *   through, dimmed, aria-disabled, «Μη διαθέσιμο»; unknown: dashed, «Κατόπιν ερωτήματος» unless the option gives a
 *   note); a group whose options have no picture lists their names in a segmented control.
 * - The gallery (components/ui/Gallery, with the «Στη φωτογραφία» rows of components/ui/Shown): the stage, its counter,
 *   previous and next, thumbnails that are buttons with aria-current, ← and → while it has focus, the polite
 *   announcement.
 * - The technical table's disclosure (components/templates/collection/TechDisclosure.tsx) and the collection head's
 *   gallery (HeadGallery.tsx): wired here wherever the page holds one.
 *
 * Each piece drives the markup the server drew, or draws the same markup from the component's props, node for node.
 * Markup is described as React describes it, then bound to the server's element or created, and patched as React patches
 * it: only what changed, children kept by key, so an element keeps its identity (focus, a loaded picture) and the
 * attributes other scripts set on it (a picture's marks) stay. The rules the site keeps in plain TypeScript are
 * AFD.lib.parts (components/ui/Swatch/options.ts); the radio group's own rules live in its hook and are written here.
 *
 * Classic script, defer, after core.js and gen/parts.js; nothing throws when an element, its props or the site's words
 * are missing. It initialises once.
 */
(() => {
  "use strict";

  const w = window;
  const d = document;
  const AFD = w.AFD;
  if (AFD === undefined || AFD.ui === undefined || AFD.parts !== undefined) return;
  const lib = AFD.lib && AFD.lib.parts;
  if (lib === undefined) return;

  // ------------------------------------------------------------------------------------------------------------------
  // Markup as React describes it: el(tag, attributes, ...children). `key` keeps a child among its siblings across
  // patches; `style` is an object of CSS properties, patched one property at a time as React does.

  const SVG_NS = "http://www.w3.org/2000/svg";
  const SVG_TAGS = new Set(["svg", "path", "circle"]);

  /** Children as React renders them: nested lists flattened, nothing for null, false and "", adjacent text joined. */
  function items(children) {
    const out = [];
    for (const child of children.flat(Infinity)) {
      if (child === null || child === undefined || child === false || child === true || child === "") continue;
      if (typeof child === "object") {
        out.push(child);
        continue;
      }
      const last = out[out.length - 1];
      if (last !== undefined && last.text !== undefined) last.text += String(child);
      else out.push({ text: String(child), dom: null });
    }
    return out;
  }

  function el(tag, attributes, ...children) {
    const node = { tag, key: undefined, attrs: [], children: items(children), dom: null };
    for (const [name, value] of Object.entries(attributes || {})) {
      if (name === "key") node.key = value === null || value === undefined ? undefined : String(value);
      else if (name === "style") {
        if (value !== null && value !== undefined) node.attrs.push([name, value]);
      } else if (value !== null && value !== undefined && value !== false) node.attrs.push([name, value === true ? "" : String(value)]);
    }
    return node;
  }

  const styleText = (style) =>
    Object.entries(style)
      .map(([property, value]) => `${property}:${value}`)
      .join(";");

  /** A new DOM node for the description, its children drawn too. */
  function create(node) {
    if (node.text !== undefined) return (node.dom = d.createTextNode(node.text));
    const element = SVG_TAGS.has(node.tag) ? d.createElementNS(SVG_NS, node.tag) : d.createElement(node.tag);
    for (const [name, value] of node.attrs) element.setAttribute(name, name === "style" ? styleText(value) : value);
    for (const child of node.children) element.append(create(child));
    return (node.dom = element);
  }

  /** Binds the description to markup the server drew, node for node (as React hydrates); false when they differ. */
  function bind(node, dom) {
    if (node.text !== undefined) {
      if (dom.nodeType !== Node.TEXT_NODE) return false;
      node.dom = dom;
      return true;
    }
    if (dom.nodeType !== Node.ELEMENT_NODE || dom.localName !== node.tag) return false;
    const kids = Array.from(dom.childNodes).filter((child) => child.nodeType === Node.ELEMENT_NODE || (child.nodeType === Node.TEXT_NODE && child.data !== ""));
    if (kids.length !== node.children.length || !node.children.every((child, index) => bind(child, kids[index]))) return false;
    node.dom = dom;
    return true;
  }

  function patchStyle(dom, was, now) {
    for (const property of Object.keys(was || {})) if (now === null || !(property in now)) dom.style.removeProperty(property);
    for (const [property, value] of Object.entries(now || {})) if (was === null || was[property] !== value) dom.style.setProperty(property, value);
  }

  /** Applies what changed from one description to the next to the bound DOM; attributes neither names are left alone. */
  function patch(old, next) {
    const dom = old.dom;
    next.dom = dom;
    if (next.text !== undefined) {
      if (old.text !== next.text) dom.data = next.text;
      return;
    }
    const before = new Map(old.attrs);
    for (const [name, value] of next.attrs) {
      const was = before.has(name) ? before.get(name) : null;
      before.delete(name);
      if (name === "style") patchStyle(dom, was, value);
      else if (was !== value) dom.setAttribute(name, value);
    }
    for (const [name, was] of before) {
      if (name === "style") patchStyle(dom, was, null);
      else dom.removeAttribute(name);
    }
    patchChildren(dom, old.children, next.children);
  }

  /** A child's place among its siblings: its key, else its position and kind, as React matches unkeyed children. */
  const slotOf = (item, index) => (item.key !== undefined ? `key ${item.key}` : `${index} ${item.text !== undefined ? "#text" : item.tag}`);

  function patchChildren(parent, before, after) {
    const known = new Map(before.map((item, index) => [slotOf(item, index), item]));
    const kept = new Set();
    after.forEach((item, index) => {
      const old = known.get(slotOf(item, index));
      if (old !== undefined && !kept.has(old) && old.dom !== null && (old.text !== undefined) === (item.text !== undefined) && old.tag === item.tag) {
        kept.add(old);
        patch(old, item);
      } else create(item);
    });
    for (const item of before) if (!kept.has(item) && item.dom !== null) item.dom.remove();
    let following = null;
    for (let index = after.length - 1; index >= 0; index -= 1) {
      const node = after[index].dom;
      if (node.parentNode !== parent || node.nextSibling !== following) parent.insertBefore(node, following);
      following = node;
    }
  }

  // ------------------------------------------------------------------------------------------------------------------
  // The site's words, and what draws with them. A change a visitor makes is drawn once the words are there
  // (AFD.ui.withWords: at once when they are); a piece drawn before then is drawn again when they arrive.

  const t = (key, values) => {
    const value = AFD.t(key, values);
    return typeof value === "string" ? value : String(value.textContent || "");
  };
  const hasWords = () => AFD.t("ds.colour") !== "ds.colour";
  let wordsAnswered = false;
  /** Runs `fn` once the site's words are there, or failed to load (then with the keys as words): at once when known. */
  function withWords(fn) {
    if (wordsAnswered || hasWords()) {
      fn();
      return;
    }
    AFD.ui.withWords(() => {
      wordsAnswered = true;
      fn();
    });
  }

  /** The system's icons these pieces draw (components/ui/Icon/paths.ts). */
  const ICON_PATHS = {
    plus: [["path", { d: "M10 3.5v13M3.5 10h13" }]],
    "chevron-left": [["path", { d: "M12.25 5 7.25 10 12.25 15" }]],
    "chevron-right": [["path", { d: "M7.75 5 12.75 10 7.75 15" }]],
  };
  const icon = (name, className) =>
    el(
      "svg",
      { class: className ? `ad-icon ${className}` : "ad-icon", viewBox: "0 0 20 20", "aria-hidden": "true", focusable: "false" },
      ICON_PATHS[name].map(([tag, attributes]) => el(tag, attributes)),
    );

  /** next/image's <img> as the pack holds it (one file, no srcset or sizes: pack format 1), its address through AFD.media. */
  const picture = ({ src, alt, width, height, loading, position }) =>
    el("img", {
      alt,
      loading,
      width,
      height,
      decoding: "async",
      "data-nimg": "1",
      style: position ? { color: "transparent", "object-position": position } : { color: "transparent" },
      src: AFD.media(src),
    });

  const isElement = (value) => value instanceof Element;

  // ------------------------------------------------------------------------------------------------------------------
  // The swatch group.

  /** The line under an option's name (useOptionNote): its own note, else the words of its state. */
  function optionNote(option) {
    if (option === null || typeof option !== "object") return undefined;
    if (option.note) return String(option.note);
    if (option.status === "unavailable") return t("tpl.swatch.unavailable");
    return option.status === "unknown" ? t("ds.onRequest") : undefined;
  }

  /** A swatch (Swatch): the chip with the material picture, else an unknown option's plus, else nothing; the name. */
  function swatchView(option, size, radio, imageSizes) {
    const note = optionNote(option);
    const node = swatchMarkup(option, size, radio, imageSizes, note);
    node.value = option.value;
    return node;
  }

  function swatchMarkup(option, size, radio, imageSizes, note) {
    const status = option.status || "documented";
    const swatch = option.swatch && option.swatch.src ? option.swatch : null;
    const chip = swatch !== null ? picture({ src: swatch.src, alt: "", width: swatch.width, height: swatch.height, loading: imageSizes === undefined ? "eager" : "lazy" }) : status === "unknown" ? icon("plus", "ad-icon--sm") : null;
    const classes = ["ad-swatch", size ? `ad-swatch--${size}` : "", status === "unavailable" ? "ad-swatch--unavailable" : "", status === "unknown" ? "ad-swatch--unknown" : ""];
    return el(
      "button",
      {
        key: `radio ${option.value}`,
        type: "button",
        role: "radio",
        class: classes.filter(Boolean).join(" "),
        "aria-checked": radio.checked ? "true" : "false",
        tabindex: radio.tabStop ? "0" : "-1",
        "aria-disabled": radio.unavailable ? "true" : null,
      },
      el("span", { class: "ad-swatch__chip" }, chip),
      el("span", { class: "ad-swatch__name" }, option.name, note ? el("span", { class: "ad-swatch__note" }, note) : null),
    );
  }

  /** An option listed by its name (NameOption); an unavailable one keeps its reason in its accessible name. */
  function nameOptionView(option, radio) {
    const node = nameOptionMarkup(option, radio, optionNote(option));
    node.value = option.value;
    return node;
  }

  function nameOptionMarkup(option, radio, note) {
    const attributes = {
      key: `radio ${option.value}`,
      type: "button",
      role: "radio",
      "aria-checked": radio.checked ? "true" : "false",
      "aria-disabled": radio.unavailable ? "true" : null,
      tabindex: radio.tabStop ? "0" : "-1",
    };
    if (option.status === "unavailable" && note) return el("button", { ...attributes, "aria-label": `${option.name} · ${note}` }, option.name);
    return el("button", attributes, note ? `${option.name} · ${note}` : option.name);
  }

  /** Each distinct reason the unavailable options give, once, under a group of names (UnavailableNotes). */
  function unavailableNotes(options) {
    const notes = [...new Set(options.filter((option) => option.status === "unavailable").map(optionNote).filter(Boolean))];
    return notes.length === 0 ? null : el("p", { class: "ad-optiongroup__note", "aria-hidden": "true" }, notes.join(" "));
  }

  const MOVES = { ArrowRight: "next", ArrowDown: "next", ArrowLeft: "previous", ArrowUp: "previous", Home: "first", End: "last" };
  const REACH_ATTRIBUTES = ["hidden", "disabled", "aria-disabled", "style", "class"];

  const isUnavailable = (radio) => radio.matches(":disabled") || radio.getAttribute("aria-disabled") === "true";
  /** Whether a radio can be chosen (useRovingRadioGroup): available, not in hidden markup, drawn; a group not yet in the page is taken as drawn. */
  const canChoose = (radio) => !isUnavailable(radio) && radio.closest("[hidden]") === null && (!radio.isConnected || AFD.ui.isRendered(radio));

  /** The radio an arrow key, Home or End moves to from position `from` (-1: none has focus), skipping what cannot be chosen. */
  function destination(radios, from, move) {
    if (move === "first") return radios.find(canChoose);
    if (move === "last") return [...radios].reverse().find(canChoose);
    const step = move === "next" ? 1 : -1;
    const count = radios.length;
    const start = from >= 0 ? from : step > 0 ? -1 : count;
    for (let distance = 1; distance <= count; distance += 1) {
      const radio = radios[(((start + step * distance) % count) + count) % count];
      if (canChoose(radio)) return radio;
    }
    return undefined;
  }

  /** The tab stop the options plan: the chosen option when it can be chosen, else the first that can. */
  function plannedTabStop(options, chosen) {
    const available = lib.radioOptions(options).filter((option) => option.disabled !== true);
    if (available.some((option) => option.value === chosen)) return chosen;
    return available.length > 0 ? available[0].value : null;
  }

  /** A group's options as the server drew them, for a group driven without its props: each value is its position, from "0". */
  function optionsFromMarkup(fieldset) {
    const radios = Array.from(fieldset.querySelectorAll('[role="radiogroup"] [role="radio"]'));
    return radios.map((radio, position) => {
      const value = String(position);
      if (!radio.classList.contains("ad-swatch")) {
        const name = radio.textContent || "";
        if (!isUnavailable(radio)) return { value, name, swatch: null, status: "documented" };
        const label = radio.getAttribute("aria-label");
        const option = { value, name, swatch: null, status: "unavailable" };
        if (label !== null && label.startsWith(`${name} · `)) option.note = label.slice(name.length + 3);
        return option;
      }
      const nameElement = radio.querySelector(":scope > .ad-swatch__name");
      const noteElement = nameElement === null ? null : nameElement.querySelector(":scope > .ad-swatch__note");
      const name = nameElement === null ? "" : Array.from(nameElement.childNodes).filter((child) => child.nodeType === Node.TEXT_NODE).map((child) => child.data).join("");
      const image = radio.querySelector(":scope > .ad-swatch__chip > img");
      const status = radio.classList.contains("ad-swatch--unavailable") ? "unavailable" : radio.classList.contains("ad-swatch--unknown") ? "unknown" : "documented";
      const option = {
        value,
        name,
        swatch: image === null ? null : { src: image.getAttribute("src") || "", width: Number(image.getAttribute("width")), height: Number(image.getAttribute("height")), alt: "" },
        status,
      };
      if (noteElement !== null) option.note = noteElement.textContent || "";
      return option;
    });
  }

  /** The props a group drawn by the server shows, read from its markup: legend, size, limit, whether its chips load lazily. */
  function shapeFromMarkup(fieldset) {
    const legend = fieldset.querySelector(":scope > legend");
    const lead = legend === null ? "" : Array.from(legend.childNodes).filter((child) => child.nodeType === Node.TEXT_NODE).map((child) => child.data).join("");
    const first = fieldset.querySelector('[role="radiogroup"] > .ad-swatch');
    const size = first === null ? undefined : first.classList.contains("ad-swatch--sm") ? "sm" : first.classList.contains("ad-swatch--lg") ? "lg" : undefined;
    const group = fieldset.querySelector(':scope > [role="radiogroup"]');
    const shown = group === null ? 0 : group.querySelectorAll(':scope > [role="radio"]').length;
    const all = group === null ? 0 : group.querySelectorAll('[role="radio"]').length;
    const image = fieldset.querySelector(".ad-swatch__chip > img");
    const shape = { legend: lead.replace(/ $/u, ""), size, max: group !== null && group.querySelector(":scope > .ad-swatches__rest") !== null ? shown : Math.max(all, 1) };
    if (image !== null && image.getAttribute("loading") === "lazy") shape.imageSizes = image.getAttribute("sizes") || "";
    return shape;
  }

  const groupHandles = new WeakMap();
  let generated = 0;
  /** An id in the theme's own pattern (afd-<letters><number>), for the parts this file draws. */
  const newId = (prefix) => `afd-${prefix}${(generated += 1)}`;

  /** The props given, without those left undefined (React reads an undefined prop as one not given). */
  const given = (props) => Object.fromEntries(Object.entries(props !== null && typeof props === "object" ? props : {}).filter(([, value]) => value !== undefined));

  /** The limit a group's props give, when it is one: a positive whole number (the component throws on any other). */
  const limitOf = (max) => (Number.isInteger(max) && max >= 1 ? max : undefined);

  /**
   * A swatch group: `fieldset` is the group the server drew (null: draw a new one), `initial` its props. Returns its
   * handle.
   */
  function makeSwatchGroup(fieldset, initial) {
    const props = fieldset !== null && !Array.isArray(initial.options) ? { ...shapeFromMarkup(fieldset), ...initial, options: optionsFromMarkup(fieldset) } : { ...initial };
    const optionsNow = () => (Array.isArray(props.options) ? props.options.filter((option) => option !== null && typeof option === "object") : []);
    /** The choice the group holds while the consumer does not (no `value`). */
    let held = null;
    const controlled = () => props.value !== undefined;
    const chosenNow = () => (controlled() ? props.value : held);
    let restOpen = false;
    let tabStop = null;
    let legendId = null;
    let tree = null;
    let root = null;
    let anchor = null;
    let radios = [];
    const valueOf = new WeakMap();

    /** The group as SwatchGroup draws it for a state: the chosen value, the tab stop, whether the rest is shown. */
    function view(state) {
      const options = optionsNow();
      const radio = (option) => ({ checked: option.value === state.chosen, unavailable: option.status === "unavailable", tabStop: option.value === state.stop });
      const found = options.find((option) => option.value === state.chosen);
      const choice = found !== undefined && found.name !== undefined && found.name !== null ? String(found.name) : "";
      let body;
      if (lib.listsNamesOnly(options)) {
        body = [
          el("div", { key: "names", class: "ad-segmented", role: "radiogroup", "aria-labelledby": legendId }, options.map((option) => nameOptionView(option, radio(option)))),
          unavailableNotes(options),
        ];
      } else {
        const { shown, rest } = lib.splitAtMax(options, limitOf(props.max));
        const swatch = (option) => swatchView(option, props.size, radio(option), props.imageSizes);
        body = el(
          "div",
          { key: "swatches", class: "ad-swatches", role: "radiogroup", "aria-labelledby": legendId },
          shown.map(swatch),
          rest.length > 0
            ? [
                el("div", { key: "rest", class: "ad-swatches__rest", hidden: !state.restOpen, style: { display: "contents" } }, rest.map(swatch)),
                el(
                  "button",
                  { key: "more", type: "button", class: "ad-btn ad-btn--ghost ad-swatches__more", "aria-expanded": state.restOpen ? "true" : "false" },
                  t("tpl.swatchGroup.showAll", { count: String(options.length) }),
                ),
              ]
            : null,
        );
      }
      return el("fieldset", { class: "ad-optiongroup" }, el("legend", { id: legendId }, `${props.legend || t("ds.colour")} `, el("output", {}, choice)), body);
    }

    /** The radios of a drawing, in order, each with its value and element. */
    function collectRadios(node, out) {
      if (node.value !== undefined) out.push({ value: node.value, element: node.dom });
      else if (node.children !== undefined) for (const child of node.children) collectRadios(child, out);
      return out;
    }

    function draw(state) {
      tabStop = state.stop;
      const next = view(state);
      if (tree === null) create(next);
      else patch(tree, next);
      tree = next;
      root = next.dom;
      radios = collectRadios(next, []);
      for (const entry of radios) valueOf.set(entry.element, entry.value);
    }

    /** The tab stop the page allows: the planned radio when it can be chosen there, else the first radio that can be. */
    function reachableTabStop(planned) {
      const entry = radios.find((candidate) => candidate.value === planned);
      if (entry !== undefined && canChoose(entry.element)) return planned;
      const first = radios.find((candidate) => canChoose(candidate.element));
      return first === undefined ? planned : first.value;
    }

    /**
     * Draws the current state. The tab stop is planned on the chosen option, then moved off it when the page does not let
     * it take focus (it waits in the hidden rest), as the hook's check after each render does. A group with no option
     * draws nothing: an empty comment keeps its place.
     */
    function commit() {
      const options = optionsNow();
      if (options.length === 0) {
        restOpen = false;
        if (anchor === null && root.parentNode !== null) {
          anchor = d.createComment("");
          root.replaceWith(anchor);
        }
        return;
      }
      if (lib.splitAtMax(options, limitOf(props.max)).rest.length === 0 || lib.listsNamesOnly(options)) restOpen = false;
      const chosen = chosenNow();
      const planned = plannedTabStop(options, chosen);
      draw({ chosen, stop: planned, restOpen });
      if (anchor !== null) {
        if (anchor.parentNode !== null) anchor.replaceWith(root);
        anchor = null;
      }
      const reachable = reachableTabStop(planned);
      if (reachable !== tabStop) draw({ chosen, stop: reachable, restOpen });
    }

    const render = () => withWords(commit);

    /** A choice, as the hook's select: held when the group holds it; the consumer is told when the value changes. */
    function select(next) {
      const chosen = chosenNow();
      if (!controlled()) held = next;
      if (next !== chosen && typeof props.onValueChange === "function") props.onValueChange(next);
      render();
    }

    const radiogroup = () => root.querySelector(':scope > [role="radiogroup"]');

    function onKeyDown(event) {
      const group = radiogroup();
      if (group === null || !isElement(event.target) || !group.contains(event.target)) return;
      // Only keys from a radio move the choice: «Εμφάνιση όλων» sits in the group too.
      if (event.target.closest('[role="radio"]') === null) return;
      const move = MOVES[event.key];
      if (move === undefined || event.altKey || event.ctrlKey || event.metaKey) return;
      const all = Array.from(group.querySelectorAll('[role="radio"]'));
      const from = all.findIndex((radio) => radio.contains(event.target));
      const radio = destination(all, from, move);
      const value = radio === undefined ? undefined : valueOf.get(radio);
      if (radio === undefined || value === undefined) return;
      event.preventDefault();
      select(value);
      const entry = radios.find((candidate) => candidate.value === value);
      (entry !== undefined && entry.element.isConnected ? entry.element : radio).focus();
    }

    function onClick(event) {
      const group = radiogroup();
      if (group === null || !isElement(event.target) || !group.contains(event.target)) return;
      const more = event.target.closest(".ad-swatches__more");
      if (more !== null && group.contains(more)) {
        restOpen = !restOpen;
        render();
        return;
      }
      const radio = event.target.closest('[role="radio"]');
      if (radio === null || !group.contains(radio) || isUnavailable(radio)) return;
      const value = valueOf.get(radio);
      if (value !== undefined) select(value);
    }

    const options = optionsNow();
    if (fieldset !== null) {
      // Bound to the server's group in the state its markup shows; then drawn in the state the props give.
      const legend = fieldset.querySelector(":scope > legend");
      legendId = legend !== null && legend.id ? legend.id : newId("sg");
      const marked = Array.from(fieldset.querySelectorAll(':scope > [role="radiogroup"] [role="radio"]'));
      const valueAt = (radio) => (radio === undefined ? null : marked.indexOf(radio) < options.length ? options[marked.indexOf(radio)].value : null);
      const more = fieldset.querySelector(':scope > [role="radiogroup"] > .ad-swatches__more');
      held = valueAt(marked.find((radio) => radio.getAttribute("aria-checked") === "true"));
      restOpen = more !== null && more.getAttribute("aria-expanded") === "true";
      const served = { chosen: held, stop: valueAt(marked.find((radio) => radio.getAttribute("tabindex") === "0")), restOpen };
      const bound = view(served);
      if (marked.length === options.length && bind(bound, fieldset)) {
        tree = bound;
        root = fieldset;
        tabStop = served.stop;
        radios = collectRadios(bound, []);
        for (const entry of radios) valueOf.set(entry.element, entry.value);
      } else {
        // The props do not describe this markup: the group is drawn anew from them, in its place.
        draw(served);
        if (fieldset.parentNode !== null) fieldset.parentNode.replaceChild(root, fieldset);
      }
      if (options.length === 0) {
        anchor = d.createComment("");
        root.replaceWith(anchor);
      }
    } else {
      legendId = newId("sg");
      held = props.defaultValue === undefined ? lib.firstChoice(options) : props.defaultValue;
      draw({ chosen: chosenNow(), stop: null, restOpen });
      if (options.length === 0) anchor = d.createComment("");
    }
    commit();
    if (fieldset === null && !hasWords()) render();

    root.addEventListener("keydown", onKeyDown);
    root.addEventListener("click", onClick);
    // The tab stop is checked again whenever the group's markup changes what can be chosen.
    new MutationObserver(() => {
      const current = optionsNow();
      if (current.length === 0) return;
      const reachable = reachableTabStop(plannedTabStop(current, chosenNow()));
      if (reachable !== tabStop) draw({ chosen: chosenNow(), stop: reachable, restOpen });
    }).observe(root, { subtree: true, childList: true, attributeFilter: REACH_ATTRIBUTES });

    const handle = Object.freeze({
      /** The fieldset, or null while the group has no option to show. */
      get element() {
        return optionsNow().length === 0 ? null : root;
      },
      /** What stands in the page for the group: the fieldset, or an empty comment that keeps its place while it shows nothing. */
      get node() {
        return anchor !== null ? anchor : root;
      },
      get value() {
        return chosenNow();
      },
      get options() {
        return optionsNow();
      },
      select,
      update(next) {
        Object.assign(props, next !== null && typeof next === "object" ? next : {});
        render();
      },
    });
    groupHandles.set(root, handle);
    return handle;
  }

  /**
   * Drives a swatch group the page holds: `target` is its fieldset (.ad-optiongroup) or an element inside it; `props` the
   * component's props (SwatchGroup's: legend, options, size, max, defaultValue, value, onValueChange, imageSizes). Without
   * `options` they are read from the markup. Null when there is no group.
   */
  function swatchGroup(target, props) {
    if (!isElement(target)) return null;
    const fieldset = target.closest("fieldset.ad-optiongroup") || (target.matches("fieldset") ? target : target.querySelector("fieldset.ad-optiongroup"));
    if (fieldset === null || fieldset.querySelector('[role="radiogroup"]') === null) return null;
    const known = groupHandles.get(fieldset);
    if (known !== undefined) return known;
    return makeSwatchGroup(fieldset, given(props));
  }

  /** Draws a new swatch group from the component's props; the handle's `node` is what the consumer puts in the page. */
  function drawSwatchGroup(props) {
    return makeSwatchGroup(null, given(props));
  }

  // ------------------------------------------------------------------------------------------------------------------
  // The «Στη φωτογραφία» rows (Shown) and the gallery.

  /** What a photograph shows, one row per product: its role, its name (linked to its page when it has one), the size. */
  function shownView(rows) {
    const list = Array.isArray(rows) ? rows.filter((row) => row !== null && typeof row === "object") : [];
    if (list.length === 0) return null;
    const roleLabel = (role) => {
      const key = `ds.roles.${role}`;
      const words = t(key);
      return words === key ? role : words;
    };
    return el(
      "div",
      { class: "ad-shown" },
      el("p", { class: "ad-shown__title" }, t("ds.shownIn")),
      el(
        "ul",
        {},
        list.map((row) =>
          el(
            "li",
            { key: `${row.role} ${row.product} ${row.size || ""}` },
            el("span", { class: "ad-shown__role" }, roleLabel(row.role)),
            el("span", {}, row.href ? el("a", { href: AFD.url(row.href) }, row.product) : row.product, row.size ? [" ", el("span", { class: "ad-tech" }, row.size)] : null),
          ),
        ),
      ),
    );
  }

  /** The «Στη φωτογραφία» list as an element, or null for no rows. */
  function shown(rows) {
    const node = shownView(rows);
    return node === null ? null : create(node);
  }

  const STEPS = { ArrowRight: 1, ArrowLeft: -1 };
  const galleryHandles = new WeakMap();

  /** A gallery's images as the server drew them, for a gallery driven without its props (no «Στη φωτογραφία» rows). */
  function imagesFromMarkup(root) {
    return Array.from(root.querySelectorAll(":scope > .ad-gallery__thumbs .ad-gallery__thumb")).map((thumb) => {
      const image = thumb.querySelector("img");
      const label = thumb.getAttribute("aria-label") || "";
      const cut = label.indexOf(": ");
      return {
        image: {
          src: image === null ? "" : image.getAttribute("src") || "",
          width: image === null ? 0 : Number(image.getAttribute("width")),
          height: image === null ? 0 : Number(image.getAttribute("height")),
          alt: cut === -1 ? "" : label.slice(cut + 2),
        },
      };
    });
  }

  function makeGallery(element, initial) {
    const props = { ...initial };
    if (element !== null && !Array.isArray(props.images)) props.images = imagesFromMarkup(element);
    if (element !== null && props.className === undefined) {
      props.className = Array.from(element.classList)
        .filter((name) => name !== "ad-gallery")
        .join(" ");
    }
    const imagesNow = () => (Array.isArray(props.images) ? props.images.filter((entry) => entry !== null && typeof entry === "object" && entry.image) : []);
    const wrap = (index, total) => ((index % total) + total) % total;
    let own = 0;
    let announcement = "";
    let tree = null;
    let root = null;

    function currentNow() {
      const total = imagesNow().length;
      const value = props.current !== undefined ? Number(props.current) : own;
      return total === 0 || !Number.isInteger(value) ? 0 : Math.min(Math.max(value, 0), total - 1);
    }

    function view(state) {
      const images = imagesNow();
      const total = images.length;
      const { image } = images[state.current];
      return el(
        "div",
        { class: props.className ? `ad-gallery ${props.className}` : "ad-gallery", tabindex: "-1", "aria-roledescription": t("tpl.gallery.roleDescription") },
        el(
          "div",
          { class: "ad-gallery__stage" },
          picture({ src: image.src, alt: image.alt, width: image.width, height: image.height, loading: "eager", position: image.position }),
          el("span", { class: "ad-gallery__counter", "aria-hidden": "true" }, `${state.current + 1} / ${total}`),
          el(
            "div",
            { class: "ad-gallery__nav" },
            el("button", { type: "button", class: "ad-iconbtn", "aria-label": t("ds.prev") }, icon("chevron-left")),
            el("button", { type: "button", class: "ad-iconbtn", "aria-label": t("ds.next") }, icon("chevron-right")),
          ),
        ),
        el(
          "div",
          { class: "ad-gallery__thumbs", role: "list" },
          images.map((entry, position) =>
            el(
              "div",
              { key: String(position), role: "listitem" },
              el(
                "button",
                {
                  type: "button",
                  class: "ad-gallery__thumb",
                  "aria-current": position === state.current ? "true" : "false",
                  "aria-label": t("tpl.gallery.imageLabel", { index: String(position + 1), total: String(total), alt: entry.image.alt }),
                },
                picture({ src: entry.image.src, alt: "", width: entry.image.width, height: entry.image.height, loading: "lazy" }),
              ),
            ),
          ),
        ),
        el("div", { class: "ad-figcaption" }, shownView(images[state.current].shown)),
        el("p", { class: "ad-sr", "aria-live": "polite" }, state.announcement),
      );
    }

    function commit() {
      if (imagesNow().length === 0 || root === null) return;
      const next = view({ current: currentNow(), announcement });
      patch(tree, next);
      tree = next;
    }

    const render = () => withWords(commit);

    /** The visitor moves to an image: the gallery follows when it holds the choice, the consumer is told, the move announced. */
    function show(index) {
      const images = imagesNow();
      if (images.length === 0) return;
      const next = wrap(Math.trunc(Number(index)) || 0, images.length);
      if (props.current === undefined) own = next;
      if (typeof props.onCurrentChange === "function") props.onCurrentChange(next);
      withWords(() => {
        const shownNow = imagesNow();
        if (next < shownNow.length) announcement = t("tpl.gallery.imageLabel", { index: String(next + 1), total: String(shownNow.length), alt: shownNow[next].image.alt });
        commit();
      });
    }

    function onKeyDown(event) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const step = STEPS[event.key];
      if (step === undefined) return;
      event.preventDefault();
      show(currentNow() + step);
    }

    function onClick(event) {
      if (!isElement(event.target)) return;
      const button = event.target.closest("button");
      if (button === null || !root.contains(button)) return;
      const nav = button.closest(".ad-gallery__nav");
      if (nav !== null && nav.parentElement !== null && nav.parentElement.parentElement === root) {
        const position = Array.from(nav.querySelectorAll(":scope > button")).indexOf(button);
        if (position === 0) show(currentNow() - 1);
        else if (position === 1) show(currentNow() + 1);
        return;
      }
      if (button.classList.contains("ad-gallery__thumb")) {
        const position = Array.from(root.querySelectorAll(":scope > .ad-gallery__thumbs .ad-gallery__thumb")).indexOf(button);
        if (position >= 0) show(position);
      }
    }

    const images = imagesNow();
    if (images.length === 0) return null;
    if (element !== null) {
      const thumbs = Array.from(element.querySelectorAll(":scope > .ad-gallery__thumbs .ad-gallery__thumb"));
      const marked = thumbs.findIndex((thumb) => thumb.getAttribute("aria-current") === "true");
      const live = element.querySelector(":scope > p.ad-sr[aria-live]");
      own = marked >= 0 && marked < images.length ? marked : 0;
      announcement = live === null ? "" : live.textContent || "";
      const served = view({ current: own, announcement });
      if (thumbs.length === images.length && bind(served, element)) {
        tree = served;
        root = element;
      } else {
        // The props do not describe this markup: the gallery is drawn anew from them, in its place.
        tree = view({ current: currentNow(), announcement });
        root = create(tree);
        if (element.parentNode !== null) element.parentNode.replaceChild(root, element);
      }
    } else {
      own = 0;
      tree = view({ current: currentNow(), announcement });
      root = create(tree);
      if (!hasWords()) render();
    }
    commit();

    root.addEventListener("keydown", onKeyDown);
    root.addEventListener("click", onClick);

    const handle = Object.freeze({
      element: root,
      get current() {
        return currentNow();
      },
      get images() {
        return imagesNow();
      },
      show,
      update(next) {
        if (next !== null && typeof next === "object") Object.assign(props, next);
        render();
      },
    });
    galleryHandles.set(root, handle);
    return handle;
  }

  /**
   * Drives a gallery the page holds: `target` is its root (.ad-gallery) or an element inside it; `props` the component's
   * props (Gallery's: images, className, current, onCurrentChange). Null when there is no gallery or no image.
   */
  function gallery(target, props) {
    if (!isElement(target)) return null;
    const root = target.closest(".ad-gallery") || target.querySelector(".ad-gallery");
    if (root === null) return null;
    const known = galleryHandles.get(root);
    if (known !== undefined) return known;
    return makeGallery(root, given(props));
  }

  /** Draws a new gallery from the component's props; null without an image. */
  function drawGallery(props) {
    return makeGallery(null, given(props));
  }

  // ------------------------------------------------------------------------------------------------------------------
  // The technical table's disclosure and the collection head's gallery, wired wherever the page holds them.

  const disclosures = new WeakMap();

  /** The technical table's disclosure (TechDisclosure): its button opens and closes the panel it controls (useDisclosure). */
  function techDisclosure(target) {
    if (!isElement(target)) return null;
    const box = target.closest(".fb-collection-disclosure") || target.querySelector(".fb-collection-disclosure");
    const button = box === null ? null : box.querySelector(":scope > div > h3 > button.ad-accordion__btn[aria-controls]");
    if (button === null) return null;
    const known = disclosures.get(button);
    if (known !== undefined) return known;
    const handle = AFD.ui.disclosure(button);
    disclosures.set(button, handle);
    return handle;
  }

  /** Keeps a caption paragraph right after `anchor`: drawn, rewritten or removed as its text comes and goes. */
  function captionAfter(anchor, className) {
    let paragraph = anchor.nextElementSibling !== null && anchor.nextElementSibling.matches(`p.${className}`) ? anchor.nextElementSibling : null;
    return (text) => {
      if (text === undefined || text === null || text === "") {
        if (paragraph !== null) paragraph.remove();
        paragraph = null;
        return;
      }
      if (paragraph === null) {
        paragraph = d.createElement("p");
        paragraph.className = className;
        anchor.after(paragraph);
      }
      if (paragraph.textContent !== String(text)) paragraph.textContent = String(text);
    };
  }

  const headGalleries = new WeakMap();

  /** The collection head's photographs (HeadGallery): the gallery, and the record's caption of the photograph shown under it. */
  function headGallery(target) {
    if (!isElement(target)) return null;
    const stage = target.closest('[data-afd="HeadGallery"]') || target.querySelector('[data-afd="HeadGallery"]');
    if (stage === null) return null;
    const known = headGalleries.get(stage);
    if (known !== undefined) return known;
    const props = AFD.island(stage);
    const images = props !== null && Array.isArray(props.images) ? props.images : null;
    const root = stage.querySelector(":scope > .ad-gallery");
    if (images === null || images.length === 0 || root === null) return null;
    const caption = captionAfter(root, "fb-collection-caption");
    let control = null;
    control = gallery(root, {
      images,
      className: "fb-collection-gallery",
      current: Math.max(
        0,
        Array.from(root.querySelectorAll(":scope > .ad-gallery__thumbs .ad-gallery__thumb")).findIndex((thumb) => thumb.getAttribute("aria-current") === "true"),
      ),
      onCurrentChange(index) {
        control.update({ current: index });
        caption(images[index] ? images[index].caption : undefined);
      },
    });
    if (control === null) return null;
    const handle = Object.freeze({ element: stage, gallery: control });
    headGalleries.set(stage, handle);
    return handle;
  }

  AFD.parts = Object.freeze({ swatchGroup, drawSwatchGroup, gallery, drawGallery, shown, optionNote, techDisclosure, headGallery });

  function start() {
    for (const box of d.querySelectorAll("div.ad-accordion.fb-collection-disclosure")) techDisclosure(box);
    for (const stage of d.querySelectorAll('[data-afd="HeadGallery"]')) headGallery(stage);
  }

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
