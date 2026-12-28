import { handroll } from '/_handroll/client.js';
import { $, ask, closeSheet, draw, fail, h, notices, openSheet, plural, setUpSheets, standing, toast } from './page.js';
import { digits } from './digits.js';
import { addDays, byDay, charted, counterOf, csv, current, dayOf, INKS, inOrder, lastOwn, lessOne, midnightAfter, progress, sortedOut, stamp, standsAt, summary, timeFor, typedNumber } from './rules.js';
import { createStore } from './store.js';

const storage = (() => {
  try {
    return localStorage;
  } catch {
    return null;
  }
})();
const kept = (key, value) => {
  try {
    if (value === undefined) return storage.getItem(`tallyho.${key}`);
    storage.setItem(`tallyho.${key}`, value);
  } catch {}
  return null;
};

const store = createStore({ app: 'tallyho', kinds: ['counter', 'tally'], changed: () => render(), storage });

// Two colours each: the ground and what is on it. At night they change places.
const PAIRS = [
  ['#ff9ecf', '#8f0018', 'Pink and red'],
  ['#1a2bff', '#ffe600', 'Blue and yellow'],
  ['#ff6a00', '#2b0033', 'Orange and plum'],
  ['#00e6a0', '#00223d', 'Green and navy'],
  ['#0d0d0d', '#c6ff00', 'Black and lime'],
  ['#ffd500', '#a30036', 'Yellow and cherry'],
  ['#5ad1ff', '#001a8c', 'Sky and navy'],
  ['#d90029', '#ffffff', 'Red and white'],
];
const night = matchMedia('(prefers-color-scheme: dark)');
const inked = (ink) => {
  const [a, b] = PAIRS[ink];
  return night.matches ? { '--ground': b, '--ink': a } : { '--ground': a, '--ink': b };
};

const figure = (n) => new Intl.NumberFormat(undefined, { maximumFractionDigits: 6 }).format(n);
/** For over a bar, where there is little room: 1.2M. */
const short = (n) => (Math.abs(n) < 10_000 ? figure(n) : new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 }).format(n));
const signed = (n) => (n < 0 ? `−${figure(-n)}` : `+${figure(n)}`);
/** For the drawn numerals, which know digits, a point and a minus: a number too wide for them is cut short. */
const drawn = (n) => (Math.abs(n) >= 1e7 ? String(Math.round(n)) : String(Math.round(n * 1000) / 1000));
const dateText = (day, options = { weekday: 'short', day: 'numeric', month: 'short' }) => new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...options }).format(new Date(`${day}T00:00Z`));
const timeText = (t) => new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(new Date(t));
const dayWord = (day) => {
  const today = dayOf(Date.now());
  return day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : dateText(day, { weekday: 'short', day: 'numeric', month: 'short', ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) });
};

const lower = (word) => word.replace(/^(T|Y)(?=oday|esterday)/, (c) => c.toLowerCase());

// ---- what there is ----

let counters = [];
let lists = new Map();
const find = (id) => counters.find((c) => c.id === id);
const shown = () => counters.filter((c) => !c.away);
function read() {
  counters = inOrder(store.all('counter').map(counterOf));
  lists = sortedOut(counters, store.all('tally'), Date.now());
}
const nameOf = (by) => store.who()?.people?.find((p) => p.id === by)?.name ?? (by === null ? 'The owner' : 'Someone who left');
const several = () => (store.who()?.people?.length ?? 1) > 1;

// ---- counting ----

const BURST = 1200;
/** The tally that quick taps on one counter still go into: `{id, counter, step, n, taps, at, began}`. */
let burst = null;

function tap(id, sign = 1) {
  const counter = find(id);
  if (!counter) return;
  const step = counter.step * sign;
  const now = Date.now();
  const on = burst;
  const goes = on && on.counter === id && on.step === step && now - on.at < BURST && Math.abs(now - on.began) < 10_000 && dayOf(on.began) === dayOf(now);
  if (goes && store.grow(on.id, { n: Math.round((on.n + step) * 1e6) / 1e6, taps: on.taps + 1 }, BURST)) {
    Object.assign(on, { n: Math.round((on.n + step) * 1e6) / 1e6, taps: on.taps + 1, at: now });
  } else {
    const at = timeFor(lists.get(id), now);
    burst = { counter: id, step, n: step, taps: 1, at: now, began: now, id: null };
    burst.id = store.create('tally', { counter: id, at: stamp(at), n: step }, { hold: BURST });
  }
  navigator.vibrate?.(sign > 0 ? 12 : [8, 40, 8]);
  tell(find(id));
}
/** Says where a counter stands, for who cannot see it, and marks a goal as it is reached. */
let telling;
function tell(counter) {
  clearTimeout(telling);
  telling = setTimeout(() => {
    const value = standsAt(counter, lists.get(counter.id), Date.now());
    $('said').textContent = `${counter.name}: ${figure(value)}. ${goalText(counter, value)}`;
  }, 500);
}

function undo(id) {
  const counter = find(id);
  const last = lastOwn(counter, lists.get(id), store.who()?.id ?? null, Date.now());
  if (!last) return;
  burst = null;
  const less = !last.reset && lessOne(last);
  if (less) store.patch('tally', last.id, less);
  else store.remove('tally', last.id);
  tell(counter);
}
/** What Undo would take back, in a word. */
const undoText = (last) => (last.reset ? 'Undo start over' : `Undo ${signed(last.n / last.taps)}${last.day === dayOf(Date.now()) ? '' : `, ${lower(dayWord(last.day))}`}`);

function startOver(id) {
  const counter = find(id);
  const stood = standsAt(counter, lists.get(id), Date.now());
  burst = null;
  if (!stood && !current(counter, lists.get(id), Date.now()).length) return toast(`${counter.name} is at the start already.`);
  store.create('tally', { counter: id, at: stamp(timeFor(lists.get(id), Date.now())), reset: true });
  toast(`Started over from ${figure(stood)}. The history keeps it.`, 'Undo', () => undo(id));
}

// ---- the screens ----

const ICONS = {
  plus: 'M12 4v16M4 12h16',
  minus: 'M4 12h16',
  undo: 'M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-4',
  type: 'M10 4 7 20M17 4l-3 16M4 9h17M3 15h17',
  over: 'M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5',
  chart: 'M5 20v-7M12 20V4M19 20v-11',
  back: 'M14.5 5 7.5 12l7 7',
  on: 'M9.5 5l7 7-7 7',
  more: 'M4 7h16M4 12h16M4 17h16',
  edit: 'M4 20h4L19 9l-4-4L4 16z',
};
const icon = (name) => h('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, h('path', { d: ICONS[name] }));
const button = (label, picture, act, id, more = {}) => h('button', { type: 'button', 'data-do': act, 'data-id': id, key: act, ...more }, icon(picture), h('span', {}, label));
const link = (label, picture, href, more = {}) => h('a', { class: 'button', href, key: href, ...more }, icon(picture), h('span', {}, label));

function goalText(counter, value) {
  const p = progress(counter, value);
  if (!p) return '';
  if (counter.under) return p.over ? `${figure(-p.left)} over your limit of ${figure(counter.goal)}` : p.left === 0 ? `At your limit of ${figure(counter.goal)}` : `${figure(p.left)} left of ${figure(counter.goal)}`;
  return p.met ? `Goal of ${figure(counter.goal)} reached` : `${figure(p.left)} to go to ${figure(counter.goal)}`;
}
function lastText(id) {
  const last = lists.get(id).findLast((t) => !t.reset);
  if (!last) return '';
  const days = Math.round((Date.parse(dayOf(Date.now())) - Date.parse(last.day)) / 86_400_000);
  return days <= 0 ? `Last at ${timeText(last.t)}` : days === 1 ? `Last yesterday, ${timeText(last.t)}` : `Last ${days} days ago`;
}
const EVERY = { day: 'today', week: 'this week', month: 'this month' };
const about = (counter, value) => [goalText(counter, value), counter.every && EVERY[counter.every]].filter(Boolean).join(' ').replace(/^t/, 'T');

const place = () => {
  const [, view, id] = /^#(c|h)\/(.+)$/.exec(location.hash) ?? [];
  const counter = find(decodeURIComponent(id ?? ''));
  return counter && !counter.away ? { view, counter } : { view: 'list' };
};

const heading = (title, ...rest) => [h('h1', { key: 'title' }, title), h('p', { id: 'sync', key: 'sync' }, standing(store)), rest];

/** The page's own first words, shown while there is nothing. */
const EMPTY = $('empty');
EMPTY.hidden = false;
EMPTY.remove();

function list() {
  document.title = 'Tallyho';
  draw($('top'), heading('Tallyho'));
  const all = shown();
  draw(
    $('main'),
    !all.length &&
      (store.ready()
        ? EMPTY.cloneNode(true)
        : h('p', { class: 'wait', key: 'wait' }, 'Opening your counters')),
    h(
      'ul',
      { id: 'list', key: 'list' },
      all.map((counter) => {
        const value = standsAt(counter, lists.get(counter.id), Date.now());
        const p = progress(counter, value);
        return h(
          'li',
          { key: counter.id, class: 'slab', vars: { ...inked(counter.ink), '--part': p?.part ?? 0 } },
          h('a', { href: `#c/${counter.id}`, key: 'open' }, h('span', {}, h('strong', {}, counter.name), h('small', {}, about(counter, value) || lastText(counter.id) || 'Not counted yet')), icon('on')),
          h('button', { type: 'button', 'data-count': 1, 'data-id': counter.id, key: 'tap', 'aria-label': `Add ${figure(counter.step)} to ${counter.name}, now ${figure(value)}` }, digits(drawn(value)), icon('plus')),
        );
      }),
    ),
  );
  draw($('bar'), button('New counter', 'plus', 'new', '', { class: 'strong' }), button('More', 'more', 'more'));
}

function pad(counter) {
  document.title = `${counter.name} · Tallyho`;
  const tallies = lists.get(counter.id);
  const value = standsAt(counter, tallies, Date.now());
  const p = progress(counter, value);
  draw($('top'), link('All', 'back', '#', { 'aria-label': 'All counters' }), heading(counter.name), button('Edit', 'edit', 'edit', counter.id, { 'aria-label': `Edit ${counter.name}` }));
  draw(
    $('main'),
    h(
      'button',
      { id: 'pad', key: `pad ${counter.id}`, type: 'button', 'data-count': 1, 'data-id': counter.id, class: p?.met && !counter.under ? 'met' : p?.over ? 'over' : null },
      h('span', { class: 'hide' }, `Add ${figure(counter.step)} to ${counter.name}, now ${figure(value)}.`),
      digits(drawn(value)),
      h('span', { class: 'words' }, h('b', {}, about(counter, value) || `Tap to add ${figure(counter.step)}`), h('small', {}, lastText(counter.id))),
    ),
  );
  const last = lastOwn(counter, tallies, store.who()?.id ?? null, Date.now());
  draw(
    $('bar'),
    button(`Take off ${figure(counter.step)}`, 'minus', undefined, counter.id, { key: 'less', 'data-count': -1 }),
    button(last ? undoText(last) : 'Undo', 'undo', 'undo', counter.id, { 'aria-disabled': !last && 'true' }),
    button('Type a number', 'type', 'type', counter.id),
    link('History', 'chart', `#h/${counter.id}`),
    button('Start over', 'over', 'over', counter.id),
  );
}

const RANGES = { day: 'Day', week: 'Week', month: '30 days', year: 'Year' };
let range = 'week';
let back = 0;
let days = 14;

function barName(bar) {
  if (range === 'day') return timeText(new Date(2026, 0, 1, bar.hour));
  if (range === 'year') return dateText(bar.day, { month: 'long', year: 'numeric' });
  return dateText(bar.day);
}
/** The word under a bar, or nothing where they would run into each other. */
function barWord(bar, i) {
  if (range === 'day') return bar.hour % 6 === 0 ? timeText(new Date(2026, 0, 1, bar.hour)).replace(/:00/, '') : '';
  if (range === 'year') return dateText(bar.day, { month: 'narrow' });
  if (range === 'week') return dateText(bar.day, { weekday: 'short' });
  return i % 7 === 1 ? dateText(bar.day, { day: 'numeric', month: 'short' }) : '';
}

function past(counter) {
  document.title = `${counter.name}, history · Tallyho`;
  const tallies = lists.get(counter.id);
  const now = Date.now();
  draw($('top'), link('Count', 'back', `#c/${counter.id}`, { 'aria-label': `Count ${counter.name}` }), heading(counter.name));
  const chart = charted(tallies, range, now, back);
  const most = Math.max(0, ...chart.bars.map((b) => Math.abs(b.sum)));
  const goal = counter.goal !== null && ((counter.every === 'day' && (range === 'week' || range === 'month')) || (counter.every === 'month' && range === 'year')) ? counter.goal : 0;
  const top = Math.max(most, goal) || 1;
  const sum = summary(tallies);
  const from = range === 'year' ? dateText(chart.from, { month: 'short', year: 'numeric' }) : dateText(chart.from);
  const to = range === 'year' ? dateText(chart.to, { month: 'short', year: 'numeric' }) : dateText(chart.to);
  const history = byDay(counter, tallies);
  draw(
    $('main'),
    h('section', { key: 'chart', class: 'chart' },
      h('div', { class: 'ranges', role: 'group', 'aria-label': 'Chart of', key: 'ranges' }, Object.entries(RANGES).map(([id, label]) => h('button', { type: 'button', 'data-do': 'range', 'data-id': id, key: id, 'aria-pressed': String(id === range) }, label))),
      h('div', { class: 'step', key: 'step' },
        h('button', { type: 'button', 'data-do': 'back', 'data-id': '1', key: 'before', 'aria-label': 'Earlier' }, icon('back')),
        h('h2', { 'aria-live': 'polite' }, h('span', {}, range === 'day' ? dayWord(chart.from) : `${from} to ${to}`), h('b', {}, figure(chart.total))),
        h('button', { type: 'button', 'data-do': 'back', 'data-id': '-1', key: 'after', 'aria-label': 'Later', disabled: back === 0 }, icon('on')),
      ),
      h('ol', { class: `bars by-${range}`, key: 'bars', vars: { '--goal': goal / top }, 'data-goal': goal ? '' : null },
        chart.bars.map((bar, i) => h('li', { key: bar.key, class: bar.sum < 0 ? 'minus' : null, vars: { '--h': Math.abs(bar.sum) / top } },
          h('span', { class: 'hide' }, `${barName(bar)}: ${figure(bar.sum)}`),
          h('i', { 'aria-hidden': 'true' }, bar.sum && (range === 'week' || range === 'year' || Math.abs(bar.sum) === most) ? h('b', {}, short(bar.sum)) : null),
          h('small', { 'aria-hidden': 'true' }, barWord(bar, i))))),
      goal ? h('p', { key: 'goal', class: 'hint' }, `The dashed line is ${counter.under ? 'the limit' : 'the goal'}, ${figure(goal)}.`) : null,
    ),
    sum && h('h2', { key: 'sums-title', class: 'since' }, 'Since the start'),
    sum && h('dl', { key: 'sums' }, h('div', {}, h('dt', {}, 'In all'), h('dd', {}, figure(sum.total))), h('div', {}, h('dt', {}, 'On'), h('dd', {}, plural(sum.days, 'day', 'days'))), sum.best && h('div', {}, h('dt', {}, 'Most in a day'), h('dd', {}, `${figure(sum.best.sum)}, ${lower(dayWord(sum.best.day))}`))),
    !history.length && h('p', { class: 'wait', key: 'none' }, `Nothing yet. Each tap on ${counter.name} is listed here with its time.`),
    history.slice(0, days).map(({ day, sum: daySum, rows }) =>
      h('section', { class: 'day', key: `day ${day}` },
        h('h3', {}, h('span', {}, dayWord(day)), h('b', {}, figure(daySum))),
        h('ul', {}, rows.map((t) =>
          h('li', { key: t.id },
            h('time', {}, timeText(t.t)),
            h('span', {}, h('b', {}, t.reset ? `Started over from ${figure(t.stood)}` : signed(t.n)), [t.taps > 1 && `${t.taps} taps`, t.note, several() && nameOf(t.by), t.pending && 'not sent yet'].filter(Boolean).map((words) => h('small', {}, words))),
            t.by === (store.who()?.id ?? null) && h('button', { type: 'button', 'data-do': 'take-out', 'data-id': t.id, key: 'out', 'aria-label': `Take out ${t.reset ? 'the start over' : signed(t.n)} at ${timeText(t.t)}, ${dayWord(day)}` }, '✕')))))),
    history.length > days && button(`Show ${plural(Math.min(30, history.length - days), 'more day', 'more days')}`, 'more', 'days'),
  );
  draw($('bar'), link('Back to counting', 'back', `#c/${counter.id}`, { class: 'button strong' }));
}

let wasView = '';
let editing = null; // the counter whose sheet is open
let woken = false;
function render() {
  read();
  const { view, counter } = place();
  document.body.className = view;
  for (const [name, value] of Object.entries(counter ? inked(counter.ink) : inked(0))) document.documentElement.style.setProperty(name, value);
  document.documentElement.style.setProperty('--part', counter ? (progress(counter, standsAt(counter, lists.get(counter.id), Date.now()))?.part ?? 0) : 0);
  if (view === 'list') list();
  else if (view === 'c') pad(counter);
  else past(counter);
  draw($('notices'), notices(store, named, () => true));
  draw($('away'), awayList());
  const nth = shown().findIndex((c) => c.id === editing);
  $('counter-place').textContent = nth < 0 ? '' : `Place ${nth + 1} of ${shown().length} in the list`;
  $('more').querySelector('[data-do="export"]').hidden = !counters.length;
  const at = view + (counter?.id ?? '');
  if (at !== wasView) {
    wasView = at;
    scrollTo(0, 0);
    kept('at', view === 'c' ? location.hash : '');
  }
  const wake = view === 'c' && kept('awake') === 'yes';
  if (wake !== woken) {
    woken = wake;
    if (wake) handroll.wakeLock.request();
    else handroll.wakeLock.release();
  }
}
function named(op) {
  if (op.kind === 'counter') return `${op.do === 'remove' ? 'deleting' : 'the counter'} ${counterOf({ data: { ...store.get('counter', op.id)?.data, ...op.data, ...op.fields } }).name}`;
  const data = op.data ?? op.seen ?? store.get('tally', op.id)?.data ?? {};
  const words = data.reset ? 'starting over' : signed(data.n ?? 1);
  return `${op.do === 'remove' ? 'taking out ' : ''}${words} on ${find(data.counter)?.name ?? 'a counter'}`;
}

// ---- sheets ----

setUpSheets();
$('inks').replaceChildren(
  ...PAIRS.slice(0, INKS).map(([ground, ink, name], i) => {
    const box = h('label', { vars: { '--ground': ground, '--ink': ink } }, h('input', { type: 'radio', name: 'ink', value: i, 'aria-label': name }), h('span', { 'aria-hidden': 'true' }, '7'));
    return box;
  }),
);

let was = {}; // the fields as the sheet opened with them: only what was changed there is saved
function edit(id) {
  editing = id ?? null;
  const counter = id ? find(id) : null;
  const form = $('counter-form');
  form.reset();
  fail(form, '');
  $('counter-title').textContent = counter ? 'Edit counter' : 'New counter';
  $('start-box').hidden = Boolean(counter);
  $('counter-more').hidden = !counter;
  const used = shown().map((c) => c.ink);
  const free = PAIRS.findIndex((_, i) => !used.includes(i));
  const plain = (n) => (n === null || n === undefined ? '' : String(n));
  const values = counter ? { name: store.get('counter', id).data.name ?? '', ink: String(counter.ink), step: counter.step === 1 ? '' : plain(counter.step), goal: plain(counter.goal), under: counter.under ? 'yes' : '', every: counter.every ?? '' } : { ink: String(free < 0 ? used.length % INKS : free) };
  for (const [name, value] of Object.entries(values)) form.elements[name].value = value;
  was = values;
  openSheet($('counter'));
  if (!counter) form.elements.name.focus();
}
$('counter-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target;
  const value = (name) => form.elements[name].value.trim();
  if (!value('name')) return fail(form, 'Say what you count, like Coffees.', form.elements.name);
  const numbers = {};
  for (const [name, least, words] of [['step', 0, 'Enter what a tap adds as a number over 0, like 1 or 0.5.'], ['goal', value('under') ? 0 : 1e-6, 'Enter the goal as a number over 0, like 8, or leave it empty.'], ['start', -Infinity, 'Enter where it starts as a number, like 12, or leave it empty.']]) {
    const n = value(name) ? typedNumber(value(name)) : null;
    if ((value(name) && n === null) || (n !== null && (n < least || (name === 'step' && n === 0)))) return fail(form, words, form.elements[name]);
    numbers[name] = n;
  }
  const data = { name: value('name'), ink: Number(value('ink')), step: numbers.step, goal: numbers.goal, under: value('under') ? true : null, every: value('every') || null };
  if (editing) {
    const changed = Object.fromEntries(Object.entries(data).filter(([name]) => value(name) !== was[name].trim()));
    if (Object.keys(changed).length) store.patch('counter', editing, changed);
  } else {
    const id = store.create('counter', { ...data, order: Math.max(0, ...counters.map((c) => c.order)) + 1 });
    if (numbers.start) store.create('tally', { counter: id, at: stamp(Date.now()), n: numbers.start, note: 'Starting number' });
    location.hash = `#c/${id}`;
  }
  closeSheet($('counter'));
});

function type(id) {
  const form = $('amount-form');
  form.reset();
  fail(form, '');
  form.dataset.id = id;
  form.querySelector('details').open = false;
  $('amount-title').textContent = find(id).name;
  form.elements.at.max = stamp(Date.now()).slice(0, 16);
  openSheet($('amount'));
  form.elements.n.focus();
}
$('amount-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target;
  const { id } = form.dataset;
  const counter = find(id);
  const n = typedNumber(form.elements.n.value);
  if (n === null) return fail(form, 'Enter a number, like 12 or 2.5, up to a thousand million.', form.elements.n);
  const now = Date.now();
  const at = form.elements.at.value ? Date.parse(form.elements.at.value) : null;
  if (at !== null && !(at <= now)) return fail(form, 'Choose a time that has passed.', form.elements.at);
  const does = e.submitter?.value ?? 'add';
  if (does === 'set' && at !== null) return fail(form, 'A counter is set to a number as of now. Clear the other time first.', form.elements.at);
  const by = does === 'set' ? n - standsAt(counter, lists.get(id), now) : does === 'less' ? -n : n;
  const change = Math.round(by * 1e6) / 1e6;
  const note = form.elements.note.value.trim();
  burst = null;
  if (change || note) {
    const made = store.create('tally', { counter: id, at: stamp(at ?? timeFor(lists.get(id), now)), n: change, note: note || null });
    // It may change nothing on the screen: another day's, on a counter that starts over each day.
    if (at !== null) toast(`${signed(change)} put on ${lower(dayWord(dayOf(at)))}, ${timeText(at)}.`, 'Undo', () => store.remove('tally', made));
  }
  closeSheet($('amount'));
  tell(counter);
});

function awayList() {
  const away = counters.filter((c) => c.away);
  return away.length
    ? [h('h3', { key: 'h' }, 'Put away'), h('ul', { key: 'ul' }, away.map((c) => h('li', { key: c.id }, h('span', {}, c.name), h('button', { type: 'button', 'data-do': 'bring-back', 'data-id': c.id, key: 'back' }, 'Bring back'), h('button', { type: 'button', 'data-do': 'delete', 'data-id': c.id, key: 'delete' }, 'Delete'))))]
    : [];
}

// ---- what a tap does ----

const failedOp = (id) => store.failed().find((op) => op.op === id);
const actions = {
  undo,
  type,
  over: startOver,
  new: () => edit(),
  edit,
  more() {
    $('awake').checked = kept('awake') === 'yes';
    openSheet($('more'));
  },
  range(id) {
    range = id;
    back = 0;
    render();
  },
  back(by) {
    back = Math.max(0, back + Number(by));
    render();
  },
  days() {
    days += 30;
    render();
  },
  'take-out'(id) {
    const { data } = store.get('tally', id);
    burst = null;
    store.remove('tally', id);
    toast('Taken out of the history.', 'Undo', () => store.create('tally', data));
  },
  move(by) {
    const all = shown();
    const i = all.findIndex((c) => c.id === editing);
    const other = all[i + Number(by)];
    if (!other) return;
    // Only the one that moves is written: it goes half way to the next but one.
    const beyond = all[i + 2 * Number(by)];
    store.patch('counter', editing, { order: beyond ? (other.order + beyond.order) / 2 : other.order + Number(by) });
    $('said').textContent = `${all[i].name} is now ${Number(by) < 0 ? 'above' : 'below'} ${other.name}`;
  },
  'put-away'() {
    const id = editing;
    closeSheet($('counter'));
    store.patch('counter', id, { away: true });
    location.hash = '#';
    toast(`${find(id).name} is put away, with its history. It is under More.`, 'Undo', () => store.patch('counter', id, { away: null }));
  },
  'bring-back'(id) {
    store.patch('counter', id, { away: null });
    closeSheet($('more'));
  },
  delete(id = editing) {
    closeSheet($('counter'));
    ask(`Delete ${find(id).name}?`, 'It goes from this app with its history, and cannot be brought back here.', 'Delete counter', () => store.remove('counter', id));
  },
  export() {
    const file = new Blob(['\uFEFF', csv(counters, lists, nameOf)], { type: 'text/csv' });
    const a = h('a', { href: URL.createObjectURL(file), download: `tallyho-${dayOf(Date.now())}.csv` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  },
  reload: () => start(),
  claim: (yes) => store.claim(yes === 'yes'),
  retry: (id) => store.retry(failedOp(id)),
  'give-up': (id) => store.giveUp(failedOp(id)),
};
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-do]');
  if (el && el.getAttribute('aria-disabled') !== 'true') actions[el.dataset.do](el.dataset.id);
});

// What counts is counted from the touch itself, not from the click the browser makes of it: two thumbs that overlap make
// no click at all. The pad, which does not scroll, counts as a finger goes down, and any other button as it comes up
// where it went down, so that a scroll that starts on one counts nothing. A mouse, a keyboard and a screen reader click.
const SLIP = 15; // pixels a finger may move and still tap
const touches = new Map(); // fingers that are down, by pointer: `{el, x, y}`
const touched = new WeakMap(); // when each button was last touched: the click that comes of it is no other tap
let flung = false; // a finger has set the page scrolling; the app's own jump to the top of a screen is no such thing
let scrolled = -Infinity;
const count = (el) => tap(el.dataset.id, Number(el.dataset.count));
addEventListener('scroll', () => flung && (scrolled = performance.now()), { capture: true, passive: true });
addEventListener('hashchange', () => (flung = false));
document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest('[data-count]');
  if (!el || e.pointerType === 'mouse') return;
  touched.set(el, performance.now());
  if (el.id === 'pad') count(el);
  // A finger that stops a list still gliding is no tap.
  else if (!flung || performance.now() - scrolled > 150) touches.set(e.pointerId, { el, x: e.clientX, y: e.clientY });
});
for (const end of ['pointerup', 'pointercancel'])
  document.addEventListener(end, (e) => {
    // The browser takes the finger over when it scrolls.
    if (end === 'pointercancel') flung = true;
    const el = e.target.closest?.('[data-count]');
    if (el && e.pointerType !== 'mouse') touched.set(el, performance.now());
    const from = touches.get(e.pointerId);
    touches.delete(e.pointerId);
    if (from && end === 'pointerup' && Math.hypot(e.clientX - from.x, e.clientY - from.y) <= SLIP) count(from.el);
  });
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-count]');
  // A keyboard's click, and a screen reader's, has no `detail`, or no touch before it.
  if (el && (!e.detail || !(performance.now() - touched.get(el) < 1000))) count(el);
});

$('awake').addEventListener('change', (e) => {
  kept('awake', e.target.checked ? 'yes' : 'no');
  render();
});

// ---- the day, the other windows, and the app put away and taken out ----

let midnight;
/** What starts over by itself does so at midnight, also in an app left open. */
function untilMidnight() {
  clearTimeout(midnight);
  midnight = setTimeout(
    () => {
      render();
      untilMidnight();
    },
    Math.min(midnightAfter(Date.now()) - Date.now() + 20, 3_600_000),
  );
}

function start() {
  render();
  untilMidnight();
  store.identify();
  store.load();
}
addEventListener('hashchange', () => {
  back = 0;
  days = 14;
  burst = null;
  store.flush();
  render();
});
addEventListener('storage', (e) => store.heard(e.key));
addEventListener('online', start);
addEventListener('pagehide', () => store.flush());
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && store.flush());
night.addEventListener('change', render);
handroll.on('change', start);
handroll.on('auth-required', () => store.identify());

// The app opens on the counter it was left on.
if (!location.hash && kept('at')) history.replaceState(null, '', kept('at'));
start();
