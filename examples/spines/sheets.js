// The sheets: adding a book, saying what page you are on, a book by itself, finding one, and a file of them brought in.
import * as B from './books.js';
import { answered, merged, readBooks, span, writeBooks } from './files.js';
import { CLOTHS, FACES, STYLES, lookOf } from './look.js';
import { $, button, closeSheet, draw, fail, h, icon, openSheet, toast } from './page.js';
import { paintLying, pen } from './paint.js';
import { bookBy, books, known, own, store } from './state.js';

const HOLD = 1500; // milliseconds a change waits for more of the same
/** The size of one unit on the screen: it grows with the reader's own text size. */
export const unit = () => parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
let hooks = { landed: () => {} };
export const setHooks = (more) => (hooks = more);

/** Changes a book and says so, with a way back. */
function change(book, fields, words) {
  const was = Object.fromEntries(Object.keys(fields).map((f) => [f, book.data[f] ?? null]));
  store.patch('book', book.id, fields);
  if (words) toast(words, ['Undo', () => store.patch('book', book.id, was)]);
}

/** Paints a book lying in a canvas of a sheet, as long as its height says. */
function lay(canvas, book, { far, tall = 1.35 } = {}) {
  const width = canvas.clientWidth;
  if (!width) return;
  const k = Math.min(unit() * tall, width / 215);
  const high = Math.max(34, book.look.thick) * k + (far === undefined ? 0 : 9 * k);
  canvas.style.height = `${high + 5 * k}px`;
  const mark = getComputedStyle(canvas).getPropertyValue('--go');
  const long = Math.min(width - 6 * k, book.look.tall * k * 1.12);
  paintLying(pen(canvas, width, high + 5 * k), book, width, high, k, { x: (width - long) / 2, long, far, mark });
}

// ---- adding one ----

const add = { title: $('add-title'), author: $('add-author'), pages: $('add-pages'), when: $('add-when') };
const typed = () => ({ title: add.title.value.trim(), author: add.author.value.trim(), pages: add.pages.value.trim() });
const pagesOf = (v) => (/^\d{1,5}$/.test(v) && +v >= 1 && +v <= 20_000 ? +v : undefined);

export function openAdd() {
  const today = B.dayOf();
  const year = B.yearIn(today);
  const yesterday = B.dayBefore(today);
  const kept = own.get('when'); // someone filling a shelf with old books says so once
  add.when.replaceChildren(
    ...[[today, 'today'], [yesterday, 'yesterday'], [today.slice(0, 7), 'this month'], [String(year), 'this year'], ['', 'some time ago'], ...Array.from({ length: 80 }, (_, i) => [String(year - 1 - i), `in ${year - 1 - i}`])].map(([value, words]) => h('option', { value }, words)),
  );
  add.when.value = kept === null || ![...add.when.options].some((o) => o.value === kept) ? today : kept;
  const was = own.get('draft');
  for (const f of ['title', 'author', 'pages']) add[f].value = was?.[f] ?? '';
  fail(add.title);
  fail(add.pages);
  openSheet('add');
  drawAdd();
  add.title.focus();
}
function drawAdd() {
  const now = typed();
  const book = B.bookOf({ id: 'new', data: { ...now, title: now.title || 'Its title here', pages: pagesOf(now.pages) } });
  book.look = lookOf(book);
  book.surname = B.surname(book.author);
  lay($('add-spine'), book);
  const twin = now.title && B.twinOf(now, books());
  const parts = !now.author && B.parted(now.title);
  draw(
    $('add-hint'),
    twin ? [`You have “${twin.title}” already${twin.finished ? `, ${twin.status === 'stopped' ? 'given up' : 'finished'} ${B.say(twin.finished)}` : ''}. `, button('Open it', 'open-other', { 'data-id': twin.id, key: 'twin' })] : parts ? [button(`${parts[1]} wrote it`, 'part', { key: 'part' })] : [],
  );
  const start = B.folded(now.author);
  const authors = new Map();
  if (start) for (const b of books()) if (b.author && b.author !== now.author && (B.folded(b.author).startsWith(start) || B.folded(b.surname).startsWith(start))) authors.set(b.author, (authors.get(b.author) ?? 0) + 1);
  draw($('add-authors'), [...authors].sort(([, a], [, b]) => b - a).slice(0, 3).map(([name]) => button(name, 'author', { 'data-id': name, key: name })));
}
$('add-form').addEventListener('input', (e) => {
  if (e.target !== add.when) fail(e.target);
  own.set('draft', typed().title || typed().author ? typed() : null);
  drawAdd();
});
add.when.onchange = () => own.set('when', add.when.value === B.dayOf() || add.when.value.length > 4 ? null : add.when.value);
$('add-form').addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.isComposing || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  if (e.target === add.title && add.title.value.trim() && !add.author.value) add.author.focus();
  // Where it goes is for the person to say: the keyboard makes way for the three buttons.
  else $('add-form').querySelector('.three button').focus();
});
$('add-form').onsubmit = (e) => {
  e.preventDefault();
  const now = typed();
  if (!now.title) {
    fail(add.title, 'Type its title first');
    return add.title.focus();
  }
  if (now.pages && !pagesOf(now.pages)) {
    fail(add.pages, 'Pages are a whole number, like 245');
    return add.pages.focus();
  }
  const status = e.submitter?.value ?? 'finished';
  const today = B.dayOf();
  const id = store.create('book', {
    title: now.title,
    author: now.author || null,
    pages: pagesOf(now.pages) ?? null,
    status,
    added: today,
    ...(status === 'reading' && { started: today }),
    ...(status === 'finished' && { finished: add.when.value || null }),
  });
  own.set('draft', null);
  for (const f of ['title', 'author', 'pages']) add[f].value = '';
  closeSheet('add');
  hooks.landed(id, status);
  toast({ reading: `You are reading “${now.title}”.`, finished: `“${now.title}” is on your shelf.`, want: `“${now.title}” is on your pile.` }[status], ['Add another', openAdd], ['Undo', () => store.remove('book', id)]);
};

// ---- the page you are on ----

const at = { id: null, unit: 'page', n: 0, touched: false };
const pageBook = () => bookBy(at.id);
export function openAt(id) {
  const book = bookBy(id);
  if (!book) return;
  at.id = id;
  at.touched = false;
  at.unit = book.page === undefined && (book.percent !== undefined || book.format === 'audio' || (!book.pages && book.log.length > 0)) ? 'percent' : 'page';
  at.n = book[at.unit] ?? 0;
  openSheet('at');
  $('at-pages').value = '';
  fail($('at-pages'));
  fail($('at-n'));
  $('at-n').value = at.n;
  drawAt();
}
const limit = (book) => (at.unit === 'percent' ? 100 : (book.pages ?? 20_000));
function drawAt() {
  const book = pageBook();
  if (!book) return closeSheet('at');
  if (!at.touched) {
    at.n = book[at.unit] ?? at.n;
    if (document.activeElement !== $('at-n')) $('at-n').value = at.n;
  }
  const max = limit(book);
  const known = at.unit === 'percent' || book.pages;
  $('at-name').textContent = book.title;
  $('at-unit').textContent = at.unit === 'percent' ? 'Read' : 'Page';
  $('at-of').textContent = at.unit === 'percent' ? '%' : book.pages ? `of ${B.number(book.pages)}` : '';
  const slide = $('at-slide');
  slide.hidden = !known;
  slide.max = max;
  slide.value = at.n;
  slide.setAttribute('aria-valuetext', at.unit === 'percent' ? `${at.n}%` : `page ${at.n}`);
  lay($('at-spine'), book, { far: known ? at.n / max : undefined, tall: 1.5 });
  const next = { ...book, ...(at.touched ? { page: at.n, log: B.arrived(book, { [at.unit]: at.n }).log } : {}) };
  const speed = at.unit === 'page' && B.pace(next);
  $('at-pace').textContent = speed && at.n < max ? `About ${B.count(Math.max(1, Math.round(speed.perDay)), 'page')} a day: ${B.count(speed.left, 'day')} to go.` : '';
  $('at-save').textContent = known && at.n >= max ? 'Finished it' : at.unit === 'percent' ? `Save ${at.n}%` : `Save page ${at.n}`;
  $('at-total').hidden = Boolean(book.pages);
  $('at-other').textContent = at.unit === 'percent' ? 'Use pages' : 'Use %';
}
function turn(n) {
  at.touched = true;
  at.n = Math.max(0, Math.min(limit(pageBook()), Math.round(n)));
  drawAt();
}
$('at-n').onfocus = () => $('at-n').select();
$('at-n').oninput = () => {
  const n = $('at-n').value.trim();
  const book = pageBook();
  if (!/^\d+$/.test(n) || +n > limit(book)) $('at-save').textContent = 'Save';
  if (!/^\d+$/.test(n) || +n > limit(book)) return fail($('at-n'), n && (at.unit === 'page' && book.pages && +n > book.pages ? `It has ${B.number(book.pages)} pages. If yours has more, change that in “About the book”.` : 'A whole number, like 120'));
  fail($('at-n'));
  turn(+n);
};
$('at-pages').onchange = () => {
  const text = $('at-pages').value.trim();
  const pages = pagesOf(text);
  if (text && (!pages || (at.unit === 'page' && pages < at.n))) return fail($('at-pages'), pages ? 'You are further than that already' : 'A whole number, like 320');
  fail($('at-pages'));
  if (pages) store.patch('book', at.id, { pages });
};
$('at-slide').oninput = () => {
  fail($('at-n'));
  $('at-n').value = $('at-slide').value;
  turn(+$('at-slide').value);
};
for (const b of document.querySelectorAll('[data-step]'))
  b.onclick = () => {
    fail($('at-n'));
    turn(at.n + +b.dataset.step);
    $('at-n').value = at.n;
  };
$('at-form').onsubmit = (e) => {
  e.preventDefault();
  if ($('at-n').getAttribute('aria-invalid') || !$('at-n').value.trim()) {
    if (!$('at-n').value.trim()) fail($('at-n'), 'Type the page, like 120');
    return $('at-n').focus();
  }
  const book = pageBook();
  if ((at.unit === 'percent' || book.pages) && at.n >= limit(book)) return finish();
  closeSheet('at');
  if (at.n !== book[at.unit] || at.touched) change(book, B.arrived(book, { [at.unit]: at.n }), at.unit === 'percent' ? `${at.n}% of “${book.title}”.` : `Page ${at.n} of “${book.title}”.`);
};
function finish() {
  const book = pageBook();
  closeSheet('at');
  hooks.landed(book.id, 'finished', true);
  openBook(book.id);
  change(book, B.moved(book, 'finished'), `You finished “${book.title}”!`);
}

// ---- one book ----

let shown = null;
let before = null; // the book as the sheet found it
export function openBook(id) {
  if (!bookBy(id)) return;
  shown = id;
  before = bookBy(id);
  $('book-in').replaceChildren();
  openSheet('book');
  drawBook();
}
const STAR = 'M12 2.5l2.9 6.1 6.7.8-4.9 4.6 1.3 6.6-6-3.3-6 3.3 1.3-6.6L2.4 9.4l6.7-.8z';
const stars = (cls) => h('svg', { viewBox: '0 0 120 24', 'aria-hidden': 'true', class: cls }, [0, 1, 2, 3, 4].map((i) => h('path', { d: STAR, transform: `translate(${i * 24} 0)` })));
/** A field of the book: `f` names what it changes. It is saved as it is typed. */
const field = (f, label, more = {}, tag = 'input', ...inside) => h('div', { key: `f-${f}` }, h('label', { for: `book-${f}` }, label), h(tag, { id: `book-${f}`, 'data-f': f, ...(tag === 'input' && { autocomplete: 'off', enterkeyhint: 'done' }), ...more }, inside), h('p', { id: `book-${f}-error`, class: 'error', role: 'alert', 'data-own': true }));
const option = (value, words, on) => h('option', { value, selected: on }, words);
function dateField(f, label, value) {
  const [y = '', m = '', d = ''] = (value ?? '').split('-');
  const now = B.yearIn(B.dayOf());
  const oldest = Math.min(now - 90, +y || now);
  const last = y && m ? new Date(Date.UTC(+y, +m, 0)).getUTCDate() : 31;
  return h(
    'fieldset',
    { key: `d-${f}` },
    h('legend', {}, label),
    h(
      'div',
      { class: 'date' },
      h('select', { 'data-d': f, 'data-part': 'd', 'aria-label': `${label}, day`, disabled: !m }, option('', 'Day', !d), Array.from({ length: last }, (_, i) => option(String(i + 1).padStart(2, '0'), String(i + 1), +d === i + 1))),
      h('select', { 'data-d': f, 'data-part': 'm', 'aria-label': `${label}, month`, disabled: !y }, option('', 'Month', !m), Array.from({ length: 12 }, (_, i) => option(String(i + 1).padStart(2, '0'), B.monthName(i), +m === i + 1))),
      h('select', { 'data-d': f, 'data-part': 'y', 'aria-label': `${label}, year` }, option('', 'Year', !y), Array.from({ length: now - oldest + 1 }, (_, i) => option(String(now - i), String(now - i), +y === now - i))),
    ),
    h('p', { class: 'error', role: 'alert', 'data-own': true }),
  );
}
const STATUSES = [['want', 'Want to read'], ['reading', 'Reading'], ['finished', 'Finished'], ['stopped', 'Gave up']];

function drawBook() {
  const book = bookBy(shown);
  if (!book) return closeSheet('book'); // taken away, here or on another phone
  const { status, spine } = book;
  const done = status === 'finished' || status === 'stopped';
  const failed = store.failed().some((op) => op.id === book.id);
  draw(
    $('book-in'),
    h('button', { type: 'button', class: 'square stay', 'data-do': 'close', 'aria-label': 'Close', key: 'close' }, icon('close')),
    h('header', { key: 'head' }, h('div', {}, h('h2', { id: 'book-name' }, book.title), book.author && h('p', { class: 'by' }, book.author))),
    h('canvas', { id: 'book-spine', 'aria-hidden': 'true', key: 'spine' }),
    book.pending && h('p', { class: 'hint', key: 'pending' }, failed ? 'Your last change was not saved: see the shelf.' : store.waiting() ? 'Not sent yet. It is safe on this phone.' : ''),
    h('div', { class: 'pick', role: 'radiogroup', 'aria-label': 'Where it stands', key: 'status' }, STATUSES.map(([value, words]) => h('label', { key: value }, h('input', { type: 'radio', name: 'status', value, checked: status === value }), h('span', {}, words)))),
    status === 'reading' && h('div', { class: 'row', key: 'page' }, button(`${B.whereWords(book).replace(/^./, (c) => c.toUpperCase())}. Change the page`, 'page-of', { 'data-id': book.id, class: 'go' })),
    status !== 'want' && [
      h('div', { key: 'stars' }, h('label', { for: 'book-rating' }, `Your stars${book.rating ? `: ${B.number(book.rating, 2)}` : ''}`), h('div', { class: 'stars' }, stars(''), stars('full'), h('input', { id: 'book-rating', type: 'range', min: 0, max: 5, step: book.rating && book.rating % 0.5 ? 0.25 : 0.5, 'aria-valuetext': book.rating ? B.starred(book.rating) : 'no stars' }))),
      field('thoughts', 'What you thought', { rows: 3, maxlength: 20_000, 'data-private': true }, 'textarea'),
      dateField('started', 'Began', book.started),
    ],
    status === 'stopped' && B.fraction(book) !== undefined && h('p', { class: 'hint', key: 'stopped' }, `You stopped at ${B.whereWords(book)}.`),
    done && dateField('finished', status === 'stopped' ? 'Gave up' : 'Finished', book.finished),
    done && field('lent', 'Lent to', { maxlength: 100, placeholder: 'Nobody' }),
    book.earlier.length > 0 && h('ul', { class: 'earlier', key: 'earlier' }, book.earlier.map((r, i) => h('li', {}, h('span', {}, `Read before: ${r.finished ? B.say(r.finished) : 'some time ago'}`), button('Remove', 'forget', { 'data-id': i, 'aria-label': `Remove the reading of ${r.finished ? B.say(r.finished) : 'some time ago'}` })))),
    status === 'finished' && h('div', { class: 'row', key: 'again' }, button('Read it again', 'again')),
    status === 'want' && [h('div', { class: 'row', key: 'place' }, button('Put it on top', 'top'), button('Up', 'up', { 'aria-label': 'Move it up' }), button('Down', 'down', { 'aria-label': 'Move it down' })), field('why', 'Why this one', { maxlength: 300, placeholder: 'Ana loved it' })],
    h(
      'details',
      { key: 'about' },
      h('summary', {}, 'About the book'),
      field('title', 'Title', { maxlength: 300 }),
      field('author', 'Author', { maxlength: 200 }),
      h('div', { class: 'pair' }, field('series', 'Series', { maxlength: 200, placeholder: 'Earthsea' }), field('number', 'Number', { inputmode: 'decimal', maxlength: 6, placeholder: '2' })),
      h('div', { class: 'pair' }, field('tags', 'Tags, with commas between', { maxlength: 400, placeholder: 'fantasy, book club' }), field('pages', 'Pages', { inputmode: 'numeric', maxlength: 5, placeholder: '245' })),
      h('div', { class: 'pair' }, field('format', 'How you read it', {}, 'select', [['', 'Not said'], ['paperback', 'Paperback'], ['hardback', 'Hardback'], ['ebook', 'E-book'], ['audio', 'Audio']].map(([v, words]) => option(v, words, book.format === v))), field('year', 'Came out', { inputmode: 'numeric', maxlength: 5, placeholder: '1968' })),
      field('isbn', 'ISBN', { maxlength: 20 }),
    ),
    h(
      'details',
      { key: 'look' },
      h('summary', {}, 'Change its spine'),
      h('div', { class: 'cloths', role: 'radiogroup', 'aria-label': 'Colour of the spine' }, Object.entries(CLOTHS).map(([name, [hex]]) => h('label', { key: name }, h('input', { type: 'radio', name: 'cloth', value: hex, checked: book.look.cloth === hex, 'aria-label': name }), h('span', { 'data-cloth': hex })))),
      h('div', { class: 'row' }, button('Other letters', 'face'), button('Other design', 'style'), Object.keys(spine).length > 0 && button('Back to its own look', 'plain', { key: 'plain' })),
    ),
    h('button', { type: 'button', class: 'gone', 'data-do': 'remove', key: 'remove' }, 'Delete this book'),
  );
  lay($('book-spine'), book, { far: status === 'reading' ? B.fraction(book) : undefined, tall: 1.5 });
  const box = $('book-in');
  const raw = { ...book.data, tags: book.tags.join(', ') };
  for (const el of box.querySelectorAll('[data-f]')) if (el !== document.activeElement && !el.getAttribute('aria-invalid')) el.value = String(raw[el.dataset.f] ?? '');
  for (const el of box.querySelectorAll('input[type=radio]')) el.checked = el.hasAttribute('checked');
  for (const el of box.querySelectorAll('[data-d]')) el.value = [...el.options].find((o) => o.hasAttribute('selected'))?.value ?? '';
  for (const el of box.querySelectorAll('[data-cloth]')) el.style.background = el.dataset.cloth;
  if ($('book-rating')) {
    $('book-rating').value = book.rating ?? 0;
    box.querySelector('.stars').style.setProperty('--full', `${(book.rating ?? 0) * 20}%`);
  }
}

const NUMBERS = { pages: [1, 20_000, 'A whole number, like 320'], year: [-3000, 2200, 'A year, like 1968'], number: [0, 9999, 'A number, like 2'] };
/** What a field holds as its record keeps it, null for nothing, or undefined when it cannot be. */
function valueOf(f, v) {
  const text = v.trim();
  if (f === 'title') return text ? v : undefined;
  if (!text) return null;
  if (f === 'tags') return [...new Set(text.split(',').map((t) => t.trim().slice(0, 60)).filter(Boolean))].slice(0, 30);
  if (f === 'isbn') return text.replace(/[\s-]/g, '');
  if (!NUMBERS[f]) return v;
  const n = Number(text.replace(',', '.'));
  const [least, most] = NUMBERS[f];
  return Number.isFinite(n) && n >= least && n <= most && (f === 'number' || Number.isInteger(n)) ? n : undefined;
}
function save(el, last) {
  const { f } = el.dataset;
  const book = bookBy(shown);
  if (!book) return;
  let value = valueOf(f, el.value);
  if (value === undefined) return fail(el, f === 'title' ? 'A book needs a title' : NUMBERS[f][2]);
  fail(el);
  if (last && typeof value === 'string') value = value.trim();
  if (JSON.stringify(value) !== JSON.stringify(book.data[f] ?? null)) store.patch('book', book.id, { [f]: value }, { hold: HOLD });
}
$('book').addEventListener('input', (e) => {
  const el = e.target;
  if (el.dataset.f) return save(el);
  if (el.id === 'book-rating') store.patch('book', shown, { rating: +el.value || null }, { hold: HOLD });
});
$('book').addEventListener('change', (e) => {
  const el = e.target;
  const book = bookBy(shown);
  if (!book) return;
  if (el.dataset.f) return save(el, true);
  if (el.name === 'status') {
    if (el.value === book.status) return;
    if (el.value === 'finished') hooks.landed(book.id, 'finished', true);
    // Back to where it stood when the sheet was opened: a slip of the thumb leaves no reading behind.
    const back = el.value === before.status && Object.fromEntries(['status', 'started', 'finished', 'earlier', 'page', 'percent', 'log', 'place'].map((f) => [f, before.data[f] ?? null]));
    change(book, back || B.moved(book, el.value), back ? { [el.value]: 'As it was before.' } : { want: 'It is on your pile.', reading: 'You are reading it.', finished: 'You finished it!', stopped: 'It has a place at the end of your shelf.' }[el.value]);
  } else if (el.name === 'cloth') {
    const { ink, ...rest } = book.spine;
    store.patch('book', book.id, { spine: { ...rest, cloth: el.value } }, { hold: HOLD });
  } else if (el.dataset.d) {
    const [d, m, y] = ['d', 'm', 'y'].map((part) => $('book').querySelector(`[data-d="${el.dataset.d}"][data-part="${part}"]`).value);
    // A 31st moved to a shorter month is its last day.
    const day = d && m && y ? String(Math.min(+d, new Date(Date.UTC(+y, +m, 0)).getUTCDate())).padStart(2, '0') : '';
    const date = [y, y && m, day].filter(Boolean).join('-');
    const [began, ended] = el.dataset.d === 'started' ? [date, book.finished] : [book.started, date];
    const wrong = date && B.before(B.dayOf(), date) ? 'That day is still to come. The date stays as it was.' : began && ended && B.before(ended, began) ? 'It would end before it began. The date stays as it was.' : '';
    el.closest('fieldset').querySelector('.error').textContent = wrong;
    if (wrong) return drawBook();
    store.patch('book', book.id, { [el.dataset.d]: date || null }, { hold: HOLD });
  }
});
$('book').addEventListener('keydown', (e) => e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.dataset.f && e.target.blur());
const after = (list, now) => list[(list.indexOf(now) + 1) % list.length];

// ---- finding one ----

let most = 40;
let only = null;
const ONLY = [
  ['lent', 'Lent out', (b) => b.lent],
  ['want', 'To read', (b) => b.status === 'want'],
  ['best', '5 stars', (b) => b.rating === 5],
];
export function openFind() {
  most = 40;
  only = null;
  $('find-words').value = '';
  openSheet('find');
  drawFind();
  $('find-words').focus();
}
$('find-words').oninput = () => ((most = 40), ($('hits').scrollTop = 0), drawFind());
$('find-words').onkeydown = (e) => {
  if (e.key === 'Enter') $('find-words').blur();
  if (e.key !== 'Escape') return;
  // The browser gives the first one to the field, even when there is nothing in it.
  e.preventDefault();
  if (!$('find-words').value) return closeSheet('find');
  $('find-words').value = '';
  drawFind();
};
function drawFind() {
  const asked = $('find-words').value.trim();
  const hits = B.found(books(), asked).filter(ONLY.find(([key]) => key === only)?.[2] ?? (() => true));
  draw($('only'), ONLY.filter(([key, , test]) => key === only || books().some(test)).map(([key, words]) => button(words, 'only', { 'data-id': key, 'aria-pressed': String(key === only), key })));
  const state = (b) => [b.author, b.status === 'reading' ? B.whereWords(b) : b.status === 'want' ? 'on your pile' : `${b.status === 'stopped' ? 'given up' : 'finished'} ${b.finished ? B.say(b.finished) : ''}`.trim(), b.rating && `${B.number(b.rating, 2)}\u00a0★`, b.lent && `lent to ${b.lent}`].filter(Boolean).join(' · ');
  draw(
    $('hits'),
    h('p', { role: 'status', key: 'count' }, !books().length ? 'No books yet.' : hits.length ? B.count(hits.length, 'book') : asked ? `Nothing matches “${asked}”.` : 'None.'),
    !hits.length && asked && button('Clear the search', 'clear', { key: 'clear', class: 'all' }),
    hits.slice(0, most).map((b) => h('button', { type: 'button', 'data-do': 'open', 'data-id': b.id, key: b.id }, h('i', { 'data-cloth': b.look.cloth }), h('b', {}, b.title), h('small', {}, state(b)))),
    hits.length > most && button(`Show ${B.number(Math.min(100, hits.length - most))} more`, 'show-more', { key: 'more', class: 'all' }),
  );
  for (const el of $('hits').querySelectorAll('i')) el.style.background = el.dataset.cloth;
}

// ---- files ----

let bringing = null;
function openBring() {
  if ($('more').open) closeSheet('more');
  bringing = null;
  $('bring-file').value = '';
  openSheet('bring');
  drawBring();
}
$('bring-file').onchange = async () => {
  const [file] = $('bring-file').files;
  if (!file) return;
  try {
    bringing = { file: file.name, bytes: new Uint8Array(await file.arrayBuffer()), said: new Map() };
  } catch {
    bringing = { file: file.name, bytes: '', said: new Map() };
  }
  $('bring-file').value = ''; // the same one can be chosen again
  drawBring();
};
/** A book in words, with the author and the number where the other's are not the same, and where only one has any. */
function apart(book, other) {
  const [mine, yours] = [book.author ?? '', other.author ?? ''];
  return [
    `“${book.title}”`,
    B.folded(mine) !== B.folded(yours) && (mine ? `by ${mine}` : 'with no author given'),
    book.number !== other.number && (book.number === undefined ? 'with no number given' : `number ${book.number}${book.series ? ` of ${book.series}` : ''}`),
  ]
    .filter(Boolean)
    .join(', ');
}
function drawBring() {
  if (!bringing) return draw($('bring-found'));
  if (!store.ready() || !known()) return draw($('bring-found'), h('p', {}, 'Your own books are still being read. A moment.'));
  // Held against the shelf again only when that has changed, and not at each tick.
  if (bringing.shelf !== books()) Object.assign(bringing, { shelf: books(), found: readBooks(bringing.bytes, books()) });
  const read = bringing.found;
  if (!read) return draw($('bring-found'), h('p', { class: 'error' }, `“${bringing.file}” is not a list of books Spines can read. It takes the .csv file that Goodreads or StoryGraph gives you, or one of its own.`));
  const answers = answered(read, bringing.said);
  const { books: list, fills } = merged(read, answers);
  const of = (status) => list.filter((b) => b.status === status).length;
  const kinds = [[of('finished'), 'finished'], [of('reading'), 'being read'], [of('want'), 'to read'], [of('stopped'), 'given up']].filter(([n]) => n);
  const from = span(list);
  const { asks, matches, known: here, again, unnamed } = read;
  const choice = (key, value, on, words) => h('label', { key: `${key} ${value}` }, h('input', { type: 'radio', name: `ask-${key}`, 'data-ask': key, value, checked: on }), h('span', {}, words));
  const ask = ({ key, book, near }) => {
    const answer = answers.get(key);
    return h(
      'fieldset',
      { key, class: answer === undefined ? 'open' : undefined, id: `ask-${key}` },
      h('legend', {}, apart(book, near[0].twin)),
      near.map(({ twin }, i) => choice(key, i, answer === twin, `It is your ${apart(twin, book)}${twin.finished ? `, finished ${B.say(twin.finished)}` : ''}`)),
      choice(key, -1, answer === null, near.length > 1 ? 'None of these: a book of its own' : 'A book of its own'),
    );
  };
  // Those that only have a word in common with a book here come in unless the reader looks and says otherwise.
  const far = asks.filter(({ near }) => near[0].n < 1.5);
  const away = far.length > 3;
  const first = asks.filter((x) => !away || !far.includes(x));
  const open = asks.filter(({ key }) => answers.get(key) === undefined);
  draw(
    $('bring-found'),
    h('p', { key: 'found' }, list.length ? `${B.count(list.length - open.length, 'new book')} from ${read.from}${kinds.length && !open.length ? `: ${kinds.map(([n, words]) => `${B.number(n)} ${words}`).join(', ')}` : ''}.${from ? ` Finished ${from[0] === from[1] ? `in ${from[0]}` : `from ${from[0]} to ${from[1]}`}.` : ''}` : asks.length || matches.length ? 'Nothing in this file is a new book.' : 'Every book in this file is on your shelf already.'),
    matches.length > 0 && h('p', { key: 'matches' }, `${B.count(matches.length, 'has', 'have')} the title and author of a book of yours: ${matches.length === 1 ? 'yours gets' : 'yours get'} what only the file knows.`),
    here > 0 && list.length > 0 && h('p', { key: 'known' }, `${B.number(here)} ${here === 1 ? 'was' : 'were'} brought in before, and ${here === 1 ? 'stays as it is' : 'stay as they are'}.`),
    again > 0 && h('p', { key: 'again' }, `${B.count(again, 'was', 'were')} read more than once, but the file gives no days for every time. Only the readings it has a day for come in.`),
    unnamed > 0 && h('p', { key: 'unnamed' }, `${B.count(unnamed, 'row has', 'rows have')} no title and cannot be read.`),
    first.length > 0 && h('div', { class: 'asks', key: 'asks' }, h('h3', {}, first.length === 1 ? 'Is this one of yours?' : `Are these ${B.number(first.length)} yours?`), first.map(ask)),
    away && h('details', { class: 'asks', key: 'far' }, h('summary', {}, `${B.number(far.length)} more sound a little like yours`), h('p', { class: 'hint' }, 'They come in as new books unless you say otherwise.'), far.map(ask)),
    h('p', { class: 'error', role: 'alert', id: 'bring-error', key: 'error', 'data-own': true }),
    (list.length > 0 || fills.length > 0) && button(list.length > open.length ? `Bring in ${B.count(list.length - open.length, 'book')}` : open.length ? 'Bring them in' : 'Put it with yours', 'bring-in', { class: 'go', key: 'go' }),
  );
  for (const el of $('bring-found').querySelectorAll('[data-ask]')) el.checked = el.hasAttribute('checked');
}
$('bring-found').addEventListener('change', (e) => {
  const { ask } = e.target.dataset;
  if (!ask) return;
  bringing.said.set(ask, +e.target.value);
  $('bring-error').textContent = '';
  drawBring();
});
function bringIn() {
  const today = B.dayOf();
  const answers = answered(bringing.found, bringing.said);
  const open = bringing.found.asks.find(({ key }) => answers.get(key) === undefined);
  if (open) {
    $('bring-error').textContent = `Say first whether “${open.book.title}” is one of yours.`;
    return $(`ask-${open.key}`).querySelector('input').focus();
  }
  const { books: list, fills } = merged(bringing.found, answers);
  const was = fills.map(({ id, fields }) => [id, Object.fromEntries(Object.keys(fields).map((f) => [f, bookBy(id).data[f] ?? null]))]);
  for (const { id, fields } of fills) store.patch('book', id, fields);
  const ids = store.createAll('book', list.map((b) => ({ added: today, ...b })));
  bringing = null;
  closeSheet('bring');
  hooks.landed(null, !list.length || list.some((b) => b.status === 'finished') ? 'finished' : 'want');
  toast(ids.length ? `${B.count(ids.length, 'book')} brought in.` : 'Yours have what the file knew.', [
    'Undo',
    () => {
      for (const id of ids) store.remove('book', id);
      for (const [id, fields] of was) store.patch('book', id, fields);
    },
  ]);
}

/** Hands a file over: to the phone's share sheet where there is one, else as a download. */
export async function hand(blob, name) {
  const file = new File([blob], name, { type: blob.type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  const link = h('a', { href: URL.createObjectURL(blob), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

// ---- what the buttons do ----

const DOES = {
  add: openAdd,
  find: openFind,
  bring: openBring,
  'bring-in': bringIn,
  clear: () => (($('find-words').value = ''), drawFind(), $('find-words').focus()),
  'show-more': () => ((most += 100), drawFind()),
  part() {
    const [title, author] = B.parted(typed().title);
    [add.title.value, add.author.value] = [title, author];
    own.set('draft', typed());
    drawAdd();
    add.author.focus();
  },
  author(id) {
    add.author.value = id;
    own.set('draft', typed());
    drawAdd();
    add.author.focus();
  },
  'open-other': (id) => (closeSheet('add'), openBook(id)),
  'open-this': () => (closeSheet('at'), openBook(at.id)),
  'page-of': (id) => (closeSheet('book'), openAt(id)),
  finish,
  unit() {
    const book = pageBook();
    const far = at.unit === 'page' ? (book.pages ? at.n / book.pages : undefined) : at.n / 100;
    at.unit = at.unit === 'page' ? 'percent' : 'page';
    at.n = far === undefined ? 0 : Math.round(far * (at.unit === 'percent' ? 100 : (book.pages ?? 0)));
    at.touched = true;
    fail($('at-n'));
    $('at-n').value = at.n;
    drawAt();
  },
  only: (key) => ((only = only === key ? null : key), (most = 40), drawFind()),
  forget: (i) => change(bookBy(shown), { earlier: bookBy(shown).data.earlier.toSpliced(+i, 1) }, 'That reading is gone.'),
  again: () => change(bookBy(shown), B.moved(bookBy(shown), 'reading'), 'Reading it again.'),
  top: () => shift(() => 0),
  up: () => shift((i) => i - 1),
  down: () => shift((i) => i + 1),
  face: () => restyle('face', FACES),
  style: () => restyle('style', STYLES),
  plain: () => store.patch('book', shown, { spine: null }, { hold: HOLD }),
  remove() {
    const book = bookBy(shown);
    closeSheet('book');
    store.remove('book', book.id, { hold: 9000 });
    toast(`“${book.title}” is gone.`, ['Undo', () => store.restore('book', book.id, book.data)]);
  },
  'take-out'() {
    if (!books().length) return toast('There are no books to take out yet.');
    hand(new Blob([writeBooks([...books()].sort(B.byAuthor))], { type: 'text/csv' }), `spines-${B.dayOf()}.csv`);
  },
};
function shift(to) {
  const list = B.pile(books());
  const from = list.findIndex((b) => b.id === shown);
  const target = Math.max(0, Math.min(list.length - 1, to(from)));
  for (const [id, place] of B.placed(list, from, target)) store.patch('book', id, { place });
  toast(target === from ? (from ? 'It is at the bottom already.' : 'It is on top already.') : target ? `Number ${target + 1} on your pile.` : 'It is on top of your pile.');
}
function restyle(name, list) {
  const book = bookBy(shown);
  store.patch('book', shown, { spine: { ...book.spine, [name]: after(list, book.look[name]) } }, { hold: HOLD });
}
export const sheetDoes = (what, id) => what in DOES && (DOES[what](id), true);

const DRAW = { add: drawAdd, at: drawAt, book: drawBook, find: drawFind, bring: drawBring };
/** Draws the open sheet again, after something changed. */
export const drawSheet = (sheet) => DRAW[sheet.id]?.();
