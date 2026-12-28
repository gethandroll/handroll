// What the shelf knows of its books: where each stands, in what order, what a year came to, and what changes when a book is
// begun, finished or read again. Nothing in here knows the page or saves anything.
//
// A date is a day of the reader's own calendar as text, or less of one where less is remembered: 2026-05-03, 2026-05 or 2026.

const DATE = /^(\d{4})(?:-(\d\d)(?:-(\d\d))?)?$/;
const text = (v) => (typeof v === 'string' ? v.trim() : '');
const whole = (v, least = 0) => (Number.isFinite(v) && v >= least ? Math.floor(v) : undefined);
const two = (n) => String(n).padStart(2, '0');
export const dayOf = (t = Date.now()) => {
  const d = new Date(t);
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
};
/** A date there is, or nothing. */
export const dated = (v) => {
  const m = DATE.exec(text(v));
  if (!m || (m[2] && !(m[2] >= 1 && m[2] <= 12))) return undefined;
  if (m[3] && !(m[3] >= 1 && m[3] <= new Date(Date.UTC(m[1], m[2], 0)).getUTCDate())) return undefined;
  return m[0];
};
export const yearIn = (date) => (date ? +date.slice(0, 4) : undefined);
const days = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);

/** The day before a day. Not 24 hours before now: when the clocks change, that can be the same day. */
export const dayBefore = (day) => new Date(Date.parse(day) - 864e5).toISOString().slice(0, 10);

/** Letters alone, for comparing: no case, no accents, no marks. */
export const folded = (s) =>
  text(s)
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    // Letters of their own in one language, and a plain letter with a mark in the next.
    .replace(/[øłđðıßæœþ]/g, (c) => ({ ø: 'o', ł: 'l', đ: 'd', ð: 'd', ı: 'i', ß: 'ss', æ: 'ae', œ: 'oe', þ: 'th' })[c])
    .replace(/[’'`]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** A record as the screens use it. An agent may leave out or mistake a field: the book is shown all the same. */
export function bookOf({ id, data = {}, created = 0, pending }) {
  const status = ['want', 'reading', 'finished', 'stopped'].includes(data.status) ? data.status : 'want';
  const pages = whole(data.pages, 1);
  const log = (Array.isArray(data.log) ? data.log : []).filter((x) => x && dated(x.date)?.length === 10 && (whole(x.page) !== undefined || whole(x.percent) !== undefined));
  return {
    id,
    data,
    created,
    pending: Boolean(pending),
    title: text(data.title) || 'No title',
    author: text(data.author),
    status,
    pages,
    page: whole(data.page),
    percent: whole(data.percent) === undefined ? undefined : Math.min(100, whole(data.percent)),
    started: dated(data.started),
    finished: dated(data.finished),
    earlier: (Array.isArray(data.earlier) ? data.earlier : []).map((r) => ({ started: dated(r?.started), finished: dated(r?.finished) })),
    log,
    rating: Number.isFinite(data.rating) && data.rating > 0 ? Math.min(5, data.rating) : undefined,
    thoughts: text(data.thoughts),
    why: text(data.why),
    place: Number.isFinite(data.place) ? data.place : undefined,
    series: text(data.series),
    number: Number.isFinite(data.number) ? data.number : undefined,
    year: Number.isFinite(data.year) ? data.year : undefined,
    tags: (Array.isArray(data.tags) ? data.tags : []).map(text).filter(Boolean),
    format: text(data.format),
    isbn: text(data.isbn),
    lent: text(data.lent),
    added: dated(data.added),
    sources: (Array.isArray(data.sources) ? data.sources : []).map(text).filter(Boolean),
    spine: data.spine && typeof data.spine === 'object' ? data.spine : {},
  };
}

// ---- names ----

const PARTICLES = new Set('al bin da de del della den der di dos du el la le ten ter van von zu'.split(' '));
/** The name an author is shelved under: Le Guin, van der Post, Vonnegut Jr. */
export function surname(author) {
  const first = text(author).split(/,|&| and /)[0].trim();
  const words = first.split(/\s+/);
  let end = words.length;
  while (end > 1 && /^(jr|sr|ii|iii|iv|phd|md)\.?$/i.test(words[end - 1])) end--;
  let at = Math.max(0, end - 1);
  while (at > 1 && PARTICLES.has(words[at - 1].toLowerCase())) at--;
  return words.slice(at, end).join(' ');
}
const inOrder = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true }).compare;
const sortTitle = (t) => t.replace(/^(the|an?)\s+/i, '');
/** By author, then their series in its order, then title. */
export const byAuthor = (a, b) =>
  !a.author - !b.author || inOrder(surname(a.author), surname(b.author)) || inOrder(a.author, b.author) || inOrder(a.series, b.series) || (a.number ?? 1e6) - (b.number ?? 1e6) || inOrder(sortTitle(a.title), sortTitle(b.title)) || (a.id < b.id ? -1 : 1);

/** `The Overstory by Richard Powers` as `[title, author]`, where that is what was typed. */
export function parted(typed) {
  const m = /^(.*\S)\s+by\s+(\p{Lu}\S*(?:\s+\S+){1,4})$/u.exec(text(typed));
  return m && [m[1], m[2]];
}
// ---- one book or two ----
//
// Nothing written on a book says for sure that it is the same as another, and nothing here pretends to: `nearness` says how close two
// are, so that an import can ask about all that are near at all.

/** Words that say little of which book it is. */
const SMALL = new Set('a an the and or of in on to for by at from with il lo la le les l los las el un una une der die das ein eine de het book novel edition vol volume no part'.split(' '));
const wordsOf = (title) => {
  const all = folded(text(title).replace(/&/g, ' and ')).split(' ').filter(Boolean);
  const telling = all.filter((w) => !SMALL.has(w));
  return { all, telling: telling.length ? telling : all };
};
const spelt = new WeakMap();
/** What of a book is compared, worked out once. */
function speltOut(book) {
  if (spelt.has(book)) return spelt.get(book);
  const title = text(book.title);
  const { all, telling } = wordsOf(title);
  const people = text(book.author)
    .split(/,|;|&| and /)
    // Initials are one word, however they are parted: J.R.R., J. R. R. and JRR.
    .map((name) => folded(name).replace(/\b(\p{L}) (?=\p{L}\b)/gu, '$1').split(' ').filter(Boolean))
    .filter((words) => words.length);
  const out = {
    whole: all.join('') || title,
    telling,
    key: telling.join(' ') || title,
    // `Mistborn: The Final Empire` and `The Hobbit, or There and Back Again` are known by one of their parts too.
    parts: title.split(/[:;,([\])]|\s[-–—]\s/).filter((x) => /[\p{L}\p{N}]/u.test(x)).map((x) => wordsOf(x).telling.join(' ')),
    people,
  };
  spelt.set(book, out);
  return out;
}
const letters = new Map();
/** Which letters a word has, as bits. */
function lettersOf(w) {
  if (!letters.has(w)) letters.set(w, [...w].reduce((bits, c) => bits | (1 << (c.charCodeAt(0) % 32)), 0));
  return letters.get(w);
}
/** Whether two names are one, but for a slip or two in a long one. */
function alike(a, b) {
  if (a === b) return true;
  const most = Math.min(a.length, b.length) < 5 ? 0 : 2;
  if (!most || Math.abs(a.length - b.length) > most) return false;
  // A slip changes two letters at most: most pairs of words are told apart without counting.
  let odd = lettersOf(a) ^ lettersOf(b);
  for (let i = 2 * most; odd; i--) {
    if (!i) return false;
    odd &= odd - 1;
  }
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length] <= most;
}
const inside = (some, all, is = Object.is) => some.every((w) => all.some((v) => is(w, v)));
const either = (a, b, is) => inside(a, b, is) || inside(b, a, is);
/**
 * How surely two books have a writer in common. 3: one is named alike on both, whatever the order of the names. 2: all the words of
 * one name are in the other, but for a slip, as Le Guin and Ursula K. Le Guin, or none is given on one of them. 1: a word in common,
 * which may be a namesake. 0: other people.
 */
function writers(a, b) {
  if (!a.length || !b.length) return a.length === b.length ? 3 : 2;
  let most = 0;
  for (const x of a)
    for (const y of b) {
      const long = (w) => w.length > 2;
      const sure = inside(x, y) && inside(y, x) ? 3 : either(x, y, alike) ? 2 : 0;
      const some = x.some((w) => long(w) && (y.some((v) => long(v) && alike(w, v)) || (w.length > 3 && y.join('').includes(w)))) || y.some((w) => w.length > 3 && x.join('').includes(w));
      most = Math.max(most, sure || (some ? 1 : 0));
    }
  return most;
}
const kinship = new Map();
/** `writers` of two books, worked out once for each two names: a shelf has far fewer of them than pairs of books. */
function kin(a, b) {
  const [one, other] = [text(a.author), text(b.author)];
  if (kinship.size > 5000) kinship.clear();
  if (!kinship.has(one)) kinship.set(one, new Map());
  const mine = kinship.get(one);
  if (!mine.has(other)) mine.set(other, writers(speltOut(a).people, speltOut(b).people));
  return mine.get(other);
}
/** From here on two books are likely one; from `OPEN` on nobody but the reader can say. */
export const LIKELY = 2;
export const OPEN = 1.5;
/**
 * How near two books are. 4: they have one title and one writer, and are one book. 3: one title, and a writer who may be one. 2: one is
 * named by a part of the other's title. 1.5: all the words of one title are in the other, or the title is one and the writer a namesake.
 * 1: a word of the title in common, or the title with another writer. 0: nothing that would make them one.
 */
export function nearness(a, b) {
  const [x, y] = [speltOut(a), speltOut(b)];
  const by = kin(a, b);
  const equal = x.whole === y.whole;
  if (!by) return equal ? 1 : 0;
  const [short, long] = x.telling.length <= y.telling.length ? [x, y] : [y, x];
  const holds = (p, q) => p.telling.some((w) => q.telling.includes(w) || (w.length > 3 && q.whole.includes(w)) || (w.length > 4 && q.telling.some((v) => alike(v, w))));
  if (a.number !== undefined && b.number !== undefined && a.number !== b.number) return equal || holds(x, y) || holds(y, x) ? 1 : 0;
  if (equal) return by === 3 ? 4 : by > 1 ? 3 : OPEN;
  const named = x.parts.includes(y.key) || y.parts.includes(x.key) || (x.parts[0] === y.parts[0] && short.telling.every((w, i) => w === long.telling[i]));
  if (named) return by > 1 ? LIKELY : OPEN;
  if (by > 1 && inside(short.telling, long.telling, alike)) return OPEN;
  return holds(x, y) || holds(y, x) ? 1 : 0;
}
/**
 * Finds the books near one, among many: `(book) => [{twin, n}]`. A shelf has far fewer writers than pairs of books, so the writers are
 * held against each other first, each pair once, and then only the titles of those that are near.
 */
export function neighbours(books) {
  const group = (of) => {
    const map = new Map();
    for (const b of books) map.set(of(b), [...(map.get(of(b)) ?? []), b]);
    return map;
  };
  const byWriter = group((b) => text(b.author));
  const byTitle = group((b) => speltOut(b).whole);
  const known = new Map();
  return (book) => {
    const author = text(book.author);
    if (!known.has(author)) known.set(author, [...byWriter.values()].filter(([b]) => kin(b, book)).flat());
    const all = new Set([...known.get(author), ...(byTitle.get(speltOut(book).whole) ?? [])]);
    return [...all].map((twin) => ({ twin, n: nearness(twin, book) })).filter(({ n }) => n);
  };
}
/** The book there already that this may well be, the nearest first. */
export function twinOf(book, books) {
  if (!text(book.title)) return undefined;
  const near = books.map((b) => [nearness(b, book), b]).filter(([n, b]) => n >= LIKELY || (n === OPEN && speltOut(b).whole === speltOut(book).whole));
  return near.sort((a, b) => b[0] - a[0])[0]?.[1];
}

// ---- how far ----

/** How far into it the reader is, from 0 to 1, or undefined where nobody said. */
export function fraction({ page, pages, percent }) {
  if (page !== undefined && pages) return Math.min(1, page / pages);
  return percent === undefined ? undefined : percent / 100;
}
export const whereWords = ({ page, pages, percent }) =>
  page !== undefined ? (pages ? `page ${page} of ${pages}` : `page ${page}`) : percent !== undefined ? `${percent}%` : 'just begun';

/** The fields that say the reader is at `{page}` or `{percent}` now. */
export function arrived(book, at, today = dayOf()) {
  const log = book.log.filter((x) => x.date < today);
  log.push({ date: today, ...at });
  // A very long reading keeps every other of its older days.
  while (log.length > 400) log.splice(1, 1);
  return { page: at.page ?? null, percent: at.percent ?? null, log };
}

/** `{perDay, left}`: pages a day over this reading, and the days left at that pace. Null until two days say something. */
export function pace(book, today = dayOf()) {
  const log = book.log.filter((x) => x.page !== undefined);
  const [first, last] = [log[0], log.at(-1)];
  if (log.length < 2 || !book.pages || last.page <= first.page) return null;
  // Days with no reading up to now count too, or a book left lying would seem as quick as ever.
  const perDay = (last.page - first.page) / Math.max(1, days(first.date, today > last.date ? today : last.date));
  return { perDay, left: Math.max(1, Math.ceil((book.pages - last.page) / perDay)) };
}

// ---- from one state to the next ----

const latest = (book) => ({ ...(book.started && { started: book.started }), ...(book.finished && { finished: book.finished }) });
/** The readings kept when a new one begins: the one that ended joins those before. */
const kept = (book) => (book.status === 'finished' ? [...book.earlier, latest(book)] : book.earlier).map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v)));

/** The fields that take a book to another state. `when` is the day it ended, or '' where nobody remembers. */
export function moved(book, status, when = dayOf()) {
  const again = book.status === 'finished' && status !== 'stopped' ? { earlier: kept(book), started: null, finished: null, page: null, percent: null, log: null } : {};
  if (status === 'reading') return { ...again, status, finished: null, place: null, started: again.earlier || !book.started ? dayOf() : book.started };
  if (status === 'finished') return { status, finished: when || null, place: null, page: null, percent: null };
  if (status === 'stopped') return { status, finished: when || null, place: null };
  return { started: null, finished: null, page: null, percent: null, log: null, ...again, status };
}

// ---- the shelves ----

/** What is being read, the one last picked up first. */
export const beingRead = (books) => {
  // One begun today lies above one read on today, or it would be hidden just when it is wanted.
  const at = (b) => (b.log.length ? b.log.at(-1).date : `${b.started ?? ''}+`);
  return books.filter((b) => b.status === 'reading').sort((a, b) => (at(b) > at(a) ? 1 : at(b) < at(a) ? -1 : b.created - a.created || (a.id < b.id ? -1 : 1)));
};
/** The pile of what to read next, its top first. One never put in a place lies below, in the order they came. */
export const pile = (books) =>
  books.filter((b) => b.status === 'want').sort((a, b) => (a.place ?? 1e9) - (b.place ?? 1e9) || (a.added ?? '9').localeCompare(b.added ?? '9') || a.created - b.created || (a.id < b.id ? -1 : 1));
/** The places that put the book at `from` of the pile at `to`: one write where there is room between its neighbours, else all above it. */
export function placed(list, from, to) {
  to = Math.max(0, Math.min(list.length - 1, to));
  if (from === to) return [];
  const order = list.toSpliced(from, 1);
  order.splice(to, 0, list[from]);
  const [above, below] = [order[to - 1], order[to + 1]];
  if (!above) return [[list[from].id, (below.place ?? 0) - 1]];
  if (above.place !== undefined && (!below || below.place === undefined)) return [[list[from].id, above.place + 1]];
  if (above.place !== undefined && below.place - above.place > 1e-6) return [[list[from].id, (above.place + below.place) / 2]];
  const start = Math.min(0, ...list.map((b) => b.place ?? 0)) - to - 1;
  return order.slice(0, to + 1).map((b, i) => [b.id, start + i]);
}

/** Newest first; less of a date comes after the days it might be. */
const newest = (a, b) => (a.finished === b.finished ? b.created - a.created || (a.id < b.id ? -1 : 1) : (a.finished ?? '') < (b.finished ?? '') ? 1 : -1);
export const ORDERS = [
  ['when', 'By year', 'The last one you finished first'],
  ['author', 'By author', 'A to Z, a series in its order'],
  ['colour', 'By colour', 'Round the rainbow'],
  ['rating', 'By stars', 'The ones you loved first'],
];
const copies = new WeakMap();
/** An earlier reading of a book, as it stands on the shelf of its own year. */
function copyOf(book, { started, finished }) {
  if (!copies.has(book)) copies.set(book, new Map());
  const all = copies.get(book);
  if (!all.has(finished)) all.set(finished, { ...book, status: 'finished', started, finished });
  return all.get(finished);
}
/** The books that stand on the shelf, in sections `{key, name, books}`. `hue` gives a book's place in the rainbow. */
export function shelved(books, order, hue = () => 0) {
  // One read before and taken up again stays where it stood. By year, one read twice stands in both years, as the years count it.
  const again = books.flatMap((b) => (b.status === 'stopped' ? [] : b.earlier.map((r) => copyOf(b, r))));
  const last = new Map(again.filter((b) => b.status === 'finished').sort((a, b) => ((a.finished ?? '') < (b.finished ?? '') ? -1 : 1)).map((b) => [b.id, b]));
  for (const b of books) if (b.status === 'finished') last.set(b.id, b);
  const done = [...last.values()].sort(newest);
  const stopped = books.filter((b) => b.status === 'stopped').sort(newest);
  const sections = [];
  const into = (key, name, list) => list.length && sections.push({ key, name, books: list });
  if (order === 'author') into('all', 'A to Z', [...done].sort(byAuthor));
  else if (order === 'colour') into('all', 'All the colours', done.map((b) => [hue(b), b]).sort(([a], [b]) => a - b).map(([, b]) => b));
  else if (order === 'rating') {
    const stars = new Map();
    for (const b of done) {
      const n = b.rating ?? 0;
      stars.set(n, [...(stars.get(n) ?? []), b]);
    }
    for (const n of [...stars.keys()].sort((a, b) => b - a)) into(`s${n}`, n ? starred(n) : 'No stars given', stars.get(n));
  } else {
    const years = new Map();
    for (const b of [...books.filter((x) => x.status === 'finished'), ...again].sort(newest)) {
      const y = yearIn(b.finished) ?? 0;
      if (!years.has(y)) years.set(y, []);
      years.get(y).push(b);
    }
    for (const y of [...years.keys()].sort((a, b) => b - a)) into(`y${y}`, y ? String(y) : 'Some time ago', years.get(y));
  }
  into('stopped', 'Gave up on', stopped);
  return sections;
}

const texts = new WeakMap();
const textsOf = (b) => {
  if (!texts.has(b)) texts.set(b, { title: folded(b.title), author: folded(b.author), rest: folded([b.author, b.series, b.tags.join(' '), b.lent && `lent ${b.lent}`, b.why, b.thoughts, b.isbn].filter(Boolean).join(' ')) });
  return texts.get(b);
};
let sorted = { from: null, list: [] };
/** Books that hold every word asked for, those with it in the title first. */
export function found(books, asked) {
  if (sorted.from !== books) sorted = { from: books, list: [...books].sort(byAuthor) };
  const words = folded(asked).split(' ').filter(Boolean);
  if (!words.length) return sorted.list;
  const hits = [];
  for (const b of sorted.list) {
    const { title, author, rest } = textsOf(b);
    if (words.every((w) => title.includes(w) || rest.includes(w))) hits.push([title.startsWith(words[0]) ? 0 : words.every((w) => title.includes(w)) ? 1 : words.some((w) => author.includes(w)) ? 2 : 3, b]);
  }
  return hits.sort(([a], [b]) => a - b).map(([, b]) => b);
}

// ---- a year ----

/** Every reading that was finished: `{book, started, finished, again}`. A book read twice is there twice. */
export function readings(books) {
  const out = [];
  for (const book of books) {
    const list = [...book.earlier, ...(book.status === 'finished' ? [latest(book)] : [])].filter((r) => r.finished);
    list.sort((a, b) => (a.finished < b.finished ? -1 : 1)).forEach((r, i) => out.push({ book, ...r, again: i > 0 }));
  }
  return out;
}
/** The years to look back on, the newest first, this one always among them: `[year, how many]`. */
export function years(books, today = dayOf()) {
  const count = new Map([[yearIn(today), 0]]);
  for (const r of readings(books)) count.set(yearIn(r.finished), (count.get(yearIn(r.finished)) ?? 0) + 1);
  return [...count].sort(([a], [b]) => b - a);
}
/** What a year came to. */
export function yearOf(books, year) {
  const list = readings(books)
    .filter((r) => yearIn(r.finished) === year)
    .sort((a, b) => (a.finished < b.finished ? -1 : a.finished > b.finished ? 1 : a.book.created - b.book.created));
  const sized = list.map((r) => r.book).filter((b) => b.pages);
  const rated = list.map((r) => r.book).filter((b) => b.rating);
  const most = (score) => (pool) => pool.reduce((best, b) => (!best || score(b) > score(best) ? b : best), undefined);
  const authors = new Map();
  for (const { book } of list) if (book.author) authors.set(book.author, (authors.get(book.author) ?? 0) + 1);
  const [author, times] = [...authors].sort(([, a], [, b]) => b - a)[0] ?? [];
  const spans = list.filter((r) => r.started?.length === 10 && r.finished.length === 10 && r.finished >= r.started).map((r) => ({ book: r.book, days: days(r.started, r.finished) + 1 }));
  return {
    year,
    list,
    count: list.length,
    pages: sized.reduce((n, b) => n + b.pages, 0),
    sized: sized.length,
    months: Array.from({ length: 12 }, (_, m) => list.filter((r) => +r.finished.slice(5, 7) === m + 1).map((r) => r.book)),
    loose: list.filter((r) => r.finished.length === 4).length,
    longest: sized.length > 1 ? most((b) => b.pages)(sized) : undefined,
    shortest: sized.length > 1 ? most((b) => -b.pages)(sized) : undefined,
    favourites: rated.filter((b) => b.rating === Math.max(...rated.map((r) => r.rating))).filter((b, i, all) => all.indexOf(b) === i),
    rating: rated.length ? rated.reduce((n, b) => n + b.rating, 0) / rated.length : undefined,
    author: times > 1 ? { name: author, times } : undefined,
    quickest: spans.length > 1 ? spans.reduce((a, b) => (b.days < a.days ? b : a)) : undefined,
    again: list.filter((r) => r.again).length,
    stopped: books.filter((b) => b.status === 'stopped' && yearIn(b.finished) === year).length,
  };
}
/** Two phones can each have made a record of one year: the oldest is used on both. */
export const yearRecord = (records, year) => records.filter((r) => r.data?.year === year).sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1))[0];

// ---- words ----

const formats = new Map();
const format = (date, options) => {
  const key = Object.keys(options).join();
  if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat(undefined, { ...options, timeZone: 'UTC' }));
  return formats.get(key).format(new Date(Date.parse(date.length === 7 ? `${date}-15` : date)));
};
/** A date in words, as much of it as there is. */
export const say = (date) => (!date ? '' : date.length === 4 ? date : date.length === 7 ? format(date, { month: 'long', year: 'numeric' }) : format(date, { day: 'numeric', month: 'short', year: 'numeric' }));
export const monthName = (m, style = 'long') => new Intl.DateTimeFormat(undefined, { month: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2026, m, 15)));
export const number = (n, digits = 0) => new Intl.NumberFormat(undefined, { maximumFractionDigits: digits }).format(n);
export const count = (n, one, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;
/** The pages of some readings or books, with how many of them say, where not all do: a count nobody gave is not none. */
export function pagesIn(books) {
  const sized = books.filter((b) => b.pages);
  if (!sized.length) return '';
  const pages = count(sized.reduce((n, b) => n + b.pages, 0), 'page');
  return sized.length === books.length ? pages : `${pages} in ${number(sized.length)} of them`;
}
/** Stars in words, quarters and all. */
export const starred = (n) => `${number(n, 2)} ${n === 1 ? 'star' : 'stars'}`;
/** Whether one date is surely before another, as far as both go. */
export const before = (a, b) => {
  const n = Math.min(a.length, b.length);
  return a.slice(0, n) < b.slice(0, n);
};
const said = new WeakMap();
/** What a spine says when it is read aloud. */
export function aloud(b) {
  if (said.has(b)) return said.get(b);
  const state = b.status === 'reading' ? `reading, ${whereWords(b)}` : b.status === 'want' ? 'to read' : `${b.status === 'stopped' ? 'given up' : 'finished'}${b.finished ? ` ${say(b.finished)}` : ''}`;
  const words = [[b.title, b.author && `by ${b.author}`].filter(Boolean).join(' '), state, b.rating && starred(b.rating), b.lent && `lent to ${b.lent}`].filter(Boolean).join(', ');
  said.set(b, words);
  return words;
}
