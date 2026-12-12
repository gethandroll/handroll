import { handroll } from '/_handroll/client.js';

const $ = id => document.getElementById(id);
const builtins = ['TV', 'Books', 'Travel', 'Restaurants'];
const loose = 'Unfiled';
const artwork = ['tv', 'book', 'plane', 'diner', 'tab'];
let items = [], custom = [], research = [], section = '', doneView = false, query = '';
let editing = null, selected = null, picking = false, busy = false, revision = 0;
let loaded = false, suggested = '', selectTouched = false, statusTimer = null;

const node = (tag, value, cls) => {
  const n = document.createElement(tag);
  if (value !== undefined) n.textContent = value;
  if (cls) n.className = cls;
  return n;
};
const tabs = () => [...new Set([
  ...builtins,
  ...custom.map(r => r.data.name),
  ...items.map(r => r.data.category).filter(v => v !== loose)
])];
const visibleTabs = () => [
  ...tabs(),
  ...(items.some(r => r.data.category === loose) || section === loose ? [loose] : [])
];
const tabTone = name => {
  const idx = visibleTabs().indexOf(name);
  return idx >= 0 ? 'tone' + (idx % 5) : 'tone-all';
};
const tabIcon = name => '/' + (artwork[builtins.indexOf(name)] || 'tab') + '.svg';
const scope = () => items.filter(r => !section || r.data.category === section);
const remaining = () => scope().filter(r => !r.data.done);
const subject = d => JSON.stringify([d.title, d.category, d.url || '', d.note || '']);

function safeUrl(raw) {
  try {
    const u = new URL(raw);
    return ['http:', 'https:'].includes(u.protocol) && !u.username && !u.password ? u.href : '';
  } catch { return ''; }
}
function urlHost(raw) {
  const safe = safeUrl(raw);
  if (!safe) return '';
  return new URL(safe).hostname.replace(/^www\./, '');
}
function guess(url) {
  if (!safeUrl(url)) return '';
  const host = new URL(url).hostname.toLowerCase();
  const rules = [
    ['TV', /(^|\.)(imdb|netflix|hulu|disneyplus|justwatch|hbomax|max|peacocktv)\.com$|^tv\.apple\.com$/],
    ['Books', /(^|\.)(goodreads\.com|openlibrary\.org|bookshop\.org|books\.google\.com)$/],
    ['Restaurants', /(^|\.)(resy|opentable|yelp)\.com$/],
    ['Travel', /(^|\.)(alltrails|lonelyplanet|airbnb|booking)\.com$/]
  ];
  return rules.find(([, rx]) => rx.test(host))?.[0] || '';
}
function action(text, handler, cls) {
  const button = node('button', text, cls);
  button.type = 'button';
  button.onclick = handler;
  return button;
}
function link(label, url) {
  const a = node('a', label);
  a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
  return a;
}
function setStatus(text, undoEventId = null) {
  clearTimeout(statusTimer);
  const el = $('status');
  el.replaceChildren();
  if (!text) return;
  el.append(node('span', text));
  if (undoEventId) {
    el.append(action('Undo', async () => {
      try {
        await handroll.undo(undoEventId);
        await load();
        setStatus('Undone.');
      } catch {
        setStatus('Couldn’t undo right now.');
      }
    }, 'status-undo'));
  }
  statusTimer = setTimeout(() => { el.replaceChildren(); }, undoEventId ? 6500 : 3500);
}
async function all(kind) {
  const records = []; let cursor;
  do {
    const page = await handroll.records.list({ kind, limit: 200, cursor });
    records.push(...page.records); cursor = page.cursor;
  } while (cursor);
  return records;
}
async function load() {
  const token = ++revision;
  try {
    const data = await Promise.all(['item', 'category', 'research'].map(all));
    if (token !== revision) return;
    [items, custom, research] = data;
    items.sort((a, b) => b.created - a.created);
    custom.sort((a, b) => a.created - b.created);
    loaded = true; $('loadError').hidden = true; render();
    if ($('editor').open) fillSelect($('select').value);
    if ($('card').open && selected) {
      const current = items.find(r => r.id === selected.id);
      if (current) showCard(current, picking); else $('card').close();
    }
  } catch { if (token === revision) $('loadError').hidden = false; }
}
function enter(name) {
  section = name;
  doneView = false;
  query = '';
  $('searchInput').value = '';
  $('pageScroll').scrollTop = 0;
  $('pageScroll').classList.remove('is-scrolled');
  setStatus('');
  render();
}
async function quickToggle(record, btn) {
  if (busy) return;
  busy = true;
  btn.disabled = true;
  const nextDone = !record.data.done;
  try {
    const result = await handroll.records.update(record.id, { ...record.data, done: nextDone }, record.version);
    await load();
    setStatus(
      nextDone ? 'Marked done.' : 'Moved to want to.',
      result.queued ? null : result.event_id
    );
  } catch (e) {
    if (e.code === 'stale') {
      await load();
      setStatus('Changed on another device. Refreshed.');
    } else {
      setStatus(e.message || 'Couldn’t save. Try again.');
    }
  } finally {
    busy = false;
  }
}
function row(r) {
  const isDone = !!r.data.done;
  const wrap = node('div', undefined, 'item-row' + (isDone ? ' is-done' : ''));

  const checkBtn = node('button', undefined, 'item-check');
  checkBtn.type = 'button';
  checkBtn.setAttribute('aria-label', isDone ? `Move ${r.data.title} to want to` : `Mark ${r.data.title} done`);
  checkBtn.setAttribute('aria-pressed', String(isDone));
  checkBtn.append(node('span', isDone ? '✓' : '', 'check-box'));
  checkBtn.onclick = () => quickToggle(r, checkBtn);

  const openBtn = action('', () => showCard(r), 'item-open');
  const body = node('div', undefined, 'item-body');
  body.append(node('span', r.data.title, 'item-title'));

  const meta = node('div', undefined, 'item-meta');
  const note = (r.data.note || '').trim();
  const host = urlHost(r.data.url || '');
  if (note) {
    if (note.length <= 16) meta.append(node('span', note, 'item-tag'));
    else meta.append(node('span', note, 'item-note'));
  }
  if (host) meta.append(node('span', host, 'item-tag is-link'));
  if (r.pending) meta.append(node('span', 'Waiting to sync', 'item-tag is-sync'));
  if (meta.childElementCount) body.append(meta);

  const chev = node('span', '›', 'item-chevron');
  chev.setAttribute('aria-hidden', 'true');
  openBtn.append(body, chev);

  wrap.append(checkBtn, openBtn);
  return wrap;
}
function categoryCard(name, idx) {
  const catItems = items.filter(r => r.data.category === name);
  const open = catItems.filter(r => !r.data.done);
  const done = catItems.filter(r => r.data.done);

  const card = action('', () => enter(name), 'cat-card tone' + (idx % 5));
  const head = node('div', undefined, 'cat-card-head');

  const id = node('div', undefined, 'cat-card-id');
  const icon = node('img');
  icon.src = tabIcon(name);
  icon.alt = '';
  id.append(icon, node('span', name, 'cat-card-name'));

  const counts = node('div', undefined, 'cat-card-counts');
  if (open.length) {
    counts.append(node('span', open.length + ' want to', 'count-pill'));
  }
  if (done.length) {
    counts.append(node('span', done.length + ' done', 'count-pill is-done'));
  }
  if (!open.length && !done.length) {
    counts.append(node('span', 'Empty', 'count-pill is-empty'));
  }
  head.append(id, counts);

  let previewText = '';
  if (open.length) {
    const shown = open.slice(0, 2).map(r => r.data.title);
    const extra = open.length - shown.length;
    previewText = shown.join(' · ') + (extra > 0 ? ` · +${extra} more` : '');
  } else if (done.length) {
    previewText = 'All checked off — tap to view done list.';
  } else {
    previewText = 'No ideas filed yet.';
  }
  const preview = node('p', previewText, 'cat-card-preview');

  card.append(head, preview);
  return card;
}
function openNewTab() {
  $('name').value = '';
  $('categoryDialog').querySelector('.error').textContent = '';
  $('categoryDialog').showModal();
}
function render() {
  const rail = $('folders');
  const names = visibleTabs();
  const railDefs = [
    { name: '', label: 'All', icon: '/all.svg', tone: 'tone-all' },
    ...names.map((name, i) => ({ name, label: name, icon: tabIcon(name), tone: 'tone' + (i % 5) })),
    { name: '__new__', label: '+ New', isNew: true }
  ];

  // Keep the controls in place so a refresh preserves keyboard focus and rail scrolling.
  if (
    railDefs.length !== rail.children.length ||
    railDefs.some((def, i) => rail.children[i].dataset.name !== def.name)
  ) {
    rail.replaceChildren(...railDefs.map(def => {
      if (def.isNew) {
        const button = action('', openNewTab, 'divider divider-new');
        button.id = 'newcat';
        button.dataset.name = def.name;
        button.title = 'New tab';
        button.setAttribute('aria-label', 'New tab');
        button.append(node('span', def.label));
        return button;
      }
      const button = action('', () => enter(def.name), 'divider ' + def.tone);
      button.dataset.name = def.name;
      button.title = def.label;
      const icon = node('img');
      icon.src = def.icon;
      icon.alt = '';
      button.append(icon, node('span', def.label));
      return button;
    }));
  }

  const totalOpen = items.filter(r => !r.data.done).length;
  const totalDone = items.filter(r => r.data.done).length;

  for (const button of rail.children) {
    const name = button.dataset.name;
    if (name === '__new__') continue;
    const count = name === ''
      ? totalOpen
      : items.filter(r => r.data.category === name && !r.data.done).length;
    const label = name === '' ? 'All' : name;
    button.setAttribute('aria-label', loaded ? label + ', ' + count + (count === 1 ? ' idea' : ' ideas') : label);
    button.setAttribute('aria-current', String(name === section));
  }

  // Tint the sheet highlighter to match the active tab.
  const sheet = $('sheet');
  const activeIdx = names.indexOf(section);
  sheet.className = 'sheet ' + (section && activeIdx >= 0 ? 'sheet-tone' + (activeIdx % 5) : 'sheet-all');

  const container = $('items');
  // The note for a binder with nothing in it shows once the records have loaded, and only on the All tab.
  $('empty').hidden = !(loaded && !section && !items.length);
  if (!section) {
    $('catTitle').textContent = 'All tabs';
    $('filters').hidden = true;
    $('searchWrap').hidden = true;
    const tally = $('allSummary');
    tally.hidden = false;
    tally.replaceChildren(
      node('span', totalOpen + ' want to', 'tally-chip tally-want'),
      node('span', totalDone + ' done', 'tally-chip tally-done'),
      node('span', names.length + (names.length === 1 ? ' tab' : ' tabs'), 'tally-chip')
    );
    container.className = 'cat-grid';
    container.replaceChildren(...names.map((name, i) => categoryCard(name, i)));
  } else {
    $('catTitle').textContent = section;
    $('allSummary').hidden = true;
    $('filters').hidden = false;
    const catScope = scope();
    const openCount = catScope.filter(r => !r.data.done).length;
    const doneCount = catScope.filter(r => r.data.done).length;
    $('wantCount').textContent = String(openCount);
    $('doneCount').textContent = String(doneCount);
    for (const [id, chosen] of [['active', !doneView], ['finished', doneView]]) {
      $(id).setAttribute('aria-pressed', String(chosen));
    }

    const viewItems = catScope.filter(r => !!r.data.done === doneView);
    const showSearch = viewItems.length > 8 || query.length > 0;
    $('searchWrap').hidden = !showSearch;
    $('searchInput').placeholder = `Filter ${section.toLowerCase()}…`;
    $('searchClear').hidden = !query;

    const needle = query.trim().toLowerCase();
    const visible = needle
      ? viewItems.filter(r =>
          (r.data.title || '').toLowerCase().includes(needle) ||
          (r.data.note || '').toLowerCase().includes(needle) ||
          (r.data.url || '').toLowerCase().includes(needle)
        )
      : viewItems;

    container.className = 'item-list';
    container.replaceChildren(...visible.map(row));
    if (!visible.length) {
      if (needle) {
        const p = node('p', `Nothing matches “${query.trim()}”.`, 'empty');
        p.append(document.createElement('br'), action('Clear filter', () => {
          query = '';
          $('searchInput').value = '';
          render();
          $('searchInput').focus();
        }, 'empty-reset'));
        container.append(p);
      } else {
        container.append(node(
          'p',
          doneView
            ? `Ideas you check off in ${section} will appear here.`
            : `No ideas in ${section} yet. Tap + to jot one down.`,
          'empty'
        ));
      }
    }
  }
  $('pick').disabled = !remaining().length;
}
function fillSelect(value) {
  const names = [...new Set([loose, ...tabs(), ...(value ? [value] : [])])];
  $('select').replaceChildren(...names.map(name => new Option(name, name)));
  $('select').value = value || loose;
}
function openEditor(record = null, shared = null) {
  editing = record; selectTouched = false;
  const data = record?.data || {};
  const url = safeUrl(shared?.url || '') || data.url || '';
  const title = shared?.title?.trim() || shared?.text?.replace(url, '').trim() || data.title || url;
  $('editHead').textContent = record ? 'Edit idea' : 'Quick capture';
  $('title').value = title; $('url').value = url;
  $('note').value = data.note || (shared?.text || '').replace(url, '').trim();
  if (!record && $('note').value === title) $('note').value = '';
  suggested = data.category || section || guess(url) || loose;
  fillSelect(suggested); $('extras').open = !!record;
  $('editor').querySelector('.error').textContent = '';
  if (!$('editor').open) $('editor').showModal();
  $('title').focus();
}
function showCard(record, random = false) {
  selected = record; picking = random;
  const d = record.data;
  const badge = $('cardCategory');
  badge.textContent = random ? 'Random pick · ' + d.category : d.category;
  badge.className = 'label ' + tabTone(d.category);
  $('cardTitle').textContent = d.title; $('cardNote').textContent = d.note || '';
  $('original').replaceChildren();
  if (safeUrl(d.url)) $('original').append(link('Open original ↗', d.url));
  const f = $('findings'); f.replaceChildren();
  const r = research
    .filter(r => r.data.item_id === record.id && r.data.subject === subject(d))
    .sort((a, b) => b.data.checked.localeCompare(a.data.checked))[0]?.data;
  if (r) {
    f.append(node('p', r.summary));
    for (const s of r.sources || []) if (safeUrl(s.url)) f.append(link(s.label + ' ↗', s.url));
    const date = new Date(r.checked);
    if (Number.isFinite(date.getTime())) {
      f.append(node('p', 'Checked ' + new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date), 'small'));
    }
  } else {
    f.append(node('p', d.done ? 'No research on file.' : 'Waiting for research.', 'small'));
  }
  $('toggleDone').textContent = d.done ? 'Move to want to' : 'Mark done';
  $('reroll').hidden = !random || remaining().length < 2;
  $('card').querySelector('.error').textContent = '';
  if (!$('card').open) $('card').showModal();
}
function pick() {
  let pool = remaining();
  if ($('card').open && pool.length > 1) pool = pool.filter(r => r.id !== selected?.id);
  if (pool.length) showCard(pool[Math.floor(Math.random() * pool.length)], true);
}
async function save(dialog, mutation, success) {
  if (busy) return;
  busy = true;
  const button = dialog.querySelector('button.primary');
  button.disabled = true;
  const error = dialog.querySelector('.error');
  error.textContent = '';
  try {
    const result = await mutation();
    dialog.close(); success(result);
    await load();
    setStatus(result.queued ? 'Saved on this device · waiting to sync.' : 'Saved.');
  } catch (e) {
    if (e.code === 'stale') {
      await load(); error.textContent = 'This idea changed on another device. Reopen it to edit the latest version.';
    } else error.textContent = e.message || 'Couldn’t save. Try again.';
  } finally { busy = false; button.disabled = false; }
}

$('editForm').onsubmit = e => {
  e.preventDefault();
  const title = $('title').value.trim(), raw = $('url').value.trim();
  const url = safeUrl(raw || title);
  if (!title || (raw && !url)) {
    $('extras').open = !!raw;
    $('editor').querySelector('.error').textContent = title ? 'Use a public http or https link.' : 'Enter an idea or link.';
    (title ? $('url') : $('title')).focus();
    return;
  }
  const category = $('select').value;
  const data = { ...editing?.data, title, category, url, note: $('note').value.trim(), done: !!editing?.data.done };
  save($('editor'), () => editing ? handroll.records.update(editing.id, data, editing.version) : handroll.records.create('item', data), () => {});
};
$('title').oninput = () => {
  if (editing || selectTouched || section) return;
  fillSelect(guess($('title').value.trim()) || suggested);
};
$('select').onchange = () => { selectTouched = true; };
$('catForm').onsubmit = e => {
  e.preventDefault();
  const name = $('name').value.trim();
  if (!name || name.toLowerCase() === 'all' || [...tabs(), loose].some(t => t.toLowerCase() === name.toLowerCase())) {
    $('categoryDialog').querySelector('.error').textContent = name ? 'A tab with that name already exists.' : 'Enter a tab name.';
    return;
  }
  save($('categoryDialog'), () => handroll.records.create('category', { name }), () => enter(name));
};
$('toggleDone').onclick = () => {
  const r = selected;
  save($('card'), () => handroll.records.update(r.id, { ...r.data, done: !r.data.done }, r.version), () => {});
};
$('share').onclick = async () => {
  const d = selected.data; const url = safeUrl(d.url);
  try {
    if (navigator.share) await navigator.share({ title: d.title, text: d.title, ...(url ? { url } : {}) });
    else { await navigator.clipboard.writeText(url || d.title); $('card').querySelector('.error').textContent = 'Copied to clipboard.'; }
  } catch (e) {
    if (e.name !== 'AbortError') $('card').querySelector('.error').textContent = 'Sharing is unavailable here. Select the title or original link to copy it.';
  }
};
$('edit').onclick = () => { $('card').close(); openEditor(selected); };
$('active').onclick = () => { doneView = false; $('pageScroll').scrollTop = 0; render(); };
$('finished').onclick = () => { doneView = true; $('pageScroll').scrollTop = 0; render(); };
$('searchInput').oninput = e => { query = e.target.value; render(); };
$('searchClear').onclick = () => { query = ''; $('searchInput').value = ''; render(); $('searchInput').focus(); };
$('pageScroll').addEventListener('scroll', () => {
  $('pageScroll').classList.toggle('is-scrolled', $('pageScroll').scrollTop > 4);
}, { passive: true });
$('capture').onclick = () => openEditor();
$('pick').onclick = $('reroll').onclick = pick;
document.querySelectorAll('[data-close]').forEach(b => b.onclick = () => b.closest('dialog').close());
$('retry').onclick = load;
$('reload').onclick = () => handroll.applyUpdate();
handroll.on('change', load);
handroll.on('shared', data => { for (const d of document.querySelectorAll('dialog[open]')) d.close(); openEditor(null, data); });
handroll.on('update-ready', () => { $('reload').hidden = false; });
handroll.on('auth-required', () => { $('auth').hidden = false; });
handroll.on('write-failed', e => { setStatus('Sync failed. ' + e.message); });

// Keep open dialogs above the mobile virtual keyboard.
function syncViewport() {
  const vv = window.visualViewport;
  if (!vv) return;
  document.documentElement.style.setProperty('--vvh', `${Math.round(vv.height)}px`);
  document.documentElement.style.setProperty('--vvt', `${Math.round(vv.offsetTop)}px`);
}
if (window.visualViewport) {
  syncViewport();
  window.visualViewport.addEventListener('resize', syncViewport);
  window.visualViewport.addEventListener('scroll', syncViewport);
}
for (const d of document.querySelectorAll('dialog')) {
  d.addEventListener('focusin', e => {
    if (e.target.matches('input, select, textarea')) {
      setTimeout(() => e.target.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 120);
    }
  });
}

render(); load();
