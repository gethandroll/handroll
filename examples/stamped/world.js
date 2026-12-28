// The world as a page to be moved under the finger. There are two: the ordinary flat map, north up and without an end to
// the east or west, taller than a strip because its sides lie off the screen; and four round charts, set out like the seals
// of a passport, each a view of the globe from its own side. Every length here is in units of a page, W wide and H high.
// No screen and no browser in this file.
import { open, places, unpack } from './atlas.js';
import { SELVES } from './selves.js';

const RAD = Math.PI / 180;
const TALL = 640; // how high the flat map and the seals are

// ---- the flat map: Tom Patterson's cylindrical projection of 2014, made to look right on a wall ----

const TOP = 84;
const BOTTOM = -86;
const rise = (lat) => {
  const a = lat * RAD;
  return a * (1.0148 + a ** 4 * (0.23185 + a * a * (-0.14499 + 0.02406 * a * a)));
};
const steep = (a) => 1.0148 + a ** 4 * (5 * 0.23185 + a * a * (-7 * 0.14499 + 9 * 0.02406 * a * a));
const SCALE = TALL / (rise(TOP) - rise(BOTTOM));
const ROUND = SCALE * 2 * Math.PI; // once round the world

/** `lon`, `lat`: what a chart is centred on. `reach`: how far it sees from there, in degrees of the globe. */
const chart = (name, x, y, r, lon, lat, reach) => ({ name, x, y, r, lon, lat, reach, scale: r / (2 * Math.tan((reach * RAD) / 2)), s: Math.sin(lat * RAD), c: Math.cos(lat * RAD) });
const seals = (a, b, c, d) => [
  chart('Europe, Africa and Asia', ...a, 58, 23, 83),
  chart('The Americas', ...b, -90, 10, 79),
  chart('Oceania', ...c, 172, -17, 59),
  chart('Antarctica', ...d, 0, -90, 44),
];
const PAGES = {
  flat: { flat: true, W: ROUND, H: TALL, charts: [{ name: 'The world', flat: true }] },
  seals: { W: 390, H: TALL, charts: seals([195, 191, 183], [129, 502, 121], [320, 434, 62], [320, 578, 53]) },
  // The same for a screen on its side.
  sealsWide: { W: 800, H: 372, charts: seals([190, 186, 175], [504, 206, 121], [708, 96, 74], [706, 282, 66]) },
};

/** Where a point of the globe lies on a chart, and the cosine of its distance from the middle. */
export function project(of, lon, lat) {
  if (of.flat) return [SCALE * (lon + 180) * RAD, SCALE * (rise(TOP) - rise(Math.max(BOTTOM, lat))), 1];
  const l = (lon - of.lon) * RAD;
  const [sin, cos] = [Math.sin(lat * RAD), Math.cos(lat * RAD)];
  const near = of.s * sin + of.c * cos * Math.cos(l);
  const f = (2 * of.scale) / Math.max(1 + near, 1e-6);
  return [of.x + f * cos * Math.sin(l), of.y - f * (of.c * sin - of.s * cos * Math.cos(l)), near];
}

/** The longitude and latitude of a point on a chart. */
export function globe(of, x, y) {
  if (of.flat) {
    const want = rise(TOP) - y / SCALE;
    let a = want;
    for (let i = 0; i < 8; i++) a -= (rise(a / RAD) - want) / steep(a);
    return [((((x / SCALE / RAD) % 360) + 360) % 360) - 180, a / RAD];
  }
  const [dx, dy] = [(x - of.x) / of.scale, (of.y - y) / of.scale];
  const d = Math.hypot(dx, dy);
  if (!d) return [of.lon, of.lat];
  const a = 2 * Math.atan(d / 2);
  const lat = Math.asin(Math.cos(a) * of.s + (dy * Math.sin(a) * of.c) / d);
  const lon = of.lon + Math.atan2(dx * Math.sin(a), d * of.c * Math.cos(a) - dy * of.s * Math.sin(a)) / RAD;
  return [((lon + 540) % 360) - 180, lat / RAD];
}

const SOUTH = ['AQ', 'BV', 'GS', 'HM', 'TF'];
const OCEANIA = ['Polynesia', 'Melanesia', 'Micronesia', 'Australia and New Zealand'];
const AMERICAS = ['Caribbean', 'Central America', 'Northern America', 'South America'];
/** The seal a place is on. */
const homeOf = (p) => (SOUTH.includes(p.code) ? 3 : ['CX', 'CC'].includes(p.code) ? 0 : OCEANIA.includes(p.region) ? 2 : AMERICAS.includes(p.region) ? 1 : 0);
/** Each place is on one seal, so that none is there twice. Only New Guinea, cut by a border, is whole on two. */
const guest = (p, chart, polygon) => (p.code === 'PG' && chart === 0) || (['ID', 'TL'].includes(p.code) && chart === 2 && polygon[0][0] > 129.5);

export const chartAt = (page, lon, lat) => {
  if (page.flat) return 0;
  let best = 0;
  let most = -Infinity;
  page.charts.forEach((of, i) => {
    const near = Math.acos(Math.min(1, Math.max(-1, project(of, lon, lat)[2]))) / RAD;
    if (of.reach - near > most) [best, most] = [i, of.reach - near];
  });
  return best;
};

/**
 * A shape on a chart: its rings as x, y, x, y. What lies past a round chart's edge is kept to a circle just outside it, as a
 * stereographic view of the far side of the globe is without end. `cuts` of a ring are the points whose line from the one
 * before is no coast: the shapes are cut at longitude 180 and at the pole.
 */
function laid(shape, of, shows) {
  const past = of.flat ? -2 : Math.cos((of.reach + 12) * RAD);
  const seen = of.flat ? -2 : Math.cos(of.reach * RAD);
  const far = of.flat ? 0 : 2 * of.scale * Math.tan(((of.reach + 12) * RAD) / 2);
  const out = [];
  for (const polygon of shape) {
    if (!shows(polygon)) continue;
    for (const ring of polygon) {
      const line = new Float32Array(ring.length);
      let inside = false;
      for (let i = 0, k = ring.length - 2; i < ring.length; k = i, i += 2) {
        let [x, y, near] = project(of, ring[i], ring[i + 1]);
        if (near > seen) inside = true;
        else if (near < past) {
          const d = Math.hypot(x - of.x, y - of.y) || 1;
          x = of.x + ((x - of.x) * far) / d;
          y = of.y + ((y - of.y) * far) / d;
        }
        line[i] = x;
        line[i + 1] = y;
        if ((Math.abs(ring[i]) > 179.99 && Math.abs(ring[k]) > 179.99) || (ring[i + 1] < -89.9 && ring[k + 1] < -89.9)) (line.cuts ??= new Set()).add(i);
      }
      if (inside) out.push(line);
    }
  }
  return out;
}

const box = (rings) => {
  const b = [Infinity, Infinity, -Infinity, -Infinity];
  for (const ring of rings)
    for (let i = 0; i < ring.length; i += 2) {
      if (ring[i] < b[0]) b[0] = ring[i];
      if (ring[i + 1] < b[1]) b[1] = ring[i + 1];
      if (ring[i] > b[2]) b[2] = ring[i];
      if (ring[i + 1] > b[3]) b[3] = ring[i + 1];
    }
  return b;
};

/** How far a point is from the edge of a shape. */
export function toEdge(rings, x, y) {
  let least = Infinity;
  for (const ring of rings)
    for (let i = 0, k = ring.length - 2; i < ring.length; k = i, i += 2) {
      const [ax, ay] = [ring[k], ring[k + 1]];
      const [dx, dy] = [ring[i] - ax, ring[i + 1] - ay];
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      const [ex, ey] = [ax + t * dx - x, ay + t * dy - y];
      const d = ex * ex + ey * ey;
      if (d < least) least = d;
    }
  return Math.sqrt(least);
}

export function within(rings, x, y) {
  let odd = false;
  for (const ring of rings)
    for (let i = 0, k = ring.length - 2; i < ring.length; k = i, i += 2) {
      const [a, b, c, d] = [ring[i], ring[i + 1], ring[k], ring[k + 1]];
      if (b > y !== d > y && x < ((c - a) * (y - b)) / (d - b) + a) odd = !odd;
    }
  return odd;
}

const lay = (page, thing, on) =>
  page.charts
    .map((of, chart) => ({ chart, rings: laid(thing.shape, of, (polygon) => !on || on(chart, polygon)) }))
    .filter((p) => p.rings.length)
    .map((p) => ({ ...p, box: box(p.rings) }));

// ---- how large a thing must be to be hit ----

export const RING = 11; // the ring round a small place, in pixels
const EASY = 3.6; // a place with this much room round its point needs no ring
export const CLOSEST = 700;

const made = new Map();
/** A page with everything on it, made when it is first asked for. */
export function pageOf(name) {
  if (made.has(name)) return made.get(name);
  const page = { name, ...PAGES[name] };
  made.set(name, page);
  /** Every place: its parts by chart, the point its stamp goes on, and `room`, how far that is from its edge. */
  page.spots = places.map((place) => {
    const home = page.flat ? 0 : homeOf(place);
    const [x, y] = project(page.charts[home], ...place.at);
    const parts = lay(page, place, page.flat ? null : (chart, polygon) => chart === home || guest(place, chart, polygon));
    const rings = parts.find((p) => p.chart === home).rings;
    const main = rings.filter((ring) => within([ring], x, y));
    const [a, b, c, d] = box(main.length ? main : rings);
    return { ...place, home, x, y, parts, room: toEdge(rings, x, y), wide: c - a, size: Math.max(c - a, d - b) };
  });
  page.spotOf = new Map(page.spots.map((spot) => [spot.code, spot]));
  page.undecided = open.map((area) => ({ ...area, parts: lay(page, area, page.flat ? null : (chart) => chart === 0) }));
  page.selves = SELVES.trim()
    .split('\n')
    .map((row) => {
      const [self, host, rings] = row.split('|');
      return { self, host, parts: lay(page, { shape: rings.split(' ').map((ring) => [unpack(ring)]) }, page.flat ? null : (chart) => chart === 0) };
    });
  for (const spot of page.spots) {
    /** The scale from which a place can be hit without a ring. */
    spot.large = EASY / spot.room;
    /** The scale from which it is ringed: no other place's point is then in the ring. */
    let least = Infinity;
    for (const other of page.spots) {
      if (other === spot || other.home !== spot.home) continue;
      const across = Math.abs(other.x - spot.x);
      least = Math.min(least, Math.hypot(page.flat ? Math.min(across, page.W - across) : across, other.y - spot.y));
    }
    spot.ringed = Math.min((2 * RING) / least, CLOSEST);
  }
  return page;
}
/** Whether a place wears a ring at a scale. */
export const ringed = (spot, k) => k >= spot.ringed && k < spot.large;
/** The ring is drawn only where the place itself is too small to see: a narrow one is hit in its middle all the same. */
export const shownRing = (spot, k) => ringed(spot, k) && spot.size * k < 14;
const hittable = (spot, k) => k >= Math.min(spot.ringed, spot.large);

/** Where a mark is on a page: a place's own point, or for a stamp of one's own the point it was given. */
export function placed(page, mark) {
  const spot = page.spotOf.get(mark.key);
  if (spot) return spot;
  const home = chartAt(page, ...mark.at);
  const [x, y] = project(page.charts[home], ...mark.at);
  return { x, y, home, room: 0, size: 0, wide: 0 };
}

// ---- the view: which part of the page is on the screen ----
// x, y: the point of the page in the middle of the screen. k: pixels to a unit. `fit` is k as the page opens, and `least`
// with all of it on show.

/** North is up in the middle of a seal and leans at its sides. Close up the page is turned until it is up again. */
export function lean(view) {
  const { page } = view;
  const of = page.charts[view.chart];
  const t = Math.min(1, Math.max(0, (view.k / view.fit - 1.6) / 2.4));
  if (page.flat || !t || view.chart === 3) return 0;
  const [lon, lat] = globe(of, view.x, view.y);
  const [x, y] = project(of, lon, Math.min(89.9, lat + 0.05));
  return -Math.atan2(x - view.x, view.y - y) * t * t * (3 - 2 * t);
}

const hold = (at, half, size) => (half * 2 >= size ? size / 2 : Math.min(size - half, Math.max(half, at)));
/** Keeps a view on the page: the whole page in the middle when it is small, inside one seal when it is near. */
export function kept(view) {
  const { page } = view;
  const v = { ...view, k: Math.min(CLOSEST, Math.max(view.least, view.k)) };
  const [w, h] = [v.w / v.k / 2, v.h / v.k / 2];
  if (page.flat) {
    v.x = ((v.x % page.W) + page.W) % page.W;
    if (w * 2 >= page.W * 0.999) v.x = page.W / 2;
    v.y = hold(v.y, h, page.H);
    return v;
  }
  const near = v.k / v.fit;
  if (near < 2.5) {
    v.x = hold(v.x, w * 0.8, page.W);
    v.y = hold(v.y, h * 0.8, page.H);
    v.chart = nearest(page, v.x, v.y);
  }
  if (near >= 1.6) {
    const of = page.charts[v.chart];
    const d = Math.hypot(v.x - of.x, v.y - of.y);
    if (d > of.r) [v.x, v.y] = [of.x + ((v.x - of.x) * of.r) / d, of.y + ((v.y - of.y) * of.r) / d];
  }
  v.turn = lean(v);
  return v;
}
function nearest(page, x, y) {
  if (page.flat) return 0;
  const gap = page.charts.map((of) => Math.hypot(x - of.x, y - of.y) - of.r);
  return gap.indexOf(Math.min(...gap));
}

/** The page as it opens: the seals all on show, the flat map as high as the screen with Europe and Africa in the middle. */
export function whole(w, h, page) {
  const least = Math.min(w / page.W, h / page.H);
  const fit = page.flat ? Math.max(w / page.W, h / page.H) : least;
  const [x, y] = page.flat ? project(page.charts[0], 22, 12) : [page.W / 2, page.H / 2];
  return kept({ page, x, y, k: fit, fit, least, w, h, chart: 0, turn: 0 });
}
export const furthest = (v) => kept({ ...v, x: v.page.W / 2, y: v.page.H / 2, k: v.least });

/** On the flat map a point is there again once round the world: the one nearest to the middle is meant. */
const round = (v, x) => (v.page.flat ? x + v.page.W * Math.round((v.x - x) / v.page.W) : x);
export const toScreen = (v, px, y) => {
  const x = round(v, px);
  const [dx, dy, c, s] = [(x - v.x) * v.k, (y - v.y) * v.k, Math.cos(v.turn), Math.sin(v.turn)];
  return [v.w / 2 + dx * c - dy * s, v.h / 2 + dx * s + dy * c];
};
export const toPage = (v, sx, sy) => {
  const [dx, dy, c, s] = [(sx - v.w / 2) / v.k, (sy - v.h / 2) / v.k, Math.cos(v.turn), Math.sin(v.turn)];
  return [v.x + dx * c + dy * s, v.y - dx * s + dy * c];
};

export function panned(v, dx, dy) {
  const [x, y] = toPage(v, v.w / 2 - dx, v.h / 2 - dy);
  return kept({ ...v, x, y });
}

/** Nearer or further, with the point of the page under (sx, sy) kept there. */
export function zoomed(v, k, sx = v.w / 2, sy = v.h / 2) {
  const [px, py] = toPage(v, sx, sy);
  let next = { ...v, k: Math.min(CLOSEST, Math.max(v.least, k)) };
  if (v.k / v.fit < 2.5) next.chart = nearest(v.page, px, py);
  // The page turns as its middle moves, so the middle is found in a few steps.
  for (let i = 0; i < 4; i++) {
    const [qx, qy] = toPage(next, sx, sy);
    next = { ...next, x: next.x + px - qx, y: next.y + py - qy };
    next.turn = lean(next);
  }
  return kept(next);
}

/** The view with a point of a chart in the middle. */
export const centred = (v, x, y, k, chart) => kept({ ...v, x, y, chart, k });

// ---- what a tap means ----

const FINGER = 14; // how far beside a thing a finger may come down
/**
 * What is under a finger: `{hit}` a place, `{open}` land that several countries claim, `{self}` one of the six places that
 * govern themselves inside another, `{nearer}` a view closer by, when places are too crowded there to tell which was meant,
 * or null for the open sea.
 */
export function tapped(v, sx, sy) {
  const { k, page } = v;
  const point = toPage(v, sx, sy);
  const y = point[1];
  let ring;
  let best = FINGER + 2;
  for (const spot of page.spots) {
    if (!ringed(spot, k)) continue;
    const [a, b] = toScreen(v, spot.x, spot.y);
    const d = Math.hypot(a - sx, b - sy);
    if (d < best) [ring, best] = [spot, d];
  }
  if (ring) return { hit: ring };
  const chart = page.flat ? 0 : page.charts.findIndex((of) => Math.hypot(point[0] - of.x, y - of.y) <= of.r);
  if (chart < 0) return null;
  const x = page.flat ? ((point[0] % page.W) + page.W) % page.W : point[0];
  const reach = FINGER / k;
  const near = [];
  for (const spot of page.spots)
    for (const part of spot.parts) {
      const [a, b, c, d] = part.box;
      if (part.chart !== chart || x < a - reach || x > c + reach || y < b - reach || y > d + reach) continue;
      const inside = within(part.rings, x, y);
      const gap = toEdge(part.rings, x, y) * k;
      if (inside || gap <= FINGER) near.push({ spot, inside, gap: inside ? 0 : gap });
    }
  const on = (thing) => thing.parts.some((p) => p.chart === chart && within(p.rings, x, y));
  const area = page.undecided.find(on);
  if (area && k > 3 * v.fit) return { open: area };
  if (!near.length) return null;
  near.sort((a, b) => a.gap - b.gap);
  const [first] = near;
  // Small neighbours that can be seen but not told apart by a finger. A speck nobody sees is not what was aimed at.
  const crowd = near.filter((n) => n !== first && n.gap < 4 && !hittable(n.spot, k) && n.spot.room * k > 2);
  const self = first.inside && page.selves.find((s) => s.host === first.spot.code && on(s));
  const hit = self ? { self } : { hit: first.spot };
  if (hittable(first.spot, k) && !crowd.length) return hit;
  // Near enough for the one most likely meant, but never so far in one go that the person loses where they are.
  const needs = [first, ...crowd].map((n) => Math.min(n.spot.large, n.spot.ringed)).find((need) => need > k);
  const to = Math.min(CLOSEST, k * 6, Math.max(k * 2.5, needs * 1.6));
  if (to <= k * 1.01) return hit;
  // What was aimed at comes towards the middle, where no message and no edge is in the way.
  return { nearer: panned(zoomed(v, to, sx, sy), (v.w / 2 - sx) * 0.7, (v.h / 2 - sy) * 0.7) };
}
