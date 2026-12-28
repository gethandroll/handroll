// The workout: its exercises, the pad that types into them, the rest timer, and the one big button that ticks the next set.
import { handroll } from '/_handroll/client.js';
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import * as L from './log.js';
import { button, closeSheet, h, icon, openSheet, say } from './page.js';
import { pickExercise } from './pick.js';
import * as R from './rules.js';

export const sound = createSound({ over: { hz: [784, 784, 1175], s: 0.7, wave: 'square', gain: 0.25, hold: 0.7 } });

const NAMES = { weight: 'Weight', reps: 'Reps', seconds: 'Time', metres: 'Distance' };
const TYPES = { warmup: 'Warm-up', drop: 'Drop set', failure: 'To failure' };
const LETTERS = { warmup: 'W', drop: 'D', failure: 'F' };

let pad = null; // the field being typed in: `{key, entry, set, field, text, fresh, needs, below, was}`
let watch = 0; // when the stopwatch on the pad was started
let closer = null; // the phone's Back puts the pad away, where the browser can say so
let render = () => {};
export const onDraw = (fn) => (render = fn);

/** A set is named by its exercise and itself, as `at` everywhere here: `{entry, set}`, both keys. */
const entryOf = (data, at) => data.exercises.find((e) => e.key === at.entry);
/** Which set it is, counted as the rows are: warm-ups by themselves. */
function placed(entry, set) {
  const same = entry.sets.filter((s) => R.works(s) === R.works(set));
  return `${R.works(set) ? 'set' : 'warm-up'} ${same.indexOf(set) + 1} of ${same.length}`;
}
const setOf = (data, at) => entryOf(data, at)?.sets.find((s) => s.key === at.set);
const atOf = (entry, set) => ({ entry: entry.key, set: set.key });
/** Changes one exercise of a workout. */
const edit = (key, entry, fn) =>
  L.change(key, (d) => {
    const e = d.exercises.find((x) => x.key === entry);
    if (e) fn(e, d);
    return d;
  });

// ---- the rest ----

let rung = 0; // the end of the rest that has been told
/** Four times a second while the app is on the screen: the clocks go on, and a rest that ends now sounds. */
export function beat(now) {
  const w = L.running()[0];
  const rest = w && R.restAt(w.data, now);
  document.body.classList.toggle('over', !!rest && rest.over < 600 && !!R.nextUp(w.data));
  if (rest?.over === undefined || rung === w.data.rest_to) return;
  // Come back to a rest long over, there is nothing to ring for: the page shows it.
  if (rest.over < 3) {
    sound.play('over');
    if (sound.effectsOn) navigator.vibrate?.([200, 100, 200, 100, 400]);
  }
  rung = w.data.rest_to;
}
const stretch = (key, seconds) =>
  L.change(key, (d) => {
    const now = Date.now();
    // Over already, it is a new rest.
    if (!(d.rest_to > now)) return { ...d, rest_from: now, rest_to: now + seconds * 1000 };
    return { ...d, rest_to: Math.max(now, d.rest_to + seconds * 1000) };
  });
const skip = (key) =>
  L.change(key, (d) => {
    delete d.rest_from;
    delete d.rest_to;
    return d;
  });

/** The rest going on, for the bar of the workout and for the line on the other screens. */
export function restWords(rest) {
  return rest.over === undefined ? R.clock(rest.left) : `over ${rest.over < 5 ? 'now' : `${R.clock(rest.over)} ago`}`;
}

// ---- ticking ----

/** Ticks a set, or takes the tick away. A set that lacks a number opens the pad on it instead. */
function tick(key, at) {
  leavePad();
  const w = L.workout(key);
  const entry = entryOf(w.data, at);
  const it = setOf(w.data, at);
  const live = w.data.end === undefined;
  if (it.done) {
    L.change(key, (d) => {
      if (it.done === R.lastTick(d)) {
        delete d.rest_from; // the rest was after this set
        delete d.rest_to;
      }
      delete setOf(d, at).done;
      return d;
    });
    return;
  }
  const lacks = R.missing(entry.tracks, it);
  if (lacks) {
    focusCell(at, lacks);
    if (pad) pad.needs = true;
    return render();
  }
  L.change(key, (d) => {
    const now = Date.now();
    setOf(d, at).done = live ? now : Math.max(d.start, R.lastTick(d));
    delete d.rest_from;
    delete d.rest_to;
    const rest = R.works(it) ? L.restFor(entry) : Math.min(60, L.restFor(entry));
    if (live && rest && R.nextUp(d) && R.restAfter(d, entryOf(d, at))) Object.assign(d, { rest_from: now, rest_to: now + rest * 1000 });
    return d;
  });
  if (!live) return;
  navigator.vibrate?.(L.flagOf(key, { key: at.entry }, { key: at.set }) ? [30, 60, 90] : 30);
  requestAnimationFrame(() => showNext(key));
}
function showNext(key) {
  const next = R.nextUp(L.workout(key)?.data ?? { exercises: [] });
  const row = next && document.querySelector(`[data-key="${CSS.escape(R.spot(next.entry, next.set))}"]`);
  if (!row) return;
  const [box, room] = [row.getBoundingClientRect(), document.querySelector('main').getBoundingClientRect()];
  if (box.top < room.top + 60 || box.bottom > room.bottom - 8) row.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

// ---- the pad ----

const cellId = (at, field) => `${field}-${at.entry}-${at.set}`;
function focusCell(at, field) {
  // Drawn first, so that a set just added is there.
  render();
  document.getElementById(cellId(at, field))?.focus();
}
/** What a field says, as typed. */
function shown(set, field, unit) {
  if (set[field] === undefined) return '';
  if (field === 'weight') return String(R.weightIn(set, unit));
  if (field === 'metres') return String(R.metresTo(set.metres, L.settings().far));
  if (field === 'seconds') return R.clock(set.seconds);
  return String(set.reps);
}
function openPad(key, at, field, input) {
  if (pad?.set === at.set && pad.entry === at.entry && pad.field === field) return;
  leavePad();
  say('');
  const entry = entryOf(L.workout(key).data, at);
  const below = L.workout(key).data.end === undefined ? R.goesBelow(entry, at.set, field) : [];
  pad = { key, ...at, field, text: input.value, fresh: true, below, was: entry };
  if (globalThis.CloseWatcher) {
    closer = new CloseWatcher();
    closer.onclose = () => ((closer = null), leavePad());
  }
  // A key pressed on a keyboard takes the place of what is there, as one of the pad does.
  if (matchMedia('(pointer: fine)').matches) input.select();
  render();
  requestAnimationFrame(() => input.closest('li')?.scrollIntoView({ block: 'nearest' }));
}
export function leavePad() {
  if (!pad) return;
  stopWatch();
  pad = null;
  closer?.destroy();
  closer = null;
  if (document.activeElement?.classList.contains('cell')) document.activeElement.blur();
  render();
}
/** A hold or a run is timed here, and its time typed when it ends. */
function stopWatch() {
  if (!watch) return;
  const seconds = (Date.now() - watch) / 1000;
  watch = 0;
  if (seconds >= 1) typed(R.clock(seconds));
}
function typed(text) {
  if (!pad) return;
  const { key, set, field } = pad;
  pad.text = text;
  pad.fresh = false;
  pad.needs = false;
  const input = document.getElementById(cellId(pad, field));
  if (input) {
    if (input.value !== text) input.value = text;
    input.setAttribute('value', text); // so that `draw` sees it differ from what the set holds, where that is not taken
  }
  edit(key, pad.entry, (e) => {
    const unit = L.unitFor(e.exercise);
    let n = field === 'seconds' ? R.secondsOf(text) : R.numberOf(text, field === 'weight' ? (unit === 'lb' ? 2200 : 1000) : 999);
    if (n === undefined && text.trim() && field !== 'seconds') return; // not a number yet
    if (n !== undefined && field === 'metres') n = R.metresFrom(n, L.settings().far);
    if (n !== undefined && field === 'reps') n = Math.round(n);
    R.putIn(e, pad.was, set, field, n, unit, pad.below);
  });
}
function press(k) {
  if (!pad) return;
  let text = pad.fresh ? '' : pad.text;
  if (k === 'erase') text = pad.fresh ? '' : text.slice(0, -1);
  else if (k === '.') text = text.includes('.') ? text : `${text || '0'}.`;
  else text = pad.field === 'seconds' ? `${text.replace(/\D/g, '')}${k}`.replace(/^0+(?=\d)/, '').slice(-6) : `${text}${k}`.replace(/^0(?=\d)/, '');
  if (text.replace(/\D/g, '').length > 6) return;
  typed(text);
}
/** One step up or down. */
function step(by) {
  const w = L.workout(pad.key).data;
  const e = entryOf(w, pad);
  const s = setOf(w, pad);
  if (pad.field === 'seconds') return typed(R.clock(Math.max(0, (s.seconds ?? 0) + by)));
  const now = Number(shown(s, pad.field, L.unitFor(e.exercise)) || 0);
  typed(String(Math.max(0, R.round(now + by, 3))));
}
function next() {
  const w = L.workout(pad.key).data;
  const e = entryOf(w, pad);
  const fields = R.FIELDS[e.tracks];
  const { set } = pad;
  const after = fields[fields.indexOf(pad.field) + 1];
  if (after) return focusCell(pad, after);
  const below = e.sets[e.sets.findIndex((s) => s.key === set) + 1];
  if (below) focusCell(atOf(e, below), fields[0]);
  else leavePad();
}

const PLATE = { kg: { 25: 'red', 20: 'blue', 15: 'yellow', 10: 'green', 5: 'white', 2.5: 'red', 1.25: 'steel' }, lb: { 45: 'blue', 35: 'yellow', 25: 'green', 10: 'white', 5: 'red', 2.5: 'steel' } };
function plates(set, unit) {
  const bar = L.barOf(unit);
  const { plates: list, over, short } = R.platesFor(R.weightIn(set, unit), bar, unit);
  const words = short ? `Under the ${bar} ${unit} bar` : list.length ? `Each side: ${list.join(' + ')}${over ? `, and ${over} more` : ''}` : over ? `The bar and ${over} ${unit} a side` : 'The bar alone';
  return h(
    'div',
    { class: 'plates' },
    h('div', { class: 'bar', 'aria-hidden': 'true' }, h('i', { class: 'end' }), list.map((p) => h('i', { class: `plate ${PLATE[unit][p]}`, 'data-size': Math.ceil((p / R.PLATES[unit][0]) * 5) }))),
    h('p', {}, words),
  );
}

function drawPad(w) {
  const e = entryOf(w.data, pad);
  const set = e?.sets.find((s) => s.key === pad.set);
  if (!set) return null;
  const unit = L.unitFor(e.exercise);
  const { field } = pad;
  const resting = R.restAt(w.data, Date.now());
  const by = field === 'reps' ? [-5, -1, 1, 5] : field === 'seconds' ? [-30, -5, 5, 30] : field === 'metres' ? [-1, -0.1, 0.1, 1] : unit === 'lb' ? [-5, -1, 1, 5] : [-2.5, -0.5, 0.5, 2.5];
  // A press on the pad leaves the cursor in the field.
  const hold = { onpointerdown: (ev) => ev.preventDefault() };
  const key = (label, fn, cls, more) => button(label, fn, cls, { ...hold, ...more });
  const label = field === 'weight' ? { assisted: 'help', body: 'added', time: 'held' }[e.tracks] ?? 'weight' : NAMES[field].toLowerCase();
  const measure = field === 'weight' ? unit : field === 'metres' ? L.settings().far : field === 'seconds' ? 'min:sec' : '';
  return h(
    'section',
    { id: 'pad', 'aria-label': 'Number pad', 'data-key': 'pad' },
    h(
      'header',
      {},
      h('p', {}, h('b', {}, pad.needs ? `Type the ${label} first` : `${label.charAt(0).toUpperCase()}${label.slice(1)}, ${placed(e, set)}`), measure && ` in ${measure}`, field === 'weight' && L.exercise(e.exercise)?.equipment === 'dumbbell' && ', one dumbbell'),
      resting && resting.over === undefined && h('p', { class: 'left' }, 'Rest ', h('b', { 'data-clock': 'rest-line' }, R.clock(resting.left))),
      key('Done', leavePad, 'plain'),
    ),
    field === 'seconds' &&
      key(
        watch ? ['Stop at ', h('span', { 'data-clock': 'watch' }, R.clock((Date.now() - watch) / 1000))] : [icon('play'), 'Start the stopwatch'],
        () => {
          if (watch) stopWatch();
          else watch = Date.now();
          render();
        },
        `watch ${watch ? 'runs' : ''}`,
      ),
    field === 'weight' && e.tracks === 'weight' && L.exercise(e.exercise)?.equipment === 'barbell' && set.weight !== undefined && plates(set, unit),
    h('div', { class: 'steps' }, by.map((n) => key(`${n < 0 ? '−' : '+'}${Math.abs(n)}`, () => step(n), '', { 'aria-label': `${n < 0 ? '−' : '+'}${Math.abs(n)} ${measure || 'reps'}` }))),
    h(
      'div',
      { class: 'keys' },
      ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((n) => key(n, () => press(n))),
      field === 'weight' || field === 'metres' ? key('.', () => press('.'), '', { 'aria-label': 'Point' }) : h('i'),
      key('0', () => press('0')),
      key(icon('erase'), () => press('erase'), '', { 'aria-label': 'Erase' }),
      key('Next', next, 'next'),
      key(icon('tick'), () => tick(pad.key, { entry: pad.entry, set: pad.set }), 'go', { 'aria-label': set.done ? 'Take the tick away' : 'Log this set' }),
    ),
  );
}

// ---- menus ----

export const RESTS = [0, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300];
export const restName = (s) => (s === 0 ? 'No rest timer' : R.clock(s));

function setMenu(key, entry, set) {
  leavePad();
  openSheet(() => {
    const e = L.workout(key)?.data.exercises.find((x) => x.key === entry);
    const s = e?.sets.find((x) => x.key === set);
    if (!s) return (closeSheet(), ['']);
    const type = (value) => () => (edit(key, entry, (x) => ((value ? (x.sets.find((y) => y.key === set).type = value) : delete x.sets.find((y) => y.key === set).type), x)), closeSheet());
    const option = (value, name, line) => h('button', { type: 'button', class: 'option', 'aria-pressed': String(s.type === value), onclick: type(value) }, h('b', {}, name), h('small', {}, line));
    return [
      `${e.name}, ${placed(e, s)}`,
      option(undefined, 'Ordinary set', 'Counts for records and totals'),
      option('warmup', 'Warm-up', 'Left out of records and totals'),
      option('drop', 'Drop set', 'Straight on with less weight'),
      option('failure', 'To failure', 'Until no more could be done'),
      button(
        'Delete this set',
        () => {
          const undo = edit(key, entry, (x) => (x.sets = x.sets.filter((y) => y.key !== set)));
          closeSheet();
          say('Set deleted.', undo);
        },
        'danger',
      ),
    ];
  });
}

function restSheet(key, entry) {
  openSheet(() => {
    const e = L.workout(key).data.exercises.find((x) => x.key === entry);
    const now = L.restFor(e);
    const choose = (s) => () => {
      edit(key, entry, (x) => (x.rest = s));
      // The next workout has it too.
      if (L.exercise(e.exercise)) L.set({ rests: { ...L.settings().rests, [e.exercise]: s } });
      closeSheet();
    };
    return [`Rest after ${e.name}`, h('div', { class: 'choices' }, RESTS.map((s) => button(restName(s), choose(s), '', { 'aria-pressed': String(s === now) })))];
  });
}

function noteSheet(key, entry) {
  openSheet(() => {
    const e = L.workout(key).data.exercises.find((x) => x.key === entry);
    return [
      `Note on ${e.name}`,
      h('p', { class: 'hint' }, 'It is there again the next time you do this exercise.'),
      h(
        'form',
        {
          onsubmit: (ev) => {
            ev.preventDefault();
            const note = ev.target.elements.note.value.trim();
            edit(key, entry, (x) => (note ? (x.note = note) : delete x.note));
            closeSheet();
          },
        },
        h('label', { for: 'note' }, 'Note'),
        h('textarea', { id: 'note', name: 'note', rows: 3, maxlength: 500, placeholder: 'Seat at 4, narrow grip', value: e.note ?? '' }),
        h('button', { type: 'submit' }, 'Save note'),
      ),
    ];
  });
}

function entryMenu(key, entry) {
  leavePad();
  openSheet(() => {
    const d = L.workout(key).data;
    const i = d.exercises.findIndex((x) => x.key === entry);
    const e = d.exercises[i];
    if (!e) return (closeSheet(), ['']);
    const below = d.exercises[i + 1];
    const together = below && e.pair && e.pair === below.pair;
    const act = (fn) => () => (closeSheet(), fn());
    const move = (by) => () =>
      L.change(key, (x) => {
        const [it] = x.exercises.splice(i, 1);
        x.exercises.splice(i + by, 0, it);
        return x;
      });
    const unit = L.unitFor(e.exercise);
    const own = L.exercise(e.exercise);
    return [
      e.name,
      h('div', { class: 'two' }, button('Move up', move(-1), '', { disabled: i === 0 }), button('Move down', move(1), '', { disabled: !below })),
      button('Swap for another exercise', act(() => swap(key, entry))),
      e.tracks === 'weight' && button('Add warm-up sets', act(() => warmUps(key, entry))),
      button(`Rest timer: ${restName(L.restFor(e)).toLowerCase()}`, () => restSheet(key, entry)),
      button(e.note ? 'Change the note' : 'Add a note', () => noteSheet(key, entry)),
      below &&
        button(
          together ? `End the superset with ${below.name}` : `Superset with ${below.name}`,
          act(() => L.change(key, (x) => (R.pairUp(x.exercises, i), x))),
        ),
      R.FIELDS[e.tracks].includes('weight') &&
        button(`Use ${unit === 'kg' ? 'pounds' : 'kilograms'} for this exercise`, act(() => L.set({ units: { ...L.settings().units, [e.exercise]: unit === 'kg' ? 'lb' : 'kg' } }))),
      own && button('See its records and how it is done', act(() => (location.hash = L.to('exercise', e.exercise)))),
      button(
        'Take it out of this workout',
        act(() => {
          const undo = L.change(key, (x) => ({ ...x, exercises: x.exercises.filter((y) => y.key !== entry) }));
          say(`${e.name} taken out.`, undo);
        }),
        'danger',
      ),
    ];
  });
}

function swap(key, entry) {
  pickExercise({
    title: 'Swap for',
    word: 'Swap',
    like: L.workout(key).data.exercises.find((x) => x.key === entry)?.exercise,
    done([id]) {
      const to = L.exercise(id);
      let undo;
      const w = L.workout(key).data;
      const old = w.exercises.find((x) => x.key === entry);
      const last = L.lastTime(id, w.start);
      const plan = R.planned({ exercise: id, name: to.name, tracks: to.tracks, pair: old.pair, sets: last?.entry.tracks === to.tracks ? old.sets.map(({ type }) => ({ type })) : old.sets.map(({ type, reps }) => ({ type, reps })) }, last);
      const ticked = R.doneSets(old);
      if (ticked.length) {
        // What was done of the first stays, and the other takes over what is left.
        plan.sets = plan.sets.slice(ticked.length);
        if (!plan.sets.length) plan.sets = R.planned({ exercise: id, name: to.name, tracks: to.tracks, sets: [{}] }, last).sets;
        undo = L.change(key, (x) => ({ ...x, exercises: x.exercises.flatMap((y) => (y.key === entry ? [{ ...y, sets: R.doneSets(y) }, plan] : [y])) }));
      } else undo = L.change(key, (x) => ({ ...x, exercises: x.exercises.map((y) => (y.key === entry ? plan : y)) }));
      say(`${to.name} for today. ${w.routine ? 'The routine stays as it is.' : ''}`.trim(), undo);
    },
  });
}

/** Three sets up to the first working weight: about half, two thirds and four fifths of it. */
function warmUps(key, entry) {
  const e = L.workout(key).data.exercises.find((x) => x.key === entry);
  const top = e.sets.find((s) => R.works(s) && s.weight > 0);
  if (!top) return void say('Type the weight of the first set, then add warm-ups.');
  const unit = L.unitFor(e.exercise);
  const least = L.exercise(e.exercise)?.equipment === 'barbell' ? L.barOf(unit) : 0;
  const grain = unit === 'lb' ? 5 : 2.5;
  const sets = [
    [0.5, 8],
    [0.65, 5],
    [0.8, 3],
  ].map(([part, reps]) => ({ key: R.newKey(), type: 'warmup', weight: Math.max(least, Math.round((R.weightIn(top, unit) * part) / grain) * grain), unit, reps }));
  const undo = edit(key, entry, (x) => (x.sets = [...sets, ...x.sets]));
  say('Three warm-ups added.', undo);
}

export function addTo(key) {
  leavePad();
  pickExercise({
    title: 'Add exercises',
    word: 'Add',
    many: true,
    done(ids) {
      const w = L.workout(key).data;
      const more = ids.map((id) => {
        const { name, tracks } = L.exercise(id);
        return R.planned({ exercise: id, name, tracks }, L.lastTime(id, w.start));
      });
      L.change(key, (x) => ({ ...x, exercises: [...x.exercises, ...more] }));
      requestAnimationFrame(() => document.querySelector(`[data-key="${more[0].key}"]`)?.scrollIntoView({ block: 'start' }));
    },
  });
}

// ---- finishing ----

export function finish(key, at = Date.now()) {
  leavePad();
  openSheet(() => {
    const w = L.workout(key);
    if (!w) return (closeSheet(), ['']);
    const d = w.data;
    const done = R.finished(d, at);
    const { sets, volume } = R.totals(done);
    const left = d.exercises.flatMap((e) => e.sets).filter((s) => !s.done).length;
    const all = done.exercises.reduce((n, e) => n + e.sets.length, 0);
    if (!all) return ['Nothing ticked yet', h('p', { class: 'hint' }, 'A workout is kept once it has a set in it.'), button('Go on', closeSheet, 'go'), button('Throw it away', () => discard(key), 'danger')];
    const routine = d.routine && store(d.routine);
    const strayed = routine && R.strayed(d, routine);
    const unit = L.settings().unit;
    return [
      'Finish the workout?',
      h('dl', { class: 'facts' }, fact('Time', R.lasted(done.end - d.start)), fact(all > sets ? 'Working sets' : 'Sets', String(sets)), volume > 0 && fact('Lifted', `${L.number(R.inUnit(volume, 'kg', unit), 0)} ${unit}`)),
      left > 0 && h('p', { class: 'hint' }, `${L.plural(left, 'set')} without a tick ${left === 1 ? 'is' : 'are'} left out.`),
      h(
        'form',
        {
          onsubmit: (ev) => {
            ev.preventDefault();
            const { name, keep, change } = ev.target.elements;
            const title = name.value.trim() || d.name;
            L.change(key, (x) => ({ ...R.finished(x, at), name: title }));
            const plan = R.asPlan(done.exercises);
            if (keep?.checked) {
              const id = L.store.create('routine', { name: title, exercises: plan });
              L.change(key, (x) => ({ ...x, routine: id }));
            }
            if (change?.checked) L.store.edit(d.routine, (r) => ({ ...r, exercises: plan }));
            closeSheet();
            location.replace(`${L.to('workout', key)}/done`);
          },
        },
        h('label', { for: 'name' }, 'Name'),
        h('input', { id: 'name', name: 'name', maxlength: 80, value: d.name, autocomplete: 'off', enterkeyhint: 'done' }),
        strayed && h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'change' }), `Change the routine ${routine.name} to what I did today`),
        !routine && h('label', { class: 'check' }, h('input', { type: 'checkbox', name: 'keep' }), 'Keep it as a routine to do again'),
        h('button', { type: 'submit', class: 'go big' }, 'Finish workout'),
      ),
      button('Throw it away', () => discard(key), 'danger plain'),
    ];
  });
}
const store = (id) => L.store.get(id);
const fact = (name, value) => h('div', {}, h('dt', {}, name), h('dd', {}, value));
export { fact };
export function discard(key) {
  closeSheet();
  const undo = L.removeWorkout(key);
  if (location.hash.startsWith('#/lift')) location.replace('#/');
  say('Workout thrown away.', () => (undo(), (location.hash = '#/')));
}

// ---- the screen ----

let logged = -Infinity;
/** The big button. A second tap within the moment is a shaking hand, not a second set. */
function log(key, at) {
  if (performance.now() - logged < 700) return;
  logged = performance.now();
  tick(key, at);
}

function row(w, entry, set, last, n, isNext) {
  const unit = L.unitFor(entry.exercise);
  const fields = R.FIELDS[entry.tracks];
  const flag = L.flagOf(w.key, entry, set);
  const number = set.type ? LETTERS[set.type] : String(n);
  const name = set.type ? TYPES[set.type] : `Set ${n}`;
  const cell = (field) => {
    const id = cellId(atOf(entry, set), field);
    const here = pad?.set === set.key && pad.entry === entry.key && pad.field === field;
    return h('input', {
      id,
      class: `cell ${here ? 'here' : ''} ${(here ? pad.text : shown(set, field, unit)).replace(/\D/g, '').length > 4 ? 'long' : ''}`,
      inputmode: 'none',
      autocomplete: 'off',
      enterkeyhint: 'next',
      placeholder: { weight: entry.tracks === 'weight' ? unit : `+${unit}`, reps: 'reps', seconds: '0:00', metres: L.settings().far }[field].replace('+', entry.tracks === 'assisted' ? '−' : '+'),
      'aria-label': `${name}, ${field === 'weight' ? `weight in ${unit}` : field === 'metres' ? `distance in ${L.settings().far}` : NAMES[field].toLowerCase()}`,
      value: here ? pad.text : shown(set, field, unit),
      onfocus: (e) => openPad(w.key, atOf(entry, set), field, e.target),
      oninput: (e) => typed(e.target.value),
      onkeydown: (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          next();
        }
        if (e.key === 'Escape') leavePad();
      },
    });
  };
  return h(
    'li',
    { 'data-key': R.spot(entry, set), class: ['set', set.done && 'done', isNext && 'next', set.type].filter(Boolean).join(' ') },
    button(number, () => setMenu(w.key, entry.key, set.key), 'num', { 'aria-label': `${name}: change its type or delete it` }),
    last
      ? h('button', { type: 'button', class: 'last', 'aria-label': `${L.told(last, entry.tracks, unit, true)} last time. Use it again`, onclick: () => use(w.key, entry.key, set.key, last) }, L.told(last, entry.tracks, unit, true))
      : h('span', { class: 'last none', 'aria-label': 'Nothing last time' }, '–'),
    fields.map(cell),
    button(icon(set.done ? 'tick' : 'box'), () => tick(w.key, atOf(entry, set)), 'tick', { 'aria-label': set.done ? `Take the tick off ${name.toLowerCase()}` : `Tick ${name.toLowerCase()}`, 'aria-pressed': String(!!set.done) }),
    flag && h('strong', { class: 'flag', role: 'status' }, icon('star'), flag),
  );
}
const use = (key, entry, set, last) =>
  edit(key, entry, (e) => {
    const s = e.sets.find((x) => x.key === set);
    if (s.done) return;
    for (const f of [...R.FIELDS[e.tracks], 'unit']) if (last[f] === undefined) delete s[f];
      else s[f] = last[f];
  });

function block(w, entry, next) {
  const last = L.lastTime(entry.exercise, w.data.start);
  const past = R.beside(entry, last?.entry.tracks === entry.tracks ? last : null);
  const group = R.turns(w.data, entry);
  const fields = R.FIELDS[entry.tracks];
  const unit = L.unitFor(entry.exercise);
  let n = 0;
  const heads = { weight: { assisted: `−${unit}`, body: `+${unit}`, time: `+${unit}` }[entry.tracks] ?? unit, reps: 'reps', seconds: 'time', metres: L.settings().far };
  return h(
    'section',
    { class: `exercise ${next?.entry === entry ? 'on' : ''} ${entry.pair ? 'pair' : ''} t-${entry.tracks}`, 'data-key': entry.key, 'aria-label': entry.name },
    h(
      'header',
      {},
      h('div', {}, entry.pair && group.length > 1 && h('small', { class: 'turn' }, `Superset, ${group.indexOf(entry) + 1} of ${group.length}`), h('h2', {}, entry.name), entry.note && h('p', { class: 'note' }, entry.note)),
      h('button', { type: 'button', class: 'square', 'aria-label': `More for ${entry.name}`, onclick: () => entryMenu(w.key, entry.key) }, icon('more')),
    ),
    h('p', { class: 'heads', 'aria-hidden': 'true' }, h('span', {}, 'set'), h('span', {}, 'last'), fields.map((f) => h('span', {}, heads[f])), h('span', {}, '')),
    h('ol', {}, entry.sets.map((s, i) => row(w, entry, s, past[i], R.works(s) ? ++n : 0, next?.set === s))),
    button(
      [icon('plus'), 'Add set'],
      () => {
        const set = R.blankSet(entry);
        edit(w.key, entry.key, (e) => e.sets.push(set));
      },
      'add',
      { 'aria-label': `Add set of ${entry.name}`, disabled: entry.sets.length >= 60 },
    ),
  );
}

function restBar(w, rest) {
  const over = rest.over !== undefined;
  return h(
    'div',
    { class: `rest ${over ? 'is-over' : ''}`, 'data-key': 'rest', role: 'group', 'aria-label': 'Rest' },
    h('div', { class: 'fill' }),
    h('div', { class: 'count' }, h('b', { 'data-clock': 'rest' }, over ? 'Go' : R.clock(rest.left)), h('small', { 'data-clock': 'until' }, over ? `Rest over ${rest.over < 5 ? 'now' : `${R.clock(rest.over)} ago`}` : `Ends at ${L.time(w.data.rest_to)}. Rings only with Iron on the screen`)),
    h('div', { class: 'by' }, !over && button('−15', () => stretch(w.key, -15), '', { 'aria-label': '−15 seconds of rest' }), button('+15', () => stretch(w.key, 15), '', { 'aria-label': '+15 seconds of rest' }), button(over ? 'OK' : 'Skip', () => skip(w.key), '', { 'aria-label': over ? 'OK, put the rest away' : 'Skip the rest' })),
  );
}

/** The workout screen: `{head, main, foot}`. A finished one is corrected on the same screen, without a timer. */
export function liftScreen(key, now) {
  const w = L.workout(key);
  if (!w) return null;
  const d = w.data;
  const live = d.end === undefined;
  if (pad && (pad.key !== key || !setOf(d, pad))) pad = null;
  const next = live ? R.nextUp(d) : null;
  const rest = live ? R.restAt(d, now) : null;
  const resting = rest && next && !(rest.over >= 600);
  const all = d.exercises.flatMap((e) => e.sets);
  const done = all.filter((s) => s.done).length;
  const unit = next && L.unitFor(next.entry.exercise);
  const place = next && placed(next.entry, next.set);
  const lacks = next && R.missing(next.entry.tracks, next.set);
  const label = next && (lacks ? `Type the ${NAMES[lacks].toLowerCase()}` : L.told(next.set, next.entry.tracks, unit));
  return {
    head: [
      h('a', { href: live ? '#/' : L.isOffered(key) ? '#/history' : L.to('workout', key), class: 'square', 'aria-label': 'Back' }, icon('back')),
      h('div', { class: 'title' }, h('h1', {}, d.name), h('p', {}, live ? [h('span', { 'data-clock': 'going' }, R.clock((now - d.start) / 1000)), ` · ${done} of ${L.plural(all.length, 'set')}`] : `${L.day(d.start)} · ${L.plural(done, 'set')}`)),
      live ? button('Finish', () => finish(key), 'solid') : button(L.isOffered(key) ? 'Save' : 'Done', () => tidy(key), 'solid'),
    ],
    main: [
      !live && times(key, d),
      L.isOffered(key) && h('p', { class: 'notice', 'data-key': 'offer' }, 'Not in your log yet. Tap Save if you did it like this. A change to it saves it too.'),
      !live && d.exercises.length > 0 && h('p', { class: 'hint', 'data-key': 'ticks' }, 'Only ticked sets count. Take the tick off one you did not do.'),
      !d.exercises.length && h('div', { class: 'blank' }, h('h2', {}, 'What are you lifting?'), h('p', {}, 'Add the first exercise. What you lifted last time comes with it.')),
      d.exercises.map((e) => block(w, e, next)),
      button([icon('plus'), d.exercises.length ? 'Add exercise' : 'Add exercises'], () => addTo(key), 'wide outline'),
      live && done > 0 && button('Finish workout', () => finish(key), 'wide outline'),
    ],
    foot: pad
      ? drawPad(w)
      : live &&
        d.exercises.length > 0 && [
          resting && restBar(w, rest),
          next
            ? h(
                'button',
                { type: 'button', id: 'log', class: 'go', 'data-key': 'log', onclick: () => log(key, atOf(next.entry, next.set)) },
                h('span', {}, h('small', {}, `${next.entry.name}, ${place}`), h('b', {}, label)),
                icon(lacks ? 'up' : 'tick'),
              )
            : button('All done. Finish workout', () => finish(key), 'go big', { 'data-key': 'end' }),
        ],
  };
}
/** Leaves a corrected workout as one that was finished: with no sets left to tick. */
function tidy(key) {
  leavePad();
  if (!L.workout(key).data.exercises.some((e) => R.doneSets(e).length)) return say('Tick the sets you did first.');
  L.change(key, (d) => R.finished(d, d.end));
  location.hash = L.to('workout', key);
}

function times(key, d) {
  const local = (t) => new Date(t - new Date(t).getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  const EARLY = Date.UTC(1990, 0);
  /** Saved as it is changed, not when it is left: a person goes back, or closes the app, with the field still in hand. */
  const field = (name, id, which, fn) =>
    h(
      'div',
      {},
      h('label', { for: id }, name),
      h('input', {
        type: 'datetime-local',
        id,
        value: local(d[which]),
        onchange(e) {
          const t = new Date(e.target.value).getTime();
          if (t > EARLY) fn(t); // else a year half typed
        },
        onblur: (e) => (e.target.value = local(L.workout(key)?.data[which] ?? d[which])),
      }),
    );
  /** Saved at each letter. Emptied, also a letter at a time, it is called what it was. */
  const rename = ({ target }) => {
    const name = target.value.trim() || target.had;
    if (name !== L.workout(key)?.data.name) L.change(key, (x) => ({ ...x, name }));
  };
  return h(
    'section',
    { class: 'when', 'data-key': 'when' },
    h('div', { class: 'whole' }, h('label', { for: 'title' }, 'Name'), h('input', { id: 'title', maxlength: 80, value: d.name, onfocus: (e) => (e.target.had = d.name), oninput: rename, onblur: (e) => (e.target.value = L.workout(key)?.data.name ?? d.name) })),
    field('Started', 'started', 'start', (t) => L.change(key, (x) => ({ ...x, start: t, end: t + (x.end - x.start) }))),
    field('Ended', 'ended', 'end', (t) => (t < d.start ? say('It cannot end before it starts.') : L.change(key, (x) => ({ ...x, end: t })))),
  );
}

/** The clocks of the screen, between two drawings of it. */
export function tickClocks(now) {
  const put = (name, text) => {
    for (const el of document.querySelectorAll(`[data-clock="${name}"]`)) if (el.textContent !== text) el.textContent = text;
  };
  if (watch) put('watch', R.clock((now - watch) / 1000));
  const w = L.running()[0];
  if (!w) return;
  const going = document.querySelector('[data-clock="going"]');
  if (going) put('going', R.clock((now - w.data.start) / 1000));
  const rest = R.restAt(w.data, now);
  const bar = document.querySelector('.rest');
  if (!rest) return;
  if (bar && (bar.classList.contains('is-over') !== (rest.over !== undefined) || rest.over >= 600)) return render();
  put('rest-line', restWords(rest));
  if (!bar) return;
  if (rest.over === undefined) {
    put('rest', R.clock(rest.left));
    bar.querySelector('.fill').style.transform = `scaleX(${rest.share})`;
  } else put('until', `Rest over ${rest.over < 5 ? 'now' : `${R.clock(rest.over)} ago`}`);
}

/** The screen stays on while a workout goes on, where the phone allows it. */
let asked = false;
export let refused = false;
export async function keepAwake() {
  const want = L.running().length > 0 && L.settings().awake;
  if (want === asked) return;
  asked = want;
  if (want) {
    refused = !(await handroll.wakeLock.request());
    if (refused) render();
  } else handroll.wakeLock.release();
}
addEventListener('pagehide', leavePad);
