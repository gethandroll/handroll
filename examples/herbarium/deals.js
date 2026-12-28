// Which deal is which. A deal is named by a text, and the same name gives the same tables for ever: `s7` is the seventh
// sheet, `d2027-03-01` a day's, and `p-vase-3` the third the player asked for on that layout.
import { FLOWERS } from './flowers.js';
import { LAYOUTS, layoutById } from './layouts.js';
import { deal, dice, seedOf, shuffled } from './rules.js';

const IDS = FLOWERS.map((flower) => flower.id);

/** The order the sheets bring the flowers in. */
const ORDER = shuffled(IDS, dice(seedOf('album')));
/** How many flowers a sheet at most brings that no sheet before it had, once the first has brought its own. */
const NEW = 2;
/** How many the tables a player picks draw from, and how many the days of a month do: never the whole album at once. */
const PICKED = 30;
const MONTH = 24;

/**
 * The seeds of the first sheets, one for each layout, by how many of 60 careless plays clear them: all, for the first
 * four, then fewer and fewer, down to 6 in 10. The first can be cleared in whatever order its pairs are taken.
 */
const SEEDS = [32, 5, 1, 1, 7, 2, 7, 22, 17, 10, 18, 4, 3, 25, 1, 16, 8, 16, 2, 3, 4, 3, 7, 1];
export const LADDER = SEEDS.length;
/** The highest number a sheet can have. */
const LAST = 9999;

/** The nth sheet's layout: each in turn, few tiles first, and after that all of them again in an order of its own each time round. */
function layoutOf(n) {
  const [round, i] = [Math.floor((n - 1) / LAYOUTS.length), (n - 1) % LAYOUTS.length];
  return (round ? shuffled(LAYOUTS, dice(seedOf(`round ${round}`))) : LAYOUTS)[i];
}
const kindsIn = (layout) => Math.ceil(layout.places.length / 4);

/** How many flowers the sheets up to the nth have brought: as many as the largest of them needs, or a few more each time. */
function metBy(n) {
  let met = 0;
  for (let i = 1; i <= n && met < IDS.length; i++) met = Math.max(met + (i > 1 ? NEW : 0), kindsIn(layoutOf(i)));
  return Math.min(met, IDS.length);
}

/** The flowers of the nth sheet: the ones it is the first to bring, and others met before. */
function flowersOf(n, need) {
  const [before, met] = [metBy(n - 1), metBy(n)];
  return [...ORDER.slice(before, met), ...shuffled(ORDER.slice(0, before), dice(seedOf(`flowers ${n}`)))].slice(0, need);
}

/** How many sheets in a row may lack a record, lost or not sent yet, before a higher one counts as no true one. */
const GAP = 20;
const NAME = /^(?:s([1-9]\d{0,3})|d(\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01]))|p-([a-z]+)-([1-9]\d{0,3}))$/;
/** The parts of a deal's name, or null for a name that is none. */
function dealShape(name) {
  const [, sheet, day, id, nth] = NAME.exec(name) ?? [];
  return sheet || day || layoutById.has(id) ? { sheet: sheet && Number(sheet), day, id, nth: nth && Number(nth) } : null;
}

/** What a deal's name stands for: its layout, its first table and the flowers in it; null for a name that is none. */
export function dealNamed(name) {
  const shape = dealShape(name);
  if (!shape) return null;
  const { sheet, day, id, nth } = shape;
  const seed = seedOf(name);
  const layout = sheet ? layoutOf(sheet) : day ? LAYOUTS[8 + (seed % (LAYOUTS.length - 8))] : layoutById.get(id);
  const need = kindsIn(layout);
  const from = day ? shuffled(IDS, dice(seedOf(day.slice(0, 7)))).slice(0, MONTH) : ORDER.slice(0, PICKED);
  const flowers = sheet ? flowersOf(sheet, need) : shuffled(from, dice(seed)).slice(0, need);
  return { layout, flowers, sheet, day, nth, ...deal(layout, flowers, (sheet && SEEDS[sheet - 1]) ?? seed) };
}

/** A date's day as YYYY-MM-DD, by the clock on the wall. */
export const dayOf = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;

/** The day before a day. */
const before = (day) => {
  const date = new Date(`${day}T12:00`);
  date.setDate(date.getDate() - 1);
  return dayOf(date);
};

/**
 * What the records of cleared sheets come to. A record can hold anything its kind allows, whoever wrote it, so what makes
 * no sense is passed over: a flower there is none of, a sheet far beyond the ones before it.
 */
export function tally(records, today) {
  const cleared = records.filter((r) => r && typeof r.deal === 'string' && dealShape(r.deal));
  const pressed = new Map();
  for (const { flowers } of cleared)
    for (const id of new Set(Array.isArray(flowers) ? flowers : [])) if (IDS.includes(id)) pressed.set(id, (pressed.get(id) ?? 0) + 1);
  const days = new Set(cleared.flatMap(({ deal: name }) => (name[0] === 'd' ? [name.slice(1)] : [])));
  let streak = 0;
  for (let day = days.has(today) ? today : before(today); days.has(day); day = before(day)) streak++;
  let sheet = 1;
  const numbers = cleared.flatMap(({ deal: name }) => (name[0] === 's' ? [Number(name.slice(1))] : [])).sort((a, b) => a - b);
  for (const n of numbers) if (n < sheet + GAP) sheet = Math.max(sheet, n + 1);
  return {
    pressed,
    days,
    streak,
    sheet: Math.min(sheet, LAST), // the one to play next
    cleared: cleared.length,
    alone: cleared.filter((r) => r.hints === 0 && r.shuffles === 0).length,
    pairs: cleared.reduce((sum, r) => sum + (Number.isInteger(r.pairs) && r.pairs > 0 && r.pairs <= 100 ? r.pairs : 0), 0),
  };
}
