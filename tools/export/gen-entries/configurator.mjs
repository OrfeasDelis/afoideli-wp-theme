// assets/js/gen/configurator.js: window.AFD.lib.configurator.
export default {
  name: "configurator",
  file: "configurator.js",
  doc: "The two configurators' rules (components/pages/configurator): Itaca's and Octo X's selection read from the address, their steps and summary (itaca.ts, octo-x.ts), the address read and written (query.ts), the summary's and the configurator's ids (types.ts), and the system's icons they draw (components/ui/Icon/paths.ts).",
  source: `
export { resolveItaca, itacaSteps, itacaSummary, chooseItaca, ITACA_KEYS } from "@/components/pages/configurator/itaca";
export { resolveOcto, octoSteps, octoSummary, chooseOcto, OCTO_KEYS } from "@/components/pages/configurator/octo-x";
export { parseQuery, withQuery, sameQuery } from "@/components/pages/configurator/query";
export { SUMMARY_ID, CONFIG_ID } from "@/components/pages/configurator/types";
export { ICON_SHAPES } from "@/components/ui/Icon/paths";
`,
};
