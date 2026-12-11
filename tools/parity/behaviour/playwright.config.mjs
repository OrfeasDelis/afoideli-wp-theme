// The behaviour specs of the theme's scripts (SPEC 9, Behaviour). Projects: `oracle` runs every interaction spec against
// the unmodified Node site, which proves the spec; `dev` runs the same specs against the dev server (the pack as the
// theme prints it, with the theme's scripts); `compare` runs the structural comparisons, which drive both at once.
// `npm run behaviour` (run.mjs) starts both servers, runs this, and stops them. Origins: AFD_ORACLE, AFD_DEV.
import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, devices } from "@playwright/test";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORK = path.resolve(HERE, "../../../.work/behaviour");
const ORACLE = process.env.AFD_ORACLE ?? "http://localhost:3204";
const DEV = process.env.AFD_DEV ?? "http://localhost:3205";
const COMPARE = /compare[^/]*\.spec\.mjs$/u;

export default defineConfig({
  testDir: HERE,
  outputDir: path.join(WORK, "results"),
  forbidOnly: true,
  fullyParallel: true,
  workers: Number(process.env.AFD_WORKERS ?? 2),
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [["list"], ["json", { outputFile: path.join(WORK, "report.json") }]],
  use: { ...devices["Desktop Chrome"], trace: "retain-on-failure" },
  projects: [
    { name: "oracle", testIgnore: COMPARE, use: { target: "oracle", origin: ORACLE } },
    { name: "dev", testIgnore: COMPARE, use: { target: "dev", origin: DEV } },
    { name: "compare", testMatch: COMPARE, use: { oracleOrigin: ORACLE, devOrigin: DEV } },
  ],
});
