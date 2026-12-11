// Island markers to marks (SPEC 4): each marker pair <template data-afd-start="X" data-afd-props="…"> … <template
// data-afd-end="X"> of a kept name becomes data-afd="X" data-afd-i="<n>" on the first element between them, or a
// <template data-afd-slot="X" data-afd-i="<n>"></template> where the pair stood when it holds no element; markers of
// other names are removed with nothing in their place. n counts a name's instances on the page from 0, in document
// order of their start markers. When two kept islands share their first element (one draws the other at its top), the
// innermost takes the element and each enclosing one gets a slot where it starts; such cases are reported.
//
// The body is parsed in full-document context (as a browser parses the theme's page), edits are splices, and the split
// into pre / main / post is redone at the same <main> afterwards.
import { attr, childNodesOf, Edits, isElement, parseDocument, walk } from "./html.mjs";

const PREFIX = "<!DOCTYPE html><html><head></head><body>";

export function decodeAttr(raw) {
  return raw.replace(/&(quot|amp|lt|gt|#x27|#39|nbsp);/g, (_, e) => ({ quot: '"', amp: "&", lt: "<", gt: ">", "#x27": "'", "#39": "'", nbsp: " " })[e]);
}

/**
 * @param {{pre: string, main: string, post: string}} page
 * @param {{page: Set<string>, shell: Set<string>}} config
 * @returns {{pre, main, post, page: Record<string, object[]>, shell: Record<string, object[]>, conflicts: string[], names: string[]}}
 */
export function resolveIslands(page, config) {
  const body = page.pre + page.main + page.post;
  const text = `${PREFIX}${body}</body></html>`;
  const base = PREFIX.length;
  const mainStart = base + page.pre.length;
  const mainEnd = mainStart + page.main.length;
  const doc = parseDocument(text);
  const edits = new Edits(text);

  // Pair the markers: they are siblings, properly nested.
  const pairs = [];
  const stack = [];
  walk(doc, (n) => {
    if (!isElement(n) || n.tagName !== "template") return true;
    const start = attr(n, "data-afd-start");
    const end = attr(n, "data-afd-end");
    if (start !== null) {
      const pair = { name: start, start: n, end: null, props: JSON.parse(attr(n, "data-afd-props") ?? "{}"), depth: stack.length };
      pairs.push(pair);
      stack.push(pair);
    } else if (end !== null) {
      const open = stack.pop();
      if (!open || open.name !== end) throw new Error(`marker <${end}> closes <${open?.name}>`);
      if (open.start.parentNode !== n.parentNode) throw new Error(`markers of ${end} are not siblings`);
      open.end = n;
    }
    return false;
  });
  if (stack.length) throw new Error(`unclosed marker ${stack[stack.length - 1].name}`);

  const isMarker = (n) => isElement(n) && n.tagName === "template" && (attr(n, "data-afd-start") !== null || attr(n, "data-afd-end") !== null);
  for (const p of pairs) {
    const siblings = childNodesOf(p.start.parentNode);
    const from = siblings.indexOf(p.start);
    const to = siblings.indexOf(p.end);
    p.first = siblings.slice(from + 1, to).find((n) => isElement(n) && !isMarker(n)) ?? null;
  }

  const kept = pairs.filter((p) => config.page.has(p.name) || config.shell.has(p.name));
  const counters = new Map();
  for (const p of kept) {
    p.index = counters.get(p.name) ?? 0;
    counters.set(p.name, p.index + 1);
  }
  // Who takes each element: the deepest kept island whose first element it is.
  const owner = new Map();
  for (const p of kept) if (p.first && (!owner.has(p.first) || owner.get(p.first).depth < p.depth)) owner.set(p.first, p);
  const conflicts = [];
  for (const p of kept) {
    const slot = () => edits.insert(p.start.sourceCodeLocation.startOffset, `<template data-afd-slot="${p.name}" data-afd-i="${p.index}"></template>`);
    if (p.first === null) slot();
    else if (owner.get(p.first) !== p) {
      conflicts.push(`${p.name}[${p.index}] shares its first element with ${owner.get(p.first).name}[${owner.get(p.first).index}]: a slot`);
      slot();
    } else {
      edits.addAttrs(p.first, [
        ["data-afd", p.name],
        ["data-afd-i", String(p.index)],
      ]);
    }
  }
  for (const p of pairs) {
    edits.removeNode(p.start);
    edits.removeNode(p.end);
  }

  const out = { pre: edits.apply(base, mainStart), main: edits.apply(mainStart, mainEnd), post: edits.apply(mainEnd, text.length - "</body></html>".length) };
  const pageIslands = {};
  const shellIslands = {};
  for (const p of kept) {
    const target = config.page.has(p.name) ? pageIslands : shellIslands;
    (target[p.name] ??= [])[p.index] = p.props;
  }
  return { ...out, page: pageIslands, shell: shellIslands, conflicts, names: [...new Set(pairs.map((p) => p.name))] };
}
