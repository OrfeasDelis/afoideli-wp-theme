// Paths, the lock, and small helpers every exporter step shares.
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const WORK = path.join(ROOT, ".work");
export const SITE = path.join(WORK, "site"); // the instrumented copy
export const ORACLE = path.join(WORK, "oracle"); // the unmodified copy
export const CRAWL = path.join(WORK, "crawl");
export const LOGS = path.join(WORK, "logs");
export const THEME = path.join(ROOT, "theme", "afoideli");
export const DATA = path.join(THEME, "data");
export const ASSETS = path.join(THEME, "assets");
export const EXPORT_DIR = path.join(ROOT, "tools", "export");

export const LOCK = JSON.parse(fs.readFileSync(path.join(ROOT, "site.lock.json"), "utf8"));

/** The pristine clone of the site: never written to. */
export const PRISTINE = path.resolve(process.env.AFD_SITE_SRC ?? "/home/claude/orfeasdelis/afoideli-web");

/** The crawl's server, and the oracle the checks start (AFD_ORACLE_PORT moves it, when another oracle holds 3202). */
export const PORTS = { site: 3201, oracle: Number(process.env.AFD_ORACLE_PORT ?? 3202) };
export const LANGS = ["el", "en"];

export function log(...args) {
  const t = new Date().toISOString().slice(11, 19);
  console.log(`[${t}]`, ...args);
}

export function fail(message) {
  console.error(`ERROR: ${message}`);
  process.exit(1);
}

export function sha256(data) {
  return createHash("sha256").update(data).digest("hex");
}

export function sha1_16(data) {
  return createHash("sha1").update(data).digest("hex").slice(0, 16);
}

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function writeJson(file, value, pretty = true) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, pretty ? `${JSON.stringify(value, null, 2)}\n` : JSON.stringify(value));
}

export function git(cwd, ...args) {
  return execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" }).trim();
}

/** Runs a command, streaming its output to a log file; resolves with the exit code. */
export function run(cmd, args, { cwd, env, logFile, quiet = false } = {}) {
  return new Promise((resolve, reject) => {
    fs.mkdirSync(path.dirname(logFile ?? path.join(LOGS, "x")), { recursive: true });
    const out = logFile ? fs.openSync(logFile, "w") : "inherit";
    const child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", out, out] });
    child.on("error", reject);
    child.on("exit", (code) => {
      if (logFile) fs.closeSync(out);
      if (code !== 0 && !quiet && logFile) console.error(fs.readFileSync(logFile, "utf8").slice(-4000));
      resolve(code);
    });
  });
}

/** The environment both builds and both servers run with. */
export function siteEnv() {
  return { MEDIA_BASE_URL: LOCK.mediaBase, NEXT_TELEMETRY_DISABLED: "1" };
}

/**
 * Mail settings for the servers only (the crawl's and every oracle's `next start`, never a build): with SMTP_HOST,
 * ENQUIRY_FROM and ENQUIRY_TO set, the site draws its enquiry forms as a server that sends (lib/env.ts), so the pack
 * holds the sending form, the form the theme sends with. No secret is needed to draw it and nothing is sent while
 * pages are only fetched. The values reach no one: `.invalid` is a top-level domain that never resolves (RFC 2606).
 * verify.mjs checks that none of them is in the pack.
 */
export const EXPORT_MAIL = Object.freeze({ SMTP_HOST: "mail.invalid", ENQUIRY_FROM: "sender@export.invalid", ENQUIRY_TO: "owner@export.invalid" });

/** The environment the servers run with: the builds' and the mail settings above. */
export function serverEnv() {
  return { ...siteEnv(), ...EXPORT_MAIL };
}

/** Key and language of a site path. */
export function splitPath(sitePath) {
  if (sitePath === "/en") return { lang: "en", key: "/" };
  if (sitePath.startsWith("/en/")) return { lang: "en", key: sitePath.slice(3) };
  return { lang: "el", key: sitePath };
}

export function sitePathOf(lang, key) {
  if (lang === "el") return key;
  return key === "/" ? "/en" : `/en${key}`;
}

/** A file name for a key: stable, readable, unique. */
export function keyFile(key) {
  if (key === "/") return "_index";
  const safe = key.slice(1).replace(/[^A-Za-z0-9._-]+/g, "~");
  return safe.length > 150 ? `${safe.slice(0, 120)}~${sha1_16(key)}` : safe;
}

export function fmtBytes(n) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}
