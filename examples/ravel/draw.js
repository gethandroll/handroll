// What Ravel looks like: the two cloths and their seam, the patches, the loop and the thread. Each function draws one thing
// on a canvas it is given; app.js says where and when.
import { mix, sew, stitchesOf } from './stitch.js';

const canvasOf = (w, h, scale) => {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(w * scale));
  canvas.height = Math.max(1, Math.round(h * scale));
  const ctx = canvas.getContext('2d');
  ctx.scale(scale, scale);
  return { canvas, ctx };
};

/** A few threads of weave, to be repeated: over and under, a little lighter and a little darker than the cloth. */
function weave(colour) {
  const { canvas, ctx } = canvasOf(12, 12, 1);
  ctx.fillStyle = colour;
  ctx.fillRect(0, 0, 12, 12);
  const [up, down] = [mix(colour, '#ffffff', 0.13), mix(colour, '#000000', 0.09)];
  for (let y = 0; y < 12; y += 3)
    for (let x = 0; x < 12; x += 3) {
      const over = (x + y) % 2 === 0;
      ctx.fillStyle = over ? up : down;
      ctx.fillRect(x, y, over ? 2 : 1, over ? 1 : 2);
    }
  return canvas;
}

/** The two cloths over the whole screen and the seam between them, along `seam`: a height, or on a wide screen a width. */
export function drawCloth(width, height, scale, look, seam, wide) {
  const { canvas, ctx } = canvasOf(width, height, scale);
  const fill = (colour, ...box) => {
    const pattern = ctx.createPattern(weave(colour), 'repeat');
    pattern.setTransform(new DOMMatrix().scale(1.5));
    ctx.fillStyle = pattern;
    ctx.fillRect(...box);
  };
  fill(look.board, 0, 0, width, height);
  if (wide) fill(look.loop, seam, 0, width - seam, height);
  else fill(look.loop, 0, seam, width, height - seam);

  // The fold's shadow on the lower cloth, then the seam: a zigzag of thick thread.
  ctx.fillStyle = 'rgb(0 0 0 / 0.16)';
  if (wide) ctx.fillRect(seam, 0, 7, height);
  else ctx.fillRect(0, seam, width, 7);
  const long = wide ? height : width;
  const step = 11;
  const point = (i) => {
    const along = i * step - 4;
    const over = seam + (i % 2 ? 7 : -7);
    return wide ? [over, along] : [along, over];
  };
  for (const [colour, thick, shift] of [
    [mix(look.patch, '#000000', 0.45), 5, 1.5],
    [look.patch, 4, 0],
  ]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = thick;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i * step < long + step * 2; i++) {
      const [x, y] = point(i);
      if (i) ctx.lineTo(x, y + shift);
      else ctx.moveTo(x, y + shift);
    }
    ctx.stroke();
  }
  return canvas;
}

function patch(ctx, side, fill, edge, lift) {
  const radius = Math.min(10, side * 0.17);
  const [x, y, w] = [1, 1, side - 2];
  if (lift) {
    ctx.fillStyle = mix(fill, '#000000', 0.34);
    ctx.beginPath();
    ctx.roundRect(x, y + lift, w, w, radius);
    ctx.fill();
  }
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x, y, w, w, radius);
  ctx.fill();
  const inset = Math.max(2.5, side * 0.07);
  ctx.strokeStyle = edge;
  ctx.lineWidth = Math.max(1.2, side * 0.035);
  ctx.lineCap = 'round';
  ctx.setLineDash([side * 0.09, side * 0.085]);
  ctx.beginPath();
  ctx.roundRect(x + inset, y + inset, w - inset * 2, w - inset * 2, radius * 0.6);
  ctx.stroke();
  ctx.setLineDash([]);
}

/** Patches with a letter on, drawn once for each letter, size and pair of colours. */
export function createPatches(scale) {
  const made = new Map();
  /** @param {{ fill: string, edge: string, ink?: string, lift?: number }} style */
  const get = (letter, side, { fill, edge, ink = '', lift = 0 }) => {
    const key = [letter, side, fill, ink, lift].join();
    let canvas = made.get(key);
    if (!canvas) {
      const sheet = canvasOf(side, side + lift + 1, scale);
      patch(sheet.ctx, side, fill, edge, lift);
      if (letter) drawLetter(sheet.ctx, letter, side / 2, side / 2, side, ink);
      made.set(key, (canvas = sheet.canvas));
    }
    return canvas;
  };
  return {
    /** Draws a patch with its middle at x, y. */
    draw(ctx, letter, x, y, side, style, grow = 1) {
      const canvas = get(letter, side, style);
      const [w, h] = [(canvas.width / scale) * grow, (canvas.height / scale) * grow];
      ctx.drawImage(canvas, x - (side * grow) / 2, y - (side * grow) / 2, w, h);
    },
  };
}

/** A stitched letter with its middle at x, y, as large as belongs on a patch of `side`; `part` of its stitches, from 0 to 1. */
export function drawLetter(ctx, letter, x, y, side, ink, part = 1) {
  const unit = side / 9.4;
  const stitches = stitchesOf[letter];
  sew(ctx, stitches, x - unit * 2.5, y - unit * 3.5, unit, ink, Math.round(stitches.length * part));
}

/** A closed curve through the letters that swells between them, more here and less there, as dropped thread lies. */
export function loopPath(points, centre) {
  const path = new Path2D();
  const out = Math.hypot(points[0].x - centre.x, points[0].y - centre.y);
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    const half = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const turn = ((i + 0.5) / points.length) * Math.PI * 2 - Math.PI / 2;
    const far = out * (i % 2 ? 1.1 : 0.97);
    if (!i) path.moveTo(a.x, a.y);
    // The curve passes through the middle of the way from `half` to its control point.
    path.quadraticCurveTo(2 * (centre.x + Math.cos(turn) * far) - half.x, 2 * (centre.y + Math.sin(turn) * far) - half.y, b.x, b.y);
  });
  path.closePath();
  return path;
}

/** Thread along a path: its edge, itself and the turns of its strands. */
export function drawThread(ctx, path, colour, thick) {
  ctx.lineCap = ctx.lineJoin = 'round';
  for (const [stroke, width, dash] of [
    [mix(colour, '#000000', 0.45), thick + 2.5, []],
    [colour, thick, []],
    [mix(colour, '#ffffff', 0.5), thick * 0.4, [thick * 0.35, thick * 0.95]],
  ]) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke(path);
  }
  ctx.setLineDash([]);
}

/** A needle whose eye is at x, y and whose point is `turn` radians round from the right. */
export function drawNeedle(ctx, x, y, turn, long) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(turn);
  const half = long * 0.065;
  const shape = () => {
    ctx.beginPath();
    ctx.moveTo(-half, -half);
    ctx.quadraticCurveTo(long * 0.4, -half, long, 0);
    ctx.quadraticCurveTo(long * 0.4, half, -half, half);
    ctx.quadraticCurveTo(-half * 3, 0, -half, -half);
  };
  shape();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#140a2e';
  ctx.stroke();
  ctx.fillStyle = '#e8ecf8';
  ctx.fill();
  ctx.strokeStyle = '#140a2e';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(half * 0.4, 0);
  ctx.lineTo(half * 3.4, 0);
  ctx.stroke();
  ctx.restore();
}

/** The ribbon a word is on while it is traced, with its middle at x, y. Gives where each letter is. */
export function drawRibbon(ctx, patches, word, x, y, side, look, colour, shake = 0) {
  const gap = side * 0.78;
  const long = word.length * gap + side * 0.7;
  const high = side * 1.06;
  const [left, top, notch] = [x - long / 2 + shake, y - high / 2, side * 0.3];
  ctx.beginPath();
  ctx.moveTo(left - notch, top);
  ctx.lineTo(left + long + notch, top);
  ctx.lineTo(left + long, y);
  ctx.lineTo(left + long + notch, top + high);
  ctx.lineTo(left - notch, top + high);
  ctx.lineTo(left, y);
  ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.fillStyle = ctx.strokeStyle = mix(colour, '#000000', 0.4);
  ctx.lineWidth = 5;
  ctx.stroke();
  ctx.fillStyle = colour;
  ctx.fill();
  const on = colour === look.thread ? look.onThread : '#ffffff';
  const spots = [...word].map((letter, i) => ({ letter, x: left + side * 0.35 + gap * (i + 0.5), y }));
  for (const s of spots) drawLetter(ctx, s.letter, s.x, s.y, side, on);
  return spots;
}
