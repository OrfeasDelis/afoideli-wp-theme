// site:instrument: wraps every exported component of every "use client" file of .work/site so that the server render
// leaves a marker with the component's name and props before its output and an end marker after it (SPEC 4).
//
// For each file whose first statement is the "use client" directive, each exported binding with a PascalCase name
// that holds a component (a function declaration, a const holding an arrow or function expression, or memo(...) /
// forwardRef(...) of one) is renamed in its declaration only (Foo -> Foo$impl), loses its `export`, and directly after
// that statement the file gets
//     export const Foo = __afdIsland("Foo", Foo$impl);
// so every use of Foo, in the file and elsewhere, reaches the wrapper; default exports and `export { Foo }` lists are
// handled the same way with a local const. The wrapper is inserted after the declaration, not at the end of the file,
// so a top-level use later in the module finds it initialised; a top-level use BEFORE the declaration (which a
// function declaration's hoisting allowed) would now hit the const's temporal dead zone, so such an export is left
// unwrapped and reported. Edits are text splices at the parser's positions: everything else in the file stays as it is.
//
// Left unwrapped, by rule: hooks (use…), lower-case and ALL_CAPS names, types and interfaces, classes, consts whose
// value is not a function or memo/forwardRef call (contexts, objects), re-exports from other files, and the files
// under app/ (Next's route conventions: error boundaries and the global error document, which draws <html>).
// The list of what was wrapped and left is written to .work/site/afd-instrumentation.json.
// It also adds one route, /afd-export-not-found (runtime/not-found-page.tsx): the site's Not found page as a page,
// since the server HTML of a 404 has an empty body (Next.js sends its tree only to the browser).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { EXPORT_DIR, fail, log, SITE, writeJson } from "./lib/common.mjs";

// Re-extract the copy's sources at the lock's commit first, so instrumenting is always applied to pristine files.
execFileSync(process.execPath, [path.join(EXPORT_DIR, "prepare.mjs"), "--only=site"], { stdio: "inherit" });

const require = createRequire(path.join(SITE, "package.json"));
const ts = require("typescript");

const ROOTS = ["app", "components", "lib", "i18n"];
const RUNTIME_SRC = path.join(EXPORT_DIR, "runtime", "afd-island.tsx");
const RUNTIME_DEST = path.join(SITE, "lib", "afd-island.tsx");
const NOT_FOUND_SRC = path.join(EXPORT_DIR, "runtime", "not-found-page.tsx");
const NOT_FOUND_DEST = path.join(SITE, "app", "[locale]", "(site)", "afd-export-not-found", "page.tsx");
const IMPORT_LINE = 'import { __afdIsland } from "@/lib/afd-island";';

const isPascal = (name) => /^[A-Z][A-Za-z0-9]*$/.test(name) && /[a-z]/.test(name);

function listFiles(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full));
    else if (/\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts")) out.push(full);
  }
  return out;
}

function hasModifier(node, kind) {
  return (ts.getModifiers?.(node) ?? node.modifiers ?? []).some((m) => m.kind === kind);
}

function isUseClient(sf) {
  const first = sf.statements[0];
  return first !== undefined && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === "use client";
}

/** A const initializer that holds a component: a function, or memo/forwardRef of one (also React.memo). */
function componentInit(init) {
  if (init === undefined) return false;
  let e = init;
  while (ts.isParenthesizedExpression(e) || ts.isAsExpression(e) || ts.isSatisfiesExpression?.(e)) e = e.expression;
  if (ts.isArrowFunction(e) || ts.isFunctionExpression(e)) return true;
  if (ts.isCallExpression(e)) {
    const callee = e.expression;
    const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : "";
    return name === "memo" || name === "forwardRef";
  }
  return false;
}

/** Does a function-like body draw the whole document (<html>)? */
function drawsDocument(node) {
  let found = false;
  const visit = (n) => {
    if (found) return;
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && n.tagName.getText() === "html") found = true;
    else ts.forEachChild(n, visit);
  };
  visit(node);
  return found;
}

/** Positions of identifiers named `name` evaluated at module top level (not inside a function or a type). */
function topLevelUses(sf, name, declNode) {
  const uses = [];
  const visit = (n, inFn) => {
    if (n === declNode) return;
    if (ts.isTypeNode(n) || ts.isInterfaceDeclaration(n) || ts.isTypeAliasDeclaration(n) || ts.isImportDeclaration(n)) return;
    const fn = inFn || ts.isFunctionLike(n) || ts.isClassDeclaration(n) || ts.isClassExpression(n);
    if (ts.isIdentifier(n) && n.text === name && !inFn) {
      const p = n.parent;
      const isPropName = p && (ts.isPropertyAccessExpression(p) && p.name === n || ts.isPropertyAssignment(p) && p.name === n || ts.isJsxAttribute(p));
      if (!isPropName && !(ts.isExportSpecifier(p))) uses.push(n.getStart(sf));
    }
    ts.forEachChild(n, (c) => visit(c, fn));
  };
  ts.forEachChild(sf, (c) => visit(c, false));
  return uses;
}

const report = { wrapped: [], left: [], files: 0 };

function instrument(file) {
  const rel = path.relative(SITE, file);
  const text = fs.readFileSync(file, "utf8");
  const kind = file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, kind);
  if (!isUseClient(sf)) return;
  report.files++;
  const inApp = rel.startsWith(`app${path.sep}`);
  const edits = []; // { pos, end, text }
  const left = (name, why) => report.left.push({ file: rel, name, why });

  // Local declarations by name: functions (with overloads) and const declarators.
  const fnDecls = new Map();
  const varDecls = new Map();
  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st) && st.name) fnDecls.set(st.name.text, [...(fnDecls.get(st.name.text) ?? []), st]);
    if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name)) varDecls.set(d.name.text, { st, d });
  }

  // Names to wrap: name -> { exported: "named" | "default" | "list" }
  const targets = new Map();
  const consider = (name, how) => {
    if (!isPascal(name)) return; // hooks, lower-case and ALL_CAPS names stay
    if (inApp) return left(name, "a file of app/ (Next's route conventions)");
    const fns = fnDecls.get(name);
    const v = varDecls.get(name);
    if (fns) {
      const impl = fns.find((f) => f.body) ?? fns[fns.length - 1];
      if (drawsDocument(impl)) return left(name, "draws <html>");
      targets.set(name, { how, kind: "function", decls: fns, after: fns[fns.length - 1] });
    } else if (v) {
      if (!componentInit(v.d.initializer)) return left(name, "a const that holds no function, memo or forwardRef");
      if (v.st.declarationList.flags & (ts.NodeFlags.Let) || !(v.st.declarationList.flags & ts.NodeFlags.Const)) return left(name, "not a const");
      targets.set(name, { how, kind: "const", decls: [v.d], st: v.st, after: v.st });
    } else {
      left(name, "no local declaration");
    }
  };

  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st) && st.name && hasModifier(st, ts.SyntaxKind.ExportKeyword)) {
      consider(st.name.text, hasModifier(st, ts.SyntaxKind.DefaultKeyword) ? "default" : "named");
    } else if (ts.isFunctionDeclaration(st) && !st.name && hasModifier(st, ts.SyntaxKind.DefaultKeyword)) {
      left("(anonymous default)", "an anonymous default export");
    } else if (ts.isVariableStatement(st) && hasModifier(st, ts.SyntaxKind.ExportKeyword)) {
      for (const d of st.declarationList.declarations) if (ts.isIdentifier(d.name)) consider(d.name.text, "named");
    } else if (ts.isClassDeclaration(st) && hasModifier(st, ts.SyntaxKind.ExportKeyword) && st.name && isPascal(st.name.text)) {
      left(st.name.text, "a class");
    } else if (ts.isExportDeclaration(st) && !st.moduleSpecifier && !st.isTypeOnly && st.exportClause && ts.isNamedExports(st.exportClause)) {
      for (const el of st.exportClause.elements) if (!el.isTypeOnly) consider((el.propertyName ?? el.name).text, "list");
    } else if (ts.isExportAssignment(st) && !st.isExportEquals && ts.isIdentifier(st.expression)) {
      consider(st.expression.text, "list");
    }
  }

  for (const [name, t] of targets) {
    // A top-level use before the wrapper is defined would meet the const's temporal dead zone.
    const wrapperAt = t.after.end;
    const early = topLevelUses(sf, name, null).filter((pos) => pos < wrapperAt && !t.decls.some((d) => pos >= d.getStart(sf) && pos < d.end));
    if (early.length > 0) {
      left(name, "used at the module's top level before its declaration");
      continue;
    }
    // A const statement holding other declarators too: keep their export.
    if (t.kind === "const" && t.st.declarationList.declarations.length > 1) {
      left(name, "declared with other names in one statement");
      continue;
    }
    for (const d of t.decls) {
      // Drop `export` (and `default`) from the declaration.
      const statement = t.kind === "function" ? d : t.st;
      for (const m of ts.getModifiers(statement) ?? []) {
        if (m.kind === ts.SyntaxKind.ExportKeyword || m.kind === ts.SyntaxKind.DefaultKeyword) {
          let end = m.end;
          while (text[end] === " ") end++;
          edits.push({ pos: m.getStart(sf), end, text: "" });
        }
      }
      // Rename the declaration's own name.
      const id = d.name;
      edits.push({ pos: id.getStart(sf), end: id.end, text: `${name}$impl` });
    }
    const call = `__afdIsland(${JSON.stringify(name)}, ${name}$impl)`;
    const line =
      t.how === "named" ? `\nexport const ${name} = ${call};` : t.how === "default" ? `\nconst ${name} = ${call};\nexport default ${name};` : `\nconst ${name} = ${call};`;
    edits.push({ pos: wrapperAt, end: wrapperAt, text: line });
    report.wrapped.push({ file: rel, name, how: t.how, kind: t.kind });
  }
  if (edits.length === 0) return;

  // The import goes directly after the directive, which stays the first statement.
  const directive = sf.statements[0];
  edits.push({ pos: directive.end, end: directive.end, text: `\n${IMPORT_LINE}` });
  // Apply from the end, so earlier positions stay valid. Inserts at one position keep their order.
  const ordered = edits.map((e, i) => ({ ...e, i })).sort((a, b) => b.pos - a.pos || b.i - a.i);
  let out = text;
  for (const e of ordered) out = out.slice(0, e.pos) + e.text + out.slice(e.end);
  fs.writeFileSync(file, out);
}

if (!fs.existsSync(RUNTIME_SRC)) fail(`missing ${RUNTIME_SRC}`);
for (const root of ROOTS) {
  const dir = path.join(SITE, root);
  if (fs.existsSync(dir)) for (const file of listFiles(dir)) instrument(file);
}
fs.copyFileSync(RUNTIME_SRC, RUNTIME_DEST);
fs.mkdirSync(path.dirname(NOT_FOUND_DEST), { recursive: true });
fs.copyFileSync(NOT_FOUND_SRC, NOT_FOUND_DEST);

// Names that two files export: their islands could not be told apart.
const byName = new Map();
for (const w of report.wrapped) byName.set(w.name, [...(byName.get(w.name) ?? []), w.file]);
report.collisions = [...byName].filter(([, files]) => files.length > 1).map(([name, files]) => ({ name, files }));
writeJson(path.join(SITE, "afd-instrumentation.json"), report);
log(`instrumented ${report.files} "use client" files: ${report.wrapped.length} exports wrapped, ${report.left.length} PascalCase exports left`);
for (const l of report.left) log(`  left ${l.name} (${l.file}): ${l.why}`);
if (report.collisions.length) for (const c of report.collisions) log(`  COLLISION ${c.name}: ${c.files.join(", ")}`);
