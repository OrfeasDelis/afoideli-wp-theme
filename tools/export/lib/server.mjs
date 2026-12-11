// Starts `next start` for a built copy on its port, and stops it by the PID it started (never by name). The server runs
// with the mail settings of serverEnv() (the sending form), or with those `env` gives (a test's own mail server).
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { LOGS, log, serverEnv } from "./common.mjs";

export async function startServer(name, dir, port, env = {}) {
  fs.mkdirSync(LOGS, { recursive: true });
  const out = fs.openSync(path.join(LOGS, `server-${name}.log`), "w");
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-H", "localhost", "-p", String(port)], {
    cwd: dir,
    env: { ...process.env, ...serverEnv(), ...env, NODE_ENV: "production" },
    stdio: ["ignore", out, out],
    detached: true, // its own process group, so stop() reaches any worker it forks
  });
  const killGroup = (signal) => {
    try {
      process.kill(-child.pid, signal);
    } catch {
      // already gone
    }
  };
  process.once("exit", () => killGroup("SIGKILL"));
  let exited = false;
  child.on("exit", () => {
    exited = true;
  });
  const origin = `http://localhost:${port}`;
  const started = Date.now();
  for (;;) {
    if (exited) throw new Error(`${name}: next start exited, see ${path.join(LOGS, `server-${name}.log`)}`);
    try {
      const res = await fetch(`${origin}/healthz`, { redirect: "manual" });
      if (res.ok) break;
    } catch {
      // not listening yet
    }
    if (Date.now() - started > 60_000) {
      killGroup("SIGTERM");
      throw new Error(`${name}: not ready after 60 s`);
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  log(`${name}: next start on ${origin} (pid ${child.pid})`);
  return {
    origin,
    pid: child.pid,
    async stop() {
      if (exited) return;
      const done = new Promise((r) => child.once("exit", r));
      killGroup("SIGTERM");
      const timer = setTimeout(() => killGroup("SIGKILL"), 5000);
      await done;
      clearTimeout(timer);
      log(`${name}: stopped (pid ${child.pid})`);
    },
  };
}
