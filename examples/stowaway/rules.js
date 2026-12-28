// What Stowaway knows about boxes and things, with no page and no network: what is inside what, what a search finds, how
// two people's changes to one record meet, and what it all adds up to.

const LISTS = new Set(['photos', 'tags', 'marks']);

/** The same value, whatever order an object's keys are in; a missing field is the same as null. */
export const same = (a, b) => flat(a ?? null) === flat(b ?? null);
const flat = (v) => JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x));

// ---- two people, one record ----

/** Data with some fields changed; null or an empty list takes a field away. */
export const patched = (data, patch) =>
  Object.fromEntries(Object.entries({ ...data, ...patch }).filter(([, v]) => v !== null && v !== undefined && !(Array.isArray(v) && !v.length)));

/**
 * Lays one person's change over the record as it is now. `was` is what they saw in the fields they changed. Only those
 * fields are touched. Lists take what was added and lose what was taken out, whoever else changed them, and each photo there
 * is keeps its size. In any other field that somebody else has changed since, theirs stands, and `lost` says so:
 * `{field, mine, theirs}`.
 */
export function join(theirs, { patch, was }) {
  const change = {};
  const lost = [];
  for (const [field, mine] of Object.entries(patch)) {
    const before = was[field] ?? null;
    const now = theirs[field] ?? null;
    if (same(now, mine)) continue;
    if (same(now, before)) change[field] = mine;
    else if (LISTS.has(field)) change[field] = joinList(before ?? [], mine ?? [], now ?? []);
    else if (field === 'sizes') change[field] = { ...now, ...mine };
    else lost.push({ field, mine, theirs: now });
  }
  const data = patched(theirs, change);
  if (data.sizes) {
    data.sizes = Object.fromEntries(Object.entries(data.sizes).filter(([id]) => data.photos?.includes(id)));
    if (!Object.keys(data.sizes).length) delete data.sizes;
  }
  return { data, lost };
}
function joinList(was, mine, theirs) {
  const kept = mine.filter((x) => theirs.includes(x) || !was.includes(x));
  return [...kept, ...theirs.filter((x) => !mine.includes(x) && !was.includes(x))];
}

// ---- codes ----

const LETTERS = 'BCDFGHJKLMNPRSTVWXZ'; // no vowels, so no code is a word, and no Q, whose tail would hang into the label's QR code
const CODE = /^[BCDFGHJKLMNPRSTVWXZ]{3}\d{2}$/;
/** A code made from an id, so a box has one before anybody gives it one, and the same on every phone. */
export function codeFrom(id, turn = 0) {
  let n = 2166136261;
  for (const c of `${id}${turn || ''}`) n = Math.imul(n ^ c.charCodeAt(0), 16777619) >>> 0;
  let code = '';
  for (let i = 0; i < 3; i++, n = Math.floor(n / LETTERS.length)) code += LETTERS[n % LETTERS.length];
  return code + String(n % 100).padStart(2, '0');
}
export const codeOf = (box) => (CODE.test(box.data.code ?? '') ? box.data.code : codeFrom(box.id));
/** A code for a new box that no box in `taken` has. */
export function freeCode(id, taken) {
  let turn = 0;
  while (turn < 50 && taken.has(codeFrom(id, turn))) turn++;
  return codeFrom(id, turn);
}
export const sayCode = (code) => `${code.slice(0, 3)} ${code.slice(3)}`;
/** The code in what somebody typed, as "hbx-47" or "HBX 4O", or null. */
export function readCode(text) {
  const all = text.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const code = all.slice(0, 3) + all.slice(3).replace(/O/g, '0').replace(/[IL]/g, '1');
  return CODE.test(code) ? code : null;
}
/**
 * What a scanned or typed text means here: `{box}` for a label of this app (an id or a code), `{elsewhere: true}` for the
 * label of another one, or `{text}` for anything else, as the number under a barcode.
 */
export function readScan(text, origin) {
  const value = text.trim();
  let url = null;
  try {
    url = new URL(value);
  } catch {}
  const box = url?.searchParams.get('box');
  if (box) return url.origin === origin ? { box } : { elsewhere: true };
  const code = readCode(value);
  return code && value.length <= 8 ? { box: code } : { text: value };
}

// ---- what is inside what ----

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
export const byName = (a, b) => collator.compare(a.data.name ?? '', b.data.name ?? '') || (a.id < b.id ? -1 : 1);
const newest = (a, b) => b.created - a.created || (a.id < b.id ? -1 : 1);
const push = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));

/**
 * The boxes and things as a tree. Every record is in it: a box in a box that is gone is at the top, and a thing in one is
 * loose, both named in `strays`. Two phones can each put a box in the other's while apart, and then neither would be
 * under anything: one box of such a ring, the same on every phone, is shown at the top, and `rings` has the ring by its id.
 */
export function arrange(boxes, things) {
  const box = new Map(boxes.map((b) => [b.id, b]));
  const up = new Map();
  const strays = new Set();
  const rings = new Map();
  for (const b of boxes) {
    const to = b.data.in ?? null;
    if (to && !box.has(to)) strays.add(b.id);
    up.set(b.id, to && box.has(to) ? to : null);
  }
  const seen = new Set();
  for (const b of boxes) {
    const way = [];
    const on = new Set();
    let at = b.id;
    while (at && !seen.has(at) && !on.has(at)) {
      on.add(at);
      way.push(at);
      at = up.get(at);
    }
    if (at && on.has(at)) {
      const ring = way.slice(way.indexOf(at));
      const top = ring.toSorted()[0];
      up.set(top, null);
      rings.set(top, ring);
    }
    for (const id of way) seen.add(id);
  }

  const boxesIn = new Map();
  const thingsIn = new Map();
  for (const b of boxes) push(boxesIn, up.get(b.id), b);
  for (const t of things) {
    const to = t.data.box ?? null;
    if (to && !box.has(to)) strays.add(t.id);
    push(thingsIn, to && box.has(to) ? to : null, t);
  }
  for (const list of boxesIn.values()) list.sort(byName);
  for (const list of thingsIn.values()) list.sort(newest);

  // From the top down, so that adding up in the other order meets each box after all it holds.
  const order = [...(boxesIn.get(null) ?? [])];
  for (let i = 0; i < order.length; i++) order.push(...(boxesIn.get(order[i].id) ?? []));
  // Only somebody can say that a garage stays and a crate of albums goes: what holds boxes is asked about, once.
  const places = new Set(boxes.filter((b) => b.data.stays).map((b) => b.id));
  const unsaid = boxes.filter((b) => b.data.stays === undefined && !b.data.packed && boxesIn.has(b.id) && !rings.has(b.id)).map((b) => b.id);
  return { box, thing: new Map(things.map((t) => [t.id, t])), up, strays, rings, boxesIn, thingsIn, order, places, unsaid };
}

export const boxesIn = (tree, id) => tree.boxesIn.get(id ?? null) ?? [];
export const thingsIn = (tree, id) => tree.thingsIn.get(id ?? null) ?? [];
/** The boxes from the top down to this one, itself last. */
export function pathOf(tree, id) {
  const path = [];
  for (let at = id; at && tree.box.has(at); at = tree.up.get(at)) path.unshift(tree.box.get(at));
  return path;
}
/** Where a thing or a box is: the path of the box it is in. */
export const placeOf = (tree, record) => pathOf(tree, record.kind === 'box' ? tree.up.get(record.id) : record.data.box);
export const wayOf = (tree, id) => pathOf(tree, id).map((b) => b.data.name).join(' > ');
/** A box and every box inside it, however deep. */
export function under(tree, id) {
  const all = id ? [tree.box.get(id)].filter(Boolean) : [...boxesIn(tree, null)];
  for (let i = 0; i < all.length; i++) all.push(...boxesIn(tree, all[i].id));
  return all;
}
/** Every thing in a box and in the boxes inside it; with null, every thing there is. */
export const thingsUnder = (tree, id) => (id ? under(tree, id).flatMap((b) => thingsIn(tree, b.id)) : [...tree.thing.values()]);
/** Whether these can go into a box: never into one of themselves, or into a box one of them holds. */
export const canMove = (tree, ids, to) => !to || (tree.box.has(to) && !pathOf(tree, to).some((b) => ids.includes(b.id)));

const amount = (t) => t.data.qty ?? 1;
/** Money is added in the smallest unit, so that many small values do not drift. `digits` is how many the currency has. */
export const worth = (t, digits = 2) => Math.round((t.data.value ?? 0) * 10 ** digits) * amount(t);
const nothing = () => ({ things: 0, pieces: 0, boxes: 0, places: 0, worth: 0, unnamed: 0, priced: 0 });
const add = (a, b) => {
  for (const key of Object.keys(a)) a[key] += b[key];
};
/** Whether a box is closed and ready to go: a place never is. */
export const isPacked = (tree, b) => Boolean(b.data.packed) && !tree.places.has(b.id);
/** What each box holds, itself and all inside; under null, everything there is, loose things too. */
export function totals(tree, digits = 2) {
  const sums = new Map([[null, nothing()]]);
  for (const b of tree.order) sums.set(b.id, nothing());
  for (const [id, list] of tree.thingsIn)
    for (const t of list)
      add(sums.get(id), { things: 1, pieces: amount(t), boxes: 0, places: 0, worth: worth(t, digits), unnamed: t.data.name ? 0 : 1, priced: t.data.value === undefined ? 0 : 1 });
  for (const b of tree.order.toReversed()) {
    const to = sums.get(tree.up.get(b.id));
    add(to, sums.get(b.id));
    to[tree.places.has(b.id) ? 'places' : 'boxes']++;
  }
  return sums;
}

/** Up to three pictures to show each box by: of what is in it, then of what is in the boxes inside. */
export function covers(tree) {
  const out = new Map();
  for (const b of tree.order.toReversed()) {
    const own = thingsIn(tree, b.id).slice(0, 40).flatMap((t) => (t.data.photos ?? []).slice(0, 1));
    out.set(b.id, [...own, ...boxesIn(tree, b.id).flatMap((c) => out.get(c.id))].slice(0, 3));
  }
  return out;
}

// ---- search ----

const MARKS = { ß: 'ss', ø: 'o', ł: 'l', đ: 'd', æ: 'ae', œ: 'oe', ı: 'i' };
/** Without capitals and accents, so "creme" finds Crème. */
export const fold = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[ßøłđæœı]/g, (c) => MARKS[c]);
const wordsIn = (text) => text.match(/[\p{L}\p{N}]+/gu) ?? [];

const plain = (text) => wordsIn(text).join('');

/** How many slips a word may have: a letter more, less, other, or swapped with its neighbour. None in a number. */
const slipsIn = (word) => (word.length < 3 || /\d/.test(word) ? 0 : word.length < 6 ? 1 : 2);
/** Whether two words are the same but for a slip or two. In a short one the first letter is right, or anything would fit. */
export function near(a, b) {
  const most = slipsIn(a);
  if (!most || Math.abs(a.length - b.length) > most || (a.length < 5 && a[0] !== b[0])) return a === b;
  let before = [];
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      let n = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) n = Math.min(n, before[j - 2] + 1);
      next[j] = n;
      if (n < least) least = n;
    }
    if (least > most) return false;
    [before, row] = [row, next];
  }
  return row[b.length] <= most;
}
/** The same against the beginning of a longer word, for one still being typed. */
function nearly(word, whole) {
  if (near(word, whole)) return true;
  if (word.length < 5) return false; // four letters begin too many words
  for (let n = word.length - 1; n <= word.length + slipsIn(word) && n < whole.length; n++) if (near(word, whole.slice(0, n))) return true;
  return false;
}

const read = new WeakMap(); // by a record's data, which is a new object whenever it changes
function textOf(record) {
  if (!read.has(record.data)) {
    const { name = '', note = '', tags = [], serial = '' } = record.data;
    const code = record.kind === 'box' ? fold(codeOf(record)) : '';
    const title = fold(name);
    read.set(record.data, { title, words: wordsIn(title), joined: plain(title), tags: tags.map(fold), code, serial: plain(fold(serial)), note: fold(note) });
  }
  return read.get(record.data);
}
/** How well one typed word fits a record: 0 not at all. */
function fit(text, word, slips) {
  if (text.code === word || text.serial === word) return 120;
  if (text.title.startsWith(word)) return 100;
  if (text.words.some((w) => w.startsWith(word))) return 80;
  if (text.title.includes(word)) return 60;
  if (word.length > 1 && (text.code.startsWith(word) || text.serial.includes(word))) return 55;
  if (text.tags.some((t) => t.includes(word))) return 50;
  if (word.length > 3 && text.joined.includes(word)) return 45; // bikepump is a bike pump
  if (word.length > 1 && text.note.includes(word)) return 30;
  if (slips && (text.words.some((w) => nearly(word, w)) || text.tags.some((t) => near(word, t)) || (word.length > 5 && text.words.length > 1 && near(word, text.joined)))) return 20;
  return 0;
}
/** One piece as typed, with whatever marks are in it: FX5-00123 fits as a whole, or by each of its parts. */
const fitAll = (text, { whole, parts }, slips) => {
  const one = fit(text, whole, slips);
  return parts.length < 2 || one >= 45 ? one : Math.max(one, Math.min(...parts.map((p) => fit(text, p, slips))));
};
const SMALL = new Set('a an and at for from in my of on or the to with'.split(' '));
/**
 * The records everything typed fits, best first. A word may also fit the path, if another fits the thing itself: "garage
 * drill" is the drill in the garage. Small words count only where there is no other. A slip is looked for only in a word
 * that fits nothing at all as typed.
 */
export function search(tree, typed) {
  const code = readCode(typed);
  const every = fold(typed)
    .split(/\s+/)
    .map((piece) => ({ whole: plain(piece), parts: wordsIn(piece) }))
    .filter((p) => p.whole);
  if (!every.length) return [];
  const telling = every.filter((p) => !SMALL.has(p.whole));
  const query = telling.length ? telling : every;
  const together = plain(fold(typed)); // a number read off in groups, or two halves of one word
  const all = [...tree.order, ...tree.thing.values()];
  const ways = new Map();
  const way = (id) => {
    if (!id || !tree.box.has(id)) return '';
    if (!ways.has(id)) ways.set(id, pathOf(tree, id).map((b) => `${textOf(b).title} ${textOf(b).code}`).join(' '));
    return ways.get(id);
  };
  const wayTo = (record) => way(record.kind === 'box' ? tree.up.get(record.id) : record.data.box);
  for (const piece of query) piece.slips = !all.some((r) => fitAll(textOf(r), piece, false));
  const hits = [];
  for (const record of all) {
    const text = textOf(record);
    if (code && text.code === fold(code)) {
      hits.push({ record, score: 1000 });
      continue;
    }
    let score = 0;
    let own = false;
    for (const piece of query) {
      const n = fitAll(text, piece, piece.slips);
      if (n) own = true;
      else if (!wayTo(record).includes(piece.whole)) {
        own = false;
        break;
      }
      score += n || 10;
    }
    if (own) hits.push({ record, score: score / query.length + (record.kind === 'box' ? 5 : 0) });
    else if (query.length > 1 && together.length > 3 && (text.serial.includes(together) || text.joined.includes(together))) hits.push({ record, score: 50 });
  }
  return hits.sort((a, b) => b.score - a.score || byName(a.record, b.record)).map((h) => h.record);
}
/** Boxes with a code, or the one with an id. More than one when two phones gave the same code while apart. */
export const boxesFor = (tree, key) => (tree.box.has(key) ? [tree.box.get(key)] : tree.order.filter((b) => codeOf(b) === readCode(key ?? '')));
/** Things with exactly this serial number or barcode. */
export const thingsWith = (tree, serial) => [...tree.thing.values()].filter((t) => t.data.serial && textOf(t).serial === plain(fold(serial)));

// ---- money, sizes and files ----

const REGIONS =
  'GB GBP IE EUR DE EUR FR EUR ES EUR IT EUR NL EUR BE EUR AT EUR PT EUR FI EUR GR EUR LU EUR SK EUR SI EUR EE EUR LV EUR LT EUR HR EUR CY EUR MT EUR US USD CA CAD AU AUD NZ NZD CH CHF SE SEK NO NOK DK DKK IS ISK PL PLN CZ CZK HU HUF RO RON BG EUR TR TRY UA UAH IL ILS AE AED SA SAR EG EGP MA MAD ZA ZAR NG NGN KE KES IN INR PK PKR BD BDT LK LKR SG SGD MY MYR TH THB VN VND ID IDR PH PHP JP JPY KR KRW CN CNY TW TWD HK HKD BR BRL MX MXN AR ARS CL CLP CO COP PE PEN'.split(' ');
/** The currency of the region a language names, as "en-GB"; the euro when it names none. */
export function currencyFor(language) {
  let region;
  try {
    region = new Intl.Locale(language).region;
  } catch {}
  const i = REGIONS.indexOf(region);
  return i >= 0 && i % 2 === 0 ? REGIONS[i + 1] : 'EUR';
}
export function moneyIn(currency, language) {
  let whole;
  try {
    whole = new Intl.NumberFormat(language, { style: 'currency', currency });
  } catch {
    whole = new Intl.NumberFormat(language, { style: 'currency', currency: 'EUR' });
  }
  const digits = whole.resolvedOptions().maximumFractionDigits;
  const short = new Intl.NumberFormat(language, { style: 'currency', currency: whole.resolvedOptions().currency, maximumFractionDigits: 0 });
  /** `amount` is in the smallest unit. A round sum is shown without its zeros. */
  return { digits, say: (amount) => (amount % 10 ** digits ? whole : short).format(amount / 10 ** digits) };
}
const digit = (c) => {
  const code = c.codePointAt(0);
  for (const zero of [0x660, 0x6f0, 0x966]) if (code >= zero && code < zero + 10) return String(code - zero);
  return c;
};
const marksOf = (language) => {
  const parts = new Intl.NumberFormat(language).formatToParts(123456.5);
  return { point: parts.find((p) => p.type === 'decimal')?.value, comma: parts.find((p) => p.type === 'group')?.value };
};
/**
 * A value as typed, "1,250.50" or "1.250,50" or "12,5": a number, null for nothing typed, or NaN for what is no number and
 * for what can be read two ways. The person's language decides: 1.250 is a thousand and more in German, and in English it
 * has a digit too many for money.
 */
export function valueOf(typed, language) {
  if (!typed.trim()) return null;
  const { point } = marksOf(language);
  const text = [...typed].map(digit).join('').replace(/٫/g, '.').replace(/٬/g, ',').replace(/[\p{Sc}\s'’]/gu, '');
  if (!/^[\d.,]*\d[\d.,]*$/.test(text)) return NaN;
  const marks = text.replace(/\d/g, '');
  const last = Math.max(text.lastIndexOf('.'), text.lastIndexOf(','));
  const after = text.length - last - 1;
  const grouped = (t) => /^\d+$|^\d{1,3}(\.\d{2,3})*\.\d{3}$|^\d{1,3}(,\d{2,3})*,\d{3}$/.test(t);
  const bare = (t) => t.replace(/[.,]/g, '');
  if (!marks) return Number(text);
  if (new Set(marks).size === 2) {
    const [whole, mark] = [text.slice(0, last), text[last]];
    return grouped(whole) && !whole.includes(mark) && after < 3 ? Number(`${bare(whole)}.${text.slice(last + 1)}`) : NaN;
  }
  if (marks.length > 1) return grouped(text) ? Number(bare(text)) : NaN;
  if (after < 3) return Number(text.replace(',', '.'));
  return text[last] !== (point === ',' ? ',' : '.') && grouped(text) && !text.startsWith('0') ? Number(bare(text)) : NaN;
}

/** The photos' size as the records say it, and how many things have photos whose size nobody wrote down. */
export function photoBytes(things) {
  let bytes = 0;
  let unknown = 0;
  for (const { data } of things) {
    if (!data.photos?.length) continue;
    for (const id of data.photos) bytes += data.sizes?.[id] ?? 0;
    if (data.photos.some((id) => !data.sizes?.[id])) unknown++;
  }
  return { bytes, unknown };
}

/** One cell. Text that a spreadsheet would run as a formula is made plain with an apostrophe. */
const cell = (value) => {
  const text = typeof value === 'string' && /^\s*[=+\-@\t\r]/.test(value) ? `'${value}` : String(value ?? '');
  return /[",;\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
/** Things in the order of where they are, then by name; the ones in no box last. */
export function sorted(tree, things) {
  const ways = new Map(things.map((t) => [t.id, wayOf(tree, t.data.box)]));
  const way = (t) => ways.get(t.id);
  return things.toSorted((a, b) => !way(a) - !way(b) || collator.compare(way(a), way(b)) || !a.data.name - !b.data.name || byName(a, b));
}
/** A row for each thing, with the path to it. */
export function listCsv(tree, things, { currency, digits = 2, day }) {
  const plain = (n) => (n / 10 ** digits).toFixed(digits);
  const head = ['Name', 'Place', 'Box code', 'Quantity', `Value each (${currency})`, `Value (${currency})`, 'Serial or barcode', 'Tags', 'Note', 'Photos', 'Added', 'Id'];
  const rows = sorted(tree, things).map((t) => {
    const { data } = t;
    const box = tree.box.get(data.box);
    const priced = data.value !== undefined;
    return [
      data.name ?? '', wayOf(tree, data.box), box ? codeOf(box) : '', amount(t), priced ? plain(worth({ data: { value: data.value } }, digits)) : '', priced ? plain(worth(t, digits)) : '',
      data.serial ?? '', (data.tags ?? []).join(', '), data.note ?? '', data.photos?.length ?? 0, day(t.created), t.id,
    ];
  });
  // The mark at the start tells Excel the letters are UTF-8.
  return `\ufeff${[head, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
/** A name for a file: letters, digits and dashes. */
export const fileName = (...parts) => parts.join(' ').normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 80) || 'stowaway';
