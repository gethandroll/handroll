// Books in and out: the file Goodreads or StoryGraph gives of a person's books, or one the app wrote itself, read into the books it
// would make, and every book written out again. Nothing in here saves anything.
import { LIKELY, OPEN, dated, nearness, neighbours, yearIn } from './books.js';

// ---- a file to rows of text ----

function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}
function split(text, mark) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[++i];
      else quoted = false;
    } else if (c === '"' && !cell.replace('=', '').trim()) {
      quoted = true;
      cell = '';
    } else if (c === mark) {
      row.push(cell);
      cell = '';
    } else if (c === '\n') {
      rows.push([...row, cell.replace(/\r$/, '')]);
      row = [];
      cell = '';
    } else cell += c;
  }
  rows.push([...row, cell]);
  return rows.filter((r) => r.some((x) => x.trim()));
}
/** The rows of a file, each by the names in its first one, in lower case. A spreadsheet saves it anew with other marks between. */
export function readRows(bytes) {
  const text = (typeof bytes === 'string' ? bytes : decode(bytes)).replace(/^\ufeff/, '');
  const first = text.slice(0, text.indexOf('\n') + 1 || undefined);
  const mark = [',', ';', '\t'].reduce((a, b) => (first.split(b).length > first.split(a).length ? b : a));
  const [heads = [], ...rows] = split(text, mark);
  const names = heads.map((x) => x.trim().toLowerCase());
  return rows.map((r) => Object.fromEntries(names.map((name, i) => [name, (r[i] ?? '').trim()])));
}

// ---- a row to a book ----

/** 2023/05/03, 2023-5-3 and the like; from a date in another order only the year is sure. */
function dateOf(value) {
  const m = /^(\d{4})(?:[/.-](\d{1,2})(?:[/.-](\d{1,2}))?)?(?:[ T].*)?$/.exec(value ?? '');
  if (m) return dated([m[1], m[2], m[3]].filter(Boolean).map((x) => x.padStart(2, '0')).join('-')) ?? dated(m[1]);
  return dated(/\b(\d{4})$/.exec(value ?? '')?.[1]);
}
const NAMED = { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', amp: '&' };
/** Words out of a review, which these apps keep as a page. */
const words = (html) =>
  (html ?? '')
    .replace(/<br\s*\/?>|<\/p>/gi, '\n')
    .replace(/<\/?[a-z][^>]*>/gi, '')
    .replace(/&(?:#(\d+)|(lt|gt|quot|apos|nbsp|amp));/gi, (_, n, name) => (name ? NAMED[name.toLowerCase()] : String.fromCodePoint(Math.min(0x10ffff, +n))))
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 20_000);
const numberIn = (v, least = 1) => (Number.isFinite(parseFloat(v)) && parseFloat(v) >= least ? parseFloat(v) : undefined);
const listed = (v) => (v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
/** `Leviathan Wakes (The Expanse, #1)` as its title, series and number. */
export function titled(typed) {
  const m = /^(.*\S)\s*\(([^()]+?),?\s+#(\d+(?:\.\d+)?)(?:[^()]*)\)\s*$/.exec(typed);
  return m ? { title: m[1], series: m[2].trim(), number: +m[3] } : { title: typed };
}
const FORMATS = [
  [/hard|library binding/i, 'hardback'],
  [/audio|audible|\bcd\b/i, 'audio'],
  [/kindle|e-?book|nook|digital/i, 'ebook'],
  [/paper|mass market|softcover/i, 'paperback'],
];
const formatOf = (v) => FORMATS.find(([test]) => test.test(v ?? ''))?.[1];
const STATES = { read: 'finished', 'currently-reading': 'reading', 'to-read': 'want', 'did-not-finish': 'stopped', dnf: 'stopped', abandoned: 'stopped', 'on-hold': 'stopped', paused: 'stopped' };

function goodreads(r) {
  const shelf = r['exclusive shelf'] || 'read';
  const read = dateOf(r['date read']);
  const status = STATES[shelf] ?? (read ? 'finished' : 'want');
  const place = /\(#(\d+)\)/.exec(listed(r['bookshelves with positions']).find((x) => x.startsWith('to-read ')) ?? '')?.[1];
  const more = listed(r['additional authors']);
  const name = titled(r.title);
  return {
    ...name,
    series: name.series ?? r.series,
    author: [r.author, ...more].filter(Boolean).map((x) => x.replace(/\s+/g, ' ')).slice(0, 3).join(', '),
    status,
    pages: numberIn(r['number of pages']),
    page: status === 'reading' || status === 'stopped' ? numberIn(r.page, 0) : undefined,
    percent: status === 'reading' || status === 'stopped' ? numberIn(r.percent, 0) : undefined,
    started: dateOf(r['date started']),
    finished: status === 'finished' || status === 'stopped' ? read : undefined,
    earlier: earlierIn(r['earlier readings']),
    rating: numberIn(r['my rating'], 0.25),
    thoughts: [words(r['my review']), words(r['private notes'])].filter(Boolean).join('\n\n'),
    year: numberIn(r['original publication year'], -3000) ?? numberIn(r['year published'], -3000),
    tags: listed(r.bookshelves).filter((x) => x !== shelf && !STATES[x]).map((x) => x.replace(/-/g, ' ')),
    format: formatOf(r.binding),
    isbn: (r.isbn13 || r.isbn || '').replace(/[^\dX]/gi, ''),
    added: dateOf(r['date added']),
    place: status === 'want' ? (numberIn(r.place, -Infinity) ?? (place && +place)) : undefined,
    why: r.why,
    lent: r['lent to'],
    sources: r['book id'] ? [`goodreads:${r['book id']}`] : listed(r.ids),
  };
}
/** `2021/12/25-2022/01/02, 2023` as readings. */
const earlierIn = (v) =>
  listed(v).map((span) => {
    const [a, b] = span.split(/\s*[-–](?=\d{4})\s*/);
    return b === undefined ? { finished: dateOf(a) } : { started: dateOf(a), finished: dateOf(b) };
  }).filter((x) => x.finished);
function storygraph(r) {
  const all = earlierIn(r['dates read']).sort((a, b) => (a.finished < b.finished ? -1 : 1));
  const status = STATES[r['read status']] ?? 'want';
  const ended = status === 'finished' || status === 'stopped';
  const last = ended ? (all.pop() ?? { finished: dateOf(r['last date read']) }) : {};
  return {
    ...titled(r.title),
    author: listed(r.authors).slice(0, 3).join(', '),
    status,
    ...last,
    earlier: all,
    rating: numberIn(r['star rating'], 0.25),
    thoughts: words(r.review),
    tags: [...new Set([...listed(r.tags), ...listed(r.moods)])],
    format: formatOf(r.format),
    isbn: /^[\dX]{10,13}$/i.test(r['isbn/uid'] ?? '') ? r['isbn/uid'] : undefined,
    added: dateOf(r['date added']),
    sources: r['isbn/uid'] && [`storygraph:${r['isbn/uid']}`],
  };
}

const LONGEST = { title: 300, author: 200, series: 200, why: 300, lent: 100, isbn: 20 };
/** Only what there is, and what a record can hold. */
function tidy(book) {
  const out = {};
  for (const [name, value] of Object.entries(book)) {
    if (value === undefined || value === null || value === '' || Number.isNaN(value) || (Array.isArray(value) && !value.length)) continue;
    out[name] = LONGEST[name] ? value.slice(0, LONGEST[name]) : value;
  }
  if (out.pages) out.pages = Math.min(20_000, Math.round(out.pages));
  if (out.rating) out.rating = Math.min(5, Math.round(out.rating * 4) / 4);
  if (out.year) out.year = Math.max(-3000, Math.min(2200, Math.round(out.year)));
  if (out.tags) out.tags = [...new Set(out.tags.map((t) => t.slice(0, 60)))].slice(0, 30);
  if (out.sources) out.sources = out.sources.map((x) => x.slice(0, 120)).slice(-20);
  if (out.earlier) out.earlier = out.earlier.slice(-60).map((r) => Object.fromEntries(Object.entries(r).filter(([, v]) => v)));
  return out;
}

/**
 * What a file would bring: `{from, books, matches, asks, known, again, unnamed}`.
 *
 * `known` is how many rows have an id of a book here: nothing is done with them. `matches`, `{at, book, twin}`, have the title and the
 * writer of one book here, and are that book. `books` are near none here, and new. All between are `asks` for the reader to answer:
 * `{key, at, book, near}`, `near` being every book it could be, the nearest first, each `{twin, n}`. A file with ids tells its own rows
 * apart; in one without, a row can be near an earlier one. `again` is how many books the file says were read more often than it has
 * days for, and `unnamed` how many rows have no title. Null for a file that is none of these.
 */
export function readBooks(bytes, here = []) {
  const rows = readRows(bytes);
  const has = (name) => rows[0] && name in rows[0];
  const from = has('title') && has('exclusive shelf') ? 'Goodreads' : has('title') && has('read status') ? 'StoryGraph' : null;
  if (!from) return null;
  const owner = new Map(here.flatMap((b) => [...b.sources, `spines:${b.id}`].map((id) => [id, b])));
  const settled = new Set(); // the books here that are known to be a row of this file
  const met = new Set();
  const all = [];
  let [known, again, unnamed] = [0, 0, 0];
  rows.forEach((row, at) => {
    if (!row.title) return unnamed++;
    const book = tidy((from === 'Goodreads' ? goodreads : storygraph)(row));
    const ids = book.sources ?? [];
    const mine = ids.map((id) => owner.get(id)).find(Boolean);
    if (mine) settled.add(mine);
    if (mine || ids.some((id) => met.has(id))) return known++;
    for (const id of ids) met.add(id);
    if (numberIn(row['read count']) > ended(book).length) again++;
    all.push({ key: `r${at}`, at, book });
  });
  const near = neighbours(here);
  const bare = []; // the rows so far that have no id
  const [books, matches, asks] = [[], [], []];
  for (const x of all) {
    x.near = near(x.book);
    if (!x.book.sources) {
      for (const twin of bare) {
        const n = nearness(twin, x.book);
        if (n >= LIKELY) x.near.push({ twin, n });
      }
      bare.push(x.book);
    }
    x.near.sort((a, b) => b.n - a.n);
    x.exact = x.near.filter(({ n }) => n === 4).map(({ twin }) => twin);
  }
  // Rows with ids of their own are different books to that app. Where two of them have the words of one book here, which it is cannot be told.
  const claims = new Map();
  for (const { book, exact } of all) if (book.sources) for (const twin of exact) claims.set(twin, (claims.get(twin) ?? 0) + 1);
  for (const x of all) {
    const [twin] = x.exact;
    if (x.exact.length === 1 && (!x.book.sources || (claims.get(twin) === 1 && !settled.has(twin)))) x.twin = twin;
    else if (x.exact.length) for (const o of x.near) if (claims.get(o.twin) > 1) o.n = Math.min(o.n, OPEN);
  }
  for (const { twin } of all) if (twin) settled.add(twin);
  for (const { twin, exact: _, ...x } of all) {
    if (twin) {
      matches.push({ at: x.at, book: x.book, twin });
      continue;
    }
    // A book here that has its row already is hardly another row's too: only one that is named alike is still asked about.
    x.near = x.near.sort((a, b) => b.n - a.n).filter((o) => o.n >= LIKELY || !settled.has(o.twin));
    if (x.near.length) asks.push(x);
    else books.push(x.book);
  }
  return { from: 'ids' in (rows[0] ?? {}) ? 'Spines' : from, books, matches, asks, known, again, unnamed, settled };
}

/**
 * The answers to `asks`, by their keys: the book here that a row is, null for a book of its own, or undefined where the reader must
 * say. `said` has theirs, as a place in `near`, or -1 for none. Where they said nothing, the one book that is likely is offered, and
 * where none could well be it, none. Once a book here is given to one row it is not offered to the next.
 */
export function answered({ asks, settled }, said = new Map()) {
  const taken = new Set(settled);
  const answers = new Map();
  for (const { key, near } of asks) {
    if (!said.has(key)) continue;
    answers.set(key, near[said.get(key)]?.twin ?? null);
    taken.add(answers.get(key));
  }
  for (const { key, near } of asks.toSorted((a, b) => b.near[0].n - a.near[0].n)) {
    if (answers.has(key)) continue;
    const free = near.filter((o) => o.n >= OPEN && !taken.has(o.twin));
    const best = free.filter((o) => o.n === free[0].n);
    const sure = best.length === 1 && best[0].n >= LIKELY;
    answers.set(key, sure ? best[0].twin : free.length ? undefined : null);
    if (sure) taken.add(best[0].twin);
  }
  return answers;
}

const there = (fields) => Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null && v !== undefined));
/** The readings that came to an end, the latest last. One of which nothing is known is `{}`. */
const ended = ({ status, started, finished, earlier = [] }) => [...earlier, ...(status === 'finished' ? [{ started, finished }] : [])].map(there);
/** Whether two are one reading: they ended together as far as both dates go, or they share a day, for nobody reads a book twice at once. */
function isOne(a, b) {
  if (!a.finished || !b.finished) return false;
  if (a.finished.startsWith(b.finished) || b.finished.startsWith(a.finished)) return true;
  if (a.finished.length < 10 || b.finished.length < 10) return false;
  const from = (r) => (r.started?.length === 10 ? r.started : r.finished);
  return from(a) <= b.finished && from(b) <= a.finished;
}
/** The readings of `theirs` that `yours` does not have, put among yours. Each is taken whole or not at all, and yours stay as they are. */
function readingsWith(yours, theirs) {
  const mine = ended(yours);
  const left = [...mine];
  const more = ended(theirs).filter((r) => {
    const i = r.finished ? left.findIndex((m) => isOne(m, r)) : left.length - 1;
    if (i >= 0) left.splice(i, 1);
    return i < 0;
  });
  if (!more.length) return {};
  const when = (r) => r.finished ?? r.started ?? '';
  // One of mine that says nothing at all is told by one that does, each by one.
  let told = more.filter(when).length;
  const all = [...mine.filter((r) => when(r) || told-- <= 0), ...more].sort((a, b) => (when(a) < when(b) ? -1 : when(a) > when(b) ? 1 : 0)).slice(-60);
  if (yours.status !== 'finished') return { earlier: all };
  const last = all.pop();
  const as = last === mine.at(-1);
  return { earlier: all, ...(!as && { started: last.started ?? null, finished: last.finished ?? null, log: null }) };
}
const READING = ['title', 'status', 'added', 'place', 'started', 'finished', 'earlier', 'page', 'percent', 'log', 'sources'];
/** The fields that give `yours` what only `theirs` knows. Nothing the reader wrote here goes; what they wrote there comes after it. */
function lacking(yours, theirs) {
  const fields = Object.fromEntries(Object.entries(theirs).filter(([name]) => yours[name] === undefined && !READING.includes(name)));
  const both = `${yours.thoughts}\n\n${theirs.thoughts}`;
  if (yours.thoughts && theirs.thoughts && !yours.thoughts.includes(theirs.thoughts) && both.length <= 20_000) fields.thoughts = both;
  const ids = (theirs.sources ?? []).filter((id) => !yours.sources?.includes(id));
  if (ids.length) fields.sources = [...(yours.sources ?? []), ...ids].slice(-20);
  return { ...fields, ...readingsWith(yours, theirs) };
}
/**
 * What is saved once every one of `asks` is answered: `{books, fills}`. A row that is a book here is not made again, and `fills`,
 * `{id, fields}`, gives that book what only the file knew. The others all come in.
 */
export function merged({ books, matches, asks }, answers) {
  const list = books.map((data) => ({ ...data }));
  const made = new Map(books.map((data, i) => [data, list[i]]));
  const fills = new Map();
  const rows = [...matches, ...asks.map((x) => ({ ...x, twin: answers.get(x.key) }))].sort((a, b) => a.at - b.at);
  for (const { book, twin } of rows) {
    if (!twin) {
      const data = { ...book };
      made.set(book, data);
      list.push(data);
      continue;
    }
    // Its twin can be an earlier row, which can itself be a book here.
    const into = made.get(twin) ?? twin;
    made.set(book, into);
    if (into.id) {
      const { data, started, finished, earlier } = into;
      const so = fills.get(into.id) ?? {};
      fills.set(into.id, { ...so, ...lacking(there({ ...data, status: into.status, started, finished, earlier, ...so }), book) });
    } else {
      const fields = { ...into, ...lacking(into, book) };
      for (const name of Object.keys(into)) delete into[name];
      Object.assign(into, there(fields));
    }
  }
  return { books: list, fills: [...fills].map(([id, fields]) => ({ id, fields })).filter(({ fields }) => Object.keys(fields).length) };
}

// ---- out again ----

const STATE_NAMES = { finished: 'read', reading: 'currently-reading', want: 'to-read', stopped: 'did-not-finish' };
const slashed = (d) => (d ?? '').replaceAll('-', '/');
const cell = (v) => (/[",\n\r;]|^\s|\s$/.test(v) ? `"${v.replaceAll('"', '""')}"` : v);
/** Every book as a table with the names Goodreads gives its columns, which other apps for books read too, and a few of our own. */
export function writeBooks(books) {
  const columns = {
    Title: (b) => (b.series && b.number !== undefined ? `${b.title} (${b.series}, #${b.number})` : b.title),
    Author: (b) => b.author,
    ISBN13: (b) => b.isbn,
    'My Rating': (b) => b.rating ?? 0,
    Binding: (b) => ({ hardback: 'Hardcover', paperback: 'Paperback', ebook: 'ebook', audio: 'Audiobook' })[b.format],
    'Number of Pages': (b) => b.pages,
    'Original Publication Year': (b) => b.year,
    'Date Started': (b) => slashed(b.started),
    'Date Read': (b) => slashed(b.finished),
    'Date Added': (b) => slashed(b.added),
    Bookshelves: (b) => [STATE_NAMES[b.status], ...b.tags.map((t) => t.replace(/ /g, '-'))].join(', '),
    'Exclusive Shelf': (b) => STATE_NAMES[b.status],
    'My Review': (b) => b.thoughts.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('\n', '<br/>'),
    'Earlier Readings': (b) => b.earlier.filter((r) => r.finished).map((r) => (r.started ? `${slashed(r.started)}-${slashed(r.finished)}` : slashed(r.finished))).join(', '),
    Series: (b) => b.series,
    Page: (b) => b.page,
    Percent: (b) => b.percent,
    'Lent To': (b) => b.lent,
    Why: (b) => b.why,
    Place: (b) => b.place,
    // Its own id among them: brought in here again, each is known for what it is.
    Ids: (b) => [...b.sources, `spines:${b.id}`].join(', '),
  };
  const rows = books.map((b) => Object.values(columns).map((of) => cell(String(of(b) ?? ''))).join(','));
  return `\ufeff${[Object.keys(columns).join(','), ...rows].join('\r\n')}\r\n`;
}
/** The years a file's finished books are from, for its summary: `[first, last]`. */
export function span(books) {
  const all = books.map((b) => yearIn(b.finished)).filter(Boolean);
  return all.length ? [Math.min(...all), Math.max(...all)] : null;
}
