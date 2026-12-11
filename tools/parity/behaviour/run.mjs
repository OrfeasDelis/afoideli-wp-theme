// npm run behaviour: the theme's scripts against the Node site, in one command. Builds the oracle when it has no build
// (tools/export prepare and build, the oracle only), starts it (`next start`, port AFD_ORACLE_PORT, 3204) and the dev
// server (tools/dev/serve.mjs, AFD_DEV_PORT, 3205), makes the stand-in search cards from the oracle
// (tools/dev/search-cards.mjs), runs the Playwright projects (oracle, dev, compare), stops both servers by the PIDs it
// started, and prints a table: each spec file's passed and failed tests on each target, and each comparison's count of
// differences. Exits with Playwright's code. Extra arguments go to Playwright (`npm run behaviour -- -g menu`).
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serverEnv } from "../../export/lib/common.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const ORACLE_DIR = path.join(ROOT, ".work", "oracle");
const WORK = path.join(ROOT, ".work", "behaviour");
const ORACLE_PORT = Number(process.env.AFD_ORACLE_PORT ?? 3204);
const DEV_PORT = Number(process.env.AFD_DEV_PORT ?? 3205);
const ORACLE = `http://localhost:${ORACLE_PORT}`;
const DEV = `http://localhost:${DEV_PORT}`;
// The oracle runs as the exporter's servers do (tools/export/lib/common.mjs, serverEnv): with the mail settings that
// make the site draw the sending form, the one the pack holds. Their values reach no one.
const ENV = { ...process.env, ...serverEnv() };

const log = (...args) => console.log(`[behaviour ${new Date().toISOString().slice(11, 19)}]`, ...args);

function step(command, args, options = {}) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: "inherit", env: ENV, ...options });
  if (result.status !== 0) throw new Error(`${[command, ...args].join(" ")} failed (${result.status})`);
}

async function answering(origin) {
  try {
    const response = await fetch(origin, { redirect: "manual" });
    return response.status > 0;
  } catch {
    return false;
  }
}

/** Starts a server in its own process group and waits until `probe` answers 2xx; stop() ends the group by its PID. */
async function start(name, command, args, { cwd, probe, logFile }) {
  if (await answering(probe)) throw new Error(`${probe} already answers: stop the server that holds its port first`);
  fs.mkdirSync(path.dirname(logFile), { recursive: true });
  const out = fs.openSync(logFile, "w");
  const child = spawn(command, args, { cwd, env: { ...ENV, NODE_ENV: "production" }, stdio: ["ignore", out, out], detached: true });
  let exited = false;
  child.on("exit", () => {
    exited = true;
  });
  const stop = async () => {
    if (exited) return;
    const done = new Promise((resolve) => child.once("exit", resolve));
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {
      return;
    }
    const timer = setTimeout(() => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        // gone
      }
    }, 5000);
    await done;
    clearTimeout(timer);
    log(`${name} stopped (pid ${child.pid})`);
  };
  const begun = Date.now();
  for (;;) {
    if (exited) throw new Error(`${name} exited, see ${logFile}`);
    try {
      const response = await fetch(probe, { redirect: "manual" });
      if (response.ok) break;
    } catch {
      // not yet
    }
    if (Date.now() - begun > 90_000) {
      await stop();
      throw new Error(`${name} did not answer within 90 s, see ${logFile}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  log(`${name} on ${probe} (pid ${child.pid})`);
  return { stop };
}

/** One line per spec file and target, and the comparisons' difference counts, from Playwright's JSON report. */
function summary(file) {
  if (!fs.existsSync(file)) return "no report";
  const report = JSON.parse(fs.readFileSync(file, "utf8"));
  const rows = new Map();
  const differences = [];
  const visit = (suite, specFile) => {
    const fileName = suite.file ?? specFile;
    for (const spec of suite.specs ?? []) {
      for (const test of spec.tests ?? []) {
        const result = test.results?.[test.results.length - 1];
        const status = test.status === "expected" ? "passed" : test.status === "skipped" ? "skipped" : "failed";
        const key = `${path.basename(fileName)}|${test.projectName}`;
        const row = rows.get(key) ?? { passed: 0, failed: 0, skipped: 0 };
        row[status] += 1;
        rows.set(key, row);
        if (test.projectName === "compare") {
          const counts = (test.annotations ?? []).filter((note) => note.type === "differences").map((note) => note.description);
          differences.push(`${status === "passed" ? "ok  " : "FAIL"} ${spec.title}${counts.length ? `: ${counts.join("; ")}` : result?.error ? ` (${String(result.error.message ?? "").split("\n")[0].slice(0, 100)})` : ""}`);
        }
      }
    }
    for (const child of suite.suites ?? []) visit(child, fileName);
  };
  for (const suite of report.suites ?? []) visit(suite, suite.file);
  const files = [...new Set([...rows.keys()].map((key) => key.split("|")[0]))].sort();
  const cell = (file, project) => {
    const row = rows.get(`${file}|${project}`);
    return row === undefined ? "–" : `${row.passed} passed${row.failed ? `, ${row.failed} FAILED` : ""}${row.skipped ? `, ${row.skipped} skipped` : ""}`;
  };
  const lines = ["", "spec file | oracle | dev server | compare", "--- | --- | --- | ---"];
  for (const file of files) lines.push(`${file} | ${cell(file, "oracle")} | ${cell(file, "dev")} | ${cell(file, "compare")}`);
  lines.push("", "comparisons (differences per snapshot):", ...differences);
  return lines.join("\n");
}

const extra = process.argv.slice(2);
let oracle = null;
let dev = null;
let code = 1;
// Interrupted: the servers this run started are stopped, by their PIDs, before it ends.
for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    if (dev !== null) await dev.stop();
    if (oracle !== null) await oracle.stop();
    process.exit(130);
  });
}
try {
  if (!fs.existsSync(path.join(ORACLE_DIR, ".next", "BUILD_ID"))) {
    log("no oracle build: preparing and building .work/oracle");
    step(process.execPath, ["tools/export/prepare.mjs", "--only=oracle"]);
    step(process.execPath, ["tools/export/build.mjs", "--only=oracle"]);
  }
  oracle = await start("oracle", process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "localhost", "-p", String(ORACLE_PORT)], {
    cwd: ORACLE_DIR,
    probe: `${ORACLE}/healthz`,
    logFile: path.join(WORK, "oracle.log"),
  });
  dev = await start("dev server", process.execPath, ["tools/dev/serve.mjs", `--port=${DEV_PORT}`], { cwd: ROOT, probe: `${DEV}/theme/data/manifest.json`, logFile: path.join(WORK, "dev.log") });
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "theme/afoideli/data/manifest.json"), "utf8"));
  const cards = path.join(ROOT, ".work/dev/search-cards-el.json");
  const current = fs.existsSync(cards) && JSON.parse(fs.readFileSync(cards, "utf8")).version === manifest.site.commit.slice(0, 8);
  if (!current || fs.statSync(cards).mtimeMs < fs.statSync(path.join(ROOT, "theme/afoideli/data/manifest.json")).mtimeMs) {
    log("making the stand-in search cards from the oracle");
    step(process.execPath, ["tools/dev/search-cards.mjs", `--origin=${ORACLE}`]);
  }
  fs.rmSync(path.join(WORK, "report.json"), { force: true });
  const run = spawnSync(process.execPath, ["node_modules/@playwright/test/cli.js", "test", "-c", "tools/parity/behaviour/playwright.config.mjs", ...extra], {
    cwd: ROOT,
    stdio: "inherit",
    env: { ...ENV, AFD_ORACLE: ORACLE, AFD_DEV: DEV },
  });
  code = run.status ?? 1;
} catch (error) {
  console.error(`behaviour: ${error.message}`);
} finally {
  if (dev !== null) await dev.stop();
  if (oracle !== null) await oracle.stop();
}
const table = summary(path.join(WORK, "report.json"));
fs.mkdirSync(WORK, { recursive: true });
fs.writeFileSync(path.join(WORK, "summary.md"), `${table}\n`);
console.log(table);
process.exit(code);
