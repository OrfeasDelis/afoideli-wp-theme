// site:build: `next build` in both copies, with the picture store's address of site.lock.json (baked into the build).
// The oracle is built from the unmodified copy, the site from the instrumented one. `--only=site|oracle` builds one.
// A copy whose sources have not changed since its last good build is not built again (`--force` builds anyway).
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fail, LOGS, log, ORACLE, run, sha256, SITE, siteEnv } from "./lib/common.mjs";

const args = process.argv.slice(2);
const only = args.find((a) => a.startsWith("--only="))?.slice(7);
const force = args.includes("--force");

/** A digest of a copy's sources (not node_modules, not .next): decides whether its build is current. */
function sourceDigest(dir) {
  const list = execSync(
    "find . -path ./node_modules -prune -o -path ./.next -prune -o -path ./.git -prune -o -name next-env.d.ts -prune -o -name '.afd-*' -prune -o -type f -print0 | sort -z | xargs -0 sha1sum",
    { cwd: dir, maxBuffer: 1 << 28, encoding: "utf8" },
  );
  return sha256(list + JSON.stringify(siteEnv()) + String(fs.existsSync(path.join(dir, ".git"))));
}

async function build(name, dir) {
  if (!fs.existsSync(path.join(dir, ".afd-prepared.json"))) fail(`.work/${name} is not prepared (npm run site:prepare)`);
  const digest = sourceDigest(dir);
  const marker = path.join(dir, ".next", ".afd-built");
  if (!force && fs.existsSync(marker) && fs.readFileSync(marker, "utf8").trim() === digest && fs.existsSync(path.join(dir, ".next", "BUILD_ID"))) {
    log(`${name}: build is current`);
    return;
  }
  log(`${name}: next build`);
  const started = Date.now();
  const logFile = path.join(LOGS, `build-${name}.log`);
  const code = await run(process.execPath, ["node_modules/next/dist/bin/next", "build"], { cwd: dir, env: siteEnv(), logFile });
  if (code !== 0) fail(`${name}: next build failed (exit ${code}), see ${logFile}`);
  fs.writeFileSync(marker, `${digest}\n`);
  log(`${name}: built in ${((Date.now() - started) / 1000).toFixed(0)} s`);
}

for (const [name, dir] of [["oracle", ORACLE], ["site", SITE]]) {
  if (only && only !== name) continue;
  await build(name, dir);
}
