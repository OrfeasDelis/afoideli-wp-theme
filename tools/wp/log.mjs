// npm run wp:log: prints the test WordPress's debug log and fails if any line of it comes from the theme.
import { existsSync, readFileSync } from "node:fs";
import { DEBUG_LOG, THEME } from "./lib.mjs";

const text = existsSync(DEBUG_LOG) ? readFileSync(DEBUG_LOG, "utf8") : "";
const lines = text.split("\n").filter((line) => line.trim() !== "");
// The theme's files appear under wp-content/themes/afoideli, or under their real path when the theme is a symlink.
const ours = lines.filter((line) => line.includes("/themes/afoideli/") || line.includes(THEME + "/") || /afoideli_/.test(line));
console.log(lines.length === 0 ? "Debug log: empty" : `Debug log: ${lines.length} line(s)\n${lines.join("\n")}`);
if (ours.length > 0) {
  console.error(`\n${ours.length} line(s) from the theme:\n${ours.join("\n")}`);
  process.exit(1);
}
console.log("Nothing from the theme.");
