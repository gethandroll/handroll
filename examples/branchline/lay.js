// Laying track: from the stroke of a thumb to a railway. A stroke is a wish, not a plan. The track keeps close to it, but it
// goes round a hill the thumb brushed past, crosses a river straight and once, and stays clear of the towns it does not
// serve. Where only a bridge or a tunnel will do, it takes one of the player's arches.
import { COLS, D, MOUNTAIN, ROWS, STEP, TERRACE, UPLAND, W, groundAt, inWoods } from './land.js';

const SPACING = 0.25; // between two samples of a surveyed track
export const WIDEST = 9; // the longest bridge or tunnel, in units
const REACH = 6.5; // how far from the stroke a way is looked for
const NEAR = 1.25; // two tracks closer than this would lie on each other
const DOOR = 1.3; // this near a town's middle they may, on their way under the platform
/** Inside this distance of a town's middle, tracks run into the station and no crossing needs a signal. */
export const THROAT = 1.7;

const MOVES = [];
for (let i = -2; i <= 2; i++)
  for (let j = -2; j <= 2; j++) if ((i || j) && !(i % 2 === 0 && j % 2 === 0)) MOVES.push([i, j, Math.hypot(i, j) * STEP]);

/** Points at even distances along a chain [x, z, x, z, …]. The ends stay where they are. */
export function even(pts, gap) {
  const at = [0];
  for (let i = 2; i < pts.length; i += 2) at.push(at.at(-1) + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
  const n = Math.max(1, Math.round(at.at(-1) / gap));
  const out = [];
  for (let k = 0, i = 0; k <= n; k++) {
    const s = (at.at(-1) * k) / n;
    while (i < at.length - 2 && at[i + 1] < s) i++;
    const t = at.length < 2 ? 0 : Math.min(1, (s - at[i]) / (at[i + 1] - at[i] || 1));
    const j = Math.min(i + 1, at.length - 1);
    out.push(pts[i * 2] + (pts[j * 2] - pts[i * 2]) * t, pts[i * 2 + 1] + (pts[j * 2 + 1] - pts[i * 2 + 1]) * t);
  }
  return out;
}

const EDGE = 0.2; // how much ground is kept between a track and the brink of water or mountain, in terraces
const brink = (f) => f < EDGE || f >= MOUNTAIN - EDGE;
const steep = (f) => (f < 0 ? 1 : f >= MOUNTAIN ? 2 : 0); // 1 needs a bridge, 2 a tunnel

// One set of arrays for every search: a stroke is laid again on each frame that the thumb moves.
const N = COLS * ROWS;
const cost = new Float64Array(N);
const came = new Int32Array(N);
const price = new Float32Array(N);
const gap = new Float32Array(N); // how far each cell is from the stroke, squared
const heap = new Int32Array(N * 8);
const rank = new Float64Array(N * 8);

/**
 * The cheapest way from one point to another near a stroke, as a rough chain, or null when there is none. `wet` is
 * whether water and mountain may be crossed at all.
 */
function search(land, from, to, stroke, busy, towns, wet) {
  price.fill(-1);
  const line = [from.x, from.z, ...stroke, to.x, to.z];
  const wish = even(line, 0.6);
  // What a unit of way costs in each cell the stroke comes near.
  const r = Math.ceil(REACH / STEP);
  gap.fill(Infinity);
  for (let k = 0; k < wish.length; k += 2) {
    const ci = Math.round((wish[k] + W / 2) / STEP);
    const cj = Math.round((wish[k + 1] + D / 2) / STEP);
    for (let j = Math.max(1, cj - r); j <= Math.min(ROWS - 2, cj + r); j++)
      for (let i = Math.max(1, ci - r); i <= Math.min(COLS - 2, ci + r); i++) {
        const dx = i * STEP - W / 2 - wish[k];
        const dz = j * STEP - D / 2 - wish[k + 1];
        const d = dx * dx + dz * dz;
        const at = j * COLS + i;
        if (d < gap[at]) gap[at] = d;
      }
  }
  for (let j = 1; j < ROWS - 1; j++)
    for (let i = 1; i < COLS - 1; i++) {
      const at = j * COLS + i;
      if (gap[at] > REACH * REACH) continue;
      const f = land.ground[at];
      const hard = steep(f);
      if (!wet && (hard || brink(f))) continue;
      const off = Math.max(0, Math.sqrt(gap[at]) - 0.35);
      price[at] = 1 + Math.min(16, 1.15 * off * off) + (hard === 2 ? 3 : hard ? 3.5 : brink(f) ? 2.5 : f >= UPLAND + 1 ? 1.1 : f >= UPLAND ? 0.5 : f < 1 ? 0.12 : 0);
      const x = i * STEP - W / 2;
      const z = j * STEP - D / 2;
      if (busy[at] && Math.hypot(x - from.x, z - from.z) > DOOR && Math.hypot(x - to.x, z - to.z) > DOOR) price[at] += busy[at];
      for (const t of towns) if (t !== from && t !== to && Math.abs(t.x - x) < 1.9 && Math.hypot(t.x - x, t.z - z) < 1.9) price[at] += 14;
    }

  const node = (p) => Math.min(ROWS - 2, Math.max(1, Math.round((p.z + D / 2) / STEP))) * COLS + Math.min(COLS - 2, Math.max(1, Math.round((p.x + W / 2) / STEP)));
  const start = node(from);
  const goal = node(to);
  if (price[goal] < 0) return null;
  cost.fill(Infinity);
  cost[start] = 0;
  came[start] = -1;
  let size = 0;
  const push = (at, v) => {
    if (size >= heap.length) return;
    let k = size++;
    while (k) {
      const up = (k - 1) >> 1;
      if (rank[up] <= v) break;
      heap[k] = heap[up];
      rank[k] = rank[up];
      k = up;
    }
    heap[k] = at;
    rank[k] = v;
  };
  push(start, 0);
  while (size) {
    const at = heap[0];
    const v = rank[0];
    size--;
    const last = heap[size];
    const w = rank[size];
    for (let k = 0; ; ) {
      let c = 2 * k + 1;
      if (c >= size) {
        heap[k] = last;
        rank[k] = w;
        break;
      }
      if (c + 1 < size && rank[c + 1] < rank[c]) c++;
      if (rank[c] >= w) {
        heap[k] = last;
        rank[k] = w;
        break;
      }
      heap[k] = heap[c];
      rank[k] = rank[c];
      k = c;
    }
    if (v > cost[at]) continue;
    if (at === goal) break;
    const i = at % COLS;
    const j = (at - i) / COLS;
    const was = steep(land.ground[at]);
    for (const [di, dj, len] of MOVES) {
      const a = i + di;
      const b = j + dj;
      if (a < 1 || b < 1 || a > COLS - 2 || b > ROWS - 2) continue;
      const next = b * COLS + a;
      if (price[next] < 0) continue;
      const now = steep(land.ground[next]);
      const c = v + ((price[at] + price[next]) / 2) * len + (now && now !== was ? 6 : 0);
      if (c < cost[next]) {
        cost[next] = c;
        came[next] = at;
        push(next, c);
      }
    }
  }
  if (cost[goal] === Infinity) return null;
  const way = [];
  for (let at = goal; at >= 0; at = came[at]) way.unshift((at % COLS) * STEP - W / 2, Math.floor(at / COLS) * STEP - D / 2);
  way[0] = from.x;
  way[1] = from.z;
  way[way.length - 2] = to.x;
  way[way.length - 1] = to.z;
  return way;
}

/** Takes the corners out of a rough way without letting it slip into water or a mountain, and pulls each bridge straight. */
function ease(land, way, busy) {
  const [ax, az, bx, bz] = [way[0], way[1], way.at(-2), way.at(-1)];
  /** Whether the track of others is here, away from both towns. */
  const full = (x, z) => busy[Math.round((z + D / 2) / STEP) * COLS + Math.round((x + W / 2) / STEP)] && Math.hypot(x - ax, z - az) > DOOR && Math.hypot(x - bx, z - bz) > DOOR;
  let p = even(way, 0.5);
  const kind = (x, z) => steep(groundAt(land, x, z));
  for (let round = 0; round < 26; round++)
    for (let i = 2; i < p.length - 2; i += 2) {
      const x = p[i] + ((p[i - 2] + p[i + 2]) / 2 - p[i]) * 0.5;
      const z = p[i + 1] + ((p[i - 1] + p[i + 3]) / 2 - p[i + 1]) * 0.5;
      if (brink(groundAt(land, x, z)) && !kind(p[i], p[i + 1])) continue;
      if (full(x, z) && !full(p[i], p[i + 1])) continue;
      p[i] = x;
      p[i + 1] = z;
    }
  p = even(p, 0.5);
  for (let i = 2; i < p.length - 2; ) {
    if (!kind(p[i], p[i + 1])) {
      i += 2;
      continue;
    }
    const a = i - 2;
    while (i < p.length - 2 && kind(p[i], p[i + 1])) i += 2;
    for (let k = a + 2; k < i; k += 2) {
      const t = (k - a) / (i - a);
      p[k] = p[a] + (p[i] - p[a]) * t;
      p[k + 1] = p[a + 1] + (p[i + 1] - p[a + 1]) * t;
    }
  }
  return even(p, 0.5).map((v) => Math.round(v * 100) / 100);
}

/** Marks the cells that the track of others takes, so that a new one lies beside it and crosses it once. `before` holds marks to add to. */
export function busyCells(legs, before = null) {
  const busy = before ? before.slice() : new Uint8Array(N);
  const r = Math.ceil(NEAR / STEP);
  for (const pts of legs)
    for (let k = 0; k < pts.length; k += 2) {
      const ci = Math.round((pts[k] + W / 2) / STEP);
      const cj = Math.round((pts[k + 1] + D / 2) / STEP);
      for (let j = Math.max(0, cj - r); j <= Math.min(ROWS - 1, cj + r); j++)
        for (let i = Math.max(0, ci - r); i <= Math.min(COLS - 1, ci + r); i++)
          if (Math.hypot(i * STEP - W / 2 - pts[k], j * STEP - D / 2 - pts[k + 1]) < NEAR) busy[j * COLS + i] = 6;
    }
  return busy;
}

/**
 * Lays one stretch of track from one place to another along a stroke [x, z, …].
 *
 * `free` is how many arches there are to spend. When the way as drawn needs more, a way round is used if there is one
 * near; if not, the way as drawn comes back with `short` set, to be shown and not built.
 * @returns {{ pts: number[], arches: number, short: boolean, round: boolean } | null}
 */
export function layLeg(land, from, to, stroke, { busy = new Uint8Array(N), towns = [], free = 0 } = {}) {
  const way = search(land, from, to, stroke, busy, towns, true);
  if (!way) return null;
  const pts = ease(land, way, busy);
  const { spans } = survey(land, pts);
  const wide = spans.some((s) => s.to - s.from > WIDEST);
  if (spans.length <= free && !wide) return { pts, arches: spans.length, short: false, round: false };
  const dry = search(land, from, to, stroke, busy, towns, false);
  if (dry) {
    const around = ease(land, dry, busy);
    if (!survey(land, around).spans.length) return { pts: around, arches: 0, short: false, round: true };
  }
  return { pts, arches: spans.length, short: true, round: false, wide };
}

/**
 * Measures a stretch as it will be built: even samples of its place and height, what lies under each, and its bridges and
 * tunnels. It depends on the points and the country alone, so only the points are kept.
 */
export function survey(land, pts) {
  const p = even(pts, SPACING);
  const n = p.length / 2;
  const x = new Float32Array(n);
  const z = new Float32Array(n);
  const y = new Float32Array(n);
  const f = new Float32Array(n);
  let len = 0;
  for (let i = 0; i < n; i++) {
    x[i] = p[i * 2];
    z[i] = p[i * 2 + 1];
    f[i] = groundAt(land, x[i], z[i]);
    if (i) len += Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]);
  }
  const gap = len / Math.max(1, n - 1);
  const spans = [];
  for (let i = 1; i < n - 1; ) {
    const hard = steep(f[i]);
    if (!hard) {
      i++;
      continue;
    }
    const a = i;
    while (i < n - 1 && steep(f[i]) === hard) i++;
    spans.push({ tunnel: hard === 2, a, b: i, from: a * gap, to: i * gap });
  }
  // The bed is a unit wide, so it lies on the highest ground under any part of it.
  for (let i = 0; i < n; i++) {
    const [a, b] = [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
    const long = Math.hypot(x[b] - x[a], z[b] - z[a]) || 1;
    let high = f[i];
    for (const w of [-0.55, -0.3, 0.3, 0.55]) high = Math.max(high, groundAt(land, x[i] - ((z[b] - z[a]) / long) * w, z[i] + ((x[b] - x[a]) / long) * w));
    y[i] = TERRACE[Math.max(0, Math.min(3, Math.floor(high)))];
  }
  for (const s of spans) {
    const ya = y[Math.max(0, s.a - 1)];
    const yb = y[Math.min(n - 1, s.b)];
    for (let i = s.a; i < s.b; i++) {
      const t = (i - s.a + 1) / (s.b - s.a + 1);
      y[i] = s.tunnel ? ya + (yb - ya) * t : Math.max(ya + (yb - ya) * t, 0.42);
    }
  }
  // An even grade: a bank carries the line up to each terrace before it, never through it.
  const floor = y.slice();
  for (let i = 0; i < n; i++) for (let k = Math.max(0, i - 5); k <= Math.min(n - 1, i + 5); k++) y[i] = Math.max(y[i], floor[k]);
  for (let round = 0; round < 3; round++) {
    const was = y.slice();
    for (let i = 0; i < n; i++) {
      let sum = 0;
      let many = 0;
      for (let k = -4; k <= 4; k++) {
        const j = Math.min(n - 1, Math.max(0, i + k));
        sum += was[j];
        many++;
      }
      y[i] = sum / many;
    }
  }
  for (let i = 0; i < n; i++) y[i] = Math.max(y[i], floor[i]);
  const ground = new Uint8Array(n); // what a train finds here: 1 a climb, 2 low ground, 4 woods, 8 a bridge, 16 a tunnel
  for (let i = 0; i < n; i++) {
    const hard = steep(f[i]);
    ground[i] = hard === 2 ? 16 : hard === 1 ? 8 : (f[i] >= UPLAND ? 1 : 0) | (f[i] < 1 ? 2 : 0) | (inWoods(land, x[i], z[i]) ? 4 : 0);
  }
  return { n, x, y, z, ground, len, gap, spans };
}

/**
 * Where stretches of track cross on the level. Each is `{ a, b, ka, kb, x, z }`: the places in `legs` of the two, and the
 * sample of each at the crossing. `legs` are `{ ends: [town, town], way: survey }`.
 */
export function crossings(legs, places) {
  const found = [];
  const boxes = legs.map(({ way }) => {
    let [l, r, t, b] = [99, -99, 99, -99];
    for (let i = 0; i < way.n; i++) {
      l = Math.min(l, way.x[i]);
      r = Math.max(r, way.x[i]);
      t = Math.min(t, way.z[i]);
      b = Math.max(b, way.z[i]);
    }
    return [l, r, t, b];
  });
  for (let a = 0; a < legs.length; a++)
    for (let b = a + 1; b < legs.length; b++) {
      const [A, B] = [boxes[a], boxes[b]];
      if (A[0] > B[1] || B[0] > A[1] || A[2] > B[3] || B[2] > A[3]) continue;
      const p = legs[a].way;
      const q = legs[b].way;
      const shared = legs[a].ends.filter((t) => legs[b].ends.includes(t)).map((t) => places[t]);
      let last = null;
      for (let i = 0; i + 2 < p.n; i += 2)
        for (let j = 0; j + 2 < q.n; j += 2) {
          if (Math.abs(p.x[i] - q.x[j]) > 1.2 || Math.abs(p.z[i] - q.z[j]) > 1.2) continue;
          const ux = p.x[i + 2] - p.x[i];
          const uz = p.z[i + 2] - p.z[i];
          const vx = q.x[j + 2] - q.x[j];
          const vz = q.z[j + 2] - q.z[j];
          const den = ux * vz - uz * vx;
          if (Math.abs(den) < 1e-6) continue;
          const wx = q.x[j] - p.x[i];
          const wz = q.z[j] - p.z[i];
          const s = (wx * vz - wz * vx) / den;
          const t = (wx * uz - wz * ux) / den;
          if (s < 0 || s >= 1 || t < 0 || t >= 1) continue;
          const x = p.x[i] + ux * s;
          const z = p.z[i] + uz * s;
          if ((p.ground[i] | q.ground[j]) & 16) continue; // under a mountain they pass at different depths
          if (shared.some((c) => Math.hypot(c.x - x, c.z - z) < THROAT)) continue;
          if (last && Math.hypot(last.x - x, last.z - z) < 1.5) continue;
          last = { a, b, ka: i + 2 * s, kb: j + 2 * t, x, z };
          found.push(last);
        }
    }
  return found;
}
