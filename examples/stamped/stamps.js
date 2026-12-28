// The stamps. Each is drawn by code from its place's code or name alone, so a place has the same one on every device and
// in every picture: its outline, ink, middle and lettering. None is a real country's: the shapes are chosen by a sum.
import { band, rosette, waves } from './engrave.js';

/** Inks that can be read on white and on the green of a place one has been to. */
export const INKS = ['#5b00d1', '#a8007e', '#c22a00', '#0033cc', '#00606b', '#c10048', '#7a00a8', '#1f4d00'];
export const PAPER = '#fffaff';
export const TITLE = 'Asset, Georgia, serif';
export const TEXT = '"Barlow Semi Condensed", "Arial Narrow", sans-serif';
const TURN = Math.PI * 2;

/** The same numbers for the same text, each from 0 to 1. */
function chances(text) {
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    h = Math.imul(h ^ (h >>> 13), 3266489917);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

// ---- outlines: each fills a box from -50 to 50, drawn `inset` units smaller ----

const corners = (path, points) => {
  points.forEach(([x, y], i) => path[i ? 'lineTo' : 'moveTo'](x, y));
  path.closePath();
};
const regular = (n, turn = 0, squash = 1) => (path, inset) => {
  const r = 49 - inset / Math.cos(Math.PI / n);
  corners(path, Array.from({ length: n }, (_, i) => [r * Math.sin((TURN * (i + turn)) / n), -r * squash * Math.cos((TURN * (i + turn)) / n)]));
};
const lobed = (n, deep) => (path, inset) => {
  for (let i = 0; i <= n * 12; i++) {
    const a = (TURN * i) / (n * 12);
    const r = 49 - inset - deep * (1 - Math.abs(Math.cos((n * a) / 2)));
    path[i ? 'lineTo' : 'moveTo'](r * Math.sin(a), -r * Math.cos(a));
  }
  path.closePath();
};
const boxed = (w, h, r) => (path, inset) => path.roundRect(-w + inset, -h + inset, 2 * (w - inset), 2 * (h - inset), Math.max(0, r - inset * 0.6));
const round = (w, h) => (path, inset) => {
  path.moveTo(w - inset, 0);
  path.ellipse(0, 0, w - inset, h - inset, 0, 0, TURN);
};
/** A box with a bite out of each corner. */
const ticket = (w, h, bite) => (path, inset) => {
  const [x, y] = [w - inset, h - inset];
  path.moveTo(-x + bite, -y);
  path.lineTo(x - bite, -y);
  path.arc(x, -y, bite, Math.PI, Math.PI / 2, true);
  path.lineTo(x, y - bite);
  path.arc(x, y, bite, -Math.PI / 2, Math.PI, true);
  path.lineTo(-x + bite, y);
  path.arc(-x, y, bite, 0, -Math.PI / 2, true);
  path.lineTo(-x, -y + bite);
  path.arc(-x, -y, bite, Math.PI / 2, 0, true);
};
const arch = (path, inset) => {
  const x = 40 - inset;
  path.moveTo(-x, 47 - inset);
  path.lineTo(-x, -6);
  path.arc(0, -6, x, Math.PI, 0);
  path.lineTo(x, 47 - inset);
  path.closePath();
};
const eye = (path, inset) => {
  const [x, y] = [49 - inset * 1.4, 56 - inset * 1.6];
  path.moveTo(-x, 0);
  path.quadraticCurveTo(0, -y * 1.35, x, 0);
  path.quadraticCurveTo(0, y * 1.35, -x, 0);
  path.closePath();
};
const leaning = (path, inset) => corners(path, [[-39 + inset, -31 + inset], [49 - inset * 1.4, -31 + inset], [39 - inset, 31 - inset], [-49 + inset * 1.4, 31 - inset]]);

/** The outline, how many of its units across the lettering may be, and how high the box is that holds it all. */
const SHAPES = [
  { cut: round(49, 49), wide: 74, arc: 39 },
  { cut: lobed(16, 5), wide: 68, arc: 37 },
  { cut: boxed(49, 33, 7), wide: 80, high: 33 },
  { cut: regular(6, 0), wide: 66 },
  { cut: regular(8, 0.5), wide: 78, arc: 36 },
  { cut: ticket(49, 36, 9), wide: 72, high: 36 },
  { cut: round(49, 36), wide: 78, high: 36 },
  { cut: arch, wide: 60, low: 5 },
  { cut: lobed(8, 9), wide: 64, arc: 34 },
  { cut: regular(4, 0), wide: 58, foot: 0.44 },
  { cut: boxed(42, 42, 9), wide: 66 },
  { cut: eye, wide: 66, high: 38 },
  { cut: leaning, wide: 74, high: 31 },
  { cut: regular(5, 0), wide: 60, low: 5 },
  { cut: regular(12, 0), wide: 74, arc: 38 },
  { cut: boxed(49, 27, 27), wide: 76, high: 27 },
];

// ---- the middle: small pictures of coming and going, in a box from -10 to 10 ----

const PICTURES = {
  plane: (p) => corners(p, [[0, -10], [1.6, -7], [1.6, -2.4], [10, 3], [10, 5], [1.6, 2.6], [1.2, 6.6], [4, 8.6], [4, 10], [0, 9], [-4, 10], [-4, 8.6], [-1.2, 6.6], [-1.6, 2.6], [-10, 5], [-10, 3], [-1.6, -2.4], [-1.6, -7]]),
  bag: (p) => {
    p.roundRect(-9, -5, 18, 14, 2.5);
    p.roundRect(-4, -9, 8, 5, 1.5);
    p.roundRect(-2.4, -7.4, 4.8, 3.4, 0.6);
    p.rect(-5.6, -5, 1.6, 14);
    p.rect(4, -5, 1.6, 14);
  },
  balloon: (p) => {
    p.moveTo(-1.8, 4.4);
    p.bezierCurveTo(-3, 1.6, -7.6, 0, -7.6, -3.4);
    p.bezierCurveTo(-7.6, -12.2, 7.6, -12.2, 7.6, -3.4);
    p.bezierCurveTo(7.6, 0, 3, 1.6, 1.8, 4.4);
    p.closePath();
    p.ellipse(0, -2.8, 2.6, 6, 0, 0, TURN);
    p.roundRect(-2, 6, 4, 4, 0.8);
  },
  kite: (p) => {
    corners(p, [[-0.6, -10], [-0.6, -4], [-6.4, -4]]);
    corners(p, [[0.6, -10], [0.6, -4], [6.4, -4]]);
    corners(p, [[-6.2, -2.8], [-0.6, -2.8], [-0.6, 4.6]]);
    corners(p, [[6.2, -2.8], [0.6, -2.8], [0.6, 4.6]]);
    for (const [x, y] of [[-2, 6.4], [1.6, 8.6]]) corners(p, [[x - 1.8, y - 1], [x + 1.8, y + 1], [x + 1.8, y - 1], [x - 1.8, y + 1]]);
  },
  key: (p) => {
    p.moveTo(4.6, -5.4);
    p.arc(0, -5.4, 4.6, 0, TURN);
    p.moveTo(2, -5.4);
    p.arc(0, -5.4, 2, 0, TURN);
    corners(p, [[-1.1, -1], [1.1, -1], [1.1, 4], [4.4, 4], [4.4, 6], [1.1, 6], [1.1, 7.6], [3.6, 7.6], [3.6, 9.8], [-1.1, 9.8]]);
  },
  sun: (p) => {
    p.moveTo(4.4, 0);
    p.arc(0, 0, 4.4, 0, TURN);
    for (let i = 0; i < 12; i++) {
      const a = (TURN * i) / 12;
      const at = (r, off) => [r * Math.cos(a + off), r * Math.sin(a + off)];
      corners(p, [at(5.8, -0.16), at(10, 0), at(5.8, 0.16)]);
    }
  },
  compass: (p) => {
    for (let i = 0; i < 8; i++) {
      const a = (TURN * i) / 8;
      const r = i % 2 ? 6 : 10;
      corners(p, [[0, 0], [2.6 * Math.cos(a - 0.6), 2.6 * Math.sin(a - 0.6)], [r * Math.cos(a), r * Math.sin(a)]]);
    }
  },
  bird: (p) => {
    p.moveTo(-10, -5);
    p.quadraticCurveTo(-3, -8, 0, 0);
    p.quadraticCurveTo(3, -8, 10, -5);
    p.quadraticCurveTo(4.5, -3.5, 1.4, 6);
    p.lineTo(-1.4, 6);
    p.quadraticCurveTo(-4.5, -3.5, -10, -5);
  },
  leaf: (p) => {
    for (const side of [-1, 1])
      for (let i = 0; i < 4; i++) {
        const [x, y] = [side * (3 + i * 1.5 - (i === 3 ? 2.6 : 0)), 7 - i * 5];
        p.moveTo(x, y);
        p.quadraticCurveTo(x + side * 6, y - 1, x + side * 3.4, y - 6.4);
        p.quadraticCurveTo(x - side * 1, y - 3, x, y);
      }
  },
  butterfly: (p) => {
    for (const s of [-1, 1]) {
      p.moveTo(0, 0);
      p.bezierCurveTo(s * 3, -11, s * 13, -10, s * 9, -1);
      p.bezierCurveTo(s * 11, 8, s * 3, 10, 0, 2);
    }
    p.moveTo(0.8, -6);
    p.ellipse(0, 1, 1, 7, 0, 0, TURN);
  },
};
const MIDDLES = [...Object.keys(PICTURES), 'rose5', 'rose7', 'rose8', 'rose9'];
const GROUNDS = ['none', 'rose', 'waves', 'rays', 'band'];
const EDGES = ['double', 'dots', 'dashes', 'thick', 'band', 'teeth', 'triple'];
/** The lines round an edge: how far in, how thick, and their dashes. */
const LINES = {
  double: [[1.2, 2.4], [4.6, 0.9]],
  thick: [[2, 4]],
  triple: [[0.6, 1.2], [2.8, 1.2], [5, 1.2]],
  dashes: [[1.2, 2.4], [4.8, 1.6, [4, 2.2]]],
  teeth: [[2.4, 4.8, [2, 1.5]], [5.4, 1]],
  band: [[1.6, 3.2], [5, 0.8, [7, 2]]],
};
const WORDS = ['ARRIVED', 'ADMITTED', 'LANDED', 'SEEN', 'ENTRY', 'WELCOME', 'EXPLORED'];

/** What a place's stamp is made of. `key` is its code, or the name of a place of one's own. */
export function design(key) {
  const next = chances(`stamped ${key}`);
  const of = (list) => Math.floor(next() * list.length);
  return { shape: of(SHAPES), ink: of(INKS), middle: MIDDLES[of(MIDDLES)], edge: EDGES[of(EDGES)], word: WORDS[of(WORDS)], solid: next() < 0.34, ground: GROUNDS[of(GROUNDS)], tilt: (next() - 0.5) * 0.42, dirt: Math.floor(next() * 1e9) };
}

// ---- lettering ----

/** Breaks a name into at most `most` lines of about the same length. */
export function broken(name, most) {
  const words = name.split(/\s+/);
  let best = [name];
  let least = name.length;
  const try_ = (from, lines) => {
    if (from === words.length) {
      const long = Math.max(...lines.map((l) => l.length)) + lines.length * 1.5;
      if (long < least) [best, least] = [lines, long];
      return;
    }
    if (lines.length === most) return;
    for (let to = from + 1; to <= words.length; to++) try_(to, [...lines, words.slice(from, to).join(' ')]);
  };
  if (words.length < 12) try_(0, []);
  return best;
}

const cut = (text, most) => ([...text].length > most ? `${[...text].slice(0, most - 1).join('')}…` : text);

/** Text round a circle, its middle at the top (or at the bottom, read from left to right). */
function around(ctx, text, r, size, { bottom = false, most = 2.5, face = TEXT } = {}) {
  const letters = [...text];
  ctx.font = `600 ${size}px ${face}`;
  const gaps = size * 0.09;
  let widths = letters.map((c) => ctx.measureText(c).width + gaps);
  const long = widths.reduce((a, b) => a + b, 0);
  const small = Math.min(1, (most * r) / long);
  if (small < 1) {
    ctx.font = `600 ${size * small}px ${face}`;
    widths = widths.map((w) => w * small);
  }
  const way = bottom ? -1 : 1;
  let a = (-way * long * small) / r / 2;
  letters.forEach((c, i) => {
    a += (way * widths[i]) / r / 2;
    ctx.save();
    ctx.rotate(a);
    ctx.translate(0, bottom ? r : -r);
    ctx.fillText(c, 0, 0);
    ctx.restore();
    a += (way * widths[i]) / r / 2;
  });
}

/** Lines of text in a box, as large as they fit. The wide face is drawn taller where the width holds it down. */
function lines(ctx, list, y, wide, high, face) {
  let size = (high / list.length) * 0.98;
  ctx.font = `600 ${size}px ${face}`;
  const small = Math.min(1, wide / Math.max(...list.map((l) => ctx.measureText(l).width)));
  size *= small;
  ctx.font = `600 ${size}px ${face}`;
  const tall = face === TITLE ? Math.min(1.9, 1 / small) : 1;
  ctx.save();
  ctx.translate(0, y);
  ctx.scale(1, tall);
  list.forEach((l, i) => ctx.fillText(l, 0, (i - (list.length - 1) / 2) * size * 0.98));
  ctx.restore();
}

const drawn = (cut, inset) => {
  const path = new Path2D();
  cut(path, inset);
  return path;
};

/**
 * Draws a stamp with its middle at 0, 0, in a box 100 wide and high. `rough`: too small to read, so only the outline and
 * the letters of its code. `paper`: on white, as it is on the map. `want`: not stamped yet, only its outline.
 */
export function drawStamp(ctx, { key, name, short, year = '', mark = 'been' }, { rough = false, paper = false, ink } = {}) {
  const look = design(key);
  const shape = SHAPES[look.shape];
  const colour = ink ?? INKS[look.ink];
  const solid = look.solid && mark !== 'want';
  const main = solid ? PAPER : colour;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'butt';
  if (paper || solid) {
    ctx.fillStyle = solid ? colour : PAPER;
    ctx.fill(drawn(shape.cut, 0));
  }
  ctx.fillStyle = ctx.strokeStyle = main;
  if (mark === 'want') {
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.stroke(drawn(shape.cut, 1.5));
    ctx.setLineDash([]);
  } else if (rough) {
    ctx.lineWidth = 6;
    ctx.stroke(drawn(shape.cut, 4));
  } else edge(ctx, shape, look.edge, solid ? 3 : 0);

  if (!rough && mark !== 'want') ground(ctx, shape, look.ground);

  const high = shape.high ?? 44;
  const low = shape.low ?? 0;
  const code = short ?? '';
  if (rough) {
    if (code) lines(ctx, [code], low + 2, shape.wide * 0.66, high * 0.95, TITLE);
    else picture(ctx, look.middle, 0, low, high * 1.0);
    ctx.restore();
    return;
  }
  const word = mark === 'lived' ? 'AT HOME' : mark === 'want' ? 'ONE DAY' : look.word;
  const upper = cut(name.toLocaleUpperCase('en'), 48);
  if (shape.arc && upper.length <= 26) {
    around(ctx, upper, shape.arc - 5, 12.5, { most: 3.7 });
    around(ctx, year ? `${word} · ${year}` : word, shape.arc - 4, 8.4, { bottom: true, most: 2 });
    picture(ctx, look.middle, 0, code ? -9 : 0, code ? 21 : 32);
    if (code) lines(ctx, [code], 11, 34, 17, TITLE);
  } else {
    const list = broken(upper, high < 34 ? 2 : 3);
    const tall = high < 34;
    if (tall) {
      const side = shape.wide * 0.3;
      picture(ctx, look.middle, -shape.wide / 2 + side * 0.36, -3, 19);
      ctx.save();
      ctx.translate(side * 0.38, 0);
      lines(ctx, list, -5, shape.wide - side - 2, 25, list.length > 1 ? TEXT : TITLE);
      ctx.restore();
      small(ctx, year ? `${word} · ${year}` : word, high * 0.58, shape.wide * 0.72);
    } else {
      picture(ctx, look.middle, 0, low - high * 0.43, high * 0.46);
      lines(ctx, list, low + high * 0.08, shape.wide * (list.length > 2 ? 0.92 : 0.98), high * 0.54, upper.length < 9 ? TITLE : TEXT);
      small(ctx, year ? `${word} · ${year}` : word, low + high * (shape.foot ?? 0.55), shape.wide * (shape.foot ? 0.56 : 0.6));
    }
  }
  if (!paper) worn(ctx, look.dirt);
  ctx.restore();
}

const small = (ctx, text, y, wide) => {
  ctx.font = `600 8.4px ${TEXT}`;
  const long = ctx.measureText(text).width;
  if (long > wide) ctx.font = `600 ${(8.4 * wide) / long}px ${TEXT}`;
  ctx.fillText(text, 0, y);
};

function picture(ctx, name, x, y, size) {
  const path = new Path2D();
  if (name.startsWith('rose')) {
    rosette(path, 0, 0, 10, { loops: Number(name.slice(4)), turns: 2 + (Number(name.slice(4)) % 2), rings: 2 });
  } else PICTURES[name](path);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(size / 20, size / 20);
  if (name.startsWith('rose')) {
    ctx.lineWidth = 0.8;
    ctx.stroke(path);
  } else ctx.fill(path, 'evenodd');
  ctx.restore();
}

/** Fine lines behind the lettering, too faint to get in its way. */
function ground(ctx, { cut }, kind) {
  if (kind === 'none') return;
  const path = new Path2D();
  if (kind === 'rose') rosette(path, 0, 0, 52, { loops: 11, turns: 4, dent: 0.4, rings: 2 });
  else if (kind === 'waves') waves(path, -50, -50, 100, 100, { gap: 3.4, high: 3, long: 26 });
  else if (kind === 'band') for (const r of [12, 24, 36, 48]) band(path, 0, 0, r - 12, r, { lobes: 6 + r / 4, strands: 3 });
  else
    for (let i = 0; i < 60; i++) {
      const [x, y] = [Math.sin((TURN * i) / 60), Math.cos((TURN * i) / 60)];
      path.moveTo(16 * x, 16 * y);
      path.lineTo(60 * x, 60 * y);
    }
  ctx.save();
  ctx.clip(drawn(cut, 7));
  ctx.globalAlpha = 0.24;
  ctx.lineWidth = 0.6;
  ctx.stroke(path);
  ctx.restore();
}

function edge(ctx, { cut, arc }, kind, inset) {
  const stroke = (at, width, dash = []) => {
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke(drawn(cut, inset + at));
    ctx.setLineDash([]);
  };
  if (kind === 'dots') {
    stroke(1, 2);
    ctx.lineCap = 'round';
    stroke(4.8, 2, [0.01, 3.6]);
    ctx.lineCap = 'butt';
  } else if (kind === 'band' && arc) {
    stroke(0.6, 1.2);
    ctx.lineWidth = 0.5;
    ctx.save();
    ctx.clip(drawn(cut, inset + 1));
    ctx.stroke(band(new Path2D(), 0, 0, arc + 3.5, 49 - inset, { lobes: 30, strands: 3, steps: 4 }));
    ctx.restore();
    stroke(6, 0.8);
  } else for (const one of LINES[kind]) stroke(...one);
}

/** Ink that did not take everywhere. */
function worn(ctx, seed) {
  const next = chances(`dirt ${seed}`);
  ctx.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 34; i++) {
    ctx.globalAlpha = 0.35 + next() * 0.5;
    ctx.beginPath();
    ctx.ellipse((next() - 0.5) * 100, (next() - 0.5) * 100, 0.4 + next() * 1.5, 0.3 + next() * 0.7, next() * 3, 0, TURN);
    ctx.fill();
  }
  const [x, y] = [(next() - 0.5) * 80, (next() - 0.5) * 80];
  const pale = ctx.createRadialGradient(x, y, 0, x, y, 42);
  pale.addColorStop(0, 'rgb(0 0 0 / 0.3)');
  pale.addColorStop(1, 'rgb(0 0 0 / 0)');
  ctx.globalAlpha = 1;
  ctx.fillStyle = pale;
  ctx.fillRect(-52, -52, 104, 104);
  ctx.globalCompositeOperation = 'source-over';
}

/** How much larger a print is than its stamp, so that one put down askew keeps its corners. */
export const PRINT = 1.12;
const sheet = new Map();
/** A stamp as a picture `size` pixels across, turned as it was put down, kept for the next time. */
export function printed(thing, size, options = {}) {
  const px = Math.max(8, Math.ceil(size / 8) * 8);
  const id = [thing.key, thing.name, thing.year, thing.mark, px, options.paper, options.ink].join('|');
  let canvas = sheet.get(id);
  if (canvas) return canvas;
  if (sheet.size > 900) sheet.clear();
  canvas = document.createElement('canvas');
  canvas.width = canvas.height = Math.ceil(px * PRINT);
  const ctx = canvas.getContext('2d');
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.scale(px / 104, px / 104);
  ctx.rotate(design(thing.key).tilt);
  drawStamp(ctx, thing, options);
  sheet.set(id, canvas);
  return canvas;
}
export const forgetPrints = () => sheet.clear();
