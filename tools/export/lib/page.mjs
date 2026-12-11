// Turns one page of the instrumented site, as `next start` answered it, into a crawl-store record (SPEC 3, 3.1 rules
// 1 to 3, the head), with the island markers still in place. Every change is a splice (lib/html.mjs).
import { LANGS } from "./common.mjs";
import { attr, childNodesOf, Edits, escapeAttr, findAll, isComment, isElement, isText, parseDocument, walk } from "./html.mjs";

const FILE_EXT = /\.(pdf|jpe?g|png|webp|gif|svg|avif|zip|dwg|dxf|docx?|xlsx?|mp4|webm|woff2?)$/i;

/** The original address of a picture: the optimizer's `url` parameter, or the address itself. */
export function unoptimized(src) {
  if (src.startsWith("/_next/image?")) {
    const url = new URL(src, "http://localhost").searchParams.get("url");
    return url ?? src;
  }
  return src;
}

/**
 * The pack's address of a file: %%MEDIA%% for the picture store's /media/, %%THEME%%/assets/media/ for files the
 * build emitted, %%THEME%%/assets/img/ for the site's public/ folder. Null when it is not the site's own.
 */
export function fileToken(original, mediaBase, used) {
  if (original.startsWith(`${mediaBase}/media/`)) {
    const p = original.slice(mediaBase.length);
    used?.store.add(p.split(/[?#]/)[0]);
    return `%%MEDIA%%${p}`;
  }
  if (original.startsWith("/media/")) {
    used?.store.add(original.split(/[?#]/)[0]);
    return `%%MEDIA%%${original}`;
  }
  if (original.startsWith("/_next/static/media/")) {
    const name = original.slice("/_next/static/media/".length);
    used?.media.add(name.split(/[?#]/)[0]);
    return `%%THEME%%/assets/media/${name}`;
  }
  if (original.startsWith("/_next/")) return null;
  if (original.startsWith("/") && !original.startsWith("//")) {
    used?.img.add(original.split(/[?#]/)[0]);
    return `%%THEME%%/assets/img${original}`;
  }
  return null;
}

/** An internal link as a token: `%%URL:<path>%%` + `?query` + `#hash`. Null for anything that is not a site path. */
export function linkToken(href) {
  if (!href.startsWith("/") || href.startsWith("//")) return null;
  const m = href.match(/^([^?#]*)(\?[^#]*)?(#.*)?$/);
  return { path: m[1] === "" ? "/" : m[1], query: m[2] ?? "", hash: m[3] ?? "" };
}

function textOf(node) {
  let s = "";
  walk(node, (n) => {
    if (isText(n)) s += n.value;
  });
  return s;
}

function sitePathOfUrl(href) {
  if (href === null) return null;
  const u = new URL(href, "http://localhost");
  return u.pathname + u.search + u.hash;
}

function extractHead(head, mediaBase, used, problems) {
  const out = { title: null, description: null, canonical: null, alternates: {}, og: {}, preload: [] };
  const css = [];
  for (const n of childNodesOf(head)) {
    if (!isElement(n)) continue;
    const rel = (attr(n, "rel") ?? "").toLowerCase();
    if (n.tagName === "title") out.title = textOf(n);
    else if (n.tagName === "meta") {
      const name = attr(n, "name");
      const property = attr(n, "property");
      if (name === "description") out.description = attr(n, "content");
      else if (property && property.startsWith("og:")) out.og[property] = attr(n, "content");
      else if (name && name.startsWith("twitter:")) out.og[name] = attr(n, "content");
    } else if (n.tagName === "link") {
      if (rel === "canonical") out.canonical = sitePathOfUrl(attr(n, "href"));
      else if (rel === "alternate" && attr(n, "hreflang")) out.alternates[attr(n, "hreflang")] = sitePathOfUrl(attr(n, "href"));
      else if (rel === "stylesheet") css.push(attr(n, "href"));
      else if (rel === "preload" && attr(n, "as") === "image") {
        const candidate = attr(n, "href") ?? (attr(n, "imagesrcset") ?? "").trim().split(/\s+/)[0];
        const token = candidate ? fileToken(unoptimized(candidate), mediaBase, used) : null;
        if (token) out.preload.push({ as: "image", href: token });
        else problems.push(`head: an image preload with no address of the site's own (${candidate})`);
      }
    } else if (n.tagName === "style") problems.push("head: an inline <style>");
  }
  return { head: out, css };
}

/** The head of a whole document as the pack records it (for checks against the oracle). */
export function headOf(html, { mediaBase }) {
  const doc = parseDocument(html);
  const htmlEl = doc.childNodes.find((n) => n.tagName === "html");
  const headEl = htmlEl.childNodes.find((n) => n.tagName === "head");
  return extractHead(headEl, mediaBase, null, []);
}

/** Every node drawn between the start and end markers of the islands of one name (their sibling run and descendants). */
function islandNodes(body, name) {
  const out = new Set();
  walk(body, (n) => {
    if (!isElement(n) || n.tagName !== "template" || attr(n, "data-afd-start") !== name) return true;
    const siblings = childNodesOf(n.parentNode);
    let depth = 0;
    for (let i = siblings.indexOf(n) + 1; i < siblings.length; i++) {
      const s = siblings[i];
      if (isElement(s) && s.tagName === "template") {
        if (attr(s, "data-afd-start") === name) depth++;
        if (attr(s, "data-afd-end") === name && depth-- === 0) break;
      }
      walk(s, (d) => {
        out.add(d);
      });
    }
    return false;
  });
  return out;
}

function insideMain(node) {
  for (let p = node.parentNode; p; p = p.parentNode) if (p.tagName === "main") return true;
  return false;
}

/**
 * Processes a page. Returns { htmlClass, head, css, pre, main, post, links, used, problems, islandsSeen }.
 * `links` are the internal site paths the page links to (without query and hash), for the crawl.
 */
export function processPage(html, { mediaBase }) {
  const doc = parseDocument(html);
  const htmlEl = doc.childNodes.find((n) => n.tagName === "html");
  const headEl = htmlEl.childNodes.find((n) => n.tagName === "head");
  const body = htmlEl.childNodes.find((n) => n.tagName === "body");
  const used = { img: new Set(), media: new Set(), store: new Set() };
  const problems = [];
  const links = new Set();
  const { head, css } = extractHead(headEl, mediaBase, used, problems);

  const bodyLoc = body.sourceCodeLocation;
  if (!bodyLoc?.startTag || !bodyLoc?.endTag) throw new Error("the body has no explicit start or end tag");
  const edits = new Edits(html);
  const mains = [];
  const enquiryForms = new Set();

  // The footer's language links (FooterLanguages): "this page in each language".
  const languageLinks = islandNodes(body, "FooterLanguages");
  let altLinks = 0;

  // The leading hidden boundary: the body's first element, a <div hidden> holding no element.
  const firstEl = body.childNodes.find((n) => isElement(n));
  let boundary = null;
  if (firstEl && firstEl.tagName === "div" && attr(firstEl, "hidden") !== null && !firstEl.childNodes.some(isElement)) {
    boundary = firstEl;
    edits.removeNode(firstEl);
  }

  walk(body, (n, parent) => {
    if (n === body) return true;
    if (n === boundary) return false;
    if (isComment(n)) {
      edits.removeNode(n);
      return false;
    }
    if (!isElement(n)) return true;
    const tag = n.tagName;
    if (tag === "script") {
      edits.removeNode(n);
      return false;
    }
    if (tag === "main") mains.push(n);
    // Attributes a rule below has edited: no attribute is edited twice.
    const touched = new Set();
    const setAttr = (name, value) => {
      touched.add(name);
      edits.setAttr(n, name, value);
    };
    const setAttrRaw = (name, raw) => {
      touched.add(name);
      edits.setAttrRaw(n, name, raw);
    };
    const removeAttr = (name) => {
      touched.add(name);
      edits.removeAttr(n, name);
    };
    if (attr(n, "nonce") !== null) removeAttr("nonce");
    if (tag === "input" && (attr(n, "name") ?? "").startsWith("$ACTION")) {
      let f = parent;
      while (f && f.tagName !== "form") f = f.parentNode;
      if (f) enquiryForms.add(f);
      edits.removeNode(n);
      return false;
    }
    if ((tag === "a" || tag === "area") && attr(n, "href") !== null) rewriteHref(n, "href", setAttr, setAttrRaw);
    if (tag === "form" && attr(n, "action") !== null) rewriteHref(n, "action", setAttr, setAttrRaw);
    if (tag === "img") {
      const src = attr(n, "src");
      if (src !== null) {
        const token = fileToken(unoptimized(src), mediaBase, used);
        if (token) setAttr("src", token);
        else if (!src.startsWith("data:")) problems.push(`img src not the site's own: ${src.slice(0, 120)}`);
      }
      if (attr(n, "srcset") !== null) removeAttr("srcset");
      if (attr(n, "sizes") !== null) removeAttr("sizes");
    }
    if (tag === "source" || tag === "picture" || tag === "video" || tag === "audio" || tag === "iframe" || tag === "object") {
      problems.push(`<${tag}> is not handled by pack format 1`);
    }
    const style = attr(n, "style");
    if (style !== null && /url\(/i.test(style)) {
      const rewritten = style.replace(/url\((['"]?)([^)'"]+)\1\)/gi, (whole, q, u) => {
        const token = fileToken(unoptimized(u), mediaBase, used);
        return token ? `url(${q}${token}${q})` : whole;
      });
      if (rewritten !== style) setAttr("style", rewritten);
    }
    // An address on the picture store, wherever it stands (a link to a colour chart, a data-* value): %%MEDIA%%.
    for (const a of n.attrs) {
      if (touched.has(a.name) || !a.value.startsWith(`${mediaBase}/`)) continue;
      const rest = a.value.slice(mediaBase.length);
      if (rest.startsWith("/media/")) used.store.add(rest.split(/[?#]/)[0]);
      else problems.push(`<${tag} ${a.name}> names the picture store outside /media/: ${rest.slice(0, 120)}`);
      setAttr(a.name, `%%MEDIA%%${rest}`);
    }
    // An address of the build that no rule above rewrote.
    for (const a of n.attrs) {
      if (/^\/_next\/(image|static)/.test(a.value) && !["src", "srcset", "sizes", "href", "action", "style"].includes(a.name)) {
        problems.push(`<${tag} ${a.name}> holds a build address: ${a.value.slice(0, 120)}`);
      }
    }
    return true;
  });

  function rewriteHref(n, name, setAttr, setAttrRaw) {
    const value = attr(n, name);
    const parts = linkToken(value);
    if (parts === null) return;
    if (FILE_EXT.test(parts.path) || parts.path.startsWith("/_next/")) {
      const token = fileToken(parts.path, mediaBase, used);
      if (token) setAttr(name, token + parts.query + parts.hash);
      else problems.push(`<${n.tagName} ${name}> to a build address no rule covers: ${value}`);
      return;
    }
    links.add(parts.path);
    // A language switch outside <main> (an <a hreflang>) to this page in that language: %%ALT:<lang>%%. The footer's
    // language links are switches by definition, also where the page names no language version (Not found).
    const lang = n.tagName === "a" ? attr(n, "hreflang") : null;
    if (lang !== null && LANGS.includes(lang) && parts.query === "" && !insideMain(n)) {
      const alternate = head.alternates[lang] ?? null;
      const switcher = languageLinks.has(n);
      if ((alternate !== null && parts.path === alternate) || (switcher && alternate === null)) {
        altLinks++;
        setAttrRaw(name, `%%ALT:${lang}%%${escapeAttr(parts.hash)}`);
        return;
      }
      if (switcher) problems.push(`a language link to ${parts.path}, where the page's ${lang} version is ${alternate}`);
    }
    setAttrRaw(name, `%%URL:${escapeAttr(parts.path)}%%${escapeAttr(parts.query)}${escapeAttr(parts.hash)}`);
  }

  // The enquiry form: a Server Action's form (it carried $ACTION inputs). Its token is the Node server's signature of
  // the time it was written, per request: emptied (SPEC 3.1, rule 1).
  const perRequest = new Set();
  for (const form of enquiryForms) {
    edits.addAttrs(form, [["data-afd-form", "enquiry"]]);
    for (const input of findAll(form, (x) => isElement(x) && x.tagName === "input" && attr(x, "name") === "token")) {
      const value = attr(input, "value");
      if (value === null) continue;
      edits.setAttrRaw(input, "value", "");
      if (/^[0-9a-z]{1,11}\.[A-Za-z0-9_-]{43}$/.test(value)) perRequest.add(value);
    }
  }

  const topMains = mains.filter((m) => {
    for (let p = m.parentNode; p; p = p.parentNode) if (p.tagName === "main") return false;
    return true;
  });
  if (topMains.length !== 1) throw new Error(`expected one <main>, found ${topMains.length}`);
  const main = topMains[0];
  const inner = [bodyLoc.startTag.endOffset, bodyLoc.endTag.startOffset];
  const ml = main.sourceCodeLocation;
  if (!ml.endTag) throw new Error("<main> has no end tag");
  // The same token also travels in the form's island props (live.token): emptied there too. It is a random signature,
  // so the string occurs nowhere else.
  const scrub = (html) => [...perRequest].reduce((h, token) => h.split(token).join(""), html);
  const pre = scrub(edits.apply(inner[0], ml.startOffset));
  const mainHtml = scrub(edits.apply(ml.startOffset, ml.endOffset));
  const post = scrub(edits.apply(ml.endOffset, inner[1]));
  return {
    htmlClass: attr(htmlEl, "class"),
    htmlLang: attr(htmlEl, "lang"),
    head,
    css,
    pre,
    main: mainHtml,
    post,
    links: [...links],
    used: { img: [...used.img], media: [...used.media], store: [...used.store] },
    problems,
    enquiryForms: enquiryForms.size,
    altLinks,
  };
}
