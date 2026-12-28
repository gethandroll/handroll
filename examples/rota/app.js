// Rota: chores that take turns. This file starts it, listens to Handroll and to the clock, and draws the frame. What is true
// is worked out in home.js, days.js and turns.js, kept in store.js, and shown by today.js, ahead.js, score.js and house.js.
import { handroll } from '/_handroll/client.js';
import { $, button, h, hush, listMoved, putAway, redraw, setUpSheet, whenFree } from './page.js';
import { piece, quilt, sign } from './art.js';
import { createStore, handOver } from './store.js';
import { whoIsIt, write } from './api.js';
import { resume } from './forms.js';
import { board } from './home.js';
import { dayIn, hourIn } from './days.js';
import { accountOf, app, local, look, me, nameOf, pieceOf, shared } from './state.js';
import { count, dayWords } from './words.js';
import { notes, told } from './notes.js';
import { holderSheet } from './people.js';
import { refreshChore } from './chore.js';
import { startScreen, startTitle } from './start.js';
import { todayScreen } from './today.js';
import { aheadScreen } from './ahead.js';
import { scoreScreen } from './score.js';
import { houseScreen, pickSheet } from './house.js';

const TABS = { today: ['Today', todayScreen], ahead: ['Ahead', aheadScreen], score: ['Score', scoreScreen], house: ['House', houseScreen] };

/** All the records, on this phone: there before the first answer, on a connection that hangs too. */
const shelf = (() => {
  let db;
  const run = async (mode, act) => {
    db ??= new Promise((resolve, reject) => {
      const open = indexedDB.open('rota', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('shelf');
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error);
    });
    const request = act((await db).transaction('shelf', mode).objectStore('shelf'));
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  };
  return { get: () => run('readonly', (s) => s.get('records')), set: (value) => run('readwrite', (s) => s.put(value, 'records')) };
})();

const storage = (() => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
})();
const lock = (fn) => (navigator.locks ? navigator.locks.request('rota.send', fn) : fn());

let queued = 0; // drawing asked for and not yet done
const draw = () => {
  cancelAnimationFrame(queued);
  queued = requestAnimationFrame(() => whenFree(paint));
};
app.draw = draw;
const store = (app.store = createStore(handroll, {
  write,
  storage,
  shelf,
  lock,
  channel: typeof BroadcastChannel === 'function' ? new BroadcastChannel('rota') : null,
  changed: draw,
  told: (...facts) => {
    look();
    told(...facts);
    hush(); // what was said when it was tapped is not how it ended
    draw();
  },
  stranger: () => setTimeout(whoIsHere, 1000),
}));

// ---- the frame ----

let order = ''; // what the first screen listed, to know when it has moved under a finger
let signedOut = false;
let day = null;

const starting = () => app.home.people.length === 0 && app.home.chores.size === 0;

function paint() {
  look();
  const first = store.ready && starting();
  document.body.dataset.tab = first ? 'start' : app.tab;
  frame(first);
  alerts();
  const main = $('main');
  if (!store.ready) {
    redraw(
      main,
      store.failure
        ? h('section', { class: 'clear' }, h('h2', {}, 'The rota did not load'), h('p', {}, signedOut ? 'This phone is signed out.' : 'There was no answer.'), button('Try again', () => store.read(), { class: 'primary', key: 'again' }))
        : h('p', { class: 'lead', id: 'empty' }, 'Setting out the board.'),
    );
    return;
  }
  const typed = main.querySelector('#first-name');
  if (first && typed && typed === document.activeElement && main.dataset.first === JSON.stringify(local.get('first')?.people ?? [])) return; // nothing is drawn over a name being typed
  main.dataset.first = JSON.stringify(local.get('first')?.people ?? []);
  redraw(main, first ? startScreen() : TABS[app.tab][1]());
  if (app.tab === 'today' && !first) {
    const b = board(app.home, me());
    const now = [...b.now, ...b.needed].map((c) => c.id).join();
    if (now !== order) listMoved();
    order = now;
    // The count on the icon is what waits for whoever holds the phone.
    const mine = me();
    handroll.badge.set(Math.min(9999, b.now.filter((c) => !mine || c.turn.person === mine).length));
  }
  refreshChore();
}

function frame(first) {
  const { home } = app;
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  // A phone in another zone is told whose days it sees, when the clocks there differ from its own.
  const away = home.zone !== timeZone && new Date(home.now).toLocaleTimeString('en-GB', { timeZone: home.zone }) !== new Date(home.now).toLocaleTimeString('en-GB');
  const place = away ? `, ${home.zone.split('/').pop().replaceAll('_', ' ')} time` : '';
  const [title, under] = first
    ? startTitle()
    : app.tab === 'today'
      ? [dayWords(home.today, { weekday: 'long' }), `${dayWords(home.today, { day: 'numeric', month: 'long' })}${place}`]
      : [TABS[app.tab][0], { ahead: 'The next two weeks', score: 'Who did how much', house: `${count(home.living.length, 'person', 'people')}, ${count([...home.chores.values()].filter((c) => c.live).length, 'chore', 'chores')}` }[app.tab]];
  if ($('title').textContent !== title) $('title').textContent = title;
  $('under').textContent = store.ready ? under : '';
  const seed = `${home.today}${first ? '' : app.tab}`;
  if (day !== seed) {
    day = seed;
    $('top-quilt').replaceChildren(quilt(seed, 40, 3));
  }
  const mine = me();
  const holder = $('holder');
  holder.hidden = first || !home.living.length;
  redraw(holder, mine ? piece(pieceOf(mine)) : sign('house'));
  if (mine) holder.dataset.c = pieceOf(mine).colour;
  else delete holder.dataset.c;
  holder.setAttribute('aria-label', mine ? `This phone is ${pieceOf(mine).name}’s. Change who uses it` : shared() ? 'Everybody uses this phone. Change who uses it' : 'Say who uses this phone');
  $('tabs').hidden = first || !store.ready;
  if (!$('tabs').childElementCount)
    $('tabs').append(...Object.entries(TABS).map(([id, [label]]) => h('button', { type: 'button', 'data-tab': id, onclick: () => app.go(id) }, sign(id), h('span', {}, label))));
  for (const b of $('tabs').children) {
    if (b.dataset.tab === app.tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(document.body).getPropertyValue('--ground').trim());
}

const plenty = (n) => count(n, 'change', 'changes');
let since = 0; // since when changes have waited: a moment on a good connection is not worth a word
function alerts() {
  const waiting = store.waiting();
  since = waiting ? since || Date.now() : 0;
  const slow = waiting && Date.now() - since > 2500;
  if (waiting && !slow) setTimeout(draw, 2600);
  const only = `${plenty(waiting)} ${waiting === 1 ? 'is' : 'are'} on this phone only, and sent by ${waiting === 1 ? 'itself' : 'themselves'}`;
  let text = '';
  if (signedOut) text = waiting ? `${plenty(waiting)} ${waiting === 1 ? 'waits' : 'wait'} on this phone.` : '';
  else if (!navigator.onLine) text = waiting ? `No signal. ${only} when it is back.` : 'No signal. This is how it was when this phone last read it.';
  else if (slow) text = `Not sent yet. ${only} soon.`; // a phone can think that it is online and get no answer
  if ($('status').textContent !== text) $('status').textContent = text;
  $('auth').hidden = !signedOut;
  redraw($('notes'), store.ready ? notes() : []);
}

app.go = (tab, then) => {
  if (tab !== app.tab) {
    app.tab = tab;
    history.replaceState(null, '', tab === 'today' ? '/' : `/#${tab}`);
    hush();
  }
  scrollTo(0, 0);
  paint();
  if (then === 'add') pickSheet();
};
const fromHash = () => (Object.hasOwn(TABS, location.hash.slice(1)) ? location.hash.slice(1) : 'today');

// ---- who is here ----

const LAST = 'rota.last';
const holder = () => ({ account: local.account, person: me(), name: nameOf(me()) });
let asking = 0;
let misses = 0;
/** Asks who is signed in, until there is an answer: before it, changes are kept and nothing is sent. */
async function whoIsHere() {
  clearTimeout(asking);
  try {
    const { me: account, people, person } = await whoIsIt();
    app.accounts = people ?? [];
    misses = 0;
    look();
    const was = holder();
    const now = accountOf(account?.id);
    if (now !== local.account) {
      // Somebody else is signed in now: what the last one was typing is theirs, and waits for them.
      putAway();
      hush();
      local.is(now);
      if (store.ready) resume();
    } else local.is(now);
    signedOut = false;
    try {
      storage?.setItem(LAST, local.account);
    } catch {}
    const is = holder();
    await store.iam(local.account, person, (op, all) => handOver(op, was, is, all));
    draw();
  } catch (error) {
    if (error.status === 401) signedOut = true;
    else if (!store.sure) asking = setTimeout(whoIsHere, Math.min(60_000, 5000 * 2 ** misses++));
    draw();
  }
}

handroll.on('change', () => {
  whoIsHere();
  store.read();
});
handroll.on('queue', () => store.send());
handroll.on('auth-required', () => {
  signedOut = true;
  draw();
});
$('holder').onclick = holderSheet;
$('sheet-close').append(sign('close'));
setUpSheet();
addEventListener('storage', (e) => e.key?.startsWith('rota.') && store.refresh());
addEventListener('online', () => (draw(), store.sure ? store.send() : whoIsHere()));
addEventListener('offline', draw);
addEventListener('hashchange', () => app.go(fromHash()));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', draw);
// Handroll tells a page in use of changes made elsewhere once the app is shared. Where one person has it alone, on a phone and
// on a tablet on the wall, it is told nothing until it is put down and picked up again, so while it shows it looks for itself.
setInterval(() => document.visibilityState === 'visible' && store.peek(), 30_000);
// The day turns with the app open: looked at every ten seconds, by the home's clock.
let minute = '';
setInterval(() => {
  const now = `${dayIn(app.home.zone, Date.now())} ${hourIn(app.home.zone, Date.now())}`;
  if (now !== minute) draw();
  minute = now;
}, 10_000);

app.tab = fromHash();
const last = (() => {
  try {
    return storage?.getItem(LAST) ?? null;
  } catch {
    return null;
  }
})();
if (last) local.account = last;
await store.open(last);
paint();
const there = store.ready;
if (there) resume();
whoIsHere();
await store.read();
if (!there) resume();
