// The Node site's own enquiry code, compiled from the unmodified copy (.work/oracle) with esbuild and loaded in this
// process, for the tests that hold the theme's PHP to it (tools/wp/enquiry-rules-test.mjs, enquiry-test.mjs): the
// rules and the reading of a request (lib/mail/rules.ts, request.ts), the token (form-token.ts), the limits' keys
// (limits.ts, lib/security/client-address.ts), the email's text and subject (enquiry-mail.ts), the message as the site
// writes it (message.ts) and the mail settings' reading (lib/env.ts). Nothing is rewritten: the expected answers come
// from the site.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import { ROOT } from "./lib.mjs";

const ORACLE = path.join(ROOT, ".work", "oracle");

const ENTRY = `
export * from "@/lib/mail/rules";
export { readEnquiry } from "@/lib/mail/request";
export { issueFormToken, checkFormToken, isTokenShaped, MAX_FORM_AGE_MS } from "@/lib/mail/form-token";
export { networkKeyOf, ENQUIRY_LIMITS } from "@/lib/mail/limits";
export { clientAddress, limitKeyOf } from "@/lib/security/client-address";
export { enquiryText, enquirySubject, MAIL_WORDS } from "@/lib/mail/enquiry-mail";
export { renderMessage, bodyOf, headerOf, decodeWords } from "@/lib/mail/message";
export { parseEnv } from "@/lib/env";
`;

let loaded = null;

/** The site's enquiry code, compiled once per process. */
export async function siteMail() {
  if (loaded !== null) return loaded;
  if (!fs.existsSync(path.join(ORACLE, "tsconfig.json"))) throw new Error("no copy of the site in .work/oracle");
  const out = await esbuild.build({
    stdin: { contents: ENTRY, resolveDir: ORACLE, sourcefile: "afd-enquiry-test-entry.ts", loader: "ts" },
    bundle: true,
    format: "esm",
    platform: "node",
    target: "node22",
    write: false,
    legalComments: "none",
    tsconfig: path.join(ORACLE, "tsconfig.json"),
    absWorkingDir: ORACLE,
    define: { "process.env.NODE_ENV": '"production"' },
    plugins: [
      {
        name: "stub-server-only",
        setup(build) {
          build.onResolve({ filter: /^server-only$/ }, () => ({ path: "server-only", namespace: "afd-stub" }));
          build.onLoad({ filter: /.*/, namespace: "afd-stub" }, () => ({ contents: "", loader: "js" }));
        },
      },
    ],
    logLevel: "silent",
  });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "afd-enquiry-node-"));
  const file = path.join(dir, "site-mail.mjs");
  fs.writeFileSync(file, out.outputFiles[0].text);
  try {
    loaded = await import(pathToFileURL(file).href);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return loaded;
}
