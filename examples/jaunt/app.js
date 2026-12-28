// Jaunt: one trip. This file opens the screens, keeps the time, and says how the phone and Handroll stand to each other.
import { handroll } from '/_handroll/client.js';
import { display, text } from '/font.js';
import { begun, bookingForm, smallForm, tripForm } from '/form.js';
import { bookingScreen, poster } from '/now.js';
import { packScreen } from '/pack.js';
import { $, button, h, hush, icon, redraw, toast } from '/page.js';
import { addPapers, fetchAhead, paperScreen } from '/papers.js';
import { planScreen } from '/plan.js';
import { act, dismiss, draft, drafts, notes, onChange, onPerson, removing, saveDraft, say, store, theTrip, titleOf } from '/state.js';
import { dateOf, localAt } from '/time.js';
import { tripScreen } from '/trip.js';

for (const [weight, file] of [['500', text], ['800', display]]) {
  const bytes = Uint8Array.from(atob(file), (c) => c.charCodeAt(0));
  new FontFace('Jost', bytes, { weight }).load().then(
    (font) => {
      document.fonts.add(font);
      draw(); // the largest words are measured in it
    },
    () => {}, // the fonts of the phone do
  );
}

history.scrollRestoration = 'manual';
const now = () => Date.now();
/** Room for the poster and a screen side by side. Counted in letters: twice as large, they need twice the room. */
const roomy = () => innerWidth >= 56 * parseFloat(getComputedStyle(document.documentElement).fontSize);
let wide = false;
let screen = {};
let route = null;
let came = 0; // screens opened here, so that Back does not leave the app

/** Goes on to a screen after a form, in the place of the form: Back does not open it again. */
function leave(to) {
  history.replaceState(null, '', to);
  open();
}

/** What an address opens: `[name, start(root, options)]`. */
function screenFor([name, id, extra]) {
  const options = { leave, now };
  if (name === 'setup' || !theTrip()) return ['setup', (root) => tripForm(root, options)];
  if (name === 'b') return ['plan', (root) => bookingScreen(root, id, options)];
  if (name === 'new')
    return [
      'new',
      (root) => {
        const day = /^\d{4}-\d\d-\d\d$/.test(id ?? '') ? id : null;
        return bookingForm(root, null, { ...options, day });
      },
    ];
  if (name === 'edit') return ['plan', (root) => bookingForm(root, id, options)];
  if (name === 'paper') return ['trip', (root) => paperScreen(root, id, options)];
  if (name === 'item') return ['pack', (root) => smallForm(root, 'item', id, { ...options, remove: (r) => removing(`${titleOf(r)} is deleted.`, r) })];
  if (name === 'who') return ['trip', (root) => smallForm(root, 'traveller', id, { ...options, remove: (r) => removing(`${titleOf(r)} is off the trip. What is on that list goes to the shared one.`, r) })];
  if (name === 'pack') return ['pack', (root) => packScreen(root, options, extra)];
  if (name === 'trip') return ['trip', (root) => tripScreen(root, options)];
  if (name === 'plan') return ['plan', (root) => planScreen(root, options)];
  return ['now', wide ? (root) => planScreen(root, options) : () => ({})];
}

function open() {
  wide = roomy();
  document.body.classList.toggle('wide', wide);
  const parts = decodeURIComponent(location.hash.slice(1)).split('/');
  // Until the trip is read or known to be missing there is nothing to open: an empty form would say there is none.
  if (!theTrip() && !store.status().known) return waitFor();
  const [tab, start] = screenFor(parts);
  const key = `${tab}|${tab === 'setup' ? !!theTrip() : location.hash}|${wide}`;
  if (key === route) return;
  screen.leave?.();
  // Going on to a form ends the time to undo what was done before it.
  if (route && ['new', 'edit', 'item', 'who', 'setup'].includes(parts[0])) {
    hush();
    store.stand();
  }
  route = key;
  came++;
  document.body.dataset.tab = tab;
  document.body.classList.toggle('setting', tab === 'setup' && !theTrip());
  front(tab === 'setup' && !theTrip() ? 'empty' : null);
  $('view').replaceChildren();
  screen = start($('view')) ?? {};
  for (const a of $('nav').children) {
    if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  draw();
  document.querySelector('main').scrollTo(0, 0);
  if (came > 1) $('view').querySelector('h1')?.setAttribute('tabindex', '-1');
}

/** What stands in the page before any screen: the trip being opened, or, once a read has found none, that it is still empty. */
function front(what) {
  $('first').hidden = !what;
  for (const name of ['opening', 'empty']) $(name).hidden = name !== what;
  if (what !== 'opening') $('again').replaceChildren();
}

function waitFor() {
  route = 'wait';
  document.body.dataset.tab = 'wait';
  front('opening');
  const { net, reading } = store.status();
  const words = { offline: 'There is no connection, and Jaunt has not been opened on this phone before. Open it once with a connection: after that it works without.', out: 'Sign in to Handroll on this phone to see the trip.', busy: 'Handroll does not answer just now.' }[net];
  redraw($('opening'), reading || !words ? 'Opening the trip…' : words);
  redraw($('again'), words && !reading && (net === 'out' ? h('a', { class: 'btn', href: '/install' }, 'Sign in') : button('Try again', () => store.load(), { class: 'btn' })));
}

const WHAT = { booking: 'a booking', trip: 'the trip', item: 'a thing to pack', traveller: 'a traveller', paper: 'a paper' };
/** The forms somebody left half done, but for the one on the screen. */
function halfDone() {
  const here = location.hash.slice(1);
  return Object.entries(drafts()).flatMap(([name, d]) => {
    const [kind, id] = name.split(':');
    if (!WHAT[kind] || !id || kind === 'paper' || !(kind === 'booking' && id === 'new' ? begun(d.values) : d.typed)) return [];
    const to = id === 'new' ? (kind === 'trip' ? 'setup' : 'new') : { booking: `edit/${id}`, trip: 'setup', item: `item/${id}`, traveller: `who/${id}` }[kind];
    if (here === to || here.startsWith(`${to}/`) || (kind === 'trip' && !theTrip())) return [];
    // The trip was set up elsewhere while this phone was filling in the same form.
    if (name === 'trip:new') return [];
    const title = d.values?.title || d.values?.text || d.values?.name;
    return [h('div', { class: 'strip' }, h('p', {}, `Not saved yet: ${id === 'new' ? 'a new booking' : WHAT[kind]}${title ? `, ${title}` : ''}`), h('div', { class: 'row' }, h('a', { class: 'btn', href: `#${to}` }, 'Go on'), button('Throw away', () => (saveDraft(name, null), draw()), { class: 'btn quiet' })))];
  });
}

/** A time on this phone's own clock, with its day once that is another. */
const ago = (ms) => {
  const local = (at) => localAt(at, Intl.DateTimeFormat().resolvedOptions().timeZone);
  return `${dateOf(local(ms)) === dateOf(local(now())) ? '' : `${say.day(local(ms))}, `}${say.time(local(ms))}`;
};
function standing() {
  const { net, readAt, unsafe } = store.status();
  // Whatever is said of the connection: something not sent is not sent.
  const { unsent, others } = store.status();
  const waits = `${unsent ? ' Your changes wait on this phone.' : ''}${others.length ? ` What ${new Intl.ListFormat('en').format(others)} changed here waits until they sign in on this phone again.` : ''}`;
  if (unsafe) return h('p', { class: 'state bad' }, 'This phone has no room to keep your changes. Leave Jaunt open until they are sent.');
  if (net === 'out') return h('p', { class: 'state bad' }, `You are signed out.${waits} `, h('a', { href: '/install' }, 'Sign in'));
  if (net === 'offline') return h('p', { class: 'state' }, `No connection. This is the trip as of ${ago(readAt)}.${waits}`);
  if (net === 'busy') return h('p', { class: 'state' }, `Handroll does not answer just now.${waits}`);
  // For the moment a change takes to go out there is nothing to say.
  return waits && (slow || others.length) ? h('p', { class: 'state' }, waits.trim()) : null;
}

let slow = false; // something has not been sent for a few seconds
let waited = 0;
let unfolded = false;
function draw() {
  if (route === null) return;
  if (wide !== roomy()) return open();
  if (!theTrip() && !store.status().known) return waitFor();
  if (route === 'wait' || (screen.first && theTrip()) || (!theTrip() && !screen.first)) {
    route = '';
    return open();
  }
  const { net, unsent } = store.status();
  if (!unsent) {
    slow = false;
    clearTimeout(waited);
    waited = 0;
  } else waited ||= setTimeout(() => ((slow = true), draw()), 3000);
  const strips = [
    ...notes().map((n) => h('div', { class: 'strip note', role: 'alert' }, h('p', {}, n.text), h('div', { class: 'row' }, n.act && button(n.act.label, () => act(notes().find((x) => x.id === n.id) ?? n), { class: 'btn' }), button(n.act ? 'Leave it' : 'Close', () => dismiss(n.id), { class: 'btn quiet' })))),
    ...halfDone(),
  ];
  // One is said whole. Several are a line that opens them, so that what is next stays where it is.
  if (strips.length < 2) unfolded = false;
  const fold = strips.length > 1 && button([h('span', { class: 'grow' }, `${strips.length} things to see to`), h('span', {}, unfolded ? 'Hide' : 'Show')], () => ((unfolded = !unfolded), draw()), { class: 'fold', 'aria-expanded': String(unfolded), 'data-key': 'fold' });
  redraw($('told'), standing(), fold, (!fold || unfolded) && strips);
  document.body.dataset.net = net;
  if (theTrip()) redraw($('poster'), poster(now()));
  screen.update?.();
}

addEventListener('hashchange', open);
// The forms of one person are not another's to see. The first time, what was typed before it was known who is here comes back in.
let greeted = false;
onPerson(() => {
  const first = !greeted;
  greeted = true;
  if (route === null || route === 'wait' || (first && !Object.keys(drafts()).length)) return;
  if (!first) hush();
  route = '';
  open();
});
addEventListener('resize', () => draw());
// The bar grows with the letters, which no other event tells of.
new ResizeObserver(() => wide !== roomy() && draw()).observe($('nav'));
onChange(draw);
// Each minute, on the minute, and when the phone is taken out again.
const tick = () => {
  draw();
  setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
};
const freshen = () => store.load().then(() => fetchAhead());
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') store.release();
  else {
    store.back();
    draw();
    store.load();
  }
});
addEventListener('pagehide', () => store.release());
addEventListener('pageshow', (e) => e.persisted && store.back());
addEventListener('storage', (e) => {
  store.heard(e.key);
  if (e.key?.startsWith('jaunt.notes')) draw();
});
addEventListener('online', freshen);
addEventListener('offline', freshen);
handroll.on('change', freshen);
handroll.on('auth-required', () => store.load());
handroll.on('write-failed', (error) => store.refused(error));
handroll.on('queue', ({ count }) => {
  if (count) draw();
  else freshen();
});
handroll.on('shared', ({ title, text: words, url, files }) => {
  if (files.length) {
    addPapers(files);
    location.hash = '#trip';
    return;
  }
  const note = [title, words, url && !words?.includes(url) ? url : ''].filter(Boolean).join('\n').slice(0, 4000);
  if (!note) return;
  if (draft('booking:new')) return toast('A new booking is half done here. Save it first, then share again.');
  location.hash = '#new';
  open();
  const box = document.querySelector('#f-note');
  if (!box) return;
  box.value = note;
  box.dispatchEvent(new Event('input'));
});
navigator.serviceWorker?.addEventListener('controllerchange', () => fetchAhead());
for (const [tab, name, label] of [['now', 'next', 'Next'], ['plan', 'plan', 'Plan'], ['pack', 'pack', 'Pack'], ['trip', 'trip', 'Trip'], ['new', 'plus', 'Add']])
  $('nav').append(h('a', { href: `#${tab}`, 'data-tab': tab }, icon(name), h('span', {}, label)));

route = '';
open();
tick();
store.drain();
freshen();
// While nobody answers, or something is still to be sent, it asks again: some phones never say that the signal is back.
setInterval(() => document.visibilityState === 'visible' && (store.status().net !== 'ok' || store.status().unsent) && freshen(), 10_000);
