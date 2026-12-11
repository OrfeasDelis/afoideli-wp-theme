// assets/js/gen/sheet.js: window.AFD.lib.sheet.
export default {
  name: "sheet",
  file: "sheet.js",
  doc: "The product sheet's rules: the one selection its stage and finishes share (components/site/finish-link.ts), the finishes chosen one part at a time (components/templates/product/finish-axes.ts), and how many chips each of several option groups shows (groupDisplay in components/templates/product/model.ts).",
  source: `
export { initialLink, chooseFinish, chooseImage, photographOf, firstChoosable, finishShowing } from "@/components/site/finish-link";
export { finishAxes, axisChoice, axisStates, PART_SEPARATOR } from "@/components/templates/product/finish-axes";
export { groupDisplay, GROUP_SHOWN } from "@/components/templates/product/model";
`,
};
