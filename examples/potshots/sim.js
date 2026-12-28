// Potshots' rules: a match from its seed and its throws, with no screen, clock or chance of its own. The same seed and
// the same throws give the same match, which is how a match is kept, taken up again and shown again.
import { AIR, BED, BRICK, CELL, GH, GRASS, GW, H, LEAF, MID, POT_R, SOIL, W, WOOD, makeGardens, pick, random } from './garden.js';

/** Steps a second. */
export const HZ = 60;
const DT = 1 / HZ;
/** All bangs by this much: what makes a match last about ten minutes between two people. */
const HARM = 0.86;
export const G = 600;
/** A throw at full strength, in units a second. */
export const VMAX = 680;
/** What one point of wind adds to a flying thing's speed each second. */
export const WIND = 11;
export const HOPS = 4;
/** The round from which every hit counts half as much again, so a match ends. */
export const MOON = 11;
/** How far over a pot's middle its plant is hit. */
const LEAVES = 30;
/** How far from an awake cat's middle a paw reaches. */
export const CAT = 22;
const FALL = 335; // a landing slower than this costs nothing
/** How much of a blast's reach each material gives way to. */
const SOFT = { [SOIL]: 1, [GRASS]: 1, [BRICK]: 0.66, [WOOD]: 0.9, [LEAF]: 1.15, [BED]: 0 };

export const PLANTS = ['cactus', 'marigold', 'flytrap', 'fern', 'bonsai', 'daisy', 'ivy', 'chives'];

/**
 * The vegetables, in the order of the basket. `have` is how many a side gets in a match, `r` a flying one's size, `fast`
 * its share of a full throw. What each does is in LAND, IN_AIR and `throwVeg`.
 */
export const VEG = {
  potato: { name: 'Potato', does: 'A good honest thud.', have: Infinity, r: 8 },
  carrot: { name: 'Carrot', does: 'Drills through earth and wall.', have: 2, r: 6 },
  peas: { name: 'Pea pod', does: 'Opens on the way down: six peas.', have: 2, r: 7 },
  beetroot: { name: 'Beetroot', does: 'Four bounces, four bangs.', have: 2, r: 8 },
  broccoli: { name: 'Broccoli', does: 'Floats down on the wind.', have: 2, r: 9 },
  onion: { name: 'Onion', does: 'Who weeps cannot aim.', have: 2, r: 8 },
  garlic: { name: 'Garlic', does: 'The smell! Pots near it run off.', have: 2, r: 7 },
  chilli: { name: 'Chilli', does: 'So hot that pots hit the sky.', have: 2, r: 6 },
  cabbage: { name: 'Cabbage', does: 'Swells into a hill to hide behind.', have: 2, r: 9 },
  pumpkin: { name: 'Pumpkin', does: 'Falls short, rolls, enormous bang.', have: 1, r: 13, fast: 0.9 },
};
export const KINDS = Object.keys(VEG);

// ---- a match ----

/** Starts a match. `first` is the side that throws first, 0 or 1; left out, the seed says. */
export function newMatch(seed, first) {
  const { grid, stands, kind, wall } = makeGardens(seed);
  const s = {
    seed, kind, wall, grid,
    rng: (seed ^ 0x5bd1e995) | 0,
    pots: [], veg: [], chunks: [], dirty: null,
    ammo: [0, 1].map(() => Object.fromEntries(KINDS.map((k) => [k, VEG[k].have]))),
    side: 0, first: 0, last: [-1, -1], who: 0,
    turns: 0, round: 1, wind: 0,
    cat: { x: MID, y: wall, vy: 0, awake: false, away: 0, swat: 0 },
    phase: 'aim', restless: 0, still: 0, spent: 0, hopsLeft: HOPS, wait: 0, winner: null,
    /** One line for each throw made, for the end of the match and to show one again. */
    log: [],
    /** What was done, to do again: [turn's hops, vegetable, angle, strength, pot]. */
    moves: [], hops: [],
    /** What the screen should show and sound, emptied by whoever reads it. Null keeps none. */
    events: [],
  };
  const plants = [...PLANTS];
  for (let which = 0; which < 2; which++)
    for (let slot = 0; slot < 3; slot++) {
      const plant = plants.splice(Math.floor(random(s) * plants.length), 1)[0];
      const { x, y } = stands[which][slot];
      s.pots.push({ id: s.pots.length, side: which, slot, plant, x, y, vx: 0, vy: 0, r: POT_R, hp: 100, rest: false, out: false, cry: false, flee: 0, away: 1, air: 0, struck: 0 });
    }
  const drawn = Math.floor(random(s) * 2);
  s.first = first ?? drawn;
  s.side = 1 - s.first;
  // A crumb the gardener left in the air goes, and everybody finds their feet before the first throw.
  changed(s, 0, 0, GW - 1, GH - 1);
  loosen(s);
  s.chunks = [];
  for (let i = 0; i < 240 && s.pots.some((p) => !p.rest); i++) for (const p of s.pots) movePot(s, p, false);
  for (const p of s.pots) p.hp = 100;
  s.events.length = 0;
  s.wind = Math.round((random(s) * 2 - 1) * 4);
  s.cat.awake = random(s) < 0.4;
  nextTurn(s);
  s.turns = 1;
  s.round = 1;
  return s;
}

/** A copy that can be played on without touching the first: how the opponent tries a throw in its head. */
export function fork(s) {
  return {
    ...s,
    grid: s.grid.slice(),
    pots: s.pots.map((p) => ({ ...p })),
    veg: s.veg.map((v) => ({ ...v })),
    chunks: s.chunks.map((c) => ({ ...c })),
    ammo: s.ammo.map((a) => ({ ...a })),
    last: [...s.last],
    cat: { ...s.cat },
    now: { ...s.now, smashed: [] },
    log: [], moves: [], hops: [], events: null,
  };
}

const tell = (s, type, more) => { if (s.events) s.events.push({ type, ...more }); };
export const thrower = (s) => s.pots[s.who];
export const living = (s, side) => s.pots.filter((p) => p.side === side && !p.out);
export const health = (s, side) => living(s, side).reduce((sum, p) => sum + Math.max(0, p.hp), 0);

function nextTurn(s) {
  s.side = 1 - s.side;
  s.turns++;
  if (s.side === s.first) {
    s.round++;
    // The wind holds for two rounds and then drifts, so what the last throw taught still helps. Both sides get the same.
    if (s.round % 2) s.wind = Math.max(-9, Math.min(9, s.wind + Math.round((random(s) * 2 - 1) * 2.4)));
    if (s.cat.away) { if (!--s.cat.away) { s.cat.x = MID; s.cat.y = topAt(s, MID); s.cat.awake = true; tell(s, 'catback'); } }
    else s.cat.awake = random(s) < 0.4;
    if (s.round === MOON) tell(s, 'moon');
  }
  // The pots of a side take turns, in order.
  let slot = s.last[s.side];
  do slot = (slot + 1) % 3; while (s.pots[s.side * 3 + slot].out);
  s.last[s.side] = slot;
  s.who = s.side * 3 + slot;
  s.phase = 'aim';
  s.hopsLeft = HOPS;
  s.hops = [];
  s.now = { side: s.side, who: s.who, turn: s.moves.length, lead: health(s, 0) - health(s, 1), dealt: 0, own: 0, smashed: [], fell: 0, faller: -1, crushed: 0, hit: 0, swat: false, veg: '' };
  tell(s, 'turn');
}

// ---- the ground ----

const solidCell = (s, cx, cy) => cy >= GH || (cx >= 0 && cx < GW && cy >= 0 && s.grid[cy * GW + cx] !== AIR);
export const solid = (s, x, y) => solidCell(s, Math.floor(x / CELL), Math.floor(y / CELL));
/** The first solid height at a place, from the sky down. */
export function topAt(s, x) {
  const cx = Math.max(0, Math.min(GW - 1, Math.floor(x / CELL)));
  let cy = 0;
  while (cy < GH && !s.grid[cy * GW + cx]) cy++;
  return cy * CELL;
}

/** Takes a round bite out of the ground: less out of brick than soil. */
function carve(s, x, y, r) {
  const far = r * 1.15;
  let cut = 0;
  for (let cy = Math.max(0, Math.floor((y - far) / CELL)); cy <= Math.min(GH - 1, (y + far) / CELL); cy++)
    for (let cx = Math.max(0, Math.floor((x - far) / CELL)); cx <= Math.min(GW - 1, (x + far) / CELL); cx++) {
      const what = s.grid[cy * GW + cx];
      if (what && Math.hypot((cx + 0.5) * CELL - x, (cy + 0.5) * CELL - y) < r * SOFT[what]) { s.grid[cy * GW + cx] = AIR; cut++; }
    }
  if (cut) { changed(s, Math.floor((x - far) / CELL), Math.floor((y - far) / CELL), Math.ceil((x + far) / CELL), Math.ceil((y + far) / CELL)); tell(s, 'carve', { x, y, r: far }); }
  return cut;
}

/** Marks a box of cells as changed, to be looked over by `loosen`. */
function changed(s, x0, y0, x1, y1) {
  const d = s.dirty;
  s.dirty = d ? { x0: Math.min(d.x0, x0), y0: Math.min(d.y0, y0), x1: Math.max(d.x1, x1), y1: Math.max(d.y1, y1) } : { x0, y0, x1, y1 };
}

const seen = new Uint8Array(GW * GH); // 1 while a piece is being followed, 2 once it is known to hold
const stack = new Int32Array(GW * GH);
const found = new Int32Array(GW * GH);

/**
 * Whatever nothing holds up any more comes loose, a piece at a time, and falls. From each solid cell by a change it goes
 * down first, so that ground which still stands is known for it after a few steps, and only a loose piece is walked whole.
 */
function loosen(s) {
  const { grid, dirty } = s;
  s.dirty = null;
  seen.fill(0);
  const [x0, x1] = [Math.max(0, dirty.x0 - 1), Math.min(GW - 1, dirty.x1 + 1)];
  const [y0, y1] = [Math.max(0, dirty.y0 - 1), Math.min(GH - 1, dirty.y1 + 1)];
  for (let cy = y0; cy <= y1; cy++)
    for (let cx = x0; cx <= x1; cx++) {
      const from = cy * GW + cx;
      if (!grid[from] || seen[from]) continue;
      let [left, n, holds] = [0, 0, false];
      stack[left++] = from;
      seen[from] = 1;
      while (left) {
        const at = stack[--left];
        found[n++] = at;
        if (at >= GW * (GH - 1)) { holds = true; break; }
        const x = at % GW;
        for (const next of [at - GW, x ? at - 1 : -1, x < GW - 1 ? at + 1 : -1, at + GW]) {
          if (next < 0 || !grid[next]) continue;
          if (seen[next] === 2) { holds = true; break; }
          if (!seen[next]) { seen[next] = 1; stack[left++] = next; }
        }
        if (holds) break;
      }
      if (holds) {
        for (let i = 0; i < n; i++) seen[found[i]] = 2;
        for (let i = 0; i < left; i++) seen[stack[i]] = 2;
      } else fall(s, found.slice(0, n));
    }
}

/** Takes a piece out of the ground, to fall by itself; crumbs are only gone. */
function fall(s, cells) {
  const { grid } = s;
  const what = Uint8Array.from(cells, (c) => grid[c]);
  const box = { x0: GW, y0: GH, x1: 0, y1: 0 };
  for (const c of cells) {
    const [x, y] = [c % GW, Math.floor(c / GW)];
    box.x0 = Math.min(box.x0, x);
    box.x1 = Math.max(box.x1, x);
    box.y0 = Math.min(box.y0, y);
    box.y1 = Math.max(box.y1, y);
    grid[c] = AIR;
  }
  if (cells.length < 24) return tell(s, 'crumb', { x: (box.x0 + box.x1 + 1) * CELL / 2, y: (box.y0 + box.y1 + 1) * CELL / 2, box });
  const own = new Set(cells);
  const piece = { id: s.pieces = (s.pieces ?? 0) + 1, cells, what, box, foot: cells.filter((c) => !own.has(c + GW)), y: 0, vy: 0, down: 0, hit: 0 };
  s.chunks.push(piece);
  tell(s, 'loose', { chunk: piece });
}

function moveChunk(s, c) {
  c.vy += G * DT;
  c.y += c.vy * DT;
  while (c.down < Math.floor(c.y / CELL)) {
    // Who is under it is struck once, and the piece breaks round them where it lands.
    for (const p of s.pots) {
      if (p.out || c.hit & (1 << p.id)) continue;
      if (p.x + p.r < c.box.x0 * CELL || p.x - p.r > (c.box.x1 + 1) * CELL) continue;
      if (c.foot.some((at) => { const y = (Math.floor(at / GW) + c.down) * CELL; return y < p.y && Math.hypot((at % GW) * CELL - p.x, y - p.y) < p.r; })) {
        c.hit |= 1 << p.id;
        const n = Math.min(34, 6 + c.vy * 0.03 + Math.sqrt(c.cells.length) * 0.4);
        s.now.crushed++;
        hurt(s, p, n, 'crush');
      }
    }
    if (c.foot.some((at) => { const y = Math.floor(at / GW) + c.down + 1; return y >= GH || s.grid[y * GW + (at % GW)]; })) return land(s, c);
    c.down++;
  }
  return true;
}

function land(s, c) {
  c.cells.forEach((from, i) => {
    const at = from + c.down * GW;
    if (at >= GW * GH || s.grid[at]) return;
    const [x, y] = [((at % GW) + 0.5) * CELL, (Math.floor(at / GW) + 0.5) * CELL];
    if (s.pots.some((p) => !p.out && Math.hypot(p.x - x, p.y - y) < p.r + 1)) return;
    s.grid[at] = c.what[i];
  });
  changed(s, c.box.x0, c.box.y0 + c.down, c.box.x1, c.box.y1 + c.down);
  tell(s, 'land', { chunk: c, speed: c.vy });
  for (const p of s.pots) p.rest = false;
  return false;
}

// ---- things that move ----

const RING = Array.from({ length: 16 }, (_, i) => ({ x: Math.cos((i * Math.PI) / 8), y: Math.sin((i * Math.PI) / 8) }));
const touch = { x: 0, y: 0 };
/** Whether a circle touches anything, and which way is out, in `touch`. Pots stay in the garden; `open` lets a thing leave. */
function touching(s, x, y, r, open) {
  let ox = 0;
  let oy = 0;
  let n = 0;
  for (let i = 0; i < 16; i++) {
    const to = RING[i];
    const px = x + to.x * r;
    if (solid(s, px, y + to.y * r) || (!open && (px < 8 || px >= W - 8))) { ox -= to.x; oy -= to.y; n++; }
  }
  if (!n) return false;
  const long = Math.hypot(ox, oy);
  touch.x = long > 0.01 ? ox / long : 0;
  touch.y = long > 0.01 ? oy / long : -1;
  return true;
}

/** Moves a round body one step, off whatever it meets. Gives the hardest knock, in units a second. */
function moveBody(s, b, bounce, grip, open) {
  b.vy += G * DT;
  const n = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * DT) / 3));
  let knock = 0;
  for (let i = 0; i < n; i++) {
    const x = b.x + (b.vx * DT) / n;
    const y = b.y + (b.vy * DT) / n;
    if (!touching(s, x, y, b.r, open)) { b.x = x; b.y = y; continue; }
    const into = b.vx * touch.x + b.vy * touch.y;
    if (into < 0) {
      knock = Math.max(knock, -into);
      const back = -into > 60 ? 1 + bounce : 1;
      b.vx = (b.vx - back * into * touch.x) * (1 - grip);
      b.vy = (b.vy - back * into * touch.y) * (1 - grip);
    } else {
      // Moving out and still touching: help it along.
      b.x += touch.x * 0.5;
      b.y += touch.y * 0.5;
    }
    b.nx = touch.x;
    b.ny = touch.y;
  }
  return knock;
}

/** Whether a body has stayed in one place since it was last asked, twelve steps ago. */
function still(b) {
  b.age = (b.age ?? 0) + 1;
  if (b.age % 12) return false;
  const near = Math.hypot(b.x - b.sx, b.y - b.sy) < 1.6;
  b.sx = b.x;
  b.sy = b.y;
  return near;
}

/** After the ground changed: a pot with nothing under it is no longer at rest. */
function wake(s) {
  for (const p of s.pots)
    if (p.rest && ![-0.6, 0, 0.6].some((a) => solid(s, p.x + Math.sin(a) * (p.r + 3), p.y + Math.cos(a) * (p.r + 3)))) { p.rest = false; p.air = p.age = 0; }
}

function movePot(s, p, real = true) {
  if (p.rest) {
    if (p.flee) { p.flee--; jump(s, p, p.away * 58, -190); }
    return;
  }
  // Something grew or landed where it stands: up and out.
  p.x = Math.max(p.r + 8, Math.min(W - p.r - 8.01, p.x));
  for (let i = 0; i < 90 && touching(s, p.x, p.y, p.r - 2, true); i++) p.y -= 1;
  const knock = moveBody(s, p, 0.18, 0.2, false);
  p.air++;
  if (knock > FALL && real) {
    const n = (knock - FALL) / 7.5;
    if (n > s.now.fell) { s.now.fell = n; s.now.faller = p.id; }
    hurt(s, p, n, 'fall');
  } else if (knock > 90 && real) tell(s, 'clink', { pot: p, speed: knock });
  // At rest once it has hardly moved for a fifth of a second, and touches something.
  if (still(p)) { p.rest = true; p.vx = p.vy = p.air = p.age = 0; }
  if (p.y > H - p.r) { p.y = H - p.r; p.vy = 0; }
}

const jump = (s, p, vx, vy) => { p.vx = vx; p.vy = vy; p.rest = false; p.air = p.age = 0; p.sx = p.x; p.sy = p.y + 9; tell(s, 'hop', { pot: p }); };

/** Two pots do not stand in one place. In the air they pass each other by, so a hop is never spent on a neighbour's back. */
function part(s) {
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
    const a = s.pots[i];
    const b = s.pots[j];
    if (a.out || b.out || (a.rest && b.rest) || Math.abs(a.vy) > 45 || Math.abs(b.vy) > 45) continue;
    const dx = b.x - a.x;
    if (Math.hypot(dx, b.y - a.y) >= a.r + b.r - 2) continue;
    const way = Math.sign(dx) || (i % 2 ? 1 : -1);
    for (const [p, to] of [[a, -way], [b, way]]) if (!touching(s, p.x + to, p.y - 0.5, p.r)) { p.x += to; p.rest = false; }
  }
}

function hurt(s, p, n, why) {
  if (p.out) return;
  // The first throw of a match does half its harm: going first is worth about that much.
  n = Math.round(n * (s.round >= MOON ? 1.5 : s.turns === 1 ? 0.5 : 1));
  if (n < 1) return;
  const was = p.hp;
  p.hp = Math.max(0, p.hp - n);
  p.struck++;
  const lost = was - p.hp;
  if (s.now) { if (p.side === s.now.side) s.now.own += lost; else { s.now.dealt += lost; s.now.hit |= 1 << p.id; } }
  tell(s, 'hurt', { pot: p, n, why });
}

/** A bang: a bite out of the ground, and harm and a shove to who is near, less the further they stand. */
function blast(s, x, y, { r, dmg, push, by }) {
  tell(s, 'bang', { x, y, r, by });
  carve(s, x, y, r);
  for (const p of s.pots) {
    if (p.out) continue;
    const d = Math.max(0, Math.min(Math.hypot(p.x - x, p.y - y) - p.r, Math.hypot(p.x - x, p.y - LEAVES - y) - 9));
    const reach = r + 22;
    if (d >= reach) continue;
    const near = 1 - d / reach;
    // Close enough is close enough: a throw at a pot's feet is as good as one on its rim.
    hurt(s, p, dmg * HARM * Math.min(1, near * 1.25), by);
    const long = Math.hypot(p.x - x, p.y - y) || 1;
    p.vx += ((p.x - x) / long) * push * near;
    p.vy += ((p.y - y) / long) * push * near * 0.7 - push * near * 0.5;
    p.rest = false;
    p.air = p.age = 0;
  }
  if (!s.cat.away && Math.hypot(s.cat.x - x, s.cat.y - 12 - y) < r + 14) catLeaves(s);
}

// ---- the cat on the wall ----

function catLeaves(s) {
  s.cat.away = 3;
  s.cat.awake = false;
  tell(s, 'catleaves', { x: s.cat.x, y: s.cat.y });
}

/** An awake cat bats back what flies within its reach, once a throw. It leaves for a pumpkin. */
function catBats(s, v) {
  const { cat } = s;
  if (cat.away || v.batted || Math.hypot(v.x - cat.x, v.y - (cat.y - 14)) > CAT + v.r) return;
  if (v.kind === 'pumpkin' || v.kind === 'carrot') return catLeaves(s);
  if (!cat.awake) return;
  for (const other of s.veg) other.batted = true;
  v.vx *= -0.35;
  v.vy = -250 - Math.abs(v.vy) * 0.2;
  v.clear = true;
  s.now.swat = true;
  tell(s, 'swat', { x: v.x, y: v.y });
}

// ---- vegetables ----

const veg = (s, kind, x, y, vx, vy, more) => { const v = { kind, r: VEG[kind]?.r ?? 4, x, y, vx, vy, age: 0, born: s.vegs = (s.vegs ?? 0) + 1, ...more }; s.veg.push(v); return v; };

/** What a vegetable does when it meets a pot (`pot`) or the ground. Answers true to fly on. */
const LAND = {
  potato: (s, v) => blast(s, v.x, v.y, { r: 33, dmg: 36, push: 230, by: 'potato' }),
  carrot(s, v, pot) {
    if (pot) return blast(s, v.x, v.y, { r: 20, dmg: 35, push: 260, by: 'carrot' });
    if (v.left === undefined) v.left = 135;
    const fast = Math.hypot(v.vx, v.vy) || 1;
    v.bore = true;
    v.vx *= 290 / fast;
    v.vy *= 290 / fast;
    tell(s, 'bore', { x: v.x, y: v.y });
    return true;
  },
  peas(s, v) { openPod(s, v, -170); },
  pea(s, v, pot) {
    if (pot || ++v.bounces > 3) return blast(s, v.x, v.y, { r: 11, dmg: 11, push: 110, by: 'pea' });
    tell(s, 'boing', { x: v.x, y: v.y });
    return true;
  },
  beetroot(s, v) {
    v.bounces = (v.bounces ?? 0) + 1;
    blast(s, v.x, v.y, { r: 20, dmg: 19, push: 170, by: 'beetroot' });
    if (v.bounces === 4) return false;
    v.vy = -265;
    v.vx = Math.sign(v.vx) * Math.max(55, Math.abs(v.vx) * 0.55);
    v.y -= 3;
    v.clear = true;
    return true;
  },
  broccoli: (s, v) => blast(s, v.x, v.y, { r: 38, dmg: 44, push: 260, by: 'broccoli' }),
  onion(s, v) {
    blast(s, v.x, v.y, { r: 18, dmg: 22, push: 90, by: 'onion' });
    tell(s, 'cloud', { x: v.x, y: v.y, r: 100, by: 'onion' });
    for (const p of s.pots) if (!p.out && Math.hypot(p.x - v.x, p.y - v.y) < 100 + p.r) { p.cry = true; tell(s, 'cry', { pot: p }); }
  },
  garlic(s, v) {
    blast(s, v.x, v.y, { r: 14, dmg: 12, push: 60, by: 'garlic' });
    tell(s, 'cloud', { x: v.x, y: v.y, r: 125, by: 'garlic' });
    for (const p of s.pots)
      if (!p.out && Math.hypot(p.x - v.x, p.y - v.y) < 125 + p.r) { p.flee = 4; p.away = Math.sign(p.x - v.x) || 1; tell(s, 'flee', { pot: p }); }
  },
  chilli(s, v) {
    blast(s, v.x, v.y, { r: 16, dmg: 11, push: 40, by: 'chilli' });
    for (const p of s.pots) {
      if (p.out || Math.hypot(p.x - v.x, p.y - v.y) > 58 + p.r) continue;
      jump(s, p, (random(s) * 2 - 1) * 90, -600);
      p.y -= 2;
      tell(s, 'hot', { pot: p });
    }
  },
  cabbage(s, v) {
    const [r, y] = [42, v.y - 18];
    const leaves = [];
    for (let cy = Math.max(0, Math.floor((y - r) / CELL)); cy <= Math.min(GH - 1, (y + r) / CELL); cy++)
      for (let cx = Math.max(0, Math.floor((v.x - r) / CELL)); cx <= Math.min(GW - 1, (v.x + r) / CELL); cx++)
        if (Math.hypot((cx + 0.5) * CELL - v.x, (cy + 0.5) * CELL - y) < r && !s.grid[cy * GW + cx]) { s.grid[cy * GW + cx] = LEAF; leaves.push(cy * GW + cx); }
    tell(s, 'grow', { x: v.x, y, r, leaves });
    changed(s, Math.floor((v.x - r) / CELL), Math.floor((y - r) / CELL), Math.ceil((v.x + r) / CELL), Math.ceil((y + r) / CELL));
    for (const p of s.pots) {
      if (p.out || Math.hypot(p.x - v.x, p.y - y) > r + p.r) continue;
      hurt(s, p, 10, 'cabbage');
      while (touching(s, p.x, p.y, p.r) && p.y > 40) p.y -= 1;
      jump(s, p, (p.x - v.x) * 2, -140);
    }
    if (!s.cat.away && Math.hypot(s.cat.x - v.x, s.cat.y - y) < r + 10) catLeaves(s);
  },
  pumpkin(s, v, pot) {
    if (!pot && !v.rolls) { v.rolls = 1; tell(s, 'boing', { x: v.x, y: v.y, heavy: true }); return true; }
    if (!pot) return true;
    burstPumpkin(s, v);
  },
};
const burstPumpkin = (s, v) => blast(s, v.x, v.y, { r: 56, dmg: 62, push: 400, by: 'pumpkin' });

function openPod(s, v, up) {
  tell(s, 'pod', { x: v.x, y: v.y });
  for (let i = 0; i < 6; i++)
    veg(s, 'pea', v.x, v.y - 4, v.vx * 0.9 + (i - 2.5) * 34 + (random(s) - 0.5) * 16, up - random(s) * 60, { bounces: 0, r: 4, clear: v.clear, batted: v.batted });
}

/** What changes a vegetable on its way. */
const IN_AIR = {
  peas(s, v) { if (v.age > 10 && v.vy >= 260) { openPod(s, v, 40); return false; } return true; },
  broccoli(s, v) {
    if (v.vy < 0 || v.age < 10) return true;
    if (!v.open) { v.open = true; tell(s, 'open', { x: v.x, y: v.y }); }
    v.vy = Math.min(v.vy, 95);
    v.vx += (s.wind * 7 - v.vx) * 0.045;
    return true;
  },
};

const ROUND = new Set(['pea', 'pumpkin']);

/** Moves one vegetable a step. False when it is spent. */
function moveVeg(s, v) {
  v.age++;
  if (IN_AIR[v.kind] && IN_AIR[v.kind](s, v) === false) return false;
  const own = s.pots[s.who];
  // On its way up a throw goes through its own side: only what comes down can land on a friend.
  const met = () => s.pots.find((p) => !p.out && (v.clear || p !== own) && (v.vy > 0 || v.batted || p.side !== own.side)
    && (Math.hypot(p.x - v.x, p.y - 4 - v.y) < p.r + v.r || Math.hypot(p.x - v.x, p.y - LEAVES - v.y) < 9 + v.r));
  // Clear of whoever threw it, it can come down on them like on anyone.
  if (!v.clear && (own.out || Math.hypot(own.x - v.x, own.y - v.y) > own.r + v.r + 14)) v.clear = true;
  if (v.x < -70 || v.x > W + 70) { tell(s, 'gone', { x: v.x, y: v.y, kind: v.kind }); s.now.gone = true; return false; }

  if (v.bore) {
    // The drill goes straight, and only what it eats wears it out.
    for (let i = 0; i < 3; i++) {
      v.x += (v.vx * DT) / 3;
      v.y += (v.vy * DT) / 3;
      const pot = met();
      if (pot) return LAND.carrot(s, v, pot) ?? false;
      if (v.y > H - 14) v.left = 0;
      if (carve(s, v.x, v.y, 10)) v.left -= 290 * DT / 3;
      else if (!solid(s, v.x + v.vx * 0.03, v.y + v.vy * 0.03)) { v.bore = false; break; }
      if (v.left <= 0) return blast(s, v.x, v.y, { r: 28, dmg: 33, push: 240, by: 'carrot' }) ?? false;
    }
    return true;
  }

  v.vx += s.wind * WIND * DT;
  if (ROUND.has(v.kind)) {
    const pea = v.kind === 'pea';
    if (v.rolls) v.vx -= s.wind * WIND * DT;
    const knock = moveBody(s, v, pea ? 0.62 : 0.2, pea ? 0.05 : 0.004, true);
    catBats(s, v);
    const pot = met();
    if (pot) return LAND[v.kind](s, v, pot) ?? false;
    if (v.age > 600 || (pea && v.bounces && Math.hypot(v.vx, v.vy) < 30)) return blast(s, v.x, v.y, { r: 11, dmg: 13, push: 60, by: v.kind }) ?? false;
    if (!pea && v.rolls) {
      v.rolls++;
      v.slow = Math.hypot(v.vx, v.vy) < 26 ? (v.slow ?? 0) + 1 : 0;
      if (v.slow > 16 || v.rolls > 190) { burstPumpkin(s, v); return false; }
    }
    if (knock > 40 && !LAND[v.kind](s, v)) return false;
    return true;
  }

  v.vy += G * DT;
  const n = Math.max(1, Math.ceil((Math.hypot(v.vx, v.vy) * DT) / 2));
  for (let i = 0; i < n; i++) {
    v.x += (v.vx * DT) / n;
    v.y += (v.vy * DT) / n;
    const batted = v.batted;
    catBats(s, v);
    if (v.batted !== batted) return true;
    const pot = met();
    const long = Math.hypot(v.vx, v.vy) || 1;
    if (!pot && !solid(s, v.x + (v.vx / long) * v.r * 0.6, v.y + (v.vy / long) * v.r * 0.6)) continue;
    if (!LAND[v.kind](s, v, pot)) return false;
    return true;
  }
  return true;
}

// ---- a turn ----

/** Nothing may be done while any pot still moves: a throw made then would not be the same throw when the match is played again. */
export const canAct = (s) => s.phase === 'aim' && !s.chunks.length && s.pots.every((p) => p.out || p.rest);

/** The pot whose turn it is hops a little, `way` -1 left or 1 right. */
export function hop(s, way) {
  if (!canAct(s) || !s.hopsLeft) return false;
  s.hopsLeft--;
  s.hops.push(way);
  jump(s, thrower(s), way * 52, -205);
  return true;
}

/** Another pot of the same side takes the turn, as long as nothing has been done with it. */
export function choose(s, id) {
  const p = s.pots[id];
  if (!canAct(s) || s.hops.length || !p || p.out || !p.rest || p.side !== s.side) return false;
  s.who = s.now.who = id;
  s.last[s.side] = p.slot;
  return true;
}

/** Throws: `angle` in degrees, 0 to the right and 90 straight up, `power` from 0.08 to 1. */
export function throwVeg(s, kind, angle, power) {
  if (!canAct(s) || !s.ammo[s.side][kind]) return false;
  angle = Math.round(angle * 10) / 10;
  power = Math.round(Math.max(0.08, Math.min(1, power)) * 1000) / 1000;
  s.ammo[s.side][kind]--;
  s.moves.push([s.hops, kind, angle, power, s.who]);
  const p = thrower(s);
  const [dx, dy] = [Math.cos((angle * Math.PI) / 180), -Math.sin((angle * Math.PI) / 180)];
  const speed = VMAX * power * (VEG[kind].fast ?? 1);
  veg(s, kind, p.x, p.y - 8, dx * speed, dy * speed);
  s.now.veg = kind;
  s.phase = 'fly';
  s.spent = s.still = 0;
  p.cry = false;
  tell(s, 'throw', { pot: p, kind, power });
  return true;
}

/** Lets the turn go by. */
export function pass(s) {
  if (s.phase !== 'aim') return;
  s.moves.push([s.hops, null, 0, 0, s.who]);
  s.phase = 'fly';
  s.spent = s.still = 0;
}

/** One step of 1/60 s. */
export function step(s) {
  if (s.phase === 'over') return;
  for (const p of s.pots) if (!p.out) movePot(s, p);
  // Two pots in one pit may shove each other for ever, and nobody can throw until all are at rest: so after three seconds
  // with nothing else moving they stop shoving, and after eight they stand where they are.
  s.restless = s.veg.length || s.chunks.length || s.pots.every((p) => p.out || (p.rest && !p.flee)) ? 0 : s.restless + 1;
  if (s.restless < 3 * HZ) part(s);
  else if (s.restless > 8 * HZ) for (const p of s.pots) { p.rest = true; p.vx = p.vy = p.air = p.age = p.flee = 0; }
  // What joins the list during the step, peas out of their pod, moves from the next.
  for (let i = s.veg.length - 1; i >= 0; i--) if (!moveVeg(s, s.veg[i])) s.veg.splice(i, 1);
  if (s.chunks.length) s.chunks = s.chunks.filter((c) => moveChunk(s, c));
  if (s.dirty) { loosen(s); wake(s); }
  moveCat(s);

  if (s.phase === 'aim') {
    // Hopped to pieces before it threw.
    if (canAct(s) && !thrower(s).hp) pass(s);
    return;
  }
  s.spent++;
  const moving = s.veg.length || s.chunks.length || s.pots.some((p) => !p.out && (!p.rest || p.flee));
  if (moving && s.spent < 60 * 25) { s.still = 0; return; }
  if (++s.still < (s.wait || 26)) return;
  // All is still. Who has nothing left goes to pieces, one after another.
  s.still = s.wait = 0;
  const broken = s.pots.find((p) => !p.out && p.hp <= 0);
  if (broken) {
    broken.out = true;
    if (broken.side !== s.now.side) s.now.smashed.push(broken.id);
    else s.now.lost = broken.id;
    s.wait = 55;
    tell(s, 'smash', { pot: broken });
    return;
  }
  s.log.push(s.now);
  const alive = [0, 1].map((side) => living(s, side).length);
  if (alive[0] && alive[1]) return nextTurn(s);
  s.phase = 'over';
  s.winner = alive[0] ? 0 : alive[1] ? 1 : -1;
  tell(s, 'over');
}

function moveCat(s) {
  const { cat } = s;
  if (cat.away) return;
  // Cats land on their feet, however far the wall drops.
  const top = topAt(s, cat.x);
  if (cat.y < top) { cat.vy += G * DT; cat.y = Math.min(top, cat.y + cat.vy * DT); if (cat.y === top) cat.vy = 0; } else cat.y = top;
}

/** Plays on until somebody has to choose, or it is over. */
export function settle(s) {
  while (s.phase !== 'over' && !canAct(s)) step(s);
  return s;
}

/** The match as it stood at one of its turns, with the pot that threw then to throw, before its hops: for showing a throw again. */
export function turnOf(seed, first, moves, turn) {
  const s = replay(seed, first, moves, turn);
  choose(s, moves[turn][4]);
  return s;
}

/** How far a pot in tears wavers from its aim, in degrees, as the milliseconds go by. */
export const sway = (pot, ms) => (pot.cry ? Math.sin(ms / 330) * 6 + Math.sin(ms / 170) * 2.5 : 0);

/** Plays a match from its moves, up to `turns` of them. */
export function replay(seed, first, moves, turns = moves.length) {
  const s = newMatch(seed, first);
  for (const [hops, kind, angle, power, who] of moves.slice(0, turns)) {
    const at = s.moves.length;
    choose(s, who);
    for (const way of hops) { hop(s, way); settle(s); }
    // A pot that hopped to pieces has passed already.
    if (s.phase === 'over' || s.moves.length > at) continue;
    if (kind) throwVeg(s, kind, angle, power);
    else pass(s);
    settle(s);
  }
  s.events.length = 0;
  return s;
}

export { AIR, BED, BRICK, CELL, GH, GRASS, GW, H, LEAF, MID, POT_R, SOIL, W, WOOD, pick, random };
