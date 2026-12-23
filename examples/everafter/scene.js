// From a page's record to a picture. `arrange` takes whatever a record holds and always gives a scene that can be drawn:
// words are understood by their synonyms and near spellings, what cannot be understood is left out, sizes and places are
// kept inside the book, and pieces that would hide one another are moved apart. It has no page, clock or chance: the same
// record gives the same picture.
import { CREAM, PAPER, bounds, box, cut, dark, el, lay, light, mix, move, rib, seedOf, shift, star, stream } from './paper.js';
import { ANIMALS } from './animals.js';
import { PIECES } from './pieces.js';
import { THINGS } from './things.js';
import { drawFigure, look } from './figures.js';
import { HALF, stage } from './places.js';

export const KIT = { ...PIECES, ...THINGS, ...ANIMALS };
export const ROWS = { sky: -1.9, back: -1.3, middle: -0.2, front: 1.02 };
export const WEATHERS = ['clear', 'snow', 'rain', 'leaves', 'fireflies', 'bubbles'];
const EDGE = HALF - 0.35; // no piece goes past this, left or right
const MOST = 9; // pieces a story may add to one page, beside the people

// ---------- words ----------

const norm = (v) => String(v ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9 -]/g, '').replace(/[-_]/g, ' ').trim();

/** How many letters must change to get from one word to the other. */
function apart(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** A finder: a word, one of its synonyms, its plural, a word inside a longer name, or a near spelling. Null for none. */
function finder(table) {
  const words = new Map();
  for (const [name, more] of Object.entries(table)) for (const w of [name, ...more]) if (!words.has(norm(w))) words.set(norm(w), name);
  return (value) => {
    const w = norm(value);
    if (!w || w.length > 60) return null;
    const one = (s) => words.get(s) ?? words.get(s.replace(/s$/, '')) ?? words.get(s.replace(/es$/, '')) ?? words.get(s.replace(/ies$/, 'y'));
    const hit = one(w) ?? w.split(' ').reverse().map(one).find(Boolean);
    if (hit) return hit;
    let best = null;
    let least = w.length > 7 ? 3 : w.length > 3 ? 2 : 1;
    for (const [k, name] of words) if (k.length > 3 && Math.abs(k.length - w.length) < least) {
      const d = apart(k, w);
      if (d < least) [least, best] = [d, name];
    }
    return best;
  };
}

const PLACE_WORDS = {
  sea: ['ocean', 'beach', 'harbour', 'harbor', 'river', 'lake', 'pond', 'island', 'shore', 'seaside', 'water'],
  underwater: ['under the sea', 'seabed', 'reef', 'deep', 'swimming pool', 'pool', 'bath'],
  woods: ['forest', 'wood', 'jungle', 'trees'],
  meadow: ['field', 'farm', 'garden', 'park', 'hill', 'hills', 'countryside', 'playground', 'grass', 'desert'],
  town: ['city', 'street', 'village', 'road', 'shops', 'station'],
  snow: ['mountain', 'mountains', 'ice', 'north pole', 'winter', 'snowy'],
  sky: ['clouds', 'space', 'above the clouds', 'air', 'moon', 'planet', 'stars'],
  room: ['bedroom', 'bed', 'house', 'home', 'kitchen', 'inside', 'indoors', 'school', 'nursery', 'living room', 'bathroom'],
};
export const findPlace = finder(PLACE_WORDS);
export const findPiece = finder(Object.fromEntries(Object.entries(KIT).map(([k, p]) => [k, p.words ?? []])));
const findLight = finder({ day: ['morning', 'noon', 'afternoon', 'daytime', 'sunny', 'midday'], dusk: ['evening', 'sunset', 'twilight'], night: ['midnight', 'dark', 'bedtime', 'nighttime', 'moonlight'], dawn: ['sunrise', 'daybreak'] });
const findWeather = finder({ clear: ['none', 'fine', 'sunny'], snow: ['snowy', 'snowing'], rain: ['rainy', 'raining', 'drizzle'], leaves: ['autumn', 'windy', 'petals', 'blossom'], fireflies: ['glow worms', 'sparkles', 'magic'], bubbles: [] });
const findRow = finder({ sky: ['top', 'above', 'air'], back: ['far', 'behind', 'background'], middle: ['mid', 'centre', 'center'], front: ['near', 'close', 'foreground'] });
const findPose = finder({ stand: ['standing', 'walk', 'walking'], wave: ['waving', 'hello'], cheer: ['jump', 'dance', 'dancing', 'happy', 'hug', 'arms up'], point: ['reach', 'reaching', 'look', 'give'], sit: ['sitting', 'seated'], sleep: ['asleep', 'sleeping', 'lie', 'lying'] });
const findColour = finder({ ...Object.fromEntries(Object.keys(PAPER).map((c) => [c, []])), yellow: ['gold', 'golden'], sky: ['light blue', 'pale blue'], navy: ['dark blue'], brown: ['tan'], sand: ['beige', 'cream'], purple: ['violet', 'lilac'], grey: ['gray', 'silver'], teal: ['turquoise'] });

const num = (v, lo, hi, or) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : or) : or);
const SIDE = { left: 2, right: 8, centre: 5, center: 5, middle: 5, 'far left': 0.5, 'far right': 9.5 };
const placeAt = (v, or) => (typeof v === 'string' && Object.hasOwn(SIDE, norm(v)) ? SIDE[norm(v)] : num(v, 0, 10, or));
const list = (v) => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : v ? [v] : []);
const MOST_READ = 40; // of a list in a record, which can hold thousands
const FIGURE = 1.2; // the people are a little larger than life

/** A page's record with every word settled. What it could not understand is in `lost`, for the checker. */
export function read(raw) {
  const s = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  const lost = [];
  const word = (find, value, or, what) => {
    if (value === undefined || value === null || value === '') return or;
    const hit = find(value);
    if (hit === null) lost.push([what, String(value).slice(0, 40)]);
    return hit ?? or;
  };
  const place = word(findPlace, s.place, 'meadow', 'place');
  const hour = word(findLight, s.light, 'night', 'light');
  const weather = word(findWeather, s.weather, 'clear', 'weather');
  const pieces = [];
  for (const [i, p] of list(s.pieces).slice(0, MOST_READ).entries()) {
    const o = p && typeof p === 'object' ? p : { piece: p };
    const piece = word(findPiece, o.piece ?? o.name, null, 'piece');
    if (!piece) continue;
    const own = KIT[piece];
    const row = own.row === 'sky' ? 'sky' : word(findRow, o.row, own.row, 'row');
    pieces.push({
      piece, row: row === 'sky' && own.row !== 'sky' && !own.flies ? own.row : row, at: placeAt(o.at, (i * 3.7 + 2) % 10), size: num(o.size, 0.6, 1.5, 1) * (own.scale ?? 1),
      colour: word(findColour, o.colour ?? o.color, own.colour, 'colour'), glow: o.glow === true, asleep: o.asleep === true, flip: o.flip === true,
    });
  }
  const who = [];
  for (const [i, p] of list(s.who).slice(0, MOST_READ).entries()) {
    const o = p && typeof p === 'object' ? p : { name: p };
    const name = typeof o.name === 'string' ? o.name.trim() : '';
    if (!name || who.length >= 5 || who.some((w) => norm(w.name) === norm(name))) continue;
    const on = o.on ? word(findPiece, o.on, null, 'on') : null;
    who.push({ name, pose: word(findPose, o.pose, 'stand', 'pose'), at: placeAt(o.at, null), row: word(findRow, o.row, 'front', 'row'), on, flip: o.flip === true, i });
  }
  return { place, light: hour, weather, pieces, who, lost };
}

// ---------- the picture ----------

const paper = (colour) => ({ a: colour, d: dark(colour), l: light(colour) });
const layersOf = (piece, colour, o) => KIT[piece].make(paper(PAPER[colour] ?? PAPER[KIT[piece].colour]), o);
const deepest = (layers) => Math.max(0, ...layers.map((l) => l.z));

/** A bedside lamp, for a piece that is given a night light. Its foot is at 0, 0. */
const LAMP = [
  lay('#8a5a34', 0, box(-0.03, 0, 0.06, 0.26)), lay('#8a5a34', 1, el(0, 0.02, 0.15, 0.045)),
  lay('#ffd86b', 1, 'M-.3 .22 L-.17 .58 L.17 .58 L.3 .22 Q0 .15 -.3 .22 Z', { glow: 1 }), lay('#fff3c4', 2, 'M-.3 .22 L-.285 .26 Q0 .19 .285 .26 L.3 .22 Q0 .15 -.3 .22 Z', { glow: 1, thin: true }),
];
/** What keeps a swimmer up. */
const RING = (c) => [lay(c, 0, cut(el(0, 0.08, 0.52, 0.2), el(0, 0.13, 0.3, 0.09))), ...[-0.36, 0, 0.36].map((x) => lay(CREAM, 1, el(x, x ? 0.0 : -0.045, 0.09, 0.075), { thin: true }))];
const ISLET = [lay('#d9b77e', 0, 'M-1 0 C-.9 .3 -.5 .42 0 .42 C.5 .42 .9 .3 1 0 Z'), lay('#efd6a4', 1, 'M-.8 0 C-.6 .22 -.3 .28 .1 .26 C.5 .24 .7 .14 .8 0 Z')];

/** Someone in the seats of a piece: the piece's back, the riders, then its front, with room between for them all. */
function ride(layers, own, riders) {
  if (!riders.length) return layers;
  const split = own.split ?? 6;
  const seated = riders.flatMap(({ figure, pose }, i) => {
    const seat = own.seats[i];
    const s = FIGURE * (seat.size ?? 1) * (figure.type === 'grown-up' ? 0.86 : 1);
    const drawn = seat.lies ? drawFigure(figure, 'sleep', true) : drawFigure(figure, pose, seat.whole !== true);
    return shift(drawn, seat.x, seat.y, s, seat.rot ?? 0, split);
  });
  const room = deepest(seated) - split + 1;
  return [...layers.filter((l) => l.z < split), ...seated, ...layers.filter((l) => l.z >= split).map((l) => ({ ...l, z: l.z + room }))];
}

const GAP = 0.16; // clear paper between two pieces of a row
/**
 * Moves pieces apart until none hides, crosses or touches another it should not, and gives back those that fit. `x` changes,
 * and `size` when the page is crowded; when that is not enough, what was listed last is left out. People are never left out.
 */
function spread(all, edge) {
  let items = all;
  // Against the sky a piece takes the room of its beam too, so nothing hangs in the light of a lamp.
  const wide = (i, sky) => { const b = sky ? i.reach : i.box; return (b[2] - b[0]) * i.size; };
  const mid = (i, sky) => { const b = sky ? i.reach : i.box; return i.x + ((b[0] + b[2]) / 2) * i.size * (i.flip ? -1 : 1); };
  const keep = (i) => {
    const m = mid(i);
    const room = Math.max(0, edge - wide(i) / 2);
    i.x += Math.min(room, Math.max(-room, m)) - m;
  };
  for (;;) {
    // The pairs that could be in each other's way, with the room each needs: it holds until a size changes.
    const pairs = [];
    for (let a = 0; a < items.length; a++)
      for (let b = a + 1; b < items.length; b++) {
        const [p, q] = [items[a], items[b]];
        const share = allowed(p, q);
        if (share >= 1) continue;
        const sky = p.row === 'sky' || q.row === 'sky';
        const [wp, wq] = [wide(p, sky), wide(q, sky)];
        pairs.push({ p, q, need: (wp + wq) / 2 + (share ? -share * Math.min(wp, wq) : GAP), off: mid(q, sky) - q.x - (mid(p, sky) - p.x) });
      }
    for (const i of items) keep(i);
    let clash = null;
    for (let turn = 0; turn < 90; turn++) {
      clash = null;
      for (const { p, q, need, off } of pairs) {
        // Those of a row keep the order the story put them in.
        const gap = q.x - p.x + off;
        const dir = p.row === q.row ? Math.sign(q.x0 - p.x0 || 1) : Math.sign(gap || 1);
        const over = need - dir * gap;
        if (over <= 0.02) continue;
        if (!clash || !(p.star && q.star)) clash = [p, q]; // of two clashes, the one where a piece can go
        // The lighter one gives way: someone in the story holds their ground against a tree.
        const w = p.star === q.star ? 0.5 : p.star ? 0.15 : 0.85;
        p.x -= dir * over * w;
        q.x += dir * over * (1 - w);
      }
      for (const i of items) keep(i);
      if (!clash) return items;
    }
    // A beam goes before a piece does.
    const beam = clash.find((i) => i.reach !== i.box);
    if (beam) {
      beam.layers = beam.layers.filter((l) => !l.veil);
      beam.reach = beam.box;
      continue;
    }
    const small = clash.filter((i) => !i.star && i.size > i.size0 * 0.62);
    if (small.length) for (const i of small) i.size *= 0.88;
    else {
      // Between two people, whatever else stands in their row makes room.
      const row = clash.every((i) => i.star) ? items.filter((i) => clash.some((c) => c.row === i.row)) : clash;
      const extra = row.findLast((i) => i.dress) ?? row.findLast((i) => !i.star);
      if (extra) items = items.filter((i) => i !== extra);
      else if (clash.some((i) => i.size > i.size0 * 0.6)) for (const i of clash) i.size *= 0.93;
      else return items;
    }
  }
}

/** How much of the narrower of two may be covered, from 0 to 1. */
function allowed(p, q) {
  const alive = (i) => i.star || i.face;
  if (p.row === q.row) return alive(p) || alive(q) || p.row === 'sky' ? 0 : 0.12;
  const [far, near] = ROWS[p.row] < ROWS[q.row] ? [p, q] : [q, p];
  // Something that hangs is only in the way of what reaches up to it.
  if (far.row === 'sky') return near.y + near.reach[3] * near.size - 0.3 > far.y + far.reach[1] * far.size ? 0 : 1;
  // The book is seen from above, so a row nearer hides only the foot of the row behind it.
  const hidden = (near.box[3] * near.size - (ROWS[near.row] - ROWS[far.row]) * 0.42) / (far.box[3] * far.size);
  return hidden < 0.42 ? 1 : far.star ? 0.2 : far.face ? 0.35 : 0.6;
}

const OUTSIDE = new Set(['sun', 'moon', 'rainbow', 'headland', 'snow', 'rain', 'leaves']);
const FALL = {
  snow: (r) => lay('#ffffff', 0, r() < 0.3 ? star(0, 0, 0.075, 6, 0.4, r()) : el(0, 0, 0.035 + r() * 0.03), { thin: true }),
  rain: () => lay('#cfe9f5', 0, rib(0.03, 0.018, 0, 0, 0.05, 0.28), { thin: true }),
  leaves: (r) => lay(['#f2963a', '#d8432b', '#ffc93c', '#c9732f'][Math.floor(r() * 4)], 0, move('M0 -.11 C.1 -.04 .1 .05 0 .13 C-.1 .05 -.1 -.04 0 -.11 Z', 0, 0, 0.8 + r() * 0.5, r() * 6), { thin: true }),
  fireflies: (r) => lay('#fff0a0', 0, el(0, 0, 0.026 + r() * 0.022), { thin: true, glow: 1 }),
  bubbles: (r) => { const q = 0.05 + r() * 0.08; return lay('#d9f3f8', 0, cut(el(0, 0, q), el(0, 0, q * 0.72)), { thin: true }); },
};

/**
 * The picture of a page: `{ place, light, sky, ground, parts, alt }`. Each part is a card or a few glued together, standing
 * at depth `z` with its foot on the page: `{ layers, x, y, z, size, flip, delay, move }`.
 * @param {unknown} raw a page's `scene`
 * @param {(name: string) => object | undefined} cast the figure someone's name stands for
 * @param {{ seed?: string | number, white?: boolean, tight?: boolean }} [options] `tight` keeps everything nearer the middle, for a
 *   narrow screen.
 */
export function arrange(raw, cast = () => undefined, { seed = 1, white = false, tight = false } = {}) {
  const edge = tight ? 3.3 : EDGE;
  const across = (at) => (at / 5 - 1) * (edge - 0.45);
  const page = read(raw);
  const set = stage(page.place, page.light, seedOf(seed));
  const r = stream(seedOf(`${seed}/${page.place}`));
  const people = page.who.map((w) => ({ ...w, figure: look({ ...cast(w.name), name: w.name }) }));

  // What carries someone is in the picture, whether or not the story listed it.
  // Indoors the window shows the sun and moon, and what falls stays outside.
  const wanted = page.pieces.filter((p) => !(set.indoors && OUTSIDE.has(p.piece))).slice(0, MOST);
  for (const p of people) {
    if (p.on && !KIT[p.on].seats) p.on = null;
    if (p.on && !wanted.some((w) => w.piece === p.on)) wanted.push({ piece: p.on, row: KIT[p.on].row, at: p.at ?? 5, size: KIT[p.on].scale ?? 1, colour: KIT[p.on].colour, glow: false, asleep: false, flip: false });
  }
  const items = wanted.map((w) => {
    const own = KIT[w.piece];
    const riders = own.seats ? people.filter((p) => p.on === w.piece && !p.sat).slice(0, own.seats.length) : [];
    for (const p of riders) p.sat = true;
    const floats = set.wet && own.on !== 'water' && w.row !== 'sky';
    let layers = ride(layersOf(w.piece, w.colour, { asleep: w.asleep, hour: page.light }), own, riders);
    if (w.glow && !own.lamp) {
      const [x, y] = own.lampAt ?? [0, bounds(...layers.map((l) => l.d))[3] - 0.04];
      layers = [...layers, ...shift(LAMP, x, y, 1, 0, 1)];
      w.lamp = [x, y + 0.35, 1];
    }
    const box0 = bounds(...layers.filter((l) => !l.veil).map((l) => l.d));
    if (floats) layers = [...shift(ISLET, 0, 0, Math.max(1, (box0[2] - box0[0]) / 1.7), 0, -3, 1), ...shift(layers, 0, 0.3)];
    const tall = box0[3] * w.size;
    // A tall thing never stands before the people: it goes one row back.
    const row = w.row === 'front' && tall > 2 && !riders.length ? 'middle' : w.row;
    return { ...w, row, layers, box: box0, x: across(w.at), star: riders.length > 0, face: w.piece in ANIMALS, own, lamp: w.lamp ?? own.lamp };
  });

  // The people who ride nothing stand in front, spread over the page, or swim where there is no floor.
  const afoot = people.filter((p) => !p.sat);
  for (const [i, p] of afoot.entries()) {
    const swims = set.wet;
    const drawn = drawFigure(p.figure, swims && p.pose === 'sit' ? 'stand' : p.pose, swims);
    const layers = swims ? [...drawn, ...shift(RING(PAPER[['red', 'yellow', 'teal'][i % 3]]), 0, 0.02, 1, 0, deepest(drawn) + 1)] : drawn;
    const row = p.row === 'sky' ? 'front' : p.row;
    items.push({ piece: null, name: p.name, row, layers, box: bounds(...layers.map((l) => l.d)), x: across(p.at ?? 5 + (i - (afoot.length - 1) / 2) * 1.7), size: FIGURE, flip: p.flip, star: true, own: { on: 'water', bobs: swims } });
  }

  // The place's own dressing fills in where the story left room for it.
  for (const d of set.dress ?? []) {
    const own = KIT[d.piece];
    const x = across(d.at);
    const taken = items.some((i) => i.row === d.row && Math.abs(i.x - x) < 1.1) || (d.row === 'sky' && items.filter((i) => i.row === 'sky').length > 2) || items.some((i) => i.piece === d.piece);
    if (taken) continue;
    const layers = layersOf(d.piece, d.colour ?? own.colour, { hour: page.light });
    items.push({ ...d, row: d.row, layers, box: bounds(...layers.map((l) => l.d)), x, size: d.size ?? 1, flip: d.flip === true, own, dress: true });
  }
  for (const i of items) {
    i.size0 = i.size;
    i.x0 = i.x;
    i.reach = i.layers.some((l) => l.veil) ? bounds(...i.layers.map((l) => l.d)) : i.box;
    i.y = i.row === 'sky' ? (i.own.high ?? 2.3) + (r() - 0.5) * 0.3 : (set.floor[i.row] ?? 0) + (i.own.leaps && set.wet ? 0.36 : 0);
  }
  const shown = spread(items, edge);

  const parts = [{ layers: set.back, x: 0, y: 0, z: -2.42, size: 1, delay: 0, wide: true }];
  for (const s of set.strips) parts.push({ layers: s.layers, x: 0, y: 0, z: s.z, size: 1, delay: 0.16 + (s.z + 2.5) * 0.06, wide: true, move: { slide: s.slide ?? 0, phase: s.z * 2 } });
  const lamps = [];
  for (const [k, i] of shown.entries()) {
    const { own } = i;
    const sky = i.row === 'sky';
    const { y } = i;
    const z = ROWS[i.row] + (sky ? (k % 3) * 0.12 : (k % 4) * 0.05) + (own.lamp && sky ? 0.3 : 0);
    let layers = i.layers;
    if (sky && (own.thread || own.stick)) {
      const top = bounds(...layers.map((l) => l.d))[3];
      layers = own.thread ? [lay('#fff6e4', -1, box(-0.009, top - 0.05, 0.018, 1.7), { thin: true }), ...layers] : [lay('#e7eef2', -1, box(-0.028, -y / i.size, 0.056, y / i.size + 0.2), { thin: true }), ...layers];
    }
    const phase = r() * 6.3;
    parts.push({
      layers, x: i.x, y, z, size: i.size, flip: i.flip, piece: i.piece, delay: 0.24 + (sky ? 0.1 : (ROWS[i.row] + 1.3) * 0.12) + r() * 0.08,
      move: { phase, turn: own.swing ? 0.035 : own.rocks ? 0.035 : own.bobs || own.leaps ? 0.022 : 0, bob: own.bobs || (own.rocks && set.wet) ? 0.035 : 0, slide: own.drift ? 0.09 : 0, pivot: own.swing ? 1.6 : 0 },
    });
    if (i.lamp) lamps.push({ x: i.x + i.lamp[0] * i.size * (i.flip ? -1 : 1), y: y + i.lamp[1] * i.size, z: z + 0.7, power: i.lamp[2] * (i.glow ? 1.35 : 1) });
  }
  const fall = set.indoors && OUTSIDE.has(page.weather) ? null : FALL[page.weather];
  if (fall)
    for (let i = 0; i < (page.weather === 'fireflies' ? 26 : 54); i++)
      parts.push({ layers: [fall(r)], x: (r() * 2 - 1) * (HALF - 0.1), y: 0.5 + r() * 3.4, z: -1.5 + (i % 4) * 0.95, size: 1, delay: 0.4, fall: { snow: 0.16, rain: 1.5, leaves: 0.2, fireflies: 0, bubbles: -0.22 }[page.weather], move: { phase: r() * 6.3, slide: page.weather === 'rain' ? 0 : 0.12, bob: page.weather === 'fireflies' ? 0.14 : 0, turn: 0 } });

  if (white) for (const p of parts) p.layers = p.layers.map((l) => ({ ...l, colour: whiten(l.colour, l.glow) }));
  return { place: page.place, light: page.light, sky: set.sky, ground: white ? { ...set.ground, base: whiten(set.ground.base), ink: whiten(set.ground.ink) } : set.ground, parts, lamps, items: shown, alt: describe(page, people), lost: page.lost };
}

/** The same sheet in white paper, a shade darker where the colour was dark, so what overlaps still reads. */
function whiten(colour, glow) {
  if (glow) return mix(colour, '#fff4d8', 0.55);
  const [q, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255);
  return mix('#c9cfdc', '#fffdf7', Math.min(1, 0.12 + (0.3 * q + 0.59 * g + 0.11 * b) * 1.05));
}

const PLACE_SAY = { sea: 'the sea', underwater: 'under the sea', woods: 'the woods', meadow: 'a meadow', town: 'a town', snow: 'the snowy mountains', sky: 'high above the clouds', room: 'a bedroom' };
const HOUR_SAY = { day: 'by day', dusk: 'at dusk', night: 'at night', dawn: 'at dawn' };
const a = (w) => `${/^[aeiou]/.test(w) ? 'an' : 'a'} ${w}`;
const listed = (all) => new Intl.ListFormat('en').format(all);
/** The picture in a sentence or two, for someone who hears it instead. */
function describe(page, people) {
  const things = [...new Set(page.pieces.map((p) => p.piece))].filter((p) => !people.some((w) => w.on === p));
  const names = (all) => listed(all.map((w) => w.name));
  const riding = [...new Set(people.filter((w) => w.on).map((w) => w.on))].map((on) => `${names(people.filter((w) => w.on === on))} in ${a(on)}`);
  const standing = people.filter((w) => !w.on);
  const who = [...riding, ...(standing.length ? [names(standing)] : [])];
  return `A paper scene of ${PLACE_SAY[page.place]} ${HOUR_SAY[page.light]}${things.length ? `, with ${listed(things.map(a))}` : ''}.${who.length ? ` In it: ${listed(who)}.` : ''}`;
}
