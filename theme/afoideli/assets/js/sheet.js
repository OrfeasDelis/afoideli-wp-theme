/*
 * Afoi Deli theme: sheet.js, loaded on the product sheet (records with FinishLinkProvider, SheetStage, SheetOptions,
 * SheetAxes), after parts.js. The product sheet's behaviour (components/templates/product, components/site/FinishLink):
 *
 * - One selection shared by the stage and the finishes (FinishLinkProvider, finish-link.ts): a finish chosen shows its
 *   photograph on the stage, or the status line says it has none; a photograph chosen in the gallery selects the
 *   finish that shows it; the stage opens on the first finish's photograph, or on the product's own first one with no
 *   finish chosen (`opens: "product"`).
 * - The stage (SheetStage): with several photographs, the gallery (AFD.parts.gallery) and under it the record's
 *   caption of the photograph shown; the placeholder and the one photograph do not change.
 * - The finishes (SheetOptions): one swatch group per option group (AFD.parts.swatchGroup), all holding the one
 *   selection; choosing the finish already chosen brings its photograph back after a thumbnail showed another; the
 *   status line in the words of site.finishLink. Then the articles sold separately, each group holding its own choice.
 * - The finishes chosen one part at a time (SheetAxes, finish-axes.ts).
 *
 * The rules are the site's own (AFD.lib.sheet); this file holds the state and draws what changes. Classic script,
 * defer, after core.js, parts.js and gen/sheet.js; nothing throws when an element or its props are missing.
 */
(() => {
  "use strict";

  const d = document;
  const AFD = window.AFD;
  if (AFD === undefined || AFD.ui === undefined || AFD.parts === undefined || AFD.sheet !== undefined) return;
  const lib = AFD.lib && AFD.lib.sheet;
  if (lib === undefined) return;
  AFD.sheet = { started: true };

  const t = (key, values) => {
    const value = AFD.t(key, values);
    return typeof value === "string" ? value : String(value.textContent || "");
  };

  /** The sheet's caption of the photograph shown (SheetStage's Caption): a paragraph after the gallery, or none. */
  function captionAfter(anchor) {
    const next = anchor.nextElementSibling;
    let paragraph = next !== null && next.matches("p.fb-product-caption") ? next : null;
    return (text) => {
      if (text === undefined || text === null) {
        if (paragraph !== null) paragraph.remove();
        paragraph = null;
        return;
      }
      if (paragraph === null) {
        paragraph = d.createElement("p");
        paragraph.className = "fb-product-caption";
        anchor.after(paragraph);
      }
      if (paragraph.textContent !== String(text)) paragraph.textContent = String(text);
    };
  }

  /** Sets a paragraph's text when it differs. */
  function setText(element, text) {
    if (element !== null && element.textContent !== text) element.textContent = text;
  }

  /** The stage with several photographs: the gallery holds the shared selection's photograph, the caption follows it. */
  function initStage(element, sheet) {
    const props = AFD.island(element);
    const pictures = props !== null && Array.isArray(props.pictures) ? props.pictures : [];
    if (pictures.length < 2) return null;
    const gallery = AFD.parts.gallery(element, {
      images: pictures,
      className: props.contain ? "fb-product-gallery site-gallery--contain" : "fb-product-gallery",
      current: sheet.link.image,
      onCurrentChange: sheet.chooseImage,
    });
    if (gallery === null) return null;
    const caption = captionAfter(gallery.element);
    return (link) => {
      gallery.update({ current: link.image });
      caption(pictures[link.image] ? pictures[link.image].caption : undefined);
    };
  }

  /** Whether a radio stands before the status line, among the finishes' groups; there is none without a finish group. */
  const beforeStatus = (radio, status) => status !== null && (radio.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

  /** The finishes' groups and the status line, then the articles sold separately. */
  function initOptions(element, sheet) {
    const props = AFD.island(element);
    const groups = props !== null && Array.isArray(props.groups) ? props.groups : [];
    const separate = props !== null && Array.isArray(props.separate) ? props.separate : [];
    if (groups.length === 0 && separate.length === 0) return null;
    const count = groups.length + separate.length;
    const fieldsets = Array.from(element.querySelectorAll(":scope > fieldset.ad-optiongroup"));
    const status = groups.length === 0 ? null : element.querySelector(":scope > p.fb-product-status");
    const display = (group) => lib.groupDisplay(count, group.options.length);
    const finishGroups = groups
      .map((group, position) =>
        fieldsets[position] === undefined
          ? null
          : AFD.parts.swatchGroup(fieldsets[position], { legend: group.legend, options: group.options, ...display(group), value: sheet.link.finish, onValueChange: sheet.chooseFinish }),
      )
      .filter((handle) => handle !== null);
    separate.forEach((group, position) => {
      const fieldset = fieldsets[groups.length + position];
      if (fieldset !== undefined) AFD.parts.swatchGroup(fieldset, { legend: group.legend, options: group.options, ...display(group), defaultValue: null });
    });
    // A group reports a choice only when it changes. A click, or Space or Enter, on the checked radio of a finish group
    // (before the status line) chooses that finish again, so its photograph comes back after a thumbnail showed another;
    // read before the group handles the click, while the radio still shows the choice the visitor saw.
    element.addEventListener(
      "click",
      (event) => {
        const checked = event.target instanceof Element ? event.target.closest('[role="radio"][aria-checked="true"]') : null;
        if (checked !== null && element.contains(checked) && sheet.link.finish !== null && beforeStatus(checked, status)) sheet.chooseFinish(sheet.link.finish);
      },
      true,
    );
    return (link) => {
      for (const handle of finishGroups) handle.update({ value: link.finish });
      setText(status, link.notice === null ? "" : t(`site.finishLink.${link.notice.kind}`, { finish: link.notice.finish }));
    };
  }

  /** The finishes chosen one part at a time: one group of names per part, the readout under them. */
  function initAxes(element, sheet) {
    const props = AFD.island(element);
    const model = props !== null && props.model !== null && typeof props.model === "object" ? props.model : null;
    if (model === null || !Array.isArray(model.axes) || !Array.isArray(model.finishes)) return null;
    const parts = Array.isArray(props.parts) ? props.parts : undefined;
    const fieldsets = Array.from(element.querySelectorAll(":scope > fieldset.ad-optiongroup"));
    const readout = element.querySelector(":scope > p.fb-product-axes__readout");
    // A choice of parts that names no listed finish, kept with the finish the shared selection held when it was made.
    let pending = null;

    function stateOf(link) {
      const linked = model.finishes.find((finish) => finish.id === link.finish) || model.finishes[0];
      const choice = pending !== null && pending.from === link.finish ? pending.parts : linked !== undefined ? linked.parts : [];
      return { choice, states: lib.axisStates(model, choice), picked: lib.axisChoice(model, choice) };
    }
    const legendOf = (axis) => {
      const fallback = t("site.product.axis", { number: String(axis + 1) });
      return parts !== undefined && parts.length === model.axes.length ? (parts[axis] !== undefined && parts[axis] !== null ? parts[axis] : fallback) : fallback;
    };
    const optionsOf = (states, axis) => (states[axis] || []).map((value) => ({ value: value.value, name: value.value, swatch: null, status: value.status }));

    let handles = [];
    function render(link) {
      const state = stateOf(link);
      handles.forEach((handle, axis) => {
        if (handle !== null) handle.update({ legend: legendOf(axis), options: optionsOf(state.states, axis), value: state.choice[axis] !== undefined ? state.choice[axis] : null });
      });
      const said = state.picked.finish === null ? t("ds.onRequest") : state.picked.note;
      setText(readout, said === undefined ? state.picked.name : `${state.picked.name} · ${said}`);
    }

    function choose(axis, value) {
      const now = stateOf(sheet.link);
      const next = now.choice.map((part, index) => (index === axis ? value : part));
      const found = lib.axisChoice(model, next);
      if (found.finish === null) {
        pending = { parts: next, from: sheet.link.finish };
        AFD.ui.withWords(() => render(sheet.link));
        return;
      }
      pending = null;
      sheet.chooseFinish(found.finish);
      AFD.ui.withWords(() => render(sheet.link));
    }

    const initial = stateOf(sheet.link);
    handles = model.axes.map((_, axis) =>
      fieldsets[axis] === undefined
        ? null
        : AFD.parts.swatchGroup(fieldsets[axis], {
            legend: legendOf(axis),
            options: optionsOf(initial.states, axis),
            value: initial.choice[axis] !== undefined ? initial.choice[axis] : null,
            onValueChange: (value) => choose(axis, value),
          }),
    );
    return render;
  }

  /** One sheet: the shared selection, and the stage, finishes and parts that follow it. */
  function initSheet(provider) {
    const props = AFD.island(provider);
    const finishes = props !== null && Array.isArray(props.finishes) ? props.finishes : null;
    if (finishes === null) return;
    const views = [];
    const sheet = {
      link: lib.initialLink(finishes, props.opens === "product" ? "product" : "finish"),
      chooseFinish(id) {
        follow(lib.chooseFinish(finishes, sheet.link, id));
      },
      chooseImage(position) {
        follow(lib.chooseImage(finishes, sheet.link, position));
      },
    };
    function follow(next) {
      if (next === sheet.link) return;
      sheet.link = next;
      AFD.ui.withWords(() => {
        for (const view of views) view(sheet.link);
      });
    }
    for (const stage of provider.querySelectorAll('[data-afd="SheetStage"]')) {
      const view = initStage(stage, sheet);
      if (view !== null) views.push(view);
    }
    for (const options of provider.querySelectorAll('[data-afd="SheetOptions"]')) {
      const view = initOptions(options, sheet);
      if (view !== null) views.push(view);
    }
    for (const axes of provider.querySelectorAll('[data-afd="SheetAxes"]')) {
      const view = initAxes(axes, sheet);
      if (view !== null) views.push(view);
    }
  }

  function start() {
    for (const provider of d.querySelectorAll('[data-afd="FinishLinkProvider"]')) initSheet(provider);
    AFD.sheet.ready = true;
  }

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
