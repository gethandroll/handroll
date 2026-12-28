// Daily Links core: the day's nine holes, and playing them. No page, no clock, no randomness of its own: whatever
// else it needs is passed in, so every device that reads the same date plays the same course.
//
// Space. The floor is the x-z plane in metres, y is up. A heading or `turn` is an angle in that plane: 0 points along +x
// and a quarter turn (Math.PI / 2) points along +z. A turn of t is the rotation of -t about y (what `q` in `state()` holds).
//
// A hole is the record kind `hole` of app.json, plus `floor` on the holes made here: rectangles `[x0, z0, x1, z1]` that
// cover the felt, for a screen to paint. The physics does not read it.
//   walls  each a flat list `[x0, z0, x1, z1, ...]` of two or more points, a polyline wall.
//   tee, cup  `[x, z]`.
//   parts  `ramp`, `windmill`, `gate` and `bumper`. `x`, `z` is the middle, `turn` the heading, `size` the width in
//          metres, `speed` radians a second. `shapeOf(part)` gives what a screen needs to draw one.

import { LAYOUTS, UNIT } from './layouts.js';

const DT = 1 / 60;
const GRAVITY = 9.81;
/** The ball's radius and the cup's, in metres: a screen draws them at these sizes, so the ball it shows is the ball that drops. */
export const BALL_R = 0.25;
export const CUP_R = 0.4;
/**
 * The cup as the felt and the physics both have it, a real opening the ball falls into: from where the felt starts to fall
 * toward it, down its worn lip to the edge of the opening, down its wall and across its floor to the middle. Each point is
 * [radius, height] in metres; the cup is this outline turned round its middle in CUP_SIDES flat sides. The lip is a little
 * wider than the ball and steep enough that a ball on it rolls in, so no ball rests with its body over the opening: even one
 * balanced on the lip's outer edge is clear of it. The cup is as deep as the ball, so a ball in it is below its edge.
 */
export const CUP = [
  [CUP_R + 1.2 * BALL_R, 0],
  [CUP_R, -0.12],
  [CUP_R, -0.12 - 2 * BALL_R],
  [0, -0.12 - 2 * BALL_R],
];
export const CUP_SIDES = 32;
const MAX_SPEED = 15; // m/s of a shot at full power
// The felt slows a ball in two ways: a drag that grows with speed, and a pull of the same size at any speed that stops a
// slow ball in a moment, where drag alone would let it creep for seconds.
const DRAG = 0.25;
const FELT_PULL = 1; // m/s each second
/** The thickness of a wall, in metres: a screen draws it this thick, so the ball comes off the wall it shows. */
export const WALL_T = 0.2;
const WALL_HALF = WALL_T / 2;
/** How high a wall stands, in metres: a screen draws it this high, so the ball never bounces off a wall above the one it shows. */
export const WALL_HEIGHT = 1.2;
// A ball is at rest once its speed and its rolling spin together stay under REST_SPEED for REST_STEPS steps: a rolling ball
// is under it at about 0.1 m/s, where the felt stops it within a few centimetres anyway. Long enough that a ball at the top of
// its climb up a ramp, still for a moment before it rolls back, is not taken to be at rest; short enough that the player can
// putt again as soon as the ball looks still. Spin about the upright is not counted: it turns the ball on the spot and moves
// it nowhere, and after a glancing blow off a wall it would otherwise hold the ball "moving" for seconds after it stopped.
const REST_SPEED = 0.14;
const REST_STEPS = 10;
const OUT_MARGIN = 0.2;
const CELL = 3; // the lane width of the holes made here

const GROUND = { friction: 0.6, restitution: 0 };
// A rail and a peg have no grip: a hard shot's topspin, rubbing on a rail it hits, would climb it and lift the ball over.
const WALL = { friction: 0, restitution: 0.8 };
const BUMPER = { friction: 0, restitution: 0.95 };

const DEFAULT_SIZE = { ramp: CELL, windmill: 2, gate: CELL, bumper: 0.9 };
const DEFAULT_SPEED = { ramp: 0, windmill: 1.2, gate: 1.6, bumper: 0 };

/** What a part looks like, in metres, with its defaults filled in: a screen draws from this and the ball hits the same. */
export function shapeOf(part) {
  const size = part.size > 0 ? part.size : DEFAULT_SIZE[part.type];
  const base = { type: part.type, x: part.x, z: part.z, turn: part.turn ?? 0, size, speed: part.speed ?? DEFAULT_SPEED[part.type] };
  switch (part.type) {
    // A hump over the whole width: it climbs along its heading to a flat top, then comes down. `rise` is the height of the top:
    // low enough that a full shot that runs over it is not thrown above the rails, and lands inside the hole.
    case 'ramp':
      return { ...base, length: size, rise: size * 0.1, top: size / 3 };
    // Four sails and a hub turning about the middle; `size` is the diameter of the sails.
    case 'windmill':
      return { ...base, radius: size / 2, sail: 0.18, hub: 0.2, height: 0.6 };
    // A bar across the lane that slides from side to side by `size * 0.25` each way: `span` long, along the heading.
    case 'gate':
      return { ...base, span: size * 0.64, travel: size * 0.25, thick: 0.24, height: 0.7 };
    default:
      return { ...base, radius: size / 2, height: 0.6 };
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// The course

function hash(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

function random(seed) {
  let s = seed | 0;
  const float = () => {
    s = (s + 0x9e3779b9) | 0;
    let z = Math.imul(s ^ (s >>> 16), 0x85ebca6b);
    z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35);
    return ((z ^ (z >>> 16)) >>> 0) / 4294967296;
  };
  const int = (a, b) => a + Math.floor(float() * (b - a + 1));
  return { int, pick: (list) => list[int(0, list.length - 1)] };
}

const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];
const QUARTER = Math.PI / 2;

/** The cells of a lane that starts at (0, 0) and runs `n` cells in direction `d` for each `[d, n]`; each knows where it leads. */
function lane(legs) {
  const cells = [{ i: 0, j: 0, out: null }];
  for (const [d, n] of legs) {
    for (let k = 0; k < n; k++) {
      const last = cells[cells.length - 1];
      last.out = d;
      cells.push({ i: last.i + DIRS[d][0], j: last.j + DIRS[d][1], out: null });
    }
  }
  return cells;
}

/** A hole's plan from its lane: the part of a cell is placed by the cell's number along the lane. */
function onLane(cells, parts) {
  return parts.map(([k, type, extra]) => {
    const cell = cells[k];
    return { type, u: cell.i + 0.5, v: cell.j + 0.5, turn: cell.out * QUARTER, ...extra };
  });
}

const left = (d) => (d + 1) % 4;
const right = (d) => (d + 3) % 4;

const TITLES = [
  ['Straight and Narrow', 'First Tee', 'Down the Middle', 'The Runway', 'Easy Does It'],
  ['Round the Corner', 'Elbow Room', 'Right Angle', 'The Dogleg', 'Hard Turn'],
  ['The S Bend', 'Zigzag', 'Switchback', 'Twist and Shout', 'The Chicane'],
  ['Over the Hump', 'Speed Bump', 'The Hill', 'Uphill Battle', 'Rolling Rise'],
  ['Hill and Corner', 'Two Humps', 'Up and Around', 'The Camel', 'Rise and Turn'],
  ['The Windmill', 'Sails and Gales', 'Mill Race', 'Spin Cycle', 'Wind Up'],
  ['The Gatekeeper', 'Open Sesame', 'Swing Doors', 'Shut and Open', 'Sliding Doors'],
  ['Pinball', 'Bumper Cars', 'The Pegs', 'Ricochet', 'Pachinko'],
  ['The Gauntlet', 'Grand Finale', 'The Long Haul', 'Last Orders', 'All the Trimmings'],
];

/**
 * The first date whose holes 1 to 5 come from layouts.js. A date before it keeps the course it always had, so a round left half
 * way and the scores already on a board stay true. Once it is past, no page asks for an earlier course but for its par,
 * which is the same on every date: the first five recipes and their titles can then go.
 */
export const LAYOUTS_FROM = '2027-01-18';

// Each recipe makes the plan of one hole from its own random stream. Lengths are in cells, positions in cells too.
// No lane runs beside itself, which would leave a gap in the wall between its two parts.
const RECIPES = [
  // 1. Straight: one lane, nothing in it.
  (r) => {
    const cells = lane([[0, r.int(4, 5)]]);
    return { par: 2, cells, parts: [] };
  },
  // 2. One bend, to the left or the right.
  (r) => {
    const cells = lane([
      [0, r.int(2, 3)],
      [r.pick([left(0), right(0)]), r.int(2, 3)],
    ]);
    return { par: 3, cells, parts: [] };
  },
  // 3. Two bends, back to the first heading.
  (r) => {
    const t = r.pick([left(0), right(0)]);
    const cells = lane([
      [0, r.int(2, 3)],
      [t, 2],
      [0, r.int(2, 3)],
    ]);
    return { par: 3, cells, parts: [] };
  },
  // 4. A ramp across a straight lane.
  (r) => {
    const cells = lane([[0, 5]]);
    return { par: 2, cells, parts: onLane(cells, [[r.int(2, 3), 'ramp']]) };
  },
  // 5. A ramp before the bend and another after it.
  (r) => {
    const cells = lane([
      [0, 3],
      [r.pick([left(0), right(0)]), 3],
    ]);
    return { par: 3, cells, parts: onLane(cells, [[1, 'ramp'], [5, 'ramp']]) };
  },
  // 6. A windmill after a bend.
  (r) => {
    const cells = lane([
      [0, 2],
      [r.pick([left(0), right(0)]), 4],
    ]);
    const speed = r.pick([-1, 1]) * (0.8 + r.int(0, 3) * 0.1);
    return { par: 4, cells, parts: onLane(cells, [[4, 'windmill', { speed, turn: r.int(0, 3) * 0.4 }]]) };
  },
  // 7. Two gates that slide at different rates, one on each side of a bend.
  (r) => {
    const cells = lane([
      [0, 3],
      [r.pick([left(0), right(0)]), 3],
    ]);
    const a = 1.1 + r.int(0, 3) * 0.1;
    const b = 1.5 + r.int(0, 3) * 0.1;
    return {
      par: 3,
      cells,
      parts: onLane(cells, [
        [1, 'gate', { speed: r.pick([-1, 1]) * a }],
        [5, 'gate', { speed: r.pick([-1, 1]) * b }],
      ]),
    };
  },
  // 8. A room two lanes wide with pegs in it.
  (r) => {
    const cells = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) cells.push({ i, j });
    const lowTee = r.int(0, 1);
    const tee = [0.5, lowTee + 0.5];
    const cup = [3.5, 1.5 - lowTee];
    const pegs = [];
    for (let tries = 0; pegs.length < 5 && tries < 200; tries++) {
      const u = 1 + r.int(0, 8) * 0.25;
      const v = 0.4 + r.int(0, 4) * 0.3;
      const far = (p, q, gap) => Math.hypot((p[0] - q[0]) * CELL, (p[1] - q[1]) * CELL) >= gap;
      if (far([u, v], tee, 2.2) && far([u, v], cup, 2.2) && pegs.every((q) => far([u, v], q, 2.1))) pegs.push([u, v]);
    }
    return { par: 3, cells, tee, cup, parts: pegs.map(([u, v]) => ({ type: 'bumper', u, v, size: 0.9 })) };
  },
  // 9. All of it: a ramp, a windmill and a gate along two bends, in an S or a U.
  (r) => {
    const t = r.pick([left(0), right(0)]);
    const cells = lane([
      [0, 3],
      [t, 3],
      [r.pick([left(t), right(t)]), 3],
    ]);
    return {
      par: 5,
      cells,
      parts: onLane(cells, [
        [1, 'ramp'],
        [4, 'windmill', { speed: r.pick([-1, 1]) * (0.8 + r.int(0, 3) * 0.1), turn: r.int(0, 3) * 0.4 }],
        [8, 'gate', { speed: r.pick([-1, 1]) * (1.2 + r.int(0, 3) * 0.1) }],
      ]),
    };
  },
];

// The layouts of a hole are dealt like cards, so that none comes back soon: every date takes the next one, in an order that
// changes a little each time through, and every other time through they are mirrored. DEALT neighbours swap places.
const DEALT = 2;
const dayNumber = (date) => {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 864e5);
};

/** The layout of hole `k` on a date from LAYOUTS_FROM on. */
function layoutOn(date, k) {
  const deck = LAYOUTS[k];
  const day = dayNumber(date) - dayNumber(LAYOUTS_FROM);
  const time = Math.floor(day / deck.length);
  const place = day % deck.length;
  const first = place - (place % DEALT);
  const hand = deck.slice(first, first + DEALT);
  const swap = random(hash(`${time}#${first}#${k}`)).int(0, hand.length - 1);
  const [title, rows] = hand[(place - first + swap) % hand.length];
  return { title, plan: { par: LAYOUT_PARS[k], ...readLayout(rows, time % 2 === 1) } };
}
const LAYOUT_PARS = [2, 3, 3, 2, 3]; // those of the recipes they follow

const MARKS = { '=': ['ramp', 2, 0], '-': ['ramp', 1, 0], H: ['ramp', 2, QUARTER], '|': ['ramp', 1, QUARTER], o: ['bumper', 1] };

/** The plan drawn by the `rows` of a layout (layouts.js), upside down when `mirrored`. A cell cut by a wall has the `cut` side that is no felt. */
function readLayout(rows, mirrored) {
  const at = (i, j) => rows[j]?.[i] ?? ' ';
  const felt = (i, j) => !' #/\\'.includes(at(i, j));
  const flip = mirrored ? -1 : 1;
  const V = (v) => (mirrored ? rows.length - v : v);
  const plan = { unit: UNIT, cells: [], parts: [] };
  rows.forEach((row, j) =>
    [...row].forEach((mark, i) => {
      if (mark === ' ' || mark === '#') return;
      const cell = { i, j: mirrored ? rows.length - 1 - j : j };
      plan.cells.push(cell);
      if (mark === '/' || mark === '\\') {
        const down = mark === '/' ? 1 : -1; // from the left side of the cell to the felt below or above it
        const right = felt(i + 1, j) + felt(i, j + down);
        const left = felt(i - 1, j) + felt(i, j - down);
        const x = right > left ? -1 : 1;
        cell.cut = [x, x * down * flip];
      } else if (mark === 't' || mark === 'T') plan.tee = mark === 't' ? [i + 0.5, V(j + 0.5)] : [i + 1, V(j + 1)];
      else if (mark === 'c' || mark === 'C') plan.cup = mark === 'c' ? [i + 0.5, V(j + 0.5)] : [i + 1, V(j + 1)];
      else if (MARKS[mark]) {
        const [type, wide, turn] = MARKS[mark];
        plan.parts.push({ type, u: i + wide / 2, v: V(j + wide / 2), size: type === 'ramp' ? wide * UNIT : undefined, turn });
      }
    }),
  );
  return plan;
}

/** The walls, the felt and the positions of a plan, in metres and centred on the origin. */
function assemble(plan, title) {
  const { cells, unit = CELL } = plan;
  const has = new Map(cells.map((c) => [`${c.i},${c.j}`, c]));
  // Whether a cell has felt along its side toward (dx, dz).
  const open = (c, dx, dz) => Boolean(c) && !(c.cut && (c.cut[0] === dx || c.cut[1] === dz));
  const is = (i, j, dx, dz) => open(has.get(`${i},${j}`), dx, dz);
  const iMin = Math.min(...cells.map((c) => c.i));
  const iMax = Math.max(...cells.map((c) => c.i));
  const jMin = Math.min(...cells.map((c) => c.j));
  const jMax = Math.max(...cells.map((c) => c.j));
  const ox = ((iMin + iMax + 1) * unit) / 2;
  const oz = ((jMin + jMax + 1) * unit) / 2;
  const X = (u) => u * unit - ox;
  const Z = (v) => v * unit - oz;

  // Every edge of a cell with no felt beyond it is wall, and so is its cut. Edges on one line that touch are one wall.
  const along = new Map(); // the axis and its line -> where each edge starts, in cells
  const edge = (axis, line, from) => {
    const k = `${axis}${line}`;
    if (!along.has(k)) along.set(k, []);
    along.get(k).push(from);
  };
  for (const cell of cells) {
    const { i, j, cut } = cell;
    if (open(cell, 0, -1) && !is(i, j - 1, 0, 1)) edge('h', j, i);
    if (open(cell, 0, 1) && !is(i, j + 1, 0, -1)) edge('h', j + 1, i);
    if (open(cell, -1, 0) && !is(i - 1, j, 1, 0)) edge('v', i, j);
    if (open(cell, 1, 0) && !is(i + 1, j, -1, 0)) edge('v', i + 1, j);
    if (cut) edge(...(cut[0] === cut[1] ? ['/', i + j + 1, i] : ['\\', j - i, i]));
  }
  const ends = {
    h: (line, u) => [X(u), Z(line)],
    v: (line, v) => [X(line), Z(v)],
    '/': (line, u) => [X(u), Z(line - u)],
    '\\': (line, u) => [X(u), Z(line + u)],
  };
  const walls = [];
  for (const [k, starts] of along) {
    const line = Number(k.slice(1));
    starts.sort((a, b) => a - b);
    for (let n = 0; n < starts.length; ) {
      let m = n;
      while (m + 1 < starts.length && starts[m + 1] === starts[m] + 1) m++;
      walls.push([...ends[k[0]](line, starts[n]), ...ends[k[0]](line, starts[m] + 1)]);
      n = m + 1;
    }
  }
  walls.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2] || p[3] - q[3]);

  const floor = [];
  for (let j = jMin; j <= jMax; j++) {
    const row = cells.filter((c) => c.j === j && !c.cut).map((c) => c.i).sort((a, b) => a - b);
    for (let n = 0; n < row.length; ) {
      let m = n;
      while (m + 1 < row.length && row[m + 1] === row[m] + 1) m++;
      floor.push([X(row[n]), Z(j), X(row[m] + 1), Z(j + 1)]);
      n = m + 1;
    }
  }
  // The felt of a cut cell is laid in strips, so narrow that the wall across it covers their steps.
  const STRIPS = 6;
  for (const { i, j, cut } of cells.filter((c) => c.cut)) {
    for (let s = 0; s < STRIPS; s++) {
      const wide = (cut[1] === 1 ? STRIPS - s - 0.5 : s + 0.5) / STRIPS;
      const from = cut[0] === 1 ? i : i + 1 - wide;
      floor.push([X(from), Z(j + s / STRIPS), X(from + wide), Z(j + (s + 1) / STRIPS)]);
    }
  }

  const first = cells[0];
  const last = cells[cells.length - 1];
  const tee = plan.tee ?? [first.i + 0.5, first.j + 0.5];
  const cup = plan.cup ?? [last.i + 0.5, last.j + 0.5];
  const parts = plan.parts.map((p) => {
    const part = { type: p.type, x: X(p.u), z: Z(p.v) };
    if (p.type !== 'bumper') part.turn = p.turn ?? 0;
    part.size = p.size ?? DEFAULT_SIZE[p.type];
    if (p.speed !== undefined) part.speed = p.speed;
    return part;
  });
  return { title, par: plan.par, walls, parts, tee: [X(tee[0]), Z(tee[1])], cup: [X(cup[0]), Z(cup[1])], floor };
}

/** The nine holes of a day, `date` as YYYY-MM-DD. Each hole has its own random stream, made from the date and its number. */
export function courseFor(date) {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new RangeError('A date is YYYY-MM-DD.');
  return RECIPES.map((recipe, k) => {
    if (k < LAYOUTS.length && date >= LAYOUTS_FROM) {
      const { plan, title } = layoutOn(date, k);
      return assemble(plan, title);
    }
    const r = random(hash(`${date}#${k}`));
    const plan = recipe(r);
    return assemble(plan, r.pick(TITLES[k]));
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// What an agent wrote

const finite = (n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 200;
const isPoint = (p) => Array.isArray(p) && p.length === 2 && p.every(finite);
const PART_TYPES = ['ramp', 'windmill', 'gate', 'bumper'];
const CHECKED = new WeakSet();
const GRID = 0.15;

function distanceToSegment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2));
  return Math.hypot(px - (ax + t * dx), pz - (az + t * dz));
}

function segmentsOf(walls) {
  const out = [];
  for (const wall of walls) for (let k = 0; k + 3 < wall.length; k += 2) out.push([wall[k], wall[k + 1], wall[k + 2], wall[k + 3]]);
  return out;
}

function boundsOf(hole) {
  const xs = [hole.tee[0], hole.cup[0]];
  const zs = [hole.tee[1], hole.cup[1]];
  for (const wall of hole.walls) {
    for (let k = 0; k < wall.length; k += 2) {
      xs.push(wall[k]);
      zs.push(wall[k + 1]);
    }
  }
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
}

/** Where a part stands in the ball's way, as a test of a point in the part's own frame. */
function inPart(shape, x, z, pad) {
  const dx = x - shape.x;
  const dz = z - shape.z;
  if (shape.type === 'bumper' || shape.type === 'windmill') return Math.hypot(dx, dz) < (shape.type === 'bumper' ? shape.radius : shape.radius + shape.sail) + pad;
  const c = Math.cos(shape.turn);
  const s = Math.sin(shape.turn);
  const lx = dx * c + dz * s;
  const lz = -dx * s + dz * c;
  if (shape.type === 'ramp') return Math.abs(lx) < shape.length / 2 + pad && Math.abs(lz) < shape.size / 2 + pad;
  return Math.abs(lx) < shape.thick / 2 + pad && Math.abs(lz) < shape.size / 2 + pad;
}

/** Null when the hole can be played, else one sentence about what is wrong with it. */
export function checkHole(hole) {
  if (!hole || typeof hole !== 'object' || Array.isArray(hole)) return 'A hole is an object with a title, par, walls, parts, tee and cup.';
  if (typeof hole.title !== 'string' || !hole.title.trim()) return 'The hole needs a title.';
  if (!Number.isInteger(hole.par) || hole.par < 1 || hole.par > 9) return 'Par must be a whole number from 1 to 9.';
  if (!Array.isArray(hole.walls) || hole.walls.length === 0 || hole.walls.length > 200) return 'The hole needs from 1 to 200 walls.';
  for (const wall of hole.walls) {
    if (!Array.isArray(wall) || wall.length < 4 || wall.length % 2 || !wall.every(finite)) {
      return 'Each wall is a list of x, z pairs, at least two points, with every number within 200 metres of the middle.';
    }
  }
  if (!Array.isArray(hole.parts) || hole.parts.length > 40) return 'The parts are a list of at most 40.';
  for (const part of hole.parts) {
    if (!part || !PART_TYPES.includes(part.type)) return `A part is one of ${PART_TYPES.join(', ')}.`;
    if (!finite(part.x) || !finite(part.z)) return `The ${part.type} needs a number for x and for z.`;
    if (part.turn !== undefined && !finite(part.turn)) return `The turn of the ${part.type} must be a number of radians.`;
    if (part.size !== undefined && !(finite(part.size) && part.size > 0.2 && part.size <= 12)) return `The size of the ${part.type} must be from 0.2 to 12 metres.`;
    if (part.speed !== undefined && !(finite(part.speed) && Math.abs(part.speed) <= 6)) return `The speed of the ${part.type} must be within 6 radians a second.`;
  }
  if (!isPoint(hole.tee)) return 'The tee is [x, z].';
  if (!isPoint(hole.cup)) return 'The cup is [x, z].';
  if (CHECKED.has(hole)) return null;

  const box = boundsOf(hole);
  if (box.x1 - box.x0 > 80 || box.z1 - box.z0 > 80) return 'The hole is wider than 80 metres.';
  if (Math.hypot(hole.tee[0] - hole.cup[0], hole.tee[1] - hole.cup[1]) < 2) return 'The tee and the cup are less than 2 metres apart.';
  const shapes = hole.parts.map(shapeOf);
  for (const [name, p] of [
    ['tee', hole.tee],
    ['cup', hole.cup],
  ]) {
    if (shapes.some((s) => inPart(s, p[0], p[1], BALL_R))) return `The ${name} is under a part.`;
  }

  // Roll a ball of the right size from the tee over a grid, round the walls and the pegs, and see where it can get.
  const margin = 1;
  const nx = Math.ceil((box.x1 - box.x0 + 2 * margin) / GRID);
  const nz = Math.ceil((box.z1 - box.z0 + 2 * margin) / GRID);
  const blocked = new Uint8Array(nx * nz);
  const cellX = (i) => box.x0 - margin + (i + 0.5) * GRID;
  const cellZ = (j) => box.z0 - margin + (j + 0.5) * GRID;
  const reach = BALL_R + WALL_HALF + GRID * 0.35;
  const block = (x0, z0, x1, z1, within) => {
    const i0 = Math.max(0, Math.floor((Math.min(x0, x1) - reach - box.x0 + margin) / GRID));
    const i1 = Math.min(nx - 1, Math.ceil((Math.max(x0, x1) + reach - box.x0 + margin) / GRID));
    const j0 = Math.max(0, Math.floor((Math.min(z0, z1) - reach - box.z0 + margin) / GRID));
    const j1 = Math.min(nz - 1, Math.ceil((Math.max(z0, z1) + reach - box.z0 + margin) / GRID));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (within(cellX(i), cellZ(j))) blocked[j * nx + i] = 1;
  };
  for (const [ax, az, bx, bz] of segmentsOf(hole.walls)) block(ax, az, bx, bz, (x, z) => distanceToSegment(x, z, ax, az, bx, bz) < reach);
  for (const s of shapes) {
    if (s.type === 'bumper') block(s.x, s.z, s.x, s.z, (x, z) => Math.hypot(x - s.x, z - s.z) < s.radius + BALL_R + GRID * 0.35);
    if (s.type === 'windmill') block(s.x, s.z, s.x, s.z, (x, z) => Math.hypot(x - s.x, z - s.z) < s.hub + BALL_R + GRID * 0.35);
  }
  const at = (p) => Math.floor((p[1] - box.z0 + margin) / GRID) * nx + Math.floor((p[0] - box.x0 + margin) / GRID);
  if (blocked[at(hole.tee)]) return 'The tee is on a wall or a peg.';
  if (blocked[at(hole.cup)]) return 'The cup is on a wall or a peg.';
  const seen = new Uint8Array(nx * nz);
  const queue = [at(hole.tee)];
  seen[queue[0]] = 1;
  for (let head = 0; head < queue.length; head++) {
    const c = queue[head];
    const i = c % nx;
    const j = (c - i) / nx;
    if (i === 0 || j === 0 || i === nx - 1 || j === nz - 1) return 'The ball can roll out of the hole: the walls leave a gap.';
    for (const n of [c - 1, c + 1, c - nx, c + nx]) {
      if (!seen[n] && !blocked[n]) {
        seen[n] = 1;
        queue.push(n);
      }
    }
  }
  if (!seen[at(hole.cup)]) return 'The ball cannot get from the tee to the cup: walls or pegs shut it off.';
  CHECKED.add(hole);
  return null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Playing

const yaw = (turn) => ({ x: 0, y: -Math.sin(turn / 2), z: 0, w: Math.cos(turn / 2) });

/** Where a moving part is after `steps` steps: a windmill turns, a gate slides. Nothing here reads a clock. */
function pose(shape, steps) {
  const t = steps * DT;
  if (shape.type === 'windmill') return { x: shape.x, z: shape.z, turn: shape.turn + shape.speed * t };
  const slide = shape.travel * Math.sin(shape.speed * t);
  return { x: shape.x - Math.sin(shape.turn) * slide, z: shape.z + Math.cos(shape.turn) * slide, turn: shape.turn };
}

function material(desc, { friction, restitution }, rules) {
  desc.setFriction(friction).setRestitution(restitution);
  // A wall gives back its own bounce and its own grip, whatever the ball's: when two colliders meet, the higher bounce and
  // the lower friction win.
  if (rules) desc.setRestitutionCombineRule(rules.Max).setFrictionCombineRule(rules.Min);
  return desc;
}

/**
 * The surface the ball rolls on, as triangles: the felt over the rectangle `r`, with the cup cut into it at `cup` as CUP
 * says. Each triangle faces up, or in toward the middle of the cup, the side the ball is on.
 */
function feltWithCup([cx, cz], r) {
  const points = [];
  const at = (x, y, z) => points.push(x, y, z) / 3 - 1;
  const turn = (i) => (i * 2 * Math.PI) / CUP_SIDES;
  // The rings of the cup, outermost first; the last point of CUP is the middle of its floor.
  const rings = CUP.slice(0, -1).map(([radius, y]) =>
    Array.from({ length: CUP_SIDES }, (_, i) => at(cx + radius * Math.cos(turn(i)), y, cz + radius * Math.sin(turn(i)))),
  );
  const middle = at(cx, CUP.at(-1)[1], cz);
  // Where a line out from the middle of the cup at `a` meets the edge of the rectangle.
  const edge = (a) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    const t = Math.min(c > 0 ? (r.x1 - cx) / c : c < 0 ? (r.x0 - cx) / c : Infinity, s > 0 ? (r.z1 - cz) / s : s < 0 ? (r.z0 - cz) / s : Infinity);
    return at(cx + t * c, 0, cz + t * s);
  };
  const corners = [
    [r.x1, r.z1],
    [r.x0, r.z1],
    [r.x0, r.z0],
    [r.x1, r.z0],
  ].map(([x, z]) => ({ a: (Math.atan2(z - cz, x - cx) + 2 * Math.PI) % (2 * Math.PI), k: at(x, 0, z) }));
  const out = Array.from({ length: CUP_SIDES }, (_, i) => edge(turn(i)));
  const triangles = [];
  const fan = (ring) => ring.slice(1, -1).forEach((_, k) => triangles.push([ring[0], ring[k + 1], ring[k + 2]]));
  for (let i = 0; i < CUP_SIDES; i++) {
    const j = (i + 1) % CUP_SIDES;
    // The felt between the cup and the rectangle: from the lip out to the edge, and round a corner where one falls between.
    const between = corners.filter(({ a }) => a > turn(i) && a < turn(i + 1)).map(({ k }) => k);
    fan([rings[0][i], out[i], ...between, out[j], rings[0][j]]);
    for (let k = 0; k + 1 < rings.length; k++) fan([rings[k][i], rings[k + 1][i], rings[k + 1][j], rings[k][j]]);
    triangles.push([rings.at(-1)[i], middle, rings.at(-1)[j]]);
  }
  const indices = [];
  for (const [a, b, c] of triangles) {
    const p = (n) => points.slice(n * 3, n * 3 + 3);
    const [A, B, C] = [p(a), p(b), p(c)];
    const u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]];
    const v = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const g = [(A[0] + B[0] + C[0]) / 3, (A[2] + B[2] + C[2]) / 3];
    const facing = n[0] * (cx - g[0]) + n[1] + n[2] * (cz - g[1]) > 0;
    indices.push(...(facing ? [a, b, c] : [a, c, b]));
  }
  return { vertices: new Float32Array(points), indices: new Uint32Array(indices) };
}

function build(R, hole) {
  const world = new R.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = DT;
  const box = boundsOf(hole);
  const fixed = world.createRigidBody(R.RigidBodyDesc.fixed());
  const rules = R.CoefficientCombineRule;

  const felt = feltWithCup(hole.cup, { x0: box.x0 - 2, x1: box.x1 + 2, z0: box.z0 - 2, z1: box.z1 + 2 });
  world.createCollider(material(R.ColliderDesc.trimesh(felt.vertices, felt.indices, R.TriMeshFlags.FIX_INTERNAL_EDGES | R.TriMeshFlags.ORIENTED), GROUND), fixed);
  for (const [ax, az, bx, bz] of segmentsOf(hole.walls)) {
    const turn = Math.atan2(bz - az, bx - ax);
    const desc = R.ColliderDesc.cuboid(Math.hypot(bx - ax, bz - az) / 2 + WALL_HALF, WALL_HEIGHT / 2, WALL_HALF)
      .setTranslation((ax + bx) / 2, WALL_HEIGHT / 2, (az + bz) / 2)
      .setRotation(yaw(turn));
    world.createCollider(material(desc, WALL, rules), fixed);
  }

  const parts = hole.parts.map((part) => {
    const shape = shapeOf(part);
    const entry = { shape, body: null };
    if (shape.type === 'ramp') {
      const { length: L, size: W, rise: H, top: T } = shape;
      const points = [];
      for (const sz of [-1, 1]) {
        for (const [x, y] of [[-L / 2, -0.1], [-L / 2, 0], [-T / 2, H], [T / 2, H], [L / 2, 0], [L / 2, -0.1]]) points.push(x, y, (sz * W) / 2);
      }
      const desc = R.ColliderDesc.convexHull(new Float32Array(points));
      world.createCollider(material(desc.setTranslation(shape.x, 0, shape.z).setRotation(yaw(shape.turn)), GROUND), fixed);
    } else if (shape.type === 'bumper') {
      world.createCollider(material(R.ColliderDesc.cylinder(shape.height / 2, shape.radius).setTranslation(shape.x, shape.height / 2, shape.z), BUMPER, rules), fixed);
    } else {
      const start = pose(shape, 0);
      const body = world.createRigidBody(R.RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, 0, start.z).setRotation(yaw(start.turn)));
      const h = shape.height;
      const cuboids = shape.type === 'windmill' ? [[shape.radius, shape.sail / 2], [shape.sail / 2, shape.radius]] : [[shape.span / 2, shape.thick / 2]];
      for (const [hx, hz] of cuboids) world.createCollider(material(R.ColliderDesc.cuboid(hx, h / 2, hz).setTranslation(0, h / 2, 0), WALL, rules), body);
      if (shape.type === 'windmill') world.createCollider(material(R.ColliderDesc.cylinder(h / 2, shape.hub).setTranslation(0, h / 2, 0), WALL, rules), body);
      entry.body = body;
    }
    return entry;
  });

  const ball = world.createRigidBody(
    R.RigidBodyDesc.dynamic()
      .setTranslation(hole.tee[0], BALL_R, hole.tee[1])
      .setCcdEnabled(true)
      .setCanSleep(false)
      .setLinearDamping(DRAG)
      .setAngularDamping(DRAG),
  );
  world.createCollider(material(R.ColliderDesc.ball(BALL_R), { friction: 0.6, restitution: 0 }), ball);
  return { world, ball, parts, box };
}

/**
 * A round of the holes in `course`, played one after another. `rapier` is the physics library's module, already started.
 *
 * A ball at rest is hit with `shoot(angle, power)`: the angle is a heading, the power from 0 to 1 is the share of the top
 * speed. `step()` moves everything on by a sixtieth of a second, the moving parts included, whether the ball moves or not.
 * A ball that leaves the hole goes back to where it was hit from, and that costs a stroke. The cup is a real opening in the
 * felt (CUP): a ball slow enough falls in, a fast one runs over it, and one that stops on its lip rolls in. The hole is then
 * done, and the next one starts when the screen calls `next()`, not by itself. After the last hole's drop the
 * round is over and its world is freed. `free()` frees the world of a round that is dropped half way.
 */
export function createRound(rapier, course) {
  const scores = [];
  let index = 0;
  let w = null; // the world of the hole being played
  let frozen = null; // the state when the world was freed
  let steps, strokes, outs, rest, still, dropped, from;
  let over = false;

  function begin() {
    const hole = course[index];
    w = build(rapier, hole);
    steps = 0;
    strokes = 0;
    outs = 0;
    rest = true;
    still = REST_STEPS;
    dropped = false;
    from = [hole.tee[0], BALL_R, hole.tee[1]];
  }

  const place = (body) => {
    const p = body.translation();
    const q = body.rotation();
    return { p: [p.x, p.y, p.z], q: [q.x, q.y, q.z, q.w] };
  };

  function state() {
    if (!w) return frozen;
    const hole = course[index];
    return {
      hole: index,
      holes: course.length,
      par: hole.par,
      strokes,
      scores: [...scores],
      total: scores.reduce((a, b) => a + b, 0) + (dropped ? 0 : strokes),
      steps,
      ball: place(w.ball),
      parts: w.parts.map((part) => (part.body ? place(part.body) : staticPlace(part.shape))),
      rest,
      dropped,
      over,
      outs,
    };
  }
  const staticPlace = (shape) => {
    const q = yaw(shape.turn);
    return { p: [shape.x, 0, shape.z], q: [q.x, q.y, q.z, q.w] };
  };

  function free() {
    if (!w) return;
    frozen = state();
    w.world.free();
    w = null;
  }

  function sendBack() {
    w.ball.setTranslation({ x: from[0], y: from[1], z: from[2] }, true);
    w.ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
    w.ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
    strokes++;
    outs++;
    rest = true;
    still = REST_STEPS;
  }

  function drop() {
    const hole = course[index];
    dropped = true;
    rest = true;
    scores.push(strokes);
    // It comes to rest on the floor of the cup, below where it fell in.
    const t = w.ball.translation();
    const dx = t.x - hole.cup[0];
    const dz = t.z - hole.cup[1];
    const fit = Math.min(1, (CUP_R - BALL_R) / (Math.hypot(dx, dz) || 1));
    w.ball.setTranslation({ x: hole.cup[0] + dx * fit, y: CUP.at(-1)[1] + BALL_R, z: hole.cup[1] + dz * fit }, true);
    w.ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
    w.ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
    w.ball.setEnabled(false);
    if (index === course.length - 1) {
      over = true;
      free();
    }
  }

  begin();

  return {
    state,
    free,

    shoot(angle, power) {
      if (!w || over || dropped || !rest || !(power > 0) || !Number.isFinite(angle)) return false;
      const speed = MAX_SPEED * Math.min(power, 1);
      const vx = Math.cos(angle) * speed;
      const vz = Math.sin(angle) * speed;
      const t = w.ball.translation();
      from = [t.x, t.y, t.z];
      strokes++;
      w.ball.setLinvel({ x: vx, y: 0, z: vz }, true);
      // Spinning as a ball that rolls without slipping does, so the felt does not have to start it.
      w.ball.setAngvel({ x: vz / BALL_R, y: 0, z: -vx / BALL_R }, true);
      rest = false;
      still = 0;
      return true;
    },

    step() {
      if (!w) return;
      steps++;
      for (const { shape, body } of w.parts) {
        if (!body) continue;
        const at = pose(shape, steps);
        body.setNextKinematicTranslation({ x: at.x, y: 0, z: at.z });
        body.setNextKinematicRotation(yaw(at.turn));
      }
      if (!dropped) {
        const v = w.ball.linvel();
        const flat = Math.hypot(v.x, v.z);
        if (flat > 0) {
          const pull = Math.min(flat, FELT_PULL * DT) * w.ball.mass() / flat;
          w.ball.applyImpulse({ x: -v.x * pull, y: 0, z: -v.z * pull }, true);
        }
      }
      w.world.step();
      if (dropped) return;

      const hole = course[index];
      const t = w.ball.translation();
      const v = w.ball.linvel();
      const spin = w.ball.angvel();
      const { box } = w;
      if (t.y < -0.5 || t.y > 3 || t.x < box.x0 - OUT_MARGIN || t.x > box.x1 + OUT_MARGIN || t.z < box.z0 - OUT_MARGIN || t.z > box.z1 + OUT_MARGIN) {
        sendBack();
        return;
      }
      // A ball whose middle has fallen below the felt inside the opening is in the cup: nothing can bring it out again.
      if (t.y < 0 && Math.hypot(t.x - hole.cup[0], t.z - hole.cup[1]) < CUP_R) {
        drop();
        return;
      }
      if (Math.hypot(v.x, v.y, v.z, spin.x * BALL_R, spin.z * BALL_R) < REST_SPEED) {
        if (++still >= REST_STEPS && !rest) {
          rest = true;
          w.ball.setLinvel({ x: 0, y: 0, z: 0 }, true);
          w.ball.setAngvel({ x: 0, y: 0, z: 0 }, true);
        }
      } else {
        still = 0;
        rest = false;
      }
    },

    /** Starts the next hole once this one is dropped; false when it is not, or there is none. */
    next() {
      if (!w || !dropped || over) return false;
      free();
      frozen = null;
      index++;
      begin();
      return true;
    },

    /** What `load` takes to put the round back as it is now: for a search that tries shots, not for a screen. */
    save() {
      if (!w) throw new Error('A round that is over or freed cannot be saved.');
      return { world: w.world.takeSnapshot(), index, steps, strokes, outs, rest, still, dropped, from: [...from], scores: [...scores] };
    },

    load(saved) {
      if (!w || saved.index !== index) throw new Error('A save is loaded back into the round and the hole it came from.');
      const world = rapier.World.restoreSnapshot(saved.world);
      // The bodies keep the handles they had when saved.
      w.ball = world.getRigidBody(w.ball.handle);
      w.parts = w.parts.map(({ shape, body }) => ({ shape, body: body && world.getRigidBody(body.handle) }));
      w.world.free();
      w.world = world;
      ({ steps, strokes, outs, rest, still, dropped } = saved);
      from = [...saved.from];
      scores.length = 0;
      scores.push(...saved.scores);
    },
  };
}
