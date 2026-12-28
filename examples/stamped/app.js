import { handroll } from '/_handroll/client.js';
import text from '/font-text.js';
import title from '/font-title.js';
import { createChart } from '/chart.js';
import { REGIONS, find, group, listed, ownPlace, placeOf, plain, unlisted } from '/names.js';
import { $, all, button, count, h, hush, placeToast, say, spoken, toast, typedDays } from '/page.js';
import { drawPoster, picture, words } from '/poster.js';
import { ahead, collect, dayOf, numbers, pages, spread, years } from '/rules.js';
import { forgetPrints, printed } from '/stamps.js';
import { createStore } from '/store.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';
import { globe, tapped } from '/world.js';

const INKS = {
  been: { label: 'Been', icon: 'M2.5 12.5l3-3 4 4 9-9.5 3 3L9.5 19.5z' },
  want: { label: 'Want to go', icon: 'M12 1.5l3.2 6.8 7.3 1-5.3 5.2 1.3 7.4-6.5-3.5-6.5 3.5 1.3-7.400L1.5 9.300l7.3-1z' },
  lived: { label: 'Lived', icon: 'M12 2L1.5 11.5h3V22h5.5v-6.5h4V22h5.5V11.5h3z' },
};
const icon = (path) => {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const shape = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  shape.setAttribute('d', path);
  svg.append(shape);
  return svg;
};
/**
 * How the screen is set out: 'wide' with a second screen beside the map, 'side' for a phone on its side, 'large' for large
 * letters on a small screen, or ''. It goes by the size of the letters too, which a media query is not told of when only
 * the page's own is changed.
 */
let fit = '';
function measure() {
  const letter = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const [w, h] = [innerWidth / letter, innerHeight / letter];
  const now = innerHeight < 500 && innerWidth > innerHeight * 1.3 ? 'side' : innerWidth >= 900 && w >= 47 ? 'wide' : h < 30 && w < 28 ? 'large' : '';
  if (now === fit) return false;
  document.body.dataset.fit = fit = now;
  return true;
}
measure();

let tab = 'map';
let ink = 'been'; // what a tap stamps: back to "been" each time the app opens, so that no tap means what was chosen last week
let places = new Map();
let odd = [];
let sums = numbers(places);
let marks = new Map(); // what the map draws
let by = 'region';
let open = null; // the key of the place whose box is open
let pinning = null; // the key of a place of one's own that is being put on the map

// ---- the records ----

let failure = null; // why the last reading failed
let queued = 0; // changes in Handroll's own queue
let signedOut = false;
const lost = []; // changes that could not be saved, in words

/** Handroll's answer to who is asking, read to its end: a request whose body is left unread stays open. */
async function askServer() {
  const res = await fetch('/api/me', { cache: 'no-store' });
  await res.arrayBuffer();
  return res;
}

/**
 * Saves a new record under the id it was given here. `records.create` picks an id of its own at each call, so a stamp
 * sent twice, over a connection that stalled as the app was closed, would be saved twice. This is the same request with
 * the id kept, and as the key too, for which the server answers a second sending with what the first one made. Offline
 * it waits in Handroll's queue as any other write does.
 */
async function create(kind, id, data) {
  let res;
  try {
    res = await fetch('/api/records', { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': id }, body: JSON.stringify({ kind, data, id }) });
  } catch {
    throw Object.assign(new Error('There is no connection.'), { status: 0, code: 'offline' });
  }
  const answer = await res.json().catch(() => null);
  if (res.status === 202) return { record: { id, kind, data, version: 1, created: answer.at, updated: answer.at, deleted: null, pending: true }, queued: true };
  if (!res.ok) throw Object.assign(new Error(), { message: `HTTP ${res.status}` }, answer?.error, { status: res.status });
  signedOut = false;
  return answer;
}

const store = createStore(handroll, {
  create,
  changed: (error) => {
    failure = error ?? null;
    render();
  },
  trouble: (error, op) => {
    const { places: named } = collect([{ id: 'x', data: op?.on ?? op?.data ?? {} }]);
    lost.push(`A change to ${[...named.values()][0]?.name ?? 'a stamp'} was not saved. ${error.message}`);
    render();
  },
  live: async () => {
    try {
      const { ok } = await askServer();
      if (ok) signedOut = false;
      return ok;
    } catch {
      return false;
    }
  },
  storage: (() => {
    try {
      return localStorage;
    } catch {
      return null;
    }
  })(),
  locks: navigator.locks,
  heard: (fn) => addEventListener('storage', (e) => fn(e.key)),
});

function read() {
  ({ places, odd } = collect(store.all()));
  sums = numbers(places);
  marks = new Map();
  for (const p of places.values()) {
    if (p.at) marks.set(p.key, { ...printOf(p), at: p.at });
  }
}
/** What a place's stamp says. One it is only hoped to see has no year yet. */
const printOf = (p, year = p.year) => ({ key: p.key, short: p.code ?? '', name: p.name, year: p.mark === 'want' ? '' : year, mark: p.mark });

/** Changes a place in every record it has, and gives the way back. */
function change(key, what) {
  const place = places.get(key);
  if (!place) return;
  for (const { id, change: one } of spread(place, what)) store.change(id, one);
}

function takeOut(key) {
  const place = places.get(key);
  if (!place) return;
  const kept = place.records.map((r) => r.data);
  for (const { id } of place.records) store.remove(id);
  toast(`${place.name} is taken out.`, ['Undo', () => kept.forEach((data) => store.create(data))]);
}

// The message lies over the end of the map that the last stamp is not at, clear of the button in its corner.
let landed = null;
placeToast(() => {
  const el = $('toast');
  const over = $('chart').offsetParent !== null && (tab === 'map' || fit === 'wide');
  el.classList.toggle('over', over);
  if (!over) return el.removeAttribute('style');
  const box = $('chart').getBoundingClientRect();
  const mark = landed && marks.get(landed);
  const low = mark && chart.view && chart.whereIs(mark)[1] > box.height * 0.55;
  Object.assign(el.style, { left: `${box.left + 10}px`, width: `${box.width - 20}px`, top: low ? `${box.top + 60}px` : '', bottom: low ? '' : `${innerHeight - box.bottom + 8}px` });
  landed = null;
});

const SAYS = {
  been: (name) => `${name} is stamped.`,
  want: (name) => `${name} is on your list to go to.`,
  lived: (name) => `${name} is stamped as a place you lived in.`,
};
/** Stamps a place that has no mark, with the ink chosen. `data`: its code, or the name and point of one's own. */
function stamp(data, mark = ink) {
  const id = store.create({ ...data, mark });
  const place = [...places.values()].find((p) => p.records.some((r) => r.id === id));
  landed = place.key;
  chart.land(place.key);
  navigator.vibrate?.(12);
  toast(
    SAYS[mark](place.name),
    ['Undo', () => store.remove(id)],
    ...(place.at ? [] : [['Put on map', () => pin(place.key)]]),
    ...(mark !== 'want' && place.at ? [['Add year', () => show(place.key, 'visit')]] : []),
  );
  return place;
}
function remark(key, mark) {
  const { mark: was, name } = places.get(key);
  change(key, { mark });
  landed = key;
  chart.land(key);
  toast(SAYS[mark](name), ['Undo', () => change(key, { mark: was })]);
}

// ---- the map ----

const kept = (key, value) => {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch {} // not allowed: the map opens as it does at first
  return null;
};
let map = kept('stamped.map') === 'seals' ? 'seals' : 'flat';
const chart = createChart($('world'), {
  kind: map,
  marks: () => marks,
  own(_view, x, y, stamps) {
    // A stamp lies on top of the land, so a finger on its middle means it and not what it covers.
    const on = stamps.find((s) => Math.hypot(s.x - x, s.y - y) < s.size * 0.36);
    if (on) return { own: on.mark.key };
    let best = null;
    let least = 18;
    for (const mark of marks.values()) {
      if (!mark.key.startsWith('own ')) continue;
      const [sx, sy] = chart.whereIs(mark);
      const d = Math.hypot(sx - x, sy - y);
      if (d < least) [best, least] = [mark, d];
    }
    return best && { own: best.key };
  },
  tap(what) {
    if (pinning) return null;
    if (what.own) return { count: () => shown(what.own) };
    if (what.open) return { count: () => choose(what.open) };
    if (what.self) return { count: () => chooseSelf(what.self) };
    const { code } = what.hit;
    const has = places.get(code);
    if (has && (has.mark === ink || ink === 'been' || has.mark !== 'want') && !(has.mark === 'want' && ink !== 'want')) return { count: () => shown(code) };
    // Shown at once and written down when no second tap has come: a double tap zooms, and stamps nothing.
    marks.set(code, { ...printOf({ key: code, code, name: what.hit.name, year: has?.year ?? '', mark: ink }), at: what.hit.at });
    chart.land(code);
    return { count: () => (has ? remark(code, ink) : stamp({ code })), undo: () => (read(), chart.draw()) };
  },
  moved(view) {
    if (!chart.aimed) return;
    const what = tapped(view, view.w / 2, view.h / 2);
    const has = what?.hit && places.get(what.hit.code);
    const words = what?.hit ? `${what.hit.name}, ${has ? INKS[has.mark].label : 'no stamp yet'}` : what?.open ? what.open.name : what?.self ? `${what.self.self}, in ${placeOf.get(what.self.host).name} on this map` : what?.nearer ? 'Several small places. Press Enter to go nearer.' : 'Open sea';
    say($('under'), words);
  },
});
$('in').onclick = () => chart.zoom(2.2);
$('out').onclick = () => chart.zoom(1 / 2.2);
$('all').onclick = () => chart.all();
$('begin').onclick = () => go('places');

const GLOBES = 'M8 3a5.5 5.5 0 1 1 0 11 5.5 5.5 0 0 1 0-11zM17.5 12.500a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM8 16.500a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z';
const FLAT = 'M2.5 5l6-1.5 7 2 6-1.500v15l-6 1.5-7-2-6 1.500z';
function showSwap() {
  const to = map === 'flat' ? 'seals' : 'flat';
  $('swap').replaceChildren(icon(to === 'seals' ? GLOBES : FLAT), to === 'seals' ? 'Seals' : 'Flat map');
  $('swap').setAttribute('aria-label', to === 'seals' ? 'Show the world as four seals' : 'Show the world as a flat map');
}
$('swap').onclick = () => {
  map = map === 'flat' ? 'seals' : 'flat';
  kept('stamped.map', map);
  chart.turn(map);
  showSwap();
};
showSwap();

/** Asks which was meant: `[label, what it does]`. */
function ask(name, words_, ...answers) {
  say($('whichName'), name);
  say($('whichWords'), words_);
  $('whichActs').replaceChildren(...answers.map(([label, fn]) => button(label, () => ($('which').close(), fn?.()))));
  settle($('which'), { quiet: 350 });
  $('which').showModal();
}
/** Land that several countries claim: the person says which one they were in, or none. */
const choose = (area) =>
  ask(
    area.name,
    `${area.claims.map((c) => placeOf.get(c).name).join(' and ')} each claim it, and the United Nations’ map leaves it open. Whose stamp did you get?`,
    ...area.claims.map((code) => [placeOf.get(code).name, () => tick(code, false)]),
    ['Neither'],
  );
/** A place that governs itself inside a country as the United Nations' map draws it. The same words for each of the six. */
function chooseSelf({ self, host }) {
  const { name } = placeOf.get(host);
  ask(self, `${self} governs itself. The United Nations’ map, which this one follows, draws it as part of ${name}. Which do you want to stamp?`, [name, () => (places.get(host)?.mark === ink ? show(host) : tick(host, false))], [`${self}, as a stamp of my own`, () => addOwn(self)], ['Neither']);
}
const WHY = 'The 195 are the 193 members of the United Nations and its two observer states, Palestine and Vatican City. ISO 3166, the list this app follows, has 54 more places. Some belong to one of the 195, some govern themselves, and on some the 195 do not agree. The app does not judge which is which: it counts them beside the 195.';
$('why').onclick = $('sheetWhy').onclick = () => {
  ask('The 195, and 54 more', WHY, ['Close']);
};

/** Lets the person put a place of their own on the map: the map is moved until the cross is there. */
function pin(key) {
  const place = places.get(key);
  if (!place) return;
  pinning = key;
  if ($('sheet').open) $('sheet').close();
  hush();
  go('map');
  say($('pinWords'), `Move the map until the cross is where ${place.name} is.`);
  if (place.at) requestAnimationFrame(() => chart.show(marks.get(key), 6));
  render();
  requestAnimationFrame(() => chart.cross(true));
}
const unpin = () => {
  pinning = null;
  chart.cross(false);
  render();
};
$('pinNot').onclick = unpin;
$('pinHere').onclick = () => {
  const { x, y, page } = chart.view;
  const on = page.charts.find((of) => of.flat || Math.hypot(x - of.x, y - of.y) <= of.r);
  if (!on) return say($('pinWords'), 'The cross is beside the map. Move it onto land or sea.');
  const key = pinning;
  const was = places.get(key)?.at;
  change(key, { at: globe(on, x, y).map((n) => Math.round(n * 1000) / 1000) });
  unpin();
  if (places.has(key)) toast(`${places.get(key).name} is on the map.`, ...(was ? [['Undo', () => change(key, { at: was })]] : []));
};

// ---- the ink ----

function inkPad(box, name, chosen, choose, short = false) {
  box.append(
    ...Object.entries(INKS).map(([key, { label, icon: path }]) => {
      const input = h('input', { type: 'radio', name, value: key, 'aria-label': label, onchange: () => choose(key) });
      return h('label', { 'data-ink': key }, input, h('span', {}, icon(path), h('b', {}, short ? label.split(' ')[0] : label)));
    }),
  );
  return () => {
    for (const input of all('input', box)) input.checked = input.value === chosen();
  };
}
const setInk = (key) => ((ink = key), render());
const showInk = [inkPad($('inks'), 'ink', () => ink, setInk, true), inkPad($('inks2'), 'ink2', () => ink, setInk)];

// ---- the list ----

/** A tick in the list: puts the mark on, changes it to the ink chosen, or takes off one that is already that. */
function tick(code, off = true) {
  const has = places.get(code);
  if (!has) stamp({ code });
  else if (has.mark !== ink) remark(code, ink);
  else if (off) takeOut(code);
}
const keepFocus = (e) => e.preventDefault();
function row(place, under = '') {
  const { code, name } = place;
  const box = h('span', { class: 'box', 'aria-hidden': 'true' });
  const line = h('small');
  const press = button('', () => tick(code), { class: 'tick' });
  press.append(box, h('span', {}, name, line));
  const li = h('li', {}, press);
  let more = null;
  const show_ = () => {
    const has = places.get(code);
    press.setAttribute('aria-pressed', String(!!has));
    if (has) press.dataset.mark = has.mark;
    else delete press.dataset.mark;
    if (box.dataset.is !== (has?.mark ?? '')) {
      box.dataset.is = has?.mark ?? '';
      box.replaceChildren(...(has ? [icon(INKS[has.mark].icon)] : []));
    }
    say(line, [under, has && has.mark !== 'been' && INKS[has.mark].label, has?.visits.length && has.visits.map((v) => v.slice(0, 4)).filter((y, i, a) => a.indexOf(y) === i).join(', ')].filter(Boolean).join(' · '));
    if (has && !more) li.append((more = button('Open', () => show(code), { class: 'more', 'aria-label': `Open ${name}` })));
    if (!has && more) {
      more.remove();
      more = null;
    }
  };
  show_();
  return { el: li, show: show_ };
}

const ASIDE = 'Not one of the 195';
let rows = null;
let heads;
/** The whole list is made when it is first looked at. */
function makeList() {
  rows = [];
  heads = new Map();
  for (const [region, subs] of Object.entries(REGIONS)) {
    const sum = h('span');
    const head = h('h2', { tabindex: '-1' }, region, ' ', sum);
    heads.set(region, sum);
    $('regions').append(head);
    $('jump').append(button(region, () => (head.scrollIntoView({ block: 'start' }), head.focus({ preventScroll: true }))));
    for (const sub of subs) {
      const list = listed.filter((p) => p.sub === sub).map((p) => row(p, p.un ? '' : ASIDE));
      rows.push(...list);
      $('regions').append(...(subs.length > 1 ? [h('h3', {}, sub)] : []), h('ul', { class: 'rows' }, list.map((r) => r.el)));
    }
  }
}

let foundRows = [];
let foundFor = null;
function showFound() {
  const typed = $('find').value.trim();
  $('found').hidden = !typed;
  $('listed').hidden = !!typed;
  if (typed === foundFor) return foundRows.forEach((r) => r.show());
  foundFor = typed;
  if (!typed) return $('found').replaceChildren();
  const found = find(typed);
  const some = group(typed);
  const oneOf = (list) => list.filter((p) => !found.some((f) => f.place.code === p.code)).map((p) => row(p, p.un ? '' : ASIDE));
  const grouped = some ? oneOf(some.places) : [];
  const single = found.map(({ place, also, part, city }) => row(place, part ? `${part} is counted here` : city ? `${city} is here` : also && plain(also) !== plain(place.name) ? `Also called ${also}` : place.un ? '' : ASIDE));
  foundRows = [...single, ...grouped];
  // A finger on a result keeps the keyboard up, ready for the next name.
  for (const { el } of foundRows) el.querySelector('.tick').addEventListener('mousedown', keepFocus);
  for (const { el } of foundRows) el.querySelector('.tick').addEventListener('click', nextName);
  const special = unlisted(typed);
  const own = special[0] ?? ownPlace(typed)?.name ?? typed;
  const exact = !!some || found.some(({ place, also }) => plain(place.name) === plain(typed) || plain(also ?? '') === plain(typed));
  const add = () => addOwn(own);
  $('found').replaceChildren(
    // A region typed out comes before a place that only sounds like it.
    ...(some ? [h('p', {}, some.say), h('ul', { class: 'rows' }, grouped.map((r) => r.el))] : []),
    ...(some && single.length ? [h('p', {}, 'Or did you mean')] : []),
    ...(single.length ? [h('ul', { class: 'rows' }, single.map((r) => r.el))] : []),
    ...(some && !special.length ? [] : special.length
      ? [h('p', {}, `${own} has no entry of its own in ISO 3166, the list this map follows. You can add it as a stamp of your own. It is counted apart from the 195.`)]
      : found.length
        ? []
        : [h('p', {}, `No place of the list is called “${typed}”. You can add it as a stamp of your own, counted apart from the 195.`)]),
    ...(exact && !special.length ? [] : [button(`Add “${own}” as my own stamp`, add, { class: special.length || !found.length ? 'go' : '' })]),
  );
}
/** The name typed is done with once its place is stamped. */
function nextName() {
  $('find').value = '';
  $('find').focus({ preventScroll: true });
  showFound();
  $('places').scrollTop = 0;
}
function addOwn(name) {
  const known = ownPlace(name);
  const key = `own ${plain(name) || name}`;
  if (places.has(key)) show(key);
  else {
    const place = stamp({ name: (known?.name ?? name).slice(0, 80), ...(known && { lon: known.at[0], lat: known.at[1] }) });
    if (place) nextName();
  }
}
$('find').oninput = showFound;
$('find').onkeydown = (e) => {
  if (e.key !== 'Enter') return;
  e.preventDefault();
  const [first] = find($('find').value);
  // A name of several places, or of none in the list, asks for a choice.
  if (group($('find').value)) return all('#found .tick')[0]?.focus();
  if (!first) return all('#found > button')[0]?.click();
  // Enter puts a stamp on, and never takes one off.
  tick(first.place.code, false);
  nextName();
};

// ---- the passport ----

/** Stamps are printed when their page comes near the screen. */
const eye = new IntersectionObserver(
  (seen) => {
    for (const { isIntersecting, target } of seen) {
      if (!isIntersecting) continue;
      print(target);
      eye.unobserve(target);
    }
  },
  { root: $('pages'), rootMargin: '0px 100% 0px 100%' },
);
const plates = new WeakMap();
function print(canvas) {
  const { thing, size } = plates.get(canvas);
  const px = size * Math.min(3, devicePixelRatio || 1);
  const from = printed(thing, px);
  [canvas.width, canvas.height] = [from.width, from.height];
  canvas.getContext('2d').drawImage(from, 0, 0);
}
function plate(place, size, year) {
  const canvas = h('canvas', { 'aria-hidden': 'true' });
  plates.set(canvas, { thing: printOf(place, year), size });
  return canvas;
}

const MARK_WORDS = { been: 'been', want: 'want to go', lived: 'lived there' };
let shownPages = '';
function showPages() {
  const list = pages(places, by);
  const now = JSON.stringify([by, list.map((p) => [p.title, p.groups.map((g) => [g.name, g.stamps.map((s) => [s.place.key, s.place.name, s.place.mark, s.year])])]), odd.map((o) => [o.record.id, o.why]), sums]);
  if (now === shownPages) return;
  shownPages = now;
  const box = $('pages');
  const { scrollLeft } = box;
  const focus = document.activeElement?.dataset?.open;
  eye.disconnect();
  box.replaceChildren(
    by === 'year' && sums.first ? yearsPage() : dataPage(),
    ...list.map(({ title: name, part, of, count: n, groups }) =>
      h(
        'article',
        { class: 'page', 'aria-label': of > 1 ? `${name}, page ${part} of ${of}` : name },
        h('h2', {}, name, h('small', {}, [name === 'Want to go' ? count(n, 'place', 'places') : count(n, 'stamp', 'stamps'), of > 1 && `page ${part} of ${of}`].filter(Boolean).join(' · '))),
        groups.map(({ name: year, stamps }) => [
          year && year !== name && h('h3', {}, year),
          h(
            'div',
            { class: 'sheetful' },
            stamps.map(({ place: p, year: y }) => h('button', { type: 'button', 'data-open': p.key, onclick: () => show(p.key), 'aria-label': `Open ${p.name}, ${[MARK_WORDS[p.mark], y].filter(Boolean).join(', ')}` }, plate(p, 124, y), h('span', {}, p.name))),
          ),
        ]),
      ),
    ),
  );
  for (const canvas of all('canvas', box)) eye.observe(canvas);
  reachable();
  box.scrollLeft = scrollLeft;
  if (focus) all('[data-open]', box).find((el) => el.dataset.open === focus)?.focus({ preventScroll: true });
  tellPage();
}

/** A page longer than the screen takes the focus, so that the arrow keys move it up and down. */
function reachable() {
  for (const page of all('.page', $('pages')))
    if (page.scrollHeight > page.clientHeight + 1) page.tabIndex = 0;
    else page.removeAttribute('tabindex');
}
new ResizeObserver(reachable).observe($('pages'));

/** The first page by year: every year with a visit, and how many places it saw. */
function yearsPage() {
  const list = years(places);
  const most = Math.max(...list.map((y) => y.places));
  return h(
    'article',
    { class: 'page data', 'aria-label': 'Your years' },
    h('h2', {}, 'Years on the road'),
    h(
      'div',
      { class: 'plain' },
      h(
        'dl',
        { class: 'years' },
        list.map(({ year, places: n, fresh }) => {
          const fill = h('i');
          fill.style.width = `${(n / most) * 100}%`;
          return [h('dt', {}, year), h('dd', { class: 'bar', 'aria-hidden': 'true' }, fill), h('dd', {}, fresh === n ? `${n} new` : `${count(n, 'place', 'places')}, ${fresh} new`)];
        }),
      ),
    ),
    h('p', { class: 'plain' }, 'A place seen in two years is in both here, and is still one of your count.'),
  );
}

function dataPage() {
  const { un, other, own, want, lived, first, latest, regions } = sums;
  const pair = (name, value) => [h('dt', {}, name), h('dd', {}, String(value))];
  const mrz = `P<STAMPED<<${String(un).padStart(3, '0')}<OF<195`.padEnd(44, '<');
  return h(
    'article',
    { class: 'page data', 'aria-label': 'Your numbers' },
    h('h2', {}, 'Bearer’s record'),
    odd.length > 0 && oddOnes(),
    h('div', { class: 'big plain' }, h('b', {}, String(un)), h('span', {}, `of 195: the 193 members of the United Nations and its two observer states. That is ${Math.round((un / 195) * 100)}%.`)),
    h(
      'div',
      { class: 'plain' },
      h('dl', {}, pair('Of 54 more in ISO 3166', other), own ? pair('Places of my own, counted apart', own) : [], lived ? pair('Lived in', lived) : [], pair('Want to go', want), first ? [pair('First stamp', first), pair('Latest stamp', latest)] : []),
    ),
    h(
      'div',
      { class: 'plain' },
      h(
        'dl',
        {},
        regions
          .filter((r) => r.of)
          .map(({ region, un: n, of, other: more }) => {
            const fill = h('i');
            fill.style.width = `${(n / of) * 100}%`;
            return [h('dt', {}, region), h('dd', {}, `${n} of ${of}${more ? ` + ${more}` : ''}`), h('div', { class: 'bar', 'aria-hidden': 'true' }, fill)];
          }),
      ),
      regions.some((r) => r.other) && h('p', {}, 'After the +: places there that are not one of the 195.'),
    ),
    h('p', { class: 'mrz', 'aria-hidden': 'true' }, mrz, h('br'), `${String(first ?? '').padEnd(6, '<')}${String(latest ?? '').padEnd(6, '<')}<<BEEN<THERE`.padEnd(44, '<')),
  );
}

/** Records that name no place: shown as they are, to be given one or taken out. */
function oddOnes() {
  return h(
    'div',
    { class: 'plain odd' },
    h('h3', {}, `${count(odd.length, 'record needs', 'records need')} a look`),
    h(
      'ul',
      {},
      odd.map(({ record, why }) => {
        const data = record.data && typeof record.data === 'object' ? record.data : {};
        const about = [data.name, data.visits, data.note].flat().filter((v) => typeof v === 'string' && v).join(', ').slice(0, 200);
        const pick = h('select', { 'aria-label': 'The place it means' }, h('option', { value: '' }, 'Choose its place'), listed.map((p) => h('option', { value: p.code }, p.name)));
        pick.onchange = () => pick.value && store.change(record.id, { code: pick.value, mark: ['been', 'want', 'lived'].includes(data.mark) ? data.mark : 'been' });
        return h('li', {}, h('p', {}, about ? `${why} It says: ${about}` : why), pick, ' ', button('Take out', () => (store.remove(record.id), toast('The record is taken out.', ['Undo', () => store.create(data)]))));
      }),
    ),
  );
}

const pageNow = () => {
  const box = $('pages');
  const mid = box.scrollLeft + box.clientWidth / 2;
  const list = all('.page', box);
  let best = 0;
  list.forEach((p, i) => {
    const at = (q) => Math.abs(q.offsetLeft - box.offsetLeft + q.offsetWidth / 2 - mid);
    if (at(p) < at(list[best])) best = i;
  });
  return [best, list];
};
function tellPage() {
  if ($('passport').offsetParent === null) return;
  const [i, list] = pageNow();
  say($('where'), `Page ${i + 1} of ${list.length}`);
  $('before').disabled = i === 0;
  $('after').disabled = i === list.length - 1;
}
const turn = (by_) => {
  const [i, list] = pageNow();
  const to = list[Math.min(list.length - 1, Math.max(0, i + by_))];
  to.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', inline: 'center', block: 'nearest' });
};
$('before').onclick = () => turn(-1);
$('after').onclick = () => turn(1);
$('pages').onkeydown = (e) => {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
  e.preventDefault();
  turn(e.key === 'ArrowLeft' ? -1 : 1);
};
let scrolled;
$('pages').onscroll = () => {
  clearTimeout(scrolled);
  scrolled = setTimeout(tellPage, 80);
};
for (const el of all('[data-by]'))
  el.onclick = () => {
    by = el.dataset.by;
    for (const other of all('[data-by]')) other.setAttribute('aria-pressed', String(other === el));
    $('pages').scrollLeft = 0;
    render();
  };

// ---- one place ----

const showMarks = inkPad($('marks'), 'mark', () => places.get(open)?.mark, (mark) => change(open, { mark }));

/** Opens a place's box, with the field `at` ready for typing. */
function show(key, at) {
  const place = places.get(key);
  if (!place) return;
  chart.settle();
  hush();
  open = key;
  $('visit').value = '';
  say($('visitError'), '');
  $('note').value = noted = place.note;
  fillBox();
  if (!$('sheet').open) $('sheet').showModal();
  $('sheet').scrollTop = 0;
  if (at) $(at).focus();
}
/** The box as a tap on the map opens it: it comes up under the finger, so its buttons wait until the tapping has stopped. */
function shown(key) {
  show(key);
  settle($('sheet'), { quiet: 350 });
}
let noted = ''; // the note as it was last saved or read
let noting;
function saveNote() {
  clearTimeout(noting);
  if (!open || $('note').value.trim() === noted.trim()) return;
  noted = $('note').value.trim();
  change(open, { note: noted });
}
// Kept as it is typed: nothing to press, and nothing lost when the app is closed.
$('note').oninput = () => {
  clearTimeout(noting);
  noting = setTimeout(saveNote, 500);
};
$('note').onblur = saveNote;
addEventListener('pagehide', saveNote);
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && saveNote());

let boxShows = '';
function fillBox() {
  const place = places.get(open);
  if (!place) return $('sheet').open && $('sheet').close();
  // Written on another device meanwhile, and nothing is being typed here.
  if (place.note !== noted && $('note').value.trim() === noted.trim()) $('note').value = noted = place.note;
  showMarks();
  const now = JSON.stringify([open, place.mark, place.visits, place.coming, place.unread, place.name, !!place.at]);
  if (now === boxShows) return;
  boxShows = now;
  const canvas = plate(place, 160);
  print(canvas);
  $('sheetStamp').replaceChildren(canvas);
  $('sheetStamp').classList.remove('pressed');
  void $('sheetStamp').offsetWidth;
  $('sheetStamp').classList.add('pressed');
  say($('sheetName'), place.name);
  $('sheetName').classList.toggle('long', place.name.length > 22);
  const kind = !place.code ? 'A stamp of your own, counted apart from the 195' : place.un ? `${place.sub}, one of the 195` : `${place.sub === place.region ? 'In ISO 3166' : place.sub}, not one of the 195`;
  say($('sheetKind'), [kind, place.also.length && `noted as ${place.also.join(', ')}`].filter(Boolean).join('; '));
  $('sheetWhy').hidden = !place.code || place.un;
  $('visits').replaceChildren(
    ...[...place.visits.map((v) => [v, spoken(v)]), ...place.coming.map((v) => [v, `${spoken(v)}, still to come`]), ...place.unread.map((v) => [v, `“${v}” is no date`])].map(([v, words_]) =>
      h('li', { class: dayOf(v) ? '' : 'unread' }, h('span', {}, words_), button('✕', () => (change(open, { drop: [v] }), $('visit').focus()), { 'aria-label': `Remove ${dayOf(v) ? words_ : v}` })),
    ),
  );
  $('pinIt').hidden = !!place.code;
  say($('pinIt'), place.at ? 'Move on the map' : 'Put on the map');
}
/** The days typed, or the reason they cannot be a visit. */
function readVisit(text_) {
  if (!text_.trim()) return { why: 'Enter a year, like 2019.' };
  const read_ = typedDays(text_);
  if (read_.why) return read_;
  const { days } = read_;
  if (days.some((d) => ahead(d))) return { why: `${days.map(spoken).join(' and ')} is still to come. Add it once you have been${places.get(open)?.mark === 'want' ? '' : ', and mark the place “Want to go” until then'}.` };
  if (days.some((d) => Number(d.slice(0, 4)) < 1900)) return { why: 'The app keeps visits from 1900 on.' };
  if (days.some((d) => !dayOf(d))) return { why: `There is no such day as ${text_.trim()}.` };
  return { days };
}
$('visitForm').onsubmit = (e) => {
  e.preventDefault();
  const { days = [], why } = readVisit($('visit').value);
  say($('visitError'), why ?? '');
  $('visit').toggleAttribute('aria-invalid', !!why);
  if (why) return $('visit').focus();
  change(open, { add: days });
  $('visit').value = '';
};
$('visit').setAttribute('aria-describedby', 'visitError');
$('remove').onclick = () => {
  saveNote();
  const key = open;
  $('sheet').close();
  takeOut(key);
};
$('pinIt').onclick = () => pin(open);
$('sheet').addEventListener('close', () => {
  // A year typed and not added is meant to be there.
  const { days } = readVisit($('visit').value);
  if (open && days && places.has(open)) change(open, { add: days });
  saveNote();
  open = null;
  boxShows = '';
});
// The phone's back closes a box, as it closes a screen of any other app: an open box is a step in the page's history.
const steps = new MutationObserver(() => {
  const any = all('dialog[open]').length > 0;
  if (any && !history.state?.box) history.pushState({ box: true }, '');
  else if (!any && history.state?.box) history.back();
});
for (const box of all('dialog')) steps.observe(box, { attributes: true, attributeFilter: ['open'] });
addEventListener('popstate', () => {
  // The question lies over the place it is asked of, and goes first.
  if (!history.state?.box) all('dialog[open]').at(-1)?.close();
});
if (history.state?.box) history.back(); // reloaded with a box open

for (const box of all('dialog')) {
  for (const el of all('[data-close]', box)) el.onclick = () => box.close();
  let outside = false;
  box.addEventListener('pointerdown', (e) => (outside = e.target === box && (e.offsetY < 0 || e.offsetX < 0 || e.offsetX > box.clientWidth || e.offsetY > box.clientHeight)));
  box.addEventListener('click', (e) => outside && e.target === box && box.close());
}

// ---- the picture ----

let form = 'tall';
let shot = null; // { file, url, id }
let making = 0;
/** The picture is made as this screen opens: the share sheet opens only straight from a tap. */
async function makePoster() {
  const own = $('withOwn').checked;
  const dated = $('withYears').checked;
  const list = [...places.values()].filter((p) => p.mark !== 'want' && marks.has(p.key) && (p.code || own)).sort((a, b) => a.created - b.created || (a.key < b.key ? -1 : 1));
  // One's own without a point on the map have a stamp all the same.
  if (own) for (const p of places.values()) if (!p.code && !marks.has(p.key) && p.mark !== 'want') list.push(p);
  $('ownToo').hidden = !sums.own;
  say($('ownToo').lastElementChild, sums.own === 1 ? 'With the place of my own, and its name' : `With my ${sums.own} own places, and their names`);
  const id = JSON.stringify([form, own, dated, list.map((p) => [p.key, p.name, p.mark, p.year]), document.fonts.size]);
  if (shot?.id === id) return;
  const mine = ++making;
  shot = null;
  $('send').disabled = $('keep').disabled = true;
  $('poster').hidden = !list.length;
  if (!list.length) return say($('told'), 'Stamp a place first, then there is something to show.');
  say($('told'), 'Drawing your picture…');
  await lettering;
  // Lets the screen show before the drawing, which takes a moment on a slow phone.
  await new Promise((r) => setTimeout(r, 30));
  if (mine !== making) return;
  const sum = { ...sums, own: own ? sums.own : 0 };
  if (!own) Object.assign(sum, (({ first, latest }) => ({ first, latest }))(numbers(new Map(list.map((p) => [p.key, p])))));
  if (!dated) sum.first = sum.latest = null;
  try {
    const blob = await picture(drawPoster(form, list.map((p) => ({ ...printOf(p, dated ? p.year : ''), at: p.at, latest: p.visits.at(-1) ?? '' })), sum));
    if (mine !== making) return;
    if ($('poster').src) URL.revokeObjectURL($('poster').src);
    shot = { id, file: new File([blob], `stamped-${form}.png`, { type: 'image/png' }), url: URL.createObjectURL(blob) };
    const { main, more } = words(sum);
    $('poster').alt = `A map with ${count(list.length, 'stamp', 'stamps')} on it: ${main}${more ? `, and ${more}` : ''}.`;
    $('poster').src = shot.url;
    say($('told'), '');
    $('send').disabled = $('keep').disabled = false;
  } catch (error) {
    say($('told'), `The picture could not be made. ${error.message}`);
  }
}
function download(why = '') {
  h('a', { href: shot.url, download: shot.file.name }).click();
  say($('told'), `${why}Your browser is saving ${shot.file.name}.`);
}
$('send').onclick = async () => {
  if (!shot) return;
  const data = { files: [shot.file] };
  if (!navigator.canShare?.(data)) return download('This browser cannot share a picture. ');
  say($('told'), '');
  try {
    await navigator.share(data);
    say($('told'), 'Handed to the app you chose.');
  } catch (error) {
    if (error.name === 'AbortError') say($('told'), 'Not shared.');
    else download('Sharing did not work here. ');
  }
};
$('keep').onclick = () => shot && download();
$('withOwn').onchange = $('withYears').onchange = () => makePoster();
for (const el of all('[data-form]'))
  el.onclick = () => {
    form = el.dataset.form;
    for (const other of all('[data-form]')) other.setAttribute('aria-pressed', String(other === el));
    makePoster();
  };

// ---- the whole screen ----

function go(to) {
  if (to !== tab) hush();
  tab = to;
  if (pinning && to !== 'map') unpin();
  render();
  if (to === 'places' && matchMedia('(hover: none)').matches === false) $('find').focus({ preventScroll: true });
}
for (const el of all('#tabs button')) el.onclick = () => go(el.dataset.tab);
$('tally').onclick = () => {
  $('pages').scrollLeft = 0;
  go('passport');
  $('pages').scrollLeft = 0;
};
new ResizeObserver(() => measure() && render()).observe($('tabs'));
addEventListener('resize', () => measure() && render());

function render() {
  read();
  // Beside the map there is always a second screen.
  const side = fit === 'wide' && tab === 'map' ? 'places' : tab;
  document.body.dataset.tab = side;
  for (const el of all('#tabs button')) {
    if (el.dataset.tab === side) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  }
  const total = sums.un;
  if ($('tally').dataset.n !== String(total)) {
    $('tally').dataset.n = total;
    $('tally').replaceChildren(h('b', {}, String(total)), ' of 195');
  }
  $('tally').setAttribute('aria-label', `${total} of 195 UN members and observers. Your numbers`);
  $('empty').hidden = !!places.size || !store.ready() || !!pinning;
  $('pin').hidden = !pinning;
  $('tray').hidden = !!pinning;
  showInk.forEach((fn) => fn());
  notices();
  if (side === 'places') {
    if (!rows) makeList();
    else if (!$('listed').hidden) rows.forEach((r) => r.show());
    showFound();
    if (!$('listed').hidden) for (const { region, un, of, other, others } of sums.regions) say(heads.get(region), of ? `${un} of ${of}${other ? ` + ${other} of ${others}` : ''}` : `${other} of ${others}`);
  }
  if (side === 'passport') showPages();
  if (side === 'share') makePoster();
  if (open) fillBox();
  chart.draw();
}

let noticed = '';
function notices() {
  const waiting = queued + store.unsent();
  const kept = waiting ? `${count(waiting, 'change is', 'changes are')} kept on this device and will be sent.` : '';
  const state = signedOut ? 'out' : !navigator.onLine ? (waiting ? 'offline' : '') : failure && !store.ready() ? 'failed' : waiting && slow ? 'slow' : '';
  const now = [state, waiting, lost.length].join();
  if (now === noticed) return;
  noticed = now;
  const again = h('a', { href: '/install' }, 'Sign in again');
  $('sync').replaceChildren(
    ...({
      out: ['This device is signed out of Handroll. ', kept || 'Nothing is lost, and you can go on.', ' ', again],
      offline: [`No connection. ${kept}`],
      failed: ['Your stamps could not be read. ', button('Try again', () => store.load())],
      slow: [`Not sent yet. ${kept}`],
    }[state] ?? []),
  );
  $('lost').replaceChildren(...(lost.length ? [...lost.map((line) => h('p', {}, line)), button('Close', () => ((lost.length = 0), render()))] : []));
}
// A change is on its way for a moment each time. Only one that stays unsent is worth saying.
let slow = false;
let unsentSince = 0;
setInterval(() => {
  const waiting = queued + store.unsent() > 0;
  unsentSince = waiting ? unsentSince || Date.now() : 0;
  const now = waiting && Date.now() - unsentSince > 4000;
  if (now === slow) return;
  slow = now;
  notices();
}, 1000);

handroll.on('change', () => store.load());
handroll.on('auth-required', () => ((signedOut = true), render()));
handroll.on('write-failed', (error) => store.refused(error));
handroll.on('queue', ({ count: n }) => {
  queued = n;
  if (!n) store.emptied();
  render();
});
addEventListener('online', () => (store.drain(), render()));
addEventListener('offline', () => render());
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && store.drain());

const load = (name, base64) => new FontFace(name, Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)), { weight: '400 700' }).load().then((font) => document.fonts.add(font));
/** The letters of the stamps. The screens are there before them, and are drawn again with them. */
const lettering = Promise.allSettled([load('Asset', title), load('Barlow Semi Condensed', text)]).then(() => {
  forgetPrints();
  shownPages = boxShows = '';
  render();
});

render();
store.load();
handroll.queue.count().then((n) => ((queued = n), render()));
