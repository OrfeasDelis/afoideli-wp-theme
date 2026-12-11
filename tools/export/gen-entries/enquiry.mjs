// assets/js/gen/enquiry.js: window.AFD.lib.enquiry.
export default {
  name: "enquiry",
  file: "enquiry.js",
  doc: "The enquiry form's rules (lib/mail/rules.ts) and the checks its fields run in the browser (components/ui/EnquiryForm/live-checks.ts).",
  source: `
export * from "@/lib/mail/rules";
export { liveProblems, controlProblem, problemMessages, controlPart } from "@/components/ui/EnquiryForm/live-checks";
`,
};
