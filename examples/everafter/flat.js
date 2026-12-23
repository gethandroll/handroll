// The same paper, painted flat on a canvas: the shelf, the figures being set up, and the book itself where a browser cannot
// draw in three dimensions.
import { bounds, dark } from './paper.js';

const paths = new Map(); // an outline's text and its path: a page paints a few hundred
function cutOut(d) {
  let p = paths.get(d);
  if (!p) {
    if (paths.size > 4000) paths.clear();
    p = new Path2D(d.replaceAll('|', ' '));
    paths.set(d, p);
  }
  return p;
}

/** Paints layers with their foot at x, y (in pixels), `s` pixels to a unit. */
function paintLayers(c, layers, x, y, s, flip = false) {
  c.save();
  c.translate(x, y);
  c.scale(flip ? -s : s, -s);
  for (const l of [...layers].sort((a, b) => a.z - b.z)) {
    c.fillStyle = l.colour;
    c.globalAlpha = l.veil ? 0.3 : 1;
    // Each sheet throws a small shadow on the one behind it.
    c.shadowColor = l.thin ? 'transparent' : 'rgba(12,20,45,.4)';
    c.shadowBlur = s * 0.05;
    c.shadowOffsetX = s * 0.02;
    c.shadowOffsetY = s * 0.03;
    c.fill(cutOut(l.d), 'evenodd');
  }
  c.restore();
}

/** Paints a whole page's picture into a box of w by h pixels, as seen a little from above. */
export function paintPage(c, picture, w, h) {
  const s = Math.min(w / 8.9, h / 5.9);
  const [cx, foot] = [w / 2, h / 2 + s * 1.75];
  const at = (z) => ({ y: foot + z * 0.42 * s, s: s * (1 + z * 0.045) });
  c.clearRect(0, 0, w, h);
  const [far, near] = [at(-2.6), at(2.7)];
  const page = (grow, down, colour) => {
    c.fillStyle = colour;
    c.beginPath();
    c.moveTo(cx - 4.35 * far.s - grow, far.y + down);
    c.lineTo(cx + 4.35 * far.s + grow, far.y + down);
    c.lineTo(cx + 4.35 * near.s + grow, near.y + down);
    c.lineTo(cx - 4.35 * near.s - grow, near.y + down);
    c.fill();
  };
  page(s * 0.08, s * 0.22, '#d2452f');
  page(0, s * 0.13, '#e9dec6');
  page(0, 0, picture.ground.base);
  c.fillStyle = dark(picture.ground.base, 0.4);
  c.fillRect(cx - s * 0.015, far.y, s * 0.03, near.y - far.y);
  for (const p of [...picture.parts].sort((a, b) => a.z - b.z)) {
    const q = at(p.z);
    paintLayers(c, p.layers, cx + p.x * q.s, q.y - p.y * q.s, q.s * p.size, p.flip);
  }
}

/** Paints one figure as large as the canvas allows. */
export function paintFigure(c, layers, w, h) {
  const [l, b, r, t] = bounds(...layers.map((x) => x.d));
  const s = Math.min((w * 0.84) / (r - l), (h * 0.86) / (t - b));
  c.clearRect(0, 0, w, h);
  paintLayers(c, layers, w / 2 - ((l + r) / 2) * s, h * 0.94 + b * s, s);
}

/** The book for a browser that cannot draw in three dimensions: the same calls as `createBook`, each page painted flat. */
export function createFlat(canvas) {
  const c = canvas.getContext('2d');
  let area = null;
  let shown = null;
  const draw = () => {
    if (!area || !shown) return;
    const k = Math.min(2, devicePixelRatio || 1);
    canvas.width = area.w * k;
    canvas.height = area.h * k;
    const page = document.createElement('canvas');
    page.width = area.vw * k;
    page.height = area.vh * k;
    paintPage(page.getContext('2d'), shown, page.width, page.height);
    c.drawImage(page, area.x * k, area.y * k);
  };
  const show = (picture, done) => {
    shown = picture;
    draw();
    done?.();
  };
  return {
    resize: (to) => { area = to; draw(); },
    open: show,
    turn: (picture, ahead, done) => show(picture, done),
    change: (picture) => show(picture),
    dress: draw, bind() {}, lean() {}, wake() {},
  };
}
