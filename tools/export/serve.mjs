// Serves one built copy until stopped (Ctrl+C or SIGTERM to this process): `node tools/export/serve.mjs site|oracle`.
// For looking at pages by hand; the exporter's steps start and stop their own servers.
import { ORACLE, PORTS, SITE } from "./lib/common.mjs";
import { startServer } from "./lib/server.mjs";

const name = process.argv[2];
if (name !== "site" && name !== "oracle") throw new Error("usage: serve.mjs site|oracle");
const server = await startServer(name, name === "site" ? SITE : ORACLE, PORTS[name]);
const stop = async () => {
  await server.stop();
  process.exit(0);
};
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
setInterval(() => {}, 1 << 30);
