// A small mail server for tests, on this machine only: plain SMTP (no TLS, no authentication) on 127.0.0.1, which takes
// what the Node site's client sends to a relay on this machine (lib/mail/smtp.ts with SMTP_SECURITY=none: EHLO, MAIL
// FROM, RCPT TO, DATA, the message, QUIT) and writes each message, its dot-stuffing removed, to <dir>/<time>.eml with
// its envelope in <dir>/<time>.json. While <dir>/refuse exists, every message is refused (554 after the data), as a
// mail server that refuses would. It sends nothing on, and is stopped by whoever started it.
//
//   node tools/smtp-sink.mjs --port=2526 --dir=.work/smtp-sink        until stopped (SIGTERM, SIGINT)
//   import { startSmtpSink } from "./smtp-sink.mjs"                    in a test
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Starts the sink; resolves with { port, dir, close() }. */
export function startSmtpSink({ port = 0, dir }) {
  fs.mkdirSync(dir, { recursive: true });
  const sockets = new Set();
  let count = 0;
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => undefined);
    socket.setEncoding("latin1");
    const session = { from: "", to: [], data: false, lines: [] };
    let buffer = "";
    const say = (line) => socket.write(`${line}\r\n`);
    say("220 sink.test ESMTP");
    socket.on("data", (chunk) => {
      buffer += chunk;
      for (let cut = buffer.indexOf("\r\n"); cut !== -1; cut = buffer.indexOf("\r\n")) {
        const line = buffer.slice(0, cut);
        buffer = buffer.slice(cut + 2);
        if (session.data) {
          if (line !== ".") {
            session.lines.push(line.startsWith("..") ? line.slice(1) : line);
            continue;
          }
          session.data = false;
          if (fs.existsSync(path.join(dir, "refuse"))) {
            say("554 refused by the test sink");
          } else {
            count += 1;
            const name = `${Date.now()}-${process.pid}-${count}`;
            fs.writeFileSync(path.join(dir, `${name}.eml`), Buffer.from(`${session.lines.join("\r\n")}\r\n`, "latin1"));
            fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify({ from: session.from, to: session.to }));
            say("250 accepted");
          }
          session.lines = [];
          continue;
        }
        const command = line.slice(0, 4).toUpperCase();
        if (command === "EHLO" || command === "HELO") say("250 sink.test");
        else if (command === "MAIL") {
          session.from = /<([^>]*)>/u.exec(line)?.[1] ?? "";
          session.to = [];
          say("250 ok");
        } else if (command === "RCPT") {
          session.to.push(/<([^>]*)>/u.exec(line)?.[1] ?? "");
          say("250 ok");
        } else if (command === "DATA") {
          session.data = true;
          say("354 go on");
        } else if (command === "RSET") say("250 ok");
        else if (command === "NOOP") say("250 ok");
        else if (command === "QUIT") {
          say("221 bye");
          socket.end();
        } else say("502 not here");
      }
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      resolve({
        port: server.address().port,
        dir,
        close: () =>
          new Promise((done) => {
            for (const socket of sockets) socket.destroy();
            server.close(() => done());
          }),
      });
    });
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const option = (name, fallback) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback;
  const sink = await startSmtpSink({ port: Number(option("port", "2526")), dir: path.resolve(option("dir", ".work/smtp-sink")) });
  console.log(`SMTP sink on 127.0.0.1:${sink.port}, writing to ${sink.dir} (pid ${process.pid})`);
  const stop = async () => {
    await sink.close();
    process.exit(0);
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}
