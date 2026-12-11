/*
 * Afoi Deli theme: pictures.js, loaded on every page after core.js (SPEC 8.1). What a picture marks on the page once it
 * has loaded, as three client components of the Node site do from its pixels, for the stylesheet to draw from:
 * - a contained picture (components/ui/Media/ContainedImage.tsx): the picture of Media's contained frame
 *   (div.ad-media--contain), of the gallery's stage (div.ad-gallery__stage) and of each thumbnail
 *   (button.ad-gallery__thumb) marks its frame, its parent, data-light, data-cutout and data-ground (light-object.ts);
 * - a swatch chip's picture (components/ui/Swatch/ChipImage.tsx, span.ad-swatch__chip) marks its chip data-ground and
 *   data-cutout (cutout.ts), judged on the part of the picture the chip shows;
 * - inside the trim test (components/templates/collection/fittings/TrimProbe.tsx, div.fb-fit-trim) a picture whose frame
 *   the test reads (a contained card's, the stage's) is marked data-trim with the zoom it may take (--fb-trim-zoom), or
 *   data-contain (trim.ts), and takes its place at once, its transition held for a frame.
 * The rules are the site's own, compiled (AFD.lib.pictures); the probe sizes and the drawing are the components'. Each
 * mark is set on the element the component marks once the picture has loaded, and taken off again when a new picture no
 * longer earns it. A picture drawn later by another script (a chip group or a gallery redrawn, the stage's next
 * photograph, a card of the results page) is marked when it loads, as the components' onLoad does; one that had loaded
 * before this file runs is marked at the start, as their effect does.
 *
 * Where the theme differs from the Node site, and why. There every picture comes through the site's own image optimizer,
 * from the page's origin, so a canvas may read the page's own <img>. Here pictures come straight from the picture store,
 * another origin, and a canvas may read such a picture only when it was asked for in CORS mode. The page's own <img>
 * stays as the pack has it, without crossorigin, so that it shows whatever the store allows; once it has loaded, this
 * file asks for the same address again through an Image with crossOrigin "anonymous" (the store lets any origin read its
 * pictures, and the browser answers from its cache) and draws that one, while everything about layout (the chip's box
 * and object-fit, naturalWidth, the parent) is read from the page's own <img> when it loads. A probe that fails, or that
 * cannot be read, leaves the picture unmarked, silently, as the Node site leaves a picture the browser cannot read.
 *
 * Cost: a picture is read only once it has loaded, each address and crop at most once (the result is kept, so a picture
 * seen again is marked at once), a few probes at a time, and the drawing runs in short tasks so that a listing of
 * hundreds of pictures never holds the page.
 *
 * Classic script, defer, ES2020; it needs only AFD.lib.pictures, initialises once and never throws.
 */
(() => {
  "use strict";

  const w = window;
  const d = document;
  const AFD = w.AFD;
  if (AFD === undefined || AFD === null || AFD.pictures !== undefined) return;
  const lib = AFD.lib ? AFD.lib.pictures : undefined;
  if (!lib || ["containedMarks", "hasGroundCorners", "isCutout", "trimZoom", "onPlainGround"].some((name) => typeof lib[name] !== "function")) return;
  if (typeof lib.WIDE_RENDERS_RATIO !== "number") return;

  /** A contained picture's frame, its parent (ContainedImage): Media's contained frame, the gallery's stage, a thumbnail. */
  const CONTAINED = "div.ad-media--contain, div.ad-gallery__stage, button.ad-gallery__thumb";
  /** A swatch's chip (Swatch), whose picture is ChipImage. */
  const CHIP = "span.ad-swatch__chip";
  /** The trim test's element (TrimProbe), and the frames whose picture it reads (its FRAMES). */
  const TRIM = "div.fb-fit-trim";
  const FRAMES = ".ad-media--contain, .ad-gallery__stage";
  /** Every picture one of the three reads. */
  const PICTURES = "div.ad-media--contain > img, div.ad-gallery__stage > img, button.ad-gallery__thumb > img, span.ad-swatch__chip > img";

  /** The squares a picture is drawn into: the light-object rule's and the cut-out test's (ContainedImage), the chip's (ChipImage), the trim test's (TrimProbe). */
  const PROBE_LIGHT = 48;
  const PROBE_CUT = 24;
  const PROBE_CHIP = 24;
  const PROBE_TRIM = 96;
  /** The trim test's frame, width to height: both places that draw TrimProbe give it WIDE_RENDERS_RATIO (fittings/model.ts). */
  const TRIM_RATIO = lib.WIDE_RENDERS_RATIO;

  /** At most this many probes in flight; a drawing task works at most this long before it lets the page run. */
  const PROBES_AT_ONCE = 4;
  const SLICE_MS = 8;
  /** A probe that has neither loaded nor failed after this long counts as failed. */
  const PROBE_TIMEOUT_MS = 20000;

  // ------------------------------------------------------------------------------------------------------------------
  // Reading a picture: the components' drawing, on the probe.

  /** The picture, or the part [sx, sy, sw, sh] of it, drawn into a square of `size` pixels, as RGBA bytes; null without a 2D context. */
  function drawn(image, size, part) {
    const canvas = d.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (context === null) return null;
    if (part === undefined) context.drawImage(image, 0, 0, size, size);
    else context.drawImage(image, part[0], part[1], part[2], part[3], 0, 0, size, size);
    return { data: context.getImageData(0, 0, size, size).data, size };
  }

  /** ContainedImage: the light-object rule on the whole picture at 48px, the cut-out test's two marks at 24px. */
  function readContained(image) {
    const light = drawn(image, PROBE_LIGHT);
    const cut = drawn(image, PROBE_CUT);
    return light === null || cut === null ? null : lib.containedMarks(light, cut);
  }

  /** ChipImage: the cut-out test on the part of the picture the chip shows, at 24px. */
  function readChip(image, part) {
    const square = drawn(image, PROBE_CHIP, part);
    return square === null ? null : { ground: lib.hasGroundCorners(square), cutout: lib.isCutout(square) };
  }

  /** TrimProbe: the zoom the picture may take covering the frame (null: it may not), and whether it stands on a plain ground. */
  function readTrim(image, natural) {
    const square = drawn(image, PROBE_TRIM);
    if (square === null) return null;
    const zoom = lib.trimZoom(square, natural, TRIM_RATIO);
    return { zoom, plain: zoom === null && lib.onPlainGround(square) };
  }

  /**
   * The part of the file a chip shows (ChipImage's visiblePart): all of it when contained, else the centred crop
   * object-fit: cover draws, so that a scan whose white margins fall outside the chip is judged by what the visitor
   * sees. Read from the page's own <img>.
   */
  function visiblePart(img) {
    const nw = img.naturalWidth;
    const nh = img.naturalHeight;
    const box = img.getBoundingClientRect();
    if (w.getComputedStyle(img).objectFit !== "cover" || box.width === 0 || box.height === 0) return [0, 0, nw, nh];
    const scale = Math.max(box.width / nw, box.height / nh);
    const sw = box.width / scale;
    const sh = box.height / scale;
    return [(nw - sw) / 2, (nh - sh) / 2, sw, sh];
  }

  // ------------------------------------------------------------------------------------------------------------------
  // Marking: what each component sets, on the element it sets it on.

  function markContained(frame, marks) {
    frame.toggleAttribute("data-light", marks.light);
    frame.toggleAttribute("data-cutout", marks.cutout);
    frame.toggleAttribute("data-ground", marks.ground);
  }

  function markChip(chip, marks) {
    chip.toggleAttribute("data-ground", marks.ground);
    chip.toggleAttribute("data-cutout", marks.cutout);
  }

  /**
   * TrimProbe: the trim takes its place at once, with no transition (a card's picture eases its transform for the hover
   * zoom, and a picture growing by itself would be motion that confirms no state); the hover keeps its easing after.
   */
  function markTrim(img, trim) {
    img.style.transition = "none";
    img.toggleAttribute("data-trim", trim.zoom !== null);
    img.toggleAttribute("data-contain", trim.plain);
    if (trim.zoom === null) img.style.removeProperty("--fb-trim-zoom");
    else img.style.setProperty("--fb-trim-zoom", String(trim.zoom));
    void img.offsetWidth;
    w.requestAnimationFrame(() => img.style.removeProperty("transition"));
  }

  // ------------------------------------------------------------------------------------------------------------------
  // What a loaded picture asks for, and the work of answering it.

  /** By address: the readings made so far, by key; false when the picture cannot be read (its probe failed). */
  const known = new Map();
  /** By address: the loads waiting for its probe ({ loads, reads }), until their readings are made. */
  const waiting = new Map();
  /** Addresses waiting for a free probe, and the number in flight. */
  const toProbe = [];
  let probing = 0;
  /** Drawing tasks waiting for their turn. */
  const work = [];
  let working = false;
  /** Each picture's latest load: the readings of an earlier one, made later, are not applied over it. */
  const generations = new WeakMap();
  /** Loads not yet marked or given up, and the promises waiting for none. */
  let pending = 0;
  let idlers = [];

  function settle(count) {
    pending -= count;
    if (pending > 0 || work.length > 0) return;
    const done = idlers;
    idlers = [];
    for (const resolve of done) resolve();
  }

  /**
   * What the components read from a picture that has just loaded, read now from the page as they read it: for each mark,
   * the reading it needs (a key under the address, and how to make it) and the element it marks.
   */
  function marksOf(img) {
    const frame = img.parentElement;
    if (frame === null || img.naturalWidth === 0) return [];
    const marks = [];
    if (frame.matches(CONTAINED)) marks.push({ key: "contained", read: readContained, apply: (value) => markContained(frame, value) });
    if (frame.matches(CHIP)) {
      const part = visiblePart(img);
      marks.push({ key: `chip ${part.join(" ")}`, read: (image) => readChip(image, part), apply: (value) => markChip(frame, value) });
    }
    if (img.closest(TRIM) !== null) {
      const natural = { width: img.naturalWidth, height: img.naturalHeight };
      const read = (image) => readTrim(image, natural);
      const key = `trim ${natural.width} ${natural.height}`;
      // A thumbnail's picture is read for the stage too, which shows it next: the stage then needs no probe of its own.
      if (frame.matches(FRAMES)) marks.push({ key, read, apply: (value) => markTrim(img, value) });
      else if (frame.matches(CONTAINED)) marks.push({ key, read, apply: null });
    }
    return marks;
  }

  function apply(load, readings) {
    if (generations.get(load.img) !== load.generation) return;
    for (const mark of load.marks) {
      const value = readings.get(mark.key);
      if (mark.apply !== null && value !== null && value !== undefined) mark.apply(value);
    }
  }

  /** A picture of the three has loaded (or had loaded when this file started): mark it, now or once its probe is read. */
  function loaded(img) {
    if (!(img instanceof HTMLImageElement)) return;
    const marks = marksOf(img);
    if (marks.length === 0) return;
    const address = img.currentSrc || img.src;
    const readings = known.get(address);
    if (address === "" || readings === false) return;
    const generation = (generations.get(img) || 0) + 1;
    generations.set(img, generation);
    const load = { img, generation, marks };
    // Everything this picture marks is known: marked now, as the component marks it in its load handler. (A reading
    // made only for later, a thumbnail's for the stage, starts no probe of its own.)
    if (readings !== undefined && marks.every((mark) => mark.apply === null || readings.has(mark.key))) {
      apply(load, readings);
      return;
    }
    let entry = waiting.get(address);
    if (entry === undefined) {
      entry = { loads: [], reads: new Map() };
      waiting.set(address, entry);
      toProbe.push(address);
    }
    entry.loads.push(load);
    for (const mark of marks) if (!(readings !== undefined && readings.has(mark.key))) entry.reads.set(mark.key, mark.read);
    pending += 1;
    probeNext();
  }

  /** Starts the waiting probes, a few at a time. */
  function probeNext() {
    while (probing < PROBES_AT_ONCE && toProbe.length > 0) {
      const address = toProbe.shift();
      probing += 1;
      probe(address).then((image) => {
        probing -= 1;
        if (image === null) giveUp(address);
        else {
          work.push(() => read(address, image));
          run();
        }
        probeNext();
      });
    }
  }

  /** The picture at the address asked for in CORS mode, loaded and decoded; null when it fails or takes too long. */
  function probe(address) {
    return new Promise((resolve) => {
      const image = new Image();
      let timer;
      const finish = (value) => {
        clearTimeout(timer);
        image.onload = null;
        image.onerror = null;
        resolve(value);
      };
      image.onload = () => {
        const decoded = typeof image.decode === "function" ? image.decode() : Promise.resolve();
        decoded.then(
          () => finish(image),
          () => finish(image),
        );
      };
      image.onerror = () => finish(null);
      timer = setTimeout(() => finish(null), PROBE_TIMEOUT_MS);
      image.crossOrigin = "anonymous";
      image.decoding = "async";
      image.src = address;
    });
  }

  /** The address cannot be read: its pictures stay as they are, now and when they load again. */
  function giveUp(address) {
    const entry = waiting.get(address);
    waiting.delete(address);
    known.set(address, false);
    settle(entry === undefined ? 0 : entry.loads.length);
  }

  /** Makes the address's readings that its loads wait for, then marks each load that is still its picture's latest. */
  function read(address, image) {
    const entry = waiting.get(address);
    waiting.delete(address);
    if (entry === undefined) return;
    let readings = known.get(address);
    if (readings === undefined || readings === false) {
      readings = new Map();
      known.set(address, readings);
    }
    for (const [key, make] of entry.reads) {
      if (readings.has(key)) continue;
      let value = null;
      try {
        value = make(image);
      } catch {
        // A canvas that cannot be read: this mark stays as it is.
      }
      readings.set(key, value);
    }
    for (const load of entry.loads) {
      try {
        apply(load, readings);
      } catch {
        // An element that cannot take the mark stays as it is.
      }
    }
    settle(entry.loads.length);
  }

  /** Runs the drawing tasks a short slice at a time, letting the page run between slices. */
  function run() {
    if (working) return;
    working = true;
    setTimeout(() => {
      working = false;
      const started = performance.now();
      while (work.length > 0) {
        const task = work.shift();
        try {
          task();
        } catch {
          // Nothing marked.
        }
        if (performance.now() - started > SLICE_MS) break;
      }
      if (work.length > 0) run();
      else settle(0);
    }, 0);
  }

  /** A promise that settles once every picture that has loaded so far is marked, or left as it is. */
  function idle() {
    return new Promise((resolve) => {
      if (pending === 0 && work.length === 0) resolve();
      else idlers.push(resolve);
    });
  }

  AFD.pictures = Object.freeze({ idle });

  // A picture's load does not bubble: listened for as it goes down, so that every picture of the page is heard, those
  // drawn later and a stage's next photograph in the same element included.
  d.addEventListener(
    "load",
    (event) => {
      try {
        loaded(event.target);
      } catch {
        // Nothing marked.
      }
    },
    true,
  );

  // Pictures that loaded before this file ran fire no load event it can hear.
  function start() {
    for (const img of d.querySelectorAll(PICTURES)) {
      try {
        if (img.complete) loaded(img);
      } catch {
        // Nothing marked.
      }
    }
  }

  if (d.readyState === "loading") d.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
