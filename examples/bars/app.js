import { handroll } from '/_handroll/client.js';
import { toast } from '/_handroll/ui.js';
import { score, grade, scoreOf, latestByRoom, findings, playbook, setupsInOrder, bloatOf } from './analysis.js';
import { runTest, deviceName } from './measure.js';

const $ = (s) => document.querySelector(s);
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem('bars.' + k)) ?? d; } catch { return d; } },
  set: (k, v) => { try { localStorage.setItem('bars.' + k, JSON.stringify(v)); } catch {} },
};
const nf = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const dtf = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

let readings = [];
let insights = [];
let room = store.get('room', null);
let setup = store.get('setup', 'Current');
let extraRooms = store.get('rooms', []);
let running = false;
let loaded = false; // the records have been read once, so an empty list means there are none

// ---------- data ----------
async function listAll(kind) {
  const out = [];
  let cursor = null;
  do {
    const page = await handroll.records.list({ kind, limit: 200, cursor });
    out.push(...page.records);
    cursor = page.cursor;
  } while (cursor && out.length < 2000);
  return out;
}

async function load() {
  try {
    [readings, insights] = await Promise.all([listAll('reading'), listAll('insight')]);
    loaded = true;
  } catch (e) {
    if (e.status !== 0) toast(`Couldn’t load: ${e.message}`);
  }
  render();
}

function roomNames() {
  const seen = new Map();
  for (const r of [...readings].sort((a, b) => b.created - a.created)) if (!seen.has(r.data.room)) seen.set(r.data.room, true);
  for (const n of extraRooms) if (!seen.has(n)) seen.set(n, true);
  return [...seen.keys()];
}

// ---------- views ----------
const views = ['test', 'rooms', 'fix'];
const titles = { test: 'Bars', rooms: 'Rooms', fix: 'Fix' };
function show(view) {
  if (!views.includes(view)) view = 'test';
  for (const v of views) {
    $(`#view-${v}`).hidden = v !== view;
    const tab = document.querySelector(`.tabs [data-view="${v}"]`);
    if (v === view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  $('#title').textContent = titles[view];
  if (location.hash !== `#${view}` && !(view === 'test' && !location.hash)) history.replaceState(null, '', view === 'test' ? location.pathname + location.search : `#${view}`);
  window.scrollTo(0, 0);
}
document.querySelectorAll('.tabs [data-view]').forEach((b) => b.addEventListener('click', () => show(b.dataset.view)));
window.addEventListener('hashchange', () => show(location.hash.slice(1) || 'test'));

function render() {
  $('#empty').hidden = !loaded || readings.length > 0;
  renderChips();
  renderSetup();
  renderRooms();
  renderFix();
}

// ---------- test ----------
function renderChips() {
  const names = roomNames();
  if (!room && names.length) room = names[0];
  const wrap = $('#room-chips');
  wrap.replaceChildren(...names.map((n) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = n;
    b.setAttribute('aria-pressed', String(n === room));
    b.addEventListener('click', () => { room = n; store.set('room', room); renderChips(); });
    return b;
  }));
  $('#run').disabled = running || !room;
  $('#run').textContent = running ? 'Testing…' : room ? `Test ${room}` : 'Add a room first';
}

$('#new-room').addEventListener('submit', (e) => {
  e.preventDefault();
  const input = $('#room-name');
  const name = input.value.trim().replace(/\s+/g, ' ').slice(0, 40);
  if (!name) { input.focus(); return; }
  const existing = roomNames().find((n) => n.toLowerCase() === name.toLowerCase());
  room = existing || name;
  if (!existing) { extraRooms = [...extraRooms, name]; store.set('rooms', extraRooms); }
  store.set('room', room);
  input.value = '';
  renderChips();
});

function renderSetup() {
  $('#setup-btn').textContent = setup;
  $('#setup-btn').setAttribute('aria-label', `Setup: ${setup}. Change setup`);
}

$('#setup-btn').addEventListener('click', async () => {
  const dialog = $('#setup-dialog');
  const form = $('#setup-form');
  form.elements.setup.value = setup;
  const known = setupsInOrder(readings).reverse();
  const list = $('#setup-known');
  list.replaceChildren(...known.filter((s) => s !== setup).slice(0, 5).map((s) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'chip';
    b.textContent = s;
    b.addEventListener('click', () => { form.elements.setup.value = s; });
    return b;
  }));
  const { returnValue } = await dialog.api.open();
  if (returnValue !== 'save') return;
  const v = form.elements.setup.value.trim().slice(0, 60);
  if (v) { setup = v; store.set('setup', setup); render(); toast(`Setup is now “${setup}”`); }
});

$('#run').addEventListener('click', () => test());

async function test() {
  if (running || !room) return;
  running = true;
  renderChips();
  const status = $('#run-status');
  const bar = $('#progress');
  bar.hidden = false;
  $('#result').hidden = true;
  const testRoom = room;
  let wake = false;
  try { wake = await handroll.wakeLock.request(); } catch {}
  try {
    if (!navigator.onLine) throw new Error('offline');
    const m = await runTest((label, f) => { status.textContent = label; bar.value = f; });
    const data = { room: testRoom, source: 'phone', setup, device: deviceName() };
    for (const [k, v] of Object.entries(m)) if (v != null) data[k] = v;
    const s = score(data);
    if (s != null) data.score = s;
    status.textContent = '';
    showResult(data);
    const { record, event_id, queued } = await handroll.records.create('reading', data);
    readings = [record, ...readings.filter((r) => r.id !== record.id)];
    render();
    toast(`Saved to ${testRoom}`, queued ? {} : { action: { label: 'Undo', onAction: () => handroll.undo(event_id).then(load) } });
  } catch (e) {
    status.textContent = e.message === 'offline' ? 'You’re offline. Connect to wifi and try again.' : `Test didn’t finish: ${e.message}. Try again.`;
  } finally {
    bar.hidden = true;
    running = false;
    if (wake) handroll.wakeLock.release();
    renderChips();
  }
}

function metric(label, value, unit, hint) {
  const d = document.createElement('div');
  d.className = 'metric';
  const v = document.createElement('strong');
  v.textContent = value == null ? '—' : nf.format(value);
  const u = document.createElement('span');
  u.className = 'unit';
  u.textContent = value == null ? '' : unit;
  const l = document.createElement('span');
  l.className = 'muted small';
  l.textContent = label;
  d.append(v, u, l);
  if (hint) d.title = hint;
  return d;
}

function pill(s) {
  const g = grade(s);
  const p = document.createElement('span');
  p.className = `pill tone-${g.tone}`;
  p.textContent = Number.isFinite(s) ? `${g.word} · ${s}` : g.word;
  return p;
}

function metricsRow(d) {
  const row = document.createElement('div');
  row.className = 'metrics';
  if (d.down_mbps != null) row.append(metric('Download', d.down_mbps, 'Mbps'));
  row.append(
    metric('Upload', d.up_mbps, 'Mbps'),
    metric('Latency', d.latency_ms, 'ms'),
    metric('Under load', bloatOf(d) == null ? null : bloatOf(d), 'ms more'),
    metric('Jitter', d.jitter_ms, 'ms'),
    metric('Loss', d.loss_pct, '%'),
  );
  return row;
}

function showResult(d) {
  const card = $('#result');
  const head = document.createElement('div');
  head.className = 'row';
  const h = document.createElement('h2');
  h.textContent = d.room;
  head.append(h, pill(d.score));
  card.replaceChildren(head, metricsRow(d));
  card.hidden = false;
}

// ---------- rooms ----------
function renderRooms() {
  const wrap = $('#rooms-list');
  let latest = latestByRoom(readings, setup);
  const scoped = latest.size > 0;
  if (!scoped) latest = latestByRoom(readings);
  const rows = [...latest.values()].sort((a, b) => (scoreOf(a) ?? 999) - (scoreOf(b) ?? 999));
  if (!rows.length) {
    wrap.replaceChildren(empty('No tests yet', 'Walk to a room, pick it on the Test tab, and run a test. Start next to the router so you have a baseline.', 'Run a test', () => show('test')));
    return;
  }
  const useDown = rows.every((r) => Number.isFinite(r.data.down_mbps));
  const sp = (d) => (useDown ? d.down_mbps : d.up_mbps);
  const bestDown = Math.max(0, ...rows.map((r) => sp(r.data)).filter(Number.isFinite));
  const note = document.createElement('p');
  note.className = 'muted small';
  note.textContent = scoped ? `Latest test per room with setup “${setup}”, worst first.` : 'Latest test per room, worst first.';
  const list = document.createElement('ul');
  list.className = 'cards';
  for (const r of rows) {
    const d = r.data;
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'card room';
    b.setAttribute('aria-label', `${d.room}, ${grade(scoreOf(r)).word}. Show history`);
    const head = document.createElement('div');
    head.className = 'row';
    const name = document.createElement('h3');
    name.textContent = d.room;
    head.append(name, pill(scoreOf(r)));
    const meter = document.createElement('div');
    meter.className = 'meter';
    const fill = document.createElement('span');
    fill.style.width = `${Number.isFinite(sp(d)) && bestDown ? Math.max(3, (sp(d) / bestDown) * 100) : 0}%`;
    fill.className = `tone-${grade(scoreOf(r)).tone}`;
    meter.append(fill);
    const when = document.createElement('p');
    when.className = 'muted small';
    when.textContent = `${ago(r.created)} · ${d.setup || 'Current'}${r.pending ? ' · not synced yet' : ''}`;
    b.append(head, metricsRow(d), meter, when);
    b.addEventListener('click', () => openRoom(d.room));
    li.append(b);
    list.append(li);
  }
  wrap.replaceChildren(note, list);
}

function ago(t) {
  const s = Math.round((t - Date.now()) / 1000);
  const a = Math.abs(s);
  if (a < 60) return rtf.format(0, 'second');
  if (a < 3600) return rtf.format(Math.round(s / 60), 'minute');
  if (a < 86400) return rtf.format(Math.round(s / 3600), 'hour');
  if (a < 86400 * 7) return rtf.format(Math.round(s / 86400), 'day');
  return dtf.format(t);
}

async function openRoom(name) {
  const dialog = $('#room-dialog');
  $('#room-dialog-title').textContent = name;
  const list = $('#room-history');
  const fill = () => {
    const rs = readings.filter((r) => r.data.room === name).sort((a, b) => b.created - a.created);
    list.replaceChildren(...rs.map((r) => {
      const li = document.createElement('li');
      li.className = 'hist';
      const top = document.createElement('div');
      top.className = 'row';
      const when = document.createElement('span');
      when.textContent = `${dtf.format(r.created)} · ${r.data.setup || 'Current'}`;
      top.append(when, pill(scoreOf(r)));
      const m = document.createElement('p');
      m.className = 'muted small tabular';
      const d = r.data;
      const parts = [];
      if (d.down_mbps != null) parts.push(`↓${nf.format(d.down_mbps)} Mbps`);
      if (d.up_mbps != null) parts.push(`↑${nf.format(d.up_mbps)} Mbps`);
      if (bloatOf(d) != null) parts.push(`+${Math.round(bloatOf(d))} ms busy`);
      if (d.latency_ms != null) parts.push(`${nf.format(d.latency_ms)} ms`);
      if (d.jitter_ms != null) parts.push(`±${nf.format(d.jitter_ms)} ms`);
      if (d.loss_pct != null) parts.push(`${nf.format(d.loss_pct)}% loss`);
      if (d.rssi_dbm != null) parts.push(`${d.rssi_dbm} dBm`);
      if (d.notes) parts.push(d.notes);
      if (d.band) parts.push(`${d.band}${d.channel ? ` ch ${d.channel}` : ''}`);
      parts.push(d.source === 'agent' ? 'by your agent' : d.device || 'phone');
      m.textContent = parts.join(' · ');
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'ghost small-btn';
      del.textContent = 'Delete';
      del.setAttribute('aria-label', `Delete test from ${dtf.format(r.created)}`);
      del.addEventListener('click', async () => {
        const { event_id, queued } = await handroll.records.remove(r.id, r.version);
        readings = readings.filter((x) => x.id !== r.id);
        render(); fill();
        toast('Test deleted', queued ? {} : { action: { label: 'Undo', onAction: () => handroll.undo(event_id).then(load).then(fill) } });
      });
      li.append(top, m, del);
      return li;
    }));
    if (!rs.length) list.replaceChildren(empty('No tests left in this room', '', 'Close', () => dialog.api.close()));
  };
  fill();
  await dialog.api.open();
}

// ---------- fix ----------
function renderFix() {
  // Insights are written by your agent when you ask it to review your wifi; the page lists the open ones.
  const open = insights.filter((i) => i.data.status === 'open').sort((a, b) => b.created - a.created);
  const from = document.createElement('h2');
  from.textContent = 'From your agent';
  $('#insights').replaceChildren(
    from,
    ...(open.length
      ? open.map(insightCard)
      : [empty('No notes yet', 'Ask your agent to “review my wifi in Bars”. It reads your tests and writes here what is wrong and the next fix to try.')]),
  );

  const fs = findings(readings, setup);
  const fw = $('#findings');
  const h = document.createElement('h2');
  h.textContent = 'What your tests say';
  if (!fs.length) {
    fw.replaceChildren(h, empty(readings.length ? 'Nothing stands out' : 'No tests yet', readings.length ? 'Every room you’ve tested is within range of the best one. Test a room you suspect, or ask your agent to review your wifi.' : 'Run a test in a few rooms and this fills with what to fix first.', readings.length ? null : 'Run a test', () => show('test')));
  } else {
    fw.replaceChildren(h, ...fs.map((f) => findingCard(f)));
  }

  const pb = $('#playbook');
  if (!pb.childElementCount) {
    pb.append(...playbook.map(([t, b]) => {
      const d = document.createElement('details');
      d.className = 'card';
      const s = document.createElement('summary');
      s.textContent = t;
      const p = document.createElement('p');
      p.textContent = b;
      d.append(s, p);
      return d;
    }));
  }
}

const sevWord = { fix: 'Do next', warn: 'Problem', tip: 'Note' };
function findingCard(f) {
  const c = document.createElement('article');
  c.className = `card finding sev-${f.severity || 'tip'}`;
  const tag = document.createElement('span');
  tag.className = 'tag';
  tag.textContent = sevWord[f.severity] || 'Note';
  const h = document.createElement('h3');
  h.textContent = f.title;
  const p = document.createElement('p');
  p.textContent = f.body;
  c.append(tag, h, p);
  return c;
}

function insightCard(rec) {
  const c = findingCard(rec.data);
  const row = document.createElement('div');
  row.className = 'actions';
  for (const [label, status] of [['Mark done', 'done'], ['Dismiss', 'dismissed']]) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = status === 'done' ? '' : 'ghost';
    b.textContent = label;
    b.setAttribute('aria-label', `${label}: ${rec.data.title}`);
    b.addEventListener('click', async () => {
      try {
        const { record, event_id, queued } = await handroll.records.update(rec.id, { ...rec.data, status }, rec.version);
        insights = insights.map((i) => (i.id === rec.id ? record : i));
        renderFix();
        toast(status === 'done' ? 'Marked done' : 'Dismissed', queued ? {} : { action: { label: 'Undo', onAction: () => handroll.undo(event_id).then(load) } });
      } catch (e) {
        if (e.status === 409) { toast('Changed somewhere else. Showing the latest.'); load(); } else throw e;
      }
    });
    row.append(b);
  }
  c.append(row);
  return c;
}

function empty(title, body, action, onAction) {
  const d = document.createElement('div');
  d.className = 'empty';
  const h = document.createElement('p');
  h.className = 'empty-title';
  h.textContent = title;
  d.append(h);
  if (body) { const p = document.createElement('p'); p.className = 'muted'; p.textContent = body; d.append(p); }
  if (action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = action; b.addEventListener('click', onAction); d.append(b); }
  return d;
}

// ---------- platform events ----------
handroll.on('change', load);
handroll.on('update-ready', () => { $('#update').hidden = false; });
$('#reload').addEventListener('click', () => handroll.applyUpdate());
handroll.on('write-failed', (e) => toast(`Not saved: ${e.message}`, { duration: Infinity }));
handroll.on('auth-required', () => toast('Sign in again to save your tests.', { action: { label: 'Sign in', onAction: () => location.assign('/install') } }));
handroll.on('queue', ({ count }) => { $('#queue').textContent = count ? `${count} not sent yet` : ''; });

show(location.hash.slice(1) || 'test');
render();
load().then(() => {
  if (new URLSearchParams(location.search).has('run') && room) {
    history.replaceState(null, '', location.pathname + location.hash);
    test();
  }
});
