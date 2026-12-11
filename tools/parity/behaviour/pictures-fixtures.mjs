// What the pictures' specs share (pictures.spec.mjs, compare-pictures.spec.mjs): pictures made here as PNG bytes, each of
// a kind the pixel tests tell apart; the addresses of a page's pictures, read from the pack; the routes that answer
// chosen addresses with them on either target, as the same bytes (the Node site asks its optimizer for
// /_next/image?url=<address>&w=…&q=…, the theme the picture store's own address); and the waits until a page's pictures
// have loaded and been marked.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { parse } from "parse5";
import { MEDIA_BASE } from "./fixtures.mjs";

const DATA = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../theme/afoideli/data");
const MEDIA = MEDIA_BASE.replace(/\/+$/u, "");

/** A PNG of `width` × `height` pixels (8-bit RGBA, no filter), each painted by paint(u, v) → [r, g, b, a], u and v the pixel's centre in fractions. */
export function png(width, height, paint) {
  const stride = width * 4 + 1;
  const rows = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) rows.set(paint((x + 0.5) / width, (y + 0.5) / height), y * stride + 1 + x * 4);
  }
  const chunk = (type, data) => {
    const head = Buffer.alloc(8);
    head.writeUInt32BE(data.length, 0);
    head.write(type, 4, "ascii");
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from("89504e470d0a1a0a", "hex"), chunk("IHDR", header), chunk("IDAT", zlib.deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

const WHITE = [255, 255, 255, 255];
const CLEAR = [0, 0, 0, 0];
const GREY = [128, 124, 118, 255];
const inside = (u, v, [u0, v0, u1, v1]) => u >= u0 && u <= u1 && v >= v0 && v <= v1;

/**
 * The pictures, by name. Sides are multiples of 4, so that the Node site, which draws a file through a srcset at a
 * density (the stage's 1920w file in a 1440px window: 4/3), sees the same proportions (naturalWidth is the file's width
 * divided by that density, cut to a whole number).
 */
const DRAWN = {
  // A packshot on white: a dark piece in the middle of a white ground.
  cutout: [96, 96, (u, v) => (inside(u, v, [0.3, 0.3, 0.7, 0.7]) ? [112, 92, 74, 255] : WHITE)],
  // A large, light object on white (Tubes' thermostat in white): its faces a few levels darker than the ground.
  light: [96, 96, (u, v) => (inside(u, v, [0.15, 0.15, 0.85, 0.85]) ? [236, 236, 234, 255] : WHITE)],
  // A full-bleed photograph: no ground anywhere.
  photo: [96, 96, (u, v) => [Math.round(60 + 150 * u), Math.round(90 + 90 * v), 120, 255]],
  // A piece on a transparent ground.
  transparent: [96, 96, (u, v) => (inside(u, v, [0.25, 0.25, 0.75, 0.75]) ? [48, 48, 48, 255] : CLEAR)],
  // A piece that reaches one corner of its picture (a slab cut to the edge).
  corner: [96, 96, (u, v) => (inside(u, v, [0.3, 0.3, 0.7, 0.7]) || inside(u, v, [0.8, 0.8, 1, 1]) ? [90, 80, 70, 255] : WHITE)],
  // A material picture twice as wide as tall whose white margins a square chip's crop leaves out.
  margins: [192, 96, (u) => (u < 0.2 || u > 0.8 ? WHITE : [150, 120, 90, 255])],
  // A wide render small in the middle of a plain ground (Inda's ALICUDI, 1600 × 1428): trimmed at the largest zoom, 1.6.
  render: [112, 100, (u, v) => (inside(u, v, [0.3, 0.36, 0.7, 0.64]) ? GREY : WHITE)],
  // A render far wider than tall (RAFFAELLO, 16:9): trimmed at a smaller zoom.
  renderWide: [192, 108, (u, v) => (inside(u, v, [0.27, 0.41, 0.73, 0.69]) ? GREY : WHITE)],
  // A dimensioned drawing on white whose lines reach the bands a covering frame trims (Zebis Smile's): contained.
  drawing: [112, 100, (u, v) => (inside(u, v, [0.2, 0.15, 0.8, 0.92]) && !inside(u, v, [0.24, 0.2, 0.76, 0.87]) ? [40, 40, 40, 255] : WHITE)],
};
export const PICTURES = Object.fromEntries(Object.entries(DRAWN).map(([name, [width, height, paint]]) => [name, png(width, height, paint)]));

/**
 * The marks each picture earns, by the site's rules: on a contained picture's frame (whole picture), on a square chip
 * (cover: the middle square), on a slab's 4:5 chip (cover), and the trim test's zoom (null: none) and data-contain.
 */
export const EXPECTED = {
  cutout: { frame: ["data-cutout", "data-ground"], chip: ["data-cutout", "data-ground"], slab: ["data-cutout", "data-ground"], trim: { zoom: "1.25", contain: false } },
  light: { frame: ["data-ground", "data-light"], chip: ["data-ground"], slab: ["data-ground"], trim: { zoom: null, contain: true } },
  photo: { frame: [], chip: [], slab: [], trim: { zoom: null, contain: false } },
  transparent: { frame: ["data-cutout", "data-ground"], chip: ["data-cutout", "data-ground"], slab: ["data-cutout", "data-ground"], trim: { zoom: null, contain: false } },
  corner: { frame: ["data-cutout", "data-ground"], chip: ["data-cutout", "data-ground"], slab: ["data-cutout", "data-ground"], trim: { zoom: null, contain: false } },
  margins: { frame: ["data-cutout", "data-ground"], chip: [], slab: [], trim: { zoom: null, contain: true } },
  render: { frame: ["data-cutout", "data-ground"], chip: ["data-cutout", "data-ground"], slab: ["data-cutout", "data-ground"], trim: { zoom: "1.6", contain: false } },
  renderWide: { frame: ["data-cutout", "data-ground"], chip: ["data-cutout", "data-ground"], slab: ["data-cutout", "data-ground"], trim: { zoom: "1.5", contain: false } },
  drawing: { frame: ["data-ground"], chip: ["data-ground"], slab: ["data-ground"], trim: { zoom: null, contain: true } },
};

function hashOf(address) {
  let hash = 0;
  for (const c of address) hash = (hash * 31 + c.codePointAt(0)) >>> 0;
  return hash;
}

/** The pictures every other address of a page is answered with, one chosen by the address. */
const ROTATION = ["cutout", "light", "photo", "transparent", "corner", "margins", "drawing", "render"];
export const rotated = (address) => ROTATION[hashOf(address) % ROTATION.length];

/**
 * The pictures whose chip marks are the same on the part a chip shows and on the part the Node site's ChipImage reads
 * when the browser draws the picture at a density other than 1 (a slab's lazy file in a srcset of widths): there its
 * crop, worked out in naturalWidth's density-corrected pixels, is applied by drawImage to the file's own pixels, so it
 * reads a part shrunk towards the picture's top-left corner. See the report; pictures.spec.mjs pins that difference.
 */
export const REGION_FREE = ["photo", "transparent", "margins"];
export const regionFree = (address) => REGION_FREE[hashOf(address) % REGION_FREE.length];

/**
 * The chip marks the Node site's ChipImage gives each picture drawn at a density other than 1 (a slab at 16/9, a chip's
 * 2x file at a device pixel ratio of 2): judged on that shrunk part. pictures.js gives EXPECTED's chip and slab marks.
 */
export const NODE_SHRUNK = {
  cutout: ["data-ground"],
  light: [],
  photo: [],
  transparent: ["data-cutout", "data-ground"],
  corner: ["data-ground"],
  margins: [],
  render: ["data-ground"],
  renderWide: ["data-ground"],
  drawing: ["data-cutout", "data-ground"],
};

/** Shows another picture on the gallery's stage, as the gallery does when it moves (the same <img>, a new address), and waits for its marks. */
export async function showOnStage(page, address) {
  await page.evaluate(async (next) => {
    const img = document.querySelector("div.ad-gallery__stage > img");
    const done = new Promise((resolve) => {
      img.addEventListener("load", resolve, { once: true });
      img.addEventListener("error", resolve, { once: true });
    });
    const current = new URL(img.currentSrc);
    if (current.pathname === "/_next/image") {
      // The Node site: the optimizer's addresses of the next picture, as React writes them on the stage.
      const from = encodeURIComponent(current.searchParams.get("url") ?? "");
      const to = encodeURIComponent(next);
      if (img.srcset) img.srcset = img.srcset.split(from).join(to);
      img.src = img.src.split(from).join(to);
    } else img.src = next;
    await done;
  }, address);
  await marked(page);
}

/** The picture store's address an <img> of the page shows: the optimizer's url parameter on the Node site. */
export function storeAddress(src) {
  const url = new URL(src);
  return url.pathname === "/_next/image" ? (url.searchParams.get("url") ?? "") : src;
}

/** A page of the pack (its record's main), by site path. */
function packMain(sitePath) {
  const lang = sitePath === "/en" || sitePath.startsWith("/en/") ? "en" : "el";
  const key = lang === "en" ? sitePath.slice(3) || "/" : sitePath;
  const index = fs.readFileSync(path.join(DATA, `pages-${lang}.idx.php`), "utf8");
  const escaped = key.replace(/[\\']/gu, "\\$&").replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const match = new RegExp(`^'${escaped}' => \\[(\\d+), (\\d+)\\],$`, "mu").exec(index);
  if (match === null) throw new Error(`${sitePath}: not in the pack`);
  const pack = fs.readFileSync(path.join(DATA, `pages-${lang}.pack`));
  const offset = Number(match[1]);
  return JSON.parse(zlib.inflateRawSync(pack.subarray(offset, offset + Number(match[2]))).toString("utf8")).main;
}

/**
 * The picture store's addresses of a page's pictures the pixel tests read, in the page's order, by where they stand:
 * stage, thumbs, media (Media's contained frames), chips.
 */
export function pictureAddresses(sitePath) {
  const found = { stage: [], thumbs: [], media: [], chips: [] };
  const attr = (node, name) => node.attrs?.find((a) => a.name === name)?.value;
  const classes = (node) => (attr(node, "class") ?? "").split(/\s+/u);
  const walk = (node) => {
    for (const child of node.childNodes ?? []) {
      if (child.tagName === "img" && node.tagName !== undefined) {
        const src = (attr(child, "src") ?? "").replace("%%MEDIA%%", MEDIA);
        const parent = classes(node);
        if (!src.startsWith(MEDIA)) continue;
        if (node.tagName === "div" && parent.includes("ad-gallery__stage")) found.stage.push(src);
        else if (node.tagName === "button" && parent.includes("ad-gallery__thumb")) found.thumbs.push(src);
        else if (node.tagName === "div" && parent.includes("ad-media--contain")) found.media.push(src);
        else if (node.tagName === "span" && parent.includes("ad-swatch__chip")) found.chips.push(src);
      }
      walk(child);
      if (child.content) walk(child.content);
    }
  };
  walk(parse(`<!DOCTYPE html><html><body>${packMain(sitePath)}</body></html>`));
  return found;
}

/**
 * Answers the picture store's pictures on a target, after its stub (site.stubPictures): an address of `chosen` (address →
 * a picture's name, or "fail" for a 404) with that picture; with `every` (true, or address → name), any other address
 * with the picture `rotated` (or that function) chooses for it; the rest falls back to the stub. With `foreign`, the
 * theme-side store lets no other origin
 * read its pictures: its answers name another origin (Playwright gives an answer that names none the page's own).
 * `requests`, when given, receives each theme-side request as { address, cors } (cors: asked for in CORS mode, with an
 * Origin header: pictures.js's probe).
 */
export async function answerPictures(context, site, { chosen = new Map(), every = false, foreign = false, requests = null } = {}) {
  const choose = typeof every === "function" ? every : every ? rotated : () => null;
  const pictureFor = (address) => (chosen.has(address) ? chosen.get(address) : choose(address));
  const answer = (route, name, headers = {}) =>
    name === "fail" ? route.fulfill({ status: 404, headers, body: "" }) : route.fulfill({ status: 200, contentType: "image/png", headers, body: PICTURES[name] });
  if (site.isOracle) {
    await context.route(/\/_next\/image\?/u, (route) => {
      const address = new URL(route.request().url()).searchParams.get("url") ?? "";
      const name = address.startsWith(MEDIA) ? pictureFor(address) : null;
      return name === null ? route.fallback() : answer(route, name);
    });
  } else {
    await context.route(`${MEDIA}/**`, async (route) => {
      if (requests !== null) requests.push({ address: route.request().url(), cors: (await route.request().headerValue("origin")) !== null });
      const headers = { "access-control-allow-origin": foreign ? "https://elsewhere.invalid" : "*" };
      const name = pictureFor(route.request().url());
      if (name === null && !foreign) return route.fallback();
      return name === null ? route.fulfill({ status: 200, contentType: "image/png", headers, body: STUB }) : answer(route, name, headers);
    });
  }
}

/** The stub's picture (fixtures.mjs): what an address no test chose shows. */
const STUB = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAEklEQVR42mNgYGDQ0NAAYwYGAAaeAPH+/QhtAAAAAElFTkSuQmCC", "base64");

/**
 * Brings the page's pictures in: scrolls through it a window at a time (at once: the site scrolls smoothly), waiting at
 * each step for the pictures in view to load or fail; through each row that scrolls sideways; then back to the top,
 * waiting for the eager ones, and until no more pictures finish. A picture not drawn (hidden, or folded in a closed
 * rest) is not waited for.
 */
export async function loadPictures(page) {
  await page.evaluate(async () => {
    const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const settle = (images, ms) =>
      Promise.race([
        Promise.all(
          images.map(
            (img) =>
              new Promise((resolve) => {
                if (img.complete) resolve();
                img.addEventListener("load", resolve, { once: true });
                img.addEventListener("error", resolve, { once: true });
              }),
          ),
        ),
        pause(ms),
      ]);
    // Drawn: not hidden, nor folded in a closed <details> (whose content keeps its boxes but never loads).
    const drawn = (img) => (typeof img.checkVisibility === "function" ? img.checkVisibility() : img.getClientRects().length > 0);
    const inView = (img) => {
      if (img.complete || !drawn(img)) return false;
      const box = img.getBoundingClientRect();
      return box.bottom > -200 && box.top < window.innerHeight + 200 && box.right > -200 && box.left < window.innerWidth + 200;
    };
    const step = Math.max(200, window.innerHeight - 100);
    for (let y = 0; y < document.documentElement.scrollHeight; y += step) {
      window.scrollTo({ top: y, behavior: "instant" });
      await pause(40);
      await settle([...document.images].filter(inView), 5000);
    }
    // Rows that scroll sideways (a gallery's thumbnails, a row of photographs): through them too, then back.
    const rows = [...document.querySelectorAll("*")].filter((element) => element.scrollWidth > element.clientWidth + 1 && element.querySelector("img") !== null && /auto|scroll/u.test(getComputedStyle(element).overflowX));
    for (const row of rows) {
      row.scrollIntoView({ block: "center", behavior: "instant" });
      const shown = (img) => {
        const box = row.getBoundingClientRect();
        const own = img.getBoundingClientRect();
        return !img.complete && drawn(img) && own.right > box.left && own.left < box.right && own.bottom > box.top && own.top < box.bottom;
      };
      for (let x = 0; x < row.scrollWidth; x += Math.max(100, row.clientWidth - 50)) {
        row.scrollTo({ left: x, behavior: "instant" });
        await pause(40);
        await settle([...row.querySelectorAll("img")].filter(shown), 5000);
      }
      row.scrollTo({ left: 0, behavior: "instant" });
    }
    window.scrollTo({ top: 0, behavior: "instant" });
    await pause(40);
    await settle([...document.images].filter((img) => !img.complete && (img.loading !== "lazy" || inView(img))), 5000);
    const finished = () => [...document.images].filter((img) => img.complete).length;
    for (let last = -1, rounds = 0; finished() !== last && rounds < 20; rounds += 1) {
      last = finished();
      await pause(300);
    }
  });
}

/** Waits until the loaded pictures are marked: the theme's reads done (AFD.pictures.idle), then two frames on both targets, after which the trim test has given back each picture's transition. */
export async function marked(page) {
  await page.evaluate(async () => {
    const pictures = window.AFD && window.AFD.pictures;
    if (pictures) await pictures.idle();
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
}

/** The page's picture frames, as the comparisons serialise them (tree.mjs: each frame with its picture). */
export const FRAMES = ["div.ad-media--contain", "div.ad-gallery__stage", "button.ad-gallery__thumb", "span.ad-swatch__chip"];

/**
 * Every picture the pixel tests read, as it stands: where (stage, thumb, media, chip; inside the trim test, in a slab),
 * the store's address, its frame's marks, and the picture's own (data-trim, data-contain, the zoom, the transition the
 * trim test holds for a frame), in the page's order.
 */
export function marksOf(page) {
  return page.evaluate(() => {
    const ROLES = [
      ["stage", "div.ad-gallery__stage > img"],
      ["thumb", "button.ad-gallery__thumb > img"],
      ["media", "div.ad-media--contain > img"],
      ["chip", "span.ad-swatch__chip > img"],
    ];
    const NAMES = ["data-light", "data-cutout", "data-ground"];
    const address = (src) => {
      const url = new URL(src);
      return url.pathname === "/_next/image" ? (url.searchParams.get("url") ?? "") : src;
    };
    const out = [];
    for (const [role, selector] of ROLES) {
      for (const img of document.querySelectorAll(selector)) {
        out.push({
          role,
          address: img.currentSrc ? address(img.currentSrc) : "",
          loaded: img.complete && img.naturalWidth > 0,
          rendered: img.getClientRects().length > 0,
          inTrim: img.closest("div.fb-fit-trim") !== null,
          slab: img.closest(".fb-tile-slabs") !== null,
          frame: NAMES.filter((name) => img.parentElement.hasAttribute(name)).sort(),
          trim: img.hasAttribute("data-trim"),
          contain: img.hasAttribute("data-contain"),
          zoom: img.style.getPropertyValue("--fb-trim-zoom") || null,
          transition: img.style.transition,
        });
      }
    }
    return out;
  });
}
