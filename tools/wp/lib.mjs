// Shared paths and helpers of the test WordPress (tools/wp): where it lives, how to start, stop and reach it.
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const WORK = join(ROOT, ".work");
export const THEME = join(ROOT, "theme/afoideli");
export const SOURCES = process.env.AFD_WP_SOURCES ?? "/home/claude/wp-src";
export const PORT = Number(process.env.AFD_WP_PORT ?? 8881);
export const HOST = "localhost";
export const STATE_FILE = join(WORK, "wp-harness.json");
export const PID_FILE = join(WORK, "wp.pid");
export const DEBUG_LOG = join(WORK, "wp-debug.log");
export const SERVER_LOG = join(WORK, "wp-server.log");
export const BENCH_LOG = join(WORK, "wp-bench.log");
export const PASSWORD_FILE = join(WORK, "wp-admin-password.txt");
/** Where the test WordPress writes the mail it would send (tools/wp/mu-mail.php), one .eml file per message. */
export const MAIL_DIR = join(WORK, "wp-mail");

/** The harness's layout: the server's document root, WordPress's folder in it and the site's address. */
export function harness() {
  if (!existsSync(STATE_FILE)) throw new Error("No test WordPress: run npm run wp:setup first");
  return JSON.parse(readFileSync(STATE_FILE, "utf8"));
}

/** The layout for a sub-path ("" for the host's root). */
export function layout(subPath = "") {
  const docroot = join(WORK, subPath === "" ? "wp" : "wp-root");
  const wpDir = subPath === "" ? docroot : join(docroot, subPath.replace(/^\//, ""));
  return { docroot, wpDir, subPath, url: `http://${HOST}:${PORT}${subPath}`, dbDir: join(WORK, "wp-db") };
}

export function writeState(state) {
  mkdirSync(WORK, { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + "\n");
}

/** Runs PHP's command line with the given arguments, failing on a non-zero exit. */
export function php(args, options = {}) {
  return execFileSync("php", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024, ...options });
}

/** Whether something answers on the harness's port. */
export async function answering(url) {
  try {
    const response = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(2000) });
    await response.arrayBuffer();
    return true;
  } catch {
    return false;
  }
}

/**
 * Starts PHP's built-in server for the harness, in its own process group, and waits until it answers. AFD_WP_PHP_INI
 * adds PHP settings for a test, comma-separated (`pcre.jit=0,pcre.backtrack_limit=20000`).
 */
export async function startServer() {
  const state = harness();
  if (existsSync(PID_FILE)) await stopServer();
  const out = openSync(SERVER_LOG, "a");
  const extra = (process.env.AFD_WP_PHP_INI ?? "").split(",").filter((setting) => /^[a-z_.]+=[^,]*$/u.test(setting)).flatMap((setting) => ["-d", setting]);
  const child = spawn(
    "php",
    [
      ...extra,
      "-d", "opcache.enable=1",
      "-d", "opcache.enable_cli=1",
      "-d", "memory_limit=128M",
      "-d", "upload_max_filesize=256M",
      "-d", "post_max_size=256M",
      "-d", "max_execution_time=120",
      "-S", `${HOST}:${PORT}`,
      "-t", state.docroot,
      join(ROOT, "tools/wp/router.php"),
    ],
    { cwd: state.docroot, detached: true, stdio: ["ignore", out, out], env: { ...process.env, PHP_CLI_SERVER_WORKERS: "4", AFD_WP_SUBPATH: state.subPath } },
  );
  child.unref();
  writeFileSync(PID_FILE, String(child.pid));
  for (let i = 0; i < 100; i += 1) {
    if (await answering(`http://${HOST}:${PORT}/`)) return child.pid;
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`The test WordPress did not answer on port ${PORT}; see ${SERVER_LOG}`);
}

/** Stops the server this harness started: the process group of the PID it wrote, never anything by name. */
export async function stopServer() {
  if (!existsSync(PID_FILE)) return false;
  const pid = Number(readFileSync(PID_FILE, "utf8"));
  rmSync(PID_FILE, { force: true });
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      process.kill(pid, "SIGTERM");
    } catch {
      return false;
    }
  }
  for (let i = 0; i < 50; i += 1) {
    if (!(await answering(`http://${HOST}:${PORT}/`))) return true;
    await new Promise((done) => setTimeout(done, 100));
  }
  try {
    process.kill(-pid, "SIGKILL");
  } catch {
    // Already gone.
  }
  return true;
}
