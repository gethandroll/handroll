// The game's rules, with no page, clock or chance of their own: what is asked where, how a round runs, and what is remembered.

/** The regions of a round, by the UN's M49 sub-regions. `river` is the region's letter in rivers.js. */
export const REGIONS = [
  { id: 'africa', name: 'Africa', of: ['Northern Africa', 'Western Africa', 'Middle Africa', 'Eastern Africa', 'Southern Africa'], river: 'A' },
  { id: 'europe', name: 'Europe', of: ['Northern Europe', 'Southern Europe', 'Western Europe', 'Eastern Europe'], river: 'E' },
  { id: 'asia', name: 'Asia', of: ['Western Asia', 'Central Asia', 'Southern Asia', 'South-eastern Asia', 'Eastern Asia'], river: 'S' },
  { id: 'north', name: 'North & Central America', of: ['Northern America', 'Central America', 'Caribbean'], river: 'N' },
  { id: 'caribbean', name: 'Caribbean', of: ['Caribbean'] },
  { id: 'south', name: 'South America', of: ['South America'], river: 'L' },
  { id: 'oceania', name: 'Oceania', of: ['Australia and New Zealand', 'Melanesia', 'Micronesia', 'Polynesia'], river: 'O' },
  { id: 'world', name: 'The world', river: '*' },
];
export const regionOf = (id) => REGIONS.find((r) => r.id === id);

/** Land with no people of its own: drawn, and shown to whoever explores, but never asked. */
export const EMPTY = new Set(['AQ', 'BV', 'GS', 'HM', 'IO', 'TF', 'UM']);
export const isIn = (region, place) => !region.of || region.of.includes(place.region);
/** The places a round asks: the members and observers of the United Nations, or every one with people. */
export const asked = (places, region, wide) => places.filter((p) => isIn(region, p) && (p.un || (wide && !EMPTY.has(p.code))));

// ---- a round ----

export const TRIES = 3;
export const TEN = 10;
/** How many questions pass before a missed one comes back. */
const LATER = 3;

export function shuffled(list, random) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** `about` says what the round is: { kind, region, size, wide, set }. `ids` are asked in their order. */
export const newRound = (about, ids, { id, now }) => ({ id, ...about, line: ids.map((x) => ({ x })), at: 0, tries: 0, shown: false, done: {}, ms: 0, began: now });
export const current = (round) => round.line[round.at];
export const isOver = (round) => round.at >= round.line.length;
/** How many different things the round asks, however often one comes back. */
export const total = (round) => round.line.filter((q) => !q.back).length;
export const answered = (round) => Object.keys(round.done).length;
export const firstTry = (round) => Object.values(round.done).filter((n) => n === 1).length;

/** The next question, once this one is over. */
export function next(round) {
  round.at++;
  round.tries = 0;
  round.shown = false;
}

/**
 * Takes one answer. 'right', 'wrong' with tries left, or 'show': it is shown now, and the round waits for a tap on it.
 * Only the first time a thing is asked counts. Missed, it comes back a few questions later, at most twice.
 */
export function answer(round, right) {
  const q = current(round);
  round.tries++;
  const over = right || round.tries >= TRIES;
  if (!over) return 'wrong';
  if (!q.back) round.done[q.x] = right ? round.tries : 0;
  if (right) return 'right';
  round.shown = true;
  if ((q.back ?? 0) < 2) round.line.splice(Math.min(round.at + 1 + LATER, round.line.length), 0, { x: q.x, back: (q.back ?? 0) + 1 });
  return 'show';
}

/** Gives up on a question: it is shown at once, and counts as missed. */
export function giveUp(round) {
  round.tries = TRIES - 1;
  return answer(round, false);
}

// ---- the record of a round ----

/** What is saved of a round, `whole` when it was played to its end. Each answer is the thing and the try that found it, 0 for none. */
export function recordOf(round, now) {
  const list = Object.entries(round.done);
  return {
    kind: round.kind,
    region: round.region,
    size: round.size,
    ...(round.set && { set: round.set }),
    whole: isOver(round),
    began: new Date(round.began).toISOString(),
    ended: new Date(now).toISOString(),
    seconds: Math.round(round.ms / 1000),
    asked: total(round),
    first: firstTry(round),
    wide: Boolean(round.wide),
    answers: list.map(([x, n]) => `${x} ${n}`),
  };
}

const KINDS = ['places', 'capitals', 'rivers', 'own'];
const count = (v) => (Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0);
/** A record as the rules use it, or null when nothing in it can be used. An agent may have written it, so nothing is taken on trust. */
export function readRound({ id, created, data }) {
  if (!data || typeof data !== 'object') return null;
  const kind = String(data.kind ?? '').toLowerCase();
  if (!KINDS.includes(kind)) return null;
  const answers = [];
  for (const text of Array.isArray(data.answers) ? data.answers : []) {
    const m = typeof text === 'string' && /^(.+) ([0-3])$/s.exec(text.trim());
    if (!m) continue;
    const x = kind === 'rivers' ? m[1].toLowerCase() : kind === 'own' ? m[1] : m[1].toUpperCase();
    if (!answers.some(([y]) => y === x)) answers.push([x, Number(m[2])]);
  }
  const ended = Date.parse(data.ended);
  // A round cannot have ended after it was saved, whatever the record says.
  const when = Math.min(Number.isFinite(ended) ? ended : created, created);
  const region = String(data.region ?? '').toLowerCase();
  return {
    id,
    kind,
    region: regionOf(region) ? region : '',
    set: kind === 'own' ? String(data.set ?? '') : '',
    size: String(data.size ?? ''),
    wide: Boolean(data.wide),
    whole: data.whole === true && answers.length > 0 && answers.length === count(data.asked),
    seconds: count(data.seconds),
    first: answers.filter(([, n]) => n === 1).length,
    asked: answers.length,
    when,
    answers,
  };
}

// ---- the memory ----

const HOUR = 3600e3;
const DAY = 24 * HOUR;
/** How long something is left alone, by how many times running it was found at the first try. */
const REST = [0, 8 * HOUR, 3 * DAY, 10 * DAY, 30 * DAY, 90 * DAY];
/** Found at the first try in this many rounds running, a thing is known. */
export const KNOWN = 2;

const keyOf = (round, x) => (round.kind === 'own' ? `own:${round.set}:${x}` : `${round.kind}:${x}`);
/**
 * What is remembered of each thing: { run, last, n }, `n` being the try that found it last, 0 for none. It is worked out from the
 * rounds alone, in the order they ended, so two phones with the same records remember the same.
 */
export function remember(rounds) {
  const memory = new Map();
  for (const round of [...rounds].sort((a, b) => a.when - b.when || (a.id < b.id ? -1 : 1)))
    for (const [x, n] of round.answers) {
      const key = keyOf(round, x);
      const before = memory.get(key)?.run ?? 0;
      memory.set(key, { run: n === 1 ? Math.min(before + 1, REST.length - 1) : 0, last: round.when, n });
    }
  return memory;
}

export const memoryKey = (about, x) => keyOf(about, x);
/** 'new', 'missed', 'met' (found once) or 'known'. */
export function stateOf(memory, about, x) {
  const m = memory.get(keyOf(about, x));
  return !m ? 'new' : m.run >= KNOWN ? 'known' : m.run ? 'met' : 'missed';
}
export const missed = (memory, about, ids) => ids.filter((x) => stateOf(memory, about, x) === 'missed');

/**
 * Picks `n` of `ids` for a round: up to half of them what was missed, then what is due again, then what was never asked, and last what
 * is known and rests, longest rested first.
 */
export function pick(memory, about, ids, n, { now, random }) {
  const late = (x) => {
    const m = memory.get(keyOf(about, x));
    return now - m.last - REST[m.run];
  };
  const groups = { missed: [], due: [], new: [], rest: [] };
  for (const x of shuffled(ids, random)) {
    const state = stateOf(memory, about, x);
    groups[state === 'new' || state === 'missed' ? state : late(x) >= 0 ? 'due' : 'rest'].push(x);
  }
  for (const group of [groups.missed, groups.due, groups.rest]) group.sort((a, b) => late(b) - late(a));
  const half = groups.missed.splice(0, Math.ceil(n / 2));
  return shuffled([...half, ...groups.due, ...groups.new, ...groups.missed, ...groups.rest].slice(0, n), random);
}

/** The best whole round like this one: most found at the first try, then the least time. */
export function best(rounds, about) {
  const like = rounds.filter(
    (r) => r.whole && r.kind === about.kind && r.region === (about.region ?? '') && r.size === about.size && r.set === (about.set ?? '') && r.wide === Boolean(about.wide),
  );
  return like.reduce((a, r) => (!a || r.first / r.asked > a.first / a.asked || (r.first / r.asked === a.first / a.asked && r.seconds < a.seconds) ? r : a), null);
}

// ---- sets of one's own ----

const LONGEST = 80;
const tidy = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
/** Every number a record may hold as text too, with a comma for its point. */
const number = (v) => (typeof v === 'string' && v.trim() ? Number(v.trim().replace(',', '.')) : typeof v === 'number' ? v : NaN);

/**
 * A set as it can be played: its name, its places with a name and a point, and in words what was left out and why. Nothing of the
 * record is changed.
 */
export function readSet({ id, data }) {
  const list = Array.isArray(data?.places) ? data.places : [];
  const places = [];
  const names = new Set();
  let unplaced = 0;
  let doubled = 0;
  for (const p of list) {
    const whole = tidy(p?.name);
    const name = whole.length > LONGEST ? `${whole.slice(0, LONGEST - 1).trim()}…` : whole;
    let lon = number(p?.longitude);
    const lat = number(p?.latitude);
    // Longitudes to 360 are counted on past 180 by some, and mean the same place.
    if (lon > 180 && lon <= 360) lon -= 360;
    if (!name || !(Math.abs(lon) <= 180) || !(Math.abs(lat) <= 85)) {
      unplaced++;
      continue;
    }
    const key = name.toLowerCase();
    if (names.has(key)) {
      doubled++;
      continue;
    }
    names.add(key);
    places.push({ code: name, name, at: [lon, lat] });
  }
  return { id, name: tidy(data?.name).slice(0, LONGEST) || 'A set with no name', places, unplaced, doubled };
}
