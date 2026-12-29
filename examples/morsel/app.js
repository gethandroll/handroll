import { handroll } from '/_handroll/client.js';
import * as L from './lib.js';
import { pantryItems } from './pantry.js';
import { findSwaps, ingredientName } from './swaps.js';

const { el } = L;
const $ = (id) => document.getElementById(id);
const view = $('view');
// The library's empty state is in the page from the start; every page hides it, and the library shows it.
const emptyEl = $('empty');
const heading = $('heading');
const backBtn = $('back');
const actionsEl = $('actions');
const tabsEl = $('tabs');
const statusEl = $('status');
const timersEl = $('timers');

const store = {
  recipes: [], groceries: [], meals: [],
  loaded: { recipe: false, grocery_item: false, planned_meal: false },
};
const ui = {
  query: '', filter: 'all',
  sort: localStorage.getItem('sort') || 'az',
  metric: localStorage.getItem('metric') === '1',
  planLayout: localStorage.getItem('planLayout') === 'list' ? 'list' : 'schedule',
  scale: {}, checked: {}, cookStep: {},
  pendingShare: null, backTarget: '#/',
};
let caps = { fav: false, rating: false, cooked: false, grocery: false, plan: false };
let pageAbort = new AbortController();

// ---------- small UI helpers ----------
function btn(text, onclick, cls = '', attrs = {}) {
  return el('button', { type: 'button', class: cls, onclick, ...attrs }, text);
}

let statusTimer;
function say(msg, ms = 2800) {
  statusEl.replaceChildren(el('span', { text: msg }));
  statusEl.hidden = false;
  clearTimeout(statusTimer);
  if (ms) statusTimer = setTimeout(() => { statusEl.hidden = true; }, ms);
}

function showUndo(msg, eventId) {
  statusEl.replaceChildren(el('span', { text: msg }), btn('Undo', async () => {
    statusEl.hidden = true;
    try { await handroll.undo(eventId); store.loaded.recipe = false; route(); say('Restored.'); }
    catch (err) { fail(err); }
  }, 'undo'));
  statusEl.hidden = false;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { statusEl.hidden = true; }, 8000);
}

function fail(err) {
  console.error(err);
  if (err?.status === 409) {
    if (err.current) remember(err.current);
    say('That changed somewhere else. Showing the latest.');
    route();
  } else if (err?.status === 0) say('You are offline. Try again when you have a connection.');
  else if (err?.status === 403) say('This phone can’t change that.');
  else if (err?.status === 422) say(`That doesn’t fit${err.field ? ` (${err.field})` : ''}.`);
  else say('That didn’t work. Try again.');
}

function openDialog(title, body, actions = []) {
  const dlg = el('dialog', { class: 'sheet', 'aria-label': title },
    el('div', { class: 'sheet-head' },
      el('h2', { text: title }),
      btn('✕', () => dlg.close(), 'icon', { 'aria-label': 'Close' })),
    el('div', { class: 'sheet-body' }, body),
    actions.length ? el('div', { class: 'sheet-actions' }, actions) : null);
  // Close on a tap outside the sheet, but only for a press that started there, so the
  // finger lifting after a long press that opened the sheet doesn't close it again.
  let armed = false;
  dlg.addEventListener('pointerdown', (e) => { armed = e.target === dlg; });
  dlg.addEventListener('click', (e) => { if (e.target === dlg && armed) dlg.close(); armed = false; });
  dlg.addEventListener('close', () => dlg.remove());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

function stars(n) { return n ? '★'.repeat(n) : ''; }

// ---------- press and hold: swaps and more ----------
const FINE_POINTER = matchMedia('(hover: hover) and (pointer: fine)');
function holdVerb() { return FINE_POINTER.matches ? 'Right-click' : 'Press and hold'; }
let lastHold = 0;

// Calls fn on a long press (touch or pen), a right-click, or the keyboard's menu key.
// A tap still does what it always did; the click that ends a long press is swallowed.
function onHold(node, fn) {
  let timer = null; let start = null; let fired = false;
  const clear = () => { clearTimeout(timer); timer = null; node.classList.remove('pressing'); };
  const fire = () => {
    clear();
    if (Date.now() - lastHold < 700) return;
    lastHold = Date.now();
    try { navigator.vibrate?.(12); } catch {}
    fn();
  };
  node.addEventListener('pointerdown', (e) => {
    fired = false;
    if (e.pointerType === 'mouse' || e.button !== 0) return;
    start = [e.clientX, e.clientY];
    node.classList.add('pressing');
    timer = setTimeout(() => { fired = true; fire(); }, 480);
  });
  node.addEventListener('pointermove', (e) => {
    if (timer && start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 10) clear();
  });
  for (const t of ['pointerup', 'pointercancel']) node.addEventListener(t, () => { if (timer) clear(); });
  node.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    if (timer) fired = true;
    fire();
  });
  node.addEventListener('click', (e) => {
    if (fired) { e.preventDefault(); e.stopPropagation(); fired = false; }
  }, true);
}

function holdable(li, line, ctx = {}) {
  li.classList.add('holdable');
  onHold(li, () => moreOptions(line, ctx));
  return li;
}

async function noteSwap(recipe, name, s) {
  const latest = store.recipes.find((x) => x.id === recipe.id) || recipe;
  const amount = s.amount ? ` (${s.amount.charAt(0).toLowerCase()}${s.amount.slice(1)})` : '';
  const line = `Swap: ${s.use} for ${name}${amount}. ${s.how || ''}`.trim();
  const notes = latest.data.notes ? `${latest.data.notes}\n${line}` : line;
  try {
    await patchRecipe(latest, { notes });
    say('Added to this recipe’s notes.');
    if (currentPage()[0] === 'r') { const y = window.scrollY; await showDetail(recipe.id); window.scrollTo(0, y); }
  } catch (err) { fail(err); }
}

function moreOptions(line, { recipe = null, display = null } = {}) {
  const name = ingredientName(line) || String(line || '').trim();
  const found = findSwaps(line);
  const title = name ? name.charAt(0).toUpperCase() + name.slice(1) : 'Ingredient';
  const shown = String(display || line || '').trim();
  const web = `https://duckduckgo.com/?q=${encodeURIComponent(`substitute for ${name} in cooking`)}`;
  const body = el('div', { class: 'more' },
    shown && shown.toLowerCase() !== name.toLowerCase() ? el('p', { class: 'muted small more-line', text: shown }) : null,
    el('h3', { class: 'pick-head', text: 'Swaps' }),
    found?.tip ? el('p', { class: 'swap-tip', text: found.tip }) : null,
    found
      ? el('ul', { class: 'swaps' }, found.swaps.map((s) => el('li', { class: 'swap' },
        el('div', { class: 'swap-head' }, el('strong', { text: s.use }), s.amount ? el('span', { class: 'swap-amt', text: s.amount }) : null),
        s.how ? el('p', { class: 'swap-how', text: s.how }) : null,
        recipe ? btn('Note it on this recipe', () => { dlg.close(); noteSwap(recipe, name, s); }, 'ghost small note-swap') : null)))
      : el('p', { class: 'muted', text: `No swaps saved for ${name || 'this'} yet.` }),
    el('a', { class: 'more-link', href: web, target: '_blank', rel: 'noopener noreferrer', text: found ? 'Search the web for more swaps' : 'Search the web for swaps' }),
    el('h3', { class: 'pick-head', text: 'More options' }),
    el('div', { class: 'more-actions' },
      name ? btn(`Find recipes with ${name}`, () => { dlg.close(); ui.query = name; ui.filter = 'all'; go('#/'); }, 'ghost') : null,
      recipe && caps.grocery && caps.plan ? btn('Add to Pantry list', async () => {
        dlg.close();
        try { await create('grocery_item', { name, aisle: L.aisleOf(name), checked: false }); say(`Added ${name} to your Pantry.`); } catch (err) { fail(err); }
      }, 'ghost') : null));
  const dlg = openDialog(title, body);
  return dlg;
}

// ---------- data ----------
async function loadCaps() {
  try {
    const { me } = handroll;
    const app = await me();
    const kinds = Object.fromEntries((app.kinds || []).map((k) => [k.name, k]));
    const props = kinds.recipe?.schema?.properties || {};
    const writable = (n) => !!kinds[n] && kinds[n].access !== 'read';
    caps = {
      fav: !!props.favorite, rating: !!props.rating, cooked: !!props.last_cooked,
      grocery: writable('grocery_item'), plan: writable('planned_meal'),
    };
  } catch (err) { console.warn('me() failed', err); }
  for (const b of tabsEl.querySelectorAll('[data-tab]')) {
    const t = b.dataset.tab;
    b.hidden = (t === 'plan' && !caps.plan) || (t === 'pantry' && !(caps.grocery && caps.plan));
  }
  tabsEl.dataset.count = String(1 + caps.plan + (caps.grocery && caps.plan));
}

const LISTS = { recipe: 'recipes', grocery_item: 'groceries', planned_meal: 'meals' };

async function listAll(kind) {
  const out = [];
  let cursor;
  for (let i = 0; i < 50; i++) {
    const res = await handroll.records.list({ kind, cursor, limit: 100 });
    out.push(...res.records.filter((r) => !r.deleted));
    cursor = res.cursor || undefined;
    if (!cursor) break;
  }
  return out;
}

async function ensure(kind, force = false) {
  if (kind === 'grocery_item' && !caps.grocery) return;
  if (kind === 'planned_meal' && !caps.plan) return;
  if (store.loaded[kind] && !force) return;
  store[LISTS[kind]] = await listAll(kind);
  store.loaded[kind] = true;
}

function remember(rec) {
  if (!rec?.id || !LISTS[rec.kind]) return;
  const key = LISTS[rec.kind];
  store[key] = store[key].filter((x) => x.id !== rec.id);
  if (!rec.deleted) store[key].push(rec);
}
function forget(id) {
  for (const key of Object.values(LISTS)) store[key] = store[key].filter((x) => x.id !== id);
}

async function getRecipe(id) {
  return store.recipes.find((r) => r.id === id) || (await handroll.records.get(id));
}

async function patchRecipe(r, changes) {
  const data = { ...r.data, ...changes };
  for (const [k, v] of Object.entries(changes)) if (v == null || v === false || v === 0) delete data[k];
  const { record } = await handroll.records.update(r.id, data, r.version);
  remember(record);
  return record;
}

async function create(kind, data) {
  const { record } = await handroll.records.create(kind, data);
  remember(record);
  return record;
}

async function removeRecord(r) {
  const res = await handroll.records.remove(r.id, r.version);
  forget(r.id);
  return res;
}

// ---------- planned meals ----------
// A meal planned with no date yet is stored with date "TBD".
const TBD = 'TBD';
function isDated(date) { return /^\d{4}-\d{2}-\d{2}$/.test(String(date || '')); }
function byPlanDate(a, b) {
  const da = isDated(a.data.date);
  const db = isDated(b.data.date);
  if (da !== db) return da ? -1 : 1;
  return da ? a.data.date.localeCompare(b.data.date) : (a.created || 0) - (b.created || 0);
}
function upcomingMeals() {
  const today = L.isoDay();
  return store.meals.filter((m) => !isDated(m.data.date) || m.data.date >= today).sort(byPlanDate);
}
function plannedDates(recipeId) {
  return upcomingMeals().filter((m) => m.data.recipe_id === recipeId).map((m) => m.data.date);
}
function planLabel(date) { return isDated(date) ? L.dayLabel(date) : 'No date yet'; }
function shortDay(date) {
  if (!isDated(date)) return TBD;
  const label = L.dayLabel(date);
  return label === 'Today' || label === 'Tomorrow' ? label.toLowerCase() : label;
}

// ---------- routing ----------
function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
function currentPage() { return location.hash.replace(/^#/, '').split('/').filter(Boolean); }

function chrome({ title, back = null, actions = [], tab = null, bare = false }) {
  heading.textContent = title;
  document.title = title === 'Morsel' ? 'Morsel' : `${title} · Morsel`;
  backBtn.hidden = !back;
  ui.backTarget = back || '#/';
  actionsEl.replaceChildren(...actions.filter(Boolean));
  tabsEl.hidden = !tab || tabsEl.dataset.count === '1';
  for (const b of tabsEl.querySelectorAll('[data-tab]')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  }
  document.body.classList.toggle('cooking', bare);
  emptyEl.hidden = true;
  document.body.classList.toggle('has-tabs', !tabsEl.hidden);
}

async function route() {
  pageAbort.abort();
  pageAbort = new AbortController();
  releaseWake();
  const [page, id] = currentPage();
  window.scrollTo(0, 0);
  try {
    if (page === 'r' && id) return await showDetail(id);
    if (page === 'cook' && id) return await showCook(id);
    if (page === 'edit' && id) return await showForm(id);
    if (page === 'new') return await showForm(null);
    if (page === 'plan') return await showPlan();
    if (page === 'pantry' || page === 'groceries') return await showPantry();
    return await showLibrary();
  } catch (err) {
    console.error(err);
    chrome({ title: 'Morsel', back: '#/' });
    view.replaceChildren(
      el('p', { class: 'empty', text: err?.status === 0
        ? 'You are offline and this isn’t saved on this phone yet.'
        : err?.status === 404 ? 'This recipe is gone.' : 'Something went wrong loading this.' }),
      btn('Back to recipes', () => go('#/')));
  }
}

// ---------- library ----------
function totalMinutes(d) {
  let sec = 0;
  for (const f of [d.prep_time, d.cook_time]) {
    const t = L.timerPieces(String(f || '')).find((p) => typeof p === 'object');
    if (t) sec += t.seconds;
  }
  return sec ? sec / 60 : Infinity;
}

const SORTS = {
  az: ['A to Z', (a, b) => (a.data.title || '').localeCompare(b.data.title || '')],
  recent: ['Recently added', (a, b) => (b.created || 0) - (a.created || 0)],
  rating: ['Top rated', (a, b) => (b.data.rating || 0) - (a.data.rating || 0)],
  cooked: ['Recently cooked', (a, b) => String(b.data.last_cooked || '').localeCompare(String(a.data.last_cooked || ''))],
  quick: ['Quickest', (a, b) => totalMinutes(a.data) - totalMinutes(b.data)],
};

function matches(r, q) {
  if (!q) return true;
  const d = r.data;
  const hay = [d.title, d.source, d.notes, ...(d.ingredients || []), ...(d.tags || [])].join(' ').toLowerCase();
  return q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w));
}

function passesFilter(r) {
  const f = ui.filter;
  if (f === 'fav') return !!r.data.favorite;
  if (f === 'planned') return plannedDates(r.id).length > 0;
  if (f.startsWith('tag:')) return (r.data.tags || []).includes(f.slice(4));
  return true;
}

function tile(d, cls) {
  const t = el('span', { class: `${cls} tile`, 'aria-hidden': 'true' },
    el('span', { class: 'tile-letter', text: (d.title || '?').trim().charAt(0).toUpperCase() }));
  t.style.background = L.tileColor(d.title);
  return t;
}

// A picture from most sites is not let in here, and none comes offline: the tile then stands in for it.
function picture(d, cls, loading) {
  const src = L.safeUrl(d.image, true);
  if (!src) return tile(d, cls);
  const img = el('img', { class: cls, alt: '', loading });
  img.addEventListener('error', () => img.replaceWith(tile(d, cls)), { once: true });
  img.src = src;
  return img;
}

function card(r) {
  const d = r.data;
  const time = d.cook_time || d.prep_time;
  const meta = [time, stars(d.rating)].filter(Boolean).join(' · ');
  const planned = caps.plan ? plannedDates(r.id)[0] : null;
  return el('li', {}, el('a', { href: `#/r/${r.id}`, class: 'card' },
    picture(d, 'card-media', 'lazy'),
    d.favorite ? el('span', { class: 'card-fav', 'aria-label': 'Favorite', role: 'img' }, '♥') : null,
    el('span', { class: 'card-body' },
      el('span', { class: 'card-title', text: d.title || 'Untitled' }),
      meta ? el('span', { class: 'card-meta', text: meta }) : null,
      planned ? el('span', { class: 'card-plan', text: `Planned ${shortDay(planned)}` }) : null,
      r.pending ? el('span', { class: 'card-meta', text: 'Not synced yet' }) : null)));
}

async function showLibrary() {
  chrome({ title: 'Morsel', tab: 'recipes', actions: [btn('Add', () => go('#/new'), 'primary')] });
  if (!store.loaded.recipe) {
    view.replaceChildren(el('p', { class: 'empty', text: 'Loading recipes…' }));
    await ensure('recipe');
  }
  try { await ensure('planned_meal'); } catch (err) { console.warn(err); }
  if (!store.recipes.length) {
    view.replaceChildren();
    emptyEl.hidden = false;
    return;
  }

  const counts = new Map();
  for (const r of store.recipes) for (const t of r.data.tags || []) counts.set(t, (counts.get(t) || 0) + 1);
  const topTags = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 10).map(([t]) => t);
  const filters = [['all', 'All'], caps.fav && ['fav', '♥ Favorites'], caps.plan && ['planned', 'Planned'],
    ...topTags.map((t) => [`tag:${t}`, t])].filter(Boolean);
  if (!filters.some(([k]) => k === ui.filter)) ui.filter = 'all';
  const sortKeys = Object.keys(SORTS).filter((k) => (k !== 'rating' || caps.rating) && (k !== 'cooked' || caps.cooked));
  if (!sortKeys.includes(ui.sort)) ui.sort = 'az';

  const grid = el('ul', { class: 'grid' });
  const count = el('p', { class: 'count', 'aria-live': 'polite' });
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Filter recipes' },
    filters.map(([key, label]) => btn(label, () => {
      ui.filter = key;
      for (const c of chips.children) c.setAttribute('aria-pressed', String(c.dataset.key === key));
      render();
    }, 'chip', { 'data-key': key, 'aria-pressed': String(key === ui.filter) })));

  const sortSel = el('select', { id: 'sort', onchange: (e) => { ui.sort = e.target.value; localStorage.setItem('sort', ui.sort); render(); } },
    sortKeys.map((k) => el('option', { value: k, selected: k === ui.sort }, SORTS[k][0])));

  const input = el('input', {
    id: 'q', type: 'search', placeholder: 'Search titles, ingredients, tags', autocomplete: 'off', enterkeyhint: 'search',
    oninput: (e) => { ui.query = e.target.value; render(); },
  });
  input.value = ui.query;

  function render() {
    const shown = store.recipes.filter((r) => passesFilter(r) && matches(r, ui.query)).sort(SORTS[ui.sort][1]);
    count.textContent = `${shown.length} ${shown.length === 1 ? 'recipe' : 'recipes'}`;
    grid.replaceChildren(...(shown.length ? shown.map(card)
      : [el('li', { class: 'empty grid-empty', text: ui.query ? `Nothing matches “${ui.query}”.` : 'Nothing here yet.' })]));
  }

  view.replaceChildren(
    el('div', { class: 'search' }, el('label', { for: 'q', class: 'visually-hidden', text: 'Search recipes' }), input),
    chips,
    el('div', { class: 'list-bar' }, count,
      el('div', { class: 'sort' }, el('label', { for: 'sort', text: 'Sort' }), sortSel)),
    grid);
  render();
}

// ---------- detail ----------
function timerize(text, label) {
  return L.timerPieces(text).map((p) => (typeof p === 'string' ? p
    : el('button', { type: 'button', class: 'timer-chip', 'aria-label': `Start a ${p.label} timer`, onclick: () => startTimer(label || 'Timer', p.seconds) },
      el('span', { 'aria-hidden': 'true' }, '⏱ '), p.label)));
}

function stepContent(text) {
  const s = ui.metric ? L.metricTemps(text) : text;
  const { title, body } = L.splitStepTitle(s);
  const label = title ? title.replace(/\s*\(.*\)\s*$/, '') : null;
  if (!title) return timerize(body, null);
  // "Season (3 min)": show the name, then the time as its own timer chip.
  const paren = title.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  const head = paren && L.timerPieces(paren[2]).some((p) => typeof p === 'object')
    ? [el('strong', { class: 'step-title', text: paren[1] }), ' ', timerize(paren[2], label)]
    : [el('strong', { class: 'step-title' }, timerize(title, label))];
  return [...head, ' ', timerize(body, label)];
}

function ingredientList(r, factor) {
  const checked = (ui.checked[r.id] ||= new Set());
  const ul = el('ul', { class: 'ingredients' });
  (r.data.ingredients || []).forEach((line, i) => {
    if (L.isHeader(line)) { ul.append(el('li', { class: 'ing-head', text: line.replace(/:\s*$/, '') })); return; }
    const box = el('input', { type: 'checkbox', onchange: (e) => { if (e.target.checked) checked.add(i); else checked.delete(i); } });
    box.checked = checked.has(i);
    const shown = L.transformLine(line, factor, ui.metric);
    ul.append(holdable(el('li', {}, el('label', {}, box, el('span', { text: shown }))), line, { recipe: r, display: shown }));
  });
  return ul;
}

function toggleBtn(label, pressed, onToggle, cls = '') {
  const b = btn(label, async () => {
    b.disabled = true;
    try { await onToggle(b.getAttribute('aria-pressed') !== 'true'); } catch (err) { fail(err); }
    b.disabled = false;
  }, `toggle ${cls}`, { 'aria-pressed': String(!!pressed) });
  return b;
}

async function showDetail(id) {
  await ensure('recipe');
  try { await ensure('planned_meal'); } catch (err) { console.warn(err); }
  const r = await getRecipe(id);
  const d = r.data;
  chrome({ title: d.title || 'Recipe', back: '#/', actions: [btn('Edit', () => go(`#/edit/${id}`), 'ghost')] });
  const link = L.safeUrl(d.url);
  const base = L.servingsNum(d.servings);
  const factor = ui.scale[id] || 1;

  const refresh = () => { const y = window.scrollY; showDetail(id).then(() => window.scrollTo(0, y)).catch(fail); };
  const facts = [
    d.servings && (factor === 1 ? `Serves ${d.servings}` : base ? `Serves ${L.formatNum(base * factor)}` : `${L.formatNum(factor)}× batch`),
    d.prep_time && `Prep ${d.prep_time}`,
    d.cook_time && `Cook ${d.cook_time}`,
  ].filter(Boolean);

  const actions = el('div', { class: 'quick-actions' },
    d.steps?.length ? btn('Start cooking', () => go(`#/cook/${id}`), 'primary wide') : null,
    caps.fav ? toggleBtn(d.favorite ? '♥ Favorite' : '♡ Favorite', d.favorite, async (on) => { await patchRecipe(r, { favorite: on }); refresh(); }) : null,
    caps.plan ? (() => {
      const dates = plannedDates(id);
      return btn(dates.length ? `Planned ${shortDay(dates[0])}${dates.length > 1 ? ` +${dates.length - 1}` : ''}` : 'Plan',
        () => planDialog(r, refresh), dates.length ? 'toggle' : '', { 'aria-pressed': String(!!dates.length) });
    })() : null,
    btn('Share', () => shareRecipe(r, factor)));

  const rating = caps.rating ? el('div', { class: 'rating', role: 'group', 'aria-label': 'Rating' },
    [1, 2, 3, 4, 5].map((n) => btn(n <= (d.rating || 0) ? '★' : '☆', async () => {
      try { await patchRecipe(r, { rating: d.rating === n ? 0 : n }); refresh(); } catch (err) { fail(err); }
    }, 'star', { 'aria-label': `${n} star${n > 1 ? 's' : ''}`, 'aria-pressed': String(n <= (d.rating || 0)) }))) : null;

  const scaler = el('div', { class: 'scaler' },
    el('div', { class: 'segmented', role: 'group', 'aria-label': 'Scale recipe' },
      [[0.5, '½×'], [1, '1×'], [2, '2×'], [3, '3×']].map(([f, label]) =>
        btn(label, () => { ui.scale[id] = f; refresh(); }, 'seg', { 'aria-pressed': String(f === factor), 'aria-label': `Make ${label.replace('×', ' times')}` }))),
    el('label', { class: 'switch' },
      el('input', { type: 'checkbox', checked: ui.metric, onchange: (e) => { ui.metric = e.target.checked; localStorage.setItem('metric', ui.metric ? '1' : '0'); refresh(); } }),
      el('span', { text: 'Metric' })));

  let deleteArmed = false;
  const delBtn = btn('Delete recipe', async () => {
    if (!deleteArmed) { deleteArmed = true; delBtn.textContent = 'Tap again to delete'; return; }
    delBtn.disabled = true;
    try {
      const { event_id, queued } = await removeRecord(r);
      go('#/');
      if (event_id && !queued) showUndo(`Deleted ${d.title || 'recipe'}.`, event_id);
      else say(queued ? 'Deleted on this phone. Not synced yet.' : 'Deleted.');
    } catch (err) { delBtn.disabled = false; fail(err); }
  }, 'danger');

  view.replaceChildren(el('article', { class: 'detail' },
    picture(d, 'hero', 'eager'),
    el('h2', { class: 'detail-title', text: d.title || 'Untitled' }),
    (d.source || link) ? el('p', { class: 'source' }, link
      ? el('a', { href: link, target: '_blank', rel: 'noopener noreferrer', text: d.source || L.hostOf(link) })
      : d.source) : null,
    rating,
    facts.length ? el('ul', { class: 'facts' }, facts.map((f) => el('li', { text: f }))) : null,
    actions,
    d.ingredients?.length ? el('section', { class: 'block' },
      el('div', { class: 'block-head' }, el('h3', { text: 'Ingredients' })),
      scaler,
      el('p', { class: 'muted small hold-hint', text: `${holdVerb()} an ingredient for swaps and more.` }),
      ingredientList(r, factor)) : null,
    d.steps?.length ? el('section', { class: 'block' },
      el('h3', { text: 'Steps' }),
      el('ol', { class: 'steps' }, d.steps.map((s) => el('li', {}, stepContent(s))))) : null,
    d.notes ? el('section', { class: 'block' },
      el('h3', { text: 'Notes' }),
      el('p', { class: 'notes', text: ui.metric ? L.metricTemps(d.notes) : d.notes })) : null,
    d.tags?.length ? el('div', { class: 'tags' }, d.tags.map((t) => btn(t, () => { ui.filter = `tag:${t}`; ui.query = ''; go('#/'); }, 'tag'))) : null,
    d.last_cooked ? el('p', { class: 'muted small', text: `Last cooked ${L.dayLabel(d.last_cooked)}` }) : null,
    r.pending ? el('p', { class: 'muted small', text: 'Not synced yet.' }) : null,
    el('div', { class: 'danger-zone' }, delBtn)));
}

async function shareRecipe(r, factor) {
  const d = r.data;
  const text = [
    d.title, d.servings ? `Serves ${d.servings}${factor !== 1 ? ` (scaled ${L.formatNum(factor)}×)` : ''}` : null, '',
    d.ingredients?.length ? 'Ingredients' : null,
    ...(d.ingredients || []).map((l) => (L.isHeader(l) ? `\n${l}` : `• ${L.transformLine(l, factor, ui.metric)}`)), '',
    d.steps?.length ? 'Steps' : null,
    ...(d.steps || []).map((s, i) => `${i + 1}. ${ui.metric ? L.metricTemps(s) : s}`),
    L.safeUrl(d.url) ? `\n${d.url}` : null,
  ].filter((x) => x != null).join('\n');
  try {
    if (navigator.share) await navigator.share({ title: d.title, text });
    else { await navigator.clipboard.writeText(text); say('Recipe copied.'); }
  } catch (err) {
    if (err?.name !== 'AbortError') say('Couldn’t share this recipe.');
  }
}

// ---------- planning a recipe ----------
function planDialog(r, after = () => {}) {
  const today = L.isoDay();
  const days = Array.from({ length: 14 }, (_, i) => L.addDays(today, i));
  const mine = upcomingMeals().filter((m) => m.data.recipe_id === r.id);
  const planned = new Set(mine.map((m) => m.data.date));
  const dlg = openDialog(`Plan ${r.data.title}`, el('div', {},
    mine.length ? el('div', {},
      el('h3', { class: 'pick-head', text: 'Planned' }),
      el('ul', { class: 'plan-meals' }, mine.map((m) => el('li', {},
        el('span', { text: planLabel(m.data.date) }),
        btn('Remove', async () => {
          dlg.close();
          try { await removeRecord(m); say('Removed from the plan.'); after(); } catch (err) { fail(err); }
        }, 'ghost small', { 'aria-label': `Remove from ${planLabel(m.data.date)}` }))))) : null,
    el('h3', { class: 'pick-head', text: mine.length ? 'Add another day' : 'Pick a day' }),
    el('p', { class: 'muted small', text: 'Its ingredients go to your Pantry.' }),
    el('div', { class: 'day-grid' },
      [...days, TBD].map((day) => btn(isDated(day) ? L.dayLabel(day) : 'No date yet', async () => {
        dlg.close();
        try {
          await create('planned_meal', { date: day, title: r.data.title || 'Untitled', recipe_id: r.id });
          say(isDated(day) ? `Planned for ${shortDay(day)}. Ingredients are in your Pantry.` : 'Planned with no date yet. Ingredients are in your Pantry.');
          after();
        } catch (err) { fail(err); }
      }, isDated(day) ? 'day' : 'day day-tbd', { disabled: planned.has(day) })))));
}

// ---------- cook mode ----------
let wake = null;
async function keepAwake() {
  try { if ('wakeLock' in navigator && !wake) { wake = await navigator.wakeLock.request('screen'); wake.addEventListener('release', () => { wake = null; }); } } catch {}
}
function releaseWake() { try { wake?.release(); } catch {} wake = null; }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && currentPage()[0] === 'cook') keepAwake();
});

async function showCook(id) {
  await ensure('recipe');
  const r = await getRecipe(id);
  const d = r.data;
  const steps = d.steps || [];
  const factor = ui.scale[id] || 1;
  chrome({ title: d.title || 'Cooking', back: `#/r/${id}`, bare: true });
  keepAwake();
  const ings = (d.ingredients || []).filter((l) => !L.isHeader(l)).map((line) => ({ line, keys: L.ingredientKeys(line) }));
  let i = Math.min(ui.cookStep[id] || 0, Math.max(0, steps.length - 1));

  const stage = el('div', { class: 'cook' });
  const signal = pageAbort.signal;
  document.addEventListener('keydown', (e) => {
    if (e.target.closest?.('input,textarea,select')) return;
    if (e.key === 'ArrowRight') move(1);
    if (e.key === 'ArrowLeft') move(-1);
  }, { signal });
  let touchX = null;
  stage.addEventListener('touchstart', (e) => { touchX = e.touches[0].clientX; }, { passive: true, signal });
  stage.addEventListener('touchend', (e) => {
    if (touchX == null) return;
    const dx = e.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) > 60) move(dx < 0 ? 1 : -1);
  }, { signal });

  function move(delta) {
    const next = i + delta;
    if (next < 0 || next >= steps.length) return;
    i = next;
    ui.cookStep[id] = i;
    render();
  }

  async function finish() {
    ui.cookStep[id] = 0;
    ui.checked[id] = new Set();
    if (caps.cooked) {
      try { await patchRecipe(r, { last_cooked: L.isoDay() }); say('Nice. Marked as cooked today.'); } catch (err) { fail(err); }
    } else say('Nice work.');
    go(`#/r/${id}`);
  }

  function render() {
    if (!steps.length) { stage.replaceChildren(el('p', { class: 'empty', text: 'This recipe has no steps yet.' })); return; }
    const text = steps[i].toLowerCase();
    const used = ings.filter((x) => x.keys.some((k) => text.includes(k)));
    const progress = el('div', { class: 'progress', role: 'progressbar', 'aria-valuemin': '1', 'aria-valuemax': String(steps.length), 'aria-valuenow': String(i + 1), 'aria-label': 'Step progress' },
      el('span'));
    progress.firstChild.style.width = `${((i + 1) / steps.length) * 100}%`;
    const last = i === steps.length - 1;
    stage.replaceChildren(
      progress,
      el('p', { class: 'cook-count', text: `Step ${i + 1} of ${steps.length}` }),
      el('p', { class: 'cook-step', 'aria-live': 'polite' }, stepContent(steps[i])),
      used.length ? el('div', { class: 'cook-uses' },
        el('h3', { text: 'In this step' }),
        el('ul', {}, used.map((x) => holdable(el('li', { text: L.transformLine(x.line, factor, ui.metric) }), x.line, { recipe: r })))) : null,
      ings.length ? el('details', { class: 'cook-all' },
        el('summary', { text: 'All ingredients' }),
        el('ul', {}, ings.map((x) => holdable(el('li', { text: L.transformLine(x.line, factor, ui.metric) }), x.line, { recipe: r })))) : null,
      el('div', { class: 'cook-nav' },
        btn('Back', () => move(-1), 'big', { disabled: i === 0 }),
        last ? btn('Finish', finish, 'big primary') : btn('Next', () => move(1), 'big primary')));
  }
  view.replaceChildren(stage);
  render();
}

// ---------- timers ----------
const timers = [];
let tick = null;
let audio = null;

function startTimer(label, seconds) {
  try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume?.(); } catch {}
  const t = { label, end: Date.now() + seconds * 1000, done: false };
  t.time = el('span', { class: 'timer-time' });
  t.node = el('div', { class: 'timer' },
    el('span', { class: 'timer-label', text: label }), t.time,
    btn('✕', () => { timers.splice(timers.indexOf(t), 1); t.node.remove(); updateTimers(); }, 'icon', { 'aria-label': `Stop the ${label} timer` }));
  timers.push(t);
  timersEl.append(t.node);
  updateTimers();
  if (!tick) tick = setInterval(updateTimers, 1000);
  say(`Timer started: ${label}, ${L.fmtClock(seconds)}.`);
}

function alarm(t) {
  t.node.classList.add('done');
  try { navigator.vibrate?.([400, 200, 400, 200, 400]); } catch {}
  try {
    if (audio) {
      for (let k = 0; k < 3; k++) {
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.frequency.value = 880;
        g.gain.value = 0.2;
        o.connect(g).connect(audio.destination);
        o.start(audio.currentTime + k * 0.5);
        o.stop(audio.currentTime + k * 0.5 + 0.3);
      }
    }
  } catch {}
  say(`${t.label} timer is done.`, 8000);
}

function updateTimers() {
  const now = Date.now();
  for (const t of timers) {
    if (!t.done && t.end <= now) { t.done = true; alarm(t); }
    t.time.textContent = t.done ? 'Done' : L.fmtClock((t.end - now) / 1000);
  }
  timersEl.hidden = !timers.length;
  if (!timers.length && tick) { clearInterval(tick); tick = null; }
}

// ---------- form ----------
function field(id, label, value, opts = {}) {
  const input = opts.multiline
    ? el('textarea', { id, name: id, rows: opts.rows || 6 })
    : el('input', { id, name: id, type: opts.type || 'text', inputmode: opts.inputmode, autocomplete: 'off' });
  input.value = value || '';
  if (opts.required) input.required = true;
  return el('div', { class: 'field' },
    el('label', { for: id }, label, opts.hint ? el('span', { class: 'hint', text: opts.hint }) : null),
    input);
}

const TEXT_FIELDS = ['source', 'url', 'image', 'servings', 'prep_time', 'cook_time', 'notes'];

async function showForm(id) {
  if (id) await ensure('recipe');
  const r = id ? await getRecipe(id) : null;
  const d = r ? { ...r.data } : { ...ui.pendingShare };
  ui.pendingShare = null;
  const back = r ? `#/r/${r.id}` : '#/';
  const errorEl = el('p', { class: 'error', role: 'alert', hidden: true });

  const form = el('form', { novalidate: true, class: 'form' },
    field('title', 'Title', d.title, { required: true }),
    el('div', { class: 'row' },
      field('servings', 'Serves', d.servings, { inputmode: 'numeric' }),
      field('prep_time', 'Prep', d.prep_time),
      field('cook_time', 'Cook', d.cook_time)),
    field('ingredients', 'Ingredients', (d.ingredients || []).join('\n'), { multiline: true, rows: 9, hint: 'One per line. End a line with a colon to start a section, like “Glaze:”.' }),
    field('steps', 'Steps', (d.steps || []).join('\n'), { multiline: true, rows: 9, hint: 'One per line. Times like “10 min” become timers.' }),
    field('tags', 'Tags', (d.tags || []).join(', '), { hint: 'Separated by commas' }),
    field('notes', 'Notes', d.notes, { multiline: true, rows: 4 }),
    field('source', 'Source', d.source, { hint: 'A book, a person or a site' }),
    field('url', 'Link', d.url, { type: 'url', inputmode: 'url' }),
    d.image ? field('image', 'Photo link', d.image, { type: 'url', inputmode: 'url', hint: 'Clear it to show the letter instead' }) : null,
    errorEl,
    el('div', { class: 'actions' },
      el('button', { type: 'submit', class: 'primary', text: 'Save' }),
      btn('Cancel', () => go(back))));

  const paste = btn('Paste a recipe', () => pasteDialog(form), 'ghost');
  chrome({ title: r ? 'Edit recipe' : 'New recipe', back, actions: [paste] });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const get = (k) => String(f.get(k) || '').trim();
    const data = { ...(r ? r.data : {}), title: get('title') };
    if (!data.title) {
      errorEl.textContent = 'A recipe needs a title.';
      errorEl.hidden = false;
      form.elements.title.focus();
      return;
    }
    for (const k of TEXT_FIELDS) { const v = get(k); if (v) data[k] = v; else delete data[k]; }
    const lines = (k) => String(f.get(k) || '').split('\n').map((x) => x.trim()).filter(Boolean);
    const arrays = { ingredients: lines('ingredients'), steps: lines('steps'), tags: get('tags').split(',').map((t) => t.trim()).filter(Boolean) };
    for (const [k, v] of Object.entries(arrays)) { if (v.length) data[k] = v; else delete data[k]; }

    const submit = form.querySelector('button[type=submit]');
    submit.disabled = true;
    try {
      const { record } = r ? await handroll.records.update(r.id, data, r.version) : await handroll.records.create('recipe', data);
      remember(record);
      say(record?.pending ? 'Saved on this phone. Not synced yet.' : 'Saved.');
      go(record?.id ? `#/r/${record.id}` : '#/');
    } catch (err) {
      submit.disabled = false;
      errorEl.textContent = err?.status === 409 ? 'This recipe was changed somewhere else. Cancel to see the latest, then edit again.'
        : err?.status === 422 ? `That doesn’t look right${err.field ? ` (${err.field})` : ''}.`
        : err?.status === 0 ? 'You are offline. Try again when you have a connection.'
        : 'Couldn’t save. Try again.';
      if (err?.status === 409 && err.current) remember(err.current);
      errorEl.hidden = false;
    }
  });

  view.replaceChildren(form);
  if (!r && !d.title) form.elements.title.focus();
}

function pasteDialog(form) {
  const ta = el('textarea', { id: 'paste-text', rows: 12, placeholder: 'Paste the whole recipe: title, ingredients and steps.' });
  const dlg = openDialog('Paste a recipe', el('div', {},
    el('label', { for: 'paste-text', class: 'visually-hidden', text: 'Recipe text' }), ta,
    el('p', { class: 'muted small', text: 'It fills the form from headings like Ingredients and Directions. Check it before you save.' })),
  [btn('Fill the form', () => {
    const p = L.parsePasted(ta.value);
    const set = (name, v) => { if (v != null && v !== '' && form.elements[name]) form.elements[name].value = v; };
    set('title', p.title);
    set('servings', p.servings);
    set('prep_time', p.prep_time);
    set('cook_time', p.cook_time);
    if (p.ingredients.length) set('ingredients', p.ingredients.join('\n'));
    if (p.steps.length) set('steps', p.steps.join('\n'));
    set('notes', p.notes);
    dlg.close();
    say(p.ingredients.length || p.steps.length ? 'Filled in. Check it, then save.' : 'Couldn’t find ingredients or steps in that.');
  }, 'primary')]);
  setTimeout(() => ta.focus(), 50);
}

// ---------- meal plan ----------
function calendarIcon() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'cal-icon');
  const parts = [['rect', { x: 3.5, y: 5, width: 17, height: 15.5, rx: 2.5 }], ['path', { d: 'M3.5 10h17M8 3v4M16 3v4' }]];
  for (const [tag, attrs] of parts) {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    svg.append(n);
  }
  return svg;
}

// Give an undated meal a day: tap the calendar button, then tap a day.
function dateMealDialog(m) {
  const today = L.isoDay();
  const days = Array.from({ length: 14 }, (_, i) => L.addDays(today, i));
  const move = async (day) => {
    dlg.close();
    try {
      await patchRecipe(m, { date: day });
      say(`${m.data.title} is planned for ${shortDay(day)}.`);
      showPlan();
    } catch (err) { fail(err); }
  };
  const later = el('input', { type: 'date', min: today, 'aria-label': 'Another day' });
  const setLater = btn('Set', () => { if (isDated(later.value) && later.value >= today) move(later.value); }, 'ghost small');
  const dlg = openDialog(`When is ${m.data.title}?`, el('div', {},
    el('div', { class: 'day-grid' }, days.map((day) => btn(L.dayLabel(day), () => move(day), 'day'))),
    el('label', { class: 'later-day' }, el('span', { text: 'Another day' }), later, setLater)));
}

function planMealRow(m, { showDay = false } = {}) {
  const linked = m.data.recipe_id && store.recipes.some((x) => x.id === m.data.recipe_id);
  const name = linked ? el('a', { href: `#/r/${m.data.recipe_id}`, text: m.data.title }) : el('span', { text: m.data.title });
  return el('li', {},
    showDay ? el('span', { class: 'plan-item' }, name, el('span', { class: 'plan-when', text: planLabel(m.data.date) })) : name,
    el('span', { class: 'plan-btns' },
      isDated(m.data.date) ? null : btn(calendarIcon(), () => dateMealDialog(m), 'icon cal-btn', { 'aria-label': `Pick a day for ${m.data.title}` }),
      btn('✕', async () => {
        try { await removeRecord(m); showPlan(); } catch (err) { fail(err); }
      }, 'icon', { 'aria-label': `Remove ${m.data.title} from ${planLabel(m.data.date)}` })));
}

function planSection(day, meals) {
  return el('section', { class: isDated(day) ? 'plan-day' : 'plan-day plan-tbd', 'aria-label': planLabel(day) },
    el('div', { class: 'plan-head' },
      el('h3', { text: planLabel(day) }),
      btn('+ Add', () => pickMealDialog(day), 'ghost small', { 'aria-label': isDated(day) ? `Add a meal on ${planLabel(day)}` : 'Add a meal with no date yet' })),
    meals.length ? el('ul', { class: 'plan-meals' }, meals.map((m) => planMealRow(m)))
      : el('p', { class: 'muted small plan-none', text: isDated(day) ? 'Nothing planned' : 'Plan something without picking a day' }));
}

async function showPlan() {
  const today = L.isoDay();
  chrome({ title: 'Meal plan', tab: 'plan' });
  if (!caps.plan) { view.replaceChildren(el('p', { class: 'empty', text: 'The meal plan isn’t switched on for this app yet.' })); return; }
  if (!store.loaded.planned_meal) view.replaceChildren(el('p', { class: 'empty', text: 'Loading your plan…' }));
  await Promise.all([ensure('recipe'), ensure('planned_meal')]);

  const layout = el('div', { class: 'segmented plan-layout', role: 'group', 'aria-label': 'Layout' },
    [['schedule', 'Schedule'], ['list', 'List']].map(([key, label]) => btn(label, () => {
      ui.planLayout = key;
      localStorage.setItem('planLayout', key);
      showPlan();
    }, 'seg', { 'aria-pressed': String(ui.planLayout === key) })));

  const undated = store.meals.filter((m) => !isDated(m.data.date)).sort(byPlanDate);
  let body;
  if (ui.planLayout === 'list') {
    const meals = upcomingMeals();
    body = meals.length
      ? el('div', { class: 'plan' }, el('section', { class: 'plan-day' },
        el('ul', { class: 'plan-meals plan-list' }, meals.map((m) => planMealRow(m, { showDay: true })))))
      : el('div', { class: 'empty' },
        el('p', { class: 'empty-title', text: 'Nothing planned yet' }),
        el('p', { text: 'Plan a recipe from its page, or add one here.' }));
    body = [body, el('div', { class: 'plan-actions' }, btn('+ Add a meal with no date', () => pickMealDialog(TBD), 'ghost'))];
  } else {
    const days = Array.from({ length: 14 }, (_, i) => L.addDays(today, i));
    body = el('div', { class: 'plan' },
      planSection(TBD, undated),
      days.map((day) => planSection(day, store.meals.filter((m) => m.data.date === day))));
  }
  view.replaceChildren(...[el('div', { class: 'list-bar plan-bar' }, layout), body].flat());
}

function pickMealDialog(day) {
  const list = el('ul', { class: 'pick-recipes' });
  const q = el('input', { id: 'pick-q', type: 'search', placeholder: 'Search recipes', autocomplete: 'off' });
  const free = el('input', { id: 'pick-free', type: 'text', placeholder: 'Leftovers, eating out…', autocomplete: 'off' });
  const add = async (data) => {
    dlg.close();
    try { await create('planned_meal', { date: day, ...data }); showPlan(); } catch (err) { fail(err); }
  };
  const render = () => {
    const shown = store.recipes.filter((r) => matches(r, q.value)).sort(SORTS.az[1]).slice(0, 50);
    list.replaceChildren(...shown.map((r) => el('li', {}, btn(r.data.title || 'Untitled', () => add({ title: r.data.title || 'Untitled', recipe_id: r.id }), 'pick'))));
  };
  q.addEventListener('input', render);
  const dlg = openDialog(isDated(day) ? `Add to ${L.dayLabel(day)}` : 'Add with no date yet', el('div', {},
    el('label', { for: 'pick-q', class: 'visually-hidden', text: 'Search recipes' }), q, list,
    el('label', { for: 'pick-free', text: 'Or something else' }),
    el('div', { class: 'inline' }, free, btn('Add', () => { if (free.value.trim()) add({ title: free.value.trim() }); }))));
  render();
}

// ---------- pantry ----------
// The pantry is built from the recipes planned from today on, with the same ingredient
// combined across recipes. A grocery_item with no aisle marks an ingredient as already
// stocked (its name is the ingredient's key); one with an aisle is an extra item added by hand.
// The pantry lists a recipe's ingredients itself, so an item that names a recipe is not one it
// keeps, and tidying removes it.
function isStockMark(g) { return !g.data.aisle && !g.data.recipe_id; }
function isOldListItem(g) { return !!g.data.recipe_id; }

function pantryNeeds() {
  const uses = [];
  for (const m of upcomingMeals()) {
    const r = m.data.recipe_id && store.recipes.find((x) => x.id === m.data.recipe_id);
    if (r?.data.ingredients?.length) uses.push({ recipe: { id: r.id, title: r.data.title || 'Untitled' }, lines: r.data.ingredients });
  }
  return { items: pantryItems(uses, ui.metric), recipeCount: new Set(uses.map((u) => u.recipe.id)).size };
}

let tidying = false;
async function tidyStockMarks(keys) {
  // A stocked mark only lasts while a planned recipe still needs that ingredient.
  if (tidying) return;
  tidying = true;
  const seen = new Set();
  try {
    for (const g of store.groceries.filter(isOldListItem)) await removeRecord(g);
    for (const g of store.groceries.filter(isStockMark)) {
      if (!keys.has(g.data.name) || seen.has(g.data.name)) await removeRecord(g);
      else seen.add(g.data.name);
    }
  } catch (err) { console.warn('pantry tidy', err); }
  tidying = false;
}

async function showPantry() {
  if (!caps.grocery || !caps.plan) {
    chrome({ title: 'Pantry', tab: 'pantry' });
    view.replaceChildren(el('p', { class: 'empty', text: 'The pantry isn’t switched on for this app yet.' }));
    return;
  }
  chrome({ title: 'Pantry', tab: 'pantry' });
  if (!store.loaded.grocery_item || !store.loaded.planned_meal || !store.loaded.recipe) {
    view.replaceChildren(el('p', { class: 'empty', text: 'Loading your pantry…' }));
  }
  await Promise.all([ensure('recipe'), ensure('planned_meal'), ensure('grocery_item')]);
  const y = window.scrollY;
  const { items, recipeCount } = pantryNeeds();
  const marks = new Map(store.groceries.filter(isStockMark).map((g) => [g.data.name, g]));
  const extras = store.groceries.filter((g) => !isStockMark(g) && !isOldListItem(g));
  tidyStockMarks(new Set(items.map((i) => i.key)));

  const rerender = () => showPantry().then(() => window.scrollTo(0, y)).catch(fail);

  const input = el('input', { id: 'new-item', name: 'item', type: 'text', placeholder: 'Add something else', autocomplete: 'off', enterkeyhint: 'done' });
  const addForm = el('form', { class: 'inline add-item' },
    el('label', { for: 'new-item', class: 'visually-hidden', text: 'Add something else' }), input,
    el('button', { type: 'submit', class: 'primary', text: 'Add' }));
  addForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) return;
    try { await create('grocery_item', { name, aisle: L.aisleOf(name), checked: false }); } catch (err) { fail(err); return; }
    showPantry().then(() => $('new-item')?.focus());
  });

  const rows = [
    ...items.map((it) => ({
      id: `i:${it.key}`, key: it.key, name: it.name, aisle: it.aisle, amount: it.amount, have: marks.has(it.key),
      detail: [it.amount, it.recipes.join(', ')].filter(Boolean).join(' · '),
      toggle: async (on) => {
        if (on) await create('grocery_item', { name: it.key, checked: true });
        else if (marks.get(it.key)) await removeRecord(marks.get(it.key));
      },
    })),
    ...extras.map((g) => ({
      id: g.id, name: g.data.name, aisle: g.data.aisle, have: !!g.data.checked, extra: g,
      detail: g.pending ? 'Not synced yet' : 'Added by you',
      toggle: async (on) => {
        const { record } = await handroll.records.update(g.id, { ...g.data, checked: on }, g.version);
        remember(record);
      },
    })),
  ];

  const row = (x) => {
    const box = el('input', { type: 'checkbox', 'aria-label': `${x.name}: already stocked`, onchange: async (e) => {
      box.disabled = true;
      try { await x.toggle(e.target.checked); } catch (err) { fail(err); }
      rerender();
    } });
    box.checked = x.have;
    return holdable(el('li', { class: x.have ? 'got' : '' },
      el('label', {}, box, el('span', { class: 'item-name' },
        el('span', { class: 'item-title', text: x.name }),
        x.detail ? el('span', { class: 'item-from', text: x.detail }) : null)),
      x.extra ? btn('✕', async () => { try { await removeRecord(x.extra); rerender(); } catch (err) { fail(err); } }, 'icon', { 'aria-label': `Remove ${x.name}` }) : null),
      x.key || x.name, { display: x.name });
  };

  const need = rows.filter((x) => !x.have);
  const shareBtn = need.length ? btn('Share what I need', () => sharePantry(need), 'primary share-need') : null;
  const have = rows.filter((x) => x.have).sort((a, b) => a.name.localeCompare(b.name));
  const groups = L.AISLE_ORDER.map((aisle) => [aisle, need.filter((x) => (x.aisle || 'Other') === aisle)
    .sort((a, b) => a.name.localeCompare(b.name))]).filter(([, list]) => list.length);

  view.replaceChildren(...[
    rows.length ? el('p', { class: 'pantry-summary' },
      el('strong', { text: need.length ? `${need.length} to get` : 'You have everything' }),
      recipeCount ? ` · from ${recipeCount} planned ${recipeCount === 1 ? 'recipe' : 'recipes'}.` : '',
      ' Tick what you already have.',
      el('span', { class: 'muted small pantry-hint', text: `${holdVerb()} an item for swaps.` })) : null,
    shareBtn,
    !items.length ? el('div', { class: 'empty' },
      el('p', { class: 'empty-title', text: 'Nothing planned yet' }),
      el('p', { text: 'Plan a recipe and its ingredients show up here, combined with your other planned recipes.' }),
      btn('Go to the meal plan', () => go('#/plan'))) : null,
    groups.map(([aisle, list]) => el('section', { class: 'aisle' },
      el('h3', { text: aisle }), el('ul', { class: 'groceries' }, list.map(row)))),
    have.length ? el('section', { class: 'aisle' },
      el('h3', { text: 'Already stocked' }), el('ul', { class: 'groceries' }, have.map(row))) : null,
    addForm].flat().filter(Boolean));
}

// The items still to get, as plain text an ordering app or agent can read.
async function sharePantry(need) {
  const lines = [`Groceries to order (${need.length} ${need.length === 1 ? 'item' : 'items'}):`];
  for (const aisle of L.AISLE_ORDER) {
    const list = need.filter((x) => (x.aisle || 'Other') === aisle).sort((a, b) => a.name.localeCompare(b.name));
    if (!list.length) continue;
    lines.push('', aisle);
    for (const x of list) lines.push(`- ${x.name}${x.amount ? `: ${x.amount}` : ''}`);
  }
  const text = lines.join('\n');
  try {
    if (navigator.share) await navigator.share({ title: 'Groceries to order', text });
    else { await navigator.clipboard.writeText(text); say('List copied. Paste it into your grocery app.'); }
  } catch (err) {
    if (err?.name !== 'AbortError') say('Couldn’t share the list.');
  }
}

// ---------- share target ----------
function shareToDraft(p) {
  if (!p) return null;
  const text = p.text || '';
  const urlInText = (text.match(/https?:\/\/\S+/) || [])[0];
  const url = L.safeUrl(p.url) || L.safeUrl(urlInText);
  const rest = text.replace(urlInText || '', '').trim();
  const parsed = rest.split('\n').length > 3 ? L.parsePasted(rest) : null;
  const title = (p.title || parsed?.title || rest.split('\n')[0] || '').trim();
  return {
    title: title || (url ? L.hostOf(url) : ''),
    ...(url ? { url, source: L.hostOf(url) } : {}),
    ...(parsed?.ingredients.length ? { ingredients: parsed.ingredients } : {}),
    ...(parsed?.steps.length ? { steps: parsed.steps } : {}),
  };
}

// ---------- wiring ----------
backBtn.addEventListener('click', () => go(ui.backTarget));
for (const b of tabsEl.querySelectorAll('[data-tab]')) {
  b.addEventListener('click', () => go(b.dataset.tab === 'recipes' ? '#/' : `#/${b.dataset.tab}`));
}
$('first').addEventListener('click', () => go('#/new'));

handroll.on('change', async () => {
  try {
    await Promise.all(Object.keys(store.loaded).filter((k) => store.loaded[k]).map((k) => ensure(k, true)));
  } catch { return; }
  const [page] = currentPage();
  if (!['new', 'edit', 'cook'].includes(page)) route();
});
handroll.on('write-failed', (error) => {
  for (const k of Object.keys(store.loaded)) store.loaded[k] = false;
  say(`A change didn’t sync: ${error?.message || 'it was refused'}. Check it and try again.`, 8000);
});
handroll.on('shared', (payload) => {
  ui.pendingShare = shareToDraft(payload);
  go('#/new');
});

window.addEventListener('hashchange', route);
loadCaps().finally(route);
