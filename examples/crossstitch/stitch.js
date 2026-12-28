// Stitches on a canvas: one stitch, a whole patch of them, and the sign over the quilt.

const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
/** A colour moved towards black (below 0) or white (above). */
export const shade = (hex, by) => `rgb(${channels(hex).map((v) => Math.round(by < 0 ? v * (1 + by) : v + (255 - v) * by))})`;

const sprites = new Map();
/** One cross stitch as a picture of its own, `px` device pixels wide: two threads, the second over the first. */
function sprite(colour, px) {
  const key = `${colour} ${px}`;
  let made = sprites.get(key);
  if (made) return made;
  if (sprites.size > 400) sprites.clear();
  made = document.createElement('canvas');
  made.width = made.height = px;
  const c = made.getContext('2d');
  c.fillStyle = shade(colour, -0.3);
  c.fillRect(0, 0, px, px);
  c.lineCap = 'round';
  const [a, b] = [px * 0.17, px * 0.83];
  const thread = (x1, y1, x2, y2, tone, wide) => {
    c.strokeStyle = tone;
    c.lineWidth = px * wide;
    c.beginPath();
    c.moveTo(x1, y1);
    c.lineTo(x2, y2);
    c.stroke();
  };
  thread(a, a, b, b, shade(colour, -0.5), 0.36);
  thread(a, a, b, b, shade(colour, -0.06), 0.25);
  thread(a, b, b, a, shade(colour, -0.5), 0.38);
  thread(a, b, b, a, shade(colour, 0.06), 0.27);
  thread(a, b - px * 0.05, b - px * 0.05, a, shade(colour, 0.38), 0.06);
  sprites.set(key, made);
  return made;
}

/** Draws a stitch over the square at x, y, `size` wide, all in device pixels. Below 5 pixels a stitch is a square. */
export function stitch(c, colour, x, y, size) {
  const [left, top] = [Math.round(x), Math.round(y)];
  const [wide, high] = [Math.round(x + size) - left, Math.round(y + size) - top];
  if (size < 5) {
    c.fillStyle = colour;
    c.fillRect(left, top, wide, high);
  } else c.drawImage(sprite(colour, Math.max(wide, high)), left, top, wide, high);
}

/** Sizes a canvas to its box on the page and gives its context, cleared. */
export function fit(canvas, width, height) {
  const dpr = Math.min(devicePixelRatio || 1, 2);
  const [w, h] = [Math.round(width * dpr), Math.round(height * dpr)];
  const c = canvas.getContext('2d');
  if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
  else {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, w, h);
  }
  return { c, dpr };
}

/** Weaves the cloth: a darker thread between the squares. */
function weave(c, ground, x, y, size, w, h) {
  c.fillStyle = ground;
  c.fillRect(x, y, size * w, size * h);
  if (size < 5) return;
  c.fillStyle = shade(ground, -0.09);
  for (let i = 0; i <= w; i++) c.fillRect(Math.round(x + i * size), y, 1, size * h);
  for (let i = 0; i <= h; i++) c.fillRect(x, Math.round(y + i * size), size * w, 1);
}

/** The finished picture on its cloth, filling a square `side` wide at 0, 0. */
export function patch(c, picture, side, margin = 0) {
  const { w, h, letters, colours, ground } = picture;
  const size = (side - margin * 2) / Math.max(w, h);
  const [x, y] = [(side - size * w) / 2, (side - size * h) / 2];
  c.fillStyle = ground;
  c.fillRect(0, 0, side, side);
  weave(c, ground, x, y, size, w, h);
  letters.forEach((letter, i) => letter !== '.' && stitch(c, colours[letter.toUpperCase()], x + (i % w) * size, y + Math.floor(i / w) * size, size));
}

/** What has been stitched so far, in the one working thread, on see-through cloth. */
export function begun(c, w, h, stitched, thread, side, margin) {
  const size = (side - margin * 2) / Math.max(w, h);
  const [x, y] = [(side - size * w) / 2, (side - size * h) / 2];
  stitched.forEach((on, i) => on && stitch(c, thread, x + (i % w) * size, y + Math.floor(i / w) * size, size));
}

const LETTERS = {
  ' ': ['..', '..', '..', '..', '..'],
  C: ['###', '#..', '#..', '#..', '###'],
  R: ['##.', '#.#', '##.', '#.#', '#.#'],
  O: ['###', '#.#', '#.#', '#.#', '###'],
  S: ['###', '#..', '###', '..#', '###'],
  T: ['###', '.#.', '.#.', '.#.', '.#.'],
  I: ['#', '#', '#', '#', '#'],
  H: ['#.#', '#.#', '###', '#.#', '#.#'],
};
/** Sews words onto a canvas a line each, every letter in the next thread. */
export function sew(canvas, lines, threads, width) {
  const long = lines.map((line) => [...line].reduce((n, letter) => n + LETTERS[letter][0].length + 1, -1));
  const across = Math.max(...long);
  const down = lines.length * 6 - 1;
  const { c, dpr } = fit(canvas, width, (width / across) * down);
  canvas.style.aspectRatio = `${across} / ${down}`;
  const size = (width * dpr) / across;
  let nth = 0;
  lines.forEach((line, row) => {
    let x = 0;
    for (const letter of line) {
      const colour = threads[nth++ % threads.length];
      LETTERS[letter].forEach((bits, y) => [...bits].forEach((bit, i) => bit === '#' && stitch(c, colour, (x + i) * size, (row * 6 + y) * size, size)));
      x += LETTERS[letter][0].length + 1;
    }
  });
}
