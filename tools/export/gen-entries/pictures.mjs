// assets/js/gen/pictures.js: window.AFD.lib.pictures.
export default {
  name: "pictures",
  file: "pictures.js",
  doc: "What a loaded picture marks: the contained picture's light-object and cut-out rules (components/ui/Media/light-object.ts), the swatch chip's cut-out test (components/ui/Swatch/cutout.ts), the trim test of wide renders (components/templates/collection/fittings/trim.ts) and its frame's ratio (fittings/model.ts).",
  source: `
export { containedMarks, isLightObject } from "@/components/ui/Media/light-object";
export { hasGroundCorners, isCutout } from "@/components/ui/Swatch/cutout";
export { onPlainGround, trims, trimWindow, trimZoom, TRIM_INSET, TRIM_ZOOM } from "@/components/templates/collection/fittings/trim";
export { WIDE_RENDERS_RATIO } from "@/components/templates/collection/fittings/model";
`,
};
