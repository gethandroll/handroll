// The country. One number makes all of it: the coast, the rivers, the hills, the woods and where each town will stand.
// Nothing here knows the screen or the clock, so the same number is the same country on every phone.
//
// The ground is a field of numbers on a grid. Its whole part is a terrace of the paper model that is drawn: below 0 is
// water, 0 is low ground that floods, 1 is the plain, 2 and 3 are uplands that a railway climbs, and from 4 up it is
// mountain, which only a tunnel passes.

export const W = 32; // the country's width and depth, in units; a house is about half a unit wide
export const D = 60;
export const STEP = 0.5;
export const COLS = W / STEP + 1;
export const ROWS = D / STEP + 1;
/** How high each terrace stands. */
export const TERRACE = [0.14, 0.42, 0.86, 1.4, 2.05, 2.8, 3.6, 4.5];
export const PLAIN = 1;
export const UPLAND = 2;
export const MOUNTAIN = 4;
export const MOST_TOWNS = 22;

/** What a town is known for. People ask to go to a kind of place, never to one town. */
export const KINDS = ['village', 'market', 'mill', 'harbour', 'castle', 'fair'];
export const [VILLAGE, MARKET, MILL, HARBOUR, CASTLE, FAIR] = [0, 1, 2, 3, 4, 5];

/** Numbers in [0, 1) from a seed. `state` is the whole of it, so a stream can be saved and taken up again. */
export function stream(seed) {
  const r = () => {
    r.state = (r.state + 0x6d2b79f5) | 0;
    let t = Math.imul(r.state ^ (r.state >>> 15), 1 | r.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  r.state = seed | 0;
  return r;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (t) => t * t * (3 - 2 * t);

/** Soft noise in [-1, 1], about one swell a unit. */
function noise(seed) {
  const at = (i, j) => {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(seed, 1274126177);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
  };
  return (x, y) => {
    const i = Math.floor(x);
    const j = Math.floor(y);
    const u = smooth(x - i);
    const v = smooth(y - j);
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

const SHAPES = ['island', 'coast', 'lakes', 'strait', 'bay', 'delta'];
const WORD = { island: 'Isle', coast: 'Shore', lakes: 'Lakes', strait: 'Sound', bay: 'Bay', delta: 'Delta' };
export const THEMES = ['clover', 'saffron', 'heather', 'fjord', 'lagoon', 'maple'];

const FIRST = ['Apple', 'Bramble', 'Clover', 'Dapple', 'Elder', 'Finch', 'Goose', 'Hazel', 'Ivy', 'Jack', 'Kettle', 'Lark', 'Marrow', 'Nettle', 'Otter', 'Plum', 'Quince', 'Robin', 'Sorrel', 'Thistle', 'Umber', 'Velvet', 'Wren', 'Yarrow', 'Bell', 'Button', 'Copper', 'Honey', 'Juniper', 'Lantern', 'Mallow', 'Pepper', 'Saddle', 'Tansy', 'Whistle'];
const LAST = {
  any: ['by', 'ham', 'ton', 'wick', 'stow', 'ley', 'combe', 'worth', 'dale', 'field', 'thorpe', 'bury'],
  3: ['mouth', 'haven', 'sands', 'quay', 'staithe', 'port'],
  4: ['crag', 'keep', 'mount', 'tor', 'fell', 'castle'],
};

/** A river as a chain of points, from one side of the country to another or from a hill to the sea. */
function river(r, from, to, wander) {
  const n = noise(Math.floor(r() * 1e9));
  const steps = 40;
  const dx = to[0] - from[0];
  const dz = to[1] - from[1];
  const len = Math.hypot(dx, dz);
  return Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const side = n(t * len * 0.09, 0.5) * wander * Math.min(1, 4 * t + 0.3, 4 * (1 - t) + 0.3);
    return [from[0] + dx * t - (dz / len) * side, from[1] + dz * t + (dx / len) * side];
  });
}

/** How far a point lies from a chain of points. */
export function chainDistance(chain, x, z) {
  let best = Infinity;
  for (let i = 0; i + 1 < chain.length; i++) {
    const [ax, az] = chain[i];
    const dx = chain[i + 1][0] - ax;
    const dz = chain[i + 1][1] - az;
    const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const ex = ax + dx * t - x;
    const ez = az + dz * t - z;
    const d = ex * ex + ez * ez;
    if (d < best) best = d;
  }
  return Math.sqrt(best);
}

/** One try at a country. `makeCountry` keeps the first that is fair. */
function attempt(seed) {
  const r = stream(seed);
  const shape = SHAPES[Math.floor(r() * SHAPES.length)];
  const theme = THEMES[Math.floor(r() * THEMES.length)];
  const far = noise(Math.floor(r() * 1e9));
  const near = noise(Math.floor(r() * 1e9));
  const flip = r() < 0.5 ? -1 : 1;
  const tilt = (r() - 0.5) * 16;

  // Which sides are sea, and how far in it comes.
  const sea = { w: 0, e: 0, n: 0, s: 0 };
  if (shape === 'island') Object.assign(sea, { w: 2.2, e: 2.2, n: 3.6, s: 3.6 });
  if (shape === 'coast') sea[flip < 0 ? 'w' : 'e'] = 4.6;
  if (shape === 'bay' || shape === 'delta') sea[r() < 0.5 ? 'n' : 's'] = 6;

  const rivers = [];
  const side = () => (r() - 0.5) * 30;
  if (shape === 'strait') rivers.push({ chain: river(r, [-W / 2 - 2, flip * 11 + tilt / 2], [W / 2 + 2, flip * 11 - tilt / 2], 6), half: 1.45 });
  else if (shape === 'delta') {
    const z = sea.n ? -D / 2 : D / 2;
    const fork = [(r() - 0.5) * 8, z * 0.25];
    rivers.push({ chain: river(r, [flip * 5, -z - Math.sign(z)], fork, 5), half: 0.75 });
    rivers.push({ chain: river(r, fork, [-9, z + Math.sign(z)], 4), half: 0.7 });
    rivers.push({ chain: river(r, fork, [9, z + Math.sign(z)], 4), half: 0.7 });
  } else {
    rivers.push({ chain: river(r, [-W / 2 - 1, side() * 0.7], [W / 2 + 1, side() * 0.7], 9), half: 0.8 });
    if (r() < 0.55) rivers.push({ chain: river(r, [(r() - 0.5) * 18, -D / 2 - 1], [(r() - 0.5) * 18, D / 2 + 1], 10), half: 0.65 });
  }
  const lakes = [];
  const wet = shape === 'lakes' ? 4 : r() < 0.5 ? 1 : 0;
  for (let i = 0; i < wet; i++) lakes.push({ x: (r() - 0.5) * 24, z: (r() - 0.5) * 48, rx: 1.8 + r() * 2.2, rz: 1.8 + r() * 2.6 });
  if (shape === 'bay') lakes.push({ x: flip * 5, z: (sea.n ? -1 : 1) * 17, rx: 5, rz: 9 });

  // Mountains stand in the open, so there is a way round each.
  const hills = [];
  const wanted = 4 + Math.floor(r() * 3);
  for (let tries = 0; hills.length < wanted && tries < 90; tries++) {
    const big = hills.length < 2;
    const hill = { x: (r() - 0.5) * 25, z: (r() - 0.5) * 50, size: big ? 4.4 + r() * 1.8 : 2.6 + r() * 1.6, high: big ? 4.7 + r() * 2.4 : 1.6 + r() * 1.7, long: 0.75 + r() * 0.6, turn: r() * Math.PI };
    if (hills.some((h) => Math.hypot(h.x - hill.x, h.z - hill.z) < h.size + hill.size + 1)) continue;
    if (rivers.some((v) => chainDistance(v.chain, hill.x, hill.z) < hill.size * 0.75 + 1)) continue;
    if (Math.hypot(hill.x, hill.z) < hill.size + 3) continue;
    hills.push(hill);
  }

  const ground = new Float32Array(COLS * ROWS);
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++) {
      const x = i * STEP - W / 2;
      const z = j * STEP - D / 2;
      let f = 1.5 + 0.22 * far(x * 0.16, z * 0.16);
      for (const h of hills) {
        const c = Math.cos(h.turn);
        const s = Math.sin(h.turn);
        const u = ((x - h.x) * c + (z - h.z) * s) / h.long;
        const v = (z - h.z) * c - (x - h.x) * s;
        const d = Math.hypot(u, v) / h.size + 0.13 * near(x * 0.5, z * 0.5);
        if (d < 1) f += h.high * Math.min(0.86, smooth(1 - d));
      }
      const ragged = 1.5 * far(x * 0.21 + 9, z * 0.21) + 0.5 * near(x * 0.6, z * 0.6 + 5);
      const shore = Math.min(sea.w ? x + W / 2 - sea.w : 99, sea.e ? W / 2 - x - sea.e : 99, sea.n ? z + D / 2 - sea.n : 99, sea.s ? D / 2 - z - sea.s : 99) + ragged;
      f = Math.min(f, 0.4 + shore * 1.1);
      for (const v of rivers) {
        const d = chainDistance(v.chain, x, z) - v.half - 0.12 * near(x, z);
        f = Math.min(f, d < 0 ? d * 1.6 : d * 0.85);
      }
      for (const l of lakes) f = Math.min(f, (Math.hypot((x - l.x) / l.rx, (z - l.z) / l.rz) - 1 + 0.12 * near(x * 0.5, z * 0.5)) * Math.min(l.rx, l.rz) * 0.95);
      ground[j * COLS + i] = clamp(f, -2, 7.8);
    }

  const land = { shape, theme, ground, rivers, lakes, hills };
  land.piece = pieces(ground);
  land.woods = plantWoods(noise(Math.floor(r() * 1e9)), ground);
  land.towns = settle(r, land);
  land.name = `${FIRST[Math.floor(r() * FIRST.length)]} ${WORD[shape]}`;
  return land;
}

/** Numbers each stretch of country that a railway can cross without a bridge or a tunnel. Water and mountain are 0. */
function pieces(ground) {
  const piece = new Uint8Array(COLS * ROWS);
  let n = 0;
  const queue = new Int32Array(COLS * ROWS);
  for (let start = 0; start < piece.length; start++) {
    if (piece[start] || ground[start] < 0 || ground[start] >= MOUNTAIN || n === 255) continue;
    piece[start] = ++n;
    queue[0] = start;
    for (let head = 0, tail = 1; head < tail; head++) {
      const at = queue[head];
      const i = at % COLS;
      for (const next of [i > 0 ? at - 1 : -1, i < COLS - 1 ? at + 1 : -1, at - COLS, at + COLS])
        if (next >= 0 && next < piece.length && !piece[next] && ground[next] >= 0 && ground[next] < MOUNTAIN) {
          piece[next] = n;
          queue[tail++] = next;
        }
    }
  }
  return piece;
}

function plantWoods(n, ground) {
  const woods = new Uint8Array(COLS * ROWS);
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < COLS; i++) {
      const at = j * COLS + i;
      const f = ground[at];
      if (f > 1.12 && f < 4.6 && n(i * 0.075, j * 0.075) > (f >= UPLAND ? 0.08 : 0.24)) woods[at] = 1;
    }
  return woods;
}

const cell = (x, z) => clamp(Math.round((z + D / 2) / STEP), 0, ROWS - 1) * COLS + clamp(Math.round((x + W / 2) / STEP), 0, COLS - 1);

/** Where each town will stand, in the order they come, with what it is known for. Null when the country has no room. */
function settle(r, land) {
  const { ground, piece } = land;
  const near = (x, z, reach, test) => {
    for (let a = 0; a < 12; a++) {
      const px = x + Math.cos((a * Math.PI) / 6) * reach;
      const pz = z + Math.sin((a * Math.PI) / 6) * reach;
      if (Math.abs(px) < W / 2 && Math.abs(pz) < D / 2 && test(ground[cell(px, pz)])) return true;
    }
    return false;
  };
  const towns = [];
  const names = new Set();
  let home = 0;
  for (let n = 0; n < MOST_TOWNS; n++) {
    // The country opens from its middle outward, so that early lines are short and the view starts close.
    const wide = Math.min(W / 2 - 1.8, 6.2 + n * 0.95);
    const deep = Math.min(D / 2 - 2.2, 7.5 + n * 1.75);
    let best = null;
    for (let tries = 0; tries < 130; tries++) {
      const x = (r() * 2 - 1) * wide;
      const z = (r() * 2 - 1) * deep;
      const f = ground[cell(x, z)];
      if (f < 1.1 || f >= 3.9 || near(x, z, 0.9, (g) => g < 0.85 || g >= MOUNTAIN)) continue;
      const on = piece[cell(x, z)];
      if (n === 0) home = on;
      else if (n < 4 && on !== home) continue;
      const gap = Math.min(99, ...towns.map((t) => Math.hypot(t.x - x, t.z - z)));
      if (gap < (n < 12 ? 5.4 : 4.7) || (n > 0 && n < 4 && gap > 9.5)) continue;
      const wet = near(x, z, 1.9, (g) => g < 0);
      const high = f >= UPLAND;
      // Close to the others early, and anywhere there is room later.
      const score = r() * 5 - Math.abs(gap - 7) * 0.7 - (n < 8 && on !== home ? 3 : 0) + (wet ? (n > 3 && !towns.some((t) => t.kind === HARBOUR) ? 7 : 1.2) : 0) + (high ? 1 : 0);
      if (!best || score > best.score) best = { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, wet, high, score, piece: on };
      if (n === 0) break;
    }
    if (!best) {
      if (n < 16) return null;
      break;
    }
    const kind = kindFor(r, towns, best);
    let name;
    do {
      const last = LAST[kind] && r() < 0.8 ? LAST[kind] : LAST.any;
      name = FIRST[Math.floor(r() * FIRST.length)] + last[Math.floor(r() * last.length)];
    } while (names.has(name));
    names.add(name);
    towns.push({ x: best.x, z: best.z, kind, name, piece: best.piece, turn: Math.floor(r() * 1e6) });
  }
  return towns;
}

function kindFor(r, towns, { wet, high }) {
  const n = towns.length;
  if (n < 3) return [VILLAGE, MARKET, MILL][n];
  const have = (k) => towns.filter((t) => t.kind === k).length;
  if (wet && have(HARBOUR) < 1 + Math.floor(n / 7)) return HARBOUR;
  if (high && have(CASTLE) < 1 + Math.floor(n / 9)) return CASTLE;
  if (n >= 9 && !have(FAIR)) return FAIR;
  // Keeps the kinds in step with each other, so none has a single far town to serve the whole country for long.
  const share = [0.46, 0.27, 0.27];
  const want = share.map((s, k) => s * (n + 1) - have(k) + r() * 0.7);
  return want.indexOf(Math.max(...want));
}

/** What makes a country fair: a start without a bridge, and no more water to cross early than there are arches for. */
export function faults(land) {
  const { towns, ground } = land;
  if (!towns) return ['no room for the towns'];
  const wrong = [];
  const [a, b, c, d] = towns;
  if ([b, c, d].some((t) => t.piece !== a.piece)) wrong.push('the first four towns are not on one piece of ground');
  if (new Set(towns.slice(0, 9).map((t) => t.piece)).size > 3) wrong.push('the first nine towns need too many arches');
  const kinds = new Set(towns.map((t) => t.kind));
  if (!kinds.has(HARBOUR)) wrong.push('no harbour');
  if (kinds.size < 5) wrong.push('fewer than five kinds of place');
  let wet = 0;
  let high = 0;
  for (const f of ground) {
    if (f < 0) wet++;
    if (f >= MOUNTAIN) high++;
  }
  if (wet < ground.length * 0.06 || wet > ground.length * 0.42) wrong.push('too dry or too wet');
  if (high < ground.length * 0.008) wrong.push('no mountain');
  return wrong;
}

/** The country of a number, from 1 to 999,999. */
export function makeCountry(number) {
  let land;
  for (let n = 0; n < 200; n++) {
    land = attempt(Math.imul(number, 7919) + n * 104729);
    if (!faults(land).length) break;
  }
  return { number, ...land };
}

/** The ground at a point, read between the grid's corners as the model is cut. */
export function groundAt(land, x, z) {
  const u = clamp((x + W / 2) / STEP, 0, COLS - 1.001);
  const v = clamp((z + D / 2) / STEP, 0, ROWS - 1.001);
  const i = Math.floor(u);
  const j = Math.floor(v);
  const at = j * COLS + i;
  const g = land.ground;
  const a = u - i;
  const b = v - j;
  return (g[at] * (1 - a) + g[at + 1] * a) * (1 - b) + (g[at + COLS] * (1 - a) + g[at + COLS + 1] * a) * b;
}
export const levelAt = (land, x, z) => Math.floor(groundAt(land, x, z));
export const inWoods = (land, x, z) => land.woods[cell(x, z)] === 1;
export const onBoard = (x, z, margin = 0) => Math.abs(x) <= W / 2 - margin && Math.abs(z) <= D / 2 - margin;
/** How high the paper stands at a point; below 0 is water. */
export const heightAt = (land, x, z) => {
  const f = groundAt(land, x, z);
  return f < 0 ? -0.1 : TERRACE[Math.min(7, Math.floor(f))];
};
