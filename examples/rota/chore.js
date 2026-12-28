// A chore up close: whose turn it is and why, what can be done about it, and its form.
import { button, choice, finish, h, labelled, openSheet, say, sheet, tooLong, wrong } from './page.js';
import { PICTURES, picture, piece, sign } from './art.js';
import { form, formNamed } from './forms.js';
import { addDays, isDay } from './days.js';
import { comingUp, doer, orderFor, tapFor } from './home.js';
import { doneButton, doneWhy, markDone, pass, people } from './acts.js';
import { app, me, nameOf, pieceOf } from './state.js';
import { RULE, RULE_MORE, WEEKDAYS, capital, count, dayName, dueWords, repeatWords, standing, whose, why } from './words.js';
import { pictureFor } from './starters.js';
import { doneRow } from './today.js';
import { logDone } from './people.js';

const iso = () => new Date().toISOString();

/** The rule of the turns, to read. */
export const ruleText = () => [h('p', {}, RULE), h('dl', { class: 'rule' }, RULE_MORE.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v))))];

// ---- the chore ----

/** `slot` is a turn still to come, from the plan: then the sheet is about that one. */
export function choreSheet(id, slot) {
  const { home } = app;
  const chore = home.chores.get(id);
  if (!chore) return finish();
  const plan = comingUp(home, chore, { most: slot ? 60 : 6 });
  const coming = (slot && plan.find((x) => x.due === slot)) || null;
  const turn = coming?.turn ?? chore.turn;
  const due = coming ? coming.due : chore.due;
  const { person } = turn;
  const later = due !== null && due > home.today;
  const mine = me();
  const act = (fn) => () => (finish(), fn());
  const others = home.living.filter((p) => p.id !== person && !home.awayOn(p.id, turn.day));
  const first = !coming || coming === plan[0];
  const own = doer(home, chore, mine);

  const actions = [];
  if (chore.live && first && chore.now) actions.push(doneButton(chore, { big: true }));
  if (chore.live && first && later)
    actions.push(
      // Done early already, there is only a time more: a turn further on is not done before the next one has been.
      tapFor(home, chore).due && button([sign('done'), h('span', {}, `Done early${own ? `, by ${own === mine ? 'me' : nameOf(own)}` : ''}`)], act(() => markDone(id)), { class: 'primary', key: 'early' }),
      chore.rule.how !== 'once' && button([sign('add'), h('span', {}, 'Done once more, besides')], act(() => markDone(id, { again: true })), { key: 'extra' }),
    );
  if (chore.live && chore.turns.length > 1 && person) actions.push(button([sign('pass'), h('span', {}, `${nameOf(person)} passes`)], act(() => pass(chore, due, person)), { key: 'pass' }));
  if (chore.live && person && others.length) actions.push(button([sign('on'), h('span', {}, 'Give this turn to somebody')], act(() => giveTo(chore, due, person, others)), { key: 'give' }));
  if (chore.live && first && chore.now && home.living.length > 1) actions.push(button([sign('done'), h('span', {}, 'Somebody else did it')], act(() => someone(chore)), { key: 'someone' }));

  const next = plan.filter((x) => x.turn.person).slice(0, 6);
  const past = chore.dones.slice(-5).reverse();
  const spread = Math.max(1, ...chore.turns.map((p) => Math.abs((chore.state.level.get(p) ?? 0) / 27_720)));
  sheet(
    'chore',
    chore.name,
    [
      h(
        'div',
        { class: 'face' },
        picture(chore.picture),
        h(
          'div',
          {},
          h('p', { class: chore.late && first ? 'when late' : 'when' }, coming && !first ? capital(dayName(due, home.today)) : dueWords(chore, home.today)),
          h('p', {}, chore.over ? '' : repeatWords(chore.rule, chore.start)),
          h('p', {}, count(chore.points, 'point', 'points')),
        ),
      ),
      chore.note && h('p', { class: 'note' }, chore.note),
      chore.live && h('div', { class: 'why', 'data-c': pieceOf(person)?.colour ?? 'sky' }, person && piece(pieceOf(person)), h('div', {}, h('h3', {}, person ? (person === mine ? 'Your turn' : `${whose(nameOf(person))} turn`) : 'Nobody’s turn'), h('p', {}, why(home, chore, turn)))),
      h('div', { class: 'acts' }, actions),
      chore.live && first && doneWhy(chore) && h('p', { class: 'hint' }, doneWhy(chore)),
      chore.live &&
        next.length > 1 &&
        h(
          'section',
          {},
          h('h3', {}, 'The next turns'),
          h('ol', { class: 'path' }, next.map((x) => h('li', {}, piece(pieceOf(x.turn.person)), h('span', {}, nameOf(x.turn.person)), x.due && h('small', {}, x.late ? 'Late' : capital(dayName(x.day, home.today)))))),
          h('p', { class: 'hint' }, 'A plan. It changes with what is done, and with days away.'),
        ),
      chore.live &&
        chore.turns.length > 1 &&
        chore.state.n > 0 &&
        h(
          'section',
          {},
          h('h3', {}, 'Who is ahead of their share'),
          h(
            'ul',
            { class: 'levels' },
            chore.turns.map((p) => {
              const by = (chore.state.level.get(p) ?? 0) / 27_720 / spread;
              const bar = h('i', { 'data-c': pieceOf(p).colour });
              bar.style.left = `${by < 0 ? 50 + by * 50 : 50}%`;
              bar.style.width = `${Math.abs(by) * 50}%`;
              return h('li', {}, piece(pieceOf(p)), h('span', {}, nameOf(p)), h('span', { class: 'bar', 'aria-hidden': 'true' }, bar), h('small', {}, `${count(chore.state.did.get(p) ?? 0, 'time', 'times')}, ${standing(chore.turn.state, p)}`));
            }),
          ),
          h('details', {}, h('summary', {}, 'How the turns are worked out'), ruleText()),
        ),
      past.length > 0 && h('section', {}, h('h3', {}, 'Done lately'), h('ul', { class: 'plain' }, past.map((d) => doneRow(d)))),
    ],
    {
      foot: [button([sign('edit'), 'Change'], () => choreForm(id), { key: 'edit' }), button([sign('add'), 'Done on another day'], () => logDone(id), { key: 'log' })],
      closed: () => {},
    },
  );
  sheetOf = { id, slot };
}
let sheetOf = null;
/** Draws the chore that is open again, after a change. */
export function refreshChore() {
  if (openSheet() === 'chore' && sheetOf) choreSheet(sheetOf.id, sheetOf.slot);
}

function giveTo(chore, due, person, others) {
  const away = app.home.living.filter((p) => !others.includes(p) || p.id === person).map((p) => p.id);
  sheet('give', `Who takes it for ${nameOf(person)}?`, people((to) => (finish(), pass(chore, due, person, to)), { except: away, label: (p) => `Give it to ${p.name}` }));
}
function someone(chore) {
  sheet('who', `Who did it?`, people((by) => (finish(), markDone(chore.id, { by })), { label: (p) => `${p.name} did it` }));
}

// ---- its form ----

const WAYS = [
  ['daily', 'Every day'],
  ['weeks', 'On days of the week'],
  ['months', 'On a day of the month'],
  ['days', 'Every few days'],
  ['after', 'Some days after it was last done'],
  ['once', 'Once'],
  ['needed', 'When somebody sees it is needed'],
];
/** What the form asks, from a chore's record and back. */
const fieldsOf = (d, today) => {
  const { how = 'days', n = 1, days = [], date } = d.repeat ?? {};
  const start = isDay(d.start) ? d.start : today;
  return {
    name: d.name ?? '',
    picture: d.picture ?? '',
    points: d.points ?? 1,
    turns: d.turns ?? [],
    way: how === 'days' && n === 1 ? 'daily' : how,
    n: String(how === 'days' && n === 1 ? 3 : how === 'after' && !d.repeat ? 7 : n),
    days: days.length ? days : [new Date(`${start}T12:00:00Z`).getUTCDay()],
    date: String(date ?? Number(start.slice(8))),
    start,
    note: d.note ?? '',
  };
};
const repeatFrom = (v) => {
  const n = Number(v.n);
  if (v.way === 'daily') return { how: 'days', n: 1 };
  if (v.way === 'weeks') return { how: 'weeks', n, days: [...v.days].sort() };
  if (v.way === 'months') return { how: 'months', n, date: Number(v.date) };
  if (v.way === 'days' || v.way === 'after') return { how: v.way, n };
  return { how: v.way };
};
const sameList = (a, b) => a.length === b.length && a.every((x, i) => x === b[i]);

export function choreForm(id, more) {
  const { home } = app;
  const chore = id && home.chores.get(id);
  const record = chore?.record.data ?? { turns: orderFor(home, home.living.map((p) => p.id)), points: 1, repeat: { how: 'days', n: 1 }, start: home.today, ...more };
  const known = (turns) => turns.map((p) => home.who(p)).filter((p, i, all) => p && home.lives(p, home.today) && all.indexOf(p) === i);
  form('chore-form', id ?? null, chore ? `Change ${chore.name}` : 'New chore', {
    more,
    start: { ...fieldsOf({ ...record, turns: known(record.turns ?? []) }, home.today), touched: false, base: record },
    label: chore ? 'Save' : 'Add chore',
    build: (v, set) => [nameField(v, set, chore), whenFields(v, set), turnsField(v, set, chore), effort(v, set), pictureField(v, set), noteField(v, set)],
    save: (v, was, el) => save(id, v, was, el),
    extra: chore ? extras(chore) : [],
  });
}
formNamed('chore-form', choreForm);

function nameField(v, set, chore) {
  const input = h('input', { id: 'chore-name', value: v.name, placeholder: 'Clean the oven', autocomplete: 'off', enterkeyhint: 'done' });
  input.addEventListener('input', () => {
    set({ name: input.value });
    if (v.touched || chore) return;
    const guess = pictureFor(input.value);
    if (guess !== v.picture) {
      set({ picture: guess });
      const radio = document.querySelector(`#form input[name=picture][value=${guess}]`);
      if (radio) radio.checked = true;
    }
  });
  return labelled('What is it called?', input);
}
const number = (id, value, on, max) => {
  const input = h('input', { id, inputmode: 'numeric', value, maxlength: 3, autocomplete: 'off', class: 'small', 'data-max': max });
  input.addEventListener('input', () => on(input.value));
  return input;
};
function whenFields(v, set) {
  const way = h('select', { id: 'way', onchange: () => set({ way: way.value, n: { days: '3', after: '7' }[way.value] ?? '1', moved: true }, true) }, WAYS.map(([value, label]) => h('option', { value, selected: value === v.way }, label)));
  const out = [labelled('When does it come?', way)];
  const changed = (patch, again) => set({ ...patch, moved: true }, again);
  if (v.way === 'weeks')
    out.push(
      h(
        'fieldset',
        { class: 'choice week', id: 'week' },
        h('legend', {}, 'On'),
        h(
          'div',
          {},
          [1, 2, 3, 4, 5, 6, 0].map((d) =>
            h(
              'label',
              {},
              h('input', { type: 'checkbox', checked: v.days.includes(d), 'aria-label': WEEKDAYS[d], onchange: (e) => changed({ days: e.target.checked ? [...v.days, d] : v.days.filter((x) => x !== d) }) }),
              h('span', { 'aria-hidden': 'true' }, h('b', {}, WEEKDAYS[d].slice(0, 2))),
            ),
          ),
        ),
      ),
      labelled('Every how many weeks?', number('every', v.n, (n) => changed({ n }), 52)),
    );
  if (v.way === 'months')
    out.push(
      h('div', { class: 'pair' }, labelled('Day of the month', number('month-day', v.date, (date) => changed({ date }), 31)), labelled('Every how many months?', number('every', v.n, (n) => changed({ n }), 24))),
      Number(v.date) > 28 && h('p', { class: 'hint' }, 'In a shorter month it is the last day.'),
    );
  if (v.way === 'days') out.push(labelled('Every how many days?', number('every', v.n, (n) => changed({ n }), 365)));
  if (v.way === 'after') out.push(labelled('How many days after?', number('every', v.n, (n) => changed({ n }), 365), 'Counted from the day it was last done, so it never piles up.'));
  if (v.way !== 'needed') {
    const start = h('input', { id: 'start', type: 'date', value: v.start, required: true });
    start.addEventListener('input', () => set({ start: start.value, picked: true }));
    out.push(labelled(v.way === 'once' ? 'On which day?' : 'From which day?', start));
  }
  return out;
}
function turnsField(v, set, chore) {
  const { home } = app;
  const inTurn = v.turns.filter((p) => home.person.has(p));
  const rest = home.living.filter((p) => !inTurn.includes(p.id));
  const swap = (i, j) => {
    const turns = [...inTurn];
    [turns[i], turns[j]] = [turns[j], turns[i]];
    set({ turns }, true);
  };
  const before = chore?.turns.filter((p) => inTurn.includes(p)) ?? [];
  const again = chore?.state.n > 0 && !sameList(before, inTurn.filter((p) => before.includes(p)));
  return h(
    'fieldset',
    { class: 'turns', id: 'turns', tabindex: '-1' },
    h('legend', {}, 'Who takes turns?'),
    h(
      'ol',
      {},
      inTurn.map((p, i) =>
        h(
          'li',
          {},
          piece(pieceOf(p)),
          h('span', {}, nameOf(p)),
          inTurn.length > 1 && button(sign('up'), () => swap(i, i - 1), { 'aria-label': `Move ${nameOf(p)} up`, key: `up-${p}`, disabled: i === 0 }),
          inTurn.length > 1 && button(sign('down'), () => swap(i, i + 1), { 'aria-label': `Move ${nameOf(p)} down`, key: `down-${p}`, disabled: i === inTurn.length - 1 }),
          button(sign('close'), () => set({ turns: inTurn.filter((x) => x !== p) }, true), { 'aria-label': `Take ${nameOf(p)} out of the turns`, key: `out-${p}` }),
        ),
      ),
    ),
    rest.length > 0 && h('div', { class: 'people' }, rest.map((p) => button([piece(p), h('span', {}, p.name)], () => set({ turns: [...inTurn, p.id] }, true), { 'aria-label': `Add ${p.name} to the turns`, 'data-c': p.colour, key: `in-${p.id}` }))),
    h(
      'p',
      { class: 'hint' },
      again
        ? `The order is another one, so the turns begin again, level, with ${nameOf(inTurn[0])}. Points stay.`
        : inTurn.length === 1
          ? `Always ${whose(nameOf(inTurn[0]))}.`
          : inTurn.length
            ? 'It goes round in this order while everybody has done their share.'
            : 'Nobody yet.',
    ),
  );
}
const EFFORT = ['Quick', 'Easy', 'Some work', 'Hard work', 'A big job'];
const effort = (v, set) =>
  choice(
    'How much work is it?',
    'points',
    EFFORT.map((label, i) => [i + 1, label, h('i', { class: 'num', 'aria-hidden': 'true' }, String(i + 1))]),
    v.points,
    (points) => set({ points }),
    'effort',
  );
const pictureField = (v, set) =>
  choice(
    'Its picture',
    'picture',
    Object.entries(PICTURES).map(([key, [, label]]) => [key, label, picture(key)]),
    v.picture || pictureFor(v.name),
    (p) => set({ picture: p, touched: true }),
    'pictures',
  );
function noteField(v, set) {
  const note = h('textarea', { id: 'chore-note', rows: 3, placeholder: 'The mop is behind the door' }, v.note);
  note.addEventListener('input', () => set({ note: note.value }));
  return labelled('A note, if it needs one', note);
}

function save(id, v, was, el) {
  const at = (key) => el.querySelector(`#${key}`);
  const name = v.name.trim();
  if (!name) return wrong(at('chore-name'), 'Give it a name, like “Clean the oven”.'), false;
  if (tooLong(at('chore-name'), 60) || tooLong(at('chore-note'), 500)) return false;
  if (['weeks', 'months', 'days', 'after'].includes(v.way)) {
    const every = at('every');
    const n = Number(v.n);
    if (!/^\d+$/.test(String(v.n).trim()) || n < 1 || n > Number(every.dataset.max)) return wrong(every, `Enter a whole number from 1 to ${every.dataset.max}.`), false;
  }
  if (v.way === 'weeks' && !v.days.length) return wrong(at('week').querySelector('div'), 'Choose at least one day.'), false;
  if (v.way === 'months' && !(Number(v.date) >= 1 && Number(v.date) <= 31 && /^\d+$/.test(String(v.date).trim()))) return wrong(at('month-day'), 'Enter a day from 1 to 31.'), false;
  if (v.way !== 'needed' && !isDay(v.start)) return wrong(at('start'), 'Choose a day.'), false;
  if (!v.turns.length) return wrong(at('turns').querySelector('.hint'), 'Choose at least one person.'), false;
  const { home } = app;
  const chore = id && home.chores.get(id);
  // A new rule counts from today, unless another day was chosen: nothing is late for days when it was not asked for.
  const start = v.moved && !v.picked && v.start < home.today ? home.today : v.start;
  const base = was.base;
  const want = { ...base, name, picture: v.picture || pictureFor(name), points: v.points, start, note: v.note.trim() || undefined };
  if (v.moved || !id) want.repeat = repeatFrom(v);
  // Only somebody added, taken out or moved is a change of the turns: people the form could not show stay in it.
  if (!id || !sameList(v.turns, was.turns)) want.turns = v.turns;
  if (chore) {
    const both = was.turns.filter((p) => v.turns.includes(p));
    if (chore.state.n && !sameList(both, v.turns.filter((p) => both.includes(p)))) want.fresh = iso();
    const made = app.store.edit(id, want, base);
    if (!made) return say(`${name} is as it was.`);
    return say(`${name}: changed.`, { buttons: [button([sign('undo'), 'Undo'], () => app.store.revert(made) && say(`${name} is as it was.`))] });
  }
  const born = app.store.create('chore', want);
  say(`${name} is in the rota.`, { buttons: [button([sign('undo'), 'Undo'], () => app.store.remove(born) && say(`${name} is out again.`))] });
}

/** What is done to a chore as a whole. */
function extras(chore) {
  const change = (patch, words) => () => {
    const made = app.store.edit(chore.id, { ...chore.record.data, ...patch });
    finish();
    say(words, { buttons: [made && button([sign('undo'), 'Undo'], () => app.store.revert(made) && say(`${chore.name} is as it was.`))].filter(Boolean) });
  };
  const { today } = app.home;
  return h(
    'div',
    { class: 'acts more' },
    chore.stopped || chore.over
      ? button([sign('add'), 'Bring it back'], change({ stopped: undefined, start: chore.over ? addDays(today, 1) : today }, `${chore.name} is back.`), { key: 'back' })
      : button([sign('close'), 'Stop this chore'], change({ stopped: today }, `${chore.name} has stopped. What was done still counts.`), { key: 'stop' }),
    chore.state.n > 0 && chore.turns.length > 1 && button([sign('undo'), 'Begin the turns again, all level'], change({ fresh: iso() }, `The turns begin again with ${nameOf(chore.turns[0])}. Points stay.`), { key: 'fresh' }),
    !chore.dones.length &&
      button(
        [sign('close'), 'Delete this chore'],
        () => {
          const data = chore.record.data;
          finish();
          if (!app.store.remove(chore.id)) return;
          say(`${chore.name} is deleted.`, { buttons: [button([sign('undo'), 'Undo'], () => (app.store.create('chore', data), say(`${chore.name} is back.`)))] });
        },
        { key: 'delete' },
      ),
  );
}
