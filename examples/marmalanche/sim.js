// Marmalanche's rules: fruit that rolls down a stepped street and never up it, stalls that stop it, and what two stalls make
// between them. No DOM, no clock and no chance but the game's own, so the same street and the same taps give the same game,
// on any phone, in a test, and after the app was closed: a game is one plain object that goes to JSON and back whole.
import { COLS, CLOTH, FRUIT, HZ, ROWS, STALLS } from './data.js';
import { daySpill, dayStreet, hash, random, streetById, streetSpill } from './spills.js';

const CELLS = COLS * ROWS;
const FAR = 1e6;
const ticks = (seconds) => Math.round(seconds * HZ);
const col = (cell) => cell % COLS;
const row = (cell) => Math.floor(cell / COLS);
export const cellAt = (c, r) => (c < 0 || r < 0 || c >= COLS || r >= ROWS ? -1 : r * COLS + c);

// ---- a game ----

/** The street a game is on, worked out again from its name: it is not part of what is kept. */
const streets = new Map();
export function streetOf(game) {
  if (!streets.has(game.street)) streets.set(game.street, game.day ? dayStreet(game.street) : streetById(game.street));
  return streets.get(game.street);
}

/** A new game on a street, by its id, or of a day, by its date. `gentle` doubles the cloth and slows the fruit. */
export function newGame(street, { day = false, gentle = false } = {}) {
  const game = {
    v: 1, street, day, gentle, tick: 0, coins: 0, cloth: gentle ? 2 * CLOTH : CLOTH,
    wave: 0, // spills set off so far
    lines: [], // what is still to come of them: {type, n, gap, next, gate, tough, turn}
    fruit: [], stalls: [], jam: {}, bucket: 1, ids: 1, rolls: hash(street),
    stopped: 0, earned: 0, through: {}, lost: [], harm: {}, made: {}, paid: 0,
    helped: gentle, over: null, undo: [], back: [],
  };
  game.coins = streetOf(game).coins;
  return game;
}

export const spillOf = (game, k) => (game.day ? daySpill(streetOf(game), k) : streetSpill(streetOf(game), k));
export const spills = (game) => (game.day ? Infinity : streetOf(game).spills.length);
const rule = (game, name) => game.day && streetOf(game).twist.rule === name;

// ---- the way down ----

const ways = new WeakMap(); // game -> {key, dist, next}: worked out again when a stall comes or goes

export const isHouse = (game, cell) => streetOf(game).map[row(cell)][col(cell)] === '#';
export const isFountain = (game, cell) => streetOf(game).map[row(cell)][col(cell)] === 'o';
const isGate = (game, cell) => row(cell) === 0 && streetOf(game).gates.includes(col(cell));
export const stallAt = (game, cell) => game.stalls.find((s) => s.cell === cell);

/** Steps to the bottom from each step, and the next one on the way, with `extra` taken too. Fruit rolls down and along, never up. */
function wayWith(game, extra = -1) {
  const shut = new Uint8Array(CELLS);
  const map = streetOf(game).map;
  for (let cell = 0; cell < CELLS; cell++) if (map[row(cell)][col(cell)] !== '.') shut[cell] = 1;
  for (const s of game.stalls) shut[s.cell] = 1;
  if (extra >= 0) shut[extra] = 1;
  const dist = new Float64Array(CELLS).fill(FAR);
  const next = new Int16Array(CELLS).fill(-1);
  const below = (cell) => (row(cell) === ROWS - 1 ? 0 : shut[cell + COLS] ? FAR : dist[cell + COLS]);
  const take = (cell, d, to) => {
    if (d + 1 < dist[cell]) {
      dist[cell] = d + 1;
      next[cell] = to;
    }
  };
  for (let r = ROWS - 1; r >= 0; r--) {
    for (let c = 0; c < COLS; c++) if (!shut[r * COLS + c]) take(r * COLS + c, below(r * COLS + c), r * COLS + c + COLS);
    for (let c = 1; c < COLS; c++) if (!shut[r * COLS + c] && !shut[r * COLS + c - 1]) take(r * COLS + c, dist[r * COLS + c - 1], r * COLS + c - 1);
    for (let c = COLS - 2; c >= 0; c--) if (!shut[r * COLS + c] && !shut[r * COLS + c + 1]) take(r * COLS + c, dist[r * COLS + c + 1], r * COLS + c + 1);
    // A step with a stall on it still lets out what was under it as it was put there.
    for (let c = 0; c < COLS; c++) {
      const cell = r * COLS + c;
      if (!shut[cell]) continue;
      take(cell, below(cell), cell + COLS);
      if (c > 0 && !shut[cell - 1]) take(cell, dist[cell - 1], cell - 1);
      if (c < COLS - 1 && !shut[cell + 1]) take(cell, dist[cell + 1], cell + 1);
    }
  }
  return { dist, next };
}

function way(game) {
  const key = game.stalls.map((s) => s.cell).join();
  let known = ways.get(game);
  if (known?.key !== key) ways.set(game, (known = { key, ...wayWith(game) }));
  return known;
}

/** The steps fruit takes from each gate to the bottom, as it is now or with a stall on `extra` too. Empty where there is no way. */
export function routes(game, extra = -1) {
  const { dist, next } = extra < 0 ? way(game) : wayWith(game, extra);
  return streetOf(game).gates.map((c) => {
    const steps = [];
    if (dist[c] < FAR) for (let cell = c; cell < CELLS && cell >= 0; cell = next[cell]) steps.push(cell);
    return steps;
  });
}

// ---- stalls ----

const stats = new Map();
/** What a stall does with its improvements, whatever stands beside it. */
export function statsOf(type, [a, b]) {
  const key = `${type}${a}${b}`;
  if (stats.has(key)) return stats.get(key);
  const s = { ...STALLS[type].base };
  [a, b].forEach((n, side) => {
    for (const up of STALLS[type].sides[side].ups.slice(0, n)) {
      for (const [k, v] of Object.entries(up.x ?? {})) s[k] *= v;
      for (const [k, v] of Object.entries(up.add ?? {})) s[k] += v;
      Object.assign(s, up.set);
    }
  });
  stats.set(key, s);
  return s;
}

/** How far a stall reaches in this game. */
export const reachOf = (game, type, ups = [0, 0]) => statsOf(type, ups).range + (type === 'slicer' && rule(game, 'tailwind') ? 1 : 0);

const away = (a, b) => Math.max(Math.abs(col(a) - col(b)), Math.abs(row(a) - row(b)));

/** How much faster a stall on `cell` works, for the best band in reach and a fountain beside it. */
export function haste(game, cell) {
  let band = 0;
  for (const s of game.stalls) {
    if (s.type !== 'crate' || s.cell === cell) continue;
    const { haste: by = 0, range } = statsOf('crate', s.ups);
    if (away(s.cell, cell) <= Math.floor(range)) band = Math.max(band, by);
  }
  return 1 + band + (besideFountain(game, cell) ? 0.2 : 0);
}
export function besideFountain(game, cell) {
  for (let dr = -1; dr <= 1; dr++)
    for (let dc = -1; dc <= 1; dc++) {
      const near = cellAt(col(cell) + dc, row(cell) + dr);
      if (near >= 0 && isFountain(game, near)) return true;
    }
  return false;
}

const off = (game, price) => (rule(game, 'market') ? Math.round(price * 0.8) : price);
/** Each stall of a kind costs a quarter more than the first did, and each stack of crates 3 coins more. */
export function priceOf(game, type) {
  const had = game.stalls.filter((s) => s.type === type).length;
  const { price } = STALLS[type];
  return off(game, type === 'crate' ? price + 3 * had : Math.round((price * (1 + 0.25 * had)) / 5) * 5);
}

/** Why a stall cannot stand on a step, or nothing when it can. What it costs is not asked. */
export function refuses(game, cell) {
  if (cell < 0) return 'Pick a step';
  if (isHouse(game, cell)) return 'Somebody lives there';
  if (isFountain(game, cell)) return 'That is the fountain';
  if (stallAt(game, cell)) return 'There is a stall there';
  if (isGate(game, cell)) return 'The lorry is there';
  const { dist } = wayWith(game, cell);
  if (streetOf(game).gates.some((c) => dist[c] >= FAR)) return 'Fruit needs a way down';
  if (game.fruit.some((f) => !FRUIT[f.type].hops && dist[f.cell] >= FAR)) return 'Fruit would be shut in';
  return '';
}

/** What the next improvement of a side is, and whether it may be had: `{up, price, shut}`. `up` is null when it has all three. */
export function nextUp(game, stall, side) {
  const n = stall.ups[side];
  const up = STALLS[stall.type].sides[side].ups[n] ?? null;
  return { up, price: up && off(game, up.price), shut: n >= 1 && stall.ups[1 - side] >= 2 };
}

/** What selling a stall gives back: all of it if no fruit has rolled since it was bought, else three quarters. */
export const saleOf = (stall) => Math.floor(stall.spent * 0.75);

/** Undo is there until fruit has rolled for this long after. */
const UNDO = ticks(5);
const remember = (game, what) => {
  game.undo = game.undo.filter((u) => game.tick - u.tick <= UNDO);
  game.undo.push({ tick: game.tick, ...what });
};
export const undoable = (game) => (game.undo.length && game.tick - game.undo.at(-1).tick <= UNDO ? game.undo.at(-1) : null);

export function build(game, type, cell) {
  const price = priceOf(game, type);
  if (game.over || !streetOf(game).stalls.includes(type) || refuses(game, cell) || game.coins < price) return null;
  const stall = { id: game.ids++, type, cell, ups: [0, 0], cool: 0, spent: price, aim: 0 };
  game.coins -= price;
  game.stalls.push(stall);
  remember(game, { do: 'build', id: stall.id });
  return stall;
}

export function improve(game, stall, side) {
  const { up, price, shut } = nextUp(game, stall, side);
  if (game.over || !up || shut || game.coins < price) return false;
  game.coins -= price;
  stall.spent += price;
  stall.ups[side]++;
  remember(game, { do: 'improve', id: stall.id, side, price });
  return true;
}

export function sell(game, stall) {
  if (game.over) return false;
  const back = saleOf(stall);
  game.coins += back;
  game.stalls = game.stalls.filter((s) => s !== stall);
  remember(game, { do: 'sell', stall, back });
  return true;
}

/** Takes back the last thing bought or sold, for all it cost. */
export function undo(game) {
  const last = undoable(game);
  if (!last || game.over) return false;
  const stall = game.stalls.find((s) => s.id === last.id);
  if (last.do === 'sell') {
    if (game.coins < last.back || refuses(game, last.stall.cell)) return false;
    game.coins -= last.back;
    game.stalls.push(last.stall);
  } else if (last.do === 'build') {
    game.coins += stall.spent;
      game.stalls = game.stalls.filter((s) => s !== stall);
  } else {
    game.coins += last.price;
    stall.spent -= last.price;
    stall.ups[last.side]--;
  }
  game.undo.pop();
  return true;
}

// ---- spills ----

/** The next spill can come once the last has left the lorry, though its fruit may still be rolling. */
export const ready = (game) => !game.over && !game.lines.length && game.wave < spills(game);
/** What setting off the next spill early pays: only while fruit of the last still rolls. */
export const early = (game) => (ready(game) && game.fruit.length ? 10 + 2 * game.wave : 0);

export function send(game) {
  if (!ready(game)) return false;
  // What the street was before this spill, to go back to: the last three.
  if (!game.day && !game.fruit.length) game.back = [...game.back, JSON.stringify({ ...game, back: [], undo: [] })].slice(-3);
  gain(game, early(game));
  const { groups, tough } = spillOf(game, game.wave);
  game.lines = groups.map(({ type, n, gap, at, gate }) => ({ type, n, gap, next: game.tick + at, gate, tough, turn: 0 }));
  game.wave++;
  game.bucket = 1;
  return true;
}

/** How far a bucket of ice reaches round the step it is tipped on. */
export const BUCKET = 1.6;
/** Where a bucket would freeze the most, the lower down the better: what the player is offered first. */
export function bestTip(game) {
  let best = [0, -1];
  for (let cell = 0; cell < CELLS; cell++) {
    let worth = 0;
    for (const f of game.fruit) if (!FRUIT[f.type].slips && f.z > -0.4 && (f.x - col(cell)) ** 2 + (f.z - row(cell)) ** 2 <= BUCKET ** 2) worth += 1 + f.z / 6;
    if (worth > best[0]) best = [worth, cell];
  }
  return best[1];
}
/** How many stalls that reach the way the fruit takes would reach it no longer with a stall on `cell`. */
export function leftOut(game, cell) {
  const reach = (steps) => new Set(game.stalls.filter((s) => s.type !== 'crate' && steps.some((at) => (col(at) - col(s.cell)) ** 2 + (row(at) - row(s.cell)) ** 2 <= reachOf(game, s.type, s.ups) ** 2)).map((s) => s.id));
  const [was, is] = [reach(routes(game).flat()), reach(routes(game, cell).flat())];
  return [...was].filter((id) => !is.has(id)).length;
}
/** Tips the bucket of ice on a step: fruit there freezes where it is. There is one for each spill. Gives what happened, or null. */
export function tip(game, cell) {
  if (game.over || !game.bucket || !game.fruit.length || cell < 0) return null;
  const events = [{ e: 'bucket', x: col(cell), z: row(cell) }];
  game.bucket = 0;
  burst(game, events, { x: col(cell), z: row(cell) }, BUCKET, 0, 'cold', 'gelato', (f) => {
    if (FRUIT[f.type].slips) return;
    chill(game, events, f, 0, 2.6);
    if (!on(game, f.froze)) freeze(game, f, 2.6);
  });
  return events;
}

/** Goes back to before a spill that was lost, up to three back. The street is then kept with help. */
export function goBack(game) {
  const text = game.back[0];
  if (!text) return null;
  return { ...JSON.parse(text), helped: true, back: [] };
}

const gain = (game, coins) => {
  game.coins += coins;
  game.earned += coins;
};

// ---- fruit ----

/** The game's own chance, kept as a count of the numbers drawn. */
function chance(game) {
  game.rolls = (game.rolls + 1) >>> 0;
  return random(game.rolls)();
}

function roll(game, type, cell, tough, x, z) {
  const { hp } = FRUIT[type];
  const dx = (chance(game) - 0.5) * 0.56;
  const dz = (chance(game) - 0.5) * 0.4;
  const f = { id: game.ids++, type, hp: hp * tough, full: hp * tough, tough, cell, to: cell, dx, dz, x: x ?? col(cell) + dx, z: z ?? row(cell) - 0.9, been: [] };
  // Counted in ticks: frozen, stuck, chilled, sugared, cut, hot, glazed and brittle until then.
  Object.assign(f, { cold: 0, froze: 0, times: 0, stuck: 0, chilled: 0, sugar: 0, cut: 0, hot: 0, burn: 0, pot: 0, glazed: 0, brittle: 0, blown: 0, blows: 0, back: 0, salad: 0, drag: 1, rock: 1, sweet: 0 });
  game.fruit.push(f);
  return f;
}

const FIELDS = ['id', 'type', 'hp', 'full', 'tough', 'cell', 'to', 'dx', 'dz', 'x', 'z', 'been', 'cold', 'froze', 'times', 'stuck', 'chilled', 'sugar', 'cut', 'hot', 'burn', 'pot', 'glazed', 'brittle', 'blown', 'blows', 'back', 'salad', 'drag', 'rock', 'sweet'];
/** A game to be written down, each fruit as a row of its numbers: a third of the text, and of the time a slow phone takes over it. */
export const pack = (game) => ({ ...game, fruit: game.fruit.map((f) => FIELDS.map((name) => f[name])) });
export const unpack = (kept) => ({ ...kept, fruit: kept.fruit.map((row) => Object.fromEntries(FIELDS.map((name, i) => [name, row[i]]))) });

const on = (game, until) => until > game.tick;
const recipe = (game, events, name, f) => {
  const first = !game.made[name];
  game.made[name] = (game.made[name] ?? 0) + 1;
  events.push({ e: 'recipe', name, first, x: f.x, z: f.z });
};

/** Does harm of a kind to a fruit, and stops it when that is enough. */
function hurt(game, events, f, amount, kind, by) {
  if (f.hp <= 0 || amount <= 0) return;
  let harm = amount * (FRUIT[f.type].takes?.[kind] ?? 1);
  if (on(game, f.brittle)) harm *= 2;
  if (on(game, f.sugar)) harm *= f.rock;
  harm = Math.min(harm, f.hp);
  f.hp -= harm;
  game.harm[by] = (game.harm[by] ?? 0) + harm;
  if (f.hp < 1e-9) stop(game, events, f);
}

function stop(game, events, f) {
  f.hp = 0;
  const kind = FRUIT[f.type];
  let coins = kind.coin * (f.salad ? 2 : 1) + (on(game, f.sugar) ? f.sweet : 0) + (rule(game, 'wet') ? 1 : 0);
  // On a long day the tougher fruit is worth no more, but there is less of it: what it pays grows no further.
  gain(game, coins);
  game.stopped++;
  events.push({ e: 'pop', type: f.type, x: f.x, z: f.z });
  if (!kind.into) return;
  let [type, n] = kind.into;
  if (rule(game, 'seedless')) n = Math.ceil(n / 2);
  for (let i = 0; i < n; i++) {
    const small = roll(game, type, f.cell, f.tough, f.x, f.z);
    small.to = f.to;
    // They do not all lie in one spot: the first ones have a start.
    small.x += small.dx * 0.8;
    small.z += small.dz * 0.8;
    small.been = [...f.been];
  }
}

function freeze(game, f, seconds) {
  const { prize } = FRUIT[f.type];
  // Each time it takes less hold, so that nothing is held for ever.
  const hold = (seconds * (rule(game, 'frost') ? 1.5 : 1) * (prize ? 0.3 : 1)) / (1 + 0.35 * f.times);
  f.froze = Math.max(f.froze, game.tick + ticks(hold));
  f.times++;
  f.cold = 0;
}

function chill(game, events, f, amount, seconds) {
  if (FRUIT[f.type].slips) return;
  if (on(game, f.glazed)) {
    f.glazed = 0;
    f.brittle = game.tick + ticks(3);
    recipe(game, events, 'brittle', f);
  }
  f.chilled = game.tick + ticks(2);
  if (on(game, f.froze)) return;
  if (on(game, f.sugar)) {
    recipe(game, events, 'sorbet', f);
    f.sugar = 0;
    return freeze(game, f, seconds);
  }
  f.cold += (amount * (rule(game, 'scorch') ? 2 / 3 : 1) * (FRUIT[f.type].prize ? 0.3 : 1)) / (1 + 0.25 * f.times);
  if (f.cold >= 1) freeze(game, f, seconds);
}

/** `pot` is how hot the pan was, and `fanned` how much hotter the wind has made it: once, however often it blows. */
function heat(game, events, f, pot, seconds, fanned = 1) {
  f.froze = f.cold = f.chilled = 0; // it thaws
  if (!on(game, f.hot)) f.burn = f.pot = 0;
  f.pot = Math.max(f.pot, pot);
  f.burn = Math.max(f.burn, pot * fanned);
  f.hot = Math.max(f.hot, game.tick + ticks(seconds));
  if (on(game, f.sugar)) caramel(game, events, f);
  if (on(game, f.cut)) jam(game, events, f, 0);
}

function caramel(game, events, f) {
  f.sugar = 0;
  f.glazed = game.tick + ticks(4);
  if (!FRUIT[f.type].slips) f.stuck = Math.max(f.stuck, game.tick + ticks((FRUIT[f.type].prize ? 0.35 : 1.4) / (1 + 0.35 * f.times)));
  f.times++;
  recipe(game, events, 'caramel', f);
}

function jam(game, events, f, thick) {
  f.cut = 0;
  spread(game, f, thick);
  recipe(game, events, 'jam', f);
  hurt(game, events, f, 6 + Math.min(0.12 * f.full, 30), 'heat', 'jam');
}
function spread(game, f, thick) {
  const cell = cellAt(Math.round(f.x), Math.round(f.z));
  if (cell < 0) return;
  const held = game.jam[cell];
  game.jam[cell] = { until: game.tick + ticks(thick ? 14 : 8), slow: Math.min(thick ? 0.45 : 0.6, held && on(game, held.until) ? held.slow : 1) };
}

function sugar(game, events, f, s) {
  f.drag = s.drag ?? 1;
  f.rock = s.rock ?? 1;
  f.sweet = s.sweet ?? 0;
  f.sugar = game.tick + ticks(5);
  if (on(game, f.cut) && !f.salad) salad(game, events, f);
  if (on(game, f.hot)) caramel(game, events, f);
  else if (on(game, f.chilled) && !on(game, f.froze) && !FRUIT[f.type].slips) {
    recipe(game, events, 'sorbet', f);
    f.sugar = 0;
    freeze(game, f, 1.3);
  }
}
function salad(game, events, f) {
  f.salad = 1;
  recipe(game, events, 'salad', f);
}

/** Harm to all within `r` of a point but the fruit it came from. */
function burst(game, events, from, r, amount, kind, by, also) {
  const there = game.fruit.slice(); // what bursts out of them is not hit too
  for (const f of there) {
    if (f === from || f.hp <= 0) continue;
    const dx = f.x - from.x;
    const dz = f.z - from.z;
    if (dx * dx + dz * dz > r * r) continue;
    also?.(f);
    hurt(game, events, f, amount, kind, by);
  }
}

// ---- what each stall does ----

/** Fruit in reach, the furthest along first, or the toughest. */
function inReach(game, x, z, r, tough) {
  const { dist } = way(game);
  const near = [];
  for (const f of game.fruit) {
    if (f.hp <= 0 || f.z < -0.45) continue;
    const dx = f.x - x;
    const dz = f.z - z;
    if (dx * dx + dz * dz <= r * r) near.push(f);
  }
  const left = (f) => (FRUIT[f.type].hops ? ROWS - f.z : dist[f.cell] + (row(f.cell) - f.z) * 0.5);
  return near.sort(tough ? (a, b) => b.hp - a.hp || a.id - b.id : (a, b) => left(a) - left(b) || a.id - b.id);
}

/** A knife through all that lies within its width on the line to a point, near to far. */
function knife(game, events, stall, s, reach, tx, tz) {
  const x = col(stall.cell);
  const z = row(stall.cell);
  const d = Math.sqrt((tx - x) ** 2 + (tz - z) ** 2) || 1;
  const ux = (tx - x) / d;
  const uz = (tz - z) / d;
  const hit = [];
  for (const f of game.fruit) {
    if (f.hp <= 0) continue;
    const along = (f.x - x) * ux + (f.z - z) * uz;
    if (along < 0 || along > reach + 0.2) continue;
    if (Math.abs((f.x - x) * uz - (f.z - z) * ux) <= 0.2 + FRUIT[f.type].size) hit.push([along, f]);
  }
  hit.sort((a, b) => a[0] - b[0] || a[1].id - b[1].id);
  for (const [, f] of hit.slice(0, s.hits)) {
    f.cut = game.tick + ticks(3);
    if (on(game, f.sugar) && !f.salad) salad(game, events, f);
    if (on(game, f.hot)) jam(game, events, f, 0);
    hurt(game, events, f, s.damage, 'cut', 'slicer');
  }
  events.push({ e: 'knife', id: stall.id, x, z, tx: x + ux * reach, tz: z + uz * reach });
}

const TURNS = [[1, 0], [0.5, 0.866], [-0.5, 0.866], [-1, 0], [-0.5, -0.866], [0.5, -0.866]];

const work = {
  mallet(game, events, stall, s, near) {
    for (const f of near.slice(0, s.hits)) {
      const frozen = on(game, f.froze);
      if (s.daze && !FRUIT[f.type].slips) f.stuck = Math.max(f.stuck, game.tick + ticks(FRUIT[f.type].prize ? s.daze / 3 : s.daze));
      if (frozen) {
        f.froze = 0;
        recipe(game, events, 'granita', f);
        burst(game, events, f, 0.9, s.damage, 'squash', 'mallet', (n) => chill(game, events, n, 0.3, 1.3));
      }
      hurt(game, events, f, s.damage * (frozen ? 3 : 1), 'squash', 'mallet');
    }
  },
  slicer(game, events, stall, s, near, reach) {
    if (s.knives > 2) {
      const first = near[0];
      const [x, z] = [col(stall.cell), row(stall.cell)];
      const d = Math.sqrt((first.x - x) ** 2 + (first.z - z) ** 2) || 1;
      const [ux, uz] = [(first.x - x) / d, (first.z - z) / d];
      for (const [c, k] of TURNS) knife(game, events, stall, s, reach, x + ux * c - uz * k, z + ux * k + uz * c);
    } else for (let i = 0; i < s.knives; i++) knife(game, events, stall, s, reach, near[i % near.length].x, near[i % near.length].z);
  },
  gelato(game, events, stall, s, near) {
    for (const f of near.slice(0, s.hits)) {
      chill(game, events, f, s.chill, s.freeze);
      hurt(game, events, f, s.damage, 'cold', 'gelato');
    }
  },
  pan(game, events, stall, s, near) {
    for (const f of near.slice(0, s.hits)) {
      if (s.spills) spread(game, f, s.thick);
      if (on(game, f.cut)) {
        jam(game, events, f, s.thick);
        if (f.hp <= 0) continue;
      }
      heat(game, events, f, s.burn * (rule(game, 'scorch') ? 1.5 : 1), s.cooks ?? 3);
      hurt(game, events, f, s.damage, 'heat', 'pan');
    }
  },
  corks(game, events, stall, s, near) {
    for (let i = 0; i < Math.min(s.shots, near.length); i++) {
      const f = near[i];
      events.push({ e: 'cork', id: stall.id, x: col(stall.cell), z: row(stall.cell), tx: f.x, tz: f.z });
      if (s.daze && !FRUIT[f.type].slips) f.stuck = Math.max(f.stuck, game.tick + ticks(FRUIT[f.type].prize ? s.daze / 3 : s.daze));
      const sweet = on(game, f.sugar);
      hurt(game, events, f, s.damage, 'pop', 'corks');
      if (sweet) {
        f.sugar = 0;
        recipe(game, events, 'candy', f);
        burst(game, events, f, 1.1, s.damage * 0.6, 'pop', 'corks');
      }
      if (s.splash) burst(game, events, f, s.splash, s.damage * 0.4, 'pop', 'corks');
    }
  },
  sugar(game, events, stall, s, near) {
    // Those without sugar first: dusting one twice helps nobody.
    const plain = near.filter((f) => !on(game, f.sugar) && !on(game, f.froze) && !on(game, f.glazed));
    for (const f of plain.slice(0, s.hits)) sugar(game, events, f, s);
    return plain.length > 0;
  },
  fan(game, events, stall, s, near) {
    const loose = near.filter((f) => !on(game, f.blown) && f.z > 0.5).slice(0, s.hits);
    for (const f of loose) {
      if (on(game, f.hot)) {
        recipe(game, events, 'flambe', f);
        const { pot } = f;
        const fanned = 2 * (s.stoke ?? 1);
        heat(game, events, f, pot, 3, fanned);
        burst(game, events, f, 1.4, 0, 'heat', 'fan', (n) => heat(game, events, n, pot, 3, fanned));
      }
      f.back = s.push * (rule(game, 'tailwind') ? 1.5 : 1) * ((FRUIT[f.type].prize ? 0.3 : 1) / (1 + 0.5 * f.blows++));
      f.blown = game.tick + ticks(4.5);
      hurt(game, events, f, s.damage, 'air', 'fan');
    }
    return loose.length > 0;
  },
};

function serve(game, events) {
  for (const stall of game.stalls) {
    if (stall.type === 'crate' || --stall.cool > 0) continue;
    const s = statsOf(stall.type, stall.ups);
    const reach = reachOf(game, stall.type, stall.ups);
    const near = inReach(game, col(stall.cell), row(stall.cell), reach, stall.aim === 1);
    if (!near.length || work[stall.type](game, events, stall, s, near, reach) === false) {
      stall.cool = 3; // nothing to do: it looks again in a tenth of a second
      continue;
    }
    events.push({ e: 'work', id: stall.id, type: stall.type, tx: near[0].x, tz: near[0].z });
    stall.cool = Math.max(2, Math.round((s.every * HZ) / haste(game, stall.cell) / (stall.type === 'corks' && rule(game, 'party') ? 4 / 3 : 1)));
  }
}

/** Rolls one fruit on for a tick. */
function move(game, events, f, next) {
  const kind = FRUIT[f.type];
  const { slips } = kind;
  if (f.back > 0) {
    // Blown back, along the way it came, or straight up for one that bounces.
    let d = Math.min(f.back, 4 / HZ);
    f.back = f.back - d > 1e-6 ? f.back - d : 0;
    if (kind.hops) f.z = Math.max(-0.4, f.z - d);
    else {
      const to = f.been.at(-1);
      if (to === undefined) f.back = 0;
      else if (step(f, col(to) + f.dx, row(to) + f.dz, d)) {
        f.cell = f.to = to;
        f.been.pop();
      }
    }
    return;
  }
  if (on(game, f.froze) || on(game, f.stuck)) return;
  let speed = kind.speed * (game.gentle ? 0.85 : 1) * (rule(game, 'wet') ? 1.15 : 1);
  if (on(game, f.chilled) && !slips) speed *= 0.6;
  if (on(game, f.sugar) && !slips) speed *= f.drag;
  const wet = game.jam[cellAt(Math.round(f.x), Math.round(f.z))];
  if (wet && on(game, wet.until) && !slips && !kind.hops) speed *= wet.slow;
  let d = speed / HZ;
  if (kind.hops) {
    f.z += d;
    f.cell = Math.max(f.cell, Math.min(CELLS - 1, cellAt(col(f.cell), Math.min(ROWS - 1, Math.max(0, Math.round(f.z))))));
  } else {
    if (f.to !== f.cell && next[f.cell] !== f.to) f.to = next[f.cell]; // a stall now stands in its way
    const down = f.to >= CELLS;
    if (step(f, col(f.to) + f.dx, down ? ROWS + 0.2 : row(f.to) + f.dz, d) && !down) {
      if (f.to !== f.cell) {
        f.been.push(f.cell);
        if (f.been.length > 5) f.been.shift();
      }
      f.cell = f.to;
      f.to = next[f.cell];
    }
  }
  if (f.z < ROWS - 0.15) return;
  // On to the tablecloth.
  f.hp = 0;
  game.cloth = Math.max(0, game.cloth - kind.cloth);
  game.through[f.type] = (game.through[f.type] ?? 0) + 1;
  game.lost.push([f.type, game.wave]);
  events.push({ e: 'stain', type: f.type, x: f.x });
  if (!game.cloth && !game.over) {
    game.over = 'lost';
    events.push({ e: 'over' });
  }
}
/** Moves a fruit `d` towards a point, and says whether it is there. */
function step(f, x, z, d) {
  const dx = x - f.x;
  const dz = z - f.z;
  const far = Math.sqrt(dx * dx + dz * dz);
  if (far <= d) {
    f.x = x;
    f.z = z;
    return true;
  }
  f.x += (dx / far) * d;
  f.z += (dz / far) * d;
  return false;
}

/** One tick. Gives what happened in it, for the screen and the sound; the game itself is changed in place. */
export function tick(game) {
  const events = [];
  // With nothing on the street no time passes, so that what was bought can be taken back for as long as the player thinks.
  if (game.over || (!game.lines.length && !game.fruit.length && game.wave === game.paid)) return events;
  game.tick++;
  const { gates } = streetOf(game);
  for (const line of game.lines) {
    while (line.n > 0 && line.next <= game.tick) {
      const gate = line.gate < 0 ? line.turn++ % gates.length : line.gate;
      roll(game, line.type, gates[gate], line.tough);
      line.n--;
      line.next += line.gap;
    }
  }
  if (game.lines.length && game.lines.every((line) => !line.n)) game.lines = [];

  const { next } = way(game);
  for (const f of game.fruit) {
    if (on(game, f.hot)) hurt(game, events, f, f.burn / HZ, 'heat', 'pan');
    if (f.hp > 0) move(game, events, f, next);
    if (game.over) return events;
  }
  serve(game, events);
  // What burst lies in the list behind what is gone.
  if (game.fruit.some((f) => f.hp <= 0)) game.fruit = game.fruit.filter((f) => f.hp > 0);
  if (game.tick % HZ === 0) for (const [cell, { until }] of Object.entries(game.jam)) if (!on(game, until)) delete game.jam[cell];

  // The street is clear: the spill is paid for, once.
  if (!game.lines.length && !game.fruit.length && game.wave > game.paid) {
    // What was bought has been paid for its part in it: it is not taken back for the whole price now.
    game.undo = [];
    const pay = purse(game);
    gain(game, pay);
    game.paid = game.wave;
    events.push({ e: 'clear', pay });
    if (game.wave >= spills(game)) {
      game.over = 'won';
      events.push({ e: 'over' });
    }
  }
  return events;
}

/** What is paid when the street is clear: for each spill since it last was, so that sending one early costs nothing, and by each shop. */
export function purse(game) {
  const shops = game.stalls.reduce((sum, s) => sum + (s.type === 'crate' ? (statsOf('crate', s.ups).pays ?? 0) : 0), 0);
  let sum = 0;
  for (let k = game.paid + 1; k <= game.wave; k++) sum += 30 + 3 * k + shops;
  return sum;
}

/** What took the most squares while the last spill was rolling, for the player who lost: `{type, n, spill}`. */
export function lesson(game) {
  const spill = game.lost.at(-1)?.[1];
  const many = {};
  for (const [type, at] of game.lost) if (at === spill) many[type] = (many[type] ?? 0) + 1;
  const [worst] = Object.entries(many).sort((a, b) => b[1] * FRUIT[b[0]].cloth - a[1] * FRUIT[a[0]].cloth);
  return worst ? { type: worst[0], n: worst[1], spill } : null;
}
