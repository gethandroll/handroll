// Paints spines, boards and what stands beside them on a canvas. The same hand paints the shelf, the pile, the book in a sheet
// and the picture of a year.
//
// A spine is painted lying on its side, `long` across and `thick` down, with its head at the left, and turned upright to stand.
import { BOARD } from './shelf.js';
import { chances } from './look.js';

const FAMILY = {
  gothic: ["'Spines gothic', 'Roboto Condensed', 'Arial Narrow', sans-serif", 1.08, 0.02],
  didone: ["'Spines didone', Didot, 'Bodoni MT', serif", 0.86, 0],
  slab: ["'Spines slab', Rockwell, 'Roboto Slab', serif", 0.74, 0],
  deco: ["'Spines deco', 'Trebuchet MS', sans-serif", 0.88, 0.01],
  sans: ["'Spines sans', 'Century Gothic', Futura, sans-serif", 0.9, 0.01],
  roman: ["'Spines roman', Georgia, serif", 0.86, 0],
};
const LEAST = 12;
const fontOf = (face, size) => `${face === 'sans' ? 700 : 400} ${size}px ${FAMILY[face][0]}`;

let ruler;
const widths = new Map();
/** The letterings changed: what was measured with the old ones is forgotten. */
export const remeasure = () => widths.clear();
/** How wide a text is, per pixel of its size. */
function widthOf(text, face) {
  const key = `${face} ${text}`;
  let w = widths.get(key);
  if (w === undefined) {
    ruler ??= document.createElement('canvas').getContext('2d');
    ruler.font = fontOf(face, 100);
    w = ruler.measureText(text).width / 100 + FAMILY[face][2] * text.length;
    if (widths.size > 8000) widths.clear();
    widths.set(key, w);
  }
  return w;
}

/** A title in one line, or two where that makes it larger: `{lines, size, face}`. `long` and `thick` are the room there is. */
function set(title, face, long, thick, scale) {
  const most = FAMILY[face][1];
  const fit = (lines) => Math.min(38 * scale, (thick * 0.74 * most) / lines.length, long / Math.max(...lines.map((l) => widthOf(l, face))));
  let best = { lines: [title], size: fit([title]), face };
  const words = title.split(/\s+/);
  if (words.length > 1 && best.size < 22 * scale && thick > 27 * scale)
    for (let i = 1; i < words.length; i++) {
      const lines = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
      const size = fit(lines);
      if (size > best.size * 1.12) best = { lines, size, face };
    }
  if (best.size >= LEAST * scale) return best;
  // Too long to read at any size that fits: in narrow letters, then its first part alone, or as much of it as goes on.
  if (face !== 'gothic') return set(title, 'gothic', long, thick, scale);
  const short = title.replace(/\s*[:(;–—].*$/, '');
  if (short && short !== title) return set(short, face, long, thick, scale);
  const size = Math.min(LEAST * scale, thick * 0.74 * most);
  let cut = [...title];
  while (cut.length > 1 && widthOf(`${cut.join('')}…`, face) * size > long) cut = cut.slice(0, -1);
  return { lines: [`${cut.join('').trimEnd()}…`], size, face };
}

function write(ctx, text, face, size, x, y, align = 'left') {
  ctx.font = fontOf(face, size);
  if ('letterSpacing' in ctx) ctx.letterSpacing = `${FAMILY[face][2] * size}px`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(text, x, y + size * (face === 'gothic' ? 0.36 : 0.34));
}

const PICTURES = {
  sun(c, r) {
    c.arc(0, 0, r * 0.5, 0, 7);
    for (let i = 0; i < 12; i++) {
      const [a, b] = [(i * Math.PI) / 6, 0.11];
      c.moveTo(Math.cos(a - b) * r * 0.62, Math.sin(a - b) * r * 0.62);
      c.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      c.lineTo(Math.cos(a + b) * r * 0.62, Math.sin(a + b) * r * 0.62);
    }
  },
  moon(c, r) {
    c.arc(0, 0, r * 0.9, 0.9, 5.4);
    c.arc(r * 0.42, -r * 0.18, r * 0.72, 5.0, 1.35, true);
  },
  star(c, r) {
    for (let i = 0; i < 10; i++) {
      const [a, d] = [(i * Math.PI) / 5 - Math.PI / 2, i % 2 ? 0.42 : 1];
      c[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r * d, Math.sin(a) * r * d);
    }
  },
  wave(c, r) {
    for (const y of [-0.55, 0, 0.55]) {
      c.moveTo(-r, y * r);
      c.bezierCurveTo(-r * 0.5, (y - 0.55) * r, -r * 0.3, (y + 0.45) * r, 0, y * r);
      c.bezierCurveTo(r * 0.5, (y - 0.55) * r, r * 0.7, (y + 0.45) * r, r, y * r);
      c.lineTo(r, (y + 0.26) * r);
      c.bezierCurveTo(r * 0.7, (y + 0.71) * r, r * 0.5, (y - 0.29) * r, 0, (y + 0.26) * r);
      c.bezierCurveTo(-r * 0.3, (y + 0.71) * r, -r * 0.5, (y - 0.29) * r, -r, (y + 0.26) * r);
    }
  },
  leaf(c, r) {
    c.moveTo(0, -r);
    c.bezierCurveTo(r * 0.95, -r * 0.35, r * 0.7, r * 0.55, r * 0.07, r * 0.62);
    c.lineTo(r * 0.07, r);
    c.lineTo(-r * 0.07, r);
    c.lineTo(-r * 0.07, r * 0.62);
    c.bezierCurveTo(-r * 0.7, r * 0.55, -r * 0.95, -r * 0.35, 0, -r);
  },
  heart(c, r) {
    c.moveTo(0, r * 0.85);
    c.bezierCurveTo(-r * 1.5, -r * 0.2, -r * 0.6, -r * 1.2, 0, -r * 0.35);
    c.bezierCurveTo(r * 0.6, -r * 1.2, r * 1.5, -r * 0.2, 0, r * 0.85);
  },
  eye(c, r) {
    c.moveTo(-r, 0);
    c.quadraticCurveTo(0, -r * 1.05, r, 0);
    c.quadraticCurveTo(0, r * 1.05, -r, 0);
    c.moveTo(r * 0.36, 0);
    c.arc(0, 0, r * 0.36, 0, 7, true);
  },
  flame(c, r) {
    c.moveTo(r * 0.1, -r);
    c.bezierCurveTo(r * 0.2, -r * 0.35, r * 0.85, -r * 0.1, r * 0.65, r * 0.5);
    c.bezierCurveTo(r * 0.45, r * 1.1, -r * 0.5, r * 1.1, -r * 0.65, r * 0.45);
    c.bezierCurveTo(-r * 0.75, r * 0.05, -r * 0.45, -r * 0.15, -r * 0.35, -r * 0.35);
    c.bezierCurveTo(-r * 0.2, -r * 0.1, -r * 0.1, -r * 0.05, -r * 0.05, -r * 0.05);
    c.bezierCurveTo(-r * 0.2, -r * 0.45, -r * 0.05, -r * 0.8, r * 0.1, -r);
  },
  peak(c, r) {
    c.moveTo(-r, r * 0.75);
    c.lineTo(-r * 0.25, -r * 0.8);
    c.lineTo(r * 0.12, -r * 0.05);
    c.lineTo(r * 0.36, -r * 0.4);
    c.lineTo(r, r * 0.75);
  },
  drop(c, r) {
    c.moveTo(0, -r);
    c.bezierCurveTo(r * 0.3, -r * 0.4, r * 0.7, 0, r * 0.62, r * 0.42);
    c.bezierCurveTo(r * 0.5, r * 1.1, -r * 0.5, r * 1.1, -r * 0.62, r * 0.42);
    c.bezierCurveTo(-r * 0.7, 0, -r * 0.3, -r * 0.4, 0, -r);
  },
  key(c, r) {
    c.arc(0, -r * 0.5, r * 0.48, 0, 7);
    c.moveTo(r * 0.2, -r * 0.5);
    c.arc(0, -r * 0.5, r * 0.2, 0, 7, true);
    c.rect(-r * 0.11, -r * 0.1, r * 0.22, r * 1.1);
    c.rect(r * 0.1, r * 0.3, r * 0.3, r * 0.18);
    c.rect(r * 0.1, r * 0.66, r * 0.4, r * 0.18);
  },
  ring(c, r) {
    c.arc(0, 0, r * 0.9, 0, 7);
    c.moveTo(r * 0.56, 0);
    c.arc(0, 0, r * 0.56, 0, 7, true);
  },
  diamond(c, r) {
    c.moveTo(0, -r);
    c.lineTo(r * 0.66, 0);
    c.lineTo(0, r);
    c.lineTo(-r * 0.66, 0);
  },
};

/** A pattern over a rectangle: along the spine from `x`, `w` long. */
const DRAWN = {
  dots(c, x, w, t, k) {
    const n = Math.max(2, Math.round(t / (9 * k)));
    const d = t / n;
    for (let i = 0; i * d < w; i++)
      for (let j = 0; j < n; j++) {
        c.moveTo(x + (i + 0.8) * d, (j + 0.5) * d);
        c.arc(x + (i + 0.5) * d, (j + 0.5) * d, d * 0.3, 0, 7);
      }
  },
  stripes(c, x, w, t, k) {
    for (let i = 0; i < w; i += 9 * k) c.rect(x + i, 0, Math.min(4.5 * k, w - i), t);
  },
  checks(c, x, w, t, k) {
    const n = Math.max(2, Math.round(t / (9 * k)));
    const d = t / n;
    for (let i = 0; i * d < w; i++) for (let j = i % 2; j < n; j += 2) c.rect(x + i * d, j * d, Math.min(d, w - i * d), d);
  },
  waves(c, x, w, t, k) {
    const d = 10 * k;
    const bend = (at, from, to) => c.bezierCurveTo(at + d * 0.7, from + (to - from) * 0.33, at - d * 0.7, from + (to - from) * 0.67, at, to);
    for (let at = x; at < x + w + d; at += d) {
      c.moveTo(at, 0);
      bend(at, 0, t);
      c.lineTo(at + d * 0.42, t);
      // Back up along the same curve.
      c.bezierCurveTo(at - d * 0.28, t * 0.67, at + d * 1.12, t * 0.33, at + d * 0.42, 0);
    }
  },
  chevrons(c, x, w, t, k) {
    const d = 11 * k;
    for (let i = -d; i < w + d; i += d) {
      c.moveTo(x + i, 0);
      c.lineTo(x + i + d * 0.8, t / 2);
      c.lineTo(x + i, t);
      c.lineTo(x + i + d * 0.45, t);
      c.lineTo(x + i + d * 1.25, t / 2);
      c.lineTo(x + i + d * 0.45, 0);
    }
  },
  scales(c, x, w, t, k) {
    const n = Math.max(1, Math.round(t / (15 * k)));
    const d = t / n;
    for (let i = 0; i * d * 0.5 < w + d; i++)
      for (let j = -1; j < n + 1; j++) {
        const [cx, cy] = [x + i * d * 0.5, (j + (i % 2 ? 1 : 0.5)) * d];
        c.moveTo(cx + d * 0.42, cy);
        c.arc(cx, cy, d * 0.42, 0, 7);
        c.moveTo(cx + d * 0.22, cy);
        c.arc(cx, cy, d * 0.22, 0, 7, true);
      }
  },
};

/**
 * One spine, its head at (0, 0). `standing` says that it will be turned upright, so that light and pictures come out right;
 * `k` is how large one unit is; `plain` leaves out what is too small to see.
 */
function spine(ctx, book, look, long, thick, k, standing, plain) {
  const { cloth, ink, second, on, face, style } = look;
  const any = chances(look.seed);
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(0, 0, long, thick, Math.min(2.2 * k, thick / 6));
  ctx.clip();
  ctx.fillStyle = cloth;
  ctx.fillRect(0, 0, long, thick);

  // The parts along the spine: what is at its head and foot, and the room between them for the words.
  let [from, to] = [9 * k, long - 9 * k];
  let words = ink;
  const bar = (x, w, colour) => ((ctx.fillStyle = colour), ctx.fillRect(x, 0, w, thick));
  const picture = (x, r, colour) => {
    ctx.save();
    ctx.translate(x, thick / 2);
    if (standing) ctx.rotate(-Math.PI / 2);
    ctx.beginPath();
    PICTURES[look.emblem](ctx, r);
    ctx.fillStyle = colour;
    ctx.fill();
    ctx.restore();
  };
  if (style === 'plain') {
    for (const x of [7 * k, 10.5 * k, long - 8.4 * k, long - 11.9 * k]) bar(x, 1.4 * k, second);
    [from, to] = [17 * k, long - 17 * k];
  } else if (style === 'bands') {
    for (const at of [0.07, 0.2, 0.8, 0.93]) {
      const x = long * at;
      const lit = ctx.createLinearGradient(x - 3.4 * k, 0, x + 3.4 * k, 0);
      lit.addColorStop(0, 'rgb(255 255 255 / 0.32)');
      lit.addColorStop(0.5, 'rgb(255 255 255 / 0.05)');
      lit.addColorStop(1, 'rgb(0 0 0 / 0.42)');
      bar(x - 3.4 * k, 6.8 * k, lit);
      bar(x - 5.4 * k, 1 * k, second);
      bar(x + 4.4 * k, 1 * k, second);
    }
    if (thick > 20 * k) for (const at of [0.135, 0.865]) picture(long * at, Math.min(thick * 0.26, long * 0.033), second);
    [from, to] = [long * 0.2 + 9 * k, long * 0.8 - 9 * k];
  } else if (style === 'label') {
    const [x, w] = [long * 0.11, long * 0.58];
    bar(x - 3 * k, w + 6 * k, 'rgb(0 0 0 / 0.16)');
    bar(x, w, second);
    for (const at of [x + 2.5 * k, x + w - 3.5 * k]) bar(at, 1 * k, on);
    [from, to] = [x + 7 * k, x + w - 7 * k];
    words = on;
  } else if (style === 'block') {
    const share = 0.2 + any() * 0.16;
    if (any() < 0.5) {
      bar(0, long * share, second);
      from = long * share + 7 * k;
    } else {
      bar(long * (1 - share), long * share, second);
      to = long * (1 - share) - 7 * k;
    }
  } else if (style === 'pattern') {
    const w = long * (0.17 + any() * 0.1);
    ctx.fillStyle = second;
    for (const x of any() < 0.6 ? [0, long - w] : [long - w * 1.5]) {
      const wide = x ? long - x : w;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, 0, wide, thick);
      ctx.clip();
      ctx.beginPath();
      DRAWN[look.pattern](ctx, x, wide, thick, k);
      ctx.fill();
      ctx.restore();
      bar(x ? x - 2 * k : x + wide, 2 * k, second);
      if (x) to = x - 8 * k;
      else from = x + wide + 8 * k;
    }
  } else if (style === 'emblem') {
    const r = Math.min(thick * 0.36, 15 * k);
    picture(long - r - 10 * k, r, second);
    bar(6 * k, 2.4 * k, second);
    [from, to] = [14 * k, long - 2 * r - 17 * k];
  } else {
    const inset = Math.min(4 * k, thick * 0.12);
    ctx.strokeStyle = second;
    ctx.lineWidth = 1.5 * k;
    ctx.strokeRect(inset + 2 * k, inset, long - 2 * inset - 4 * k, thick - 2 * inset);
    [from, to] = [inset + 11 * k, long - inset - 11 * k];
  }

  if (!plain) {
    // The author at the foot, where there is room to read both.
    const room = to - from;
    const outside = style === 'label' || style === 'bands' || style === 'block';
    const inside = thick * (style === 'frame' ? 0.78 : 1);
    const small = Math.min(13.5 * k, thick * 0.5);
    let end = to;
    const author = book.surname;
    if (author && small >= 11 * k) {
      const w = widthOf(author, face) * small * 0.96;
      ctx.fillStyle = ink;
      if (style === 'label') {
        const [x, space] = [long * 0.72, long * 0.28 - 8 * k];
        if (w <= space) write(ctx, author, face, small * 0.96, x + space, thick / 2, 'right');
      } else if (w < room * 0.42 && (!outside || room > 90 * k)) {
        const alone = set(book.title, face, room, inside, k);
        const beside = set(book.title, face, room - w - 12 * k, inside, k);
        if (beside.face === alone.face && beside.size >= Math.min(14 * k, alone.size * 0.72) && beside.lines.join(' ').length >= alone.lines.join(' ').length) {
          write(ctx, author, face, small * 0.96, to, thick / 2, 'right');
          end = to - w - 12 * k;
        }
      }
    }
    const { lines, size, face: letters } = set(book.title, face, end - from, inside, k);
    ctx.fillStyle = words;
    const step = size * (letters === 'gothic' ? 0.98 : 1.02);
    const middle = style === 'label' || style === 'frame' || (style === 'bands' && end === to);
    lines.forEach((line, i) => write(ctx, line, letters, size, middle ? (from + end) / 2 : from, thick / 2 + (i - (lines.length - 1) / 2) * step, middle ? 'center' : 'left'));
  }

  // Round: lit from the top left, dark where it turns away.
  const light = ctx.createLinearGradient(0, standing ? thick : 0, 0, standing ? 0 : thick);
  light.addColorStop(0, 'rgb(0 0 0 / 0.30)');
  light.addColorStop(0.07, 'rgb(255 255 255 / 0.10)');
  light.addColorStop(0.2, 'rgb(255 255 255 / 0.26)');
  light.addColorStop(0.42, 'rgb(255 255 255 / 0)');
  light.addColorStop(0.72, 'rgb(0 0 0 / 0.05)');
  light.addColorStop(1, 'rgb(0 0 0 / 0.42)');
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, long, thick);
  bar(0, 1.4 * k, 'rgb(255 255 255 / 0.34)');
  bar(long - 1.6 * k, 1.6 * k, 'rgb(0 0 0 / 0.3)');
  ctx.restore();
}

/** One book of a board, as `boards` placed it. `base` is where the board's upper side is. */
export function paintBook(ctx, book, item, base, k, plain) {
  ctx.save();
  if (item.lying) {
    ctx.translate(item.x, base - item.y - item.h);
    spine(ctx, book, book.look, item.w, item.h, k, false, plain);
  } else {
    // It stands on its lower left corner, and leans to the left from there.
    ctx.translate(item.x, base);
    if (item.lean) ctx.rotate(-item.lean);
    ctx.translate(item.w, -item.h);
    ctx.rotate(Math.PI / 2);
    // A slip of paper stands out of a book that somebody else has.
    if (book.lent) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(-9 * k, item.w * 0.3, 20 * k, Math.min(item.w * 0.5, 14 * k));
      ctx.fillStyle = '#ff2d87';
      ctx.fillRect(-9 * k, item.w * 0.3, 4 * k, Math.min(item.w * 0.5, 14 * k));
    }
    spine(ctx, book, book.look, item.h, item.w, k, true, plain);
  }
  ctx.restore();
}

/** The dark a book throws on the wall behind it, to its right. */
function shade(ctx, item, base, k) {
  ctx.fillStyle = 'rgb(40 0 8 / 0.28)';
  if (item.lying) ctx.fillRect(item.x + 5 * k, base - item.y - item.h + 4 * k, item.w, item.h - 4 * k);
  else if (item.lean) {
    ctx.save();
    ctx.translate(item.x + 6 * k, base);
    ctx.rotate(-item.lean);
    ctx.fillRect(0, -item.h + 5 * k, item.w, item.h - 5 * k);
    ctx.restore();
  } else ctx.fillRect(item.x + 6 * k, base - item.h + 5 * k, item.w, item.h - 5 * k);
}

/** A board with all that is on it. `books[item.at]` are the books, `skip` one that is not there yet. */
export function paintBoard(ctx, books, items, width, base, k, { skip } = {}) {
  for (const item of items) if (!item.prop && books[item.at].id !== skip) shade(ctx, item, base, k);
  for (const item of items) {
    if (item.prop) paintProp(ctx, item.prop, item.x, base, k);
    else if (books[item.at].id !== skip) paintBook(ctx, books[item.at], item, base, k);
  }
  paintPlank(ctx, 0, base, width, k);
}
export function paintPlank(ctx, x, y, width, k) {
  const h = BOARD * k;
  ctx.fillStyle = '#ff7a63';
  ctx.fillRect(x, y, width, 3 * k);
  ctx.fillStyle = '#f0382b';
  ctx.fillRect(x, y + 3 * k, width, h - 6 * k);
  ctx.fillStyle = '#7a0010';
  ctx.fillRect(x, y + h - 3 * k, width, 3 * k);
}

/** Something to look at beside the books, standing at (x, y) from its lower left. */
export function paintProp(ctx, name, x, y, k) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(k, k);
  const fill = (colour, draw) => {
    ctx.beginPath();
    draw(ctx);
    ctx.fillStyle = colour;
    ctx.fill();
  };
  const box = (colour, ...r) => fill(colour, (c) => c.roundRect(...r));
  const line = (draw) => {
    ctx.beginPath();
    draw(ctx);
    ctx.stroke();
  };
  if (name === 'plant') {
    for (const [a, l, colour] of [[-0.95, 58, '#0b7a45'], [0.95, 56, '#0b7a45'], [-0.5, 78, '#12a45c'], [0.55, 74, '#12a45c'], [0, 92, '#3fd07a'], [-0.24, 66, '#7be495'], [0.28, 60, '#7be495']]) {
      ctx.save();
      ctx.translate(37, -38);
      ctx.rotate(a);
      fill(colour, (c) => (c.moveTo(0, 4), c.quadraticCurveTo(-13, -l * 0.55, 0, -l), c.quadraticCurveTo(13, -l * 0.55, 0, 4)));
      ctx.restore();
    }
    fill('#ffffff', (c) => (c.moveTo(14, -42), c.lineTo(60, -42), c.lineTo(54, 0), c.lineTo(20, 0)));
    fill('#c9d6ff', (c) => (c.moveTo(46, -42), c.lineTo(60, -42), c.lineTo(54, 0), c.lineTo(43, 0)));
    fill('#0a55f5', (c) => (c.moveTo(16, -30), c.lineTo(58, -30), c.lineTo(56.8, -21), c.lineTo(17.2, -21)));
  } else if (name === 'mug') {
    ctx.strokeStyle = '#ffd21a';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(35, -20, 9.5, -1.5, 1.6);
    ctx.stroke();
    box('#ffd21a', 0, -38, 36, 38, [2, 2, 7, 7]);
    box('#f0a400', 27, -38, 9, 38, [0, 2, 7, 0]);
    box('#17121f', 0, -26, 36, 4, 0);
    box('#fff3a0', 4, -36, 4, 28, 2);
  } else if (name === 'globe') {
    box('#17121f', 18, -7, 38, 7, 3);
    box('#17121f', 34, -18, 6, 14, 0);
    ctx.strokeStyle = '#ffd21a';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(37, -48, 33, -0.9, 2.3);
    ctx.stroke();
    fill('#19b6ff', (c) => c.arc(37, -48, 27, 0, 7));
    ctx.save();
    ctx.beginPath();
    ctx.arc(37, -48, 27, 0, 7);
    ctx.clip();
    fill('#a8e10c', (c) => (c.ellipse(26, -58, 13, 9, 0.5, 0, 7), c.ellipse(30, -38, 7, 13, -0.3, 0, 7), c.ellipse(53, -46, 9, 15, 0.3, 0, 7)));
    fill('rgb(0 20 80 / 0.28)', (c) => (c.arc(37, -48, 27, 0, 7), c.moveTo(56, -54), c.arc(29, -54, 27, 0, 7, true)));
    ctx.restore();
  } else if (name === 'cat') {
    ctx.strokeStyle = '#17121f';
    ctx.lineWidth = 9;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(90, -8);
    ctx.quadraticCurveTo(108, -14, 98, -34);
    ctx.stroke();
    fill('#17121f', (c) => (c.moveTo(16, 0), c.quadraticCurveTo(14, -46, 56, -46), c.quadraticCurveTo(98, -44, 96, 0)));
    fill('#17121f', (c) => (c.moveTo(4, -56), c.lineTo(9, -78), c.lineTo(22, -66), c.lineTo(33, -66), c.lineTo(46, -78), c.lineTo(50, -56), c.quadraticCurveTo(50, -34, 27, -34), c.quadraticCurveTo(4, -34, 4, -56)));
    ctx.strokeStyle = '#ffd21a';
    ctx.lineWidth = 2.4;
    for (const cx of [17, 37]) line((c) => c.arc(cx, -54, 5, 0.3, 2.85));
    fill('#ff5fae', (c) => (c.moveTo(24, -47), c.lineTo(30, -47), c.lineTo(27, -43)));
  } else if (name === 'vase') {
    ctx.strokeStyle = '#0b7a45';
    ctx.lineWidth = 3;
    for (const [tx, ty] of [[8, -100], [38, -92], [24, -122]]) line((c) => (c.moveTo(23, -44), c.quadraticCurveTo(23, -74, tx, ty)));
    for (const [tx, ty, colour] of [[8, -100, '#ffd21a'], [38, -92, '#ffffff'], [24, -122, '#ff8ac4']]) {
      fill(colour, (c) => {
        for (let i = 0; i < 6; i++) {
          c.moveTo(tx, ty);
          c.arc(tx + Math.cos(i * 1.047) * 7, ty + Math.sin(i * 1.047) * 7, 5.4, 0, 7);
        }
      });
      fill('#d90f2b', (c) => c.arc(tx, ty, 4, 0, 7));
    }
    fill('#14d3c5', (c) => (c.moveTo(16, -48), c.lineTo(30, -48), c.quadraticCurveTo(28, -36, 40, -24), c.quadraticCurveTo(44, -8, 34, 0), c.lineTo(12, 0), c.quadraticCurveTo(2, -8, 6, -24), c.quadraticCurveTo(18, -36, 16, -48)));
    fill('#00857f', (c) => (c.moveTo(30, -48), c.quadraticCurveTo(28, -36, 40, -24), c.quadraticCurveTo(44, -8, 34, 0), c.lineTo(28, 0), c.quadraticCurveTo(38, -12, 32, -24), c.quadraticCurveTo(24, -36, 26, -48)));
  } else if (name === 'lamp') {
    box('#17121f', 14, -6, 38, 6, 3);
    box('#17121f', 31, -92, 4, 90, 0);
    fill('rgb(255 235 120 / 0.30)', (c) => (c.moveTo(10, -92), c.lineTo(56, -92), c.lineTo(78, 0), c.lineTo(-12, 0)));
    fill('#ffd21a', (c) => (c.moveTo(20, -132), c.lineTo(46, -132), c.lineTo(63, -90), c.lineTo(3, -90)));
    fill('#fff3a0', (c) => (c.moveTo(20, -132), c.lineTo(27, -132), c.lineTo(17, -90), c.lineTo(3, -90)));
  } else {
    // An hourglass.
    box('#ffd21a', 2, -7, 40, 7, 2);
    box('#ffd21a', 2, -78, 40, 7, 2);
    for (const px of [5, 35]) box('#f0a400', px, -72, 4, 66, 0);
    fill('#dff7ff', (c) => (c.moveTo(11, -71), c.lineTo(33, -71), c.quadraticCurveTo(33, -50, 24, -39), c.quadraticCurveTo(33, -28, 33, -7), c.lineTo(11, -7), c.quadraticCurveTo(11, -28, 20, -39), c.quadraticCurveTo(11, -50, 11, -71)));
    fill('#ff4b8b', (c) => (c.moveTo(14, -56), c.lineTo(30, -56), c.quadraticCurveTo(28, -46, 22, -40), c.quadraticCurveTo(16, -46, 14, -56), c.moveTo(12, -7), c.quadraticCurveTo(14, -24, 22, -24), c.quadraticCurveTo(30, -24, 32, -7)));
  }
  ctx.restore();
}

/** A canvas made `width` by `height` in pixels of the page, and its pen. `most` is how fine it is at most. */
export function pen(canvas, width, height, most = 3) {
  const dpr = Math.min(most, devicePixelRatio || 1);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  return ctx;
}
/**
 * One book lying alone across a canvas, as in the pile, by the bed and in its own sheet. With `far`, from 0 to 1, a ribbon in the
 * colour `mark` runs under it as far as the reader is, and hangs down there.
 */
export function paintLying(ctx, book, width, height, k, { x = 0, long = width - 6 * k, far, mark = '#ffd800' } = {}) {
  const foot = far === undefined ? 0 : 9 * k;
  const high = height - foot;
  ctx.fillStyle = 'rgb(40 0 8 / 0.28)';
  ctx.fillRect(x + 5 * k, 4 * k, long, high - 4 * k);
  ctx.save();
  ctx.translate(x, 0);
  spine(ctx, book, book.look, long, high, k, false);
  ctx.restore();
  if (!foot) return;
  ctx.fillStyle = 'rgb(29 2 8 / 0.4)';
  ctx.fillRect(x, high, long, 4 * k);
  const at = x + Math.max(8 * k, long * far);
  ctx.fillStyle = mark;
  ctx.fillRect(x, high, at - x, 4 * k);
  ctx.beginPath();
  ctx.moveTo(at - 8 * k, high);
  ctx.lineTo(at, high);
  ctx.lineTo(at, height);
  ctx.lineTo(at - 4 * k, height - 3 * k);
  ctx.lineTo(at - 8 * k, height);
  ctx.fill();
}
