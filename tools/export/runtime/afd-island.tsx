// Added by the WordPress exporter (tools/export/instrument.mjs) to its own copy of the site, never to the site itself.
// __afdIsland(name, Impl) returns a component that draws
//     <template data-afd-start="<name>" data-afd-props="<props as JSON>"></template>
//     <Impl {...props} />
//     <template data-afd-end="<name>"></template>
// so the server's HTML says where each client component's output starts and ends and what it was given. React escapes
// the attribute; a <template> may stand in every content model the site uses (rows, lists, phrasing, select).
// The JSON drops functions, undefined, symbols, React elements and other React objects ($$typeof), promises, and the
// top-level `children`; Dates become ISO strings, Maps objects, Sets and typed arrays arrays, BigInts strings; a
// reference back to an enclosing object (a cycle) is dropped. Anything that is not a component is returned unchanged.
import { createElement, Fragment, type ReactElement } from "react";

const MEMO = Symbol.for("react.memo");
const FORWARD_REF = Symbol.for("react.forward_ref");

function isComponent(value: unknown): boolean {
  if (typeof value === "function") return true;
  if (typeof value !== "object" || value === null) return false;
  const tag = (value as { $$typeof?: unknown }).$$typeof;
  return tag === MEMO || tag === FORWARD_REF;
}

function plain(value: unknown, ancestors: object[]): unknown {
  if (value === null) return null;
  switch (typeof value) {
    case "string":
    case "boolean":
      return value;
    case "number":
      return Number.isFinite(value) ? value : null;
    case "bigint":
      return value.toString();
    case "object":
      break;
    default:
      return undefined; // undefined, functions, symbols
  }
  const object = value as Record<string, unknown>;
  if ("$$typeof" in object) return undefined;
  if (typeof (object as { then?: unknown }).then === "function") return undefined;
  if (ancestors.includes(object)) return undefined;
  if (object instanceof Date) return Number.isNaN(object.getTime()) ? null : object.toISOString();
  ancestors.push(object);
  try {
    if (Array.isArray(object)) return object.map((item) => plain(item, ancestors) ?? null);
    if (object instanceof Map) return plain(Object.fromEntries(object), ancestors);
    if (object instanceof Set) return plain([...object], ancestors);
    if (ArrayBuffer.isView(object)) return Array.from(object as unknown as ArrayLike<number>);
    if (typeof (object as { toJSON?: unknown }).toJSON === "function") return plain((object as { toJSON: () => unknown }).toJSON(), ancestors);
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(object)) {
      const kept = plain(item, ancestors);
      if (kept !== undefined) out[key] = kept;
    }
    return out;
  } finally {
    ancestors.pop();
  }
}

function propsJson(props: Record<string, unknown>): string {
  const { children: _children, ...rest } = props;
  return JSON.stringify(plain(rest, []) ?? {});
}

export function __afdIsland<T>(name: string, impl: T): T {
  if (!isComponent(impl)) return impl;
  function Island(props: Record<string, unknown>): ReactElement {
    return createElement(
      Fragment,
      null,
      createElement("template", { "data-afd-start": name, "data-afd-props": propsJson(props) }),
      createElement(impl as never, props),
      createElement("template", { "data-afd-end": name }),
    );
  }
  Object.defineProperty(Island, "name", { value: name });
  (Island as { displayName?: string }).displayName = name;
  return Island as unknown as T;
}
