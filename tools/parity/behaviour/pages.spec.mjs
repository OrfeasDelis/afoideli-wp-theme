// Every page of the pack opens with the theme's scripts and none of them throws; on the oracle, every such page opens
// too (the same addresses). The pack's keys are read from its index.
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const keysOf = (lang) =>
  [...fs.readFileSync(new URL(`../../../theme/afoideli/data/pages-${lang}.idx.php`, import.meta.url), "utf8").matchAll(/^'((?:[^'\\]|\\.)*)' => \[/gmu)]
    .map((match) => match[1].replace(/\\(['\\])/gu, "$1"))
    .filter((key) => !key.startsWith("/__"));
const PATHS = [...keysOf("el"), ...keysOf("en").map((key) => (key === "/" ? "/en" : `/en${key}`))];

test("every page of the pack opens and its scripts throw nothing", async ({ page, site }) => {
  test.setTimeout(PATHS.length * 15_000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(`${site.path(page.url())}: ${error.message}`));
  for (const sitePath of PATHS) {
    const response = await site.open(page, sitePath);
    expect(response.status(), sitePath).toBe(200);
  }
  if (!site.isOracle) expect(errors).toEqual([]);
});
