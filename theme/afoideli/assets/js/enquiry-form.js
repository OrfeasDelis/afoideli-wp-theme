/*
 * Afoi Deli theme: enquiry-form.js, loaded on pages whose record holds LiveEnquiryForm (SPEC 8.1). The site's enquiry
 * form, which sends (components/ui/EnquiryForm: LiveEnquiryForm.tsx and useLiveEnquiryForm.ts, with the parts they
 * draw: FormErrorSummary, RequestTypes, ContextField, CarriedFields, SelectFields, TextField, ConsentField, SubmitRow,
 * ResultNotice), on the pack's markup. Its state is the site's own (form-state.ts, compiled into AFD.lib.enquiry): each
 * action goes through the site's reducer, and the form is drawn from the state as React draws it, the same elements,
 * classes, ARIA attributes and words.
 *   - A submit is checked with the rules the server applies again (live-checks.ts); a failed check fills the error
 *     summary, which takes focus. A valid one marks the button busy, waits out what is left of the form's minimum time
 *     (MIN_FILL_MS) since its token came, then sends the form's data to the theme's route (SPEC 6.1).
 *   - The answer is the site's result: a notice that takes focus (sent, not sent and why, with the showrooms' phones and
 *     the email address where the site gives them), or the summary for fields the server refused. A sent request empties
 *     the form, which starts again as the page gave it. A call that fails on its way reads as not sent; a route the
 *     site no longer has (the theme changed since the page was opened) has its own notice («changed»).
 *   - The token that dates the form is asked of the route when the visitor first touches the form: a page may come from
 *     a cache, so the pack's form carries none (the Node server writes one into each page it draws).
 *   - An error clears as soon as its field is fixed and is checked again when the field is left.
 *   - What the page attaches stands as removable chips; removing one hands focus on. An enquiry action
 *     (AFD.enquiry.prefill, the site's prefillEnquiry) sets the type, attaches what it carries as a choice made on the
 *     page and chooses an offered showroom, and moves focus when it asks. On Contact the form attaches the saved list and
 *     follows it; Contact's address presets the request type, the showroom and the category (?type=, ?showroom=,
 *     ?category=), as the server draws them. The compact band of a record's page opens at the page's own #enquiry links
 *     and on a page opened at #enquiry.
 * What the visitor typed is sent as the browser's multipart encoding would send it (line breaks as CRLF), urlencoded so
 * that every field keeps its place. Classic script, defer, after core.js; nothing throws when an element, a word or a
 * route is missing.
 */
(() => {
  "use strict";

  const w = window;
  const d = document;
  const AFD = w.AFD;
  if (AFD === undefined || AFD.ui === undefined || AFD.lib === undefined || AFD.lib.enquiry === undefined || AFD.enquiry !== undefined) return;
  const lib = AFD.lib.enquiry;
  const { h, setAttr, withWords } = AFD.ui;
  const LANG = AFD.config.lang === "en" ? "en" : "el";
  const ROUTES = AFD.config.enquiry !== null && typeof AFD.config.enquiry === "object" && typeof AFD.config.enquiry.send === "string" ? AFD.config.enquiry : null;

  /** Every field the site's form checks (useLiveEnquiryForm.ts, LIVE_CHECKED). */
  const LIVE_CHECKED = ["type", "showroom", "role", "name", "email", "phone", "area", "message", "consent"];
  /** The page's own form, where its enquiry links lead (LIVE_PERMALINK). */
  const PERMALINK = "#enquiry";
  /** Each label's message key (live-checks.ts, LABEL_KEYS). */
  const LABEL_KEYS = { showroom: "showroom", role: "role", name: "name", email: "email", phone: "phone", area: "area", message: "message" };
  /** Each answer's tone, and the outcomes after which a visitor is shown another way to reach the business (ResultNotice). */
  const TONES = { sent: "success", unconfigured: "neutral", early: "neutral", expired: "neutral", failed: "error", refused: "error", limited: "error", busy: "error", unknownItem: "error", changed: "error", uncertain: "neutral" };
  const WITH_CONTACTS = new Set(["unconfigured", "failed", "refused", "limited", "busy", "uncertain"]);
  const TONE_ICONS = { neutral: "info", success: "check", error: "alert" };
  const forms = [];

  /**
   * The ways to reach the business when a request is not sent: each showroom's phones and the email address, from the
   * frame's EnquirySiteProvider (the shell data); null when the site gives none.
   */
  let contacts = null;
  let contactsLoad = null;
  /** Whether a form draws as it starts (Contact's preset and saved list, a band opened at #enquiry): ready waits for it. */
  let startDraws = false;
  /** Reads them, once, when a visitor first touches a form or an answer comes. */
  function loadContacts() {
    if (contactsLoad === null) {
      contactsLoad = AFD.shell().then(
        (shell) => {
          const value = shell && shell.EnquirySiteProvider && shell.EnquirySiteProvider.value;
          contacts = value && value.contacts && typeof value.contacts === "object" ? value.contacts : null;
        },
        () => {
          contactsLoad = null;
        },
      );
    }
    return contactsLoad;
  }

  const t = (key, values) => AFD.t(key, values);

  /** An icon of the site's set (components/ui/Icon), drawn from its shapes. */
  function icon(name) {
    const shapes = lib.ICON_SHAPES[name] || [];
    return h(
      "svg",
      { class: "ad-icon", viewBox: "0 0 20 20", "aria-hidden": "true", focusable: "false" },
      shapes.map((shape) => (shape.shape === "circle" ? h("circle", { cx: shape.cx, cy: shape.cy, r: shape.r }) : h("path", { d: shape.d, fill: shape.fill }))),
    );
  }

  /** The message that says how to fix a field's problem, in the page's language (live-checks.ts, useProblemWords). */
  function problemWords(field, problem) {
    if (field === "type") return t("site.enquiry.errorType");
    if (field === "consent") return t("tpl.enquiryForm.errorConsent");
    const label = t(`tpl.enquiryForm.${LABEL_KEYS[field]}`);
    switch (problem) {
      case "consent":
        return t("tpl.enquiryForm.errorConsent");
      case "email":
        return t("tpl.enquiryForm.errorEmail");
      case "required":
        return t("tpl.enquiryForm.errorRequired", { field: String(label).toLocaleLowerCase(LANG) });
      case "long":
        return t("site.enquiry.errorLong", { field: label, max: lib.TEXT_FIELDS.includes(field) ? lib.FIELD_LIMITS[field] : 0 });
      case "characters":
        return t("site.enquiry.errorCharacters", { field: label });
      case "choice":
        return t("site.enquiry.errorChoice", { field: label });
      default:
        return "";
    }
  }

  /** The items a page attaches are the page's own record, unless they say what they are (useLiveEnquiryForm.ts, asKind). */
  const asKind = (items, kind) => (Array.isArray(items) ? items.map((item) => (item.kind === undefined ? { ...item, kind } : item)) : items);

  /** An attached item as the form sends it: what it is, and a choice's or a saved item's address (CarriedFields.tsx). */
  function carriedItem(item) {
    const kind = item.kind === undefined || item.kind === "category" ? "page" : item.kind;
    return JSON.stringify(kind === "page" || item.href === undefined ? { kind } : { kind, href: item.href });
  }
  /** A choice or a saved item with no address cannot be named by the server: it is shown, never sent (CarriedFields.tsx). */
  const isSendable = (item) => item.kind === undefined || item.kind === "page" || item.kind === "category" || item.href !== undefined;

  /** Text as the browser's multipart encoding sends it: every line break CRLF (the form's data as the Node server reads it). */
  const crlf = (text) => String(text).replace(/\r\n|\r|\n/gu, "\r\n");

  /** What the visitor entered, as the site's answer gives it back (lib/mail/enquiry.ts, enteredValues). */
  function enteredValues(pairs) {
    const text = (key) => {
      const pair = pairs.find(([name]) => name === key);
      return pair === undefined ? "" : pair[1];
    };
    return {
      type: text("type"),
      showroom: text("showroom"),
      role: text("role"),
      name: text("name"),
      email: text("email"),
      phone: text("phone"),
      area: text("area"),
      message: text("message"),
      consent: text("consent") === "on",
    };
  }

  // The token: asked of the route once, when the visitor first touches a form; every form of the page shares it, as
  // they share the page on the Node site.
  const token = { value: "", at: null, load: null, listeners: new Set() };
  function setToken(value) {
    token.value = value;
    token.at = Date.now();
    for (const listener of token.listeners) listener(value);
  }
  function askToken() {
    if (token.value !== "") return Promise.resolve(token.value);
    if (ROUTES === null || typeof ROUTES.token !== "string") return Promise.resolve("");
    if (token.load !== null) return token.load;
    token.load = fetch(ROUTES.token, { credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" } })
      .then((response) => (response.ok ? response.json() : null))
      .then(
        (answer) => {
          token.load = null;
          if (answer !== null && typeof answer === "object" && typeof answer.token === "string" && token.value === "") setToken(answer.token);
          return token.value;
        },
        () => {
          token.load = null;
          return "";
        },
      );
    return token.load;
  }

  /** The answer of a call to the route: the site's result, or what the browser can tell of a call that never got one. */
  function call(pairs) {
    if (ROUTES === null) return Promise.resolve(lib.NOT_SENT);
    const body = new URLSearchParams();
    for (const [name, value] of pairs) body.append(name, value);
    return fetch(ROUTES.send, { method: "POST", credentials: "same-origin", cache: "no-store", headers: { Accept: "application/json" }, body }).then(
      (response) =>
        response.json().then(
          (answer) => {
            // A route the site no longer has: the page was opened before the theme changed (form-result.ts, CHANGED).
            if (response.status === 404 && answer !== null && typeof answer === "object" && answer.code === "rest_no_route") return lib.CHANGED;
            return response.ok && answer !== null && typeof answer === "object" && typeof answer.outcome === "string" ? answer : lib.NOT_SENT;
          },
          () => lib.NOT_SENT,
        ),
      () => lib.NOT_SENT,
    );
  }

  /**
   * Focus that waits for what the change starts, as useFocusAfterRender moves it once React has drawn the change: React
   * draws a visitor's change and runs its effects before the event's own default action (following a link to #enquiry),
   * so the focus moves in a microtask, once the handler has drawn the change, and not after the link was followed.
   */
  const focusLater = (target) =>
    // After the draw the change asked for, which waits for the site's words when they are not loaded yet.
    withWords(() =>
      queueMicrotask(() => {
        const element = target();
        if (element instanceof HTMLElement && element.isConnected) element.focus();
      }),
    );

  /** Contact's preset, from its address (components/pages/contact-preset.ts): a value given once, and one the site offers. */
  function contactPreset(props, categories) {
    const query = new URLSearchParams(w.location.search);
    const one = (key) => {
      const values = query.getAll(key);
      return values.length === 1 ? values[0] : undefined;
    };
    const type = one("type");
    const showroom = one("showroom");
    const categoryId = one("category");
    const label = categoryId !== undefined && categories !== null && Object.hasOwn(categories, categoryId) ? categories[categoryId] : null;
    return {
      ...(type !== undefined && lib.isEnquiryType(type) ? { type } : {}),
      ...(showroom !== undefined && props.showrooms.some((room) => room.id === showroom) ? { showroom } : {}),
      ...(typeof label === "string" ? { category: { id: categoryId, label } } : {}),
    };
  }

  function initForm(form, props, preset) {
    const title = form.querySelector(":scope > h2[id$='-title']");
    if (title === null) return null;
    const formId = title.id.slice(0, -"-title".length);
    const byId = (part) => d.getElementById(`${formId}-${part}`);
    const live = props.live;
    const compact = live.compact === true;
    const summary = form.querySelector(":scope > .ad-notice--error:not([role])");
    const notice = form.querySelector(":scope > .ad-notice[role='status']");
    const chips = form.querySelector(".ad-field > ul.ad-chiprow");
    const contextField = chips === null ? null : chips.parentElement;
    const trap = form.querySelector(":scope > .ad-sr[aria-hidden='true']");
    const tokenInput = form.querySelector(":scope > input[type='hidden'][name='token']");
    const submitButton = form.querySelector(".ad-btnrow > button[type='submit']");
    if (summary === null || notice === null || chips === null || trap === null || tokenInput === null || submitButton === null) return null;

    // The props the form starts from: the page's, with what Contact's address presets (LiveEnquiryForm.tsx,
    // withCategory; ContactView.tsx: the type, the showroom).
    const category = preset.category ? [{ id: `category:${preset.category.id}`, label: preset.category.label, kind: "category", ref: preset.category.id }] : [];
    const init = {
      type: preset.type ?? props.type,
      context: [...category, ...(Array.isArray(props.context) ? props.context : [])],
      showroom: preset.showroom ?? props.showroom,
      showrooms: props.showrooms,
    };
    const pageType = init.type ?? "info";
    const resetInit = () => ({ ...init, context: asKind(init.context, "page"), ...(compact ? { type: null } : {}) });
    let state = lib.initialEnquiryFormState({ ...init, context: asKind(init.context, "page"), checked: LIVE_CHECKED, ...(compact ? { type: null } : {}) });
    let result = lib.IDLE;
    let timer = null;

    // What the server draws for a preset: the chosen radio's and option's own attributes.
    if (preset.type !== undefined) for (const radio of form.querySelectorAll("input[type='radio'][name='type']")) radio.defaultChecked = radio.value === preset.type;
    if (preset.showroom !== undefined) {
      const room = byId("room");
      if (room instanceof HTMLSelectElement) for (const option of room.options) option.defaultSelected = option.value === preset.showroom;
    }

    const dispatch = (action) => {
      state = lib.reduceEnquiryForm(state, action);
    };

    // ---- Drawing: each part as its component draws it from the state and the answer.

    /** FormErrorSummary: hidden until a failed submit; one link per problem to its field, kept by its address and words. */
    const summaryList = summary.querySelector(":scope > div > ul");
    let summaryItems = new Map();
    function drawSummary() {
      summary.hidden = !state.summaryShown;
      if (summaryList === null) return;
      const next = new Map();
      const wanted = state.summary.map(({ field, message }) => {
        const href = `#${formId}-${lib.controlPart(field)}`;
        const key = `${href} ${message}`;
        const element = summaryItems.get(key) || h("li", {}, h("a", { class: "ad-link", href }, message));
        next.set(key, element);
        return element;
      });
      summaryItems = next;
      if (wanted.length !== summaryList.children.length || wanted.some((element, position) => summaryList.children[position] !== element)) summaryList.replaceChildren(...wanted);
    }

    /** RequestTypes: the chosen type's radio is checked; none is in a compact band before a choice. */
    let syncContact;
    function drawTypes() {
      syncContact?.();
      for (const radio of form.querySelectorAll("input[type='radio'][name='type']")) {
        const checked = radio.value === state.type;
        if (radio.checked !== checked) radio.checked = checked;
      }
    }

    /** ContextField: a chip per attached item, or the hint; the note of items left out of the request. */
    const chipsById = new Map();
    function chip(item) {
      const button = h("button", { type: "button", class: "ad-chip ad-chip--context", "aria-label": t("tpl.enquiryForm.removeItem", { item: item.label }) }, item.label, icon("close"));
      return h("li", {}, button);
    }
    for (const [index, element] of Array.from(chips.children).entries()) {
      const item = state.context[index];
      if (item !== undefined && element.querySelector(":scope > button") !== null) chipsById.set(item.id, { element, label: item.label });
    }
    function drawContext() {
      if (state.context.length === 0) {
        chipsById.clear();
        const words = t(state.emptied ? "tpl.enquiryForm.noContextShort" : "tpl.enquiryForm.noContext");
        const only = chips.children.length === 1 ? chips.firstElementChild : null;
        if (only !== null && only.classList.contains("ad-field__hint")) {
          if (only.textContent !== words) only.textContent = words;
        } else chips.replaceChildren(h("li", { class: "ad-field__hint" }, words));
      } else {
        const wanted = state.context.map((item) => {
          let known = chipsById.get(item.id);
          if (known === undefined || known.label !== item.label) {
            known = { element: chip(item), label: item.label };
            chipsById.set(item.id, known);
          }
          return known.element;
        });
        for (const id of Array.from(chipsById.keys())) if (!state.context.some((item) => item.id === id)) chipsById.delete(id);
        for (const child of Array.from(chips.children)) if (!wanted.includes(child)) child.remove();
        wanted.forEach((element, position) => {
          if (chips.children[position] !== element) chips.insertBefore(element, chips.children[position] || null);
        });
      }
      let note = chips.nextElementSibling;
      if (note !== null && !(note.localName === "p" && note.classList.contains("ad-field__hint"))) note = null;
      if (state.leftOut > 0) {
        const words = t("site.enquiry.itemsLeftOut", { max: lib.ATTACHMENT_LIMITS.items, count: state.leftOut });
        if (note === null) chips.after(h("p", { class: "ad-field__hint" }, words));
        else if (note.textContent !== words) note.textContent = words;
      } else if (note !== null) note.remove();
    }

    /** CarriedFields: the token, and each sendable item as its hidden input, before the honeypot. */
    const carried = new Map();
    {
      const sendable = state.context.filter(isSendable);
      let input = trap.previousElementSibling;
      const found = [];
      while (input !== null && input.localName === "input" && (input.name === "item" || input.name === "category")) {
        found.unshift(input);
        input = input.previousElementSibling;
      }
      found.forEach((element, index) => {
        if (sendable[index] !== undefined) carried.set(sendable[index].id, element);
      });
    }
    function drawCarried() {
      if (tokenInput.value !== token.value) tokenInput.value = token.value;
      const sendable = state.context.filter(isSendable);
      const wanted = sendable.map((item) => {
        const name = item.kind === "category" ? "category" : "item";
        const value = item.kind === "category" ? item.ref ?? "" : carriedItem(item);
        let element = carried.get(item.id);
        if (element === undefined) {
          element = h("input", { type: "hidden", name, value });
          carried.set(item.id, element);
        } else if (element.value !== value) element.value = value;
        return element;
      });
      for (const [id, element] of carried) {
        if (!wanted.includes(element)) {
          element.remove();
          carried.delete(id);
        }
      }
      // In the state's order, right before the honeypot.
      let next = trap;
      for (const element of [...wanted].reverse()) {
        if (element.nextElementSibling !== next) next.before(element);
        next = element;
      }
    }

    /** A field's error line and its control's aria-invalid and aria-describedby (TextField, ConsentField, SelectFields). */
    function drawField(field, part, base) {
      const control = byId(part);
      const error = byId(`${part}-error`);
      const field_ = lib.fieldState(state, field);
      if (control !== null) {
        setAttr(control, "aria-describedby", lib.describedBy(base, `${formId}-${part}-error`, field_) ?? null);
        setAttr(control, "aria-invalid", field_.invalid ? "true" : null);
      }
      if (error !== null) {
        error.hidden = !field_.invalid;
        const span = error.querySelector(":scope > span");
        if (span !== null && span.textContent !== field_.message) span.textContent = field_.message;
      }
    }
    function drawFields() {
      const room = byId("room");
      if (room instanceof HTMLSelectElement && room.value !== state.showroom) room.value = state.showroom;
      drawField("showroom", "room", []);
      drawField("role", "role", []);
      drawField("name", "name", []);
      drawField("email", "email", [`${formId}-email-hint`]);
      drawField("phone", "phone", []);
      drawField("area", "area", []);
      drawField("message", "message", []);
      drawField("consent", "consent", [`${formId}-consent-error`]);
    }

    /** SubmitRow: the button marked busy while the request is on its way, and its words. */
    function drawSubmit() {
      setAttr(submitButton, "aria-busy", state.busy ? "true" : null);
      setAttr(submitButton, "aria-disabled", state.busy ? "true" : null);
      const label = submitButton.querySelector(":scope > span:not(.ad-spinner)");
      const words = t(state.busy ? "tpl.enquiryForm.sending" : "tpl.enquiryForm.submit");
      if (label !== null && label.textContent !== words) label.textContent = words;
    }

    /** ResultNotice: the answer, hidden until it comes, then a status region that takes focus. */
    let noticeKey = null;
    function drawNotice() {
      const outcome = result.outcome === "idle" || result.outcome === "invalid" ? "failed" : result.outcome;
      const shown = !state.busy && result.outcome !== "idle" && result.outcome !== "invalid";
      const tone = TONES[outcome] || "error";
      setAttr(notice, "class", tone === "neutral" ? "ad-notice" : `ad-notice ad-notice--${tone}`);
      notice.hidden = !shown;
      setAttr(notice, "tabindex", result.outcome === "idle" ? null : "-1");
      const sent = result.sent;
      let body;
      if (outcome !== "sent") body = t(`site.enquiry.${outcome}`, { submit: t("tpl.enquiryForm.submit") });
      else if (sent === undefined) body = t("site.enquiry.sentPlain");
      else {
        const type = t(`tpl.enquiryForm.${(lib.ENQUIRY_TYPE_MESSAGES[sent.type] || lib.ENQUIRY_TYPE_MESSAGES.info).title}`);
        body = sent.items.length === 0 ? t("site.enquiry.sentType", { type }) : t("site.enquiry.sentAbout", { type, items: sent.items.join(", ") });
      }
      const heading = t(outcome === "sent" ? "site.enquiry.sentTitle" : outcome === "uncertain" ? "site.enquiry.uncertainTitle" : "site.enquiry.notSentTitle");
      const withContacts = shown && contacts !== null && WITH_CONTACTS.has(outcome);
      const key = JSON.stringify([tone, heading, body, withContacts]);
      if (key === noticeKey) return;
      noticeKey = key;
      const parts = [h("p", { class: "ad-notice__title" }, heading), h("p", {}, body)];
      if (withContacts) {
        parts.push(
          h("p", {}, t("site.enquiry.contactUs")),
          h(
            "ul",
            { class: "site-enquiry__contacts" },
            (contacts.showrooms || []).map((room) =>
              h("li", {}, `${room.showroom}: `, (room.phones || []).map((phone, index) => h("span", {}, index > 0 ? ", " : null, h("a", { class: "ad-link ad-tech", href: phone.href }, phone.label)))),
            ),
            contacts.email === null || contacts.email === undefined ? null : h("li", {}, `${t("tpl.enquiryForm.email")}: `, h("a", { class: "ad-link", href: contacts.email.href }, contacts.email.label)),
          ),
        );
      }
      notice.replaceChildren(icon(TONE_ICONS[tone]), h("div", {}, parts));
    }

    /** What the answer gives back of the visitor's entries, as each field's own default (TextField, ConsentField). */
    function drawValues() {
      const values = result.values;
      for (const field of ["name", "email", "phone", "area"]) {
        const control = byId(field);
        const value = values === undefined ? "" : values[field];
        if (control instanceof HTMLInputElement && control.defaultValue !== value) control.defaultValue = value;
      }
      const message = byId("message");
      const text = values === undefined ? props.message ?? "" : values.message;
      if (message instanceof HTMLTextAreaElement && message.defaultValue !== text) message.defaultValue = text;
      const consent = byId("consent");
      if (consent instanceof HTMLInputElement && consent.defaultChecked !== (values !== undefined && values.consent)) consent.defaultChecked = values !== undefined && values.consent;
    }

    function draw() {
      drawSummary();
      drawTypes();
      drawContext();
      drawCarried();
      drawFields();
      drawSubmit();
      drawNotice();
    }
    const render = () => {
      if (api.ready === false) startDraws = true;
      withWords(draw);
    };

    // ---- Behaviour (useLiveEnquiryForm.ts).

    const chosenType = () => form.querySelector("input[type='radio'][name='type']:checked");

    function onAnswer(answer, pairs) {
      const { entered, ...rest } = answer;
      result = entered === true && answer.outcome !== "sent" ? { ...rest, values: enteredValues(pairs) } : rest;
      loadContacts().then(() => withWords(() => {
        drawValues();
        dispatch({ kind: "send-finished" });
        if (typeof answer.token === "string") setToken(answer.token);
        if (answer.outcome === "invalid") {
          dispatch({ kind: "submit-failed", messages: lib.problemMessages(Array.isArray(answer.problems) ? answer.problems : [], problemWords) });
          draw();
          focusLater(() => summary);
          return;
        }
        if (answer.outcome === "sent") {
          form.reset();
          dispatch({ kind: "reset", init: resetInit() });
        }
        draw();
        focusLater(() => notice);
      }));
    }

    function send(pairs) {
      timer = null;
      const sent = token.value === "" ? pairs : pairs.map(([name, value]) => (name === "token" && value === "" ? [name, token.value] : [name, value]));
      call(sent).then((answer) => onAnswer(answer, sent));
    }

    form.addEventListener("submit", (event) => {
      event.preventDefault();
      // A submit while the request is on its way is ignored, as the busy button ignores it.
      if (state.busy) return;
      withWords(() => {
        if (state.busy) return;
        const problems = lib.liveProblems(form);
        if (problems.length > 0) {
          dispatch({ kind: "submit-failed", messages: lib.problemMessages(problems, problemWords) });
          draw();
          focusLater(() => summary);
          return;
        }
        dispatch({ kind: "submit-started" });
        draw();
        const pairs = [];
        for (const [name, value] of new FormData(form)) if (typeof value === "string") pairs.push([crlf(name), crlf(value)]);
        askToken().then(() => {
          const wait = Math.max(0, (token.at ?? Date.now()) + lib.MIN_FILL_MS - Date.now());
          timer = setTimeout(() => send(pairs), wait);
        });
      });
    });

    // The checks as the visitor goes: an error clears once its field is fixed, and is checked again when it is left.
    const checkedField = (target) => {
      if (!(target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) || !form.contains(target)) return null;
      const field = target.name;
      return ["name", "email", "phone", "area", "message", "consent"].includes(field) && target.id === `${formId}-${field}` ? field : null;
    };
    const onChange = (event) => {
      const field = checkedField(event.target);
      if (field !== null && lib.fieldState(state, field).invalid && lib.controlProblem(field, event.target) === null) {
        dispatch({ kind: "check", field, message: null });
        render();
      }
    };
    form.addEventListener("input", onChange);
    form.addEventListener("change", (event) => {
      const target = event.target;
      if (target instanceof HTMLInputElement && target.type === "radio" && target.name === "type" && lib.isEnquiryType(target.value)) {
        dispatch({ kind: "type", type: target.value });
        render();
      } else if (target instanceof HTMLSelectElement && target.id === `${formId}-room`) {
        dispatch({ kind: "showroom", showroom: target.value });
        render();
      } else onChange(event);
    });
    form.addEventListener("focusout", (event) => {
      const field = checkedField(event.target);
      if (field === null || !lib.fieldState(state, field).invalid) return;
      withWords(() => {
        const problem = lib.controlProblem(field, event.target);
        dispatch({ kind: "check", field, message: problem === null ? null : problemWords(field, problem) });
        draw();
      });
    });

    // An attached item's chip removes it; focus goes to the chip in its place, the one before, or on to the showroom.
    chips.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest("button") : null;
      if (button === null || !chips.contains(button)) return;
      const items = Array.from(chips.children);
      const index = items.indexOf(button.parentElement);
      const item = state.context[index];
      if (item === undefined) return;
      dispatch({ kind: "remove", id: item.id });
      render();
      focusLater(() => {
        const buttons = Array.from(chips.querySelectorAll("button"));
        return buttons[Math.min(index, buttons.length - 1)] || byId("room");
      });
    });

    // The summary's links move focus to their field and leave the page's address as it is.
    summary.addEventListener("click", (event) => {
      const link = event.target instanceof Element ? event.target.closest("a[href^='#']") : null;
      if (link === null || !summary.contains(link)) return;
      event.preventDefault();
      const control = d.getElementById(link.getAttribute("href").slice(1));
      if (control !== null) control.focus();
    });

    // The token, when the visitor first touches the form.
    const touch = () => {
      for (const type of ["focusin", "pointerdown", "keydown", "input"]) form.removeEventListener(type, touch, true);
      askToken();
      loadContacts();
    };
    for (const type of ["focusin", "pointerdown", "keydown", "input"]) form.addEventListener(type, touch, { capture: true, passive: true });
    token.listeners.add(() => render());

    // The compact band opens at the page's own enquiry links, and on a page opened at #enquiry.
    if (compact) {
      if (w.location.hash === PERMALINK) {
        dispatch({ kind: "open", type: pageType });
        render();
      }
      d.addEventListener("click", (event) => {
        const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
        if (!(link instanceof HTMLAnchorElement) || link.hash !== PERMALINK || link.pathname !== w.location.pathname) return;
        dispatch({ kind: "open", type: pageType });
        render();
        // The site's buttons that are links (.ad-btn, components/ui/Button) are Next.js's links: a plain click on one to
        // #enquiry on the same page adds the address to the history and scrolls the band into view, without following
        // the fragment, which in Chromium would take focus from the request type (a fragment that cannot take focus
        // clears it). Other links (a.button in the content's words) are followed by the browser, as on the site.
        const nextLink = link.classList.contains("ad-btn") && !link.hasAttribute("download") && (link.target === "" || link.target === "_self");
        if (nextLink && !event.defaultPrevented && event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
          event.preventDefault();
          w.history.pushState(w.history.state, "", link.href);
          const band = d.getElementById(PERMALINK.slice(1));
          if (band !== null) band.scrollIntoView();
        }
        // Focus goes to the chosen type at once, as the site moves it before the link is followed, whether or not the
        // site's words have come for the draw: the radio is there, drawn checked when they come.
        const chosen = state.type;
        queueMicrotask(() => {
          const radio = Array.from(form.querySelectorAll("input[type='radio'][name='type']")).find((input) => input.value === chosen);
          if (radio !== undefined) radio.focus();
        });
      });
    }

    // On Contact, the saved list: attached once read, and followed while the page is open.
    const store = AFD.saved && AFD.saved.store ? AFD.saved.store : null;
    if (live.attachSaved === true && store !== null) {
      const attach = () => {
        dispatch({ kind: "saved", items: store.getSnapshot().flatMap((item) => lib.savedContextItem(item) ?? []) });
        render();
      };
      store.subscribe(attach);
      attach();
    } else if (preset.type !== undefined || preset.showroom !== undefined || preset.category !== undefined) render();

    const controller = {
      prefill(request) {
        if (request === null || typeof request !== "object") return;
        dispatch({ kind: "prefill", prefill: { ...request, context: asKind(request.context, "choice") }, showrooms: init.showrooms });
        render();
        if (request.focus === true) focusLater(() => (compact ? chosenType() : title));
      },
      get state() {
        return state;
      },
      get pending() {
        return timer !== null;
      },
    };
    const consent = form.querySelector(".ad-consent span");
    if (consent?.textContent.startsWith("[PLACEHOLDER] ")) consent.firstChild.textContent = consent.firstChild.textContent.replace("[PLACEHOLDER] ", "");
    if (AFD.config.key === "/contact") syncContact = contactLayout(form, controller);
    return controller;
  }

  /** A form posted before its script has started would leave the page: it waits instead (nothing is lost). */
  const hold = (event) => event.preventDefault();

  /** What the other files reach (SPEC 8.1). The script reads its own state from here, never back from window.AFD. */
  const api = {
    /** An enquiry action's request (the site's prefillEnquiry): every form of the page applies it. */
    prefill(request) {
      for (const form of forms) form.prefill(request);
    },
    forms,
    ready: false,
  };

  // Keep the pack's links, fields and native controls. Booking uses the same
  // prefill action as product enquiries, so it preserves an unfinished message.
  function contactLayout(form, controller) {
    const grid = form.closest(".contact-studio-grid");
    const intro = d.querySelector(".contact-intro");
    const heading = intro?.querySelector("h1");
    const rooms = grid?.querySelector("#showrooms");
    const direct = grid?.querySelector("aside > .site-contactlist");
    if (!heading || !rooms || !direct) return;
    const en = LANG === "en";
    const quick = h("div", { class: "contact-direct" }, heading, direct,
      h("a", { class: "room-jump", href: "#showrooms" }, en ? "Showrooms & phones ↓" : "Showrooms & τηλέφωνα ↓"));
    grid.prepend(quick);
    grid.append(rooms);
    intro.hidden = true;
    grid.querySelector("aside").hidden = true;
    grid.closest(".contact-studio").classList.add("contact-desk");
    grid.closest(".contact-studio").removeAttribute("id");
    form.id = "enquiry";
    for (const group of rooms.querySelectorAll(".site-contactgroup")) {
      const link = group.querySelector("h3 a");
      const address = group.querySelector("address");
      if (!link || !address) continue;
      const showroom = new URL(link.href).pathname.split("/").filter(Boolean).pop();
      if (!["peristeri", "kolonaki"].includes(showroom)) continue;
      const photo = h("a", { href: link.href, tabindex: "-1", "aria-hidden": "true", class: "room-photo" },
        h("img", { alt: "", src: AFD.config.theme + "/assets/img/showrooms/" + showroom + ".webp" }));
      const book = h("button", { type: "button", class: "room-book" }, en ? "Request appointment" : "Ζητήστε ραντεβού");
      book.addEventListener("click", () => {
        controller.prefill({ type: "showroom", showroom });
        form.scrollIntoView({ block: "start", behavior: w.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
        withWords(() => form.querySelector("input[name=type]:checked")?.focus({ preventScroll: true }));
      });
      const query = [...address.childNodes].map(node => node.textContent).join(" ");
      const map = h("a", { href: "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(query), target: "_blank", rel: "noopener" },
        en ? "Directions" : "Οδηγίες");
      const details = h("div", { class: "room-details" }, [...group.children], h("div", { class: "room-actions" }, book, map));
      group.append(photo, details);
    }
    const message = form.elements.namedItem("message");
    const prompts = en
      ? { info: "Which product, size or finish are you interested in?", samples: "Which materials or colours would you like to see?", project: "Tell us about the space, dimensions and timeline.", showroom: "Which days and times would suit you?" }
      : { info: "Ποιο προϊόν, διάσταση ή φινίρισμα σας ενδιαφέρει;", samples: "Ποια υλικά ή χρώματα θέλετε να δείτε;", project: "Πείτε μας για τον χώρο, τις διαστάσεις και το χρονοδιάγραμμα.", showroom: "Ποιες ημέρες και ώρες σας εξυπηρετούν;" };
    const sync = () => {
      if (message) message.placeholder = prompts[controller.state.type] || "";
    };
    sync();
    return sync;
  }

  function start() {
    AFD.enquiry = api;
    const contact = AFD.config.key === "/contact";
    const query = new URLSearchParams(w.location.search);
    const waits = [];
    for (const form of d.querySelectorAll('form[data-afd="LiveEnquiryForm"]')) {
      const props = AFD.island(form);
      if (props === null || typeof props !== "object" || props.live === null || typeof props.live !== "object" || !Array.isArray(props.showrooms)) continue;
      const begin = (labels) => {
        form.removeEventListener("submit", hold);
        const controller = initForm(form, props, contact ? contactPreset(props, labels) : {});
        if (controller !== null) forms.push(controller);
      };
      if (!contact || query.getAll("category").length !== 1) {
        begin(null);
        continue;
      }
      // Contact's address names a category: its label in the page's language is the pack's (data/enquiry.json). Until it
      // is read, the form waits.
      form.addEventListener("submit", hold);
      const data = String(AFD.config.data || `${AFD.config.theme}/data`).replace(/\/+$/u, "");
      const version = AFD.config.version ? `?v=${encodeURIComponent(AFD.config.version)}` : "";
      waits.push(
        fetch(`${data}/enquiry.json${version}`, { credentials: "same-origin", headers: { Accept: "application/json" } })
          .then((response) => (response.ok ? response.json() : null))
          .then(
            (value) => (value && value.categories && value.categories[LANG] && typeof value.categories[LANG] === "object" ? value.categories[LANG] : null),
            () => null,
          )
          .then(begin),
      );
    }
    // Ready once every form is set up and drawn as it starts: a draw waits for the site's words, and the flag after it.
    Promise.all(waits).then(() => {
      const done = () => {
        api.ready = true;
      };
      if (startDraws) withWords(done);
      else done();
    });
  }

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
