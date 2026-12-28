// Who lives here: a person up close, their piece, their days away, who this phone is for; and putting right who did what.
import { $, button, choice, finish, h, hush, labelled, say, sheet, tooLong, wrong } from './page.js';
import { COLOURS, SHAPES, piece, picture, sign } from './art.js';
import { form, formNamed } from './forms.js';
import { addDays, between, isDay } from './days.js';
import { period, score, taken as counted } from './home.js';
import { people } from './acts.js';
import { accountOf, app, local, me, nameOf, pieceOf } from './state.js';
import { capital, count, dayName, dayWords, listed, sinceName, whose } from './words.js';
import { choreSheet } from './chore.js';
import { timeOf } from './today.js';

/** Takes something back, and says so only where it went back: somebody else may have changed it since, which the notes say. */
const undo = (fn, words) => button([sign('undo'), 'Undo'], () => (fn() === false ? hush() : say(words)), { key: 'undo' });

// ---- who this phone is for ----

export const WHOSE =
  'The piece on a Done button is whoever it will count for. On your own phone that is you, also when it is the turn of somebody who has Rota on a phone of their own. For somebody without one, such as a child, it is them. On a phone for everybody it is whoever’s turn it is.';

/** Asked until it is answered: then a tap on Done knows who "I" is. */
const taken = (p) => p.account !== null && p.account !== local.account && app.accounts.some((a) => accountOf(a.id) === p.account && !a.left);
/** Everybody who could be the one with this phone. Whoever has said so on a phone of their own is not taken from it here. */
const mightBe = (tap) => {
  const others = app.home.living.filter(taken);
  return [
    people(tap, { except: others.map((p) => p.id), label: (p) => `I am ${p.name}` }),
    others.length > 0 && h('p', { class: 'hint' }, `${listed(others.map((p) => p.name))} ${others.length === 1 ? 'has' : 'have'} a phone already.`),
  ];
};
export function chooseHolder() {
  return h(
    'section',
    { class: 'ask' },
    h('h2', {}, 'Who are you?'),
    h('p', {}, 'Then this phone shows your turns first, and one tap says that you did it.'),
    mightBe(iAm),
    button('Everybody uses this one', shareIt, { key: 'everybody' }),
  );
}
export function iAm(id) {
  local.set('shared', null);
  for (const p of app.home.living) {
    if (p.id !== id && p.account === local.account) app.store.edit(p.id, { ...p.record.data, account: undefined });
  }
  const p = pieceOf(id);
  if (p.account !== local.account) app.store.edit(id, { ...p.record.data, account: local.account });
  say(h('div', { class: 'said-line' }, piece(p), h('p', {}, h('b', {}, `Hello, ${p.name}.`), h('span', {}, ' Your turns come first here.'))));
  app.draw();
}
function shareIt() {
  local.set('shared', true);
  say('This one is for everybody: Done counts for whoever’s turn it is.');
  app.draw();
}
export function holderSheet() {
  const mine = me();
  sheet('holder', 'Who uses this phone?', [
    h('p', {}, mine ? `It is ${whose(nameOf(mine))}. Your turns come first, and Done says “I did it”.` : 'On a phone or a tablet for everybody, Done counts for whoever’s turn it is.'),
    mightBe((id) => (finish(), iAm(id))),
    h('div', { class: 'acts' }, button([sign('house'), h('span', {}, 'Everybody uses this one')], () => (finish(), shareIt()), { key: 'everybody', 'aria-pressed': String(!mine && local.get('shared') === true) })),
    h('p', { class: 'hint' }, WHOSE),
  ]);
}

// ---- a person ----

export const awayWords = (a, today) => {
  const from = a.from <= today ? '' : `from ${dayName(a.from, today)} `;
  return `${from ? `Away ${from}` : 'Away '}${a.to ? `until ${dayName(a.to, today)}` : 'until they are back'}`;
};

export function personSheet(id) {
  const { home } = app;
  const p = pieceOf(id);
  if (!p) return finish();
  const { today } = home;
  const now = home.awayOn(id, today);
  const aways = home.aways.filter((a) => a.person === id && (!a.to || a.to >= addDays(today, -30))).sort((a, b) => (a.from < b.from ? -1 : 1));
  const week = score(home, period(home, 'week')).rows.find((r) => r.person.id === id) ?? { points: 0, times: 0 };
  const theirs = [...home.chores.values()].filter((c) => c.now && c.turn.person === id);
  const change = (patch, words) => () => {
    const made = app.store.edit(id, { ...p.record.data, ...patch });
    finish();
    say(words, { buttons: [made && undo(() => app.store.revert(made), `${p.name} is as before.`)].filter(Boolean) });
  };
  const back = () => {
    // Back today: the days away end yesterday, or never were if they began today.
    const made = now.from < today ? app.store.edit(now.id, { ...now.record.data, to: addDays(today, -1) }) : null;
    if (!made && !app.store.remove(now.id)) return finish();
    const data = now.record.data;
    finish();
    say(`${p.name} is back, and owes nothing.`, { buttons: [undo(() => (made ? app.store.revert(made) : app.store.create('away', data)), `${p.name} is away again.`)] });
  };
  sheet(
    'person',
    p.name,
    [
      h(
        'div',
        { class: 'face', 'data-c': p.colour },
        piece(p),
        h(
          'div',
          {},
          h('p', { class: 'when' }, p.left && p.left <= today ? `Left ${dayWords(p.left, { day: 'numeric', month: 'long', year: 'numeric' })}` : now ? awayWords(now, today) : theirs.length ? `To do now: ${theirs.map((c) => c.name).join(', ')}` : 'Nothing to do now'),
          h('p', {}, `This week ${count(week.points, 'point', 'points')}, ${count(week.times, 'chore', 'chores')}`),
        ),
      ),
      h(
        'section',
        {},
        h('h3', {}, 'Days away'),
        h('p', { class: 'hint' }, 'The others take the turns, and nothing is owed for them.'),
        aways.length > 0 &&
          h(
            'ul',
            { class: 'plain' },
            aways.map((a) =>
              h(
                'li',
                { class: 'line' },
                h('span', {}, `${dayWords(a.from, { weekday: 'short', day: 'numeric', month: 'short' })} to ${a.to ? dayWords(a.to, { weekday: 'short', day: 'numeric', month: 'short' }) : 'not known yet'}`),
                button('Change', () => awayForm(a.id), { 'aria-label': `Change the days away from ${dayWords(a.from, { day: 'numeric', month: 'long' })}`, key: `away-${a.id}` }),
              ),
            ),
          ),
        h('div', { class: 'acts' }, now && button([sign('done'), `${p.name} is back`], back, { key: 'back' }), button([sign('away'), h('span', {}, 'Add days away')], () => awayForm(null, id), { key: 'away' })),
      ),
      h(
        'div',
        { class: 'acts more' },
        taken(p) && button([sign('close'), h('span', {}, `${p.name} has no phone with Rota any more`)], change({ account: undefined }, `${p.name} can be marked from any phone now.`), { key: 'unlink' }),
        p.left && p.left <= today
          ? button([sign('house'), h('span', {}, `${p.name} lives here again`)], change({ left: undefined }, `${p.name} lives here again.`), { key: 'again' })
          : button([sign('close'), h('span', {}, `${p.name} does not live here any more`)], change({ left: today }, `${p.name} has left. What they did still counts.`), { key: 'left' }),
      ),
    ],
    { foot: [button([sign('edit'), 'Change name, colour or shape'], () => personForm(id), { key: 'edit' })], tint: p.colour },
  );
}

/** The first piece nobody has: another colour and another shape for each, so neither is needed to tell two apart. */
export function freePiece(taken) {
  const colours = Object.keys(COLOURS);
  const shapes = Object.keys(SHAPES);
  const all = shapes.flatMap((_, k) => colours.map((colour, i) => ({ colour, shape: shapes[(i + k) % shapes.length] })));
  const rare = (list, key, x) => list.filter((p) => p[key] === x).length;
  return all.toSorted((a, b) => rare(taken, 'colour', a.colour) + rare(taken, 'shape', a.shape) - rare(taken, 'colour', b.colour) - rare(taken, 'shape', b.shape))[0];
}

export function personForm(id) {
  const { home } = app;
  const p = id && pieceOf(id);
  const others = home.living.filter((o) => o.id !== id);
  const record = p ? p.record.data : { name: '', ...freePiece(others) };
  form('person-form', id ?? null, p ? `Change ${p.name}` : 'Somebody new', {
    start: record,
    label: p ? 'Save' : 'Add',
    build: (v, set) => {
      const name = h('input', { id: 'person-name', value: v.name, autocomplete: 'off', placeholder: 'Leo', enterkeyhint: 'done' });
      name.addEventListener('input', () => set({ name: name.value }));
      const twin = others.find((o) => o.colour === v.colour && o.shape === v.shape);
      return [
        h('div', { class: 'big-piece', 'data-c': v.colour }, piece(v)),
        labelled('Name', name),
        choice('Colour', 'colour', Object.entries(COLOURS).map(([c, label]) => [c, label, null, { 'data-c': c }]), v.colour, (colour) => set({ colour }, true), 'colours'),
        choice('Shape', 'shape', Object.entries(SHAPES).map(([shape, label]) => [shape, label, piece({ colour: v.colour, shape })]), v.shape, (shape) => set({ shape }, true), 'shapes'),
        twin && h('p', { class: 'hint' }, `${twin.name} has this very piece. Another shape tells you apart.`),
        !p && home.chores.size > 0 && h('p', { class: 'hint' }, 'They take turns in every chore that everybody shares, and begin level with the others.'),
      ];
    },
    save: (v, was, el) => {
      const name = v.name.trim();
      const input = el.querySelector('#person-name');
      if (!name) return wrong(input, 'Enter a name, like “Leo”.'), false;
      if (tooLong(input, 40)) return false;
      if (others.some((o) => o.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return wrong(input, `There is a ${name} already. Add a letter or a nickname.`), false;
      if (p) {
        const made = app.store.edit(id, { ...v, name }, was);
        return say(`${name}: changed.`, { buttons: [made && undo(() => app.store.revert(made), `${p.name} is as before.`)].filter(Boolean) });
      }
      const all = home.living.map((o) => o.id);
      const born = app.store.create('person', { name, colour: v.colour, shape: v.shape });
      for (const c of home.chores.values())
        if (all.length > 1 && all.every((o) => c.turns.includes(o))) app.store.edit(c.id, { ...c.record.data, turns: [...(c.record.data.turns ?? []), born] });
      say(h('div', { class: 'said-line' }, piece(v), h('p', {}, h('b', {}, `${name} lives here now.`))));
    },
  });
}
formNamed('person-form', personForm);

const dateField = (id, label, value, on, hint) => {
  const input = h('input', { id, type: 'date', value: value ?? '' });
  input.addEventListener('input', () => on(input.value));
  return labelled(label, input, hint);
};
export function awayForm(id, person) {
  const { home } = app;
  const a = id && home.aways.find((x) => x.id === id);
  const who = a?.person ?? person;
  if (!pieceOf(who)) return finish();
  form('away-form', id ?? null, `${whose(nameOf(who))} days away`, {
    more: person,
    start: a ? a.record.data : { person: who, from: home.today, to: '' },
    build: (v, set) => [
      h('div', { class: 'pair' }, dateField('from', 'First day away', v.from, (from) => set({ from })), dateField('to', 'Last day away', v.to, (to) => set({ to }), 'Leave it empty if you do not know.')),
      a && button([sign('close'), 'Delete these days'], () => {
        const data = a.record.data;
        finish();
        if (!app.store.remove(id)) return;
        say('Those days away are deleted.', { buttons: [undo(() => app.store.create('away', data), 'They are back.')] });
      }, { key: 'delete' }),
    ],
    save: (v, was, el) => {
      const at = (x) => el.querySelector(`#${x}`);
      if (!isDay(v.from)) return wrong(at('from'), 'Choose a day.'), false;
      if (v.to && (!isDay(v.to) || v.to < v.from)) return wrong(at('to'), 'Choose the first day away or a later one.'), false;
      const want = { ...v, to: v.to || undefined };
      const made = a ? app.store.edit(id, want, was) : { born: app.store.create('away', want) };
      const days = v.to ? between(v.from, v.to) + 1 : 0;
      say(`${nameOf(who)} is away${days ? ` for ${count(days, 'day', 'days')}` : ''}, ${v.from <= home.today ? 'since' : 'from'} ${sinceName(v.from, home.today)}. The others take the turns.`, {
        buttons: [made && undo(() => (made.born ? app.store.remove(made.born) : app.store.revert(made)), 'As it was.')].filter(Boolean),
      });
    },
  });
}
formNamed('away-form', awayForm);

// ---- what was done, put right ----

const whoField = (v, set, label = 'Who did it?') =>
  choice(label, 'by', app.home.people.filter((p) => app.home.lives(p.id, app.home.today) || p.id === v.by).map((p) => [p.id, p.name, piece(p), { 'data-c': p.colour }]), v.by, (by) => set({ by }), 'whos');

export function doneSheet(id) {
  const { home } = app;
  const d = home.dones.find((x) => x.id === id);
  if (!d) return finish();
  const name = d.chore?.name ?? 'A chore that is gone';
  form('done-form', id, name, {
    start: { ...d.record.data, by: d.by, points: d.points },
    build: (v, set) => [
      h('div', { class: 'face' }, picture(d.chore?.picture), h('div', {}, h('p', { class: 'when' }, capital(dayName(d.day, home.today))), h('p', {}, [timeOf(d), count(d.points, 'point', 'points')].filter(Boolean).join(', ')))),
      !d.counts && h('p', { class: 'note' }, `This does not count: the same turn is there for ${d.first.by ? nameOf(d.first.by) : 'somebody'} already${timeOf(d.first) ? `, done at ${timeOf(d.first)}` : ''}.`),
      !d.counts && button([sign('add'), 'It was done twice: count both'], () => (countBoth(d), finish()), { key: 'both' }),
      once(v, set, () => moved(v), id),
      whoField(v, set),
      dateField('day', 'On which day?', v.day, (day) => set({ day, asked: false })),
    ],
    save: (v, was, el, set) => {
      const day = el.querySelector('#day');
      if (!isDay(v.day) || v.day > home.today) return wrong(day, 'Choose today or a day before.'), false;
      if (!v.by) return wrong(el.querySelector('.whos div'), 'Choose who did it.'), false;
      const want = v.day === was.day ? { ...v, asked: undefined } : moved(v);
      if (v.day !== was.day && !want.again && counted(app.home, want, id)) return set({ asked: true }, true), false;
      const made = app.store.edit(id, want, { ...was, by: d.record.data.by, points: d.record.data.points });
      if (!made) return say('It is as it was.');
      say(`${name}: ${nameOf(v.by)} did it, ${dayName(v.day, home.today)}.`, { buttons: [undo(() => app.store.revert(made), 'It is as it was.')] });
    },
    extra: h(
      'div',
      { class: 'acts more' },
      button(
        [sign('close'), 'It was not done: delete'],
        () => {
          const { data } = d.record;
          finish();
          if (!app.store.remove(id)) return;
          say(`${name}: deleted.`, { buttons: [undo(() => app.store.create('done', data), 'It counts again.')] });
        },
        { key: 'delete' },
      ),
      d.chore && button([sign('on'), h('span', {}, `See ${d.chore.name}`)], () => choreSheet(d.chore.id), { key: 'see' }),
    ),
  });
}
formNamed('done-form', doneSheet);
export const countBoth = (d) => app.store.edit(d.id, { ...d.record.data, again: true });

/** On another day the time of the tap says nothing, nor which day it was due on. */
const moved = ({ asked, at, due, nth, ...v }) => v;
/** Asked where the turn of that day is done already: what is there stays, and this is one time more or a mistake. */
function once(v, set, data, id) {
  if (!v.asked) return null;
  const there = counted(app.home, data(), id);
  if (!there) return null;
  const at = timeOf(there);
  const more = () => {
    set({ again: true });
    $('form').requestSubmit();
  };
  return h(
    'div',
    { class: 'note', id: 'once', role: 'alert' },
    h('p', {}, `${there.by ? nameOf(there.by) : 'Somebody'} did it ${dayName(there.day, app.home.today)}${at ? ` at ${at}` : ''}, and that counts already. Was it done once more?`),
    h('div', { class: 'two' }, button('Yes, count both', more, { key: 'more' }), button('No, leave it', () => (finish(), say('Nothing was changed.')), { key: 'no' })),
  );
}

/** Something done and not marked at the time. */
export function logDone(chore) {
  const c = app.home.chores.get(chore);
  if (!c) return finish();
  const { today } = app.home;
  const entry = ({ by, day, again }) => ({ chore, by, day, points: c.points, ...(c.turns.length && { turns: c.turns }), ...(again && { again }) });
  form('log-form', chore, `${c.name}, done on another day`, {
    start: { by: me() ?? '', day: addDays(today, -1) },
    about: null,
    label: 'Add',
    build: (v, set) => [once(v, set, () => entry(v)), whoField(v, set), dateField('day', 'On which day?', v.day, (day) => set({ day, asked: false }))],
    save: (v, was, el, set) => {
      if (!v.by) return wrong(el.querySelector('.whos div'), 'Choose who did it.'), false;
      if (!isDay(v.day) || v.day > today) return wrong(el.querySelector('#day'), 'Choose today or a day before.'), false;
      if (!v.again && counted(app.home, entry(v))) return set({ asked: true }, true), false;
      const id = app.store.create('done', entry(v));
      say(`${c.name}: ${nameOf(v.by)} did it, ${dayName(v.day, today)}.`, { buttons: [undo(() => app.store.remove(id), 'Taken back.')] });
    },
  });
}
formNamed('log-form', logDone);
