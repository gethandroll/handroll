// The first screen: whose turn it is, for what, and Done.
import { aside, button, h } from './page.js';
import { field, picture, piece, sign } from './art.js';
import { board, comingUp } from './home.js';
import { doneButton } from './acts.js';
import { app, me, nameOf, pieceOf, shared } from './state.js';
import { dayName, dueWords, listed, whose } from './words.js';
import { choreSheet } from './chore.js';
import { chooseHolder, doneSheet } from './people.js';
import { giveGoal, goalLine } from './score.js';

const open = (id) => () => choreSheet(id);

/** The next turns as squares of a board, whoever's it is now standing in front. */
export function track(chore, most = 6) {
  const next = comingUp(app.home, chore, { most }).filter((x) => x.turn.person);
  if (chore.turns.length < 2 || next.length < 2) return null;
  const names = next.map((x) => nameOf(x.turn.person));
  return h(
    'div',
    { class: 'track' },
    aside(`The next turns, as it looks now: ${listed(names)}.`),
    h('ol', { 'aria-hidden': 'true' }, next.map((x) => h('li', {}, piece(pieceOf(x.turn.person))))),
  );
}

/** The one card in front: my turn, or on a shared phone the one that is due first. */
function hero(chore, mine) {
  const { person } = chore.turn;
  const p = pieceOf(person);
  return h(
    'section',
    { class: 'hero', 'data-c': p?.colour ?? 'sky', 'aria-labelledby': 'hero-name' },
    field(p, 'behind'),
    h('div', { class: 'stage', 'aria-hidden': 'true' }, picture(chore.picture), p && piece(p, 'big')),
    h(
      'div',
      { class: 'words' },
      h('p', { class: 'turn' }, person ? (mine ? 'Your turn' : `${whose(nameOf(person))} turn`) : 'Nobody is home for this'),
      h('h2', { id: 'hero-name' }, h('button', { type: 'button', class: 'name', onclick: open(chore.id), key: `open-${chore.id}` }, chore.name)),
      h('p', { class: chore.late ? 'when late' : 'when' }, dueWords(chore, app.home.today)),
    ),
    track(chore),
    doneButton(chore, { big: true }),
  );
}

/** One chore as a row of tiles: its picture, its name and whose turn it is, and Done. */
function row(chore) {
  const { person } = chore.turn;
  return h(
    'li',
    { class: 'row' },
    picture(chore.picture),
    button(
      [
        h('b', {}, chore.name),
        h('span', { class: 'whose' }, person && piece(pieceOf(person)), h('span', {}, `${person ? nameOf(person) : chore.turns.length ? 'Nobody is home' : 'Nobody yet'}${chore.now ? '' : `, ${dayName(chore.due, app.home.today)}`}`)),
        chore.late > 0 && h('span', { class: 'when late' }, dueWords(chore, app.home.today)),
      ],
      open(chore.id),
      { class: 'what', key: `open-${chore.id}` },
    ),
    chore.now && doneButton(chore),
  );
}
const group = (title, chores, className = '') => chores.length > 0 && h('section', { class: `group ${className}` }, h('h2', {}, title), h('ul', {}, chores.map(row)));

/** Nothing left for now: everybody's piece on the board together. */
function clear(title, text) {
  return h('section', { class: 'clear' }, h('div', { class: 'crowd', 'aria-hidden': 'true' }, app.home.living.map((p) => piece(p))), h('h2', {}, title), text && h('p', {}, text));
}

/** A goal that is reached is news for everybody, until its reward was given. */
const reached = (g) =>
  h('section', { class: 'reached', 'aria-label': 'A goal is reached' }, h('div', { class: 'crowd', 'aria-hidden': 'true' }, (g.person ? [pieceOf(g.person)] : app.home.living).map((p) => piece(p))), h('h2', {}, `${g.name}: reached!`), h('p', {}, goalLine(g)), giveGoal(g));

export function todayScreen() {
  const { home } = app;
  const mine = me();
  const b = board(home, mine);
  const out = [];
  if (!mine && !shared() && home.living.length) out.push(chooseHolder());

  for (const g of home.goals) if (!g.given && g.got >= g.points) out.push(reached(g));

  let rest = b.now;
  const front = b.now[0];
  if (front && (!mine || front.turn.person === mine)) {
    out.push(hero(front, front.turn.person === mine));
    rest = b.now.slice(1);
  } else {
    const { next } = b;
    const when = next ? `Next for ${mine ? 'you' : nameOf(next.turn.person)}: ${next.chore.name}, ${dayName(next.day, home.today)}.` : b.planned ? 'As it looks now, no turn of the next two weeks is yours.' : 'Nothing is planned for the next two weeks.';
    if (home.chores.size === 0) out.push(clear('No chores yet', 'Pick some and the turns begin.'), button([sign('add'), 'Pick chores'], () => app.go('house', 'add'), { class: 'go', key: 'pick' }));
    else if (b.now.length) out.push(clear('Nothing for you now', when));
    else out.push(clear('All done for today', when));
  }
  const own = (c) => mine && c.turn.person === mine;
  out.push(
    group('Yours as well', rest.filter(own)),
    group(mine ? 'The others today' : front ? 'Also today' : 'Today', rest.filter((c) => !own(c))),
    group('When needed', b.needed),
    group('Coming up', b.soon),
  );
  if (b.done.length) {
    out.push(
      h(
        'section',
        { class: 'group was' },
        h('h2', {}, `Done today: ${b.done.length}`),
        h('ul', {}, b.done.map((d) => doneRow(d))),
      ),
    );
  }
  return out;
}

const clock = new Map();
/** The time something was done, by the home's clock. */
export function timeOf(d) {
  if (!d.timed) return '';
  const { zone } = app.home;
  if (!clock.has(zone)) clock.set(zone, new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone }));
  return clock.get(zone).format(d.at);
}
/** Something that was done, to be put right with a tap. */
export function doneRow(d) {
  const name = d.chore?.name ?? 'A chore that is gone';
  const facts = [d.by ? nameOf(d.by) : 'Somebody not in the list', timeOf(d)].filter(Boolean).join(', ');
  return h(
    'li',
    { class: d.counts ? 'row slim' : 'row slim not' },
    picture(d.chore?.picture),
    button(
      [
        h('b', {}, name),
        h('span', { class: 'whose' }, d.by && piece(pieceOf(d.by)), h('span', {}, facts)),
        !d.counts && h('span', { class: 'when' }, `Not counted: ${d.first.by ? whose(nameOf(d.first.by)) : 'another'} is for the same turn`),
      ],
      () => doneSheet(d.id),
      { class: 'what', key: `was-${d.id}` },
    ),
    h('span', { class: 'pts' }, d.counts ? `+${d.points}` : '0', aside(` ${d.points === 1 ? 'point' : 'points'}`)),
  );
}
