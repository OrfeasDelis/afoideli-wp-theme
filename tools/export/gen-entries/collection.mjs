// assets/js/gen/collection.js: window.AFD.lib.collection.
export default {
  name: "collection",
  file: "collection.js",
  doc: "The collection pages' rules: the tile tabs' keys and the slabs' slot (tile/model.ts), a sideways row's edges (shared/model.ts), the colours band's choice, size rows, saved selection and samples request (components/ui/RangeExplorer/selection.ts, size-unit.ts), its first colour (components/ui/Swatch/options.ts), the system's icons (components/ui/Icon/paths.ts).",
  source: `
export { tabKeyTarget, SLAB_SIZES } from "@/components/templates/collection/tile/model";
export { rowEdges } from "@/components/templates/collection/shared/model";
export { choiceOf, rowsFor, selectionItem, selectionEnquiry } from "@/components/ui/RangeExplorer/selection";
export { sizeWithUnit } from "@/components/ui/RangeExplorer/size-unit";
export { firstChoice } from "@/components/ui/Swatch/options";
export { ICON_SHAPES } from "@/components/ui/Icon/paths";
`,
};
