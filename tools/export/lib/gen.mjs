// assets/js/gen/: logic compiled from the site's own TypeScript (the unmodified copy, .work/oracle) with esbuild, as
// classic scripts (IIFE, ES2020) that add to window.AFD.lib without replacing an existing window.AFD. Each entry
// re-exports the functions the site's client code calls; nothing is rewritten. process.env.MEDIA_BASE_URL is the
// build's value (site.lock.json), as next.config.ts writes it into the site's browser code; process.env.NODE_ENV is
// "production". next-intl, imported by the enquiry checks' one hook (useProblemWords, not exported here), is replaced
// by a stub that throws if called; tree-shaking leaves it out. next/navigation, imported by the enquiry form's result
// reader for its one function that asks Next.js (unanswered, not exported), is replaced the same way.
//
// One entry per file of tools/export/gen-entries/: `export default { name, file, doc, source }`. `name` is the member
// of window.AFD.lib, `file` the script's name in assets/js/gen/, `source` the entry module (TypeScript, the site's
// own import paths). A page family adds its own entry file; none edits another's.
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import { EXPORT_DIR, LOCK, ORACLE, sha256 } from "./common.mjs";

const ENTRIES_DIR = path.join(EXPORT_DIR, "gen-entries");

/** Every entry of gen-entries/, in file-name order: [{ name, file, doc, source }]. */
export async function genEntries() {
  const entries = [];
  for (const fileName of fs.readdirSync(ENTRIES_DIR).filter((name) => name.endsWith(".mjs")).sort()) {
    const { default: entry } = await import(pathToFileURL(path.join(ENTRIES_DIR, fileName)).href);
    const ok = entry !== null && typeof entry === "object" && ["name", "file", "doc", "source"].every((key) => typeof entry[key] === "string" && entry[key] !== "");
    if (!ok) throw new Error(`gen-entries/${fileName}: export default { name, file, doc, source }`);
    if (!/^[A-Za-z][A-Za-z0-9]*$/.test(entry.name)) throw new Error(`gen-entries/${fileName}: name must be an identifier`);
    if (!/^[a-z0-9][a-z0-9-]*\.js$/.test(entry.file)) throw new Error(`gen-entries/${fileName}: file must look like name.js`);
    if (entries.some((other) => other.name === entry.name || other.file === entry.file)) throw new Error(`gen-entries/${fileName}: name or file already taken`);
    entries.push(entry);
  }
  return entries;
}

const stubNextIntl = {
  name: "stub-next-intl",
  setup(build) {
    build.onResolve({ filter: /^next-intl$/ }, () => ({ path: "next-intl", namespace: "afd-stub" }));
    build.onResolve({ filter: /^next\/navigation$/ }, () => ({ path: "next/navigation", namespace: "afd-stub" }));
    build.onLoad({ filter: /^next-intl$/, namespace: "afd-stub" }, () => ({
      contents: 'const no = () => { throw new Error("next-intl is not available in the theme"); }; export const useLocale = no; export const useTranslations = no;',
      loader: "js",
    }));
    build.onLoad({ filter: /^next\/navigation$/, namespace: "afd-stub" }, () => ({
      contents: 'const no = () => { throw new Error("next/navigation is not available in the theme"); }; export const unstable_isUnrecognizedActionError = no; export const usePathname = no;',
      loader: "js",
    }));
  },
};

/** Compiles every entry (or only those named); returns [{ name, file, code, bytes, sha256, exports }] (the caller writes them). */
export async function compileGen(only = null) {
  // Its own folder per process: several clones may compile from one copy of the site at once.
  const workDir = path.join(ORACLE, `.afd-gen-${process.pid}`);
  fs.mkdirSync(workDir, { recursive: true });
  const results = [];
  try {
    for (const entry of await genEntries()) {
      const { name } = entry;
      if (only !== null && !only.includes(name)) continue;
      const entryFile = path.join(workDir, `${name}.ts`);
      fs.writeFileSync(entryFile, `// Entry of assets/js/gen/${entry.file} (tools/export/gen-entries).\n${entry.source}`);
      const wrapper = path.join(workDir, `${name}.window.ts`);
      fs.writeFileSync(
        wrapper,
        `import * as lib from "./${name}";\nconst w = window as unknown as { AFD?: { lib?: Record<string, unknown> } };\nw.AFD = w.AFD || {};\nw.AFD.lib = w.AFD.lib || {};\nw.AFD.lib[${JSON.stringify(name)}] = Object.freeze({ ...lib });\n`,
      );
      const out = await esbuild.build({
        entryPoints: [wrapper],
        bundle: true,
        format: "iife",
        target: "es2020",
        platform: "browser",
        write: false,
        minify: false,
        legalComments: "none",
        tsconfig: path.join(ORACLE, "tsconfig.json"),
        absWorkingDir: ORACLE,
        define: { "process.env.MEDIA_BASE_URL": JSON.stringify(LOCK.mediaBase), "process.env.NODE_ENV": '"production"' },
        plugins: [stubNextIntl],
        logLevel: "silent",
      });
      let code = out.outputFiles[0].text;
      if (/\bprocess\.env\b/.test(code)) throw new Error(`${entry.file}: process.env left in the output`);
      if (/\brequire\(/.test(code)) throw new Error(`${entry.file}: require() left in the output`);
      // The temporary folder's name must not reach the output: two runs give the same bytes.
      code = code.split(path.basename(workDir)).join(".afd-gen");
      code = `/* Generated by tools/export (lib/gen.mjs) from the site at ${LOCK.commit.slice(0, 12)}. Never edited by hand. */\n${code}`;
      // The names it exports, read by loading it in a bare window.
      const sandbox = { window: {} };
      new Function("window", "fetch", code)(sandbox.window, () => Promise.reject(new Error("no fetch")));
      const exportsList = Object.keys(sandbox.window.AFD.lib[name]).sort();
      results.push({ name, file: entry.file, code, bytes: Buffer.byteLength(code), sha256: sha256(code), exports: exportsList });
    }
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
  return results;
}

/** The site's search matcher (search.js), compiled and loaded in this process: what the theme ships, run in Node. */
export async function searchLib() {
  const [entry] = await compileGen(["search"]);
  const sandbox = {};
  new Function("window", "fetch", entry.code)(sandbox, () => Promise.reject(new Error("no fetch")));
  return sandbox.AFD.lib.search;
}
