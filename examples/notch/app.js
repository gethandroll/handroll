import { handroll } from '/_handroll/client.js';
import { $, ask, closeSheet, draw, fail, h, notices, openSheet, plural, setUpSheets, standing, toast } from './page.js';
import { addDays, askedOn, dayOf, daysIn, doneOn, gathered, habitOf, inOrder, judgedBy, lately, midnightAfter, pausedOn, planOn, planText, replanned, runOf, stateOn, weekday, weekOf } from './rules.js';
import { createStore } from './store.js';

const storage = (() => {
  try {
    return localStorage;
  } catch {
    return null;
  }
})();

const store = createStore({ app: 'notch', kinds: ['habit', 'mark', 'pause'], changed: () => render(), storage });

const INKS = [
  ['#ff4b2b', 'Vermilion'],
  ['#ffe01a', 'Lemon'],
  ['#2df0a0', 'Mint'],
  ['#ff6fc4', 'Pink'],
  ['#3fd0ff', 'Sky'],
  ['#ff9b1a', 'Orange'],
  ['#c4ff2e', 'Lime'],
  ['#ffffff', 'White'],
];

const dateText = (day, options = { weekday: 'long', day: 'numeric', month: 'long' }) => new Intl.DateTimeFormat(undefined, { timeZone: 'UTC', ...options }).format(new Date(`${day}T00:00Z`));
const dayWord = (day) => (day === today ? 'Today' : day === addDays(today, -1) ? 'Yesterday' : dateText(day, { weekday: 'long' }));

// ---- what there is ----

let today = dayOf(Date.now());
let day = today; // the day on the screen
let habits = [];
const find = (id) => habits.find((x) => x.id === id);
const shown = () => habits.filter((x) => !x.away);

/** Only this person's own. An app can be shared, and each keeps habits of their own in it. */
function read() {
  const now = dayOf(Date.now());
  // The day on the screen is the one that has begun, unless the person went to another themselves.
  if (now !== today) {
    if (day === today) day = now;
    today = now;
  }
  const own = store.all('habit').filter(store.mine).map(habitOf);
  habits = inOrder(gathered(own, store.all('mark'), store.all('pause'))).map((x) => ({ ...x, run: runOf(x, today) }));
}

// ---- marking ----

const clear = (habit, on) => {
  for (const mark of habit.days.get(on)?.marks ?? []) store.remove('mark', mark.id);
};
/** Makes a day of a habit 'done', 'off' or 'clear', whatever it was. */
function setDay(id, on, to, quiet, amount) {
  const habit = find(id);
  const at = habit.days.get(on);
  if (amount !== undefined) {
    clear(habit, on);
    if (amount > 0) store.create('mark', { habit: id, day: on, ...(amount !== 1 && { n: amount }) });
    return tell(id, on);
  }
  if (to !== 'done') clear(habit, on);
  else for (const mark of at?.marks ?? []) if (mark.off) store.remove('mark', mark.id);
  const need = planOn(habit, on).target - (at?.n ?? 0);
  if (to === 'done' && need > 0) store.create('mark', { habit: id, day: on, ...(need > 1 && { n: need }) });
  if (to === 'off') {
    store.create('mark', { habit: id, day: on, off: true });
    // What was done that day is in the way, and one tap brings it back.
    if (at?.n && !quiet) toast(`${dateText(on)} is a day off, and no longer done.`, 'Undo', () => setDay(id, on, 'done', true, at.n));
  }
  tell(id, on);
}
/** Makes a day off of what is still to do. */
function rest() {
  const on = day;
  const free = shown().filter((x) => askedOn(x, on, today) === 'due' && !doneOn(x, on));
  for (const x of free) setDay(x.id, on, 'off', true);
  toast(`${on === today ? 'Today' : dateText(on)} is a day off for ${plural(free.length, 'habit', 'habits')}. It is no miss.`, 'Undo', () => {
    for (const x of free) setDay(x.id, on, x.days.get(on)?.n ? 'done' : 'clear', true, x.days.get(on)?.n);
  });
}
function less(id) {
  const habit = find(id);
  const last = habit.days.get(day)?.marks.findLast((m) => !m.off);
  if (!last) return;
  if (last.n > 1) store.patch('mark', last.id, { n: last.n - 1 });
  else store.remove('mark', last.id);
  tell(id, day);
}
const pressed = new Map(); // when each stick was last tapped, by habit and day
function mark(id) {
  const habit = find(id);
  const plan = planOn(habit, day);
  if (plan.target > 1) {
    // Several are several taps, and a day off that turns out done is no day off.
    for (const m of habit.days.get(day)?.marks ?? []) if (m.off) store.remove('mark', m.id);
    store.create('mark', { habit: id, day });
    tell(id, day);
  } else {
    // One that is only on or off takes the second tap of a double one as the same tap.
    const now = performance.now();
    if (now - (pressed.get(id + day) ?? -Infinity) < 450) return;
    pressed.set(id + day, now);
    setDay(id, day, doneOn(habit, day) ? 'clear' : 'done');
  }
  navigator.vibrate?.(12);
}
function tell(id, on) {
  const habit = find(id);
  const plan = planOn(habit, on);
  const at = habit.days.get(on);
  const how = doneOn(habit, on) ? 'done' : at?.off ? 'day off' : plan.target > 1 ? `${at?.n ?? 0} of ${plan.target}` : 'not done';
  $('said').textContent = `${habit.name}, ${on === today ? 'today' : dateText(on)}: ${how}. ${runText(habit)}.`;
}

// ---- in words ----

const unitOf = (habit, n) => (habit.run.weekly ? (n === 1 ? 'week' : 'weeks') : n === 1 ? 'day' : 'days');
const runText = (habit) => `Run ${plural(habit.run.now, habit.run.weekly ? 'week' : 'day', habit.run.weekly ? 'weeks' : 'days')}`;

/** The line under a habit's name on a day. */
function lineOf(habit, on) {
  const plan = { ...judgedBy(habit, on, today), target: planOn(habit, on).target };
  const at = habit.days.get(on);
  const parts = [];
  const asked = askedOn(habit, on, today);
  if (plan.target > 1) parts.push(`${at?.n ?? 0} of ${plan.target} ${habit.unit}`.trim());
  if (asked === 'paused') parts.push('Paused');
  else if (asked === 'off') parts.push('Day off');
  else if (plan.times) {
    const { done, times } = weekOf(habit, on, today);
    parts.push(`${done} of ${times} this week`);
  } else if (asked === 'free') parts.push(planText({ ...plan, target: 1 }));
  if (on === today && habit.run.last === addDays(today, -1) && !habit.run.weekly) parts.push('Yesterday was forgiven');
  return parts.join(' · ');
}

// ---- the screens ----

const ICONS = {
  plus: 'M12 4v16M4 12h16',
  minus: 'M4 12h16',
  before: 'M14.5 5 7.5 12l7 7',
  after: 'M9.5 5l7 7-7 7',
  year: 'M3 5h4M10 5h4M17 5h4M3 12h4M10 12h4M17 12h4M3 19h4M10 19h4M17 19h4',
  edit: 'M4 20h4L19 9l-4-4L4 16z',
  pause: 'M8 4v16M16 4v16',
  play: 'M7 4l12 8-12 8z',
  type: 'M10 4 7 20M17 4l-3 16M4 9h17M3 15h17',
  rest: 'M4 18h16M7 18V9h10v9M9 5h6',
  save: 'M12 3v12M6 10l6 6 6-6M4 21h16',
};
const icon = (name) => h('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, h('path', { d: ICONS[name] }));
const button = (label, picture, act, id, more = {}) => h('button', { type: 'button', 'data-do': act, 'data-id': id, key: act + (id ?? ''), ...more }, picture && icon(picture), h('span', {}, label));
const link = (label, picture, href, more = {}) => h('a', { class: 'button', href, key: href, ...more }, icon(picture), h('span', {}, label));
const inked = (habit) => ({ '--ink': INKS[habit.ink][0] });

const place = () => {
  const [, view, id] = /^#(h|y)(?:\/(.+))?$/.exec(location.hash) ?? [];
  const habit = id && find(decodeURIComponent(id));
  if (view === 'h' && habit) return { view, habit };
  return { view: view === 'y' ? 'year' : 'day' };
};
const heading = (title) => [h('h1', { key: 'title' }, title), h('p', { id: 'sync', key: 'sync' }, standing(store))];

/** The edge of a stick: a cut for each of the last days that was kept, the day on the screen last. */
const EDGE = 14;
function edge(habit) {
  return h(
    'span',
    { class: 'edge', 'aria-hidden': 'true' },
    Array.from({ length: EDGE }, (_, i) => addDays(day, i - EDGE + 1)).map((d) => h('i', { class: stateOn(habit, habit.run.states, d) })),
  );
}
function stick(habit) {
  const plan = planOn(habit, day);
  const done = doneOn(habit, day);
  const n = habit.days.get(day)?.n ?? 0;
  const line = lineOf(habit, day);
  const many = plan.target > 1;
  const asked = askedOn(habit, day, today);
  return h(
    'li',
    { key: habit.id, class: `stick${done ? ' done' : ''}${asked === 'due' || asked === 'before' ? '' : ' quiet'}`, vars: { ...inked(habit), '--part': many ? Math.min(1, n / plan.target) : 0 } },
    edge(habit),
    h(
      'button',
      { type: 'button', class: 'mark', 'data-do': 'mark', 'data-id': habit.id, key: 'mark', 'aria-pressed': many ? null : String(done) },
      h('span', { class: 'box', 'aria-hidden': 'true' }, done ? h('svg', { viewBox: '0 0 24 24', class: 'icon' }, h('path', { d: 'M4 13l5 6L20 5' })) : many ? icon('plus') : null),
      h('span', { class: 'words' }, many && h('span', { class: 'hide' }, 'Add one to '), h('strong', {}, habit.name), ' ', line ? h('small', {}, line) : null),
    ),
    many && n > 0 && h('button', { type: 'button', class: 'less', 'data-do': 'less', 'data-id': habit.id, key: 'less', 'aria-label': `Take one off ${habit.name}` }, icon('minus')),
    h('a', { class: 'run', href: `#h/${habit.id}`, key: 'run' }, h('span', { class: 'hide' }, `${habit.name}, run of `), h('b', {}, String(habit.run.now)), ' ', h('small', {}, unitOf(habit, habit.run.now))),
  );
}

/** The page's own first words, shown while there is nothing. */
const EMPTY = $('empty');
EMPTY.hidden = false;
EMPTY.remove();
/** What its buttons begin with, in their order. */
const STARTERS = [
  ['Read', { how: 'all', ink: 0 }],
  ['Exercise', { how: 'times', times: 3, ink: 1 }],
  ['Water', { how: 'all', target: 8, unit: 'glasses', ink: 2 }],
  ['Call home', { how: 'days', days: [7], ink: 3 }],
];
function dayView() {
  document.title = 'Notch';
  const all = shown();
  draw($('top'), heading('Notch'), h('p', { id: 'date', key: 'date', 'aria-live': 'polite' }, h('b', {}, dayWord(day)), ` ${dateText(day, { day: 'numeric', month: 'long' })}`));
  // What a day asks for comes first. A mark moves nothing: what is under the thumb stays there.
  const asked = (x) => ['due', 'before'].includes(askedOn(x, day, today)) || (doneOn(x, day) && !pausedOn(x, day) && judgedBy(x, day, today).times);
  const first = all.filter(asked);
  const rest = all.filter((x) => !asked(x));
  const left = first.filter((x) => !doneOn(x, day)).length;
  draw(
    $('main'),
    !all.length &&
      (store.ready()
        ? EMPTY.cloneNode(true)
        : h('p', { class: 'wait', key: 'wait' }, 'Opening your habits')),
    all.length > 0 && h('p', { id: 'left', key: 'left' }, !first.length ? 'Nothing is due.' : left ? `${left} of ${first.length} left to do` : first.length === 1 ? 'Done.' : `All ${first.length} done.`),
    h('ul', { key: 'first', class: 'sticks' }, first.map(stick)),
    rest.length > 0 && h('h2', { key: 'rest-title', class: 'rest' }, day === today ? 'Not due today' : 'Not due that day'),
    rest.length > 0 && h('ul', { key: 'rest', class: 'sticks' }, rest.map(stick)),
    left > 0 && button(day === today ? 'Take today off' : 'Make it a day off', 'rest', 'rest', undefined, { class: 'quietly' }),
  );
  draw(
    $('bar'),
    h('div', { class: 'dates', key: 'dates' },
      h('button', { type: 'button', 'data-do': 'day', 'data-id': '-1', key: 'before', 'aria-label': `Go to ${dateText(addDays(day, -1))}` }, icon('before')),
      h('button', { type: 'button', 'data-do': 'today', key: 'today', 'aria-disabled': day === today ? 'true' : null }, h('span', {}, day === today ? 'Today' : 'To today')),
      h('button', { type: 'button', 'data-do': 'day', 'data-id': '1', key: 'after', 'aria-label': 'Go to the next day', disabled: day === today }, icon('after'))),
    link('Year', 'year', '#y'),
    button('New', 'plus', 'new', undefined, { class: 'strong', 'aria-label': 'New habit' }),
  );
  handroll.badge.set(all.filter((x) => askedOn(x, today, today) === 'due' && !doneOn(x, today)).length);
}

let month = today.slice(0, 7);
let year = Number(today.slice(0, 4));
let brush = 'done'; // what a tap in the month makes of a day

/** A year as twelve rows of days: each state is one path, so a wall of years stays light. */
function yearGrid(habit) {
  const [w, gap] = [9, 1.5];
  const paths = {};
  let kept = 0;
  let missed = 0;
  for (let m = 0; m < 12; m++) {
    const of = `${year}-${String(m + 1).padStart(2, '0')}`;
    for (let d = 1; d <= daysIn(of); d++) {
      const on = `${of}-${String(d).padStart(2, '0')}`;
      const state = on > today ? 'ahead' : stateOn(habit, habit.run.states, on);
      if (state === 'kept') kept++;
      if (state === 'missed') missed++;
      const [x, y] = [(d - 1) * (w + gap), m * (w + gap + 2)];
      const small = state === 'kept' || state === 'part' || state === 'forgiven' ? 0 : 2;
      paths[state] = `${paths[state] ?? ''}M${x + small} ${y + small}h${w - 2 * small}v${w - 2 * small}h${2 * small - w}z`;
      if (on === today) paths.now = `M${x - 1} ${y - 1}h${w + 2}v${w + 2}h${-w - 2}z`;
    }
  }
  const words = `${year}: done on ${plural(kept, 'day', 'days')}${missed ? `, ${plural(missed, 'miss', 'misses')}` : ''}`;
  const names = [1, 4, 7, 10].map((m) => h('span', {}, dateText(`2026-${String(m).padStart(2, '0')}-01`, { month: 'short' })));
  const grid = h('svg', { viewBox: `-1 -2 ${31 * (w + gap) + 1} ${12 * (w + gap + 2) + 1}`, role: 'img', 'aria-label': words }, Object.entries(paths).map(([state, d]) => h('path', { class: state, d, key: state })));
  return { kept, words, grid: h('div', { class: 'calendar' }, h('div', { class: 'months', 'aria-hidden': 'true' }, names), grid) };
}
const stepper = (label, act, before, after, key) =>
  h('div', { class: 'step', key },
    h('button', { type: 'button', 'data-do': act, 'data-id': '-1', key: 'before', 'aria-label': before }, icon('before')),
    h('h2', { 'aria-live': 'polite' }, label),
    h('button', { type: 'button', 'data-do': act, 'data-id': '1', key: 'after', 'aria-label': after.label, disabled: after.disabled }, icon('after')));
const yearStep = () => stepper(String(year), 'year', 'The year before', { label: 'The year after', disabled: year >= Number(today.slice(0, 4)) }, 'year-step');

const STATES = { kept: 'done', missed: 'missed', forgiven: 'missed, forgiven', off: 'day off', paused: 'paused', part: 'begun', open: 'to do', free: 'not due', before: 'before it began' };
function monthGrid(habit) {
  const first = `${month}-01`;
  const letters = Array.from({ length: 7 }, (_, i) => dateText(addDays('2026-01-05', i), { weekday: 'narrow' }));
  return h('div', { class: 'month', key: 'month' },
    letters.map((l, i) => h('span', { class: 'letter', 'aria-hidden': 'true', key: `l${i}` }, l)),
    Array.from({ length: daysIn(month) }, (_, i) => addDays(first, i)).map((d, i) => {
      const state = d > today ? 'ahead' : stateOn(habit, habit.run.states, d);
      return h('button', { type: 'button', key: d, 'data-do': 'set', 'data-id': d, class: `${state}${d === today ? ' now' : ''}`, disabled: d > today, vars: i ? {} : { 'grid-column-start': weekday(d) }, 'aria-label': `${dateText(d)}${STATES[state] ? `, ${STATES[state]}` : ''}` }, h('span', {}, String(i + 1)));
    }));
}

function habitView(habit) {
  document.title = `${habit.name} · Notch`;
  const plan = planOn(habit, today);
  const { run } = habit;
  const share = lately(habit, today);
  const paused = habit.pauses.find((p) => p.from <= today && !p.to) ?? habit.pauses.find((p) => p.from <= today && p.to >= today);
  const { grid, words } = yearGrid(habit);
  const total = [...habit.days.keys()].filter((d) => doneOn(habit, d)).length;
  const missWord = run.weekly ? `the week to ${run.last && dateText(run.last, { day: 'numeric', month: 'long' })}` : run.last === addDays(today, -1) ? 'yesterday' : run.last && dateText(run.last);
  const rule = habit.strict
    ? `Strict: one missed ${run.weekly ? 'week' : 'day'} ends the run.`
    : run.last
      ? `You missed ${missWord}, and it is forgiven. After another in the next ${run.left === 1 ? '' : `${run.left} `}${run.weekly ? (run.left === 1 ? 'week' : 'weeks') : run.left === 1 ? 'due day' : 'due days'}, the run starts again from there.`
      : `One missed ${run.weekly ? 'week' : 'day'} is forgiven. After a second within seven${run.weekly ? '' : ' due days'}, the run starts again from the first.`;
  draw($('top'), link('Day', 'before', '#', { 'aria-label': 'Back to the day' }), heading(habit.name), button('Edit', 'edit', 'edit', habit.id, { 'aria-label': `Edit ${habit.name}` }));
  draw(
    $('main'),
    h('section', { class: 'big', key: 'big' },
      h('p', { class: 'number' }, h('b', {}, String(run.now)), h('span', {}, `${unitOf(habit, run.now)} in a run`)),
      h('p', {}, [planText(plan, habit.unit), run.forgiven ? `${plural(run.forgiven, 'miss', 'misses')} forgiven in this run` : null].filter(Boolean).join('. ')),
      h('p', {}, rule)),
    h('dl', { key: 'sums' },
      h('div', {}, h('dt', {}, 'Longest run'), h('dd', {}, `${run.best} ${unitOf(habit, run.best)}`)),
      h('div', {}, h('dt', {}, run.weekly ? 'Last 12 weeks' : 'Last 30 days'), h('dd', {}, share.due ? `${share.kept} of ${share.due} kept` : 'None due yet')),
      h('div', {}, h('dt', {}, 'Done in all'), h('dd', {}, plural(total, 'day', 'days')))),
    paused && h('p', { class: 'resting', key: 'paused' }, `Paused since ${dateText(paused.from, { day: 'numeric', month: 'long' })}. Its run waits.`),
    h('section', { key: 'month-box' },
      stepper(dateText(`${month}-01`, { month: 'long', year: 'numeric' }), 'month', 'The month before', { label: 'The month after', disabled: month >= today.slice(0, 7) }, 'month-step'),
      h('div', { class: 'choice two', role: 'group', 'aria-label': 'What a tap on a day does', key: 'brush' }, [['done', 'Tap marks done'], ['off', 'Tap marks day off']].map(([id, label]) => h('button', { type: 'button', 'data-do': 'brush', 'data-id': id, key: id, 'aria-pressed': String(brush === id) }, label))),
      monthGrid(habit)),
    h('section', { key: 'year-box' }, yearStep(), grid, h('p', { class: 'hint', 'aria-hidden': 'true' }, words)),
    h('ul', { class: 'legend', key: 'legend' }, [['kept', 'Done'], ['forgiven', 'Forgiven'], ['missed', 'Missed'], ['off', 'Day off or paused'], ['free', 'Not due']].map(([state, label]) => h('li', { key: state }, h('i', { class: state }), label))),
  );
  const count = plan.target > 1 && button('Type a number', 'type', 'type', habit.id);
  if (habit.away) draw($('bar'), button('Bring back', 'play', 'bring-back', habit.id, { class: 'strong' }), link('Year', 'before', '#y'));
  else draw($('bar'), count, paused ? button('Resume', 'play', 'resume', habit.id, { class: 'strong' }) : button('Pause it', 'pause', 'pause', habit.id), link('Day', 'before', '#'));
}

function yearView() {
  document.title = `${year} · Notch`;
  draw($('top'), link('Day', 'before', '#', { 'aria-label': 'Back to the day' }), heading('Your year'));
  const away = habits.filter((x) => x.away);
  draw(
    $('main'),
    yearStep(),
    !shown().length && h('p', { class: 'wait', key: 'none' }, 'No habits yet. Each one gets a year here.'),
    shown().map((habit) => {
      const { grid, kept } = yearGrid(habit);
      return h('section', { class: 'wall', key: habit.id, vars: inked(habit) }, h('h3', {}, h('a', { href: `#h/${habit.id}` }, habit.name), h('b', {}, plural(kept, 'day', 'days'))), grid);
    }),
    away.length > 0 && h('section', { class: 'away', key: 'away' }, h('h3', {}, 'Put away'), h('ul', {}, away.map((x) => h('li', { key: x.id }, h('a', { href: `#h/${x.id}` }, x.name), h('button', { type: 'button', 'data-do': 'bring-back', 'data-id': x.id, key: 'back' }, 'Bring back'), h('button', { type: 'button', 'data-do': 'delete', 'data-id': x.id, key: 'delete' }, 'Delete'))))),
  );
  draw($('bar'), link('Day', 'before', '#', { class: 'button strong' }), habits.length > 0 && button('Save as a spreadsheet', 'save', 'export'));
}

let wasView = '';
let editing = null; // the habit whose sheet is open
function render() {
  read();
  const { view, habit } = place();
  document.body.className = view + (view === 'day' && day !== today ? ' past' : '');
  document.documentElement.style.setProperty('--ink', habit ? INKS[habit.ink][0] : INKS[0][0]);
  if (view === 'day') dayView();
  else if (view === 'h') habitView(habit);
  else yearView();
  draw($('notices'), notices(store, named, (op) => (op.kind === 'habit' ? op.do === 'create' : Boolean(find(op.data?.habit)))));
  const nth = shown().findIndex((x) => x.id === editing);
  $('habit-place').textContent = nth < 0 ? '' : `Place ${nth + 1} of ${shown().length} in the list`;
  const at = view + (habit?.id ?? '');
  if (at !== wasView) {
    wasView = at;
    scrollTo(0, 0);
  }
}
function named(op) {
  if (op.kind === 'habit') return `${op.do === 'remove' ? 'deleting' : 'the habit'} ${habitOf({ created: 0, data: { ...store.get('habit', op.id)?.data, ...op.data, ...op.fields } }).name}`;
  const data = op.data ?? op.seen ?? store.get(op.kind, op.id)?.data ?? {};
  const name = find(data.habit)?.name ?? 'a habit';
  if (op.kind === 'pause') return `the pause of ${name}`;
  return `${op.do === 'remove' ? 'taking back ' : ''}${name}${data.day ? ` on ${dateText(data.day)}` : ''}`;
}

// ---- the sheet of a habit ----

setUpSheets();
const choice = (type, name, value, label, long) => h('label', {}, h('input', { type, name, value, 'aria-label': long }), h('span', { 'aria-hidden': long ? 'true' : null }, label));
$('inks').replaceChildren(...INKS.map(([ink, name], i) => h('label', { vars: { '--ink': ink } }, h('input', { type: 'radio', name: 'ink', value: i, 'aria-label': name }))));
$('days').replaceChildren(...[1, 2, 3, 4, 5, 6, 7].map((d) => choice('checkbox', 'day', d, dateText(addDays('2026-01-04', d), { weekday: 'narrow' }), dateText(addDays('2026-01-04', d), { weekday: 'long' }))));
$('times').replaceChildren(...[1, 2, 3, 4, 5, 6].map((n) => choice('radio', 'times', n, String(n))));

const form = $('habit-form');
const field = (name) => form.elements[name];
function showHow() {
  const how = field('how').value;
  $('days').hidden = how !== 'days';
  $('times').hidden = how !== 'times';
  const plan = editing && planOn(find(editing), today);
  $('how-hint').textContent = [
    how === 'times' ? 'Any days you like, from Monday to Sunday. The run counts weeks, and a change holds for all of this one.' : '',
    plan && Boolean(plan.times) !== (how === 'times') ? `All you have marked is counted again, in ${how === 'times' ? 'weeks' : 'days'}.` : '',
  ].join(' ');
  $('forgive-hint').textContent = field('forgive').checked ? 'A miss adds nothing, but the run goes on. After a second within seven, it starts again from the first.' : 'One miss ends the run.';
}
form.addEventListener('change', showHow);

let was = {}; // the answers as the sheet opened with them: only what was changed there is saved
const answers = () => {
  const how = field('how').value;
  return {
    name: field('name').value.trim(),
    ink: Number(field('ink').value),
    unit: field('unit').value.trim() || null,
    strict: field('forgive').checked ? null : true,
    plan: { ...(how === 'times' ? { times: Number(field('times').value) } : { days: how === 'all' ? [1, 2, 3, 4, 5, 6, 7] : [...form.querySelectorAll('[name="day"]:checked')].map((el) => Number(el.value)) }), target: field('target').value.trim() },
  };
};
function edit(id, from = {}) {
  editing = id ?? null;
  const habit = id ? find(id) : null;
  form.reset();
  fail(form, '');
  $('habit-title').textContent = habit ? 'Edit habit' : 'New habit';
  $('habit-more').hidden = !habit;
  const plan = habit ? planOn(habit, today) : null;
  const all = plan ? !plan.times && plan.days.length === 7 : from.how === 'all' || !from.how;
  field('name').value = habit ? store.get('habit', id).data.name : (from.name ?? '');
  const used = shown().map((x) => x.ink);
  const free = INKS.findIndex((_, i) => !used.includes(i));
  field('ink').value = habit?.ink ?? from.ink ?? (free < 0 ? used.length % INKS.length : free);
  field('how').value = plan ? (all ? 'all' : plan.times ? 'times' : 'days') : (from.how ?? 'all');
  field('times').value = plan?.times === 7 ? 6 : (plan?.times ?? from.times ?? 3);
  if (plan?.times === 7) field('how').value = 'all';
  for (const el of form.querySelectorAll('[name="day"]')) el.checked = (plan?.days.length ? plan.days : (from.days ?? [1, 2, 3, 4, 5])).includes(Number(el.value));
  const target = plan?.target ?? from.target ?? 1;
  field('target').value = target > 1 ? target : '';
  field('unit').value = habit?.unit ?? from.unit ?? '';
  field('forgive').checked = !habit?.strict;
  showHow();
  was = answers();
  openSheet($('habit'));
  if (!habit && !from.name) field('name').focus();
}
form.addEventListener('submit', (e) => {
  e.preventDefault();
  const said = answers();
  if (!said.name) return fail(form, 'Name the habit, like Read ten pages.', field('name'));
  if (said.plan.days?.length === 0) return fail(form, 'Choose at least one day.', form.querySelector('[name="day"]'));
  const target = said.plan.target === '' ? 1 : Number(said.plan.target);
  if (!Number.isInteger(target) || target < 1 || target > 999) return fail(form, 'Enter how many a day as a whole number from 1 to 999, like 8.', field('target'));
  const plan = { ...said.plan, target };
  if (editing) {
    const { plan: before, ...rest } = was;
    const fields = Object.fromEntries(Object.entries(rest).filter(([name, value]) => said[name] !== value).map(([name]) => [name, said[name]]));
    const plans = JSON.stringify(before) !== JSON.stringify(said.plan) && replanned(find(editing), plan, today);
    if (plans) fields.plans = plans;
    if (Object.keys(fields).length) store.patch('habit', editing, fields);
  } else {
    const { name, ink, unit, strict } = said;
    store.create('habit', { name, ink, unit, strict, plans: [plan], since: today, order: Math.max(0, ...habits.map((x) => x.order)) + 1 });
  }
  closeSheet($('habit'));
});

/** The whole of a day's count at once, for one that is too many taps. */
function type(id) {
  const amount = $('amount-form');
  const habit = find(id);
  amount.reset();
  fail(amount, '');
  amount.dataset.id = id;
  $('amount-title').textContent = habit.name;
  $('amount-what').textContent = `${[habit.unit, day === today ? 'today' : `on ${dateText(day)}`].filter(Boolean).join(' ').replace(/^./, (c) => c.toUpperCase())}, in all`;
  amount.elements.n.value = habit.days.get(day)?.n || '';
  openSheet($('amount'));
  amount.elements.n.focus();
}
$('amount-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const amount = e.target;
  const n = Number(amount.elements.n.value.trim().replace(',', '.'));
  if (!(n >= 0 && n <= 99_999)) return fail(amount, 'Enter how many in all, like 30, or 0 for none.', amount.elements.n);
  setDay(amount.dataset.id, day, 'done', true, n);
  closeSheet($('amount'));
});

// ---- what a tap does ----

const failedOp = (id) => store.failed().find((op) => op.op === id);
const here = () => place().habit;
const actions = {
  mark,
  less,
  rest,
  type,
  day(by) {
    const to = addDays(day, Number(by));
    if (to <= today) day = to;
    render();
  },
  today() {
    day = today;
    render();
  },
  new: () => edit(),
  starter(i) {
    const [name, from] = STARTERS[i];
    edit(null, { name, ...from });
  },
  edit: (id) => edit(id),
  brush(id) {
    brush = id;
    render();
  },
  set(on) {
    const habit = here();
    const now = stateOn(habit, habit.run.states, on);
    if (brush === 'off') setDay(habit.id, on, habit.days.get(on)?.off && now !== 'kept' ? 'clear' : 'off');
    else setDay(habit.id, on, now === 'kept' ? 'clear' : 'done');
  },
  month(by) {
    const at = Number(month.slice(0, 4)) * 12 + Number(month.slice(5)) - 1 + Number(by);
    month = `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, '0')}`;
    render();
  },
  year(by) {
    year += Number(by);
    render();
  },
  pause(id) {
    const made = store.create('pause', { habit: id, from: today });
    toast('Paused from today. Its run waits for you.', 'Undo', () => store.remove('pause', made));
  },
  resume(id) {
    for (const p of find(id).pauses.filter((x) => x.from <= today && (!x.to || x.to >= today))) {
      // Today asks for it again. A pause that began today never was.
      if (p.from === today) store.remove('pause', p.id);
      else store.patch('pause', p.id, { to: addDays(today, -1) });
    }
    toast('Resumed. It is asked for again from today.');
  },
  move(by) {
    const all = shown();
    const i = all.findIndex((x) => x.id === editing);
    const other = all[i + Number(by)];
    if (!other) return;
    // Only the one that moves is written: it goes half way to the next but one.
    const beyond = all[i + 2 * Number(by)];
    store.patch('habit', editing, { order: beyond ? (other.order + beyond.order) / 2 : other.order + Number(by) });
    $('said').textContent = `${all[i].name} is now ${Number(by) < 0 ? 'above' : 'below'} ${other.name}`;
  },
  'put-away'() {
    const id = editing;
    closeSheet($('habit'));
    store.patch('habit', id, { away: true });
    location.hash = '#';
    toast(`${find(id).name} is put away, with its history. It is under Year.`, 'Undo', () => store.patch('habit', id, { away: null }));
  },
  'bring-back': (id) => store.patch('habit', id, { away: null }),
  delete(id = editing) {
    closeSheet($('habit'));
    ask(`Delete ${find(id).name}?`, 'It goes from this app with its history, and cannot be brought back here.', 'Delete habit', () => {
      store.remove('habit', id);
      if (here()?.id === id || !here()) location.hash = '#';
    });
  },
  export() {
    const cell = (v) => {
      const text = /^[=+\-@\t]/.test(v) ? `'${v}` : String(v); // a spreadsheet runs a cell that begins so as a formula
      return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    };
    const rows = habits.flatMap((x) => [...x.days.keys()].sort().map((d) => [x.name, d, String(x.days.get(d).n), doneOn(x, d) ? 'yes' : '', x.days.get(d).off ? 'yes' : ''].map(cell).join(',')));
    const file = new Blob(['\uFEFF', ['Habit,Day,Count,Done,Day off', ...rows].join('\r\n')], { type: 'text/csv' });
    const a = h('a', { href: URL.createObjectURL(file), download: `notch-${today}.csv` });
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

// ---- the day, the other windows, and the app put away and taken out ----

let midnight;
/** An app left open goes on to the new day by itself. */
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
  month = today.slice(0, 7);
  year = Number(today.slice(0, 4));
  brush = 'done';
  render();
});
let hidden = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    hidden = Date.now();
    return store.flush();
  }
  // Taken out again after a while, the app is on today, so that a tap is not put on a day looked at before.
  if (Date.now() - hidden > 300_000 && day !== today) {
    day = today;
    render();
  }
});
addEventListener('storage', (e) => store.heard(e.key));
addEventListener('online', start);
addEventListener('pagehide', () => store.flush());
handroll.on('change', start);
handroll.on('auth-required', () => store.identify());
start();
