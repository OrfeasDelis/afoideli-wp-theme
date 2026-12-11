// assets/js/gen/enquiry.js: window.AFD.lib.enquiry.
export default {
  name: "enquiry",
  file: "enquiry.js",
  doc: "The enquiry form's rules (lib/mail/rules.ts), the checks its fields run in the browser (components/ui/EnquiryForm/live-checks.ts), its state and how each action changes it (form-state.ts), the saved list's items as it attaches them (saved-items.ts), the request types (types.ts), the answers the form reads (lib/mail/result.ts, form-result.ts) and the icons it draws (components/ui/Icon/paths.ts).",
  source: `
export * from "@/lib/mail/rules";
export { liveProblems, controlProblem, problemMessages, controlPart } from "@/components/ui/EnquiryForm/live-checks";
export { initialEnquiryFormState, reduceEnquiryForm, fieldState, describedBy } from "@/components/ui/EnquiryForm/form-state";
export { savedContextItem, savedLabel } from "@/components/ui/EnquiryForm/saved-items";
export { ENQUIRY_TYPE_MESSAGES, isEnquiryType } from "@/components/ui/EnquiryForm/types";
export { IDLE } from "@/lib/mail/result";
export { NOT_SENT, CHANGED } from "@/components/ui/EnquiryForm/form-result";
export { ICON_SHAPES } from "@/components/ui/Icon/paths";
`,
};
