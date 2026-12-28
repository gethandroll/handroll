// The two gardens, made anew from a seed: a grid of cells, each of one material, and where the six pots stand. Knows
// nothing of the screen. Both sides get the same kind of garden with the same things in it, laid out differently, and a
// pair that would favour one side is thrown away and made again.

/** The world in its own units, y downward. A cell is 2 by 2. */
export const W = 520;
export const H = 760;
export const CELL = 2;
export const GW = W / CELL;
export const GH = H / CELL;
export const MID = W / 2;
/** A pot is a circle to the physics, this far from its middle to its foot. */
export const POT_R = 16;

export const AIR = 0;
export const SOIL = 1;
export const GRASS = 2;
export const BRICK = 3;
export const WOOD = 4;
export const LEAF = 5;
/** The bottom, which nothing breaks and everything hangs together from. */
export const BED = 6;

/** The next number in [0, 1) from a holder of `rng`, a whole number that is all there is to its state. */
export function random(holder) {
  holder.rng = (holder.rng + 0x6d2b79f5) | 0;
  let t = holder.rng;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
const between = (holder, a, b) => a + (b - a) * random(holder);
export const pick = (holder, list) => list[Math.floor(random(holder) * list.length)];

const WALL = 13; // half the wall's width
const LOW = 118; // from the bottom of the world to height 0

// A garden's shape as heights at places from the fence (0) to the wall (1). Flat pieces come from two places of one height.
const SHAPES = {
  steps: [[0, 270], [0.26, 270], [0.36, 180], [0.6, 180], [0.7, 90], [1, 90]],
  mound: [[0, 90], [0.16, 100], [0.36, 240], [0.62, 240], [0.8, 110], [1, 80]],
  hollow: [[0, 260], [0.22, 250], [0.42, 70], [0.62, 70], [0.78, 190], [1, 190]],
  bank: [[0, 60], [0.26, 60], [0.38, 150], [0.62, 150], [0.72, 240], [1, 230]],
  towers: [[0, 90], [0.09, 90], [0.13, 280], [0.32, 280], [0.38, 90], [0.52, 90], [0.57, 210], [0.78, 210], [0.84, 80], [1, 80]],
  plain: [[0, 150], [0.3, 170], [0.55, 140], [0.8, 165], [1, 150]],
};
export const KINDS = Object.keys(SHAPES);

const smooth = (t) => t * t * (3 - 2 * t);

/** One garden's ground: the height at each of its columns from the fence to the wall. */
function ground(holder, kind) {
  const points = SHAPES[kind].map(([at, high], i, all) => [
    i === 0 || i === all.length - 1 ? at : at + between(holder, -0.03, 0.03),
    Math.max(40, high + between(holder, -26, 26)),
  ]);
  // Neighbours of one height stay level, so there is somewhere to stand.
  SHAPES[kind].forEach(([, high], i, all) => { if (i && all[i - 1][1] === high) points[i][1] = points[i - 1][1]; });
  const width = MID - WALL;
  const wave = between(holder, 0, 6);
  return Array.from({ length: width / 1 }, (_, x) => {
    const at = x / width;
    let i = 1;
    while (i < points.length - 1 && points[i][0] < at) i++;
    const [[a, from], [b, to]] = [points[i - 1], points[i]];
    const part = Math.max(0, Math.min(1, (at - a) / (b - a || 1)));
    return from + (to - from) * smooth(part) + Math.sin(x / 23 + wave) * 2.5;
  });
}

/** Makes one side: writes its cells and gives where its pots stand. `side` 0 is the left one. */
function side(holder, grid, which, kind, things) {
  const heights = ground(holder, kind);
  const width = heights.length;
  const col = (x) => (which ? W - 1 - x : x);
  const put = (x, y, what, over = true) => {
    const cx = Math.floor(col(x) / CELL);
    const cy = Math.floor(y / CELL);
    if (cx < 0 || cx >= GW || cy < 0 || cy >= GH) return;
    if (over || !grid[cy * GW + cx]) grid[cy * GW + cx] = what;
  };
  const box = (x0, y0, x1, y1, what, over) => {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) put(x, y, what, over);
  };
  const top = (x) => H - LOW - heights[Math.max(0, Math.min(width - 1, Math.round(x)))];

  for (let x = 0; x < width; x++) for (let y = Math.floor(top(x)); y < H; y++) put(x, y, y < top(x) + 9 ? GRASS : SOIL);

  // Three places to stand, one in each third, with room to the wall.
  const stands = [0.17, 0.49, 0.8].map((at) => Math.round((at + between(holder, -0.06, 0.06)) * width));
  const high = stands.map((x) => Math.min(top(x - 10), top(x), top(x + 10)));

  for (const [thing, slot] of things) {
    const x = stands[slot];
    if (thing === 'bench') {
      // A deck on two posts, with the pot on it: shoot a post away and it all comes down.
      const deck = high[slot] - Math.round(between(holder, 58, 84));
      for (const post of [x - 26, x + 20]) box(post, deck, post + 6, Math.ceil(top(post + 3)) + 8, WOOD, false);
      box(x - 36, deck, x + 36, deck + 8, WOOD);
      high[slot] = deck;
    } else if (thing === 'cellar') {
      // A hollow under the pot, so the floor above it is thin.
      const deep = high[slot] + 52;
      for (let dy = -20; dy <= 20; dy++) for (let dx = -40; dx <= 40; dx++) if ((dx / 40) ** 2 + (dy / 20) ** 2 < 1) put(x + dx, deep + dy, AIR);
    } else if (thing === 'bed') {
      // A raised bed: soil held up between two low brick walls.
      const lip = high[slot] - 34;
      box(x - 32, lip, x - 24, Math.ceil(top(x - 28)) + 6, BRICK);
      box(x + 24, lip, x + 32, Math.ceil(top(x + 28)) + 6, BRICK);
      box(x - 24, lip + 4, x + 24, high[slot] + 12, SOIL, true);
      box(x - 24, lip + 4, x + 24, lip + 12, GRASS);
      high[slot] = lip + 4;
    }
  }
  return stands.map((x, i) => ({ x: col(x), y: high[i] - POT_R - 1 }));
}

const THINGS = ['bench', 'cellar', 'bed'];
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;

/** Two gardens and a wall: `{ grid, stands: [left, right], kind, wall }`. */
export function makeGardens(seed) {
  const holder = { rng: seed | 0 };
  const kind = pick(holder, KINDS);
  const slots = [0, 1, 2];
  const things = [pick(holder, THINGS), pick(holder, THINGS)].map((thing) => [thing, slots.splice(Math.floor(random(holder) * slots.length), 1)[0]]);
  for (;;) {
    const grid = new Uint8Array(GW * GH);
    const stands = [side(holder, grid, 0, kind, things), side(holder, grid, 1, kind, things)];
    const [left, right] = stands;
    // Alike in how high they stand, how far from the wall, and how spread out: neither is easier to hit.
    const far = (pots) => mean(pots.map((p) => Math.abs(p.x - MID)));
    if (Math.abs(mean(left.map((p) => p.y)) - mean(right.map((p) => p.y))) > 14 || Math.abs(far(left) - far(right)) > 8) continue;
    if (left.some((p, i) => Math.abs(p.y - right[i].y) > 40)) continue;

    const foot = (x) => { let y = 0; while (y < GH && !grid[y * GW + Math.floor(x / CELL)]) y++; return y * CELL; };
    const wall = Math.max(170, Math.min(foot(MID - WALL - 4), foot(MID + WALL + 3)) - Math.round(between(holder, 95, 165)));
    for (let y = Math.floor(wall / CELL); y < GH; y++) for (let x = Math.floor((MID - WALL) / CELL); x < (MID + WALL) / CELL; x++) grid[y * GW + x] = BRICK;
    grid.fill(BED, (GH - 6) * GW);
    return { grid, stands, kind, wall };
  }
}
