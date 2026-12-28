// The books on this phone as the screens see them: those of the person here, each with the look of its spine, worked out once for
// each change; what this phone keeps for itself; and what is said of a save that has not arrived.
import { handroll } from '/_handroll/client.js';
import { bookOf, count, surname } from './books.js';
import { lookOf } from './look.js';
import { button, h } from './page.js';
import { createStore } from './store.js';

const storage = (() => {
  try {
    return localStorage;
  } catch {
    return null; // not allowed: books are kept only while the app is open, and it says so
  }
})();
/** What this phone remembers of how it was left. With no storage it forgets. */
export const local = {
  get(name) {
    try {
      return JSON.parse(storage.getItem(`spines.${name}`));
    } catch {
      return null;
    }
  },
  set(name, value) {
    try {
      if (value === null) storage.removeItem(`spines.${name}`);
      else storage.setItem(`spines.${name}`, JSON.stringify(value));
    } catch {}
  },
};

let listener = () => {};
let asked = false;
let turn = 0; // goes up with every change
const changed = () => {
  turn++;
  if (asked) return;
  asked = true;
  // Once for all that changed together. A page nobody sees is drawn when it is looked at.
  requestAnimationFrame(() => {
    asked = false;
    listener();
  });
};
export const onChange = (fn) => (listener = fn);
export const redraw = changed;

export const store = createStore({ app: 'spines', kinds: ['book', 'year'], changed, storage });

/** Whether the app knows whose shelf this is. Until then none is shown: this phone may have been somebody else's yesterday. */
export const known = () => store.state().sure;
/** What a person typed and did not save, and how they last filled something in: under their name, so that nobody else is offered it. */
export const own = {
  get: (name) => (known() ? local.get(`${name}.${store.who().person}`) : null),
  set: (name, value) => known() && local.set(`${name}.${store.who().person}`, value),
};

const made = new Map(); // id → {key, book}
let [bookTurn, bookList] = [-1, []];
/** The books of the person here. Everybody in the app has a shelf of their own; what the owner's agent writes is the owner's. */
export function books() {
  if (bookTurn === turn) return bookList;
  bookTurn = turn;
  if (!known()) return (bookList = []);
  bookList = store
    .all('book')
    .filter(store.mine)
    .map((r) => {
      const key = r.pending ? r.data : r.version;
      const before = made.get(r.id);
      if (before?.key === key) return before.book;
      const book = bookOf(r);
      book.look = lookOf(book);
      book.surname = surname(book.author);
      book.sign = `${book.title}|${book.surname}|${Object.values(book.look).join()}`;
      made.set(r.id, { key, book });
      return book;
    });
  return bookList;
}
export const bookBy = (id) => books().find((b) => b.id === id);
export const yearRecords = () => (known() ? store.all('year').filter(store.mine) : []);

// ---- how the saves stand ----

/** In a word or two, for the top of the screen. */
export function standing() {
  const { reached, sure } = store.state();
  const waiting = store.waiting();
  if (waiting) return `${count(waiting, 'change')} not sent yet`;
  return reached === false && sure ? 'No signal' : '';
}
const FIELDS = { status: 'where it stands', page: 'the page', percent: 'how far', log: null, rating: 'the stars', thoughts: 'what you thought', place: 'its place on the pile', spine: 'its look', started: 'when you began', finished: 'when you ended', goal: 'the goal', lent: 'who has it' };
function named(op) {
  if (op.kind === 'year') return op.data?.year ? `your goal for ${op.data.year}` : 'your goal for the year';
  const title = op.data?.title ?? op.fields?.title ?? store.get('book', op.id)?.data.title ?? op.seen?.title;
  const book = title ? `“${title}”` : 'a book';
  if (op.do === 'remove') return `taking ${book} away`;
  if (op.do === 'create') return book;
  const now = Object.keys(op.fields).filter((f) => JSON.stringify(op.fields[f] ?? null) !== JSON.stringify(op.was?.[f] ?? null));
  const what = [...new Set(now.map((f) => (f in FIELDS ? FIELDS[f] : f)))].filter(Boolean);
  return `${what.join(', ') || 'a change'} of ${book}`;
}
/** What the person must know, above everything else. */
export function notices() {
  const { signedOut, problem, unkept } = store.state();
  const say = (key, words, ...ways) => h('div', { class: 'notice', key }, h('p', {}, words), ways.length ? h('div', { class: 'row' }, ways) : null);
  const unclaimed = store.unclaimed();
  const unsent = store.unsent();
  return [
    signedOut && say('out', 'You are signed out on this phone. What you add is kept here and sent once you sign in.', h('a', { href: '/install' }, 'Sign in')),
    problem && say('problem', `Your books could not be read: ${problem}`, button('Try again', 'reload')),
    unkept && say('unkept', 'This phone has no room to keep your last changes. Leave the app open until they are sent.'),
    unsent > 60 && say('many', `${count(unsent, 'book')} still to send. About ${Math.ceil(unsent / 110)} minutes with the app open. They are safe on this phone, and it goes on whenever you open it.`),
    unclaimed.length > 0 && say('unclaimed', `${count(unclaimed.length, 'change was', 'changes were')} made here before the app knew who you are.`, button(unclaimed.length === 1 ? 'It is mine' : 'They are mine', 'claim', { 'data-id': 'yes' }), button('Not mine', 'claim', { 'data-id': 'no' })),
    store.failed().map((op) => {
      const both = op.failed.code === 'changed';
      return say(
        `failed ${op.op}`,
        `Not saved: ${named(op)}. ${op.failed.code === 'gone' ? 'It was taken away on another phone.' : both ? 'It was changed on another phone too.' : op.failed.message}`,
        op.failed.code !== 'gone' && button(both ? 'Use mine' : 'Try again', 'retry', { 'data-id': op.op, key: `r${op.op}` }),
        button(both ? 'Keep the other' : 'Let it go', 'give-up', { 'data-id': op.op, key: `g${op.op}` }),
      );
    }),
  ];
}
export function failedOp(id) {
  return store.failed().find((op) => op.op === id);
}

handroll.on('change', () => store.load());
handroll.on('auth-required', () => store.identify());
addEventListener('online', () => (store.identify(), store.load()));
addEventListener('storage', (e) => store.heard(e.key));
document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? store.flush() : store.drain()));
addEventListener('pagehide', () => store.flush());
