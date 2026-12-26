// The look: patches of printed cotton, cut with pinking shears and sewn on with a running stitch round each piece, on a
// plain cloth with its squares tacked out. All drawn here with Canvas 2D; there is no picture file.
//
// A patch is drawn a square at a time from small pictures made once per size. Which picture depends on the fabric and on
// which neighbours belong to the same piece: an edge between two squares of one piece has no cut and no stitch. When half
// a piece is cleared, the squares left are cut and stitched afresh by the same rule.
import { SHAPES, SIZE } from './board.js';

/** The eight fabrics: ground, print, thread. Each has a print of its own, so that no two are told apart by colour alone. */
const FABRICS = [
  { ground: '#b23a63', print: '#f3c9d2', thread: '#fff1ec' }, // dots
  { ground: '#dba531', print: '#a86f10', thread: '#5b3a06' }, // gingham
  { ground: '#2c7a80', print: '#8fd0cb', thread: '#eafaf5' }, // pinstripe
  { ground: '#778c3b', print: '#4f6320', thread: '#f8fbe0' }, // zigzag
  { ground: '#93b9d9', print: '#48769f', thread: '#1f3f5c' }, // crosses
  { ground: '#cc6541', print: '#f6c4a4', thread: '#fff0e2' }, // slant
  { ground: '#4a4e94', print: '#b9bdf0', thread: '#f0f0ff' }, // stars
  { ground: '#b79bcb', print: '#6f4b8c', thread: '#40215a' }, // rings
];

export const LOOKS = {
  light: { page: '#efe4e2', mat: '#e5d6d5', cloth: '#fcf8f0', weave: '#8a6f5a', tack: '#a58c86', hem: '#b23a63', ink: '#33202b', mark: '#8e2349', halo: '#fffaf4', dim: 0.34 },
  dark: { page: '#1c151e', mat: '#261d2a', cloth: '#33283a', weave: '#f2dcf0', tack: '#9a86a3', hem: '#d9748f', ink: '#f6eaf0', mark: '#ff9db6', halo: '#1c151e', dim: 0.3 },
};

const [N, E, S, W, NE, SE, SW, NW] = [1, 2, 4, 8, 16, 32, 64, 128];
const AROUND = [
  [-1, 0, N],
  [0, 1, E],
  [1, 0, S],
  [0, -1, W],
  [-1, 1, NE],
  [1, 1, SE],
  [1, -1, SW],
  [-1, -1, NW],
];

/** Which of a square's eight neighbours are of the same piece; `same` says so for a step down and across. */
const joinsOf = (same) => AROUND.reduce((bits, [r, c, side]) => (same(r, c) ? bits | side : bits), 0);

const SHAPE_JOINS = SHAPES.map(({ cells }) => cells.map(([r, c]) => joinsOf((dr, dc) => cells.some(([y, x]) => y === r + dr && x === c + dc))));

/** The outline of one square of a patch: straight where it goes on into its piece, pinked where it was cut. */
function outline(ctx, s, joins) {
  const inset = s * 0.02;
  const deep = s * 0.045;
  const teeth = 6;
  // Each side from its left end to its right, as seen from inside facing it: a point `along` and `in` from that side.
  const sides = [
    [N, W, E, (a, i) => [a, i]],
    [E, N, S, (a, i) => [s - i, a]],
    [S, E, W, (a, i) => [s - a, s - i]],
    [W, S, N, (a, i) => [i, s - a]],
  ];
  ctx.beginPath();
  for (const [side, before, after, at] of sides) {
    const from = joins & before ? 0 : inset;
    const to = joins & after ? s : s - inset;
    if (joins & side) {
      ctx.lineTo(...at(from, 0));
      ctx.lineTo(...at(to, 0));
      continue;
    }
    for (let t = 0; t <= teeth * 2; t++) ctx.lineTo(...at(Math.min(to, Math.max(from, (t / (teeth * 2)) * s)), inset + (t % 2 ? 0 : deep)));
  }
  ctx.closePath();
}

/** Each print repeats within a square, so that it runs on across a piece without a break. */
const PRINTS = [
  function dots(ctx, s) {
    for (const [x, y] of [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75], [0, 0.5], [1, 0.5], [0.5, 0], [0.5, 1]]) {
      ctx.beginPath();
      ctx.arc(x * s, y * s, s * 0.055, 0, 7);
      ctx.fill();
    }
  },
  function gingham(ctx, s) {
    ctx.globalAlpha = 0.42;
    for (const i of [0, 0.5]) {
      ctx.fillRect(i * s, 0, s / 4, s);
      ctx.fillRect(0, i * s, s, s / 4);
    }
  },
  function pinstripe(ctx, s) {
    for (const x of [0.125, 0.375, 0.625, 0.875]) ctx.fillRect((x - 0.02) * s, 0, s * 0.04, s);
  },
  function zigzag(ctx, s) {
    ctx.lineWidth = s * 0.05;
    for (let y = -0.25; y <= 1; y += 0.25) {
      ctx.beginPath();
      for (let i = -1; i <= 9; i++) ctx.lineTo((i / 8) * s, (y + (i % 2 ? 0.125 : 0)) * s);
      ctx.stroke();
    }
  },
  function crosses(ctx, s) {
    for (const [x, y] of [[0.25, 0.25], [0.75, 0.25], [0.5, 0.5], [0.25, 0.75], [0.75, 0.75], [0, 0.5], [1, 0.5], [0.5, 0], [0.5, 1]]) {
      ctx.fillRect((x - 0.07) * s, (y - 0.018) * s, s * 0.14, s * 0.036);
      ctx.fillRect((x - 0.018) * s, (y - 0.07) * s, s * 0.036, s * 0.14);
    }
  },
  function slant(ctx, s) {
    ctx.lineWidth = s * 0.075;
    for (let i = -1; i <= 1.01; i += 1 / 3) {
      ctx.beginPath();
      ctx.moveTo((i - 0.1) * s, 1.1 * s);
      ctx.lineTo((i + 1.1) * s, -0.1 * s);
      ctx.stroke();
    }
  },
  function stars(ctx, s) {
    ctx.lineWidth = s * 0.032;
    ctx.beginPath();
    for (const [x, y] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]])
      for (const [dx, dy] of [[0.2, 0], [0, 0.2], [0.11, 0.11], [0.11, -0.11]]) {
        ctx.moveTo((x - dx) * s, (y - dy) * s);
        ctx.lineTo((x + dx) * s, (y + dy) * s);
      }
    ctx.stroke();
  },
  function rings(ctx, s) {
    ctx.lineWidth = s * 0.04;
    for (const [x, y] of [[0.5, 0.5], [0, 0], [1, 0], [0, 1], [1, 1]]) {
      ctx.beginPath();
      ctx.arc(x * s, y * s, s * 0.2, 0, 7);
      ctx.stroke();
    }
  },
];

/** The running stitch just inside the cut edges, turning with the piece. Its dashes fall in the same place in every square. */
function stitch(ctx, s, joins) {
  const inset = s * 0.16;
  const step = s / 4;
  ctx.setLineDash([step * 0.6, step * 0.4]);
  const draw = (from, ...points) => {
    ctx.lineDashOffset = from - step * 0.2;
    ctx.beginPath();
    for (const [x, y] of points) ctx.lineTo(x, y);
    ctx.stroke();
  };
  // [this side, the sides at its two ends, the line given where it starts and stops]
  const sides = [
    [N, W, E, (a, b) => [[a, inset], [b, inset]]],
    [S, W, E, (a, b) => [[a, s - inset], [b, s - inset]]],
    [W, N, S, (a, b) => [[inset, a], [inset, b]]],
    [E, N, S, (a, b) => [[s - inset, a], [s - inset, b]]],
  ];
  for (const [side, first, last, line] of sides) {
    if (joins & side) continue;
    // Where the piece goes on, the line runs to the edge and the next square takes it up.
    const a = joins & first ? 0 : inset;
    draw(a, ...line(a, joins & last ? s : s - inset));
  }
  // An inner corner: the square it is cut out beside carries the thread round it.
  const corners = [
    [N | W, NW, (x) => x, (y) => y],
    [N | E, NE, (x) => s - x, (y) => y],
    [S | W, SW, (x) => x, (y) => s - y],
    [S | E, SE, (x) => s - x, (y) => s - y],
  ];
  for (const [both, corner, x, y] of corners)
    if ((joins & both) === both && !(joins & corner)) draw(0, [x(0), y(inset)], [x(inset), y(inset)], [x(inset), y(0)]);
  ctx.setLineDash([]);
}

/** The pictures of patches for squares of `size` CSS pixels at `scale` pixels each. */
export function makePatches(size, scale) {
  const pictures = new Map();
  /** Whole shapes, by number. */
  const wholes = new Map();
  /** Room round a square for its shadow. */
  const room = 3;

  function picture(fabric, joins) {
    const key = fabric * 256 + joins;
    let made = pictures.get(key);
    if (made) return made;
    made = document.createElement('canvas');
    made.width = made.height = Math.round((size + room * 2) * scale);
    const ctx = made.getContext('2d');
    ctx.scale(scale, scale);
    ctx.translate(room, room);
    const { ground, print, thread } = FABRICS[fabric];
    // Its shadow on the cloth, down and a little right.
    ctx.save();
    ctx.translate(joins & E ? 0 : 0.6, 1.6);
    outline(ctx, size, joins);
    ctx.fillStyle = 'rgb(30 12 24 / 0.32)';
    ctx.fill();
    ctx.restore();

    outline(ctx, size, joins);
    ctx.fillStyle = ground;
    ctx.fill();
    ctx.save();
    ctx.clip();
    ctx.fillStyle = ctx.strokeStyle = print;
    ctx.globalAlpha = 0.6;
    PRINTS[fabric](ctx, size);
    // Light from the top left: a pale top edge and a dark lower one, only where the cloth was cut.
    ctx.globalAlpha = 0.28;
    ctx.fillStyle = '#fff';
    if (!(joins & N)) ctx.fillRect(0, 0, size, size * 0.075);
    ctx.fillStyle = '#1e0c18';
    if (!(joins & S)) ctx.fillRect(0, size * 0.93, size, size * 0.07);
    ctx.restore();

    // The thread, on a line of the plain ground so that it reads over the print.
    ctx.lineCap = 'round';
    ctx.globalAlpha = 0.75;
    ctx.strokeStyle = ground;
    ctx.lineWidth = Math.max(2.5, size * 0.13);
    stitch(ctx, size, joins);
    ctx.globalAlpha = 1;
    ctx.strokeStyle = thread;
    ctx.lineWidth = Math.max(1.2, size * 0.052);
    stitch(ctx, size, joins);
    pictures.set(key, made);
    return made;
  }

  const square = (ctx, fabric, joins, x, y, at) => {
    const out = room * (at / size);
    ctx.drawImage(picture(fabric, joins), x - out, y - out, at + out * 2, at + out * 2);
  };

  const shapeAt = (ctx, shape, x, y, at) => {
    const { cells, fabric } = SHAPES[shape];
    cells.forEach(([r, c], i) => square(ctx, fabric, SHAPE_JOINS[shape][i], x + c * at, y + r * at, at));
  };

  return {
    square,
    /** A whole shape with its top left at x, y and squares of `at` pixels. */
    shape(ctx, shape, x, y, at = size) {
      if (at !== size) return shapeAt(ctx, shape, x, y, at);
      // At its own size it is one picture, so that seen through it shows no seams.
      let whole = wholes.get(shape);
      if (!whole) {
        const { width, height } = SHAPES[shape];
        whole = document.createElement('canvas');
        whole.width = Math.round((width * size + room * 2) * scale);
        whole.height = Math.round((height * size + room * 2) * scale);
        const inside = whole.getContext('2d');
        inside.scale(scale, scale);
        shapeAt(inside, shape, room, room, size);
        wholes.set(shape, whole);
      }
      ctx.drawImage(whole, x - room, y - room, whole.width / scale, whole.height / scale);
    },
    /** Every square of a cloth, its top left at x, y. */
    cloth(ctx, cells, x, y) {
      cells.forEach((value, i) => value && square(ctx, value % 8, joinsAt(cells, i), x + (i % SIZE) * size, y + Math.floor(i / SIZE) * size, size));
    },
  };
}

/** A square's joins on a cloth: neighbours with the same number are of the same piece. */
export const joinsAt = (cells, i) => {
  const row = Math.floor(i / SIZE);
  const col = i % SIZE;
  return joinsOf((r, c) => {
    const y = row + r;
    const x = col + c;
    return y >= 0 && y < SIZE && x >= 0 && x < SIZE && cells[y * SIZE + x] === cells[i];
  });
};

/** A fabric's colours, for the snips of thread that fly off it. */
export const threadsOf = (value) => [FABRICS[value % 8].ground, FABRICS[value % 8].print];

/** The bare cloth: a woven ground, a stitched hem, and the squares tacked out in long loose stitches. */
export function drawGround(ctx, look, { left, top, cell, hem }) {
  const side = cell * SIZE;
  const [x, y, w] = [left - hem, top - hem, side + hem * 2];
  ctx.fillStyle = 'rgb(30 12 24 / 0.16)';
  ctx.beginPath();
  ctx.roundRect(x, y + 3, w, w, hem);
  ctx.fill();
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, w, hem);
  ctx.fillStyle = look.cloth;
  ctx.fill();
  ctx.clip();
  // The weave: threads across and down, each a little lighter or darker than the last.
  ctx.fillStyle = look.weave;
  for (let i = 0; i < w; i += 2) {
    ctx.globalAlpha = 0.03 + 0.045 * (((i * 7919) % 97) / 97);
    ctx.fillRect(x + i, y, 1, w);
    ctx.globalAlpha = 0.03 + 0.045 * (((i * 6271) % 89) / 89);
    ctx.fillRect(x, y + i, w, 1);
  }
  ctx.restore();

  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = look.tack;
  ctx.globalAlpha = 0.62;
  ctx.lineWidth = 1;
  // Three stitches a square, and none on the crossings.
  const step = cell / 3;
  ctx.setLineDash([step * 0.5, step * 0.5]);
  ctx.lineDashOffset = -step * 0.25;
  ctx.beginPath();
  for (let i = 1; i < SIZE; i++) {
    ctx.moveTo(left + i * cell, top);
    ctx.lineTo(left + i * cell, top + side);
    ctx.moveTo(left, top + i * cell);
    ctx.lineTo(left + side, top + i * cell);
  }
  ctx.stroke();
  ctx.restore();
  drawHem(ctx, look, { left, top, cell, hem }, 0, 0.8, 1.6);
}

/** The scrap the hand lies on. */
export function drawMat(ctx, look, { slots, hem }) {
  const [first, , last] = slots;
  ctx.fillStyle = look.mat;
  ctx.beginPath();
  ctx.roundRect(first.x - hem, first.y, last.x + last.w - first.x + hem * 2, last.y + last.h - first.y, 18);
  ctx.fill();
}

/** The hem's running stitch, moved along by `shift` pixels. */
export function drawHem(ctx, look, { left, top, cell, hem }, shift, alpha, width) {
  const out = hem / 2;
  const side = cell * SIZE + out * 2;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.strokeStyle = look.hem;
  ctx.globalAlpha = alpha;
  ctx.lineWidth = width;
  ctx.setLineDash([6, 5]);
  ctx.lineDashOffset = -shift;
  ctx.beginPath();
  ctx.roundRect(left - out, top - out, side, side, hem * 0.7);
  ctx.stroke();
  ctx.restore();
}
