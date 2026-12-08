import { handroll } from '/_handroll/client.js';
import { toast } from '/_handroll/ui.js';

const $ = (s) => document.querySelector(s);
const list = $('#list');
const search = $('#search');
const dialog = $('#editor');
const form = $('#edit-form');

let all = [];

// All recipes are loaded once and filtered on the device: instant search, and it works with no signal.
// It loads every record: past a few thousand recipes, switch to server search and paging.
async function load() {
  const records = [];
  let cursor;
  do {
    const page = await handroll.records.list({ kind: 'recipe', limit: 200, cursor });
    records.push(...page.records);
    cursor = page.cursor;
  } while (cursor);
  all = records.filter((r) => !r.deleted);
  render();
}

function matches(r, words) {
  const d = r.data;
  const hay = [d.title, d.note, ...(d.ingredients || [])].join(' ').toLowerCase();
  return words.every((w) => hay.includes(w));
}

function render() {
  const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
  const show = document.querySelector('input[name=show]:checked').value;
  const rows = all
    .filter((r) => show === 'all' || r.data.favorite)
    .filter((r) => matches(r, words))
    .sort((a, b) => a.data.title.localeCompare(b.data.title));
  list.replaceChildren(...rows.map(row));
  const favorites = all.filter((r) => r.data.favorite).length;
  $('#count').textContent = `${all.length} saved · ${favorites} favorite${favorites === 1 ? '' : 's'}`;
  const empty = $('#empty');
  empty.hidden = rows.length > 0;
  empty.textContent = all.length ? 'Nothing matches. Try fewer words.' : 'No recipes yet. Tap + to add your first.';
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function row(r) {
  const d = r.data;
  const li = el('li', 'recipe');
  const details = el('details', 'body');
  const summary = el('summary');
  summary.append(el('span', 'title', d.title));
  const meta = [d.minutes ? `${d.minutes} min` : '', `${(d.ingredients || []).length} ingredients`].filter(Boolean).join(' · ');
  summary.append(el('span', 'meta', meta));
  details.append(summary);
  if (d.ingredients?.length) {
    const ul = el('ul', 'ingredients');
    for (const i of d.ingredients) ul.append(el('li', '', i));
    details.append(el('h2', '', 'Ingredients'), ul);
  }
  if (d.steps?.length) {
    const ol = el('ol', 'steps');
    for (const s of d.steps) ol.append(el('li', '', s));
    details.append(el('h2', '', 'Steps'), ol);
  }
  if (d.note) details.append(el('p', 'note', d.note));
  if (r.pending) details.append(el('p', 'pending', 'Not synced yet'));

  const star = iconButton(d.favorite ? 'Remove from favorites' : 'Add to favorites', d.favorite ? 'star-on' : 'star', () => toggleFavorite(r));
  star.classList.add('star');
  star.setAttribute('aria-pressed', String(!!d.favorite));
  li.append(details, star, iconButton(`Edit ${d.title}`, 'more', () => edit(r)));
  return li;
}

const ICONS = {
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/>',
  'star-on': '<path class="fill" d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.8-5.2 2.8 1-5.8-4.3-4.1 5.9-.9z"/>',
  more: '<circle cx="5" cy="12" r="1.6" class="dot"/><circle cx="12" cy="12" r="1.6" class="dot"/><circle cx="19" cy="12" r="1.6" class="dot"/>',
};
function iconButton(label, icon, onClick) {
  const b = el('button', 'icon');
  b.type = 'button';
  b.setAttribute('aria-label', label);
  b.title = label;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[icon]; // constant markup, never record data
  b.append(svg);
  b.addEventListener('click', onClick);
  return b;
}

async function write(fn, undoLabel) {
  try {
    const { event_id, queued } = await fn();
    await load();
    if (undoLabel) toast(queued ? `${undoLabel} (will sync when online)` : undoLabel,
      queued ? {} : { action: { label: 'Undo', onAction: () => handroll.undo(event_id).then(() => { toast('Undone'); return load(); }, failed) } });
  } catch (e) { failed(e); load(); }
}

function failed(e) {
  if (e.status === 409) toast('Changed somewhere else. Showing the latest.');
  else toast(`Not saved: ${e.message}`);
}

function toggleFavorite(r) {
  const data = { ...r.data, favorite: !r.data.favorite };
  write(() => handroll.records.update(r.id, data, r.version), data.favorite ? 'Added to favorites' : 'Removed from favorites');
}

const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);

async function edit(r) {
  const isNew = !r;
  const d = r?.data || { title: '', ingredients: [], steps: [], note: '' };
  $('#editor-title').textContent = isNew ? 'Add recipe' : 'Edit recipe';
  form.elements.title.value = d.title;
  form.elements.minutes.value = d.minutes ?? '';
  form.elements.ingredients.value = (d.ingredients || []).join('\n');
  form.elements.steps.value = (d.steps || []).join('\n');
  form.elements.note.value = d.note || '';
  $('#f-delete').hidden = isNew;
  const { returnValue } = await dialog.api.open();
  if (returnValue === 'delete') {
    return write(() => handroll.records.remove(r.id, r.version), `Deleted “${d.title}”`);
  }
  if (returnValue !== 'save') return;
  const minutes = form.elements.minutes.value;
  const data = {
    title: form.elements.title.value.trim(),
    ingredients: lines(form.elements.ingredients.value),
    steps: lines(form.elements.steps.value),
    note: form.elements.note.value.trim(),
    favorite: !!d.favorite,
  };
  if (minutes !== '') data.minutes = Number(minutes);
  if (!data.note) delete data.note;
  write(() => (isNew ? handroll.records.create('recipe', data) : handroll.records.update(r.id, data, r.version)),
    isNew ? 'Saved' : 'Changes saved');
}

$('#add').addEventListener('click', () => edit(null));
search.addEventListener('input', render);
for (const radio of document.querySelectorAll('input[name=show]')) radio.addEventListener('change', render);

function online() {
  const s = $('#status');
  s.hidden = navigator.onLine;
  s.textContent = 'Offline. You can still search and save; changes sync when you are back online.';
}
addEventListener('online', online);
addEventListener('offline', online);
online();

handroll.on('change', load);
handroll.on('update-ready', () => { $('#update').hidden = false; });
$('#reload').addEventListener('click', () => handroll.applyUpdate());
handroll.on('write-failed', (e) => { toast(`A change made offline was not saved: ${e.message}`); load(); });

load().catch((e) => {
  $('#empty').hidden = false;
  $('#empty').textContent = e.status === 0 ? 'Offline, and nothing saved on this phone yet. Open the app once with a connection.' : `Could not load: ${e.message}`;
});
