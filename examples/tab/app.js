// Tab: who paid and who owes. This file opens the app, says how things stand with Handroll, and puts the right screen in
// place. The screens are in views.js and form.js, the money in money.js and rules.js, and what is kept in store.js.
import { handroll } from '/_handroll/client.js';
import { formView } from './form.js';
import { separatorOf } from './money.js';
import { namesOf, sheet } from './rules.js';
import { h, hush, replace, toast } from './page.js';
import { createStore } from './store.js';
import { balancesView, entryView, historyView, homeView, keptView, moreView, newView, settleView, strayView, tabView, unsentView, whoView } from './views.js';
import { capital, count, dayOf, fromOutside, listed } from './words.js';
import { makeStorage, makeWire } from './wire.js';

const storage = makeStorage(
  (() => {
    try {
      return localStorage;
    } catch {
      return null; // a browser that keeps nothing for this page: what is typed lasts as long as the page
    }
  })(),
);

const store = createStore({
  wire: makeWire(handroll, storage),
  storage,
  changed: () => queue(),
  moved(guessed) {
    // Somebody else signed in here in another window: what is on screen is not theirs.
    if (!guessed) return location.reload();
    render(true);
  },
});
// A form half filled in belongs to one person. Until it is known who holds the phone, no kept one is shown, and what is typed
// is put down as nobody's: it becomes theirs as soon as they are known.
const NOBODY = 'tab.draft.early.';
const [lastHere, left] = [storage.get('tab.who'), storage.keys(NOBODY)];
let claimed = false;
function drafts() {
  if (!store.sure) return 'early';
  if (!claimed)
    for (const key of storage.keys(NOBODY)) {
      if (!left.includes(key) || lastHere === store.who) storage.set(`tab.draft.${store.who}.${key.slice(NOBODY.length)}`, storage.get(key));
      storage.drop(key);
    }
  claimed = true;
  return store.who;
}

// ---- what the screens need ----

/** Everything of one tab, worked out once for each change. */
let sheets = new Map();
const app = {
  store,
  storage,
  drafts,
  separator: separatorOf(),
  go,
  leave,
  toast,
  report,
  soon: () => queue(true),
  today: () => dayOf(Date.now()),
  redraw: () => render(),
  sheet(id) {
    if (sheets.has(id)) return sheets.get(id);
    const tab = store.get(id);
    if (tab?.kind !== 'tab') return null;
    const one = sheet(tab, store.records());
    one.names = namesOf(one.people);
    one.me = one.people.find((p) => p.data.account === store.who)?.id ?? null;
    one.name = (person) => (person === one.me ? 'you' : (one.names.get(person) ?? 'somebody'));
    sheets.set(id, one);
    return one;
  },
  tabs: () =>
    store
      .records()
      .filter((r) => r.kind === 'tab')
      .sort((a, b) => b.created - a.created || (a.id < b.id ? 1 : -1)),
  /** An account by the name it has in a tab, or its own. `id` is as records have it: nothing for the owner. */
  account(id, one) {
    const who = id ?? 'owner';
    if (who === store.who) return 'you';
    const person = one?.people.find((p) => p.data.account === who);
    if (person) return one.names.get(person.id);
    const known = store.people.find((p) => (p.id ?? 'owner') === who);
    return known ? `${known.name}${known.left ? ' (left)' : ''}` : 'someone who left';
  },
  /** Who did something, as the history has it (words.js). What came from outside this app is its owner's or their agent's: Handroll does not say which. */
  author(e, one) {
    const who = app.account(e.by === 'owner' ? undefined : e.by, one);
    return !e.outside ? who : who === 'you' ? 'you or your agent' : `${who} or their agent`;
  },
  /** Who entered a record. */
  writer: (r, one) => app.author({ by: r.created_by ?? 'owner', outside: fromOutside(r) }, one),
  /** The tab an expense most likely is for: the one looked at last. */
  last: () => {
    const open = app.tabs().filter((t) => !t.data.removed && !t.data.archived);
    return (open.find((t) => t.id === storage.get(`tab.last.${store.who}`)) ?? open[0])?.id;
  },
};

// ---- where we are ----

const ROUTES = {
  '': { view: homeView },
  new: { view: newView, up: () => '', form: true },
  kept: { view: keptView, up: () => '' },
  stray: { view: strayView, up: () => '' },
  unsent: { view: unsentView, up: () => '' },
  tab: { view: tabView, up: () => '', of: (id) => id },
  balances: { view: balancesView, up: () => '', of: (id) => id },
  history: { view: historyView, up: () => '', of: (id) => id },
  settle: { view: settleView, up: (id) => `tab/${id}`, of: (id) => id },
  more: { view: moreView, up: (id) => `tab/${id}`, of: (id) => id, form: true },
  who: { view: whoView, up: (id) => `balances/${id}`, of: (id) => id },
  add: { view: formView, up: (id) => `tab/${id}`, of: (id) => id, form: true },
  pay: { view: formView, up: (id) => `settle/${id}`, of: (id) => id, form: true },
  entry: { view: entryView, up: (id) => (store.get(id) ? `tab/${store.get(id).data.tab}` : ''), of: (id) => store.get(id)?.data.tab },
  edit: { view: formView, up: (id) => `entry/${id}`, of: (id) => store.get(id)?.data.tab, form: true },
};
const here = () => decodeURIComponent(location.hash.replace(/^#\/?/, ''));
function routeOf(path) {
  const [name, ...rest] = path.split('/');
  const route = ROUTES[name] ?? ROUTES[''];
  return { ...route, name: ROUTES[name] ? name : '', path, ids: rest, parent: route.up?.(...rest), tab: route.of?.(...rest) };
}
// Where each screen was left, so that going back finds it as it was. One that is come to by saving begins at its top, where
// what the change made of it stands.
history.scrollRestoration = 'manual';
const places = new Map();
let shown = null; // the path of the screen in place
let atTop = false;
/** Says what became of a change once it is known, and never that something was done that was not. */
async function report(op, words) {
  if (!op) return;
  const { how, asked } = await store.outcome(op);
  if (routeOf(here()).form && routeOf(here()).name !== 'more') return; // it would lie over the keys
  const undo = () => report(store.undo(op, asked), 'Undone.');
  if (how === 'done') toast(words, undo);
  else if (how === 'part') toast('Changed, but for what you are asked.', undo);
  else if (how === 'kept') toast(`${words} It is on this phone, and not sent yet.`, undo);
  // The question itself says it all, where it can be seen.
  else if (how === 'asked' && !document.querySelector(`[data-about="${CSS.escape(op.record)}"]`)) toast('Not done: somebody else changed it too.', () => go(`tab/${store.get(op.record)?.data.tab ?? op.record}`), 'Look');
}
/** Goes to a screen of the app. `instead` leaves no way back to this one. */
function go(path, instead = false) {
  const depth = history.state?.depth ?? 0;
  history[instead ? 'replaceState' : 'pushState']({ depth: instead ? depth : depth + 1 }, '', `#/${path}`);
  render(true);
}
/** Goes back to where this screen was opened from, or to the one above it when the app was opened here; after saving, to its `top`. */
function leave(path = routeOf(here()).parent ?? '', top = false) {
  atTop = top;
  if (history.state?.depth > 0) history.back();
  else go(path, true);
}
addEventListener('popstate', () => {
  const y = atTop ? 0 : (places.get(here()) ?? 0);
  atTop = false;
  render(true);
  scrollTo(0, y);
});
addEventListener('click', (e) => {
  const link = e.target.closest?.('a[href^="#/"]');
  if (!link || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  if (link.dataset.up !== undefined) leave(link.getAttribute('href').slice(2));
  else go(link.getAttribute('href').slice(2), link.dataset.instead !== undefined);
});

// ---- drawing ----

const wide = matchMedia('(min-width: 900px)');
wide.addEventListener('change', () => render());
let queued = 0;
let settling = 0;
let sureOf = false; // the form on screen was drawn for somebody known
let held = false; // something changed while a field had the focus
/** Draws soon, once for many changes. A field that is being typed in is left alone until it is left: it has its own words. */
function queue(now = false) {
  sheets = new Map();
  sync();
  cancelAnimationFrame(queued);
  queued = requestAnimationFrame(() => {
    // The button under a finger stays until the finger has been lifted and the tap is over.
    if (pressing) return void (held = true);
    if (now) return render();
    if (store.sure && !sureOf) return render();
    const at = document.activeElement;
    held = at?.matches('input:not([type=checkbox], [type=radio]), textarea, select') && !!at.closest('form');
    if (!held) render();
  });
}
addEventListener('focusout', () => setTimeout(() => held && queue(), 300));
let pressing = false;
addEventListener('pointerdown', () => (pressing = true), { capture: true });
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => setTimeout(() => ((pressing = false), held && queue()), 60), { capture: true });

function render(moved = false) {
  sheets = new Map();
  held = false;
  sureOf = store.sure;
  let route = routeOf(here());
  // On a wide screen the list of tabs has the tab looked at last beside it.
  if (wide.matches && !route.name && app.last()) route = routeOf(`tab/${app.last()}`);
  if (route.tab && store.get(route.tab)) storage.set(`tab.last.${store.who}`, route.tab);
  // On a wide screen the list a screen was opened from stays beside it.
  const above = wide.matches && route.parent !== undefined ? routeOf(route.parent) : null;
  const main = document.getElementById('main');
  const next = h('main', { id: 'main', class: above ? 'two' : '' });
  for (const one of [above, route]) if (one) next.append(h('section', { class: 'pane', 'data-scroll': one.path, 'data-screen': one.name || 'home' }, one.view(app, one)));
  if (moved) {
    if (shown !== null) places.set(shown, scrollY);
    // The second tap of two in a row was meant for the screen that is gone.
    document.body.classList.add('new');
    clearTimeout(settling);
    settling = setTimeout(() => document.body.classList.remove('new'), 300);
    if (route.form) hush(); // it would lie over the keys
    // Beside a new screen, the list it was opened from stays where it was.
    const beside = above && [...main.children].find((pane) => pane.dataset.scroll === above.path)?.scrollTop;
    main.replaceWith(next);
    if (beside) next.firstElementChild.scrollTop = beside;
    if (!above) scrollTo(0, 0);
    // The new screen is announced by its title; a form puts the cursor where it is to begin.
    (next.lastElementChild.querySelector('[data-first]') ?? next.lastElementChild.querySelector('h1'))?.focus({ preventScroll: true });
  } else {
    replace(main, next);
    // The form has come in place of the wait for it.
    if (!main.querySelector('[data-first]') && document.activeElement === document.body) next.querySelector('[data-first]')?.focus({ preventScroll: true });
  }
  shown = here();
  document.title = `${next.lastElementChild.querySelector('h1')?.textContent ?? 'Tab'}${route.name ? ' · Tab' : ''}`;
}

// ---- how things stand ----

let online = navigator.onLine;
let slow = 0; // changes that have been on their way for a while
let noticing = 0;
let said = '';
/** The line on top. It says nothing while everything is sent and up to date. */
function sync() {
  const s = store.status();
  const wait = s.wait ? `${count(s.wait, 'change')} ${s.wait === 1 ? 'waits' : 'wait'} on this phone` : '';
  clearTimeout(noticing);
  if (s.wait && slow !== s.wait) noticing = setTimeout(() => ((slow = s.wait), sync()), 1500);
  if (!s.wait) slow = 0;
  const parts = [];
  if (s.out) parts.push(['This phone is signed out.', wait && ` ${capital(wait)}.`, ' ', h('a', { href: '/install' }, 'Sign in')]);
  else if (s.known && s.asked && (!s.live || !online)) parts.push([wait ? `No signal. ${wait}.` : 'No signal. This is what was here last.']);
  else if (s.wait && slow) parts.push([`Not sent yet: ${count(s.wait, 'change')}.`]);
  const refused = store.refused().length;
  if (refused) parts.push([`${count(refused, 'change')} not saved. `, h('a', { href: '#/unsent' }, 'Look')]);
  if (s.others.length) parts.push([`Changes by ${listed(s.others.map((id) => app.account(id)))} wait here until they sign in.`]);
  const text = parts.flat().map((p) => p?.textContent ?? p).join('');
  if (text === said) return; // said once, not at every change
  said = text;
  document.getElementById('sync').replaceChildren(...parts.map((words) => h('p', {}, words)));
}

// ---- running ----

handroll.on('change', () => store.load());
handroll.on('auth-required', () => store.signedOut());
// The change it was about is in the store's own list, which sends it again on top of what is there now. Only a phone that
// could not keep that list has lost it.
handroll.on('write-failed', async (error) => {
  await store.load();
  if (!store.holds(error.request)) toast('A change made here earlier was not saved. Look whether your last entries are there.');
});
for (const type of ['online', 'offline'])
  addEventListener(type, () => {
    online = type === 'online';
    sync();
    if (online) store.load();
  });
addEventListener('storage', (e) => store.heard(e.key));
// "Today" is another day after midnight, on a phone that lies open.
let day = app.today();
setInterval(() => {
  if (day === app.today()) return;
  day = app.today();
  queue();
}, 20_000);

render(true);
sync();
store.load();
