// The picture to share, drawn on this device: the whole map, how many places, and their stamps. It holds no note, no want
// and no place of one's own unless that is asked for.
import { COLOURS, drawMap } from './map.js';
import { PRINT, TEXT, TITLE, printed } from './stamps.js';
import { pageOf, placed, toScreen } from './world.js';

/** Units of the drawing, and pixels to a unit: both pictures are 1080 pixels wide. */
export const FORMS = {
  tall: { w: 390, h: 390 * (1920 / 1080), head: 'top' },
  square: { w: 520, h: 520, head: 'side' },
};
/**
 * How a picture of `n` stamps is set out: `map`, the middle of the world and its scale; `stamps`, the box for them; `cols`
 * and `rows` of it. A stamp is never so small that its name cannot be read on a phone, so of many only some are shown, and
 * the picture says how many more there are.
 */
export function plan(form, n) {
  const { w } = FORMS[form];
  const few = n < 4;
  if (form === 'tall') {
    const two = n <= 14; // two rows of stamps leave the map more room
    const box = few ? [16, 78, w - 32, 196] : two ? [14, 556, w - 28, 112] : [14, 512, w - 28, 154];
    const map = few ? [195, 480, 0.6] : two ? [195, 310, 0.735] : [195, 288, 0.67];
    return { map, box, few, ...grid(Math.min(n, 21), box[2], box[3], few ? 190 : 74, 7) };
  }
  const box = few ? [318, 214, 194, 272] : [322, 206, 188, 290];
  return { map: [160, 262, 0.77], box, few, ...grid(Math.min(n, 15), box[2], box[3], few ? 176 : 90, 3) };
}
const PIXELS = 1080;

/** Cells for `n` stamps in a box, as large as they go. */
export function grid(n, w, h, most, across = n) {
  let best = { size: 0 };
  for (let cols = 1; cols <= Math.min(n, across); cols++) {
    const rows = Math.ceil(n / cols);
    const size = Math.min(w / cols, h / rows, most);
    if (size > best.size) best = { size, cols, rows };
  }
  return { ...best, shown: n };
}

const write = (ctx, text, x, y, size, { face = TEXT, colour = '#fff', align = 'center', wide = Infinity, tall = 1 } = {}) => {
  ctx.fillStyle = colour;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.font = `600 ${size}px ${face}`;
  const small = Math.min(1, wide / ctx.measureText(text).width);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(small, small * tall);
  ctx.fillText(text, 0, 0);
  ctx.restore();
  return ctx.measureText(text).width * small;
};

/** What the picture says, in words: also its description for those who do not see it. */
export function words({ un, other, own }) {
  const main = `${un} of the 195 UN members and observers`;
  const more = [other && `${other} more ${other === 1 ? 'place' : 'places'}`, own && `${own} of my own`].filter(Boolean).join(' and ');
  return { main, more };
}

/** `marks`: places with a stamp, as the map takes them, `latest` the last visit to each. `numbers`: as rules.js counts them. Gives a canvas. */
export function drawPoster(form, marks, numbers) {
  const { w, h, head } = FORMS[form];
  const n = marks.length;
  const { map, box, few, size, cols, rows, shown } = plan(form, n);
  const ratio = PIXELS / w;
  const canvas = document.createElement('canvas');
  canvas.width = PIXELS;
  canvas.height = Math.round(h * ratio);
  const ctx = canvas.getContext('2d');
  const [cx, cy, k] = map;
  const page = pageOf('seals');
  const view = { page, w, h, k, fit: k, least: k, turn: 0, chart: 0, x: page.W / 2 + (w / 2 - cx) / k, y: page.H / 2 + (h / 2 - cy) / k };
  // No stamp lies on the map: they are beside it, and there every place is seen in its colour.
  drawMap(ctx, view, new Map(marks.map((m) => [m.key, m])), { ratio, rings: false });

  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const { more } = words(numbers);
  const range = numbers.first ? (numbers.first === numbers.latest ? String(numbers.first) : `${numbers.first} – ${numbers.latest}`) : '';
  if (head === 'top') {
    const wide = write(ctx, String(numbers.un), 20, 58, 46, { face: TITLE, colour: COLOURS.been, align: 'left', tall: 1.25 });
    const x = 32 + wide;
    write(ctx, 'of 195 UN members and observers', x, more || range ? 36 : 46, 18, { align: 'left', wide: w - x - 18 });
    write(ctx, [more && `+ ${more}`, range].filter(Boolean).join('  ·  '), x, 55, 14, { align: 'left', wide: w - x - 18, colour: '#ffb3f0' });
  } else {
    write(ctx, String(numbers.un), 418, 88, 70, { face: TITLE, colour: COLOURS.been, tall: 1.25, wide: 176 });
    write(ctx, 'of 195 UN members', 418, 117, 20, { wide: 180 });
    write(ctx, 'and observers', 418, 140, 20, { wide: 180 });
    if (more) write(ctx, `+ ${more}`, 418, 164, 14, { wide: 178, colour: '#ffb3f0' });
    if (range) write(ctx, range, 418, more ? 183 : 164, 14, { colour: '#ffb3f0' });
  }

  const [x, y, bw, bh] = box;
  // Of many, the places seen last.
  const list = [...marks].sort((a, b) => ((b.latest ?? '') > (a.latest ?? '') ? 1 : (b.latest ?? '') < (a.latest ?? '') ? -1 : 0)).slice(0, shown);
  const lay = (mark, i) => {
    // As a hand puts them down: none quite in its row.
    const off = shown > 1 ? (((i * 7) % 5) - 2) * size * 0.03 : 0;
    const row = Math.floor(i / cols);
    const inRow = row === rows - 1 ? shown - row * cols : cols;
    const px = x + bw / 2 + ((i % cols) - (inRow - 1) / 2) * (bw / cols > size * 1.25 ? size * 1.08 : bw / cols);
    const py = y + bh / 2 + (row - (rows - 1) / 2) * Math.min(bh / rows, size * 1.02) + off;
    const side = size * (few ? 1.04 : 1);
    return { mark, px, py, side };
  };
  const laid = list.map(lay);
  // Of a few, a line says where on the map each is.
  if (few)
    for (const { mark, px, py } of laid) {
      if (!mark.at) continue;
      const spot = placed(page, mark);
      const to = toScreen(view, spot.x, spot.y);
      for (const [colour, wide, dot] of [[COLOURS.line, 5, 6], ['#fff', 2, 4.4], [COLOURS.been, 0, 3]]) {
        ctx.strokeStyle = ctx.fillStyle = colour;
        ctx.lineWidth = wide;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(...to);
        if (wide) ctx.stroke();
        ctx.beginPath();
        ctx.arc(...to, dot, 0, 7);
        ctx.fill();
      }
    }
  for (const { mark, px, py, side } of laid) ctx.drawImage(printed(mark, side * ratio, { paper: true }), px - (side * PRINT) / 2, py - (side * PRINT) / 2, side * PRINT, side * PRINT);
  const foot = head === 'top' ? w / 2 : 418;
  if (n > shown) write(ctx, `and ${n - shown} more on the map`, foot, h - 15, 12, { colour: '#fff' });
  write(ctx, 'STAMPED', foot, h - 4, 7, { face: TITLE, colour: '#ffb3f0' });
  return canvas;
}

export const picture = (canvas) => new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('The picture could not be made.'))), 'image/png'));
