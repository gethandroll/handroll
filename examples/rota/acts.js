// What a tap does: done, for somebody else, passed on, and taken back. Each says at once who it stood for, with the way to
// change that beside it.
import { h, aside, button, calm, hush, listMoved, meant, say, sheet, finish } from './page.js';
import { picture, piece, sign } from './art.js';
import { SAME, doer, tapFor } from './home.js';
import { app, look, me, nameOf, pieceOf } from './state.js';
import { capital, count, dayName, nextWords, whose } from './words.js';

const iso = () => new Date().toISOString();
const line = (chore, who, title, more) =>
  h('div', { class: 'said-line' }, picture(chore.picture), who && piece(pieceOf(who)), h('p', {}, h('b', {}, title), more && h('span', {}, ' ', more)));

/** Everybody at home as pieces to tap, with their names. */
export const people = (tap, { except = [], label = (p) => p.name } = {}) =>
  h(
    'div',
    { class: 'people' },
    app.home.living.filter((p) => !except.includes(p.id)).map((p) => button([piece(p), h('span', {}, p.name)], () => tap(p.id), { 'aria-label': label(p), key: `who-${p.id}`, 'data-c': p.colour })),
  );

/** `by` did a chore: the turn it is due on, or with `again` one time more. Without `by`, whoever the button says. */
export function markDone(id, { by, again = false, from = null } = {}) {
  if (!meant()) return;
  const home = look();
  const chore = home.chores.get(id);
  if (!chore) return;
  const who = by ?? doer(home, chore, me());
  if (!who) return askWho(chore, { again });
  // On two phones, or with two taps, one wash of the dishes would be two. A minute later it is asked about.
  if (chore.due === null && chore.last && !again && home.now - chore.last.at < SAME) {
    const ago = Math.max(0, Math.round((home.now - chore.last.at) / 60_000));
    return say(line(chore, chore.last.by, `${chore.last.by ? nameOf(chore.last.by) : 'Somebody'} did this ${ago ? `${count(ago, 'minute', 'minutes')} ago` : 'just now'}.`, 'Was it done once more since?'), {
      buttons: [button('Yes, once more', () => markDone(id, { by, again: true }), { key: 'more' }), button('No', () => say('Nothing was added.'), { key: 'no' })],
    });
  }
  const data = { chore: id, by: who, day: home.today, at: iso(), points: chore.points, turns: chore.turns, ...(again ? { again: true } : tapFor(home, chore)) };
  if (!data.turns.length) delete data.turns;
  if (from) burst(from);
  finish(); // the chore's own sheet, which would lie over the message
  const made = app.store.create('done', data, { mine: !by && who === me() });
  listMoved();
  tellDone(made, data);
}

function tellDone(id, data) {
  const chore = look().chores.get(data.chore);
  const name = chore?.name ?? 'It';
  say(line(chore ?? {}, data.by, `${name}: ${nameOf(data.by)} did it.`, `${count(data.points, 'point', 'points')}. ${chore ? nextWords(app.home, chore) : ''}`), {
    buttons: [
      app.home.living.length > 1 && button(`Not ${nameOf(data.by)}`, () => changeWho(id, data), { key: 'who' }),
      button([sign('undo'), 'Undo'], () => takeBack(id, data), { key: 'undo' }),
    ],
  });
}

/** Whoever really did it, in one more tap. */
function changeWho(id, data) {
  say(h('p', {}, h('b', {}, 'Who did it?')), {
    stay: 30_000,
    buttons: [
      people(
        (by) => {
          const next = { ...data, by };
          app.store.edit(id, next, data);
          tellDone(id, next);
        },
        { except: [data.by], label: (p) => `${p.name} did it` },
      ),
    ],
  });
}
/** Nobody's turn and nobody's phone: a tap asks. */
function askWho(chore, options) {
  sheet('who', 'Who did it?', people((by) => (finish(), setTimeout(() => markDone(chore.id, { ...options, by }))), { label: (p) => `${p.name} did it` }));
}

function takeBack(id, data) {
  if (!app.store.remove(id, data)) return hush(); // somebody changed it since, and the notes say so
  listMoved();
  const home = look();
  const chore = home.chores.get(data.chore);
  const after = !chore ? '' : data.due && chore.covered >= data.due ? 'It was done again since, so it is not due.' : chore.turn.person ? `It is ${whose(nameOf(chore.turn.person))} turn.` : '';
  say(line(chore ?? {}, null, 'Taken back.', after));
}

/** Passes a turn on: to whoever is next, or to somebody by name. `person` is whose it was. */
export function pass(chore, due, person, to) {
  const id = app.store.create('skip', { chore: chore.id, person, ...(due && { due }), ...(to && { to }), at: iso() });
  listMoved();
  const home = look();
  const now = home.chores.get(chore.id);
  const next = to ?? (due === now.due ? now.turn.person : null);
  const when = due && due > home.today ? `${capital(dayName(due, home.today))}’s` : 'This one';
  const round = due === now.due && now.turn.why === 'round';
  const title = round ? `Everybody passed: it is back to ${nameOf(next)}.` : next ? `${when} is ${whose(nameOf(next))} now.` : `${nameOf(person)} passed.`;
  say(line(now, next, title, round || now.rule.how === 'once' ? '' : `${nameOf(person)} is due again sooner.`), {
    buttons: [
      button(
        [sign('undo'), 'Undo'],
        () => {
          if (!app.store.remove(id)) return hush();
          listMoved();
          say(`The turn is ${whose(nameOf(person))} again.`);
        },
        { key: 'undo' },
      ),
    ],
  });
}

/** Whom a tap on Done counts for and why, where that is not plainly whose turn it is; nothing where it is. */
export function doneWhy(chore) {
  const mine = me();
  const { person } = chore.turn;
  if (!mine || !person || person === mine) return '';
  return pieceOf(person).account
    ? `${nameOf(person)} has Rota on a phone of their own, so Done here says that you did it.`
    : `${nameOf(person)} has no phone with Rota, so Done here says that ${nameOf(person)} did it.`;
}
/** What the Done button says before it is tapped. */
export function doneLabel(chore) {
  const who = doer(app.home, chore, me());
  if (!who) return ['Done', null];
  return [who === me() ? 'I did it' : `${nameOf(who)} did it`, who];
}
/** A button that marks a chore done in one tap, with the piece of whoever it will count for. */
export function doneButton(chore, { big = false } = {}) {
  const [says, who] = doneLabel(chore);
  return h(
    'button',
    { type: 'button', class: big ? 'done big' : 'done', key: `done-${chore.id}`, onclick: (e) => markDone(chore.id, { from: e.currentTarget }) },
    h('span', { class: 'word' }, sign('done'), 'Done', aside(` ${chore.name}. `)),
    h('span', { class: 'by' }, who && piece(pieceOf(who)), big ? says : aside(says)),
  );
}

/** Paper shapes fly up from the button. */
function burst(el) {
  if (calm.matches || !el.isConnected) return;
  const { left, top, width } = el.getBoundingClientRect();
  const box = h('div', { class: 'burst', 'aria-hidden': 'true' });
  for (let i = 0; i < 14; i++) {
    const bit = h('i', { 'data-c': ['red', 'yellow', 'sky', 'pink', 'blue', 'orange'][i % 6], class: ['disc', 'peak', 'block'][i % 3] });
    bit.style.left = `${left + (width * (i + 0.5)) / 14}px`;
    bit.style.top = `${top}px`;
    box.append(bit);
    const x = (Math.random() - 0.5) * 160;
    const y = -90 - Math.random() * 170;
    bit.animate(
      [{ transform: 'none', opacity: 1 }, { transform: `translate(${x}px, ${y}px) rotate(${x * 4}deg)`, opacity: 1, offset: 0.6, easing: 'ease-in' }, { transform: `translate(${x * 1.2}px, ${y + 90}px) rotate(${x * 6}deg)`, opacity: 0 }],
      { duration: 750 + i * 12, easing: 'cubic-bezier(.1,.8,.4,1)', fill: 'forwards' },
    );
  }
  document.body.append(box);
  setTimeout(() => box.remove(), 1000);
}
