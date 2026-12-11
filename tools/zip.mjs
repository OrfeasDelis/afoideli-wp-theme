// npm run zip [-- --src=theme/afoideli --out=dist/afoideli.zip]
//
// Writes the theme's zip for wp-admin's "Upload Theme": one top folder, afoideli/, holding the theme as it stands in
// the working tree, its pack (data/) and generated assets included, files behind symbolic links included as files, and
// no dotfile (no .gitkeep). It refuses a theme whose pack is missing or does not match its manifest, so that a zip
// that would show visitors nothing is never made. No dependency: deflate and CRC-32 are Node's own (Node 22.2+).
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const option = (name, fallback) => {
  const found = process.argv.find((arg) => arg.startsWith(`--${name}=`));
  return found === undefined ? fallback : found.slice(name.length + 3);
};
const SRC = resolve(ROOT, option("src", "theme/afoideli"));
const OUT = resolve(ROOT, option("out", "dist/afoideli.zip"));
const TOP = "afoideli";

// ---------- The pack must be complete ----------

const fail = (message) => {
  console.error(`zip: ${message}`);
  process.exit(1);
};
const manifestPath = join(SRC, "data/manifest.json");
if (!existsSync(manifestPath)) fail("theme/afoideli/data/manifest.json is missing: build the pack first (tools/export), or link the test fixture (npm run wp:fixture)");
const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
if (manifest.format !== 1) fail(`the pack is of format ${manifest.format}; the theme reads format 1`);
for (const [name, info] of Object.entries(manifest.files ?? {})) {
  const path = join(SRC, "data", name);
  if (!existsSync(path)) fail(`data/${name} is missing`);
  const bytes = readFileSync(path);
  if (bytes.length !== info.bytes || (info.sha256 && createHash("sha256").update(bytes).digest("hex") !== info.sha256)) fail(`data/${name} does not match the manifest`);
}
for (const sheet of manifest.css ?? []) {
  const file = sheet.file.startsWith("assets/") ? sheet.file : `assets/css/${sheet.file}`;
  if (!existsSync(join(SRC, file))) fail(`${file}, named by the manifest, is missing`);
}

// ---------- The files, in a stable order ----------

const entries = [];
function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    if (name.startsWith(".")) continue;
    const path = join(dir, name);
    const stat = statSync(path); // Follows symbolic links: their targets go into the zip.
    const inZip = `${TOP}/${relative(SRC, path).split("\\").join("/")}`;
    if (stat.isDirectory()) {
      entries.push({ name: `${inZip}/`, dir: true, mtime: stat.mtime });
      walk(path);
    } else if (stat.isFile()) {
      entries.push({ name: inZip, dir: false, mtime: stat.mtime, path });
    }
  }
}
entries.push({ name: `${TOP}/`, dir: true, mtime: statSync(SRC).mtime });
walk(SRC);

// ---------- ZIP (PKWARE APPNOTE 6.3: local headers, central directory, end record) ----------

function dosTime(date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const day = ((Math.max(date.getFullYear(), 1980) - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { time, day };
}
const chunks = [];
const central = [];
let offset = 0;
let files = 0;
for (const entry of entries) {
  const name = Buffer.from(entry.name, "utf8");
  const data = entry.dir ? Buffer.alloc(0) : readFileSync(entry.path);
  const deflated = entry.dir ? data : deflateRawSync(data, { level: 9 });
  const stored = entry.dir || deflated.length >= data.length;
  const body = stored ? data : deflated;
  const crc = entry.dir ? 0 : crc32(data);
  const { time, day } = dosTime(entry.mtime);

  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4); // Version needed: 2.0.
  local.writeUInt16LE(0x0800, 6); // UTF-8 names.
  local.writeUInt16LE(stored ? 0 : 8, 8);
  local.writeUInt16LE(time, 10);
  local.writeUInt16LE(day, 12);
  local.writeUInt32LE(crc >>> 0, 14);
  local.writeUInt32LE(body.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(name.length, 26);
  local.writeUInt16LE(0, 28);
  chunks.push(local, name, body);

  const record = Buffer.alloc(46);
  record.writeUInt32LE(0x02014b50, 0);
  record.writeUInt16LE(0x031e, 4); // Made by: Unix, 3.0.
  record.writeUInt16LE(20, 6);
  record.writeUInt16LE(0x0800, 8);
  record.writeUInt16LE(stored ? 0 : 8, 10);
  record.writeUInt16LE(time, 12);
  record.writeUInt16LE(day, 14);
  record.writeUInt32LE(crc >>> 0, 16);
  record.writeUInt32LE(body.length, 20);
  record.writeUInt32LE(data.length, 24);
  record.writeUInt16LE(name.length, 28);
  record.writeUInt16LE(0, 30);
  record.writeUInt16LE(0, 32);
  record.writeUInt16LE(0, 34);
  record.writeUInt16LE(0, 36);
  record.writeUInt32LE(entry.dir ? ((0o40755 << 16) | 0x10) >>> 0 : (0o100644 << 16) >>> 0, 38);
  record.writeUInt32LE(offset, 42);
  central.push(record, name);

  offset += local.length + name.length + body.length;
  if (!entry.dir) files += 1;
}
const centralSize = central.reduce((sum, chunk) => sum + chunk.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0);
end.writeUInt16LE(entries.length, 8);
end.writeUInt16LE(entries.length, 10);
end.writeUInt32LE(centralSize, 12);
end.writeUInt32LE(offset, 16);
if (offset + centralSize > 0xffffffff || entries.length > 0xffff) fail("the theme is too large for a zip without ZIP64");

mkdirSync(dirname(OUT), { recursive: true });
const zip = Buffer.concat([...chunks, ...central, end]);
writeFileSync(OUT, zip);
console.log(`${relative(ROOT, OUT)}: ${(zip.length / 1024 / 1024).toFixed(2)} MB (${zip.length} bytes), ${files} files under ${TOP}/, pack of ${manifest.site?.commit?.slice(0, 8) ?? "?"} (${manifest.counts?.el ?? "?"} + ${manifest.counts?.en ?? "?"} pages)`);
