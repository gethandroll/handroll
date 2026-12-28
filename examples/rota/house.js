// The house: who lives in it, every chore, what needs a look, and how this home counts its days.
import { aside, button, choice, finish, h, labelled, say, sheet, warn } from './page.js';
import { picture, piece, sign } from './art.js';
import { app, local, me, nameOf, pieceOf } from './state.js';
import { count, dayName, oddWords, repeatWords } from './words.js';
import { choreForm, choreSheet, ruleText } from './chore.js';
import { WHOSE, awayWords, doneSheet, holderSheet, personForm, personSheet } from './people.js';
import { orderFor } from './home.js';
import { isZone } from './days.js';
import { STARTERS } from './starters.js';

export function houseScreen() {
  const { home } = app;
  const mine = me();
  const chores = [...home.chores.values()].sort((a, b) => (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1));
  const live = chores.filter((c) => c.live);
  const rested = chores.filter((c) => !c.live);
  const left = home.people.filter((p) => !home.lives(p.id, home.today));
  const settings = home.settings?.data;
  return [
    home.odd.length > 0 &&
      h(
        'section',
        { class: 'odd' },
        h('h2', {}, `Needs a look: ${home.odd.length}`),
        h('ul', {}, home.odd.slice(0, 20).map((o) => oddRow(home, o))),
        home.odd.length > 20 && h('p', {}, `And ${home.odd.length - 20} more after these.`),
      ),
    h(
      'section',
      {},
      h('h2', {}, 'Who lives here'),
      h(
        'div',
        { class: 'folk' },
        home.living.map((p) => {
          const now = home.awayOn(p.id, home.today);
          return button([piece(p), h('b', {}, p.name), (now || p.id === mine) && h('small', {}, now ? awayWords(now, home.today) : 'You')], () => personSheet(p.id), { 'data-c': p.colour, class: now ? 'gone' : '', key: `person-${p.id}` });
        }),
        button([sign('add'), h('b', {}, 'Add somebody')], () => personForm(), { class: 'plus', key: 'person-add' }),
      ),
      left.length > 0 && h('details', {}, h('summary', {}, `Lived here before: ${left.length}`), h('div', { class: 'folk' }, left.map((p) => button([piece(p), h('b', {}, p.name)], () => personSheet(p.id), { 'data-c': p.colour, key: `person-${p.id}` })))),
    ),
    h(
      'section',
      {},
      h('h2', {}, live.length ? `Chores: ${live.length}` : 'Chores'),
      h('div', { class: 'two' }, button([sign('add'), h('span', {}, 'Pick from a list')], () => pickSheet(), { class: 'primary', key: 'pick' }), button([sign('edit'), h('span', {}, 'Write one')], () => choreForm(), { key: 'write' })),
      h('ul', { class: 'group' }, live.map((c) => choreRow(c))),
      rested.length > 0 && h('details', {}, h('summary', {}, `Stopped or done for good: ${rested.length}`), h('ul', { class: 'group' }, rested.map((c) => choreRow(c)))),
    ),
    h(
      'section',
      { class: 'plain-tile' },
      h('h2', {}, 'This phone'),
      h('p', {}, mine ? `${nameOf(mine)} uses it.` : local.get('shared') ? 'Everybody uses it.' : 'Nobody has said who uses it.'),
      h('p', {}, WHOSE),
      button(mine || local.get('shared') ? 'Change who uses it' : 'Say who uses it', holderSheet, { key: 'holder' }),
    ),
    h(
      'section',
      { class: 'plain-tile' },
      h('h2', {}, 'This home'),
      h('p', {}, `${settings ? `A day here is a day in ${place(home.zone)}, on every phone.` : 'Nobody has said where this home is, so each phone counts the days by its own clock.'} Weeks begin on ${(settings?.week_start ?? 1) === 0 ? 'Sunday' : settings?.week_start === 6 ? 'Saturday' : 'Monday'}.`),
      button('Change this', homeSheet, { key: 'home' }),
    ),
    h('section', { class: 'plain-tile' }, h('h2', {}, 'How the turns are worked out'), ruleText()),
  ];
}
const place = (zone) => zone.split('/').pop().replaceAll('_', ' ');

function choreRow(c) {
  const { today } = app.home;
  const next = c.due && c.live ? (c.late ? 'late' : dayName(c.due, today)) : '';
  return h(
    'li',
    { class: 'row slim' },
    picture(c.picture),
    button([h('b', {}, c.name), h('span', {}, [c.live ? repeatWords(c.rule, c.start) : c.stopped ? 'Stopped' : 'Done', next && (c.late ? next : `due ${next}`)].filter(Boolean).join(', ')), aside(` ${c.turns.map(nameOf).join(', ')}`)], () => choreSheet(c.id), { class: 'what', key: `chore-${c.id}` }),
    h('span', { class: 'few', 'aria-hidden': 'true' }, c.turns.slice(0, 4).map((p) => piece(pieceOf(p))), c.turns.length > 4 && h('b', {}, `+${c.turns.length - 4}`)),
  );
}

/** Something in the records that makes no sense, with what puts it right. */
function oddRow(home, o) {
  const [title, text] = oddWords(home, o);
  const { id, kind, what, other, record } = o;
  const { data } = record;
  const fix = [];
  if (what === 'namesake') {
    fix.push(button('They are one person', () => app.store.edit(id, { ...data, same_as: other.id }), { key: `one-${id}` }));
    fix.push(button('They are two', () => personForm(id), { key: `two-${id}` }));
  } else if (kind === 'person') fix.push(button('Change', () => personForm(id), { key: `fix-${id}` }));
  else if (kind === 'chore') fix.push(button('Change', () => choreForm(id), { key: `fix-${id}` }));
  else if (kind === 'home') fix.push(button('Change', homeSheet, { key: `fix-${id}` }));
  else {
    if (kind === 'done' && home.dones.some((d) => d.id === id) && what === 'stranger') fix.push(button('Say who', () => doneSheet(id), { key: `fix-${id}` }));
    fix.push(
      button(
        'Delete',
        () => {
          app.store.remove(id);
          say(`${title}: deleted.`, { buttons: [button([sign('undo'), 'Undo'], () => app.store.create(kind, data))] });
        },
        { key: `drop-${id}`, 'aria-label': `Delete: ${title}` },
      ),
    );
  }
  return h('li', {}, h('b', {}, title), h('p', {}, text), h('div', { class: 'two' }, fix));
}

function homeSheet() {
  const { home } = app;
  const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [];
  const v = { zone: home.zone, week_start: home.settings?.data.week_start ?? 1 };
  if (!zones.includes(v.zone)) zones.unshift(v.zone);
  const zone = h('select', { id: 'zone', onchange: () => (v.zone = zone.value) }, zones.map((z) => h('option', { value: z, selected: z === v.zone }, z.replaceAll('_', ' '))));
  sheet(
    'home',
    'This home',
    [
      labelled('Where is it?', zone, 'A day begins and ends by the clock there, also for somebody who is travelling.'),
      choice('A week begins on', 'week', [['1', 'Monday'], ['0', 'Sunday'], ['6', 'Saturday']], String(v.week_start), (x) => (v.week_start = Number(x)), 'inline'),
    ],
    {
      foot: [
        button('Save', () => {
          if (!isZone(v.zone)) return;
          if (home.settings) app.store.edit(home.settings.id, { ...home.settings.data, ...v });
          else app.store.create('home', v);
          finish();
          say(`Days are ${place(v.zone)}’s now.`);
        }, { class: 'primary', key: 'save' }),
      ],
    },
  );
}

// ---- chores to pick from ----

/** The list as tiles to tick. `picked` is a set of names. */
export function starterTiles(picked, onchange, taken = []) {
  return STARTERS.map(([title, chores]) =>
    h(
      'fieldset',
      { class: 'choice starters' },
      h('legend', {}, title),
      h(
        'div',
        {},
        chores.map(([name, pic, points, repeat]) => {
          const have = taken.includes(name.toLowerCase());
          return h(
            'label',
            {},
            h('input', { type: 'checkbox', checked: picked.has(name), disabled: have, onchange: (e) => (e.target.checked ? picked.add(name) : picked.delete(name), onchange()) }),
            h('span', {}, picture(pic), h('b', {}, name), h('small', {}, have ? 'In the rota' : repeatWords({ n: 1, ...repeat }, '2026-01-01'), aside(`, ${count(points, 'point', 'points')}`))),
          );
        }),
      ),
    ),
  );
}

/** The records of the chores picked. Each begins with another person, so the first day is not all one person's. */
export function starterChores(picked, turns, today) {
  const made = [];
  STARTERS.flatMap(([, chores]) => chores)
    .filter(([name]) => picked.has(name))
    .forEach(([name, pic, points, repeat]) => {
      return made.push({ name, picture: pic, points, turns: orderFor(app.home, turns, made), repeat, start: today });
    });
  return made;
}
export function pickSheet() {
  const { home } = app;
  const picked = new Set();
  const taken = [...home.chores.values()].filter((c) => c.live).map((c) => c.name.toLowerCase());
  const add = button('', () => {
    if (!picked.size) return warn('Tick the chores you want first.');
    const all = starterChores(picked, home.living.map((p) => p.id), home.today);
    const born = all.map((c) => app.store.create('chore', c));
    finish();
    say(all.length === 1 ? `${all[0].name} is in the rota.` : `${count(all.length, 'chore is', 'chores are')} in the rota.`, { buttons: [button([sign('undo'), 'Undo'], () => born.map((id) => app.store.remove(id)).every(Boolean) && say('They are out again.'))] });
  }, { class: 'primary', key: 'add' });
  const label = () => add.replaceChildren(picked.size ? `Add ${count(picked.size, 'chore', 'chores')}` : 'Add');
  label();
  sheet('pick', 'Pick chores', [h('p', { class: 'hint' }, 'Everybody takes turns in them, and you can change anything afterwards.'), starterTiles(picked, label, taken)], { foot: [add] });
}
