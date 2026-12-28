import { handroll } from '/_handroll/client.js';
import { lineChart, spark, weekBars } from './chart.js';
import { asFile, packed, readLog } from './files.js';
import { howFile } from './exercises.js';
import font from './font.js';
import * as T from './lift.js';
import * as L from './log.js';
import { button, closeSheet, draw, drawSheet, h, icon, openSheet, say } from './page.js';
import { ownExercise, pickExercise } from './pick.js';
import * as R from './rules.js';

new FontFace('Big Shoulders', Uint8Array.from(atob(font), (c) => c.charCodeAt(0)), { weight: '900' })
  .load()
  .then((face) => document.fonts.add(face))
  .catch(() => {});

const $ = (id) => document.getElementById(id);
const { workout, past, running, flagsOf, settings, plural, number, day, ago, time, store } = L;

let signedOut = false;
let failed = false;
let picked = null; // the day read off a chart
let measure = 0; // which of an exercise's charts
let months = 2; // of history on the screen
const reset = () => ([picked, measure] = [null, 0]);

// ---- home ----

/** Three to start from, until there is a routine. Ids are of the list of exercises. */
const STARTERS = [
  ['Full body', ['Barbell_Squat', 3, 5], ['Barbell_Bench_Press_-_Medium_Grip', 3, 5], ['Bent_Over_Barbell_Row', 3, 8], ['Standing_Military_Press', 3, 8], ['Plank', 3, 45]],
  ['Upper', ['Barbell_Bench_Press_-_Medium_Grip', 3, 8], ['Wide-Grip_Lat_Pulldown', 3, 10], ['Dumbbell_Shoulder_Press', 3, 10], ['Seated_Cable_Rows', 3, 10], ['Dumbbell_Bicep_Curl', 3, 12], ['Triceps_Pushdown', 3, 12]],
  ['Lower', ['Barbell_Squat', 3, 6], ['Romanian_Deadlift', 3, 8], ['Leg_Press', 3, 10], ['Lying_Leg_Curls', 3, 12], ['Standing_Calf_Raises', 3, 15]],
].map(([name, ...list]) => ({
  name,
  exercises: list.map(([id, sets, n], i) => {
    const e = L.exercise(id);
    return { key: `s${i}`, exercise: id, name: e.name, tracks: e.tracks, sets: Array.from({ length: sets }, (_, k) => ({ key: `s${i}${k}`, [e.tracks === 'time' ? 'seconds' : 'reps']: n })) };
  }),
}));

const open = (key) => (location.hash = L.to('lift', key));
/** Starts a workout, once what goes on already is seen to. */
function begin(plan) {
  const [now] = running();
  if (!now) return open(L.start(plan));
  openSheet(() => [
    `${now.data.name} is still going`,
    h('p', { class: 'hint' }, `It began ${L.onDay(now.data.start)} at ${time(now.data.start)}.`),
    button('Go on with it', () => (closeSheet(), open(now.key)), 'go big'),
    button('Finish it and start the new one', () => {
      closeSheet();
      const some = now.data.exercises.some((e) => R.doneSets(e).length);
      const undo = some ? L.change(now.key, (d) => R.finished(d, R.lastTick(d))) : L.removeWorkout(now.key);
      open(L.start(plan));
      say(some ? `${now.data.name} is in your history.` : `${now.data.name} had nothing ticked, so it is not kept.`, undo);
    }),
  ]);
}

const names = (list) => {
  const all = [...new Set(list.map((e) => e.name))];
  return all.length > 4 ? `${all.slice(0, 4).join(', ')} and ${all.length - 4} more` : all.join(', ');
};

function goingOn(w, now) {
  const all = w.data.exercises.flatMap((e) => e.sets);
  const last = R.lastTick(w.data);
  const stale = now - last > 3 * 3_600_000;
  const rest = R.restAt(w.data, now);
  return h(
    'section',
    { class: 'slab going', 'data-key': w.key },
    h('p', { class: 'kicker' }, stale ? `Still open from ${L.onDay(w.data.start)}, ${time(w.data.start)}` : 'Going on now'),
    h('h2', {}, w.data.name),
    h('p', {}, `${all.filter((s) => s.done).length} of ${plural(all.length, 'set')} ticked`, !stale && [' · ', h('span', { 'data-clock': 'going' }, R.clock((now - w.data.start) / 1000))], !stale && rest && !(rest.over >= 600) && [' · rest ', h('span', { 'data-clock': 'rest-line' }, T.restWords(rest))]),
    h('a', { href: L.to('lift', w.key), class: 'button go big' }, 'Go on'),
    stale && all.some((s) => s.done) && button(`Finish it at its last set, ${time(last)}`, () => (L.change(w.key, (d) => R.finished(d, last)), say(`${w.data.name} is in your history.`))),
    stale && button('Throw it away', () => T.discard(w.key), 'plain'),
  );
}

function routineCard(r, now, starter) {
  const done = r.id && L.routineDone(r.id);
  const sets = r.data.exercises.reduce((n, e) => n + e.sets.length, 0);
  const start = () => {
    if (!starter) return begin({ name: r.data.name, routine: r.id, exercises: r.data.exercises });
    // It becomes a routine of the person's own, to change as they like.
    begin({ name: r.data.name, routine: store.create('routine', r.data), exercises: r.data.exercises });
  };
  return h(
    'section',
    { class: 'slab routine', 'data-key': r.id ?? r.data.name },
    h('div', {}, h('h3', {}, r.data.name), h('p', {}, names(r.data.exercises) || 'No exercises yet'), h('small', {}, [plural(sets, 'set'), starter ? 'to start from' : done ? `done ${ago(done)}` : 'not done yet'].join(' · '))),
    h('div', { class: 'do' }, button([icon('play'), 'Start'], start, 'go', { 'aria-label': `Start ${r.data.name}` }), !starter && h('a', { href: L.to('routine', r.id), class: 'button', 'aria-label': `Edit ${r.data.name}` }, 'Edit')),
  );
}

function week(now) {
  const from = R.weekStart(now, L.FIRST);
  const days = Array.from({ length: 7 }, (_, i) => R.addDays(from, i));
  const today = R.dayStart(now);
  const done = days.map((d) => past().filter((w) => R.dayStart(w.data.start) === d).length);
  const n = done.reduce((a, b) => a + b, 0);
  return h(
    'section',
    { class: 'week' },
    h('p', {}, h('b', {}, String(n)), ` ${n === 1 ? 'workout' : 'workouts'} this week`),
    h(
      'ol',
      { 'aria-hidden': 'true' },
      days.map((d, i) => h('li', { class: [done[i] && 'did', d === today && 'today'].filter(Boolean).join(' ') }, new Intl.DateTimeFormat(undefined, { weekday: 'narrow' }).format(d))),
    ),
  );
}

function homeScreen(now) {
  const own = L.routines()
    .map((r) => ({ ...r, done: L.routineDone(r.id) ?? 0 }))
    .sort((a, b) => a.done - b.done || (a.data.name < b.data.name ? -1 : 1));
  const spare = STARTERS.filter((s) => !own.some((r) => r.data.name === s.name));
  const [last] = past();
  const reading = !store.loaded() && !store.known();
  return {
    head: [h('div', { class: 'title' }, h('h1', { class: 'mark' }, 'Iron')), sync()],
    main: [
      running().map((w) => goingOn(w, now)),
      week(now),
      reading && !failed ? h('p', { class: 'hint', 'data-key': 'reading' }, 'Reading your log.') : [
        reading && readAgain(),
        h('div', { class: 'line' }, h('h2', {}, own.length ? 'Routines' : 'Start with one of these'), button([icon('plus'), 'New'], () => editRoutine(null), '', { 'aria-label': 'New routine' })),
        !last && h('p', { class: 'hint', id: 'empty', 'data-key': 'empty' }, 'From the second time you do an exercise, what you lifted last time is beside each set.'),
        last && !last.data.routine && h('a', { href: L.to('workout', last.key), class: 'slab entry', 'data-key': 'last' }, h('span', { class: 'what' }, h('b', {}, `Again: ${last.data.name}`), h('small', {}, `${names(last.data.exercises)}, ${ago(last.data.start)}`)), icon('play')),
        own.length > 1 && h('p', { class: 'hint' }, 'The one you did longest ago is first.'),
        own.map((r) => routineCard(r, now)),
        own.length > 0 && own.length < 3 && spare.length > 0 && h('div', { class: 'line' }, h('h2', {}, 'More to start from')),
        own.length < 3 && spare.map((data) => routineCard({ data }, now, true)),
        !past().length && h('a', { href: '#/setup/files', class: 'button wide outline' }, 'Bring in your history from another app'),
      ],
    ],
    foot: button('Start an empty workout', () => begin(), 'solid big', { 'data-key': 'empty' }),
  };
}
const readAgain = () => h('div', { class: 'blank' }, h('h2', {}, 'Your log did not load'), h('p', {}, 'There is no connection, and this phone has no copy yet. You can start a workout all the same.'), button('Try again', load));

/** What waits for a connection. Nothing is said of a change that is on its way. */
function sync() {
  const n = store.stuck() ? store.unsent() : 0;
  return h('p', { class: 'sync', role: 'status' }, n ? `${plural(n, 'change')} not sent yet` : '');
}

// ---- a routine ----

function editRoutine(id) {
  if (id) return (location.hash = L.to('routine', id));
  location.hash = L.to('routine', store.create('routine', { name: 'New routine', exercises: [] }));
}

function routineScreen(id) {
  const r = store.get(id);
  if (!r) return missing('This routine is gone.', '#/');
  const edit = (fn) => store.edit(id, (d) => (fn(d), d));
  const at = (key) => (d) => d.exercises.find((e) => e.key === key);
  const menu = (key) =>
    openSheet(() => {
      const list = store.get(id).exercises;
      const i = list.findIndex((e) => e.key === key);
      if (i < 0) return (closeSheet(), ['']);
      const e = list[i];
      const move = (by) => () => edit((d) => d.exercises.splice(i + by, 0, ...d.exercises.splice(i, 1)));
      const below = list[i + 1];
      const together = below && e.pair && e.pair === below.pair;
      return [
        e.name,
        h('div', { class: 'two' }, button('Move up', move(-1), '', { disabled: !i }), button('Move down', move(1), '', { disabled: !below })),
        below && button(together ? `End the superset with ${below.name}` : `Superset with ${below.name}`, () => (closeSheet(), edit((d) => R.pairUp(d.exercises, i)))),
        h('h3', {}, 'Rest after a set'),
        h('div', { class: 'choices' }, T.RESTS.map((s) => button(T.restName(s), () => edit((d) => (at(key)(d).rest = s)), '', { 'aria-pressed': String(s === L.restFor(e)) }))),
        button('Take it out', () => (closeSheet(), say(`${e.name} taken out.`, edit((d) => (d.exercises = d.exercises.filter((x) => x.key !== key))))), 'danger'),
      ];
    });
  const row = (e) => {
    const n = e.sets.filter(R.works).length;
    const field = e.tracks === 'time' ? 'seconds' : e.tracks === 'distance' ? null : 'reps';
    const goal = field && e.sets.find(R.works)?.[field];
    const setAll = (value) => edit((d) => at(e.key)(d).sets.forEach((s) => R.works(s) && (value > 0 ? (s[field] = value) : delete s[field])));
    return h(
      'section',
      { class: `slab plan ${e.pair ? 'pair' : ''}`, 'data-key': e.key },
      h('header', {}, h('div', {}, e.pair && h('small', { class: 'turn' }, 'Superset'), h('h3', {}, e.name)), h('button', { type: 'button', class: 'square', 'aria-label': `More for ${e.name}`, onclick: () => menu(e.key) }, icon('more'))),
      h(
        'div',
        { class: 'counts' },
        h('div', { role: 'group', 'aria-label': 'Sets' }, button(icon('minus'), () => edit((d) => at(e.key)(d).sets.pop()), '', { 'aria-label': 'One set less', disabled: n < 2 }), h('p', {}, h('b', {}, String(n)), n === 1 ? ' set' : ' sets'), button(icon('plus'), () => edit((d) => at(e.key)(d).sets.push(R.blankSet(e))), '', { 'aria-label': 'One set more' })),
        field && h('div', { role: 'group', 'aria-label': field === 'reps' ? 'Reps' : 'Time' }, button(icon('minus'), () => setAll((goal ?? 0) - (field === 'reps' ? 1 : 5)), '', { 'aria-label': 'Less', disabled: !goal }), h('p', {}, h('b', {}, goal ? (field === 'reps' ? String(goal) : R.clock(goal)) : '–'), field === 'reps' && ' reps'), button(icon('plus'), () => setAll((goal ?? 0) + (field === 'reps' ? 1 : 5)), '', { 'aria-label': 'More' })),
      ),
    );
  };
  return {
    head: [h('a', { href: '#/', class: 'square', 'aria-label': 'Back' }, icon('back')), h('div', { class: 'title' }, h('h1', {}, 'Routine')), button('Delete', () => (location.replace('#/'), say(`${r.name} deleted.`, store.remove(id))), 'plain')],
    main: [
      h('div', { class: 'when', 'data-key': 'name' }, h('div', { class: 'whole' }, h('label', { for: 'routine' }, 'Name'), h('input', { id: 'routine', maxlength: 80, autocomplete: 'off', enterkeyhint: 'done', value: r.name, onfocus: (e) => r.name === 'New routine' && e.target.select(), oninput: (e) => e.target.value.trim() && edit((d) => (d.name = e.target.value.trim())), onblur: (e) => (e.target.value = store.get(id)?.name ?? '') }))),
      !r.exercises.length && h('div', { class: 'blank' }, h('h2', {}, 'Nothing in it yet'), h('p', {}, 'Add exercises in the order you do them. Their weights come from the last time you did them.')),
      r.exercises.map(row),
      button([icon('plus'), 'Add exercises'], () => pickExercise({ title: 'Add exercises', word: 'Add', many: true, done: (ids) => edit((d) => d.exercises.push(...ids.map((x) => planOf(x)))) }), 'wide outline'),
    ],
    foot: r.exercises.length > 0 && button([icon('play'), `Start ${r.name}`], () => begin({ name: r.name, routine: id, exercises: r.exercises }), 'go big', { 'data-key': 'start' }),
  };
}
function planOf(id) {
  const { name, tracks } = L.exercise(id);
  return R.asPlan([R.planned({ exercise: id, name, tracks, ...(!L.lastTime(id, Infinity) && { sets: tracks === 'distance' ? [{}] : tracks === 'time' ? [{ seconds: 30 }, { seconds: 30 }, { seconds: 30 }] : [{ reps: 10 }, { reps: 10 }, { reps: 10 }] }) }, L.lastTime(id, Infinity))])[0];
}

// ---- history ----

const lifted = (kg) => `${number(R.inUnit(kg, 'kg', settings().unit), 0)} ${settings().unit}`;
function workoutRow(w) {
  const { sets, volume } = R.totals(w.data);
  const best = flagsOf(w.key).length;
  const d = new Date(w.data.start);
  return h(
    'li',
    { 'data-key': w.key },
    h(
      'a',
      { href: L.to('workout', w.key), class: 'slab entry' },
      h('span', { class: 'date' }, h('b', {}, String(d.getDate())), new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(d)),
      h('span', { class: 'what' }, h('b', {}, w.data.name), h('small', {}, names(w.data.exercises)), h('small', {}, [plural(sets, 'set'), w.data.end > w.data.start && R.lasted(w.data.end - w.data.start), volume > 0 && lifted(volume)].filter(Boolean).join(' · '))),
      best > 0 && h('em', { class: 'flag', 'aria-label': plural(best, 'new best') }, icon('star'), String(best)),
    ),
  );
}

function historyScreen(now) {
  const by = new Map();
  for (const w of past()) {
    const m = new Date(new Date(w.data.start).setDate(1)).setHours(0, 0, 0, 0);
    by.set(m, [...(by.get(m) ?? []), w]);
  }
  const from = R.addDays(R.weekStart(now, L.FIRST), -28);
  const did = new Set(past().map((w) => R.dayStart(w.data.start)));
  return {
    head: [h('div', { class: 'title' }, h('h1', {}, 'History')), sync()],
    main: !past().length
      ? [store.loaded() || store.known() ? h('div', { class: 'blank' }, h('h2', {}, 'No workouts yet'), h('p', {}, 'The first one you finish is listed here, with every set in it.'), h('a', { href: '#/', class: 'button go' }, 'Start a workout'), h('a', { href: '#/setup/files', class: 'button outline' }, 'Bring in your history from another app')) : failed ? readAgain() : h('p', { class: 'hint' }, 'Reading your log.')]
      : [
          h('ol', { class: 'days names', 'aria-hidden': 'true' }, Array.from({ length: 7 }, (_, i) => h('li', {}, new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(R.addDays(from, i))))),
          h('ol', { class: 'days', 'aria-label': `${plural([...did].filter((d) => d >= from).length, 'day')} with a workout in the last five weeks` }, Array.from({ length: 35 }, (_, i) => R.addDays(from, i)).map((d) => h('li', { class: [did.has(d) && 'did', d === R.dayStart(now) && 'today', d > now && 'later'].filter(Boolean).join(' '), 'aria-hidden': 'true' }, new Date(d).getDate() === 1 || d === from ? new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' }).format(d) : String(new Date(d).getDate())))),
          [...by].slice(0, months).map(([m, list]) => h('section', { 'data-key': m }, h('div', { class: 'line' }, h('h2', {}, new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' }).format(m)), h('p', {}, plural(list.length, 'workout'))), h('ul', { class: 'bare' }, list.map(workoutRow)))),
          by.size > months && button(`Show earlier: ${plural([...by.values()].slice(months).flat().length, 'workout')}`, () => ((months += 6), render()), 'wide outline'),
        ],
    foot: button('Add a past workout', addPast, 'solid big', { 'data-key': 'past' }),
  };
}
function addPast() {
  const start = R.addDays(R.dayStart(Date.now()), -1) + 18 * 3_600_000;
  pickPlan((plan) => {
    // It was done, so its sets are ticked: what was not is unticked.
    const tick = (e) => ({ ...e, sets: e.sets.map((s) => (R.missing(e.tracks, s) ? s : { ...s, done: start })) });
    const data = L.made({ ...plan, from: start });
    open(L.offer({ ...data, end: start + 3_600_000, exercises: data.exercises.map(tick) }));
  });
}
function pickPlan(done) {
  // With the log still being read there may be routines, and the sheet lists them as they come.
  if (store.loaded() && !L.routines().length) return done({ name: 'Workout' });
  openSheet(() => ['Which workout was it?', L.routines().map((r) => button(r.data.name, () => (closeSheet(), done({ name: r.data.name, routine: r.id, exercises: r.data.exercises })))), button('Another one', () => (closeSheet(), done({ name: 'Workout' })), 'outline')]);
}
const missing = (text, back) => ({ head: [h('a', { href: back, class: 'square', 'aria-label': 'Back' }, icon('back'))], main: h('div', { class: 'blank' }, h('h2', {}, store.loaded() ? text : 'Reading your log.')), foot: null });

function workoutScreen(key, fresh) {
  const w = workout(key);
  if (!w) return missing('This workout is not in your log.', '#/history');
  const d = w.data;
  const { sets, volume } = R.totals(d);
  const bests = d.exercises.flatMap((e) => e.sets.filter((s) => L.flagOf(key, e, s)).map((s) => ({ e, s })));
  return {
    head: [h('a', { href: fresh ? '#/' : '#/history', class: 'square', 'aria-label': 'Back' }, icon('back')), h('div', { class: 'title' }, h('h1', {}, fresh ? 'Done' : d.name), h('p', {}, `${fresh ? `${d.name} · ` : ''}${day(d.start)}, ${time(d.start)}`)), sync()],
    main: [
      h('dl', { class: 'facts slab', 'data-key': 'facts' }, d.end > d.start && T.fact('Time', R.lasted(d.end - d.start)), T.fact(d.exercises.some((e) => R.doneSets(e).some((s) => !R.works(s))) ? 'Working sets' : 'Sets', String(sets)), volume > 0 && T.fact('Lifted', lifted(volume))),
      bests.length > 0 && h('section', { class: 'bests', 'data-key': 'bests' }, h('h2', {}, icon('star'), bests.length === 1 ? 'A new best' : `${bests.length} new bests`), h('ul', { class: 'bare' }, bests.map(({ e, s }) => h('li', {}, h('b', {}, L.told(s, e.tracks, L.unitFor(e.exercise))), h('span', {}, `${e.name}. ${L.flagOf(key, e, s)}`))))),
      d.note && h('p', { class: 'slab' }, d.note),
      d.exercises.map((e) =>
        h(
          'section',
          { class: 'slab past', 'data-key': e.key },
          h('h2', {}, L.exercise(e.exercise) ? h('a', { href: L.to('exercise', e.exercise) }, e.name) : e.name),
          e.note && h('p', { class: 'note' }, e.note),
          h('ol', { class: 'sets' }, e.sets.filter((s) => s.done).map((s) => h('li', { class: s.type ?? '' }, s.type && h('small', {}, { warmup: 'warm-up', drop: 'drop', failure: 'failure' }[s.type]), L.told(s, e.tracks, L.unitFor(e.exercise)), L.flagOf(key, e, s) && icon('star')))),
        ),
      ),
      h('div', { class: 'stack', 'data-key': 'acts' }, h('a', { href: L.to('lift', key), class: 'button' }, 'Correct it'), !d.routine && button('Keep it as a routine', () => {
        const id = store.create('routine', { name: d.name, exercises: R.asPlan(d.exercises) });
        L.change(key, (x) => ({ ...x, routine: id }));
        say('It is with your routines.', () => (location.hash = L.to('routine', id)), 'Look');
      }), button('Delete workout', () => (location.replace('#/history'), say(`${d.name} deleted.`, L.removeWorkout(key))), 'danger')),
    ],
    foot: fresh ? h('a', { href: '#/', class: 'button go big', 'data-key': 'home' }, 'Close') : button('Do it again', () => begin({ name: d.name, routine: d.routine && store.get(d.routine) ? d.routine : undefined, exercises: R.asPlan(d.exercises) }), 'go big', { 'data-key': 'again' }),
  };
}

// ---- progress ----

function progressScreen(now) {
  const all = [...L.times()].map(([id, list]) => {
    const { entry, workout: last } = list.at(-1);
    return { id, list, name: L.exercise(id)?.name ?? entry.name, tracks: entry.tracks, last: last.data.start, gain: R.gain(list.map((t) => t.workout), id, entry.tracks, now) };
  });
  const better = all.filter((e) => e.gain).sort((a, b) => b.gain.share - a.gain.share);
  const weeks = Array.from({ length: 12 }, (_, i) => R.addDays(R.weekStart(now, L.FIRST), (i - 11) * 7)).map((t) => ({ t, n: past().filter((w) => w.data.start >= t && w.data.start < R.addDays(t, 7)).length }));
  const diff = (g, unit) => {
    if (g.what === 'weight' || g.what === 'help') return `+${number(R.even(g.value - g.was.value, unit))} ${unit}`;
    return `+${L.measured(g.value - g.was.value, g.what, unit)}`;
  };
  return {
    head: [h('div', { class: 'title' }, h('h1', {}, 'Progress')), sync()],
    main: [
      !all.length && (store.loaded() || store.known() ? h('div', { class: 'blank' }, h('h2', {}, 'Nothing to compare yet'), h('p', {}, 'Do an exercise twice, and what got better is shown here.'), h('a', { href: '#/', class: 'button go' }, 'Start a workout')) : h('p', { class: 'hint' }, 'Reading your log.')),
      all.length > 0 && [
        h('section', { class: 'better', 'data-key': 'better' }, h('h2', {}, 'What got better'), better.length ? h('ul', { class: 'bare' }, better.slice(0, 4).map((e, i) => h('li', { class: i ? '' : 'top' }, h('a', { href: L.to('exercise', e.id) }, h('b', {}, diff(e.gain, L.unitFor(e.id))), h('span', {}, h('strong', {}, e.name), h('small', {}, `${{ heaviest: 'Heaviest set', single: 'Estimated 1RM', added: 'Weight added', reps: 'Reps in a set', help: 'Less help', time: 'Time held', held: 'Weight held', far: 'Distance' }[e.gain.id]}, since ${L.onDay(e.gain.since)}`)))))) : h('p', {}, 'Nothing beat its old best in the last six weeks. It counts from the next set that does.')),
        h('section', { class: 'slab', 'data-key': 'weeks' }, h('h2', {}, 'Workouts a week'), weekBars(weeks, 'Workouts in each of the last twelve weeks')),
        h('div', { class: 'line' }, h('h2', {}, 'Your exercises')),
        h('ul', { class: 'bare' }, all.sort((a, b) => b.last - a.last).map((e) => {
          const [m] = R.bests(e.list, R.measuresOf(e.list, e.tracks)).filter((b) => b.value > 0);
          const of = m ?? R.MEASURES[e.tracks][0];
          return h('li', { 'data-key': e.id }, h('a', { href: L.to('exercise', e.id), class: 'slab entry' }, h('span', { class: 'what' }, h('b', {}, e.name), h('small', {}, `${m ? `Best ${L.told(m.set, e.tracks, L.unitFor(e.id))}` : 'Warm-ups only'} · ${plural(e.list.length, 'time')}`)), spark(e.list.slice(-12).map((t) => Math.max(0, ...t.entry.sets.filter((x) => x.done && R.works(x)).map(of.of))))));
        })),
      ],
      bodyWeight(),
    ],
  };
}

function bodyWeight() {
  const list = store.all('weighin').sort((a, b) => a.data.at - b.data.at);
  const { unit } = settings();
  const value = (r) => R.weightIn(r.data, unit);
  const all = () =>
    openSheet(() => ['Your weights', store.all('weighin').sort((a, b) => b.data.at - a.data.at).map((r) => button(`${number(value(r))} ${unit}, ${day(r.data.at)}`, () => add(r)))]);
  const local = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  /** A weight on a day, a new one or `was` corrected. One day has one. */
  const add = (was) =>
    openSheet(() => [
      was ? 'Correct a weight' : 'Your weight',
      h(
        'form',
        {
          onsubmit: (e) => {
            e.preventDefault();
            const n = R.numberOf(e.target.elements.weight.value, 1000);
            if (!n) return void (document.getElementById('weight-error').textContent = 'Type a number, like 78.5.');
            const [y, m, d] = e.target.elements.day.value.split('-').map(Number);
            if (!d) return void (document.getElementById('weight-error').textContent = 'Choose a day.');
            const at = new Date(y, m - 1, d, 12).getTime();
            const same = store.all('weighin').find((r) => r.id !== was?.id && R.dayStart(r.data.at) === R.dayStart(at));
            // Not touched, it stays as it was typed.
            const kept = was && n === value(was) ? was.data : { weight: n, unit };
            if (was) {
              const undo = [store.edit(was.id, (x) => ({ ...x, ...kept, at: R.dayStart(was.data.at) === R.dayStart(at) ? was.data.at : at }))];
              if (same) say(`It takes the place of ${number(value(same))} ${unit} on that day.`, () => undo.forEach((back) => back()));
              if (same) undo.push(store.remove(same.id));
            } else if (same) store.edit(same.id, (x) => ({ ...x, ...kept }));
            else store.create('weighin', { at, ...kept });
            closeSheet();
          },
        },
        h('label', { for: 'weight' }, `Weight, ${unit}`),
        h('input', { id: 'weight', name: 'weight', inputmode: 'decimal', autocomplete: 'off', value: was ? String(value(was)) : list.length ? String(value(list.at(-1))) : '', 'aria-describedby': 'weight-error' }),
        h('label', { for: 'day' }, 'Day'),
        h('input', { id: 'day', name: 'day', type: 'date', max: local(Date.now()), value: local(was?.data.at ?? Date.now()) }),
        h('p', { id: 'weight-error', class: 'error', role: 'alert' }),
        h('button', { type: 'submit' }, 'Save weight'),
      ),
      was && button('Delete this weight', () => (closeSheet(), say('Weight deleted.', store.remove(was.id))), 'danger'),
    ]);
  return h(
    'section',
    { class: 'slab', 'data-key': 'body' },
    h('h2', {}, 'Body weight'),
    list.length > 1 ? lineChart(list.map((r) => ({ t: r.data.at, value: value(r) })), { say: (v) => `${number(v)} ${unit}`, tick: (v) => number(v), label: 'Body weight over time', picked: picked?.body, pick: (i) => ((picked = { body: i }), render()) }) : list.length === 1 ? h('p', { class: 'huge' }, `${number(value(list[0]))} ${unit}`) : h('p', {}, 'Only if you want it: a line of its own.'),
    button('Add a weight', () => add()),
    list.length > 0 && button('Correct a weight', all),
  );
}

const how = new Map(); // how each exercise is done, by the file it is in, read when first asked for
function howTo(id) {
  const file = howFile(id);
  if (!how.has(file)) {
    how.set(file, {});
    fetch(`/${file}`)
      .then((res) => res.json())
      .then((all) => (how.set(file, all), render()))
      .catch(() => how.delete(file));
  }
  const steps = how.get(file)?.[id];
  return steps && h('details', { class: 'slab', 'data-key': 'how' }, h('summary', {}, 'How it is done'), h('ol', {}, steps.map((x) => h('li', {}, x))), h('small', {}, 'From free-exercise-db, in the public domain.'));
}

function exerciseScreen(id) {
  const e = L.exercise(id);
  const list = L.times().get(id) ?? [];
  if (!e && !list.length) return missing('This exercise is gone.', '#/progress');
  const tracks = list.at(-1)?.entry.tracks ?? e.tracks;
  const unit = L.unitFor(id);
  const name = e?.name ?? list.at(-1).entry.name;
  const same = list.filter((t) => t.entry.tracks === tracks && t.entry.sets.some((s) => s.done && R.works(s)));
  const charts = [...R.measuresOf(same, tracks), ...(tracks === 'weight' ? [{ id: 'volume', what: 'weight' }] : [])];
  const title = { heaviest: 'Heaviest', single: 'Est. 1RM', volume: 'Volume', added: 'Added', reps: 'Reps', help: 'Help', time: 'Time', held: 'Held', far: 'Distance' };
  const read = (m, value) => (m.what === 'help' ? R.even(1000 - value, unit) : m.what === 'weight' ? R.even(value, unit) : m.what === 'metres' ? R.metresTo(value, settings().far) : value);
  const of = (m) => (m.id === 'volume' ? R.volumes(same) : R.series(same, m)).map((p) => ({ ...p, value: read(m, p.value) }));
  const has = charts.map(of);
  const at = has[measure]?.length ? measure : has.findIndex((p) => p.length);
  const m = charts[at];
  const tell = (v) => (m.what === 'seconds' ? R.clock(v) : m.what === 'reps' ? plural(v, 'rep') : `${number(v, m.id === 'volume' ? 0 : 2)} ${m.what === 'metres' ? settings().far : unit}`);
  const bests = R.bests(same, R.measuresOf(same, tracks)).filter((b) => b.value > 0);
  return {
    head: [button(icon('back'), () => (history.length > 1 ? history.back() : (location.hash = '#/progress')), 'square', { 'aria-label': 'Back' }), h('div', { class: 'title' }, h('h1', {}, name), h('p', {}, [e?.muscle ?? e?.group, e?.equipment].filter(Boolean).join(' · ')))],
    main: [
      same.length > 0
        ? h(
            'section',
            { class: 'slab', 'data-key': 'chart' },
            h('div', { class: 'chips', role: 'group', 'aria-label': 'What the chart shows' }, charts.map((c, i) => has[i].length > 0 && button(title[c.id], () => ((measure = i), (picked = null), render()), '', { 'aria-pressed': String(i === at) }))),
            lineChart(has[at], { say: tell, tick: (v) => (m.what === 'seconds' ? R.clock(v) : number(v)), label: `${title[m.id]} of ${name}, each time it was done`, picked: picked?.chart, pick: (i) => ((picked = { chart: i }), render()) }),
            m.id === 'single' && h('p', { class: 'hint' }, 'Estimated by Epley’s formula: weight × (1 + reps ÷ 30). A set of more than 12 reps counts as 12.'),
          )
        : h('div', { class: 'blank' }, h('h2', {}, 'Not done yet'), h('p', {}, 'Its chart begins with the first set you tick.')),
      bests.length > 0 && h('dl', { class: 'facts slab', 'data-key': 'bests' }, bests.map((b) => T.fact(title[b.id], [L.measured(b.value, b.what, unit), h('small', {}, `${b.id === 'single' ? `${L.told(b.set, tracks, unit)}, ` : ''}${day(b.workout.data.start)}`)]))),
      howTo(id),
      list.length > 0 && h('section', { 'data-key': 'times' }, h('div', { class: 'line' }, h('h2', {}, 'Every time'), h('p', {}, plural(list.length, 'time'))), h('ul', { class: 'bare' }, [...list].reverse().slice(0, 60).map((t) => h('li', {}, h('a', { href: L.to('workout', t.workout.key), class: 'slab time' }, h('b', {}, day(t.workout.data.start)), h('span', { class: 'sets' }, t.entry.sets.filter((s) => s.done).map((s) => h('span', { class: s.type ?? '' }, L.told(s, tracks, unit, true))))))))),
      e?.own && h('div', { class: 'stack' }, button('Change this exercise', () => ownExercise('', '', () => {}, id)), button('Take it off the list', () => {
        const undo = store.edit(id, (d) => ({ ...d, hidden: true }));
        history.back();
        say(`${name} is not offered any more. Your sets stay.`, undo);
      }, 'danger')),
    ],
  };
}

// ---- setup ----

const choice = (label, options, now, fn) => h('div', { class: 'row', role: 'group', 'aria-label': label }, h('p', {}, label), h('div', { class: 'chips' }, options.map(([value, word]) => button(word, () => fn(value), '', { 'aria-pressed': String(value === now) }))));

function setupScreen() {
  const s = settings();
  const batches = new Map();
  for (const { id, data } of store.all('history')) {
    const b = batches.get(data.batch) ?? { batch: data.batch, source: data.source, at: data.at, n: 0, ids: [] };
    b.n += data.workouts.length;
    b.ids.push(id);
    batches.set(data.batch, b);
  }
  return {
    head: [h('div', { class: 'title' }, h('h1', {}, 'Setup')), sync()],
    main: [
      h('section', { class: 'slab', 'data-key': 'units' }, h('h2', {}, 'Units'), choice('Weights', [['kg', 'kg'], ['lb', 'lb']], s.unit, (unit) => L.set({ unit, bar: R.BARS[unit] })), choice('Distances', [['km', 'km'], ['mi', 'miles']], s.far, (far) => L.set({ far })), choice(`Your bar, ${s.unit}`, (s.unit === 'kg' ? [20, 15, 10] : [45, 35, 15]).map((n) => [n, String(n)]), L.barOf(s.unit), (bar) => L.set({ bar })), h('p', { class: 'hint' }, 'What you typed stays as you typed it. It is only shown in the other unit.')),
      h(
        'section',
        { class: 'slab', 'data-key': 'rest' },
        h('h2', {}, 'Rest timer'),
        choice('Rest after a set, a minute at most after a warm-up', T.RESTS.filter((n) => ![45, 75, 150].includes(n)).map((n) => [n, n ? R.clock(n) : 'Off']), s.rest, (rest) => L.set({ rest })),
        choice('Sound and buzz', [[true, 'On'], [false, 'Off']], T.sound.effectsOn, (on) => ((T.sound.effectsOn = on), on && T.sound.play('over'), render())),
        choice('Keep the screen on', [[true, 'On'], [false, 'Off']], s.awake, (awake) => L.set({ awake })),
        h('p', { class: 'hint' }, 'It can ring only while Iron is on the screen. Lock the phone or open another app and it stays silent, but the time is right when you come back. An iPhone does not buzz, and is silent with its ring switch off.'),
      ),
      h(
        'section',
        { class: 'slab', id: 'files', 'data-key': 'files' },
        h('h2', {}, 'Your history as a file'),
        h('p', {}, 'Bring in the CSV file that Hevy or Strong exports. You see what is in it first.'),
        h('label', { class: 'button go', for: 'file' }, 'Choose a file'),
        h('input', { type: 'file', id: 'file', class: 'vh', accept: '.csv,text/csv,text/plain', onchange: (e) => (bringIn(e.target.files[0]), (e.target.value = '')) }),
        [...batches.values()].sort((a, b) => b.at - a.at).map((b) => h('div', { class: 'batch', 'data-key': b.batch }, h('p', {}, h('b', {}, b.source), h('small', {}, `${plural(b.n, 'workout')}, brought in ${ago(b.at)}`)), button('Take out', () => takeOut(b), '', { 'aria-label': `Take out ${b.source}` }))),
        past().length > 0 && button('Save my log as a CSV file', saveFile),
      ),
      h('section', { class: 'about', 'data-key': 'about' }, h('p', {}, `${plural(past().length, 'workout')} in your log. No limit on routines, exercises or years.`), h('p', {}, 'Exercise names and texts: free-exercise-db, public domain. Lettering: Big Shoulders, SIL Open Font License.')),
    ],
  };
}

async function bringIn(file) {
  if (!file) return;
  let text;
  try {
    text = await file.text();
  } catch {
    return say('The file could not be read. Choose it again.');
  }
  let { unit, far } = settings();
  let asked = false;
  const look = () => readLog(text, { list: [...L.exercises().values()], here: L.workouts(), unit, far });
  let read;
  try {
    read = look();
  } catch (error) {
    return openSheet(() => ['That file did not work', h('p', {}, error.message), h('p', { class: 'hint' }, 'In Hevy it is under Settings, Export & Import Data. In Strong it is under Settings, Export Data.'), button('Close', closeSheet)]);
  }
  asked = read.unit === null;
  openSheet(() => {
    const n = read.workouts.length;
    const again = (u) => ((unit = u), (read = look()), drawSheet());
    return [
      n ? 'Is this your history?' : read.twice ? 'All of it is here already' : 'No set in it has its numbers',
      h('dl', { class: 'facts' }, T.fact('Workouts', number(n)), T.fact('Sets', number(read.sets)), n > 0 && T.fact('From', day(read.from, { weekday: undefined, year: 'numeric' })), n > 0 && T.fact('To', day(read.to, { weekday: undefined, year: 'numeric' }))),
      asked && h('div', { class: 'ask' }, choice('The file does not say which unit. Its weights are in', [['kg', 'kg'], ['lb', 'lb']], unit, again)),
      read.twice > 0 && h('p', { class: 'hint' }, `${plural(read.twice, 'workout')} already in your log ${read.twice === 1 ? 'is' : 'are'} left out.`),
      read.skipped > 0 && h('p', { class: 'hint' }, `${plural(read.skipped, 'line')} with no numbers ${read.skipped === 1 ? 'is' : 'are'} left out.`),
      n > 0 && h('p', {}, `${plural(read.known, 'exercise')} found in Iron’s list${read.exercises.length ? `, and ${read.exercises.length} added as your own:` : '.'}`),
      read.exercises.length > 0 && h('p', { class: 'hint' }, read.exercises.map((e) => e.name).join(', ')),
      n > 0 && h('h3', {}, 'The last three'),
      n > 0 && h('ul', { class: 'bare' }, read.workouts.slice(-3).reverse().map((w) => h('li', { class: 'peek' }, h('b', {}, `${day(w.start)}: ${w.name}`), h('small', {}, w.exercises.slice(0, 3).map((e) => `${e.name} ${e.sets.slice(0, 3).map((x) => L.told(x, e.tracks, x.unit ?? unit)).join(', ')}`).join('; '))))),
      n > 0
        ? button(
            `Bring in ${plural(n, 'workout')}`,
            async () => {
              const { history: records, exercises } = packed(read, file.name, Date.now());
              for (const e of exercises) store.create('exercise', e.data, e.id);
              for (const r of records) store.create('history', r);
              closeSheet();
              await store.written();
              say(`${plural(n, 'workout')} brought in.`, () => (location.hash = '#/history'), 'Look');
            },
            'go big',
          )
        : button('Close', closeSheet),
    ];
  });
}
function takeOut(b) {
  openSheet(() => [
    `Take out ${plural(b.n, 'workout')}?`,
    h('p', {}, `Everything that came with ${b.source} goes, corrections to it included. What you logged in Iron stays. You can bring the file in again.`),
    button('Take out workouts', () => {
      const undo = b.ids.map((id) => store.remove(id));
      const used = new Set(L.workouts().flatMap((w) => w.data.exercises.map((e) => e.exercise)));
      // Its exercises go too, but for those used since.
      undo.push(...store.all('exercise').filter((e) => e.data.batch === b.batch && !used.has(e.id)).map((e) => store.remove(e.id)));
      closeSheet();
      say(`${plural(b.n, 'workout')} taken out.`, () => undo.forEach((u) => u()));
    }, 'danger'),
    button('Keep them', closeSheet),
  ]);
}
async function saveFile() {
  const file = new File([asFile(past())], `iron-${new Date().toISOString().slice(0, 10)}.csv`, { type: 'text/csv' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  h('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  say(`${plural(past().length, 'workout')} saved.`);
}

// ---- the page ----

const TABS = [['', 'train', 'Train'], ['history', 'history', 'History'], ['progress', 'progress', 'Progress'], ['setup', 'setup', 'Setup']];
let shownAt = null;
let opener = null; // the screen an exercise was opened from, and how far it was scrolled
function render() {
  const now = Date.now();
  const [, screen = '', id, more] = L.partsOf(location.hash);
  const make = () =>
    screen === 'lift' ? (T.liftScreen(id, now) ?? missing('This workout is not in your log.', '#/history'))
    : screen === 'routine' ? routineScreen(id)
    : screen === 'history' ? historyScreen(now)
    : screen === 'workout' ? workoutScreen(id, more === 'done')
    : screen === 'progress' ? progressScreen(now)
    : screen === 'exercise' ? exerciseScreen(id)
    : screen === 'setup' ? setupScreen()
    : homeScreen(now);
  let page;
  try {
    page = make();
  } catch (error) {
    // One thing that cannot be shown must not stop the rest.
    console.error(error);
    page = { ...missing('This cannot be shown.', '#/'), main: h('div', { class: 'blank' }, h('h2', {}, 'This cannot be shown'), h('p', {}, 'Something in your log is not as Iron expects it. Nothing is lost: the other screens work.')) };
  }
  const here = location.hash;
  // Before the other screen is drawn, which may be shorter.
  if (shownAt !== here && screen === 'exercise') opener = { hash: shownAt, top: $('main').scrollTop };
  const [going] = running();
  document.body.dataset.screen = screen || 'home';
  draw($('head'), [page.head]);
  draw($('main'), [
    signedOut && h('a', { href: '/install', class: 'notice', 'data-key': 'n1' }, 'Sign in again on this phone. What you logged is safe, and is sent then.'),
    L.troubles.map((text, i) => h('div', { class: 'notice', role: 'alert', 'data-key': `t${text}` }, h('p', {}, text), button('OK', () => (L.troubles.splice(i, 1), render())))),
    store.refused().map((d) => {
      const name = d.data.name ?? { weighin: 'Your weight', setting: 'Your settings' }[d.kind] ?? 'Something';
      const at = { workout: 'lift', routine: 'routine' }[d.kind];
      return h('div', { class: 'notice refused', role: 'alert', 'data-key': `r${d.id}` }, h('p', {}, h('b', {}, `${name} is only on this phone.`), ` Handroll would not take it. ${L.whyNot(d)}`), h('div', { class: 'two' }, at && h('a', { href: L.to(at, d.id), class: 'button' }, 'Look at it'), button('Try again', () => store.retry())));
    }),
    screen === 'lift' && T.refused && settings().awake && workout(id)?.data.end === undefined && h('p', { class: 'hint', 'data-key': 'awake' }, 'This device does not let Iron keep the screen on. Set it to lock later while you train.'),
    screen === 'lift' && running().length > 1 && workout(id)?.data.end === undefined && running().filter((w) => w.key !== id).map((w) => h('a', { href: L.to('lift', w.key), class: 'notice', 'data-key': `o${w.key}` }, `${w.data.name} is going on too, since ${time(w.data.start)}. Look at it`)),
    page.main,
  ]);
  draw($('foot'), [
    screen !== 'lift' && screen !== '' && going && h('a', { href: L.to('lift', going.key), class: 'line-on', 'data-key': 'on' }, h('b', {}, going.data.name), h('span', { 'data-clock': 'going' }, R.clock((now - going.data.start) / 1000)), h('span', { 'data-clock': 'rest-line' }, (() => { const rest = R.restAt(going.data, now); return rest && !(rest.over >= 600) ? T.restWords(rest) : 'Go on'; })())),
    page.foot,
  ]);
  $('tabs').hidden = !['', 'history', 'progress', 'setup'].includes(screen);
  draw($('tabs'), TABS.map(([hash, drawn, name]) => h('a', { href: `#/${hash}`, ...(screen === hash && { 'aria-current': 'page' }) }, icon(drawn), name)));
  drawSheet();
  document.title = screen === 'lift' ? `${workout(id)?.data.name ?? 'Workout'} · Iron` : 'Iron';
  if (shownAt !== here) {
    // Back from an exercise, the screen is where it was left.
    $('main').scrollTop = opener?.hash === here ? opener.top : 0;
    if (screen !== 'exercise') opener = null;
    shownAt = here;
    if (id === 'files') $('files')?.scrollIntoView();
  }
  T.keepAwake();
}

L.onChange(render);
T.onDraw(render);
addEventListener('hashchange', (e) => {
  T.leavePad();
  const [, was, key] = L.partsOf(new URL(e.oldURL).hash);
  const [, now] = L.partsOf(location.hash);
  // Said when the person has left it, not when they look at one of its exercises.
  if (was === 'lift' && now !== 'exercise' && L.isOffered(key)) say(`${workout(key).data.name} is not saved.`, () => open(key), 'Go back to it');
  // A finished one left with nothing ticked in it is not one.
  const w = was === 'lift' && workout(key);
  if (w && !L.isOffered(key) && now !== 'exercise' && w.data.end !== undefined && !w.data.exercises.some((x) => R.doneSets(x).length)) say(`No set of ${w.data.name} is ticked, so it is not kept.`, L.removeWorkout(key));
  // A routine begun and left with nothing in it is not kept.
  const left = key;
  const r = was === 'routine' && store.get(left);
  if (r && !r.exercises.length && r.name === 'New routine') store.remove(left, 0);
  reset();
  if ($('sheet').open) closeSheet();
  render();
  if (!document.activeElement || document.activeElement === document.body) $('main').focus({ preventScroll: true });
});
// The clocks go on, and a finished rest is shown the moment the app is in front again.
const beat = () => (T.beat(Date.now()), T.tickClocks(Date.now()));
setInterval(() => !document.hidden && beat(), 250);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  render();
  beat();
});
handroll.on('auth-required', () => ((signedOut = true), render()));

function load() {
  failed = false;
  return store.load().catch(() => ((failed = true), render()));
}
render();
load();
