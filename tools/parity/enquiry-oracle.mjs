// An oracle that sends, for the enquiry form's behaviour specs (tools/parity/behaviour/enquiry.spec.mjs,
// compare-enquiry.spec.mjs): the unmodified site (.work/oracle, `next start`) on port 3206 (AFD_ORACLE_PORT), with mail
// settings that point at the test mail server of tools/smtp-sink.mjs on 127.0.0.1:2526 (AFD_SINK_PORT), without TLS,
// which the site allows for a relay on this machine only. The sink writes each message the oracle sends to
// .work/smtp-sink/; while .work/smtp-sink/refuse exists it refuses them. Runs until stopped (SIGTERM, SIGINT), and stops
// what it started. The limits of the site's action are per server process: restart this to start them from zero. While it
// runs, .work/smtp-sink/oracle.json names the oracle it serves; the specs send only on that oracle.
//
//   node tools/parity/enquiry-oracle.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { startServer } from "../export/lib/server.mjs";
import { startSmtpSink } from "../smtp-sink.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PORT = Number(process.env.AFD_ORACLE_PORT ?? 3206);
const SINK_PORT = Number(process.env.AFD_SINK_PORT ?? 2526);

const sink = await startSmtpSink({ port: SINK_PORT, dir: path.join(ROOT, ".work", "smtp-sink") });
const oracle = await startServer("oracle-mail", path.join(ROOT, ".work", "oracle"), PORT, {
  SMTP_HOST: "127.0.0.1",
  SMTP_PORT: String(sink.port),
  SMTP_SECURITY: "none",
  ENQUIRY_FROM: "site@afoideli.test",
  ENQUIRY_TO: "owner@afoideli.test",
});
// The behaviour specs send on an oracle only when this launcher serves it: an oracle drawn with mail settings that reach
// no one (npm run behaviour's) draws the same form but sends nothing a spec can read.
const MARKER = path.join(ROOT, ".work", "smtp-sink", "oracle.json");
fs.writeFileSync(MARKER, JSON.stringify({ origin: oracle.origin, pid: process.pid }));
console.log(`oracle that sends: ${oracle.origin} (pid ${oracle.pid}); its mail: 127.0.0.1:${sink.port} → .work/smtp-sink (pid ${process.pid})`);
const stop = async () => {
  fs.rmSync(MARKER, { force: true });
  await oracle.stop();
  await sink.close();
  process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
setInterval(() => {}, 1 << 30);
