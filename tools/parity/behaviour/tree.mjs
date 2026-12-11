// Structural comparison: a subtree of the page serialised as a tree of elements, attributes and text, then compared
// node by node. Ignored, and only these: ids React generates (and the ones the theme's scripts generate in their place;
// each distinct generated id becomes a token numbered by where it first appears, so two trees are equal when they use
// their ids in the same pattern), src/srcset/sizes on <img>, a trailing slash and the origin in href and action, island
// marks (data-afd, data-afd-i) and slots (<template data-afd-slot>); and, as SPEC 9 ignores them, the Server Action's
// `$ACTION…` inputs, which the exporter leaves out of the pack, the value of the enquiry form's `token` and its mark
// `data-afd-form`. Kept and compared: every other attribute (`style`
// in its browser's canonical form), each text run (adjacent text nodes joined, comments dropped), an input's current
// value (":value") and the element that has focus (":focus").

/**
 * Runs in the page: serialises the elements the selectors find (each selector: every match, in document order) and
 * the page state the frame changes: body.panel-open, the root's overflow, the focused element.
 */
export function serialiseInPage(selectors) {
  const GENERATED = /_[rR]_[0-9a-zA-Z]+_|afd-[a-z]+\d+/gu;
  const tokens = new Map();
  const canon = (value) =>
    value.replace(GENERATED, (match) => {
      if (!tokens.has(match)) tokens.set(match, `{id${tokens.size + 1}}`);
      return tokens.get(match);
    });
  const origin = window.location.origin;
  const link = (value) => {
    let address = value;
    if (address.startsWith(origin)) address = address.slice(origin.length);
    const cut = address.search(/[?#]/u);
    const pathPart = cut === -1 ? address : address.slice(0, cut);
    const rest = cut === -1 ? "" : address.slice(cut);
    return `${pathPart.length > 1 && pathPart.endsWith("/") ? pathPart.slice(0, -1) : pathPart}${rest}`;
  };
  function element(node) {
    const tag = node.localName;
    if (tag === "script" || tag === "next-route-announcer") return null;
    if (tag === "template" && node.hasAttribute("data-afd-slot")) return null;
    // React's Server Action inputs, which the exporter leaves out of the pack (SPEC 3.1, SPEC 9).
    if (tag === "input" && (node.getAttribute("name") ?? "").startsWith("$ACTION")) return null;
    const attrs = [];
    for (const attribute of Array.from(node.attributes)) {
      const name = attribute.name;
      if (name === "data-afd" || name === "data-afd-i") continue;
      // The exporter's mark on the enquiry form (SPEC 3.1), which SPEC 9 ignores as it ignores island marks.
      if (tag === "form" && name === "data-afd-form") continue;
      if (tag === "img" && (name === "src" || name === "srcset" || name === "sizes")) continue;
      let value = attribute.value;
      // The enquiry form's token is the Node server's signature of one request; the pack keeps the input, empty (SPEC 9).
      if (tag === "input" && name === "value" && node.getAttribute("name") === "token" && node.type === "hidden") value = "";
      if (name === "href" || name === "action") value = link(value);
      else if (name === "style") value = node.style.cssText;
      attrs.push([name, value]);
    }
    if (tag === "input" || tag === "textarea" || tag === "select") attrs.push([":value", node.getAttribute("name") === "token" && node.type === "hidden" ? "" : node.value]);
    if (node === document.activeElement) attrs.push([":focus", "true"]);
    attrs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    for (const pair of attrs) pair[1] = canon(pair[1]);
    const children = [];
    let text = null;
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === Node.TEXT_NODE) {
        text = (text ?? "") + child.data;
        continue;
      }
      if (child.nodeType !== Node.ELEMENT_NODE) continue;
      const value = element(child);
      if (value === null) continue;
      if (text !== null && text !== "") children.push(text);
      text = null;
      children.push(value);
    }
    if (text !== null && text !== "") children.push(text);
    return { tag, attrs, children };
  }
  const roots = [];
  for (const selector of selectors) {
    for (const node of Array.from(document.querySelectorAll(selector))) {
      const value = element(node);
      if (value !== null) roots.push(value);
    }
  }
  const active = document.activeElement;
  const describe = (node) => {
    if (node === null || node === document.body) return "body";
    const id = node.id ? `#${canon(node.id)}` : "";
    const label = node.getAttribute("aria-label");
    const href = node.getAttribute("href");
    return `${node.localName}${id}${node.className && typeof node.className === "string" ? `.${node.className.trim().split(/\s+/u).join(".")}` : ""}${label ? `[aria-label="${label}"]` : ""}${href ? `[href="${canon(link(href))}"]` : ""} «${(node.textContent ?? "").trim().slice(0, 60)}»`;
  };
  return {
    roots,
    state: {
      panelOpen: document.body.classList.contains("panel-open"),
      rootOverflow: document.documentElement.style.overflow,
      focus: describe(active),
    },
  };
}

/**
 * Waits until the pictures that have loaded carry their marks: the theme's reads done (AFD.pictures.idle(): it reads a
 * picture a moment after it loads, where React marks it in the load event), then two frames on either target, after
 * which the trim test has given each picture its transition back. Without this a snapshot can catch the theme between
 * a picture's load and its marks.
 */
async function picturesSettled(page) {
  await page.evaluate(async () => {
    const pictures = window.AFD && window.AFD.pictures;
    if (pictures && typeof pictures.idle === "function") await pictures.idle();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  });
}

/** Serialises the selectors' elements in the page, once its loaded pictures are marked. */
export async function snapshot(page, selectors) {
  await picturesSettled(page);
  return page.evaluate(serialiseInPage, Array.isArray(selectors) ? selectors : [selectors]);
}

const show = (value) => JSON.stringify(value);

function where(node, index) {
  if (typeof node === "string") return `#text[${index}]`;
  const id = node.attrs.find(([name]) => name === "id");
  const cls = node.attrs.find(([name]) => name === "class");
  return `${node.tag}${id ? `#${id[1]}` : ""}${cls ? `.${cls[1].trim().split(/\s+/u).join(".")}` : ""}[${index}]`;
}

function diffNode(a, b, path, out) {
  if (typeof a === "string" || typeof b === "string") {
    if (a !== b) out.push(`${path}: text ${show(typeof a === "string" ? a : `<${a.tag}>`)} ≠ ${show(typeof b === "string" ? b : `<${b.tag}>`)}`);
    return;
  }
  if (a.tag !== b.tag) {
    out.push(`${path}: <${a.tag}> ≠ <${b.tag}>`);
    return;
  }
  const left = new Map(a.attrs);
  const right = new Map(b.attrs);
  for (const name of new Set([...left.keys(), ...right.keys()])) {
    if (left.get(name) !== right.get(name)) out.push(`${path} @${name}: ${show(left.get(name) ?? null)} ≠ ${show(right.get(name) ?? null)}`);
  }
  const count = Math.max(a.children.length, b.children.length);
  if (a.children.length !== b.children.length) out.push(`${path}: ${a.children.length} children ≠ ${b.children.length}`);
  for (let index = 0; index < count; index += 1) {
    const x = a.children[index];
    const y = b.children[index];
    if (x === undefined || y === undefined) {
      out.push(`${path} > ${where(x ?? y, index)}: only in the ${x === undefined ? "second" : "first"}`);
      continue;
    }
    diffNode(x, y, `${path} > ${where(x, index)}`, out);
  }
}

/** The differences between two snapshots (oracle first), as readable lines; none when they are equal. */
export function differences(oracle, dev) {
  const out = [];
  const count = Math.max(oracle.roots.length, dev.roots.length);
  if (oracle.roots.length !== dev.roots.length) out.push(`roots: ${oracle.roots.length} ≠ ${dev.roots.length}`);
  for (let index = 0; index < count; index += 1) {
    const a = oracle.roots[index];
    const b = dev.roots[index];
    if (a === undefined || b === undefined) {
      out.push(`root ${index}: only on the ${a === undefined ? "dev server" : "oracle"}`);
      continue;
    }
    diffNode(a, b, where(a, index), out);
  }
  for (const key of Object.keys(oracle.state)) {
    if (oracle.state[key] !== dev.state[key]) out.push(`state.${key}: ${show(oracle.state[key])} ≠ ${show(dev.state[key])}`);
  }
  return out;
}
