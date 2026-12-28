// Spines: a reading log that is a bookshelf. This file is the shelf, the pile and what is being read; the sheets, the year, the
// painting and the saving each have their own.
import * as B from './books.js';
import { buttonOf, land, repaint, show, stand, steer } from './boards.js';
import { gothic } from './font.js';
import { hueOf } from './look.js';
import { $, button, draw, h, icon, openNow, openSheet, setUpSheets, toast } from './page.js';
import { paintLying, paintPlank, paintProp, pen, remeasure } from './paint.js';
import { ROOM } from './shelf.js';
import { drawSheet, openAdd, openAt, openBook, setHooks, sheetDoes, unit } from './sheets.js';
import { books, bookBy, failedOp, known, local, notices, onChange, redraw, standing, store } from './state.js';
import { drawYear, pickYear, shareYear } from './year.js';

const TABS = [['shelf', 'Shelf', 'Spines'], ['pile', 'Next', 'Up next'], ['add', 'Add'], ['year', 'Year', 'The year'], ['find', 'Find']];
let tab = 'shelf';
let far = local.get('far') === true;
let order = B.ORDERS.some(([key]) => key === local.get('order')) ? local.get('order') : 'when';
let landing = null; // a book to be seen dropping into its place once it can be seen
let all = false; // every book being read is shown by the bed

// ---- the shelf ----

const widthOf = (el) => {
  const { paddingLeft, paddingRight } = getComputedStyle(el);
  return Math.floor(el.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight));
};
/** How large a book is drawn: with the reader's text size, but never higher than the screen can show whole. */
const scale = () => Math.min(unit() * (innerWidth >= 900 ? 1.15 : 1), Math.max(0.55, (innerHeight - (innerWidth > innerHeight ? 70 : 150)) / (ROOM + 60))) * (far ? 0.5 : 1);

function drawShelf(list) {
  const sections = B.shelved(list, order, (b) => hueOf(b.look)).map((s) => {
    const pages = B.pagesIn(s.books);
    return { ...s, head: [s.name, `${B.count(s.books.length, 'book')}${pages && `, ${pages}`}`] };
  });
  const none = !sections.length && store.ready() && known();
  // A shelf with nothing on it still has its boards, and something of its own.
  $('empty').hidden = !none;
  const width = widthOf($('main'));
  show($('boards'), none ? [] : sections, width, scale());
  if (none) {
    const k = Math.min(1, unit());
    const canvas = h('canvas', { 'aria-hidden': 'true' });
    const high = 150 * k;
    Object.assign(canvas.style, { display: 'block', width: `${width}px`, height: `${high}px` });
    $('boards').replaceChildren(canvas);
    const ctx = pen(canvas, width, high);
    const base = high - 16 * k;
    paintProp(ctx, 'cat', width - 118 * k, base, k);
    paintProp(ctx, 'plant', 10 * k, base, k);
    paintPlank(ctx, 0, base, width, k);
  }
}

// ---- being read ----

/** Low screens keep it in the page, above the shelf, and not over it. */
const low = () => innerHeight < 560 * unit() || (innerHeight < 500 && innerWidth > innerHeight);
function drawBed(list) {
  const bed = $('bed');
  const reading = B.beingRead(list);
  const [next] = B.pile(list);
  bed.hidden = tab !== 'shelf' || !known() || (!reading.length && !next);
  if (low()) $('shelf').prepend(bed);
  else if (bed.parentNode !== document.body) $('main').after(bed);
  if (bed.hidden) return;
  const few = innerHeight < 700 * unit() ? 1 : 2;
  const seen = all ? reading : reading.slice(0, few);
  if (!reading.length) return draw(bed, h('div', { class: 'next' }, h('p', {}, `Nothing on the go. Next on your pile: ${next.title}`), button('Start it', 'begin', { 'data-id': next.id, class: 'go' })));
  draw(
    bed,
    h('div', { class: 'line' }, h('h2', {}, 'Reading now'), reading.length > few && button(all ? 'Fewer' : `All ${reading.length}`, 'all')),
    h(
      'ul',
      {},
      seen.map((b) =>
        h(
          'li',
          { key: b.id },
          h(
            'button',
            { type: 'button', class: 'lying', 'data-do': 'page', 'data-id': b.id },
            h('canvas', { 'aria-hidden': 'true' }),
            h('span', { class: 'big' }, h('span', { class: 'unseen' }, `${b.title}, ${b.page === undefined ? '' : 'page '}`), h('span', {}, b.page !== undefined ? B.number(b.page) : b.percent !== undefined ? `${b.percent}%` : 'Begun'), h('small', {}, b.page === undefined ? (b.percent === undefined ? 'set the page' : 'read') : b.pages ? `of ${B.number(b.pages)}` : 'so far')),
          ),
        ),
      ),
    ),
    h('div', { class: 'plank' }),
  );
  for (const el of bed.querySelectorAll('.lying')) {
    const book = bookBy(el.dataset.id);
    const canvas = el.firstChild;
    const width = canvas.clientWidth;
    if (!width) continue;
    const k = Math.min(unit() * 1.15, width / 200);
    const high = Math.max(50, Math.min(58 * k, book.look.thick * 1.15 * k) + 9 * k);
    canvas.style.height = `${high}px`;
    paintLying(pen(canvas, width, high), book, width, high, k, { far: B.fraction(book) ?? 0 });
  }
}

// ---- the pile ----

function drawPile(list) {
  const pile = B.pile(list);
  const [top] = pile;
  if (!pile.length)
    return draw($('pile'), h('div', { class: 'intro', key: 'intro' }, h('h2', {}, 'What will you read next?'), h('p', {}, known() && store.ready() ? 'Books you want lie here in a pile. Add one, or ask your agent to put some here for you.' : 'Your pile is being read.')), h('div', { class: 'under', key: 'under' }, button('Add to the pile', 'add', { class: 'go' })));
  draw(
    $('pile'),
    h('div', { class: 'intro', key: 'intro' }, h('p', {}, `${B.count(pile.length, 'book')} to read. On top:`), h('h2', {}, top.title), h('p', {}, [top.author, top.why].filter(Boolean).join('. '))),
    h('div', { class: 'under', key: 'under' }, button('Start it', 'begin', { 'data-id': top.id, class: 'go' }), pile.length > 1 && button('Pick one for me', 'any')),
    h('div', { id: 'lying', key: 'lying', 'data-own': true }),
  );
  const width = widthOf($('main'));
  const k = Math.min(unit() * 1.25, width / 215);
  // The pile is one long board of books that lie on each other, painted in parts.
  const rows = pile.map((b) => {
    const long = Math.min(width - 8 * k, b.look.tall * k * 1.04);
    return { b, high: Math.max(44, b.look.thick * k), long, x: ((b.look.seed % 100) / 100) * (width - 8 * k - long) };
  });
  const sign = JSON.stringify([width, k, rows.map(({ b, high }) => [b.id, b.sign, high])]);
  const box = $('lying');
  if (box.sign === sign) return;
  const focused = box.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  box.sign = sign;
  box.replaceChildren(
    ...rows.map(({ b, high, long, x }) => {
      const el = h('button', { type: 'button', class: 'lies', 'data-do': 'open', 'data-id': b.id, 'aria-label': B.aloud(b) }, h('canvas', { 'aria-hidden': 'true' }));
      el.style.height = `${high}px`;
      el.paint = (canvas) => paintLying(pen(canvas, width, high), b, width, high, k, { x, long });
      return el;
    }),
    h('div', { class: 'floor' }),
  );
  lie(box);
  if (focused) box.querySelector(`[data-id="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
}
let lies;
/** Paints the lying books that are near what is seen. */
function lie(box) {
  lies?.disconnect();
  lies = new IntersectionObserver(
    (list) => {
      for (const { target, isIntersecting } of list) {
        const canvas = target.firstChild;
        if (isIntersecting) target.paint(canvas);
        else canvas.width = canvas.height = 0;
      }
    },
    { root: $('main'), rootMargin: '500px 0px' },
  );
  for (const el of box.querySelectorAll('.lies')) lies.observe(el);
}

// ---- the whole ----

let person;
function render() {
  const now = store.who()?.person;
  if (known() && person !== now) {
    // Somebody else than before: what is open was the other's.
    if (person) {
      openNow()?.close();
      $('toast').replaceChildren();
      landing = null;
    }
    person = now;
  }
  const sheet = openNow();
  if (sheet) drawSheet(sheet);
  $('standing').textContent = standing();
  draw($('notices'), notices());
  // What lies under a sheet is drawn once the sheet has gone.
  if (sheet) return;
  const list = books();
  const { signedOut, reached } = store.state();
  const waits = !known() || !store.ready();
  $('wait').hidden = !waits || signedOut;
  if (waits) $('wait').textContent = reached === false && known() ? 'No signal, and your shelf is not on this phone yet. You can add books all the same.' : reached === false ? 'No signal, so the app cannot tell yet whose shelf this is. You can add books all the same.' : 'Fetching your shelf.';
  document.body.dataset.tab = tab;
  $('name').textContent = TABS.find(([key]) => key === tab)[2];
  for (const key of ['shelf', 'pile', 'year']) $(key).hidden = key !== tab;
  for (const b of $('tabs').children) if (b.dataset.id) b.setAttribute('aria-current', b.dataset.id === tab ? 'page' : 'false');
  const finished = list.some((b) => b.status === 'finished' || b.status === 'stopped' || b.earlier.length);
  draw(
    $('tools'),
    tab === 'shelf' && finished && [
      h('button', { type: 'button', class: 'square', 'data-do': 'far', 'aria-label': far ? 'Step closer' : 'Step back', key: 'far' }, icon(far ? 'near' : 'far')),
      h('button', { type: 'button', class: 'square', 'data-do': 'order', 'aria-label': 'Arrange the shelf', key: 'order' }, icon('order')),
    ],
    h('button', { type: 'button', class: 'square', 'data-do': 'more', 'aria-label': 'More', key: 'more' }, icon('more')),
  );
  // The bed first: what it takes of the screen, the shelf does not have.
  drawBed(list);
  if (tab === 'shelf') drawShelf(list);
  else if (tab === 'pile') drawPile(list);
  else if (!waits) drawYear();
  if (landing && tab === 'shelf' && bookBy(landing)) {
    land(landing);
    landing = null;
  }
}
onChange(render);

function go(to) {
  tab = to;
  landing = null;
  $('main').scrollTop = 0;
  render();
}
setHooks({
  /** A book has come, or changed its place: what it came to is shown, at once or when the sheet closes. */
  landed(id, status, later) {
    tab = status === 'want' ? 'pile' : 'shelf';
    landing = status === 'finished' ? id : null;
    if (!later) redraw();
  },
});

const DOES = {
  tab: go,
  far(id) {
    far = !far;
    local.set('far', far);
    // The book in the middle stays in the middle.
    const box = $('main').getBoundingClientRect();
    const seen = id || document.elementsFromPoint(box.x + box.width / 2, box.y + box.height / 2).find((el) => el.dataset.do === 'open')?.dataset.id;
    render();
    const el = seen && buttonOf(seen);
    if (!el) return;
    el.parentNode.scrollIntoView({ block: 'center' });
    if (id) stand(el);
  },
  order() {
    draw($('orders'), B.ORDERS.map(([key, name, how]) => h('label', { key }, h('input', { type: 'radio', name: 'order', value: key }), h('span', {}, h('b', {}, name), h('small', {}, how)))));
    openSheet('order');
    for (const el of $('orders').querySelectorAll('input')) if ((el.checked = el.value === order)) el.focus();
  },
  more() {
    const { people = [] } = store.who() ?? {};
    $('sharing').textContent = people.filter((p) => !p.left).length > 1 ? 'Everyone in this app has a shelf of their own, and sees only that.' : '';
    openSheet('more');
  },
  open(id) {
    // From across the room a tap is a step closer: the spines are too thin there to be sure which was meant.
    if (far && !openNow()) return DOES.far(id);
    openNow()?.close();
    openBook(id);
  },
  page: openAt,
  begin(id) {
    const book = bookBy(id);
    const was = Object.fromEntries(['status', 'started', 'finished', 'place'].map((f) => [f, book.data[f] ?? null]));
    store.patch('book', id, B.moved(book, 'reading'));
    tab = 'shelf';
    toast(`You are reading “${book.title}”.`, ['Undo', () => store.patch('book', id, was)]);
  },
  any() {
    const pile = B.pile(books());
    openBook(pile[Math.floor(Math.random() * pile.length)].id);
  },
  all: () => ((all = !all), render()),
  close: () => openNow()?.close(),
  year: (id) => (pickYear(+id), render(), $('year').querySelector('[aria-pressed="true"]')?.focus()),
  'share-year': shareYear,
  reload: () => (store.identify(), store.load()),
  claim: (id) => store.claim(id === 'yes'),
  retry: (id) => failedOp(id) && store.retry(failedOp(id)),
  'give-up': (id) => failedOp(id) && store.giveUp(failedOp(id)),
};
document.addEventListener('click', (e) => {
  const b = e.target.closest?.('[data-do]');
  if (!b) return;
  const { do: what, id } = b.dataset;
  if (what in DOES) DOES[what](id);
  else sheetDoes(what, id);
});
$('orders').addEventListener('change', (e) => {
  order = e.target.value;
  local.set('order', order);
});
// Chosen by a tap it is done; with the arrow keys it changes on the way to the one meant.
$('orders').addEventListener('click', (e) => e.target.name === 'order' && e.detail > 0 && setTimeout(() => $('order').open && $('order').close(), 120));
$('main').addEventListener('keydown', steer);

// ---- start ----

for (const [key, words] of TABS) $('tabs').append(h('button', { type: 'button', 'data-do': key === 'add' || key === 'find' ? key : 'tab', ...(key !== 'add' && key !== 'find' && { 'data-id': key }) }, icon(key), h('span', {}, words)));
for (const b of document.querySelectorAll('dialog [data-do="close"]')) b.append(icon('close'));
setUpSheets(() => openNow() || render());
let size = '';
new ResizeObserver(() => {
  const now = `${innerWidth} ${$('main').clientWidth} ${unit()} ${low()}`;
  if (now !== size) redraw();
  size = now;
}).observe(document.body);

const RANGES = [['latin', 'U+0-FF,U+131,U+152-153,U+2BB-2BC,U+2C6,U+2DA,U+2DC,U+2000-206F,U+20AC,U+2122'], ['more', 'U+100-130,U+132-151,U+154-2BA,U+1E00-1EFF']];
/** The letterings, one after another so that the first screen waits for none of them. */
async function letters(name, files, weight) {
  await Promise.all(
    RANGES.map(async ([part, unicodeRange]) => {
      const face = new FontFace(`Spines ${name}`, Uint8Array.from(atob(files[part]), (c) => c.charCodeAt(0)), { weight, unicodeRange });
      document.fonts.add(await face.load());
    }),
  );
}
const lettered = () => {
  remeasure();
  repaint();
  if (lies) $('lying')?.querySelectorAll('.lies').forEach((el) => el.firstChild.width && el.paint(el.firstChild));
  redraw();
};
letters('gothic', gothic, '400')
  .then(lettered)
  .then(async () => {
    const faces = { didone: import('./face-didone.js'), slab: import('./face-slab.js'), deco: import('./face-deco.js'), sans: import('./face-sans.js'), roman: import('./face-roman.js') };
    for (const [name, file] of Object.entries(faces)) await letters(name, (await file).default, name === 'sans' ? '700' : '400');
  })
  .then(lettered)
  .catch(() => {}); // the phone's own letters serve

render();
store.identify();
store.load();

const asked = new URLSearchParams(location.search);
if (asked.size) {
  history.replaceState(null, '', '/');
  if (asked.has('add')) openAdd();
  else {
    // Whose books, and which, is known a moment later.
    const until = Date.now() + 8000;
    const look = () => {
      const book = asked.has('book') ? bookBy(asked.get('book')) : B.beingRead(books())[0];
      if (book) (asked.has('book') ? openBook : openAt)(book.id);
      else if (Date.now() < until && !(known() && store.state().reached)) setTimeout(look, 100);
    };
    look();
  }
}
