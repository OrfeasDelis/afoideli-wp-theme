// The Node site's own enquiry code, compiled from the unmodified copy (.work/oracle) with esbuild and loaded in this
// process, for the tests that hold the theme's PHP to it (tools/wp/enquiry-rules-test.mjs, enquiry-test.mjs): the
// rules and the reading of a request (lib/mail/rules.ts, request.ts), the token (form-token.ts), the limits' keys
// (limits.ts, lib/security/client-address.ts), the email's text and subject (enquiry-mail.ts), the message as the site
// writes it (message.ts) and the mail settings' reading (lib/env.ts). Nothing is rewritten: the expected answers come
// from the site.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { pathToFileURL } from "node:url";
import * as esbuild from "esbuild";
import { LOCK, siteEnv } from "../export/lib/common.mjs";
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

/**
 * The site's own handler (lib/mail/enquiry.ts, handleEnquiry) with the site's own content behind it, as its action
 * builds it (components/pages/enquiry-action.ts, enquirySite: the showrooms, the categories, the consent lines, the
 * sender's name, and sitePage, which names every page and item from content), for enquiry-test.mjs to hold the
 * theme's answers and emails to. Only what comes from outside the site's code is given: the site's address (the test
 * WordPress's, so that both write the same links), the token key (the theme's, so that one token is good for both),
 * the clock, the client address, the mail settings' addresses, and a transport that keeps the message it is handed (or
 * fails, as a mail server that refuses). The limits and the spent tokens are the site's own (createEnquiryLimits,
 * createSpentTokens) on the twin's clock, kept between calls until reset, or new for one call. The content layer reads
 * content/ from the working folder, so the twin runs in a process of its own in .work/oracle, as `next start` does.
 */
const TWIN_ENTRY = `
export { handleEnquiry } from "@/lib/mail/enquiry";
export { createEnquiryLimits } from "@/lib/mail/limits";
export { createSpentTokens } from "@/lib/mail/form-token";
export { sitePage } from "@/components/pages/enquiry-pages";
export { getPage, getSite, listShowrooms } from "@/lib/content";
export { enquiryCategoryNames } from "@/components/pages/enquiry-category";
export { consentText, privacyLink } from "@/components/pages/enquiry-consent";
export { siteTranslator } from "@/components/pages/messages";
export { MAIL_WORDS } from "@/lib/mail/enquiry-mail";
`;

/** The twin's process: one JSON line in, one JSON line out, in order. Plain JavaScript. */
const TWIN_RUNNER = String.raw`
import readline from "node:readline";
const site = await import(process.argv[2]);
const origin = process.argv[3];
const key = Buffer.from(process.argv[4], "hex");
let clock = 0;
const now = () => clock;
let limits = site.createEnquiryLimits({ now });
let spent = site.createSpentTokens();
const [el, en, showrooms, privacyEl, privacyEn] = await Promise.all([site.getSite("el"), site.getSite("en"), site.listShowrooms("el"), site.getPage("el", "privacy"), site.getPage("en", "privacy")]);
const enquirySite = {
  url: origin,
  showrooms: new Map(showrooms.items.map((room) => [room.id, room.name])),
  categories: site.enquiryCategoryNames(),
  consent: {
    el: site.consentText(el.enquiry.consent, site.privacyLink(privacyEl, site.siteTranslator("el", "ds")("privacy"))),
    en: site.consentText(en.enquiry.consent, site.privacyLink(privacyEn, site.siteTranslator("en", "ds")("privacy"))),
  },
  sender: site.MAIL_WORDS.sender + " " + el.company.name,
  resolve: site.sitePage,
};
const answer = (value) => process.stdout.write(JSON.stringify(value) + "\n");
for await (const line of readline.createInterface({ input: process.stdin })) {
  const op = JSON.parse(line);
  if (op.op === "reset") {
    limits = site.createEnquiryLimits({ now });
    spent = site.createSpentTokens();
    answer({});
  } else if (op.op === "fromAddress" || op.op === "sending") {
    clock = op.now;
    const results = [];
    for (let i = 0; i < (op.times ?? 1); i += 1) results.push(limits[op.op](op.address));
    answer({ results });
  } else if (op.op === "handle") {
    clock = op.now;
    const data = new FormData();
    for (const [name, value] of op.pairs) data.append(name, value);
    const sent = [];
    const logs = [];
    const result = await site.handleEnquiry(data, { address: op.address }, {
      mail: op.to === null ? null : { SMTP_HOST: "mail.invalid", SMTP_PORT: 465, SMTP_SECURITY: "tls", SMTP_USER: null, SMTP_PASSWORD: null, ENQUIRY_FROM: op.from, ENQUIRY_TO: op.to },
      transport: () => ({
        send: async (envelope, message) => {
          if (op.fail) throw new Error("refused");
          sent.push({ envelope, message });
        },
      }),
      limits: op.fresh ? site.createEnquiryLimits({ now }) : limits,
      spent: op.fresh ? site.createSpentTokens() : spent,
      site: async () => enquirySite,
      now,
      tokenKey: key,
      log: (entry) => logs.push(entry),
    });
    answer({ result, sent, logs });
  } else {
    answer({ error: "unknown op" });
  }
}
`;

/**
 * Starts the twin. `origin` is the site's address the email writes links with; `key` the token key (hex). Returns
 * { call(op), stop() }: call sends one operation and resolves with its answer.
 */
export async function siteTwin({ origin, key }) {
  if (!fs.existsSync(path.join(ORACLE, "tsconfig.json"))) throw new Error("no copy of the site in .work/oracle");
  const out = await esbuild.build({
    stdin: { contents: TWIN_ENTRY, resolveDir: ORACLE, sourcefile: "afd-enquiry-twin-entry.ts", loader: "ts" },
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
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "afd-enquiry-twin-"));
  const bundle = path.join(dir, "site.mjs");
  const runner = path.join(dir, "twin.mjs");
  fs.writeFileSync(bundle, out.outputFiles[0].text);
  fs.writeFileSync(runner, TWIN_RUNNER);
  const child = spawn(process.execPath, [runner, bundle, origin, key], {
    cwd: ORACLE,
    env: { ...process.env, ...siteEnv(), MEDIA_BASE_URL: LOCK.mediaBase },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const lines = readline.createInterface({ input: child.stdout });
  const waiting = [];
  lines.on("line", (line) => waiting.shift()?.resolve(JSON.parse(line)));
  child.on("exit", (code) => {
    for (const entry of waiting.splice(0)) entry.reject(new Error(`the twin stopped (${code})`));
  });
  return {
    call(op) {
      return new Promise((resolve, reject) => {
        waiting.push({ resolve, reject });
        child.stdin.write(JSON.stringify(op) + "\n");
      });
    },
    stop() {
      child.stdin.end();
      fs.rmSync(dir, { recursive: true, force: true });
    },
  };
}
