// Stowaway: photograph what goes into which box, and find it again. This file holds the page together: what it shows and
// when, where it is, what waits to be sent, and what the buttons do. The screens are in places.js, forms.js and manifest.js.
import { handroll } from '/_handroll/client.js';
import { openCamera, openScanner, pickFiles } from './camera.js';
import stencil from './font-stencil.js';
import { addBox, addThing, changeBox, thingPage } from './forms.js';
import { memoryKeep, openKeep } from './keep.js';
import { canShare, drawLabel, pictureOf, printLabels, save } from './label.js';
import { manifest } from './manifest.js';
import { net, signed } from './net.js';
import { $, FACE, button, count, fitWord, h, hush, icon, local, measure, openSheet, put, scroller, toast, typist } from './page.js';
import { fromFile, makePictures } from './pictures.js';
import { boxPage, findPage, home } from './places.js';
import { arrange, boxesFor, byName, canMove, codeOf, covers, currencyFor, fold, freeCode, moneyIn, pathOf, readScan, sayCode, thingsUnder, thingsWith, totals, under, wayOf, worth } from './rules.js';
import { createStore } from './store.js';
import { MARKS, phrases, quoted } from './words.js';

const letters = new FontFace('Stowaway Stencil', Uint8Array.from(atob(stencil), (c) => c.charCodeAt(0)), { weight: '900' });
document.fonts.add(letters);
letters.load().then(() => (document.querySelectorAll('.fills').forEach(measure), document.querySelectorAll('.whole').forEach(fitWord)), () => {}); // without it the page goes on in the next face of FACE

// ---- what is kept, and what is shown of it ----

let people = [];
let me = null; // who is signed in, once Handroll or this phone's last answer said so

const keep = await openKeep('stowaway').catch(memoryKeep);
const windows = new BroadcastChannel('stowaway');
const store = createStore({
  keep,
  net,
  changed: () => render(),
  person: () => signed.as,
  did(made) {
    for (const op of made) if (op.do === 'patch' && op.id === at().id) screen?.did?.(op.patch);
  },
  lock: (work) => (navigator.locks ? navigator.locks.request('stowaway.send', work) : work()),
  tell: (ids) => windows.postMessage(ids),
});
windows.onmessage = ({ data }) => store.heard(data);
const pictures = makePictures(keep);

/** What several screens need of the records, worked out once each time they change. */
const view = { from: null };
function look() {
  const all = store.all();
  if (view.from === all) return view;
  const setting = store.ofKind('setting').sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1))[0];
  const money = moneyIn(setting?.data.currency ?? currencyFor(navigator.language), navigator.language);
  const tree = arrange(store.ofKind('box'), store.ofKind('thing'));
  return Object.assign(view, { from: all, setting, money, tree, sums: totals(tree, money.digits), covers: covers(tree) });
}

const day = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

/** What the screens are given. */
const app = {
  store,
  pictures,
  look,
  go,
  back,
  picked: null, // the ids chosen on a wall while choosing, else null
  day: (time) => day.format(time),
  currency: () => look().setting?.data.currency ?? currencyFor(navigator.language),
  nameOf: (record) => record?.data.name ?? 'Not named yet',
  several: () => people.length > 1,
  /** Who made or last changed a record, by the id it carries. */
  who(id) {
    const person = people.find((p) => p.id === (id ?? null));
    return person ? `${person.name}${person.left ? ' (left)' : ''}` : 'Someone who left';
  },
  render,
  reload: () => store.read(),
  camera: (box) => camera(box),
  library: (box) => library(box),
  move: (ids) => move(ids),
  remove: (ids) => remove(ids),
  removeBox: (id) => removeBox(id),
  label: (boxes) => label(boxes),
  scan: (options) => scan(options),
  newCode: (id) => freeCode(id, new Set(look().tree.order.map(codeOf))),
  done,
  unlessKept,
  /** Brings back what was deleted here together, and opens the box if it was one. */
  async putBack(group) {
    const back = await unlessKept(store.putBack(group));
    const box = back.find((op) => op.kind === 'box');
    if (at().page === 'box' && box) go(`/?box=${box.id}`, { replace: true });
    wentBack(back, 'Put back');
  },
  /** Says that something half typed was left, and leads back to it. */
  left: (what, form) => {
    const url = leftAt;
    if (form.kept()) toast(`${what} is not saved yet. What you typed is kept.`, 'Go on', () => go(url));
    else toast(`${what} was not saved, and this phone could not keep what you typed.`);
  },
  /** What a note keeps of a change to something deleted, for the page that puts it back. */
  async takeGone(id) {
    const note = store.notes().find((n) => n.why === 'gone' && n.record === id);
    if (note) await store.dismiss(note.id);
    return note?.data;
  },
  /** Written down with the first value, so that a number means the same money on every phone. */
  async setCurrency(currency) {
    const { setting } = look();
    if (!setting) return store.act([{ do: 'create', kind: 'setting', data: { currency } }]);
    return store.act([{ do: 'patch', id: setting.id, patch: { currency } }]);
  },
};

/** Says that something was done, once this phone holds it, and offers to take it back. */
function done(text, made) {
  told = { made, undo: () => undo(made) };
  toast(text, 'Undo', told.undo);
}
let told = null; // what the last message said was done, for when Handroll does not take it
async function undo(made) {
  const back = await unlessKept(store.undo(made));
  if (!back.length) return toast('It was changed or deleted since, so there was nothing to take back.');
  wentBack(back, 'Taken back');
}
/** A message that something was done gives way as soon as an answer says that it was not. The note at the top says it whole. */
function refusal(n) {
  const words = n.stuck ? 'Handroll did not take it.' : n.back ? 'It was not taken back.' : restOf(n) ? 'Part of it was not saved.' : 'That was not saved.';
  toast(words, 'See it', () => ((toldOpen = true), render(), scroller.scrollTo(0, 0)));
}
/** Whether more was done with what a note is about, which did stand and can still be taken back. */
function restOf(n) {
  const op = !n.back && told?.made.find((o) => o.key === n.op);
  return Boolean(op) && (told.made.length > 1 || (n.fields && Object.keys(op.patch).some((f) => !n.fields.some((x) => x.field === f))));
}
/** Says how taking something back went, once that is known: what somebody else has changed since stays as it is. */
async function wentBack(back, words) {
  toast(`${words}…`);
  const lost = await store.outcome(back);
  if (!lost) return toast(`${words} on this phone. It is sent when Handroll can be reached.`);
  if (!lost.length) toast(`${words}.`); // else the refusal has said so
}
/** Waits for the phone to write something down, and says so when it cannot. */
async function unlessKept(writing) {
  try {
    return await writing;
  } catch (error) {
    toast(error.name === 'QuotaExceededError' ? 'This phone has no room left, so that was not saved. Free some space and try again.' : `That was not saved: ${error.message}`);
    throw error;
  }
}

// ---- where the page is ----

const at = () => {
  const p = new URLSearchParams(location.search);
  for (const page of ['thing', 'box', 'change', 'add', 'find', 'list']) if (p.has(page)) return { page, id: p.get(page), in: p.get('in'), mark: p.get('mark'), naming: p.get('naming'), text: p.get('text') };
  return { page: 'home', mark: p.get('mark') };
};
const PAGES = { home, box: boxPage, find: findPage, thing: thingPage, add: (app, where) => (where.id === 'box' ? addBox : addThing)(app, where), change: changeBox, list: manifest };
const TONES = ['#e300c6', '#ff6a00', '#ffffff'];

let screen = null;
let screenKey = null;
let leftAt = ''; // the address of the page shown before this one
let depth = 0; // pages opened from here, so that Back never leaves the app by surprise
const scrolls = new Map();
history.scrollRestoration = 'manual';
const here = () => history.state?.key ?? 'first';

function go(url, { replace = false } = {}) {
  scrolls.set(here(), scroller.scrollTop);
  if (!replace) depth++;
  history[replace ? 'replaceState' : 'pushState']({ key: crypto.randomUUID() }, '', url);
  draw();
}
function back() {
  if (depth) return history.back();
  const where = at();
  const { tree } = look();
  const record = store.get(where.id) ?? store.get(where.in);
  const up = where.page === 'thing' ? record?.data.box : where.page === 'box' ? tree.up.get(where.id) : where.page === 'change' ? where.id : where.in;
  go(up && tree.box.has(up) ? `/?box=${up}` : '/', { replace: true });
}
addEventListener('popstate', () => {
  depth = Math.max(0, depth - 1);
  draw();
  scroller.scrollTo(0, scrolls.get(here()) ?? 0);
});
// A link of the app opens here; one opened in a new tab or window goes its way.
document.addEventListener('click', (e) => {
  const link = e.target.closest('a[href^="/?"], a[href="/"]');
  if (!link || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  go(link.getAttribute('href'));
});

let drawing = 0;
function render() {
  drawing ||= requestAnimationFrame(() => {
    drawing = 0;
    draw();
  });
}

function draw() {
  if (!store.status.ready) return;
  const where = at();
  const key = JSON.stringify([where.page, where.id, where.in, where.naming, where.mark]);
  const fresh = key !== screenKey;
  if (fresh) {
    screen?.leave?.();
    app.picked = null;
    screenKey = key;
    leftAt = `/${location.search}`;
    screen = PAGES[where.page](app, where);
    $('page').replaceChildren(screen.el);
  }
  const tone = screen.update() ?? 0;
  document.body.dataset.page = where.page;
  document.body.dataset.tone = tone;
  document.querySelector('meta[name="theme-color"]').content = TONES[tone];
  document.title = screen.title?.() ?? 'Stowaway';
  drawLine();
  drawCrumbs(where);
  drawTold();
  drawBar(where);
  if (fresh) {
    if (!where.mark) scroller.scrollTo(0, 0);
    screen.shown?.();
  }
}

/** The way to what is shown, each step of it a link. */
function drawCrumbs({ page, id, in: inside }) {
  const el = $('crumbs');
  el.hidden = page === 'home';
  if (el.hidden) return;
  const { tree } = look();
  const record = store.get(id);
  const path = page === 'thing' ? pathOf(tree, record?.data.box) : page === 'box' ? pathOf(tree, boxesFor(tree, id)[0]?.id) : page === 'add' ? pathOf(tree, inside) : pathOf(tree, id);
  const sign = JSON.stringify([page, id, path.map((b) => [b.id, b.data.name])]);
  if (el.dataset.sign === sign) return;
  el.dataset.sign = sign;
  const step = (b, i) => (page === 'box' && i === path.length - 1 ? h('span', { dir: 'auto', 'aria-current': 'page' }, b.data.name) : h('a', { href: `/?box=${b.id}`, dir: 'auto' }, b.data.name));
  put(
    el,
    button(icon('back'), back, { 'aria-label': 'Back', class: 'square' }),
    h('nav', { 'aria-label': 'Where this is' }, h('a', { href: '/' }, 'All'), path.map(step), page === 'find' && h('span', { 'aria-current': 'page' }, 'Find'), page === 'list' && h('span', { 'aria-current': 'page' }, 'Manifest')),
  );
  // A long way goes with the page, so that what is under it has the screen.
  el.classList.toggle('long', el.offsetHeight > innerHeight / 6);
}

// ---- what waits, and what did not go through ----

function drawLine() {
  const { status } = store;
  const n = store.waiting();
  const others = signed.as ? store.others() : [];
  const waiting = n && `${count(n, 'change')} ${n === 1 ? 'is' : 'are'} kept on this phone and will be sent.`;
  let parts = [];
  if (status.signedOut) parts = ['You are signed out on this phone. What you do here is kept, and sent once you sign in again.', h('a', { href: '/install' }, 'Sign in')];
  else if (!keep.lasting) parts = ['This browser keeps nothing for the app: with no signal, what you add is lost when you close it.'];
  else if (!navigator.onLine) parts = [`No signal. ${waiting || 'You see what this phone read last.'}`];
  else if (status.silent) parts = [`Handroll cannot be reached. ${waiting || 'You see what this phone read last.'}`];
  else if (n) parts = [`Sending ${count(n, 'change')}…`];
  else if (others.length) parts = others.map((o) => `${count(o.count, 'change')} that ${app.who(people.some((p) => p.id === o.by) ? o.by : null)} made on this phone ${o.count === 1 ? 'waits' : 'wait'} here until they sign in again. `);
  const sign = parts.map((p) => p.textContent ?? p).join(' ');
  const el = $('line');
  if (el.dataset.sign === sign) return;
  el.dataset.sign = sign;
  el.className = status.signedOut || !keep.lasting ? 'loud' : '';
  put(el, parts);
}

/** Who a note is about: the owner's side is their agent, too. */
function by(id) {
  if (!people.length) return 'Somebody';
  if ((id ?? null) === (me?.id ?? null)) return id ? 'You, on another phone,' : 'You on another phone, or your agent,';
  return id ? app.who(id) : `${app.who(null)} or their agent`;
}
/** A note in words. */
function tellOf(n) {
  const name = n.title ?? n.data?.name;
  const title = name ? quoted(name) : n.kind === 'box' ? 'a box' : n.kind === 'setting' ? 'the app' : 'a thing without a name';
  const who = by(n.by);
  if (n.why === 'differs') {
    const { tree, money } = look();
    const { did, yours, before } = phrases({ place: (id) => (tree.box.has(id) ? quoted(wayOf(tree, id)) : 'a box that is gone'), money: (v) => money.say(worth({ data: { value: v } }, money.digits)) });
    return n.fields.map(({ field, mine, theirs }) => (n.back ? `${who} ${did(field, title, theirs)} since, so it was not taken back ${before(field, mine)}.` : `${who} ${did(field, title, theirs)} meanwhile. ${yours(field, mine)}`)).join(' ');
  }
  if (n.why === 'gone') return `${who} deleted ${title} while you were changing it.`;
  if (n.why === 'kept') return `${who} changed ${title} after you last saw it, so it was not deleted.`;
  return `${title[0].toUpperCase()}${title.slice(1)} could not be brought back from the trash.`;
}

/** Something Handroll refused, in words. */
function stuckWords(op) {
  const name = (op.data ?? op.record?.data)?.name;
  const words = op.stuck.code === 'quota' ? 'the 500 MB for photos, or another limit of your account, is used up. ' : '';
  return `Handroll did not take ${name ? quoted(name) : 'a thing without a name'}: ${words}${op.stuck.message}`;
}

let toldOf = null; // the notes that were there at the last drawing
let toldOpen = false; // several are one line until somebody opens them
function drawTold() {
  const el = $('told');
  const { tree } = look();
  const known = (id) => id && tree.box.has(id);
  // A page that shows the deleted thing itself offers to put it back.
  const open = ['thing', 'change'].includes(at().page) ? at().id : null;
  const notes = store.notes().filter((n) => !(n.why === 'gone' && n.record === open)).map((n) => {
    const act = (label, work, words) => ({
      label,
      async work() {
        const made = await unlessKept(work());
        await store.dismiss(n.id);
        done(words, made);
      },
    });
    if (n.why === 'differs') {
      const patch = Object.fromEntries(n.fields.map((f) => [f.field, f.mine]));
      const to = patch.box ?? patch.in;
      const works = !to || (known(to) && (n.kind !== 'box' || canMove(tree, [n.record], to)));
      return { id: n.id, text: tellOf(n), ...(works && store.get(n.record) && act('Use mine', () => store.act([{ do: 'patch', id: n.record, patch }]), 'Yours is saved.')), ...(restOf(n) && { rest: told.undo }) };
    }
    if (n.why === 'gone') return { id: n.id, text: tellOf(n), ...act('Put it back with your change', () => store.revive(n.kind, n.data), 'It is back.') };
    if (n.why === 'kept') return { id: n.id, text: tellOf(n), ...(store.get(n.record) && act('Delete it anyway', () => store.act([{ do: 'remove', id: n.record }]), 'Deleted.')) };
    return { id: n.id, text: tellOf(n), ...act('Make it again', () => store.revive(n.kind, n.data), 'It is made again.') };
  });
  const stuck = store.stuck().map((op) => {
    return { id: op.key, text: stuckWords(op), label: 'Try again', work: () => store.settle(op.key, true), drop: () => store.settle(op.key, false) };
  });
  const all = [...stuck, ...notes];
  // A note made anew about the same field is news too.
  const signs = [...store.stuck(), ...store.notes()].map((n) => [`${n.key ?? n.id} ${n.op ?? ''}`, n]);
  const fresh = toldOf && signs.find(([sign]) => !toldOf.has(sign));
  toldOf = new Set(signs.map(([sign]) => sign));
  if (fresh) refusal(fresh[1]);
  if (all.length < 2) toldOpen = false;
  const sign = JSON.stringify([toldOpen, all.map((n) => [n.id, n.text, n.label, Boolean(n.rest)])]);
  if (el.dataset.sign === sign) return;
  el.dataset.sign = sign;
  el.hidden = !all.length;
  put(
    el,
    all.length > 1 && h('button', { type: 'button', class: 'plank', 'aria-expanded': String(toldOpen), onclick: () => ((toldOpen = !toldOpen), hush(), render()) }, `${count(all.length, 'change')} did not go through`, h('span', {}, toldOpen ? 'Close' : 'Open')),
    (toldOpen || all.length === 1) && all.map((n) =>
      h('article', {}, h('p', { dir: 'auto' }, n.text), h('div', { class: 'row' }, n.work && button(n.label, n.work), n.rest && button('Undo the rest', n.rest), button(n.drop ? 'Throw it away' : 'Leave it', n.drop ?? (() => (hush(), store.dismiss(n.id))), { class: 'quiet' }))),
    ),
  );
}

// ---- the bar ----

function drawBar({ page, id, in: inside }) {
  const el = $('bar');
  const box = page === 'box' ? boxesFor(look().tree, id)[0]?.id : page === 'thing' ? store.get(id)?.data.box : page === 'add' ? inside : null;
  const n = app.picked?.size;
  const sign = JSON.stringify([page, box, n]);
  if (el.dataset.sign === sign) return;
  el.dataset.sign = sign;
  const cell = (name, words, act, attributes) => button([icon(name), h('span', {}, words)], act, attributes);
  if (app.picked) {
    const ids = () => [...app.picked];
    el.replaceChildren(
      cell('close', 'Stop', () => ((app.picked = null), render())),
      cell('bin', 'Delete', () => remove(ids()), { disabled: !n }),
      cell('move', n ? `Move ${n}` : 'Move', () => move(ids()), { class: 'main', disabled: !n }),
    );
    return;
  }
  el.replaceChildren(
    cell('find', 'Find', () => go('/?find')),
    cell('scan', 'Scan', () => scan()),
    cell('camera', 'Photo', () => camera(box), { class: 'main', 'aria-label': box ? `Photo into ${app.nameOf(store.get(box))}` : 'Photo' }),
    cell('add', 'Add', () => addMenu(box)),
  );
}

function addMenu(box) {
  const into = box ? `&in=${box}` : '';
  const sheet = openSheet(
    box ? `Add to ${app.nameOf(store.get(box))}` : 'Add',
    h('div', { class: 'choices' },
      button('Photos from your library', () => (sheet.close(), library(box))),
      button(box ? 'A box inside it' : 'A box or a place', () => (sheet.close(), go(`/?add=box${into}`))),
      button('A thing without a photo', () => (sheet.close(), go(`/?add=thing${into}`)))),
  ); // prettier-ignore
}

// ---- what the buttons do ----

const newThing = (picture, box) => store.act([{ do: 'create', kind: 'thing', data: { photos: [picture.id], sizes: { [picture.id]: picture.blob.size }, ...(box && { box }) } }], [picture]);

function camera(box) {
  openCamera({
    into: box ? app.nameOf(store.get(box)) : 'no box yet',
    async keep(picture) {
      const made = await newThing(picture, box);
      return () => store.undo(made);
    },
  });
}

/** Each picture becomes a thing. They are done one at a time, so that a phone with little memory gets through them all. */
async function addFiles(files, box) {
  const made = [];
  let unread = 0;
  for (const [i, file] of files.entries()) {
    if (files.length > 1) toast(`Adding ${i + 1} of ${files.length}…`);
    let picture;
    try {
      picture = await fromFile(file);
    } catch {
      unread++;
      continue;
    }
    made.push(...(await unlessKept(newThing(picture, box))));
  }
  const missed = unread ? ` ${count(unread, 'file')} could not be read as a picture.` : '';
  if (made.length) done(`${count(made.length, 'thing')} added${box ? ` to ${app.nameOf(store.get(box))}` : ''}.${missed}`, made);
  else if (missed) toast(missed.trim());
}
const library = (box) => pickFiles((files) => addFiles(files, box));

async function remove(ids) {
  const boxes = ids.filter((id) => look().tree.box.has(id));
  if (boxes.length === 1 && ids.length === 1) return removeBox(ids[0]);
  if (boxes.length) return toast('Boxes are deleted one at a time, so that what is in them is not lost. Choose only things, or open the box.');
  const made = await unlessKept(store.act(ids.map((id) => ({ do: 'remove', id }))));
  app.picked = null;
  done(`${count(ids.length, 'thing')} deleted.`, made);
  render();
}

function removeBox(id) {
  const { tree, sums } = look();
  const box = tree.box.get(id);
  const up = tree.up.get(id);
  const held = [...(tree.boxesIn.get(id) ?? []), ...(tree.thingsIn.get(id) ?? [])];
  const finish = async (list, words) => {
    const made = await unlessKept(store.act(list));
    app.picked = null;
    if (['box', 'change'].includes(at().page)) go(up ? `/?box=${up}` : '/', { replace: true });
    done(words, made);
  };
  if (!held.length) return finish([{ do: 'remove', id }], `${box.data.name} deleted.`);
  const { things, boxes } = sums.get(id);
  const all = [things && count(things, 'thing'), boxes && count(boxes, 'box', 'boxes')].filter(Boolean).join(' and ');
  const to = up ? tree.box.get(up).data.name : null;
  const sheet = openSheet(
    `Delete ${box.data.name}`,
    h('p', {}, `It holds ${all}. You can put back what you delete, from the manifest of everything on this phone.`),
    h('div', { class: 'choices' },
      button(to ? `Delete the box, move what is in it to ${to}` : 'Delete the box, keep what is in it', () => {
        sheet.close();
        finish([...held.map((r) => ({ do: 'patch', id: r.id, patch: { [r.kind === 'box' ? 'in' : 'box']: up } })), { do: 'remove', id }], `${box.data.name} deleted. What was in it is ${to ? `in ${to}` : 'in no box'} now.`);
      }),
      button(`Delete it with ${all}`, () => {
        sheet.close();
        finish([...thingsUnder(tree, id), ...under(tree, id)].map((r) => ({ do: 'remove', id: r.id })), `${box.data.name} deleted, with ${all}.`);
      }, { class: 'danger' })),
  ); // prettier-ignore
}

/** Where to? Any box but the ones that move and what is in them; the ones used last come first. */
function move(ids) {
  const { tree } = look();
  const onlyBoxes = ids.every((id) => tree.box.has(id));
  const from = new Set(ids.map((id) => (tree.box.has(id) ? tree.up.get(id) : (store.get(id)?.data.box ?? null))));
  const rows = h('div', { class: 'choices' });
  const filter = h('input', { type: 'search', id: 'moveFilter', autocomplete: 'off', enterkeyhint: 'search', placeholder: 'Blue crate' });
  const what = ids.length === 1 ? app.nameOf(store.get(ids[0])) : count(ids.length, onlyBoxes ? 'box' : 'thing', onlyBoxes ? 'boxes' : 'things');
  const sheet = openSheet(`Move ${ids.length === 1 && !store.get(ids[0])?.data.name ? 'it' : what}`, h('label', { for: 'moveFilter' }, 'To which box?'), filter, rows);
  const take = async (to, before = []) => {
    sheet.close();
    const list = ids.filter((id) => store.get(id)).map((id) => ({ do: 'patch', id, patch: { [look().tree.box.has(id) ? 'in' : 'box']: to } }));
    const made = await unlessKept(store.act([...before, ...list]));
    if (to) local.set('recent', [to, ...(local.get('recent') ?? []).filter((id) => id !== to)].slice(0, 3));
    app.picked = null;
    render();
    const name = before[0]?.data.name ?? store.get(to)?.data.name;
    done(`${what === 'Not named yet' ? 'It' : what} moved ${to ? `to ${name}` : onlyBoxes ? 'to the top' : 'out of its box'}.`, made);
  };
  const row = (b) => button([h('span', { class: 'to' }, fitWord(h('b', { dir: 'auto' }, b.data.name)), h('small', {}, wayOf(tree, tree.up.get(b.id)) || 'At the top')), h('span', { class: 'code' }, sayCode(codeOf(b)))], () => take(b.id));
  const draw = () => {
    const typed = filter.value.trim();
    const can = tree.order.filter((b) => canMove(tree, ids, b.id) && !(from.size === 1 && from.has(b.id)));
    const recent = (local.get('recent') ?? []).map((id) => can.find((b) => b.id === id)).filter(Boolean);
    const sorted = can.map((b) => [b, fold(`${wayOf(tree, b.id)} ${codeOf(b)}`)]);
    const words = fold(typed).split(/\s+/);
    const fits = typed ? sorted.filter(([, way]) => words.every((w) => way.includes(w))).map(([b]) => b).sort((a, b) => fold(b.data.name).startsWith(words[0]) - fold(a.data.name).startsWith(words[0]) || byName(a, b)) : [...recent, ...sorted.sort((a, b) => (a[1] < b[1] ? -1 : 1)).map(([b]) => b).filter((b) => !recent.includes(b))];
    rows.replaceChildren(
      ...(typed || (from.size === 1 && from.has(null)) ? [] : [button(onlyBoxes ? 'To the top, in no box' : 'Out, into no box', () => take(null))]),
      ...fits.slice(0, 80).map(row),
      ...(fits.length > 80 ? [h('p', {}, `${fits.length - 80} more. Type part of the name.`)] : []),
      ...(typed && !fits.some((b) => fold(b.data.name) === fold(typed))
        ? [button(`Make a new box, ${quoted(typed)}`, () => {
            const id = crypto.randomUUID();
            take(id, [{ do: 'create', kind: 'box', id, data: { name: typed.slice(0, 120), code: app.newCode(id) } }]);
          }, { class: 'main' })]
        : []),
      ...(!typed && !fits.length ? [h('p', {}, 'There is no other box yet. Type a name to make one.')] : []),
    ); // prettier-ignore
  };
  filter.addEventListener('input', draw);
  draw();
}

const labelOf = (b) => {
  const { tree } = look();
  return { code: codeOf(b), name: b.data.name, way: wayOf(tree, tree.up.get(b.id)), marks: Object.keys(MARKS).filter((m) => b.data.marks?.includes(m)), link: `${location.origin}/?box=${b.id}` };
};
/** Labels for some boxes: one can go out as a picture, any number to the printer. */
async function label(boxes) {
  const { tree } = look();
  await document.fonts.load(`900 40px ${FACE}`).catch(() => {});
  const [one] = boxes;
  const inside = boxes.length === 1 ? under(tree, one.id).slice(1) : [];
  const also = h('input', { type: 'checkbox' });
  const size = h('select', { id: 'labelSize' }, [[8, '8 on a page, for boxes'], [2, '2 on a page, for crates'], [1, '1 on a page']].map(([n, words]) => h('option', { value: n }, words))); // prettier-ignore
  size.value = local.get('labels') ?? 8;
  const error = h('p', { class: 'error', role: 'alert' });
  const guard = async (work) => {
    error.textContent = '';
    try {
      await work();
    } catch (e) {
      if (e.name !== 'AbortError') error.textContent = `That did not work: ${e.message}`;
    }
  };
  const picture = boxes.length === 1 ? await pictureOf(labelOf(one)) : null;
  openSheet(
    boxes.length === 1 ? 'Label' : `${count(boxes.length, 'label')}`,
    boxes.length === 1 ? h('div', { class: 'label' }, drawLabel(labelOf(one))) : null,
    h('div', { class: 'field' }, h('label', { for: 'labelSize' }, 'Size'), size),
    inside.length ? h('label', { class: 'check' }, also, ` Also the ${count(inside.length, 'box', 'boxes')} inside it`) : null,
    h('div', { class: 'row' },
      button('Print', () => {
        local.set('labels', Number(size.value));
        guard(() => printLabels((also.checked ? [...boxes, ...inside] : boxes).map(labelOf), size.value));
      }, { class: 'main' }),
      picture && canShare(picture) && button('Share picture', () => guard(() => navigator.share({ files: [picture] }))),
      picture && button('Save picture', () => save(picture))),
    error,
    h('p', { class: 'hint' }, 'Scan it with Scan in Stowaway and its list opens, with no signal too; the code can be read out and typed there. The phone’s own camera opens the link in a browser instead. On an iPhone that is not the app on your home screen, and you may have to sign in there.'),
  ); // prettier-ignore
}

/** Finds the box a label is for, or the thing a barcode is on. With `fill`, hands over what was read as it is. */
function scan({ fill } = {}) {
  if (fill) return openScanner({ ask: 'Scan its barcode', label: 'Or type the number', found: (text) => (fill(text.trim()), '') });
  openScanner({
    ask: 'Scan a label or a barcode',
    label: 'Or type the code on the box',
    async found(text) {
      const { elsewhere, box, text: number } = readScan(text, location.origin);
      if (elsewhere) return 'This label is from another Stowaway, not this one.';
      const find = () => (box ? boxesFor(look().tree, box) : thingsWith(look().tree, number));
      let hits = find();
      if (!hits.length && navigator.onLine) {
        await store.read(); // it may have been made on another phone a moment ago
        hits = find();
      }
      if (!hits.length && box?.length > 8 && store.wasRead()) return (go(`/?box=${box}`), ''); // the page says what became of it
      if (!hits.length) {
        if (!store.wasRead()) return 'Your boxes are not on this phone yet. Open the app once with a signal.';
        return box ? `No box here has ${box.length === 5 ? `the code ${sayCode(box.toUpperCase())}` : 'this label'}. It may have been deleted.` : `Nothing here has the number ${quoted(number)}.`;
      }
      if (box) go(hits.length === 1 ? `/?box=${hits[0].id}` : `/?box=${box}`);
      else if (hits.length === 1) go(`/?thing=${hits[0].id}`);
      else go(`/?find=${encodeURIComponent(number)}`);
      return '';
    },
  });
}

// ---- what Handroll and the browser say ----

const MINUTE = 60_000;
let whole = 0;
let later = 0;
/** Reads what changed. What was deleted shows only in a reading of everything, so there is one at least a minute later. */
function read() {
  clearTimeout(later);
  if (Date.now() - whole > MINUTE) {
    whole = Date.now();
    return store.read(true);
  }
  later = setTimeout(read, MINUTE - (Date.now() - whole) + 100);
  const { page, id } = at();
  if (page === 'thing' || page === 'change') store.check(id);
  return store.read(false);
}
/**
 * Finds out who is here. When somebody else has signed in since, in another tab or window, the page starts anew for them:
 * what the one before had typed or not yet sent is kept under their name.
 */
async function meet(who) {
  try {
    who ??= await net.who();
  } catch {
    return;
  }
  const before = signed.as;
  ({ me, people } = who);
  signed.as = typist.id = who.as;
  if (before === who.as) return render();
  if (before === undefined) screen?.known?.();
  else {
    for (const el of document.querySelectorAll('dialog[open]')) el.close();
    screen = screenKey = toldOf = told = null;
    toast(`${me.name} is signed in on this phone now.`);
  }
  await store.known();
}
signed.changed = () => signed.as !== undefined && meet();

handroll.on('change', () => (read(), meet()));
handroll.on('write-failed', () => store.drain()); // what is new is still kept here, and is asked after and sent again
handroll.on('auth-required', () => store.signedOut());
handroll.on('queue', ({ count: n }) => !n && store.drain());
handroll.on('shared', async ({ title, text, url, files }) => {
  const images = files.filter((f) => f.type.startsWith('image/'));
  if (images.length) return addFiles(images, null);
  const words = [title, text].find((t) => t?.trim()) ?? url;
  if (words) go(`/?add=thing&text=${encodeURIComponent(words.slice(0, 200))}`);
});
addEventListener('online', () => {
  store.drain();
  read();
  pictures.retry();
  render();
});
addEventListener('offline', render);
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && store.drain());
// Typed and not saved when the page goes for good: the drafts have it. What a form can save, it saves.
await store.open();
const opened = new URLSearchParams(location.search);
const last = await net.whoLast();
if (last) await meet(last); // so that a form knows whose half-typed words to show
draw();
meet();
read().then(() => store.drain());
if (opened.has('camera') || opened.has('scan')) {
  history.replaceState(null, '', '/');
  draw();
  if (opened.has('scan')) scan();
  else camera(null);
}
