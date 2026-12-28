// What there is to find: the names of places, capitals and rivers, and which of them a round is about. It reads only the lists, not
// the map's lines, so the first screen need not wait for them.
import { PLACES } from './places.js';
import { CAPITALS, NOT_ASKED } from './capitals.js';
import { RIVERS } from './rivers.js';
import * as other from './names.js';
import { asked, isIn, REGIONS, regionOf } from './rules.js';

const rows = (text) => text.trim().split('\n').map((row) => row.split('|'));

export const places = rows(PLACES).map(([code, name, region, un]) => ({ code, name, region, un: un === 'un' }));
export const placeNamed = new Map(places.map((p) => [p.code, p]));
const listed = (codes) =>
  new Intl.ListFormat('en').format(
    [...codes].sort((a, b) => placeNamed.get(a).name.localeCompare(placeNamed.get(b).name, 'en')).map((c) => inWords('places', c)),
  );

/** Capitals: { code, place, name, at, note }. A place's second is `BO-2`. */
export const capitals = [];
for (const [place, name, at, note] of rows(CAPITALS)) {
  const nth = capitals.filter((c) => c.place === place).length + 1;
  capitals.push({ code: nth > 1 ? `${place}-${nth}` : place, place, name, at: at.split(' ').map(Number), note });
}
/** Why a place's capital is not asked. */
export const notAsked = new Map(rows(NOT_ASKED));

/** Rivers: { code, name, regions, through, courses }, the courses packed as atlas.js reads them. */
export const rivers = rows(RIVERS).map(([code, name, regions, through, ...courses]) => ({ code, name, regions, through: through.split(' '), courses }));

const byCode = { capitals: new Map(capitals.map((c) => [c.code, c])), rivers: new Map(rivers.map((r) => [r.code, r])), places: placeNamed };

/** The codes a round about `kind` in `region` can ask, `set` being the set when it is one's own. */
export function pool({ kind, region, wide }, set) {
  if (kind === 'own') return (set?.places ?? []).map((p) => p.code);
  const where = regionOf(region);
  if (kind === 'rivers') return where.river ? rivers.filter((r) => r.regions.includes(where.river)).map((r) => r.code) : [];
  const codes = asked(places, where, wide).map((p) => p.code);
  if (kind === 'places') return codes;
  const within = new Set(codes);
  return capitals.filter((c) => within.has(c.place)).map((c) => c.code);
}
export const allIn = (region) => places.filter((p) => isIn(regionOf(region), p)).map((p) => p.code);

/** The name that is asked. */
export const nameOf = (kind, code) => byCode[kind]?.get(code)?.name ?? code;
/** Ends a sentence, once: "Washington, D.C." has its stop. */
export const stop = (text) => (text.endsWith('.') ? text : `${text}.`);
const THE = new Set('BQ BS CC CF CK DO FK FO GB GM GS IM IO KM KY MH MP MV NL PH PN SB SC TC TF UM US VG VI AE AX'.split(' '));
/** The name inside a sentence: "the Gambia", "the Nile". */
export const inWords = (kind, code) => `${kind === 'rivers' || (kind === 'places' && THE.has(code)) ? 'the ' : ''}${nameOf(kind, code)}`;

/** Whose capital a town is, in words that stay true for a place outside the United Nations. */
export const cityOf = (city) => `${placeNamed.get(city.place).un ? 'A capital of' : 'The seat of government of'} ${inWords('places', city.place)}`.replace('A capital', capitals.filter((c) => c.place === city.place).length > 1 ? 'A capital' : 'The capital');

/** What was found, in a breath, for the moment before the next question. */
export function told(kind, code) {
  if (kind === 'places') {
    const own = capitals.filter((c) => c.place === code).map((c) => c.name);
    return own.length ? stop(`${nameOf(kind, code)}, capital ${new Intl.ListFormat('en').format(own)}`).replace(', capital', placeNamed.get(code).un ? ', capital' : ', seat of government') : stop(nameOf(kind, code));
  }
  if (kind === 'capitals') return stop(`${nameOf(kind, code)}, ${placeNamed.get(byCode.capitals.get(code).place).name}`);
  return stop(kind === 'rivers' ? inWords(kind, code) : code);
}

const INSIDE = new Map([
  ['RS', 'Kosovo lies'],
  ['SO', 'Somaliland lies'],
  ['CY', 'Northern Cyprus lies'],
  ['GE', 'Abkhazia and South Ossetia lie'],
  ['MD', 'Transnistria lies'],
]);
/** One plain sentence more on a thing: a place's capital, a capital's place, a river's countries. */
export function about(kind, code) {
  if (kind === 'places') {
    const own = capitals.filter((c) => c.place === code);
    const [first] = own;
    const inside = INSIDE.has(code) ? ` ${INSIDE.get(code)} inside it on the United Nations’ map.` : '';
    if (!first) return (notAsked.get(code) ?? '') + inside;
    const word = placeNamed.get(code).un ? (own.length > 1 ? 'Capitals' : 'Capital') : 'Seat of government';
    return `${stop(`${word}: ${new Intl.ListFormat('en').format(own.map((c) => c.name))}`)}${first.note ? ` ${first.note}` : ''}${inside}`;
  }
  if (kind === 'capitals') {
    const city = byCode.capitals.get(code);
    return `${cityOf(city)}.${city.note ? ` ${city.note}` : ''}`;
  }
  if (kind === 'rivers') return `Runs through or along ${listed(byCode.rivers.get(code).through)}.`;
  return '';
}

// ---- finding a name ----

/** Text as a search compares it: no accents, case or signs, and "St" and "&" written out. */
export const plain = (text) =>
  String(text)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('ø', 'o')
    .replaceAll('&', ' and ')
    .replace(/[.'’‘]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\bst\b/g, 'saint')
    .replace(/^the /, '');
const others = Object.fromEntries(
  [['places', other.PLACES], ['capitals', other.CAPITALS], ['rivers', other.RIVERS]].map(([kind, text]) => [
    kind,
    text
      .trim()
      .split('\n')
      .flatMap((row) => {
        const [code, names] = [row.slice(0, row.indexOf(':')), row.slice(row.indexOf(':') + 1).split('|')];
        return names.flatMap((list, part) =>
          list
            .split(',')
            .map((name) => name.trim())
            .filter(Boolean)
            .map((name) => ({ x: code, name, key: plain(name), part: part > 0 })),
        );
      }),
  ]),
);
const SELF = new Set(['Kosovo', 'Somaliland', 'Northern Cyprus', 'Abkhazia', 'South Ossetia', 'Transnistria']);
/**
 * What a few letters mean, over the whole world: { x, by }, `by` saying which other name it was found by. Its own name first, then an other
 * name, then the town or the place it belongs to. `own` are the codes to look in for a set of one's own.
 */
export function find(kind, text, own) {
  const q = plain(text);
  if (own) return own.filter((x) => plain(x).includes(q)).map((x) => ({ x }));
  const within = (key) => key.startsWith(q) || (q.length > 1 && ` ${key}`.includes(` ${q}`)) || (q.length > 2 && key.includes(q));
  const found = new Map();
  const add = (x, by) => found.has(x) || found.set(x, { x, by });
  const all = [...byCode[kind].values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));
  for (const thing of all) if (plain(thing.name).startsWith(q)) add(thing.code);
  for (const thing of all) if (within(plain(thing.name))) add(thing.code);
  for (const o of others[kind])
    if (within(o.key)) add(o.x, SELF.has(o.name) ? `${o.name} lies inside it on the United Nations’ map.` : o.part ? `${o.name} is a part of it.` : `Also called ${stop(o.name)}`);
  if (q.length > 2) {
    if (kind === 'places') for (const c of capitals) if (within(plain(c.name)) || others.capitals.some((o) => o.x === c.code && within(o.key))) add(c.place);
    if (kind === 'capitals') for (const c of capitals) if (within(plain(placeNamed.get(c.place).name)) || others.places.some((o) => o.x === c.place && !o.part && within(o.key))) add(c.code);
    if (kind === 'rivers') for (const r of rivers) if (r.through.some((c) => within(plain(placeNamed.get(c).name)))) add(r.code);
  }
  return [...found.values()];
}
const placeFor = (kind, code) => placeNamed.get(kind === 'capitals' ? byCode.capitals.get(code).place : code);
/** Whether a thing is asked only when every inhabited place is. */
export const needsWide = (kind, code) => kind !== 'rivers' && !placeFor(kind, code).un;
/** The region to look for a thing in, or null when `here` is the one. */
export function regionFor(kind, code, here) {
  const regions = REGIONS.filter((r) => r.id !== 'world' && r.id !== 'caribbean').concat(REGIONS.filter((r) => r.id === 'world'));
  const holds = (r) => (kind === 'rivers' ? rivers.find((x) => x.code === code).regions.includes(r.river ?? '-') : isIn(r, placeFor(kind, code)));
  return holds(regionOf(here)) ? null : regions.find(holds).id;
}
