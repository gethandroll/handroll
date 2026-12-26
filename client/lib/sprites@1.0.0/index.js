// Pictures made in the page from SVG text or canvas drawing code, packed into one sheet at the screen's own sharpness.
// For an app whose files are all text. Imports nothing.
//
// Choices the interface leaves open:
// - A sheet of SVG alone is kept in the browser's cache under a hash of its text, so the next open decodes one PNG and a
//   changed picture is made again. A function can read values its own text does not show, such as a colour from another
//   file, and a kept sheet would then be out of date with nothing to say so: a sheet with a function in it is drawn on
//   each open. That works offline too, since the code that draws it is among the app's files.
// - The cache never holds up or fails a game: one that refuses, or takes longer than drawing would, is done without.

/** The largest side of a sheet: an iPhone draws nothing on a canvas much larger. */
const MOST = 4096;
/** Where a row of the sheet wraps, unless one picture is wider. */
const ROW = 2048;
/** Clear pixels between pictures, so that none shows at the edge of the next when drawn turned or scaled. */
const GAP = 2;
/** How long the cache has to answer, in milliseconds. */
const PATIENCE = 500;
/** How many sheets are kept, the newest: each change of a picture leaves the sheet before it behind. */
const KEPT = 16;

/**
 * One picture, or the frames of one: `svg`, or `draw`.
 * @typedef {object} Drawing
 * @property {number} w Width in CSS pixels, at the largest it is shown: drawn larger, it blurs.
 * @property {number} h Height, likewise.
 * @property {string | string[]} [svg] The text of an SVG, or of one for each frame. It is fitted into `w` by `h`.
 * @property {(ctx: CanvasRenderingContext2D, frame: number) => void} [draw] Draws a frame between 0, 0 and `w`, `h`.
 * @property {number} [frames] How many frames `draw` makes. Default 1.
 */

/** @typedef {{ x: number, y: number, w: number, h: number }} Cell A frame's place on the sheet, in the sheet's pixels. */

const canvasOf = (/** @type {number} */ w, /** @type {number} */ h) => Object.assign(document.createElement('canvas'), { width: w, height: h });

/** An SVG as an image `w` by `h` pixels: a browser may draw one at the size its root gives and then scale the pixels. */
function imageOf(/** @type {string} */ svg, /** @type {number} */ w, /** @type {number} */ h, /** @type {string} */ name) {
  const text = svg.replace(/<svg\b[^>]*>/, (root) => {
    const size = (/** @type {string} */ side) => parseFloat(root.match(new RegExp(`\\s${side}\\s*=\\s*["']([^"']*)`))?.[1] ?? '');
    const box = /\sviewBox\s*=/.test(root) ? '' : ` viewBox="0 0 ${size('width') || w} ${size('height') || h}"`;
    // Left out in SVG written into a page, and needed in SVG read as a file.
    const xmlns = /\sxmlns\s*=/.test(root) ? '' : ' xmlns="http://www.w3.org/2000/svg"';
    return `<svg${xmlns}${box} width="${w}" height="${h}"${root.replace(/\s(width|height)\s*=\s*("[^"]*"|'[^']*')/g, '').slice(4)}`;
  });
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error(`sprites: "${name}" is not an SVG the browser can read: check that every tag is closed`));
    image.src = `data:image/svg+xml,${encodeURIComponent(text)}`;
  });
}

/**
 * Makes a sheet from drawings, or takes it from the cache when this device has made it before.
 *
 * @param {Record<string, Drawing>} drawings Each picture by its name.
 * @param {object} [options]
 * @param {number} [options.scale] Sheet pixels to a CSS pixel. Default the screen's, from 1 to 2, as the game's canvas.
 */
export async function sprites(drawings, { scale = Math.max(1, Math.min(devicePixelRatio, 2)) } = {}) {
  /** @type {Record<string, Cell[]>} */
  const cells = {};
  let [x, y, row, width] = [0, 0, 0, 0];
  for (const [name, { w, h, svg, draw, frames = 1 }] of Object.entries(drawings)) {
    if (!(w > 0 && h > 0) || !svg === !draw) throw new Error(`sprites: "${name}" needs w, h and either svg or draw`);
    cells[name] = Array.from({ length: svg ? [svg].flat().length : frames }, () => {
      const cell = { x: 0, y: 0, w: Math.ceil(w * scale), h: Math.ceil(h * scale) };
      if (x && x + cell.w > ROW) [x, y, row] = [0, y + row + GAP, 0];
      [cell.x, cell.y] = [x, y];
      width = Math.max(width, x + cell.w);
      row = Math.max(row, cell.h);
      x += cell.w + GAP;
      return cell;
    });
  }
  if (Math.max(width, y + row) > MOST) throw new Error(`sprites: the sheet is ${width} by ${y + row} pixels, over ${MOST}: make two, or smaller pictures`);
  const sheet = canvasOf(width, y + row);
  const ctx = /** @type {CanvasRenderingContext2D} */ (sheet.getContext('2d'));

  // `cache` is where to keep a sheet that is not there yet, and `kept` the sheet when it is.
  const { cache, key, kept } = Object.values(drawings).every(({ svg }) => svg) ? await look(JSON.stringify([scale, drawings])) : {};
  if (kept) ctx.drawImage(kept, 0, 0);
  else {
    for (const [name, { w, h, svg, draw }] of Object.entries(drawings)) {
      const images = svg && (await Promise.all([svg].flat().map((text) => imageOf(text, cells[name][0].w, cells[name][0].h, name))));
      cells[name].forEach((cell, frame) => {
        if (images) return ctx.drawImage(images[frame], cell.x, cell.y, cell.w, cell.h);
        // On a canvas of its own: pixels put by hand, or a `save` with no `restore`, would reach the other pictures.
        const own = canvasOf(cell.w, cell.h);
        const pen = own.getContext('2d');
        pen?.scale(cell.w / w, cell.h / h);
        draw?.(pen, frame);
        ctx.drawImage(own, cell.x, cell.y);
      });
    }
    if (cache) void store(cache, key, sheet);
  }

  /** A frame's place on the sheet. A frame past the last starts again, one below 0 counts back from the last, and a fraction is dropped: `frame: seconds * 8`. */
  const cell = (/** @type {string} */ name, frame = 0) => {
    const all = cells[name];
    if (!all) throw new Error(`sprites: there is no "${name}". There are: ${Object.keys(cells).join(', ')}`);
    // `at` takes a negative place, and NaN as 0.
    return all.at(Math.floor(frame) % all.length);
  };

  return {
    /** The canvas that holds every picture, for a texture. */
    sheet,
    /** Sheet pixels to a CSS pixel. */
    scale,
    cell,
    /**
     * Draws a picture with its middle at `x`, `y`.
     * @param {CanvasRenderingContext2D} to
     * @param {string} name
     * @param {number} x
     * @param {number} y
     * @param {{ frame?: number, turn?: number, size?: number, flip?: boolean }} [how] `turn` in radians, `size` 1 as
     *   made, `flip` mirrored left to right.
     */
    draw(to, name, x, y, { frame = 0, turn = 0, size = 1, flip = false } = {}) {
      const from = cell(name, frame);
      const { w, h } = drawings[name];
      to.save();
      to.translate(x, y);
      to.rotate(turn);
      to.scale(flip ? -size : size, size);
      to.drawImage(sheet, from.x, from.y, from.w, from.h, -w / 2, -h / 2, w, h);
      to.restore();
    },
    /** One frame on a canvas of its own: a texture that repeats, or a picture for the page, shown at `w` by `h`. */
    canvas(/** @type {string} */ name, frame = 0) {
      const from = cell(name, frame);
      const own = canvasOf(from.w, from.h);
      own.style.width = `${drawings[name].w}px`;
      own.style.height = `${drawings[name].h}px`;
      own.getContext('2d')?.drawImage(sheet, from.x, from.y, from.w, from.h, 0, 0, from.w, from.h);
      return own;
    },
  };
}

/** The sheet kept under a hash of `text`, if there is one, or where to keep it. Nothing when the cache refuses or is slow. */
async function look(/** @type {string} */ text) {
  const asked = async () => {
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
    const key = `/_sprites/${Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('')}.png`;
    const cache = await caches.open('sprites');
    const found = await cache.match(key);
    return { cache, key, kept: found && (await createImageBitmap(await found.blob())) };
  };
  return Promise.race([asked().catch(() => ({})), new Promise((resolve) => setTimeout(resolve, PATIENCE, {}))]);
}

/** Puts a sheet in the cache and drops the oldest past `KEPT`. */
async function store(/** @type {Cache} */ cache, /** @type {string} */ key, /** @type {HTMLCanvasElement} */ sheet) {
  try {
    const png = await new Promise((resolve) => sheet.toBlob(resolve));
    if (!png) return;
    await cache.put(key, new Response(png));
    for (const old of (await cache.keys()).slice(0, -KEPT)) await cache.delete(old);
  } catch {
    // Refused, or the disk is full: the sheet is made again on the next open.
  }
}
