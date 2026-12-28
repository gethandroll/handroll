// The first minute: who lives here, which chores there are, and off it goes.
import { $, button, h, say, tooLong, wrong } from './page.js';
import { COLOURS, SHAPES, piece, sign } from './art.js';
import { app, local } from './state.js';
import { dayIn } from './days.js';
import { freePiece } from './people.js';
import { starterChores, starterTiles } from './house.js';
import { count } from './words.js';

const EMPTY = { people: [], mine: 0, step: 1, picked: [], typed: '' };
/** Written down at each step, so a phone that rings in the middle costs nothing. */
const kept = () => ({ ...EMPTY, ...local.get('first') });
const put = (patch, draw = true) => {
  local.set('first', { ...kept(), ...patch });
  if (draw) app.draw();
};

function names(v) {
  const input = h('input', { id: 'first-name', value: v.typed, placeholder: v.people.length ? 'And who else?' : 'Your name', autocomplete: 'off', enterkeyhint: 'enter', key: 'first-name' });
  input.addEventListener('input', () => put({ typed: input.value }, false));
  const add = () => {
    const name = input.value.trim();
    const { people } = kept(); // typed faster than it is drawn, the last name is not in `v` yet
    if (!name) return true;
    if (tooLong(input, 40)) return false;
    if (people.some((p) => p.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return wrong(input, `${name} is there already. Add a letter or a nickname.`), false;
    if (people.length >= 12) return wrong(input, 'Twelve is as many as take turns.'), false;
    input.value = ''; // at once, for a next name that comes before the screen is drawn again
    put({ people: [...people, { name, ...freePiece(people) }], typed: '' });
    $('first-name')?.focus();
    return true;
  };
  return [
    h('div', { id: v.people.length ? undefined : 'empty' }, h('h2', { class: 'opener' }, 'Who lives here?'), h('p', { class: 'lead' }, 'Everybody who takes turns, children as well. Nobody needs an account for it.')),
    h('form', { class: 'add-name', novalidate: true, onsubmit: (e) => (e.preventDefault(), add()) }, h('label', { for: 'first-name', class: 'aside' }, 'Name'), h('div', {}, input), h('button', { type: 'submit' }, sign('add'), 'Add')),
    !v.people.length && h('div', { class: 'crowd waiting', 'aria-hidden': 'true' }, Object.keys(COLOURS).map((colour, i) => piece({ colour, shape: Object.keys(SHAPES)[i] }))),
    v.people.length > 0 &&
      h(
        'ol',
        { class: 'starting' },
        v.people.map((p, i) =>
          h('li', { 'data-c': p.colour }, piece(p), h('b', {}, p.name), button(sign('close'), () => put({ people: v.people.filter((_, k) => k !== i), mine: v.mine === i ? 0 : v.mine > i ? v.mine - 1 : v.mine }), { 'aria-label': `Take ${p.name} out`, key: `drop-${p.name}` })),
        ),
      ),
    v.people.length > 0 &&
      h(
        'fieldset',
        { class: 'choice whos' },
        h('legend', {}, 'Who uses this phone?'),
        h(
          'div',
          {},
          [...v.people.map((p, i) => [i, p.name, p]), [-1, 'Everybody', null]].map(([i, label, p]) =>
            h('label', { 'data-c': p?.colour }, h('input', { type: 'radio', name: 'mine', checked: v.mine === i, onchange: () => put({ mine: i }, false) }), h('span', {}, p ? piece(p) : sign('house'), h('b', {}, label))),
          ),
        ),
      ),
    h('div', { class: 'foot' }, button('Next: the chores', () => {
      if (!add()) return;
      if (!kept().people.length) return wrong($('first-name'), 'Enter a name first.');
      put({ step: 2 });
      scrollTo(0, 0);
    }, { class: 'primary', key: 'next' })),
  ];
}

function chores(v) {
  const picked = new Set(v.picked);
  const go = button('', () => begin(kept()), { class: 'primary', key: 'begin' });
  const label = () => go.replaceChildren(picked.size ? `Begin with ${count(picked.size, 'chore', 'chores')}` : 'Begin with no chores yet');
  label();
  return [
    h('h2', { class: 'opener' }, 'Which chores?'),
    h('p', { class: 'lead' }, 'Tick what is done in your home. Everybody takes turns; change any of it later, and add your own.'),
    starterTiles(picked, () => {
      put({ picked: [...picked] }, false);
      label();
    }),
    h('div', { class: 'foot' }, button([sign('back'), 'Back'], () => put({ step: 1 }), { key: 'back' }), go),
  ];
}

function begin(v) {
  const { store } = app;
  const { timeZone: zone } = Intl.DateTimeFormat().resolvedOptions();
  let week = 1;
  try {
    const locale = new Intl.Locale(navigator.language);
    week = (locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay % 7;
  } catch {}
  store.create('home', { zone, week_start: [0, 1, 6].includes(week) ? week : 1 });
  const ids = v.people.map((p, i) => store.create('person', { ...p, ...(i === v.mine && { account: local.account }) }));
  local.set('shared', v.mine === -1 ? true : null);
  const all = starterChores(new Set(v.picked), ids, dayIn(zone, Date.now()));
  for (const c of all) store.create('chore', c);
  local.set('first', null);
  app.go('today');
  say(all.length ? 'Off you go. Tap Done when it is done.' : 'Add a chore and the turns begin.');
}

export const startTitle = () => ['Rota', `Step ${kept().step} of 2`];
export const startScreen = () => (kept().step === 1 ? names(kept()) : chores(kept()));
