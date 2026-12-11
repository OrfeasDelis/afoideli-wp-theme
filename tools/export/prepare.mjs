// site:prepare: copies the pristine site, at the commit of site.lock.json, into .work/site (to be instrumented) and
// .work/oracle (left as it is). The pristine clone is only read: `git rev-parse` and `git archive`.
// Re-running resets both copies' sources to the commit; node_modules is copied once and kept while package-lock.json
// is unchanged; .next is kept (next build replaces it, keeping its cache).
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fail, git, LOCK, log, ORACLE, PRISTINE, sha256, SITE, WORK } from "./lib/common.mjs";

const KEEP = new Set(["node_modules", ".next", ".git"]);

function prepare(dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const name of fs.readdirSync(dest)) {
    if (!KEEP.has(name)) fs.rmSync(path.join(dest, name), { recursive: true, force: true });
  }
  execSync(`git -C ${JSON.stringify(PRISTINE)} archive --format=tar ${LOCK.commit} | tar -x -C ${JSON.stringify(dest)}`, {
    stdio: ["ignore", "inherit", "inherit"],
    maxBuffer: 1 << 30,
  });
  const lockHash = sha256(fs.readFileSync(path.join(dest, "package-lock.json")));
  const marker = path.join(dest, "node_modules", ".afd-copied");
  const copied = fs.existsSync(marker) ? fs.readFileSync(marker, "utf8").trim() : null;
  if (copied !== lockHash) {
    log(`copying node_modules into ${path.relative(WORK, dest)} (once)`);
    fs.rmSync(path.join(dest, "node_modules"), { recursive: true, force: true });
    execSync(`cp -a ${JSON.stringify(path.join(PRISTINE, "node_modules"))} ${JSON.stringify(dest)}/`, { stdio: "inherit" });
    fs.writeFileSync(marker, `${lockHash}\n`);
  }
  // An empty repository makes the copy its own Git boundary, as the pristine clone is: Next.js looks for the
  // workspace root no higher than the nearest .git, and would otherwise take this repository's package-lock.json.
  if (!fs.existsSync(path.join(dest, ".git"))) execSync("git init -q", { cwd: dest });
  fs.writeFileSync(path.join(dest, ".afd-prepared.json"), `${JSON.stringify({ commit: LOCK.commit, at: new Date().toISOString() })}\n`);
}

if (!fs.existsSync(path.join(PRISTINE, ".git"))) fail(`the site's clone is not at ${PRISTINE} (set AFD_SITE_SRC)`);
const head = git(PRISTINE, "rev-parse", "HEAD");
if (head !== LOCK.commit) fail(`the site's clone is at ${head}, site.lock.json names ${LOCK.commit}: refusing to run`);
const lockOfClone = sha256(fs.readFileSync(path.join(PRISTINE, "package-lock.json")));
const lockAtCommit = sha256(execSync(`git -C ${JSON.stringify(PRISTINE)} show ${LOCK.commit}:package-lock.json`, { maxBuffer: 1 << 28 }));
if (lockOfClone !== lockAtCommit) fail("the clone's package-lock.json differs from the commit's: its node_modules may not match");
if (!fs.existsSync(path.join(PRISTINE, "node_modules", "next"))) fail("the site's clone has no node_modules (run npm ci there first)");

const only = process.argv.slice(2).find((a) => a.startsWith("--only="))?.slice(7);
for (const [name, dest] of [["oracle", ORACLE], ["site", SITE]]) {
  if (only && only !== name) continue;
  log(`preparing .work/${name} at ${LOCK.commit.slice(0, 12)}`);
  prepare(dest);
}
log("prepared");
