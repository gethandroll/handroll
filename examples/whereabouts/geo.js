// The map laid flat, in kilometres, and what a finger on it means. No page and no canvas here, so a test can tap every place.

const RAD = Math.PI / 180;
const EARTH = 6371;

/**
 * A flat map round one point, true to size (Lambert's azimuthal equal-area): a region keeps its shape wherever it lies, and the
 * Pacific joins up at 180 degrees. Null for the far side of the earth, which such a map pulls out of shape.
 */
export function around([lon0, lat0]) {
  const [sin0, cos0] = [Math.sin(lat0 * RAD), Math.cos(lat0 * RAD)];
  return (lon, lat) => {
    const l = (lon - lon0) * RAD;
    const [sin, cos] = [Math.sin(lat * RAD), Math.cos(lat * RAD)];
    const c = sin0 * sin + cos0 * cos * Math.cos(l);
    if (c < -0.55) return null;
    const k = EARTH * Math.sqrt(2 / (1 + c));
    return [k * cos * Math.sin(l), -k * (cos0 * sin - sin0 * cos * Math.cos(l))];
  };
}

/** The meridian in the middle of the world map: its pieces then meet in the Bering Strait, and no country is cut. */
const MIDDLE = 11;
/** How far it is once round the world map. */
const ROUND_THE_WORLD = 2 * Math.PI * EARTH * Math.SQRT1_2;
/**
 * The whole world on a cylinder (Gall's stereographic), so that it goes round sideways without an end and can stand as high as a phone.
 * True at 45 degrees: Europe is a little wide, the tropics a little narrow, and Greenland too big, but far less so than on Mercator's.
 */
export const world = (lon, lat) => [EARTH * (lon - MIDDLE) * RAD * Math.SQRT1_2, -EARTH * (1 + Math.SQRT1_2) * Math.tan((lat * RAD) / 2)];
/** What lies past the map's western edge belongs at its eastern one, whole. */
const onto = (lon) => (lon < MIDDLE - 180 ? 360 : 0);

/** The longest step along a line, in degrees, that is drawn straight: a border along a parallel is a curve on these maps. */
const STEP = 2;

/** A line of x, y, x, y in degrees, laid flat. Null when a part of it cannot be. */
function flat(line, project, shift) {
  const out = [];
  let [a, b] = [line[0] + shift, line[1]];
  for (let i = 0; i < line.length; i += 2) {
    const [x, y] = [line[i] + shift, line[i + 1]];
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(x - a), Math.abs(y - b)) / STEP));
    for (let s = 1; s <= steps; s++) {
      const p = project(a + ((x - a) * s) / steps, b + ((y - b) * s) / steps);
      if (!p) return null;
      out.push(p[0], p[1]);
    }
    [a, b] = [x, y];
  }
  return Float32Array.from(out);
}

function boxOf(line, box = [Infinity, Infinity, -Infinity, -Infinity]) {
  for (let i = 0; i < line.length; i += 2) {
    box[0] = Math.min(box[0], line[i]);
    box[1] = Math.min(box[1], line[i + 1]);
    box[2] = Math.max(box[2], line[i]);
    box[3] = Math.max(box[3], line[i + 1]);
  }
  return box;
}
const join = (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];

function inRing(r, x, y) {
  let inside = false;
  for (let i = 0, k = r.length - 2; i < r.length; k = i, i += 2) if (r[i + 1] > y !== r[k + 1] > y && x < ((r[k] - r[i]) * (y - r[i + 1])) / (r[k + 1] - r[i + 1]) + r[i]) inside = !inside;
  return inside;
}
/** How far a point is from a line, `reach` at the most. */
function toLine(line, x, y, reach) {
  let best = reach * reach;
  for (let i = 2; i < line.length; i += 2) {
    const [ax, ay] = [line[i - 2], line[i - 1]];
    const [dx, dy] = [line[i] - ax, line[i + 1] - ay];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
    const [ex, ey] = [ax + t * dx - x, ay + t * dy - y];
    best = Math.min(best, ex * ex + ey * ey);
  }
  return Math.sqrt(best);
}
/** On a map that goes round, `x` as it is nearest to a box: the same spot has many. */
const turned = (x, box, turn) => (turn ? x + turn * Math.round(((box[0] + box[2]) / 2 - x) / turn) : x);
const outside = (box, x, y, reach) => x < box[0] - reach || x > box[2] + reach || y < box[1] - reach || y > box[3] + reach;

/**
 * Every place, laid flat by `project`. Each has its polygons, the point inside it and `r`, how far that point is from the edge:
 * a measure of how well a finger fits.
 */
export function lay(atlas, project) {
  const shifted = project === world;
  const turn = shifted ? ROUND_THE_WORLD : 0;
  const shape = (polygons) =>
    polygons.flatMap((rings) => {
      const shift = shifted ? onto(rings[0][0]) : 0;
      const flatRings = rings.map((r) => flat(r, project, shift));
      return flatRings.includes(null) ? [] : [{ rings: flatRings, box: boxOf(flatRings[0]), turn }];
    });
  const spot = ([lon, lat]) => project(lon + (shifted ? onto(lon) : 0), lat);
  const land = (p) => {
    const polygons = shape(p.shape);
    const at = spot(p.at);
    if (!polygons.length || !at) return null;
    const home = polygons.find((q) => inPolygon(q, ...at)) ?? polygons[0];
    return { ...p, shape: undefined, at, polygons, r: Math.min(...home.rings.map((r) => toLine(r, ...at, 1e5))), box: polygons.map((q) => q.box).reduce(join), turn };
  };
  const line = (l) => {
    const points = flat(l, project, shifted ? onto(l[0]) : 0);
    return points ? [{ points, box: boxOf(points), turn }] : [];
  };
  return {
    /** How far it is once round, or 0 for a map with edges. */
    turn,
    spot,
    line,
    places: atlas.places.map(land).filter(Boolean),
    open: atlas.open.map(land).filter(Boolean),
    /** Areas that govern themselves inside a country: for the finger only, never drawn. */
    within: (atlas.within ?? []).map((a) => ({ ...a, polygons: shape(a.rings.map((r) => [r])) })),
    lakes: atlas.lakes.flatMap(line),
    borders: atlas.lines.filter((_, i) => atlas.uses[i] === 2).flatMap(line),
  };
}

const inPolygon = ({ rings, box, turn }, x0, y) => {
  const x = turned(x0, box, turn);
  return !outside(box, x, y, 0) && inRing(rings[0], x, y) && !rings.slice(1).some((r) => inRing(r, x, y));
};
export const isOn = (place, x, y) => place.polygons.some((q) => inPolygon(q, x, y));
/** From a point to the nearest land of a place, 0 on it, `reach` at the most. */
export function toPlace(place, x0, y, reach) {
  let best = reach;
  for (const q of place.polygons) {
    const x = turned(x0, q.box, q.turn);
    if (outside(q.box, x, y, best)) continue;
    if (inPolygon(q, x, y)) return 0;
    best = Math.min(best, toLine(q.rings[0], x, y, best));
  }
  return best;
}
/** From a point to a spot. */
const toSpot = ([a, b], x, y, turn) => Math.hypot(a - turned(x, [a, b, a, b], turn), b - y);

// ---- rings round what is too small for a finger ----

/** In pixels: a place whose middle is nearer its edge than this gets rings. */
const SMALL = 3.4;
/** The radius of a ring, where there is room for it. */
const RING = 11;
/** The smallest ring, where neighbours crowd. */
const LEAST = 3.5;
/** Islands of one place within a circle of this radius share a ring. */
const TOGETHER = 20;
/** What reaches this far from its middle is plain to see, however thin, and needs no ring: Togo, Slovenia. */
const PLAIN = 8;

const half = (box) => Math.hypot(box[2] - box[0], box[3] - box[1]) / 2;
export const isSmall = (place, scale) => place.r * scale < SMALL;

/** Rings for the small ones among `places` at a scale in pixels a kilometre: { place, x, y, r }, in kilometres, none over another's. */
export function ringsAt(places, scale) {
  const rings = [];
  for (const place of places) {
    if (!isSmall(place, scale)) continue;
    const mine = [];
    for (const { box } of place.polygons) {
      const near = mine.find((m) => half(join(m.box, box)) * scale < TOGETHER);
      if (near) Object.assign(near, { box: join(near.box, box), widest: Math.max(near.widest, half(box)) });
      else mine.push({ box, widest: half(box) });
    }
    if (mine.some(({ widest }) => widest * scale > PLAIN)) continue;
    for (const { box } of mine) {
      rings.push({ place, turn: place.turn, x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2, r: Math.max(RING, half(box) * scale + 4) / scale });
    }
  }
  const room = rings.map((a) => Math.min(...rings.filter((b) => b.place !== a.place).map((b) => Math.hypot(a.x - b.x, a.y - b.y) / 2), Infinity));
  rings.forEach((ring, i) => (ring.r = Math.max(LEAST / scale, Math.min(ring.r, room[i]))));
  return rings;
}

// ---- what a tap means ----

/** In pixels: how far from a small place, a dot or a line a tap still means it. */
export const REACH = 24;
/** Half the width of a thumb: a place smaller than that answers for this much round its middle. */
const THUMB = 14;
/** How far a thumb lands from what it aims at, at the most. */
const SLIP = 8;
/** Of two dots, the one asked counts when it is hardly farther off than the nearest. */
const BLUR = 3;
/** This near its middle, a small place is plainly meant. */
const DEAD = 4;
/** Two that are nearer the finger than this, one beside the other, cannot be told apart. */
const APART = 7;
/** How far apart two neighbours are to be on a closer view. */
const CLEAR = 40;
/** The closest view by hand, and the closest a map moves by itself, in pixels a kilometre: past that there is only one shore to see. */
export const CLOSEST = 14;
const NEAREST = 4;

/** The scale at which each of `crowd` has room for a thumb, or for a gap between it and its nearest neighbour among `all`. */
function closer(scale, crowd, all) {
  const need = crowd.map((p) => {
    const next = Math.min(...all.map((q) => (q === p ? Infinity : toSpot(q.at, ...p.at, p.turn))));
    return Math.min(THUMB / p.r, CLEAR / next);
  });
  return Math.max(scale * 1.8, Math.min(NEAREST, Math.max(...need)));
}

/**
 * What a tap at x, y (kilometres) means at `scale` while `target` is asked, `asked` being every code in play. One of
 *   { hit: code }     that place;
 *   { closer: scale } too many small ones lie under the finger to be fair: look closer first;
 *   { }               nothing is there.
 * The land under the finger decides, and a place smaller than a thumb answers for the reach of a slip round its middle, but only when it
 * is the one asked and no other's middle is nearer: so it never takes a tap from the neighbour that was asked.
 */
export function onLand(places, open, x, y, scale, target, asked) {
  const reach = REACH / scale;
  const claimed = open.find((p) => isOn(p, x, y));
  if (claimed) return { hit: claimed.claims.includes(target) ? target : claimed.code };
  const under = places.find((p) => isOn(p, x, y));
  if (under?.code === target) return { hit: target };
  const small = places.filter((p) => isSmall(p, scale) && (!asked || asked.has(p.code)));
  const near = small
    .map((p) => ({ p, d: toPlace(p, x, y, reach) * scale, middle: toSpot(p.at, x, y, p.turn) * scale }))
    .filter(({ d }) => d < REACH)
    .sort((a, b) => a.d - b.d || a.middle - b.middle);
  const [first] = near;
  const crowd = near.filter(({ d }) => first && d - first.d < APART);
  const goal = places.find((p) => p.code === target);
  const big = under && !isSmall(under, scale) ? under : null;
  if (goal && goal.r * scale < THUMB) {
    // A slip of the thumb from the middle of what is asked, unless the middle of another is as near.
    const off = toSpot(goal.at, x, y, goal.turn) * scale;
    const others = [...(under ? [under] : []), ...near.map(({ p }) => p)].filter((p) => p !== goal);
    if (off < SLIP && others.every((p) => toSpot(p.at, x, y, p.turn) * scale > off)) return { hit: target };
    // Its own ring, or one of its islands, with no other small one near.
    if (first?.p === goal && crowd.length === 1 && first.d < SLIP && !(big && toSpot(big.at, x, y, big.turn) * scale < DEAD)) return { hit: target };
  }
  if (crowd.length > 1 && scale < NEAREST && (!big || crowd.some(({ p }) => p === goal))) return { closer: closer(scale, crowd.map(({ p }) => p), small) };
  if (big) return { hit: big.code };
  const shore = places
    .map((p) => ({ p, d: isSmall(p, scale) ? Infinity : toPlace(p, x, y, THUMB / scale) * scale }))
    .reduce((a, b) => (b.d < a.d ? b : a), { d: THUMB });
  const found = first && first.d <= shore.d ? first : shore.p ? shore : null;
  return found ? { hit: found.p.code } : {};
}

/**
 * Where dots are drawn at a scale, `most` being the closest the map moves by itself. Two towns so near each other that even that view
 * leaves no room for a thumb between them, as Kinshasa and Brazzaville, stand apart, and `from` is the true spot of each.
 */
export function standing(dots, scale, most) {
  const taken = new Set();
  const out = new Map(dots.map((d) => [d, d]));
  for (const dot of dots) {
    if (taken.has(dot)) continue;
    const pack = dots.filter((d) => !taken.has(d) && toSpot(d.at, ...dot.at, dot.turn) * most < CLEAR);
    for (const d of pack) taken.add(d);
    const wide = Math.max(...pack.map((d) => toSpot(d.at, ...dot.at, dot.turn)));
    // On one spot nothing can part them, and either counts.
    if (pack.length < 2 || wide * CLOSEST < APART || wide * scale > CLEAR) continue;
    const middle = [0, 1].map((i) => pack.reduce((sum, d) => sum + d.at[i], 0) / pack.length);
    const round = pack.map((d) => ({ d, angle: Math.atan2(d.at[1] - middle[1], d.at[0] - middle[0]) })).sort((a, b) => a.angle - b.angle);
    const radius = Math.max(17, 17 / Math.sin(Math.PI / Math.max(pack.length, 2))) / scale;
    round.forEach(({ d }, i) => {
      const angle = round[0].angle + (2 * Math.PI * i) / pack.length;
      out.set(d, { ...d, at: [middle[0] + Math.cos(angle) * radius, middle[1] + Math.sin(angle) * radius], from: d.at });
    });
  }
  return [...out.values()];
}
/** How close the map moves by itself for dots, `home` being the scale it starts at. */
export const mostFor = (home) => Math.min(CLOSEST, Math.max(0.5, home * 20));

/** What a tap means among dots: { code, at }, as `standing` gives them. Two on one spot both count, for no view can part them. */
export function onDots(dots, x, y, scale, target, most = CLOSEST) {
  const near = dots
    .map((dot) => ({ dot, d: toSpot(dot.at, x, y, dot.turn) * scale }))
    .filter(({ d }) => d < REACH + 4)
    .sort((a, b) => a.d - b.d);
  const [first] = near;
  if (!first) return {};
  const goal = near.find(({ dot }) => dot.code === target);
  const same = goal && toSpot(goal.dot.at, ...first.dot.at, first.dot.turn) * CLOSEST < APART;
  if (same || (goal && goal.d - first.d < BLUR && first.d > DEAD)) return { hit: target };
  const crowd = near.map(({ dot }) => dot).filter((dot) => toSpot(dot.at, ...first.dot.at, dot.turn) * scale < THUMB);
  if (crowd.length > 1 && scale < most) {
    const gaps = crowd.slice(1).map((dot) => toSpot(dot.at, ...first.dot.at, dot.turn)).filter((gap) => gap * CLOSEST > APART);
    if (gaps.length) return { closer: Math.max(scale * 1.8, Math.min(most, CLEAR / Math.min(...gaps))) };
  }
  return { hit: first.dot.code };
}

/** The same for rivers: { code, lines: [{ points, box }] }. Where two meet, both are under the finger, and either counts. */
export function onRivers(rivers, x0, y, scale, target, fair) {
  const reach = REACH / scale;
  const toRiver = (river) =>
    river.lines.reduce((best, l) => {
      const x = turned(x0, l.box, l.turn);
      return outside(l.box, x, y, best) ? best : Math.min(best, toLine(l.points, x, y, best));
    }, reach);
  const near = rivers
    .map((river) => ({ river, d: toRiver(river) }))
    .filter(({ d }) => d < reach)
    .sort((a, b) => a.d - b.d);
  const [first, second] = near;
  if (!first) return {};
  if (second && (second.d - first.d) * scale < APART) {
    if (scale < fair) return { closer: Math.min(fair, scale * 4) };
    if (near.some(({ river, d }) => river.code === target && (d - first.d) * scale < APART)) return { hit: target };
  }
  return { hit: first.river.code };
}

// ---- where a round looks ----

/**
 * Where each region's map is centred, and the spots its start must show, in degrees: the far ends of what is asked. Big countries may run
 * out of the picture, as the east of Russia and the north of Canada do, for a finger finds them all the same. `wide` when every
 * inhabited place is asked.
 */
const VIEWS = {
  africa: { at: [18, 2], show: [[-25.4, 16], [61, -20], [10, 37.4], [20, -34.9]] },
  europe: { at: [14, 52], show: [[-24.4, 65.5], [-9.5, 38.7], [23.5, 34.9], [40, 48.5], [25, 71]] },
  asia: { at: [88, 28], show: [[31, 39], [35, 30], [141.8, 39], [127, -9.5], [100, -8], [70, 55]] },
  north: { at: [-88, 32], show: [[-122, 47], [-117, 32.5], [-59.4, 13.2], [-80, 7.2], [-90, 62]], wide: [[-122, 47], [-117, 32.5], [-59.4, 13.2], [-80, 7.2], [-52, 65], [-45, 72]] },
  caribbean: { at: [-70, 18], show: [[-82.8, 22.8], [-59.4, 13.1], [-78, 26.9], [-61.5, 10]], wide: [[-82.8, 22.8], [-59.4, 13.1], [-78, 26.9], [-61.5, 10]] },
  south: { at: [-60, -22], show: [[-81.3, -5], [-34.8, -7], [-72, 12.5], [-68, -55.5]] },
  oceania: { at: [168, -14], show: [[121, -28], [-170.8, -14], [172, 14.5], [168, -46.9], [146, -43.6]], wide: [[96, -12], [-128.5, -25], [172, 18], [168, -46.9], [146, -43.6]] },
};
export function viewOf(region, all) {
  if (region === 'world') return { project: world, show: [-0.5 * ROUND_THE_WORLD, world(0, 77)[1], 0.5 * ROUND_THE_WORLD, world(0, -55.5)[1]] };
  const { at, show, wide = show } = VIEWS[region];
  const project = around(at);
  return { project, show: boxOf((all ? wide : show).flatMap((p) => project(...p))) };
}
/**
 * A big country can have its middle out of the start's picture, as Russia has in Europe. There it is named and pointed at in the widest part
 * that is seen: gives the places with such middles moved.
 */
export function middled(places, show) {
  return places.map((p) => {
    const [x, y] = p.at;
    const seen = ([a, b]) => a > show[0] && a < show[2] && b > show[1] && b < show[3];
    if (seen([x, y])) return p;
    // Of islands far apart, one that is seen: Kiribati has both.
    let best = p;
    const isle = p.polygons.map(({ box }) => [(box[0] + box[2]) / 2, (box[1] + box[3]) / 2]).find(seen);
    if (isle) best = { ...p, at: isle, r: p.r / 2 };
    for (let i = 1; i < 16; i++)
      for (let j = 1; j < 16; j++) {
        const at = [show[0] + ((show[2] - show[0]) * i) / 16, show[1] + ((show[3] - show[1]) * j) / 16];
        const home = p.polygons.find((q) => inPolygon(q, ...at));
        if (!home) continue;
        // Beside the edge will do, so that its name keeps off its neighbours.
        const edge = 2.5 * Math.min(at[0] - show[0], show[2] - at[0], at[1] - show[1], show[3] - at[1]);
        const r = Math.min(edge, ...home.rings.map((ring) => toLine(ring, ...at, 1e5)));
        if (r > best.r || best === p) best = { ...p, at, r };
      }
    return best;
  });
}
/** The view for a set of one's own: round its middle, no closer than a town and its neighbours. */
export function viewRound(points) {
  let [x, y, z] = [0, 0, 0];
  for (const [lon, lat] of points) {
    x += Math.cos(lat * RAD) * Math.cos(lon * RAD);
    y += Math.cos(lat * RAD) * Math.sin(lon * RAD);
    z += Math.sin(lat * RAD);
  }
  const length = Math.hypot(x, y, z);
  const middle = [Math.atan2(y, x) / RAD, Math.asin(z / (length || 1)) / RAD];
  const project = length < points.length * 0.2 ? null : around(middle);
  const spots = project && points.map((p) => project(...p));
  // Spread over the whole earth, they need the map of it.
  if (!spots || spots.some((p) => !p || Math.hypot(...p) > EARTH * 1.45)) return viewOf('world');
  const box = boxOf(spots.flat());
  const wide = Math.max(box[2] - box[0], box[3] - box[1]);
  // One spot alone is shown with enough land and sea round it to know where it lies.
  const pad = wide < 1 ? 300 : Math.max(60, 0.12 * wide);
  return { project, show: [box[0] - pad, box[1] - pad, box[2] + pad, box[3] + pad] };
}
