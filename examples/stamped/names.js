// Finding a place by what people call it, and the six regions it is listed under.
//
// How the names here were checked, in December 2026: each code is held to the atlas by the test, and each place is found by
// the English name Unicode's CLDR gives it. Of the other names below 50 are CLDR's own in some language, found by program.
// The rest, former names, formal names and abbreviations such as Burma, Upper Volta or DRC, are not in CLDR and were read
// one by one by hand, against no single list. Capitals have their own file, which says how they were checked.
import { places } from './atlas.js';
import { CAPITALS } from './capitals.js';

/** The regions of the United Nations' M49 (unstats.un.org/unsd/methodology/m49), each with the sub-regions of places.js. */
export const REGIONS = {
  Europe: ['Northern Europe', 'Western Europe', 'Southern Europe', 'Eastern Europe'],
  Asia: ['Western Asia', 'Central Asia', 'Southern Asia', 'South-eastern Asia', 'Eastern Asia'],
  Africa: ['Northern Africa', 'Western Africa', 'Middle Africa', 'Eastern Africa', 'Southern Africa'],
  Americas: ['Northern America', 'Central America', 'Caribbean', 'South America'],
  Oceania: ['Australia and New Zealand', 'Melanesia', 'Micronesia', 'Polynesia'],
  Antarctica: ['Antarctica'],
};
const regionBySub = new Map(Object.entries(REGIONS).flatMap(([region, subs]) => subs.map((sub) => [sub, region])));
export const placeOf = new Map(places.map((p) => [p.code, { ...p, sub: p.region, region: regionBySub.get(p.region) }]));
export const listed = [...placeOf.values()].sort((a, b) => a.name.localeCompare(b.name, 'en'));

/**
 * Other names in use: formal and earlier ones, names in the place's own language, and well-known parts of a place. A part
 * says so when it is found ("Bali is in Indonesia"), an other name only leads there. The test holds each code to the atlas.
 */
const OTHER = `
AE:UAE, Emirates|Dubai, Abu Dhabi, Sharjah
AL:Shqiperi
AM:Hayastan
AQ:South Pole
AT:Osterreich|Tyrol, Tirol
AU:Oz|Tasmania, New South Wales, Queensland, Victoria
BA:Bosnia, Herzegovina, BiH
BE:Belgie, Belgique, Belgien|Flanders, Wallonia
BF:Upper Volta
BJ:Dahomey
BL:St Barts, St Barths
BN:Brunei Darussalam
BO:Plurinational State of Bolivia
BQ:BES Islands|Bonaire, Saba, Sint Eustatius, Statia
BR:Brasil
BW:Bechuanaland
BY:Byelorussia, White Russia
BZ:British Honduras
CC:Keeling Islands
CD:Democratic Republic of the Congo, Congo Kinshasa, DRC, Zaire, Belgian Congo
CF:CAR
CG:Republic of the Congo, Congo Brazzaville
CH:Schweiz, Suisse, Svizzera, Helvetia
CI:Ivory Coast
CL:|Easter Island, Rapa Nui
CN:PRC, People's Republic of China, Mainland China|Tibet, Inner Mongolia, Hainan
CV:Cape Verde
CY:Kypros
CZ:Czech Republic, Cesko, Bohemia|Moravia
DE:Deutschland, Federal Republic of Germany, East Germany, West Germany|Bavaria
DK:Danmark
EC:|Galapagos Islands
EE:Eesti
EG:Misr
EH:Sahrawi Republic, Spanish Sahara
ES:Espana|Canary Islands, Tenerife, Balearic Islands, Mallorca, Majorca, Ibiza, Catalonia, Basque Country, Ceuta, Melilla
ET:Abyssinia
FI:Suomi|Lapland
FK:Falklands, Malvinas, Islas Malvinas
FM:Federated States of Micronesia|Pohnpei, Yap, Chuuk
FO:Faroes, Faeroe Islands
FR:|Corsica, Brittany
GB:UK, Great Britain, Britain|England, Scotland, Wales, Northern Ireland
GE:Sakartvelo
GH:Gold Coast
GL:Kalaallit Nunaat
GQ:Spanish Guinea
GR:Hellas, Ellada|Crete, Corfu, Rhodes
GW:Portuguese Guinea
HK:Hongkong
HR:Hrvatska|Dalmatia
HU:Magyarorszag
ID:Dutch East Indies|Bali, Java, Sumatra, Lombok, Borneo
IE:Eire, Republic of Ireland
IN:Bharat|Goa, Kerala
IO:Chagos Islands|Diego Garcia
IR:Persia
IS:Island
IT:Italia|Sicily, Sardinia, Tuscany
JP:Nippon, Nihon|Okinawa, Hokkaido
KH:Kampuchea
KI:Gilbert Islands
KN:St Kitts, Nevis
KP:Democratic People's Republic of Korea, DPRK, Korea
KR:Republic of Korea, Korea, ROK, 한국
LA:Lao People's Democratic Republic, Lao
LK:Ceylon
LT:Lietuva
LV:Latvija
MA:Maroc
MF:St Martin
MG:Malagasy Republic
MK:Macedonia, FYROM
MM:Burma
MO:Macau
MP:Saipan
MW:Nyasaland
MY:Malaya|Sabah, Sarawak, Penang, Langkawi, Borneo
NL:Holland, Nederland
NO:Norge
NZ:Aotearoa
PF:|Tahiti, Bora Bora, Moorea, Marquesas Islands
PG:PNG
PH:Pilipinas|Palawan, Luzon
PL:Polska
PS:State of Palestine, Palestinian Territories|West Bank, Gaza
PT:|Azores, Madeira
PW:Belau
RO:|Transylvania
RU:Russian Federation|Siberia, Kamchatka
SA:KSA, Kingdom of Saudi Arabia
SE:Sverige
SH:|Ascension Island, Tristan da Cunha
SI:Slovenija
SJ:Spitsbergen|Jan Mayen
SK:Slovensko
SR:Dutch Guiana, Surinam
SX:St Maarten
SY:Syrian Arab Republic
SZ:Swaziland
TF:|Kerguelen Islands
TH:Siam
TL:East Timor, Timor
TR:Turkey, Turkiye|Anatolia
TT:|Tobago
TV:Ellice Islands
TW:Republic of China, ROC, Formosa, Chinese Taipei
TZ:Tanganyika|Zanzibar
UM:|Wake Island, Midway, Baker Island, Johnston Atoll
US:US, USA, America, United States of America, States|Hawaii, Alaska, California, Florida, Texas, New York
VA:Holy See, Vatican
VG:BVI
VI:US Virgin Islands, USVI, American Virgin Islands
VN:Viet Nam
VU:New Hebrides
WS:Western Samoa
ZA:RSA
ZM:Northern Rhodesia
ZW:Rhodesia
`;

/**
 * Places people count that ISO 3166 does not list by themselves, and a point to put a stamp of one's own on. `in`: the
 * shape on this map that point lies in, which the test checks; it says nothing of whose the place is.
 */
export const OWN = [
  ['Kosovo', 20.9, 42.6, 'RS'],
  ['Somaliland', 44.6, 9.6, 'SO'],
  ['Northern Cyprus', 33.6, 35.27, 'CY'],
  ['Abkhazia', 41.1, 43.1, 'GE'],
  ['South Ossetia', 44.0, 42.3, 'GE'],
  ['Transnistria', 29.5, 47.0, 'MD'],
  ['England', -1.4, 52.6, 'GB'],
  ['Scotland', -4.2, 56.8, 'GB'],
  ['Wales', -3.7, 52.4, 'GB'],
  ['Northern Ireland', -6.7, 54.65, 'GB'],
  ['Hawaii', -155.5, 19.6, 'US'],
  ['Alaska', -152.0, 64.5, 'US'],
  ['Tibet', 89.0, 31.0, 'CN'],
  ['Bali', 115.15, -8.4, 'ID'],
  ['Zanzibar', 39.35, -6.15, 'TZ'],
  ['Canary Islands', -16.6, 28.27, 'ES'],
  ['Catalonia', 1.6, 41.8, 'ES'],
  ['Azores', -25.45, 37.78, 'PT'],
  ['Madeira', -16.95, 32.75, 'PT'],
  ['Sicily', 14.2, 37.6, 'IT'],
  ['Sardinia', 9.0, 40.1, 'IT'],
  ['Corsica', 9.1, 42.2, 'FR'],
  ['Crete', 24.9, 35.2, 'GR'],
  ['Tahiti', -149.45, -17.65, 'PF'],
  ['Tasmania', 146.6, -42.0, 'AU'],
];
/** Those of them that no place of the list is found by: a search says in plain words why. */
export const UNLISTED = ['Kosovo', 'Somaliland', 'Northern Cyprus', 'Abkhazia', 'South Ossetia', 'Transnistria'];

/** Names of what is now several places, or never was one: what to say, and which. */
const SEVERAL = [
  ['Soviet Union, USSR', 'The Soviet Union is several places now. Which were you in?', 'AM AZ BY EE GE KZ KG LV LT MD RU TJ TM UA UZ'],
  ['Yugoslavia', 'Yugoslavia is several places now. Which were you in?', 'BA HR ME MK RS SI'],
  ['Serbia and Montenegro', 'It is two places now. Which were you in?', 'ME RS'],
  ['Czechoslovakia', 'Czechoslovakia is two places now. Which were you in?', 'CZ SK'],
  ['Netherlands Antilles, Dutch Antilles', 'The Netherlands Antilles are several places now. Which were you in?', 'BQ CW SX'],
  ['Channel Islands', 'The Channel Islands are two places here. Which were you in?', 'GG JE'],
  ['Jerusalem', 'Israel and Palestine each name it as their capital. Whose stamp did you get?', 'IL PS'],
];

/** Text as a search compares it: no accents, case or signs, and "St" and "&" written out. */
export const plain = (text) =>
  String(text)
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('ø', 'o')
    .replaceAll('ß', 'ss')
    .replaceAll('&', ' and ')
    .replace(/[.'’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\bst\b/g, 'saint')
    .replace(/^the /, '');

const split = (text) => text.split(',').map((t) => t.trim()).filter(Boolean);
const others = OTHER.trim()
  .split('\n')
  .map((row) => [row.slice(0, 2), row.slice(3).split('|')])
  .filter(([code]) => placeOf.has(code));
const index = [
  ...listed.map((p) => ({ code: p.code, name: p.name, key: plain(p.name) })),
  ...others.flatMap(([code, [names, parts = '']]) => [
    ...split(names).map((name) => ({ code, name, key: plain(name), also: true })),
    ...split(parts).map((name) => ({ code, name, key: plain(name), part: true })),
  ]),
  ...CAPITALS.trim()
    .split('\n')
    .map((row) => row.split('|'))
    .filter(([code, city]) => plain(city) !== plain(placeOf.get(code).name))
    .map(([code, name]) => ({ code, name, key: plain(name), city: true })),
];

/** Names that lead to a place only when they are typed out, and are not said beside it. */
const EXACT = new Set(['Republic of China', 'ROC']);
const several = SEVERAL.flatMap(([names, say, codes]) => split(names).map((name) => ({ key: plain(name), say, codes: codes.split(' ') })));
const regions = Object.entries(REGIONS).slice(0, 5).flatMap(([region, subs]) => [
  { key: plain(region), say: `Places in ${region}`, has: (p) => p.region === region },
  ...subs.filter((sub) => sub !== region).map((sub) => ({ key: plain(sub), say: `Places in ${sub === 'Caribbean' ? 'the ' : ''}${sub}`, has: (p) => p.sub === sub })),
]);
/** What a name means that stands for several places: `{ say, places }`, or null. */
export function group(text) {
  const q = plain(text);
  const old = several.find((s) => s.key === q) ?? (q.length > 2 && several.find((s) => s.key.startsWith(q)));
  // `whole`: it was typed out, so that no single place is offered for it.
  if (old) return { say: old.say, places: old.codes.map((code) => placeOf.get(code)), whole: old.key === q };
  const area = regions.find((s) => s.key === q) ?? (q.length > 6 && regions.find((s) => s.key.startsWith(q)));
  return area ? { say: area.say, places: listed.filter(area.has) } : null;
}

// ---- names in other languages, as the phone knows them ----

/** Which languages are written with the letters typed: for a Latin word, those of the phone and a few that many use. */
const SCRIPTS = [
  [/\p{Script=Cyrillic}/u, ['ru', 'uk', 'bg', 'sr']],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, ['ja']],
  [/\p{Script=Han}/u, ['zh-Hans', 'zh-Hant', 'ja']],
  [/\p{Script=Hangul}/u, ['ko']],
  [/\p{Script=Arabic}/u, ['ar', 'fa', 'ur']],
  [/\p{Script=Hebrew}/u, ['he']],
  [/\p{Script=Greek}/u, ['el']],
  [/\p{Script=Thai}/u, ['th']],
  [/\p{Script=Devanagari}/u, ['hi', 'mr', 'ne']],
  [/\p{Script=Bengali}/u, ['bn']],
  [/\p{Script=Tamil}/u, ['ta']],
  [/\p{Script=Georgian}/u, ['ka']],
  [/\p{Script=Armenian}/u, ['hy']],
];
const spoken = new Map();
function inLanguage(language) {
  if (!spoken.has(language)) {
    let rows = [];
    try {
      const say = new Intl.DisplayNames(language, { type: 'region', fallback: 'none' });
      rows = listed.flatMap(({ code }) => {
        const name = say.of(code);
        return name ? [{ code, name, key: plain(name), also: true }] : [];
      });
    } catch {} // a language this browser does not know
    spoken.set(language, rows);
  }
  return spoken.get(language);
}
const abroad = (text) => (SCRIPTS.find(([letters]) => letters.test(text))?.[1] ?? [...(globalThis.navigator?.languages ?? []).filter((l) => !l.startsWith('en')), 'es', 'fr', 'de', 'it', 'pt', 'nl', 'pl', 'tr', 'sv']).flatMap(inLanguage);

/** Words cut short, as people write them: "S Korea", "N Macedonia". */
const FULL = { s: 'south', n: 'north', w: 'western', e: 'east', rep: 'republic', dem: 'democratic', is: 'islands' };
const written = (text) => {
  const words = plain(text).split(' ');
  return words.length > 1 ? words.map((w, i) => (i && w !== 'is' ? w : (FULL[w] ?? w))).join(' ') : words[0];
};

function ranked(rows, q) {
  const best = new Map();
  for (const row of rows) {
    const other = row.also || row.part || row.city;
    let rank;
    if (row.key === q) rank = row.part || row.city ? 0.5 : 0;
    else if (EXACT.has(row.name)) continue;
    else if (row.key.startsWith(q)) rank = other ? 2 : 1;
    else if (` ${row.key}`.includes(` ${q}`)) rank = other ? 4 : 3;
    else if (q.length > 2 && !row.city && row.key.includes(q)) rank = 5;
    else continue;
    // A city by a few letters would push the places aside: it is there once it is nearly typed.
    if (row.city && rank && (q.length < 4 || rank > 2)) continue;
    rank += placeOf.get(row.code).un ? 0 : 0.2;
    // Each place once, by the name that fits best.
    if (!(best.get(row.code)?.rank <= rank)) best.set(row.code, meant(row, rank));
  }
  return best;
}
const meant = (row, rank) => ({ place: placeOf.get(row.code), rank, ...(row.also && !EXACT.has(row.name) && { also: row.name }), ...(row.part && { part: row.name }), ...(row.city && { city: row.name }) });

/**
 * Places for what was typed, the likeliest first: { place, also, part, city }. `also` is the other name it was found by,
 * `part` one that is only a part of it, and `city` its capital.
 */
export function find(text, most = 12) {
  const q = written(text);
  if (!q || group(text)?.whole) return [];
  const best = ranked(index, q);
  const code = q.toUpperCase();
  if (q.length === 2 && placeOf.has(code) && !(best.get(code)?.rank <= 2.5)) best.set(code, { place: placeOf.get(code), rank: 2.5 });
  const sorted = (found) => [...found.values()].sort((a, b) => a.rank - b.rank || a.place.name.localeCompare(b.place.name, 'en')).slice(0, most);
  if ([...best.values()].some((f) => f.rank < 5)) {
    const found = sorted(best);
    // One that is exactly what was typed is meant, and not every longer name with the same letters somewhere inside.
    return found[0].rank < 1 ? found.filter((f) => f.rank < 5) : found;
  }
  if (q.length > 1 || !/[a-z]/.test(q)) {
    const other = sorted(ranked(abroad(text), q)).filter((f) => f.rank < (/[a-z]/.test(q) ? 3 : 6));
    if (other.length) return other;
  }
  if (q.length < 4) return sorted(best);
  const slip = near(q).slice(0, 3);
  if (slip.length) return slip;
  // Not typed to its end, and one letter off.
  const begun = index.filter((row) => !row.city && !row.part && row.key.length > q.length && apart(q, row.key.slice(0, q.length)) < 2).map((row) => meant(row, 1));
  return best.size ? sorted(best) : sorted(new Map(begun.map((f) => [f.place.code, f]))).slice(0, 4);
}

/** For a slip of the finger: names one or two letters away. */
function near(q) {
  const out = new Map();
  const most = q.length > 6 ? 2 : 1;
  for (const row of index) {
    if (Math.abs(row.key.length - q.length) > most) continue;
    const d = apart(q, row.key) + (row.city ? 0.5 : 0);
    if (d < most + 1 && !(out.get(row.code)?.rank <= d)) out.set(row.code, meant(row, d));
  }
  return [...out.values()].sort((a, b) => a.rank - b.rank);
}
/** How many letters are to be put in, taken out, changed or swapped with the next one to make one word of the other. */
function apart(a, b) {
  let [last, row] = [[], Array.from({ length: b.length + 1 }, (_, i) => i)];
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) {
      next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) next[j] = Math.min(next[j], last[j - 2] + 1);
    }
    [last, row] = [row, next];
  }
  return row[b.length];
}

/** What is known of a name that is no place of the list: how it is written, and where it lies. */
export const ownPlace = (text) => {
  const own = OWN.find(([name]) => plain(name) === plain(text));
  return own && { name: own[0], at: [own[1], own[2]] };
};
/** The unlisted places a few letters may mean. */
export const unlisted = (text) => {
  const q = plain(text);
  return q.length < 3 ? [] : UNLISTED.filter((name) => plain(name).startsWith(q));
};

/** Codes in use elsewhere for a place of the list. */
const SAME = { UK: 'GB', EL: 'GR', TP: 'TL', BU: 'MM', ZR: 'CD' };
/** The place a record means by its code, however it was written: "pt" and " PT " are Portugal. */
export function codeOf(text) {
  if (typeof text !== 'string') return null;
  const code = text.trim().toUpperCase();
  return placeOf.has(code) ? code : (SAME[code] ?? null);
}
/** The place of a record that has only a name, when the name says it without doubt. */
export function codeByName(text) {
  const q = plain(text);
  const codes = new Set(index.filter((row) => !row.part && !row.city && row.key === q).map((row) => row.code));
  return codes.size === 1 ? [...codes][0] : null;
}
