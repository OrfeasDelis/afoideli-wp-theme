/*
 * Afoi Deli theme: home.js, loaded on pages whose record has Home's islands (Hero, HomeBrowse, BrandLine). Home's
 * opener (components/templates/home/Hero.tsx): hovering or focusing a world's link brings its photograph forward; the
 * two ways in (HomeBrowse.tsx): «Ανά είδος» / «Ανά χώρο», a radio group with a roving tab stop that shows one set of
 * tiles; the line of brands (BrandLine.tsx, brand-line.ts): its «Παύση» button, the brand that takes focus brought
 * whole into view, and under reduced motion no button. Classic script, defer, after core.js; nothing throws when an
 * element or its props are missing.
 */
(() => {
  "use strict";

  const w = window;
  const d = document;
  const AFD = w.AFD;
  if (AFD === undefined || AFD.ui === undefined || AFD.home !== undefined) return;
  AFD.home = { started: true };

  // The opener: one active world at a time; its photograph shows with its alt text, the others are hidden from
  // assistive technology with an empty alt.
  function initHero(section) {
    const props = AFD.island(section);
    if (props === null || !Array.isArray(props.worlds)) return;
    const worlds = props.worlds;
    const images = Array.from(section.querySelectorAll(":scope > img.fb-home-hero__image"));
    const links = Array.from(section.querySelectorAll(".fb-home-worlds > a.fb-home-world"));
    const withPicture = worlds.map((world, index) => ({ world, index })).filter(({ world }) => world.src !== null);
    if (images.length !== withPicture.length || links.length !== worlds.length) return;
    let active = 0;
    function setActive(index) {
      if (index === active) return;
      active = index;
      // Keep the first photograph as a decorative backdrop for a category without its own image.
      const fallback = worlds[active].src === null;
      withPicture.forEach(({ world, index: position }, at) => {
        const image = images[at];
        const on = position === active;
        image.setAttribute("data-active", (fallback ? at === 0 : on) ? "true" : "false");
        image.setAttribute("alt", on ? world.alt : "");
        if (on) image.removeAttribute("aria-hidden");
        else image.setAttribute("aria-hidden", "true");
      });
      links.forEach((link, position) => link.setAttribute("data-active", position === active ? "true" : "false"));
    }
    links.forEach((link, index) => {
      link.addEventListener("mouseenter", () => setActive(index));
      link.addEventListener("focus", () => setActive(index));
    });
  }

  // Each panel remembers its preferred card size at the current responsive breakpoint.
  function initSizes(group, panels) {
    const area = group.closest("#categories");
    const title = area?.querySelector("h2");
    const shell = area?.querySelector(".shell");
    if (!title || !shell) return () => {};
    const en = d.documentElement.lang.startsWith("en");
    const { h } = AFD.ui;
    const control = (label) => h("button", { type: "button", "aria-label": label, title: label });
    const larger = control(en ? "Larger cards" : "Μεγαλύτερες κάρτες");
    const smaller = control(en ? "Smaller cards" : "Μικρότερες κάρτες");
    const status = h("span", { class: "sr-only", role: "status" });
    group.after(h("div", { class: "sizes", role: "group", "aria-label": en ? "Card size" : "Μέγεθος καρτών" }, larger, smaller, status));
    const prefs = new Map();
    function resize(step = 0) {
      const panel = panels().find((p) => !p.hidden);
      const grid = panel?.querySelector(".fb-home-grid");
      if (!grid || !grid.children.length) return;
      const rooms = panel === panels()[1];
      const heading = rooms ? (en ? "Spaces" : "Χώροι") : en ? "Categories" : "Κατηγορίες";
      if (title.textContent !== heading) title.textContent = heading;
      const max = Math.min(7, grid.children.length, Math.max(2, Math.floor((grid.clientWidth + 10) / 175)));
      const min = max <= 2 ? 1 : 2;
      const key = panel.id + ":" + max;
      const cols = Math.max(min, Math.min(max, (prefs.get(key) ?? max) + step));
      if (step) {
        prefs.set(key, cols);
        status.textContent = (en ? "Columns: " : "Στήλες: ") + cols;
      }
      grid.style.setProperty("--cols", String(cols));
      larger.setAttribute("aria-disabled", String(cols === min));
      smaller.setAttribute("aria-disabled", String(cols === max));
    }
    larger.addEventListener("click", () => resize(-1));
    smaller.addEventListener("click", () => resize(1));
    if (w.ResizeObserver) new ResizeObserver(() => resize()).observe(shell);
    else w.addEventListener("resize", () => resize());
    resize();
    return resize;
  }

  // The two ways in: the radio group shows the tiles its chosen option controls.
  function initBrowse(group) {
    const panels = () =>
      Array.from(group.querySelectorAll('[role="radio"]'))
        .map((radio) => d.getElementById(radio.getAttribute("aria-controls") || ""))
        .filter((panel) => panel !== null);
    const resize = initSizes(group, panels);
    AFD.ui.radioGroup(group, {
      onChange(radio) {
        const shown = radio.getAttribute("aria-controls");
        for (const panel of panels()) panel.hidden = panel.id !== shown;
        resize();
      },
    });
  }

  /** The track offset that shows an item whole in a box `viewportWidth` wide (brand-line.ts, offsetToShow). */
  function offsetToShow(item, viewportWidth, offset, lineWidth) {
    const left = item.start - offset;
    if (left >= 0 && left + item.width <= viewportWidth) return offset;
    const wanted = left < 0 ? item.start : item.start + item.width - viewportWidth;
    return Math.min(Math.max(wanted, 0), lineWidth);
  }

  // The line of brands: «Παύση» / «Αναπαραγωγή»; under reduced motion it stands still, without the button.
  function initBrandLine(root) {
    const head = root.querySelector(":scope > .fb-home-brands__head");
    const viewport = root.querySelector(":scope > .fb-home-brands__viewport");
    let button = head === null ? null : head.querySelector(":scope > button.fb-home-brands__toggle");
    if (head === null || viewport === null) return;
    const controls = button === null ? "home-brands-line" : button.getAttribute("aria-controls") || "home-brands-line";
    let paused = false;
    const words = () => AFD.t(paused ? "site.common.play" : "site.common.pause");
    function toggle() {
      AFD.ui.withWords(() => {
        paused = !paused;
        if (paused) root.setAttribute("data-paused", "true");
        else root.removeAttribute("data-paused");
        if (button !== null) button.textContent = words();
      });
    }
    function bind(element) {
      element.addEventListener("click", toggle);
      return element;
    }
    if (button !== null) bind(button);
    const reduced = w.matchMedia("(prefers-reduced-motion: reduce)");
    function follow() {
      if (reduced.matches && button !== null) {
        button.remove();
        button = null;
      } else if (!reduced.matches && button === null) {
        AFD.ui.withWords(() => {
          if (reduced.matches || button !== null) return;
          button = bind(AFD.ui.h("button", { type: "button", class: "hbtn fb-home-brands__toggle", "aria-controls": controls }, words()));
          head.append(button);
        });
      }
    }
    follow();
    if (typeof reduced.addEventListener === "function") reduced.addEventListener("change", follow);

    // Focus inside pauses the slide (the stylesheet); the brand that took focus is brought whole into view.
    viewport.addEventListener("focusin", (event) => {
      const track = viewport.firstElementChild;
      const line = track === null ? null : track.firstElementChild;
      if (!(track instanceof HTMLElement) || !(line instanceof HTMLElement) || !(event.target instanceof HTMLElement)) return;
      const slide = typeof track.getAnimations === "function" ? track.getAnimations()[0] : undefined;
      const duration = slide === undefined || slide.effect === null ? undefined : slide.effect.getComputedTiming().duration;
      if (slide === undefined || typeof duration !== "number" || duration <= 0 || line.offsetWidth <= 0) return;
      const trackLeft = track.getBoundingClientRect().left;
      const box = event.target.getBoundingClientRect();
      const offset = viewport.getBoundingClientRect().left - trackLeft;
      const wanted = offsetToShow({ start: box.left - trackLeft, width: box.width }, viewport.clientWidth, offset, line.offsetWidth);
      if (wanted !== offset) slide.currentTime = (wanted / line.offsetWidth) * duration;
    });
  }

  // Preserve the pack's original sections as a no-script fallback.
  function initVisit() {
    const services = d.querySelector(".fb-home-services");
    const stores = d.querySelector(".fb-home-showrooms");
    if (!services || !stores) return;
    const entries = [...services.querySelectorAll("article")];
    const locations = [...stores.querySelectorAll(".home-showroom-grid > a")];
    if (
      !entries.length ||
      !locations.length ||
      locations.some((a) => !a.querySelector("img") || !a.querySelector("h3") || !a.querySelector("p"))
    )
      return;
    const { h } = AFD.ui;
    const en = d.documentElement.lang.startsWith("en");
    const copy = en
      ? [
          "Tell us how you use the space, what the project requires and your budget. We’ll help you choose surfaces and fittings.",
          "Compare colours, textures and finishes side by side in natural light. Bring samples of other materials you’ve chosen for the project.",
          "We check dimensions, product codes and compatibility with you so your team has clear specifications.",
          "We coordinate orders and deliveries with you and your construction team.",
        ]
      : [
          "Συζητάμε τη χρήση του χώρου, τις τεχνικές απαιτήσεις και τον προϋπολογισμό σας. Στη συνέχεια επιλέγουμε μαζί επιφάνειες και εξοπλισμό.",
          "Συγκρίνετε χρώματα, υφές και φινιρίσματα δίπλα δίπλα, σε πραγματικό φως. Φέρτε μαζί σας δείγματα από τα υπόλοιπα υλικά του έργου.",
          "Ελέγχουμε μαζί σας διαστάσεις, κωδικούς και συμβατότητα, ώστε η ομάδα του έργου να έχει σαφείς προδιαγραφές.",
          "Συντονίζουμε την παραγγελία και τις παραδόσεις με εσάς και την ομάδα που έχει αναλάβει την κατασκευή.",
        ];
    const serviceList = h("div", { class: "service-list" });
    const rows = [];
    entries.forEach((entry, index) => {
      const id = "afd-service-" + index;
      const button = h(
        "button",
        { type: "button", "aria-controls": id, "aria-expanded": String(index === 0) },
        h("small", {}, String(index + 1).padStart(2, "0")),
        h("span", {}, entry.querySelector("h3")?.textContent),
        h("i", { "aria-hidden": "true" }),
      );
      const answer = h(
        "div",
        { id, class: "answer", inert: index !== 0 },
        h("div", {}, h("p", {}, copy[index] || entry.querySelector("p")?.textContent)),
      );
      rows.push({ button, answer });
      button.addEventListener("click", () => {
        const open = button.getAttribute("aria-expanded") !== "true";
        for (const row of rows) {
          const selected = open && row.button === button;
          row.button.setAttribute("aria-expanded", String(selected));
          row.answer.toggleAttribute("inert", !selected);
        }
      });
      serviceList.append(h("div", {}, button, answer));
    });
    const cards = locations.map((a) => {
      const name = a.querySelector("h3");
      const image = a.querySelector("img");
      const address = a.querySelector("p");
      const href = a.getAttribute("href");
      const book = en ? "Book an appointment" : "Κλείστε ραντεβού";
      image.alt = "";
      return h(
        "article",
        {},
        h("a", { class: "store", href }, h("div", { class: "shot" }, image), name),
        address,
        h("a", { class: "book", href: href.split("#")[0] + "#enquiry", "aria-label": book + " · " + name.textContent }, book),
      );
    });
    const section = h(
      "section",
      { class: "visit" },
      h(
        "div",
        { class: "shell visit-grid" },
        h("div", { class: "service-index" }, h("h2", { id: "home-services-title" }, en ? "Services" : "Υπηρεσίες"), serviceList),
        h("div", { class: "destinations" }, h("h2", { id: "home-showrooms-title" }, "Showrooms"), h("div", { class: "locations" }, cards)),
      ),
    );
    services.replaceWith(section);
    stores.remove();
  }

  function start() {
    initVisit();
    for (const section of d.querySelectorAll('[data-afd="Hero"]')) initHero(section);
    for (const group of d.querySelectorAll('[data-afd="HomeBrowse"]')) initBrowse(group);
    for (const root of d.querySelectorAll('[data-afd="BrandLine"]')) initBrandLine(root);
  }

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
