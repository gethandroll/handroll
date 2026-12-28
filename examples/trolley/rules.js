// What Trolley knows about a list, with no page and no network: what a thing is called and which aisle it is in, what
// somebody typed, what each tap does to a thing, and how two phones' taps meet. Every time is in unix milliseconds.
import { AISLES, ALSO, COMMON, THINGS } from './words.js';

const DAY = 24 * 60 * 60 * 1000;

// ---- names ----

/** Alone, these are not more of the same: peppers are a vegetable and pepper is a spice. */
const ALONE = new Set(['peppers', 'mints', 'pastries', 'greens']);
const IE = new Set(['cookies', 'brownies', 'smoothies', 'veggies', 'goodies', 'quiches', 'brioches', 'magpies', 'toothaches', 'zombies', 'smarties']);
/** One word as it is counted once: "tomatoes" and "tomato" are one thing on the list. */
export function single(word) {
  if (word.length < 4 || !word.endsWith('s') || /(ss|us|is|ous)$/.test(word)) return word;
  if (IE.has(word)) return word.slice(0, -1);
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (/(ch|sh|ss|x|zz|o)es$/.test(word)) return word.slice(0, -2);
  return word.slice(0, -1);
}
/** Without the marks on Latin letters, to find an aisle and what to offer: "jalapeños" is in words.js as "jalapenos". */
const bare = (text) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
function spelled(text) {
  const all =
    text
      .normalize('NFC')
      .replace(/['’`]/g, '')
      .toLowerCase()
      .replace(/yoghourt|yogurt/g, 'yoghurt')
      .replace(/&/g, ' and ')
      .match(/[\p{L}\p{M}\p{N}]+|\p{Extended_Pictographic}/gu) ?? [];
  // The plural is English, so a word with any other letter is left as it is: pâtes are no pâte.
  return all.length === 1 && ALONE.has(all[0]) ? all : all.map((word) => (/^[a-z]+$/.test(word) ? single(word) : word));
}
/**
 * What makes two entries the same thing: its name, whatever its capitals, English plural and punctuation. A mark on a letter
 * makes another word in many languages (bò is beef and bơ is butter), so it counts.
 */
export function keyOf(name) {
  if (!keys.has(name)) keys.set(name, spelled(name).join(' ') || name.trim());
  return keys.get(name);
}
const keys = new Map(); // asked for the same few hundred names at every tap
/** A name as the list shows it. Capitals somebody typed inside it stay. */
export const titled = (name) => {
  const text = name.trim().replace(/\s+/g, ' ');
  return text.charAt(0).toLocaleUpperCase() + text.slice(1);
};

// ---- aisles ----

const known = new Map();
/** Every thing in words.js with its key and aisle, to offer while somebody types. */
export const CATALOGUE = Object.entries(THINGS).flatMap(([aisle, text]) =>
  text.split(',').map((raw) => {
    const name = titled(raw);
    const key = keyOf(name);
    if (!known.has(key)) known.set(key, aisle);
    return { name, key, aisle };
  }),
);
for (const [aisle, text] of Object.entries(ALSO))
  for (const raw of text.split(',')) if (!known.has(keyOf(raw))) known.set(keyOf(raw), aisle);
const common = new Set(COMMON.split(',').map(keyOf));
const LONGEST = 4;
const words = [...known.keys()].filter((k) => !k.includes(' ') && k.length > 4);

/** Whether one letter added, dropped, changed or swapped with its neighbour makes one word the other. */
function near(a, b) {
  if (Math.abs(a.length - b.length) > 1 || a === b) return a === b;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1) || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
}

/**
 * The aisle a name belongs in, or null. The longest part of it that is a known thing decides, and of two as long the
 * last, since that is what the thing is: orange juice is a juice, a bread knife no bread.
 */
export function aisleOf(name) {
  const parts = spelled(bare(name));
  if (!parts.length) return null;
  if (parts[0] === 'frozen') return 'frozen';
  const find = (all) => {
    let best = null;
    for (let end = all.length; end > 0; end--)
      for (let size = Math.min(LONGEST, end); size > 0; size--) {
        const aisle = known.get(all.slice(end - size, end).join(' '));
        if (aisle && size > (best?.size ?? 0)) best = { size, aisle };
      }
    return best;
  };
  let best = find(parts);
  if (!best) best = find(parts.map((p) => (p.length > 4 && words.find((w) => w[0] === p[0] && near(w, p))) || p));
  if (!best) return null;
  if (['tin', 'tinned', 'can', 'canned'].includes(parts[0]) && ['veg', 'meat', 'frozen'].includes(best.aisle)) return 'dry';
  return best.aisle;
}

/**
 * The aisles of a list, in its order. Two of one name, made on two phones at once, are one: it has the `ids` of both. What
 * has no aisle is in the last one, so it is there even when whoever wrote the aisles left it out.
 */
export function aislesOf(shop) {
  const all = new Map();
  for (const { id, name, tone } of placed(shop).filter(there)) {
    const had = all.get(keyOf(name));
    if (!had) all.set(keyOf(name), { id, name, tone, ids: [id] });
    else {
      had.ids.push(id);
      if (id === 'other') had.id = id;
    }
  }
  return [...all.values()];
}
/** Where a thing is shown: where somebody put it, else by its name, else with everything else. */
export function placeOf(data, aisles) {
  const at = (id) => id && aisles.find((a) => (a.ids ?? [a.id]).includes(id))?.id;
  return at(data.aisle) ?? at(aisleOf(data.name)) ?? 'other';
}

// ---- what somebody typed ----

const UNITS = 'kg|kilos?|g|grams?|lbs?|pounds?|oz|ml|cl|l|litres?|liters?|pints?|pt|gallons?|packs?|packets?|pkts?|bags?|boxe?s?|bottles?|cans?|tins?|jars?|tubs?|loaves|loaf|bunch(?:es)?|dozen|rolls?|multipacks?|cartons?|punnets?|slices?|cloves?|heads?|sticks?|bars?|tubes?|trays?|crates?|cases?|pairs?|cups?|tbsps?|tsps?';
const NUMBER = '\\d+ \\d+/\\d+|\\d+(?:[.,]\\d+)?(?:\\s?/\\s?\\d+)?|½|¼|¾';
const FRONT = new RegExp(`^((?:${NUMBER})(?:\\s*[x×]\\s*(?:${NUMBER})|\\s*[x×])?\\s?(?:${UNITS})(?![\\p{L}\\p{N}]))\\s*(?:of\\s+)?(.+)$`, 'iu');
const TIMES = new RegExp(`^(${NUMBER})\\s*[x×]?\\s+(.+)$`, 'iu');
const BACK = new RegExp(`^(.+?)(?:\\s+[-–]\\s+|\\s*:\\s*|\\s+)(?:[x×]\\s?(${NUMBER})|(${NUMBER})\\s?[x×]?|((?:${NUMBER})\\s?(?:${UNITS})))$`, 'iu');
const ONE = new RegExp(`^an? (?=(?:${UNITS}) )`, 'i');
const OF = new RegExp(`^(?:${UNITS}) (?=of (?!\\d))`, 'i');
const PACK = /^((?:\d+ )?(?:packs?|box(?:es)?|bags?|trays?) of \d+) (.+)$/i;
/** Names that start or end with a number of their own. */
const NUMBERED = /^(7 ?up|5 spice|00 flour|50\/50)|\b(vitamin b ?\d+|spf ?\d+|size \d+|no\.? ?\d+|omega ?\d+|factor \d+|e ?45|wd ?40|coke zero)$/i;

/** One thing as typed: "2 milk, lactose-free" is Milk, two of it, with a note. */
export function parse(text) {
  let rest = text
    .trim()
    .replace(/^(?:[-*•·–—☐☑✓✔]|\[[ xX]?\]|\d+[.)](?=\s))\s*/u, '')
    .replace(/^\[[ xX]?\]\s*/, '')
    .replace(/\s+/g, ' ')
    .replace(/^half (an? )?(?=\p{L})/iu, '½ ')
    .replace(ONE, '1 ')
    .replace(OF, (unit) => `1 ${unit.toLowerCase()}`);
  let note = '';
  const comma = rest.match(/^([^,;(]+?)\s*(?:[,;]\s+|\((?=.+\)$))(.+?)\)?$/);
  // A name comes first, so in "2, milk" the comma is only a pause.
  if (comma && !/^[\d\s.]+$/.test(comma[1])) [rest, note] = [comma[1], comma[2].trim()];
  else rest = rest.replace(/^(\d+)[,;]\s+/, '$1 ');
  let qty = '';
  const pack = rest.match(PACK);
  if (pack) [, qty, rest] = pack;
  if (!qty && !NUMBERED.test(rest)) {
    let m;
    if ((m = rest.match(FRONT))) [, qty, rest] = m;
    else if ((m = rest.match(TIMES))) [, qty, rest] = m;
    else if ((m = rest.match(BACK))) [rest, qty] = [m[1], m[2] ?? m[3] ?? m[4]];
  }
  if (!qty && /^\d+$/.test(note)) [qty, note] = [note, ''];
  // Tins of tomatoes are not the tomatoes that lie with the salad: another thing, in another aisle.
  const tin = qty.match(/^(.*\d)\s?(?:[x×]\s?)?(tin|can)s?$/i);
  if (tin && ['veg', 'meat'].includes(aisleOf(rest))) [qty, rest] = [tin[1], `${tin[2].toLowerCase() === 'tin' ? 'tinned' : 'canned'} ${rest}`];
  const name = titled(rest).slice(0, 200);
  return name ? { name, ...(qty && { qty: qty.replace(/\s*[x×]\s*(?=\p{L})/u, ' ').trim().slice(0, 40) }), ...(note && { note: note.slice(0, 200) }) } : null;
}

/** What is said of a thing in a recipe and is no thing itself, though it may sound like one. */
const HOW = /^(minced|chopped|sliced|diced|grated|crushed|peeled|frozen|fresh|dried|ground|large|small|medium|ripe|cooked|raw|roughly|finely|smoked|salted|unsalted|optional)\b/i;

/**
 * Everything in a text: a thing a line, without the headings, the links and what was ticked already. On a line alone, as
 * somebody types it, a comma stands between things when the shop knows them: both of two, and two of more.
 */
export function parseAll(text) {
  const lines = text
    .split(/[\r\n\t]+/)
    .map((line) => line.trim())
    .filter((line) => line && !/:$|^\S+:\/\/\S+$|^www\.\S+$|^\W*\[[xX]\]|^[☑✓✔]/.test(line));
  const parts = lines.length === 1 ? lines[0].split(/[,;]\s*/).filter((p) => p.trim()) : [];
  const things = parts.every((p) => !HOW.test(p.trim()) && !/^\d+$/.test(p.trim())) && parts.filter((p) => aisleOf(parse(p)?.name ?? '')).length > 1;
  return (things ? parts : lines).map(parse).filter(Boolean);
}

/** What to offer for the letters typed so far: what this household has had before, then what shops have. */
export function suggest(text, items, count = 6) {
  const typed = parse(text);
  const want = typed && spelledStart(typed.name);
  if (!want) return [];
  const fits = (name) => {
    const at = spelledStart(name);
    return at.startsWith(want) ? 2 : ` ${at}`.includes(` ${want}`) ? 1 : 0;
  };
  const own = items
    .filter((i) => !i.data.forgot)
    .map((i) => ({ name: i.data.name, key: i.key, aisle: i.aisle, on: i.state === 'need', own: true, rank: fits(i.data.name) * 1000 + Math.min(i.data.times ?? 1, 900) }))
    .filter((s) => s.rank >= 1000);
  const had = new Set(own.map((s) => s.key));
  const shop = [];
  for (const thing of CATALOGUE) {
    const rank = fits(thing.name);
    if (!rank || had.has(thing.key)) continue;
    had.add(thing.key);
    shop.push({ ...thing, on: false, own: false, rank: rank * 1000 + (common.has(thing.key) ? 100 : 0) - thing.name.length });
  }
  const sorted = (all) => all.sort((a, b) => b.rank - a.rank);
  // What is on the list already comes last: it needs no tap.
  return [...sorted(own.filter((s) => !s.on)), ...sorted(shop).slice(0, 5), ...sorted(own.filter((s) => s.on)), ...shop.slice(5)].slice(0, count).map((s) => ({ ...s, ...(typed.qty && { qty: typed.qty }), ...(typed.note && { note: typed.note }) }));
}
const spelledStart = (text) => bare(text).replace(/['’`]/g, '').toLowerCase().replace(/yogurt/g, 'yoghurt').trim();

// ---- a thing on the list ----
//
// Two people change one list and may not see each other's changes for hours. So a thing keeps, for each of its fields, the
// last few changes made to it: when, by whom and to what. What it is now is worked out from those by one rule: the latest
// change stands, unless it was taken back. To join what two phones know, or two records of one thing, is to put their changes
// together, which comes out the same in any order and however often. To take a change back is to mark it, so what was there
// before it, or came from the other phone meanwhile, stands again.
//
// The changes are in `log`, for the phones. The fields beside it are what they come to, for everyone who reads the record. An
// agent writes those alone: a field that is not what its changes come to was changed by one, when the record was (`whole`).

const FIELDS = ['name', 'state', 'qty', 'note', 'aisle', 'shop'];
const KEEP = 6; // changes to a field, and as many taken back: more than there are people on a list

/** 'need' on the list, 'got' in the trolley, or 'off'. Finishing a shop writes one moment, and what was got by then is off. */
export const stateOf = (d, cleared = 0) => (d.state === 'got' ? (d.got > cleared ? 'got' : 'off') : d.state === 'need' ? 'need' : 'off');

const plain = (qty) => (/^\d+$/.test(qty) ? Number(qty) : null);
/** Two amounts asked for at once. Two people who each want milk want one milk; of two numbers the larger is enough. */
export function more(a = '', b = '') {
  if (!a || !b || a === b) return a || b;
  if (plain(a) !== null && plain(b) !== null) return plain(b) > plain(a) ? b : a;
  return a.split(' + ').includes(b) ? a : b.split(' + ').includes(a) ? b : `${a} + ${b}`.slice(0, 40);
}
export const both = (a = '', b = '') => (!b || a.toLowerCase().includes(b.toLowerCase()) ? a : !a || b.toLowerCase().includes(a.toLowerCase()) ? b : `${a}; ${b}`.slice(0, 200));
export const union = (a = [], b = []) => [...a, ...b.filter((x) => !a.includes(x))];

const inOrder = (a, b) => a.at - b.at || (a.by < b.by ? -1 : a.by > b.by ? 1 : 0);
export const alike = (a, b) => a.at === b.at && a.by === b.by;
/** The changes to one field from two sides, each once and oldest first; the very same list when `b` says nothing new. */
function together(a = [], b = []) {
  const all = a.map((x) => (!x.undone && b.some((y) => y.undone && alike(x, y)) ? { ...x, undone: true } : x));
  for (const y of b) if (!a.some((x) => alike(x, y))) all.push(y);
  all.sort(inOrder);
  const last = [all.filter((x) => !x.undone).slice(-KEEP), all.filter((x) => x.undone).slice(-KEEP)];
  const kept = all.filter((x) => last[x.undone ? 1 : 0].includes(x));
  return kept.length === a.length && kept.every((x, n) => x === a[n]) ? a : kept;
}

/** Where a thing is, as the one field a tap changes: `{state, added, by, times, forgot}`. */
export const whereOf = ({ state, added, by, times, forgot }) => ({ state, added, by, times, forgot });
/**
 * What the changes to where a thing is come to. People who did the same one after another agree, and all are named: `by` who
 * asked for it, `who` got it or took it off. It was got when the first of them got it.
 */
function where(changes) {
  const all = changes.filter((c) => !c.undone);
  const last = all.at(-1);
  if (!last) return { state: 'off', forgot: true };
  let from = all.length - 1;
  while (from > 0 && all[from - 1].v.state === last.v.state && (last.v.state === 'need' || all[from - 1].v.added === last.v.added)) from--;
  const same = all.slice(from);
  const people = (lists) => lists.reduce((sum, list) => union(sum, list), []);
  return {
    ...last.v,
    added: Math.min(...same.map((c) => c.v.added ?? c.at)),
    times: Math.max(...same.map((c) => c.v.times ?? 1)),
    by: people(same.map((c) => c.v.by ?? [])),
    ...(last.v.state !== 'need' && { who: people(same.map((c) => (c.by ? [c.by] : []))) }),
    ...(last.v.state === 'got' && { got: same[0].at }),
  };
}
/** A thing with its fields as its changes have them. */
function settled(log) {
  const d = { log };
  for (const f of FIELDS) {
    const changes = log[f] ?? [];
    if (f === 'state') Object.assign(d, where(changes));
    // A thing always has a name, though the tap that gave it was taken back.
    else d[f] = (changes.findLast((c) => !c.undone) ?? (f === 'name' ? changes.at(-1) : undefined))?.v;
  }
  return Object.fromEntries(Object.entries(d).filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length)));
}

/** The change to a field that stands, if one does. */
export const standing = (d, f) => d?.log?.[f]?.findLast((c) => !c.undone);

/** Who makes a change on a phone that has not heard yet who is signed in: it is kept so, and named when that is known. */
export const UNNAMED = '?';
/** A thing, or the shop, with `by` as the one who made the changes that had no name yet. */
export const named = (data, by) =>
  JSON.parse(JSON.stringify(data), (k, v) => (k !== 'by' && k !== 'who' ? v : v === UNNAMED ? by : Array.isArray(v) ? [...new Set(v.map((x) => (x === UNNAMED ? by : x)))] : v));

/** When any of these fields was last changed. */
export const lastChange = (d, fields) => Math.max(0, ...fields.flatMap((f) => (d?.log?.[f] ?? []).map((c) => c.at)));

/** A thing after somebody changes some of its fields, or a new one, which goes by `id` from then on. */
export function change(d, fields, { at, by, id }) {
  const log = { ...(d?.log ?? { ids: [id] }) };
  for (const [f, v] of Object.entries(fields)) log[f] = together(log[f], [{ at, by, v: f === 'state' ? JSON.parse(JSON.stringify(v)) : (v ?? null) }]);
  return settled(log);
}
/** A thing after somebody takes back what they changed at that time. */
export function takeBack(d, { at, by }) {
  const log = { ...d.log };
  for (const f of FIELDS) if (log[f]) log[f] = log[f].map((c) => (alike(c, { at, by }) ? { ...c, undone: true } : c));
  return settled(log);
}

/** What two sides know of one thing, put together; `a` itself when `b` says nothing new. */
export function join(a, b) {
  const log = { ...a.log, ids: union(a.log.ids, b.log.ids) };
  for (const f of FIELDS) if (a.log[f] || b.log[f]) log[f] = together(a.log[f], b.log[f]);
  for (const [f, with_] of [
    ['note', both],
    ['qty', more],
  ]) {
    // Two that nobody on the list has touched, as an agent writes them: what both say is kept.
    const [x, y] = [a.log[f]?.at(-1), b.log[f]?.at(-1)];
    const v = x && y && !x.by && !y.by && with_(x.v ?? '', y.v ?? '');
    if (v && v !== log[f].at(-1).v) log[f] = together(log[f], [{ at: Math.max(x.at, y.at) + 0.001, by: '', v }]);
  }
  return log.ids.length === a.log.ids.length && FIELDS.every((f) => log[f] === a.log[f]) ? a : settled(log);
}

const isText = (v) => typeof v === 'string';
const isList = (v, is) => Array.isArray(v) && v.every(is);
const isMissing = (v) => v === undefined || v === null;
/** Whether the changes in a record are as the phones write them. An agent can write anything there. */
export const sound = (log) =>
  !!log &&
  typeof log === 'object' &&
  (log.ids === undefined || (isList(log.ids, isText) && log.ids.length > 0)) &&
  FIELDS.every((f) => log[f] === undefined || isList(log[f], (c) => Number.isFinite(c?.at) && isText(c.by) && (f === 'state' ? isWhere(c.v) : isMissing(c.v) || isText(c.v))));
const isWhere = (v) => isText(v?.state) && (isMissing(v.by) || isList(v.by, isText)) && [v.added, v.times].every((n) => isMissing(n) || Number.isFinite(n));

/**
 * The thing in a record, as Handroll gave it. `was` is the thing this phone last read in it, for the changes an agent dropped
 * when it wrote the record anew.
 */
export function whole({ id, data, updated }, was) {
  const log = { ...(sound(data.log) ? data.log : was?.log) };
  log.ids ??= [id];
  const now = settled(log);
  for (const f of FIELDS) {
    const same = f === 'state' ? now.state === data.state && !now.forgot === !data.forgot : (now[f] ?? '') === (data[f] ?? '');
    if (same && log[f]) continue;
    if (f !== 'state' && !log[f] && !data[f]) continue;
    // After every change it was made on, though this phone's clock is ahead of Handroll's.
    const at = Math.max(updated, lastChange({ log }, [f]) + 0.001);
    const again = data.state === 'need' && log.state && now.state !== 'need';
    const v = f !== 'state' ? (data[f] ?? null) : { ...whereOf(data), added: again || data.added === undefined ? at : data.added, times: again ? (now.times ?? 0) + 1 : (data.times ?? 1) };
    log[f] = together(log[f], [{ at, by: '', v: f === 'state' ? JSON.parse(JSON.stringify(v)) : v }]);
  }
  return settled(log);
}

// ---- the shop: the aisles, and when each trolley was emptied ----
//
// The same rule: an aisle's name and its place keep their latest change, an aisle deleted stays in the record as `gone`, and
// each finish is an entry of its own.

const there = (a) => (a.gone ?? 0) <= (a.back ?? 0);
/** The aisles of a record with their places. Those an agent wrote are in the order it wrote them. */
function placed(shop) {
  const own = shop?.aisles ?? AISLES;
  const all = own.every((a) => a.pos !== undefined) ? own : own.map((a, n) => ({ ...a, pos: n + 1 }));
  const whole_ = all.some((a) => a.id === 'other' && there(a)) ? all : [...all.filter((a) => a.id !== 'other'), { ...AISLES.at(-1), pos: Math.max(0, ...all.map((a) => a.pos)) + 1 }];
  return whole_.toSorted((a, b) => a.pos - b.pos || (a.id < b.id ? -1 : 1));
}

const finishes = (shop) => (shop.finished ?? []).filter((f) => !f.undone).toSorted(inOrder);
/** When the last shop was finished, by whom, and when the one before it was: two trolleys on one day are one shop. */
export function lastOf(shop) {
  const all = finishes(shop);
  let n = all.length - 1;
  const end = all[n];
  while (n > 0 && all[n].at - all[n - 1].at < DAY / 2) n--;
  return { cleared: end?.at ?? 0, by: end?.by, before: all[n - 1]?.at ?? 0 };
}

/** The shop after a tap, or the same data when it does nothing. */
export function applyShop(d, op) {
  if (op.do === 'finish') return { ...d, finished: together(d.finished, [{ at: op.at, by: op.by }]) };
  if (op.do === 'unfinish') return { ...d, finished: d.finished?.map((f) => (alike(f, { at: op.of, by: op.by }) ? { ...f, undone: true } : f)) };
  const aisles = placed(d);
  const at = aisles.find((a) => a.id === op.id);
  const shown = aisles.filter(there);
  /** A place just before the aisle with that id, or after them all. */
  const before = (id, others) => {
    const to = others.findIndex((a) => a.id === id);
    if (to < 0) return Math.max(0, ...others.map((a) => a.pos)) + 1;
    return to === 0 ? others[0].pos - 1 : (others[to - 1].pos + others[to].pos) / 2;
  };
  if (op.do === 'aisle-add') {
    if (at) return there(at) ? d : { ...d, aisles: aisles.map((a) => (a === at ? { ...a, back: op.at } : a)) };
    return { ...d, aisles: [...aisles, { id: op.id, name: op.name, tone: op.tone, pos: before(shown[0].id, shown), named: op.at, moved: op.at }] };
  }
  if (!at || !there(at)) return d;
  // Those of one name are shown as one, and change as one.
  const those = shown.filter((a) => keyOf(a.name) === keyOf(at.name));
  const set = (fields) => ({ ...d, aisles: aisles.map((a) => (those.includes(a) ? { ...a, ...fields } : a)) });
  if (op.do === 'aisle-name') return set({ name: op.name, named: op.at });
  if (op.do === 'aisle-drop') return those.some((a) => a.id === 'other') ? d : set({ gone: op.at });
  if (op.do === 'aisle-move')
    return set({
      pos: before(
        op.before,
        shown.filter((a) => !those.includes(a)),
      ),
      moved: op.at,
    });
  return d;
}

/** What two sides know of the shop, put together; `a` itself when `b` says nothing new. */
export function joinShop(a, b) {
  const finished = together(a.finished, b.finished);
  let aisles = a.aisles;
  if (b.aisles) {
    const [x, y] = [a.aisles ? placed(a) : [], placed(b)];
    let news = !a.aisles;
    const all = x.map((one) => {
      const two = y.find((z) => z.id === one.id);
      const out = { ...one };
      const take = (time, ...fields) => {
        if (!((two?.[time] ?? 0) > (one[time] ?? 0))) return;
        news = true;
        for (const f of [time, ...fields]) out[f] = two[f];
      };
      take('named', 'name');
      take('moved', 'pos');
      take('gone');
      take('back');
      return out;
    });
    for (const two of y) if (!x.some((one) => one.id === two.id)) news = !!all.push(two);
    if (news) aisles = all;
  }
  return finished === (a.finished ?? finished) && aisles === a.aisles && (a.finished || !finished.length) ? a : { ...a, ...(aisles && { aisles }), ...(finished.length && { finished }) };
}

/** The shop in a record. An aisle that an agent left out when it wrote the aisles anew is gone, and the order is the one it wrote. */
export function wholeShop({ data, updated }, was) {
  if (!data.aisles || !was?.aisles || data.aisles.every((a) => a.pos !== undefined)) return data;
  const left = placed(was).filter((a) => !data.aisles.some((x) => x.id === a.id));
  return { ...data, aisles: [...data.aisles.map((a, n) => ({ ...a, pos: n + 1, moved: updated, named: updated })), ...left.map((a) => (there(a) ? { ...a, gone: updated } : a))] };
}

// ---- what the page shows ----

export const oldestFirst = (a, b) => a.created - b.created || (a.id < b.id ? -1 : 1);
/** Whether two are one thing: they go by one id, whatever they are called now. */
export const meets = (a, b) => a.log.ids.some((id) => b.log.ids.includes(id));

/** Every thing this household has had on its list, on it or not, from what is known of them: `{id, ids, key, data, state, aisle}`, oldest addition first. */
export function view(all, shop) {
  const aisles = aislesOf(shop);
  const { cleared } = lastOf(shop);
  const at = new Map(); // the thing each id, and each name, leads to
  const things = new Set();
  for (const data of all) {
    // Under one id before under one name: a thing renamed on the other phone is still that thing.
    const had = data.log.ids.map((id) => at.get(id)).find(Boolean) ?? at.get(`= ${keyOf(data.name)}`);
    const thing = had ?? {};
    if (had && at.get(`= ${had.key}`) === had) at.delete(`= ${had.key}`);
    thing.data = had ? join(had.data, data) : data;
    thing.key = keyOf(thing.data.name);
    things.add(thing);
    // Renamed by what was just joined, it can be another that is there.
    const other = at.get(`= ${thing.key}`);
    if (other && other !== thing) {
      thing.data = join(other.data, thing.data);
      things.delete(other);
    }
    at.set(`= ${keyOf(thing.data.name)}`, thing);
    for (const id of thing.data.log.ids) at.set(id, thing);
  }
  return [...things]
    .map(({ data }) => ({ id: data.log.ids[0], ids: data.log.ids, key: keyOf(data.name), data, state: stateOf(data, cleared), aisle: placeOf(data, aisles) }))
    .sort((a, b) => (a.data.added ?? 0) - (b.data.added ?? 0) || (a.key < b.key ? -1 : 1));
}

/** What the last finished shop took home, to put it all back on the list. */
export function lastShop(items, shop) {
  const { cleared, before } = lastOf(shop);
  return items.filter((i) => i.state === 'off' && i.data.state === 'got' && i.data.got > before && i.data.got <= cleared);
}
/** What is had most often and is not on the list, most often first. */
export const usuals = (items) => items.filter((i) => i.state === 'off' && !i.data.forgot).sort((a, b) => (b.data.times ?? 1) - (a.data.times ?? 1) || (b.data.added ?? 0) - (a.data.added ?? 0));

/** The list as text to send to somebody, by aisle, as `parseAll` reads it back. */
export function asText(items, aisles) {
  const line = ({ data: d }) => `- ${d.qty ? `${d.qty} ` : ''}${d.name}${d.note ? `, ${d.note}` : ''}`;
  return aisles
    .flatMap((a) => items.filter((i) => i.state === 'need' && i.aisle === a.id).map(line))
    .join('\n');
}
