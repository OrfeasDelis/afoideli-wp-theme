// HTML work for the exporter: parse5 with source locations, and edits spliced into the original text.
//
// Nothing is re-serialised: every change is a splice at the positions parse5 reports, so the bytes no rule touches are
// exactly the bytes the Node site sent (SPEC 3.1, rule 5): attribute spelling (React's `srcSet`, `hrefLang`), quoting,
// character references (`&quot;` in text, U+00A0 as a raw character), void-element slashes and whitespace all stay.
import { parse, parseFragment } from "parse5";

export function parseDocument(html) {
  return parse(html, { sourceCodeLocationInfo: true });
}

export function parseBodyFragment(html) {
  return parseFragment(html, { sourceCodeLocationInfo: true });
}

/** Depth-first walk over element, text and comment nodes, including <template> contents. */
export function walk(node, visit, parent = null) {
  if (visit(node, parent) === false) return;
  const kids = node.tagName === "template" && node.content ? node.content.childNodes : node.childNodes;
  if (kids) for (const child of [...kids]) walk(child, visit, node);
}

export function childNodesOf(node) {
  return node.tagName === "template" && node.content ? node.content.childNodes : node.childNodes ?? [];
}

export const isElement = (n) => n && typeof n.tagName === "string";
export const isComment = (n) => n && n.nodeName === "#comment";
export const isText = (n) => n && n.nodeName === "#text";

export function attr(node, name) {
  const a = node.attrs?.find((x) => x.name === name);
  return a === undefined ? null : a.value;
}

export function findFirst(node, pred) {
  let found = null;
  walk(node, (n) => {
    if (found) return false;
    if (pred(n)) {
      found = n;
      return false;
    }
    return true;
  });
  return found;
}

export function findAll(node, pred) {
  const out = [];
  walk(node, (n) => {
    if (pred(n)) out.push(n);
  });
  return out;
}

/** React's escaping of attribute values (react-dom's escapeTextForBrowser): what the site itself writes. */
export function escapeAttr(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#x27;" })[c]);
}

/** A list of splices over one string. Positions are those of the original text. */
export class Edits {
  constructor(text) {
    this.text = text;
    this.list = [];
  }

  replace(start, end, text) {
    this.list.push({ start, end, text, n: this.list.length });
  }

  insert(at, text) {
    this.replace(at, at, text);
  }

  remove(start, end) {
    this.replace(start, end, "");
  }

  /** Removes a node (element, comment, text) with its whole source span. */
  removeNode(node) {
    const loc = node.sourceCodeLocation;
    if (!loc) throw new Error(`no location for <${node.nodeName}>`);
    if (loc.endOffset === undefined || loc.endOffset === null) throw new Error(`no end for <${node.nodeName}>`);
    this.remove(loc.startOffset, loc.endOffset);
  }

  /** Removes one attribute with the whitespace before it. */
  removeAttr(node, name) {
    const loc = node.sourceCodeLocation?.attrs?.[name];
    if (!loc) throw new Error(`no location for ${name} on <${node.tagName}>`);
    let start = loc.startOffset;
    while (start > 0 && /\s/.test(this.text[start - 1])) start--;
    this.remove(start, loc.endOffset);
  }

  /** Replaces one attribute's value, keeping the name as the source spells it. `raw` is already escaped. */
  setAttrRaw(node, name, raw) {
    const loc = node.sourceCodeLocation?.attrs?.[name];
    if (!loc) throw new Error(`no location for ${name} on <${node.tagName}>`);
    const source = this.text.slice(loc.startOffset, loc.endOffset);
    const spelled = source.match(/^[^\s=]+/)[0];
    this.replace(loc.startOffset, loc.endOffset, `${spelled}="${raw}"`);
  }

  setAttr(node, name, value) {
    this.setAttrRaw(node, name, escapeAttr(value));
  }

  /** Adds attributes at the end of an element's start tag (before `/>` or `>`). */
  addAttrs(node, pairs) {
    const tag = node.sourceCodeLocation?.startTag;
    if (!tag) throw new Error(`no start tag location for <${node.tagName}>`);
    const end = tag.endOffset;
    const at = this.text[end - 2] === "/" ? end - 2 : end - 1;
    this.insert(at, pairs.map(([k, v]) => ` ${k}="${escapeAttr(v)}"`).join(""));
  }

  /**
   * Applies the edits to the span [from, to) of the original text and returns the result. Edits must not overlap;
   * an edit must lie wholly inside or outside the span. Inserts at one position keep the order they were made in.
   */
  apply(from = 0, to = this.text.length) {
    // An insert exactly at a boundary belongs to the span that starts there.
    const inSpan = (e) => e.start >= from && e.end <= to && (e.start < to || e.end > e.start || to === this.text.length);
    const list = this.list.filter(inSpan);
    list.sort((a, b) => a.start - b.start || a.end - b.end || a.n - b.n);
    let out = "";
    let at = from;
    for (const e of list) {
      if (e.start < at) throw new Error(`overlapping edits at ${e.start} (${JSON.stringify(this.text.slice(e.start, e.start + 60))})`);
      out += this.text.slice(at, e.start) + e.text;
      at = e.end;
    }
    for (const e of this.list) {
      if ((e.start < from && e.end > from) || (e.start < to && e.end > to)) throw new Error(`an edit straddles a boundary at ${e.start}..${e.end}`);
    }
    return out + this.text.slice(at, to);
  }
}
