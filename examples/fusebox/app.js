import { handroll } from '/_handroll/client.js';
import { toast } from '/_handroll/ui.js';
import { AREAS, CROPS, STARTER_JOBS } from './data.js';

/* ---------- tiny helpers ---------- */
const $ = (s, root = document) => root.querySelector(s);
const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (n) => String(n).padStart(2, '0');
const fmt = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s) => { if (!s || !/^\d{4}-\d{2}-\d{2}/.test(s)) return null; const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => { const n = new Date(); return new Date(n.getFullYear(), n.getMonth(), n.getDate()); };
const addDays = (d, n) => { const r = new Date(d); r.setDate(r.getDate() + n); return r; };
const days = (a, b) => Math.round((b - a) / DAY);
const short = (d) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;
const shortY = (d) => (d.getFullYear() === today().getFullYear() ? short(d) : `${short(d)} '${String(d.getFullYear()).slice(2)}`);
const money = (n) => `$${Number(n).toLocaleString(undefined, { maximumFractionDigits: n % 1 ? 2 : 0 })}`;
const areaName = (a) => (AREAS.find(([k]) => k === a) || [a, a || 'Other'])[1];

function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(e.dataset, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) e.append(kid);
  return e;
}
const clean = (o) => { for (const k of Object.keys(o)) if (o[k] === '' || o[k] == null || (Array.isArray(o[k]) && !o[k].length)) delete o[k]; return o; };
const lines = (s) => (s || '').split('\n').map((x) => x.trim()).filter(Boolean);

/* ---------- theme override for testing (?theme=dark|light) ---------- */
const themeParam = new URLSearchParams(location.search).get('theme');
if (themeParam === 'dark' || themeParam === 'light') document.documentElement.dataset.theme = themeParam;

/* ---------- data ---------- */
const db = { job: [], deed: [], thing: [], planting: [], project: [], home: [] };
let loaded = false;

async function listAll(kind) {
  const out = [];
  let cursor;
  do {
    const page = await handroll.records.list({ kind, limit: 200, cursor });
    out.push(...page.records);
    cursor = page.cursor;
  } while (cursor);
  return out.filter((r) => !r.deleted);
}

async function load() {
  try {
    const kinds = Object.keys(db);
    const results = await Promise.all(kinds.map(listAll));
    kinds.forEach((k, i) => { db[k] = results[i]; });
    loaded = true;
  } catch (error) {
    toast(error.status === 0 ? 'Offline and nothing cached yet.' : `Could not load: ${error.message}`);
  }
  render();
  askForPlace();
}

async function save(kind, record, data) {
  try {
    if (record) return await handroll.records.update(record.id, data, record.version);
    return await handroll.records.create(kind, data);
  } catch (error) {
    if (error.status === 409) toast('Changed somewhere else. Showing the latest.');
    else if (error.status === 422) toast(`Not saved: ${error.field || 'a field'} doesn't fit.`);
    else toast(`Not saved: ${error.message}`);
    return null;
  }
}

async function removeWithUndo(record, label) {
  try {
    const { event_id, queued } = await handroll.records.remove(record.id, record.version);
    await load();
    toast(`Deleted ${label}`, queued ? {} : { action: { label: 'Undo', onAction: () => handroll.undo(event_id).then(load) } });
  } catch (error) {
    toast(error.status === 409 ? 'Changed somewhere else. Try again.' : `Not deleted: ${error.message}`);
    load();
  }
}

/* ---------- the rot model: a job's load, how far it has come from done (0) to due (1), past 1 when overdue ---------- */
function monthCandidates(ms, fromYear, toYear) {
  const out = [];
  for (let y = fromYear; y <= toYear; y++) for (const m of ms) out.push(new Date(y, m - 1, 1));
  return out.sort((a, b) => a - b);
}

function jobStatus(job) {
  const d = job.data;
  const t = today();
  const last = parse(d.last_done);
  let start, due;

  if (d.months && d.months.length) {
    const ms = [...new Set(d.months)].sort((a, b) => a - b);
    const ref = last || t;
    const cands = monthCandidates(ms, ref.getFullYear() - 1, ref.getFullYear() + 2);
    if (last) {
      // next window that opens at least 45 days after it was last done
      due = cands.find((c) => c > addDays(last, 45));
      start = last;
    } else {
      const thisMonth = cands.find((c) => c.getFullYear() === t.getFullYear() && c.getMonth() === t.getMonth());
      due = thisMonth || cands.find((c) => c > t);
      start = [...cands].reverse().find((c) => c < due) || addDays(due, -365);
    }
  } else {
    const n = d.every_n || 1;
    const unit = d.every_unit || 'months';
    const step = (base, k) => {
      const r = new Date(base);
      if (unit === 'days') r.setDate(r.getDate() + n * k);
      else if (unit === 'weeks') r.setDate(r.getDate() + 7 * n * k);
      else if (unit === 'months') r.setMonth(r.getMonth() + n * k);
      else r.setFullYear(r.getFullYear() + n * k);
      return r;
    };
    if (!last) return { state: d.paused ? 'paused' : 'unknown', rot: null, due: null, start: null };
    start = last;
    due = step(last, 1);
  }

  const snooze = parse(d.snooze_until);
  const snoozed = snooze && snooze > t && snooze > due;
  if (snoozed) due = snooze;
  const span = Math.max(1, days(start, due));
  const rot = Math.max(0, days(start, t) / span);
  let state = rot >= 1 ? 'overdue' : rot >= 0.8 ? 'soon' : 'fresh';
  if (snoozed) state = 'snoozed';
  if (d.paused) state = 'paused';
  return { state, rot, due, start, neverLogged: !last };
}

function ruleText(d) {
  if (d.months && d.months.length) return [...new Set(d.months)].sort((a, b) => a - b).map((m) => MONTHS[m - 1]).join('/');
  const n = d.every_n || 1;
  const u = { days: 'd', weeks: 'wk', months: 'mo', years: 'yr' }[d.every_unit || 'months'];
  return n === 1 ? `every ${u === 'mo' ? 'month' : u === 'yr' ? 'year' : u === 'wk' ? 'week' : 'day'}` : `every ${n} ${u}`;
}

/* ---------- tabs ---------- */
let tab = 'home';
let area = 'all';
const tabs = [...document.querySelectorAll('.tabs button')];
function show(name) {
  tab = name;
  for (const b of tabs) {
    if (b.dataset.tab === name) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  for (const v of document.querySelectorAll('.view')) v.hidden = v.dataset.view !== name;
  history.replaceState(null, '', `#${name}`);
  scrollTo(0, 0);
  render();
}
tabs.forEach((b) => b.addEventListener('click', () => show(b.dataset.tab)));

function render() {
  if (tab === 'home') renderRot();
  else if (tab === 'year') renderYear();
  else if (tab === 'dirt') renderDirt();
  else if (tab === 'stuff') renderStuff();
  else if (tab === 'plans') renderPlans();
  else if (tab === 'log') renderLog();
}

/* ---------- ROT ---------- */
function renderChips() {
  const box = $('#area-chips');
  const used = new Set(db.job.map((r) => r.data.area || 'other'));
  const opts = [['all', 'All'], ...AREAS.filter(([k]) => used.has(k))];
  if (!opts.some(([k]) => k === area)) area = 'all';
  box.replaceChildren(...opts.map(([k, label]) => el('button', {
    type: 'button', class: 'chip', 'aria-pressed': String(area === k), text: label,
    onclick: () => { area = k; renderRot(); },
  })));
}

function renderRot() {
  renderChips();
  const rows = db.job.map((r) => ({ r, s: jobStatus(r) }));
  const live = rows.filter(({ s }) => s.state !== 'paused' && s.rot != null);
  const score = live.length ? Math.round((live.reduce((a, { s }) => a + Math.min(s.rot, 1), 0) / live.length) * 100) : 0;
  const overdue = live.filter(({ s }) => s.state === 'overdue').length;
  const unknown = rows.filter(({ s }) => s.state === 'unknown').length;
  $('#score').textContent = loaded ? String(score) : '--';
  $('.hero').dataset.level = score >= 60 ? 'bad' : 'ok';
  $('#score-sub').textContent = !loaded ? 'Checking the circuits.'
    : !db.job.length ? 'Nothing is tracked, so nothing can trip. Yet.'
    : `The house is at ${score}% load · ${overdue} tripped${unknown ? ` · ${unknown} never logged` : ''}`;

  const shown = rows.filter(({ r }) => area === 'all' || (r.data.area || 'other') === area);
  const order = { overdue: 0, soon: 1, fresh: 2, snoozed: 3, unknown: 4, paused: 5 };
  shown.sort((a, b) => (order[a.s.state] - order[b.s.state]) || ((b.s.rot ?? 0) - (a.s.rot ?? 0)) || a.r.data.title.localeCompare(b.r.data.title));

  const list = $('#jobs');
  // With no jobs at all, the page's empty note stands in for the list.
  const none = loaded && !db.job.length;
  $('#empty').hidden = !none;
  if (!shown.length) {
    list.replaceChildren(...(none ? [] : [el('li', { class: 'empty', text: loaded ? 'No jobs here. Add the thing you keep forgetting.' : 'Loading…' })]));
    return;
  }
  const out = [];
  let lastGroup = '';
  for (const row of shown) {
    const g = row.s.state === 'unknown' ? 'Never logged · tap Done when you do it' : row.s.state === 'paused' ? 'Paused' : '';
    if (g && g !== lastGroup) out.push(el('li', { class: 'divider', text: g }));
    lastGroup = g || lastGroup;
    out.push(jobRow(row.r, row.s));
  }
  list.replaceChildren(...out);
}

function jobRow(r, s) {
  const d = r.data;
  const bits = [ruleText(d)];
  if (d.last_done) bits.push(`last ${shortY(parse(d.last_done))}`);
  let when = '';
  if (s.due) {
    const n = days(today(), s.due);
    when = s.state === 'snoozed' ? `snoozed to ${short(s.due)}` : n < 0 ? `${-n}d late` : n === 0 ? 'due today' : n < 45 ? `due in ${n}d` : `due ${shortY(s.due)}`;
  }
  const meta = el('span', { class: 'job-meta' }, bits.join(' · '), when ? ' · ' : '', when ? el('b', { text: when }) : '');
  if (r.pending) meta.append(' ', el('span', { class: 'pending', text: 'not synced yet' }));
  const fill = el('span', { class: 'meter-fill' });
  fill.style.width = `${s.rot == null ? 0 : Math.min(100, Math.round(s.rot * 100))}%`;
  const pct = s.rot == null ? '' : el('span', { class: 'pct', text: `${Math.round(s.rot * 100)}%` });
  // Like every row, it has no aria-label: its name is the text it shows.
  const main = el('button', { type: 'button', class: 'job-main', onclick: () => editJob(r) },
    el('span', { class: 'job-title' }, pct, d.title), meta, el('span', { class: 'meter', 'aria-hidden': 'true' }, fill));
  const done = el('button', { type: 'button', class: 'done', text: 'Done', 'aria-label': `Mark ${d.title} done`, onclick: () => markDone(r) });
  return el('li', { class: 'job', dataset: { state: s.state } }, main, done);
}

/* ---------- sheets ---------- */
function openSheet(dialog) {
  return new Promise((resolve) => {
    dialog.returnValue = '';
    dialog.addEventListener('close', () => resolve(dialog.returnValue), { once: true });
    dialog.showModal();
  });
}
function fillSelect(sel, opts, value) {
  sel.replaceChildren(...opts.map(([v, t]) => el('option', { value: v, text: t })));
  sel.value = value ?? opts[0][0];
}
function wireClose(dialog, buttonId, value) {
  $(buttonId).addEventListener('click', () => dialog.close(value));
}

/* job editor */
const jobDialog = $('#job-dialog');
const jobForm = $('#job-form');
const monthBox = $('#month-fields');
MONTHS.forEach((m, i) => monthBox.append(el('label', {}, el('input', { type: 'checkbox', name: 'm', value: String(i + 1), 'aria-label': m }), el('span', { text: m.slice(0, 3) }))));
function syncMode() {
  const mode = jobForm.elements.mode.value;
  $('#interval-fields').hidden = mode !== 'interval';
  monthBox.hidden = mode !== 'months';
}
for (const r of jobForm.elements.mode) r.addEventListener('change', syncMode);
wireClose(jobDialog, '#job-delete', 'delete');
wireClose(jobDialog, '#job-snooze', 'snooze');

async function editJob(record) {
  const d = record?.data || {};
  const f = jobForm.elements;
  $('#job-dialog-title').textContent = record ? 'Job' : 'New job';
  f.title.value = d.title || '';
  fillSelect(f.area, AREAS, d.area || (area !== 'all' ? area : 'house'));
  const byMonth = !!(d.months && d.months.length);
  f.mode.value = byMonth ? 'months' : 'interval';
  f.every_n.value = d.every_n || 3;
  f.every_unit.value = d.every_unit || 'months';
  for (const c of monthBox.querySelectorAll('input')) c.checked = (d.months || []).includes(Number(c.value));
  syncMode();
  f.last_done.value = d.last_done || '';
  f.who.value = d.who || '';
  fillSelect(f.thing_id, [['', '—'], ...db.thing.map((t) => [t.id, t.data.name])], d.thing_id || '');
  f.how.value = d.how || '';
  f.parts.value = (d.parts || []).join('\n');
  f.paused.checked = !!d.paused;
  $('#job-delete').hidden = !record;
  $('#job-snooze').hidden = !record;
  const hist = record ? db.deed.filter((x) => x.data.job_id === record.id).sort((a, b) => b.data.date.localeCompare(a.data.date)) : [];
  $('#job-history').replaceChildren(...(hist.length ? [el('h3', { text: 'History' }), el('ul', {}, hist.slice(0, 12).map((h) => el('li', { text: `${shortY(parse(h.data.date))} · ${h.data.who || 'me'}${h.data.cost ? ` · ${money(h.data.cost)}` : ''}${h.data.notes ? ` · ${h.data.notes}` : ''}` })))] : []));

  const result = await openSheet(jobDialog);
  if (result === 'delete') return removeWithUndo(record, d.title);
  if (result === 'snooze') {
    const s = jobStatus(record);
    const base = s.due && s.due > today() ? s.due : today();
    await save('job', record, { ...d, snooze_until: fmt(addDays(base, 7)) });
    return load();
  }
  if (result !== 'save') return;
  const data = clean({
    ...(d.starter ? { starter: true } : {}),
    title: f.title.value.trim(),
    area: f.area.value,
    last_done: f.last_done.value,
    who: f.who.value.trim(),
    thing_id: f.thing_id.value,
    how: f.how.value.trim(),
    parts: lines(f.parts.value),
    snooze_until: d.snooze_until,
  });
  if (f.paused.checked) data.paused = true;
  if (f.mode.value === 'months') {
    const ms = [...monthBox.querySelectorAll('input:checked')].map((c) => Number(c.value));
    if (ms.length) data.months = ms; else { data.every_n = 1; data.every_unit = 'years'; }
  } else {
    data.every_n = Math.max(1, parseInt(f.every_n.value, 10) || 1);
    data.every_unit = f.every_unit.value;
  }
  await save('job', record, data);
  load();
}
$('#add-job').addEventListener('click', () => editJob(null));

/* starter jobs: the empty list offers the common ones in one go, with one Undo for them all */
const plural = new Intl.PluralRules('en');
$('#add-starters').addEventListener('click', async () => {
  const button = $('#add-starters');
  button.disabled = true;
  button.textContent = 'Adding…';
  const events = [];
  let added = 0;
  let queued = false;
  for (const data of STARTER_JOBS) {
    const made = await save('job', null, data);
    if (!made) break;
    added++;
    if (made.queued) queued = true;
    else events.push(made.event_id);
  }
  button.disabled = false;
  button.textContent = 'Add starter jobs';
  await load();
  if (!added) return;
  toast(`Added ${added} starter ${plural.select(added) === 'one' ? 'job' : 'jobs'}`, queued ? {} : { action: { label: 'Undo', onAction: async () => { for (const e of events.reverse()) await handroll.undo(e); load(); } } });
});

/* done */
const doneDialog = $('#done-dialog');
const doneForm = $('#done-form');
async function markDone(record) {
  const d = record.data;
  const f = doneForm.elements;
  $('#done-job').textContent = d.title;
  f.date.value = fmt(today());
  f.who.value = d.who && !/pro|provider/i.test(d.who) ? d.who : '';
  f.cost.value = '';
  f.notes.value = '';
  if ((await openSheet(doneDialog)) !== 'save') return;
  const date = f.date.value || fmt(today());
  const deed = clean({ title: d.title, date, job_id: record.id, thing_id: d.thing_id, area: d.area, who: f.who.value.trim(), notes: f.notes.value.trim() });
  if (f.cost.value !== '') deed.cost = Math.max(0, Number(f.cost.value));
  const a = await save('deed', null, deed);
  if (!a) return load();
  const next = { ...d };
  delete next.snooze_until;
  if (!d.last_done || date >= d.last_done) next.last_done = date;
  const b = await save('job', record, next);
  await load();
  const events = [a.event_id, b?.event_id].filter(Boolean);
  const queued = a.queued || b?.queued;
  toast(`${d.title}: done`, queued ? {} : { action: { label: 'Undo', onAction: async () => { for (const e of events.reverse()) await handroll.undo(e); load(); } } });
}

/* ---------- the place ---------- */
// The place is one `home` record: the town, and its average last spring and first autumn frost as month-day strings
// ("05-11"). The page or the owner's agent writes it; should there be more than one, the one changed last counts.
const home = () => db.home[0];

/** The frost dates as [month, day], or null until both are set: the garden calendar counts from the pair. */
function frostDates() {
  const d = home()?.data || {};
  if (!d.last_frost || !d.first_frost) return null;
  const md = (s) => s.split('-').map(Number);
  return { last: md(d.last_frost), first: md(d.first_frost) };
}

/** What the place still lacks for the garden calendar, as a sentence. */
function frostMissing() {
  const d = home()?.data || {};
  if (!d.last_frost && !d.first_frost) return 'No frost dates yet.';
  return d.last_frost ? 'No first autumn frost yet.' : 'No last spring frost yet.';
}

/** A view's line about the place: what is missing and the button that sets it, or only the button that changes it. */
function placeRow(missing) {
  const button = el('button', { type: 'button', class: 'btn-line', text: missing ? 'Set the place' : 'Change the place', onclick: () => editHome() });
  return missing ? [el('p', { text: missing }), button] : [button];
}

const homeDialog = $('#home-dialog');
const homeForm = $('#home-form');
/** A month-day string as a date field's value. The year only places it in the picker; February 29 needs a leap year. */
function dayField(md) {
  if (!md) return '';
  let y = today().getFullYear();
  while (md === '02-29' && new Date(y, 1, 29).getDate() !== 29) y++;
  return `${y}-${md}`;
}
async function editHome(firstRun = false) {
  const record = home();
  const d = record?.data || {};
  const f = homeForm.elements;
  f.town.value = d.town || '';
  f.last_frost.value = dayField(d.last_frost);
  f.first_frost.value = dayField(d.first_frost);
  $('#home-cancel').textContent = firstRun ? 'Not now' : 'Cancel';
  if ((await openSheet(homeDialog)) !== 'save') return;
  // A frost date is an average, the same every year, so only its month and day are kept.
  const data = clean({ town: f.town.value.trim(), last_frost: f.last_frost.value.slice(-5), first_frost: f.first_frost.value.slice(-5) });
  if (!record && !Object.keys(data).length) return;
  await save('home', record, data);
  load();
}

// A new app, with nothing in it yet, asks for the place once when it opens.
let askedForPlace = false;
function askForPlace() {
  if (askedForPlace || !loaded || Object.values(db).some((list) => list.length) || document.querySelector('dialog[open]')) return;
  askedForPlace = true;
  editHome(true);
}

/* ---------- YEAR ---------- */
function frostDate(frost, which, year) {
  const [m, d] = frost[which];
  return new Date(year, m - 1, d);
}
function cropWindows(frost, year) {
  const out = [];
  for (const c of CROPS) for (const [label, ref, a, b] of c.steps) {
    const base = frostDate(frost, ref, year);
    out.push({ crop: c.name, label, from: addDays(base, a * 7), to: addDays(base, b * 7) });
  }
  return out;
}

function renderYear() {
  const t = today();
  const frost = frostDates();
  const town = home()?.data.town;
  $('#year-kicker').textContent = town ? `${town} · rolling 12 months` : 'Rolling 12 months';
  $('#year-place').hidden = !!frost;
  $('#year-place').replaceChildren(...(frost ? [] : placeRow(`${frostMissing()} Frosts and sowing show here once both are set.`)));
  const items = [];
  const startMonth = new Date(t.getFullYear(), t.getMonth(), 1);
  for (let i = 0; i < 12; i++) {
    const m0 = new Date(startMonth.getFullYear(), startMonth.getMonth() + i, 1);
    const y = m0.getFullYear();
    const m = m0.getMonth();
    const end = new Date(y, m + 1, 0);
    const entries = [];
    // frost
    if (frost) for (const which of ['last', 'first']) {
      const f = frostDate(frost, which, y);
      if (f.getMonth() === m) entries.push([f.getDate(), el('li', {}, el('span', { class: 'tag tag-frost', text: 'Frost' }), `${which === 'last' ? 'Last' : 'First'} frost ≈ ${short(f)}`)]);
    }
    // jobs
    for (const r of db.job) {
      const d = r.data;
      if (d.paused) continue;
      let hit = false;
      if (d.months && d.months.length) hit = d.months.includes(m + 1);
      else { const s = jobStatus(r); hit = s.due && s.due >= m0 && s.due <= end; if (i === 0 && s.due && s.due < m0) hit = true; }
      if (hit) entries.push([0, el('li', {}, el('span', { class: 'tag', text: areaName(d.area) }), d.title)]);
    }
    // plantings
    for (const p of db.planting) {
      for (const [k, verb] of [['started', 'Start'], ['transplanted', 'Plant out'], ['harvest_from', 'Harvest']]) {
        const dt = parse(p.data[k]);
        if (dt && dt >= m0 && dt <= end) entries.push([dt.getDate(), el('li', {}, el('span', { class: 'tag', text: 'Dirt' }), `${verb} ${p.data.plant}${p.data.variety ? ` ${p.data.variety}` : ''} · ${short(dt)}`)]);
      }
    }
    // crop windows opening this month
    const crops = frost ? cropWindows(frost, y).filter((w) => w.from >= m0 && w.from <= end).map((w) => `${w.crop} (${w.label.toLowerCase()})`) : [];
    if (crops.length) entries.push([15, el('li', { class: 'quiet' }, el('span', { class: 'tag', text: 'Sow' }), crops.join(', '))]);
    entries.sort((a, b) => a[0] - b[0]);
    const now = i === 0;
    items.push(el('li', { class: 'month', dataset: now ? { now: '' } : {} },
      el('div', { class: 'month-name' }, MONTHS[m], el('small', { text: now ? 'Now' : String(y) })),
      entries.length ? el('ul', {}, entries.map((e) => e[1])) : el('p', { class: 'quiet', text: 'Nothing scheduled.' })));
  }
  $('#months').replaceChildren(...items);
}

/* ---------- DIRT ---------- */
function renderDirt() {
  const frost = frostDates();
  $('#frost-kicker').textContent = home()?.data.town || '';
  $('#frost').hidden = !frost;
  $('#clock').hidden = !frost;
  $('#dirt-place').replaceChildren(...placeRow(frost ? '' : `${frostMissing()} The frost clock counts in weeks from your town’s average last spring and first autumn frost.`));
  if (frost) renderFrostClock(frost);
  renderPlantings();
}

function renderFrostClock(frost) {
  const t = today();
  const y = t.getFullYear();
  let last = frostDate(frost, 'last', y);
  if (last < t) last = frostDate(frost, 'last', y + 1);
  let first = frostDate(frost, 'first', y);
  if (first < t) first = frostDate(frost, 'first', y + 1);
  $('#frost').replaceChildren(
    el('div', {}, el('span', { class: 'frost-num', text: String(days(t, last)) }), el('span', { class: 'frost-label', text: `days to last frost ≈ ${short(last)}` })),
    el('div', {}, el('span', { class: 'frost-num', text: String(days(t, first)) }), el('span', { class: 'frost-label', text: `days to first frost ≈ ${short(first)}` })),
  );

  // crops: show next relevant window per crop for the coming season
  const rows = CROPS.map((c) => {
    const steps = c.steps.map(([label, ref, a, b]) => {
      for (const year of [y, y + 1]) {
        const base = frostDate(frost, ref, year);
        const from = addDays(base, a * 7);
        const to = addDays(base, b * 7);
        if (to >= t) return { label, from, to, now: from <= t };
      }
      return null;
    }).filter(Boolean).sort((p, q) => p.from - q.from);
    return { name: c.name, steps, first: steps[0]?.from || t, now: steps.some((s) => s.now) };
  }).sort((a, b) => (b.now - a.now) || (a.first - b.first));
  $('#crops').replaceChildren(...rows.map((c) => el('li', { class: 'crop', dataset: c.now ? { now: '' } : {} },
    el('span', { class: 'crop-name', text: c.name }),
    el('span', { class: 'crop-when' }, c.steps.map((s, i) => [i ? ' · ' : '', el('span', { class: s.now ? 'now' : '', text: `${s.label} ${short(s.from)}–${short(s.to)}${s.now ? ' (now)' : ''}` })])))));
}

function renderPlantings() {
  // plantings by season then bed
  const beds = new Set();
  const groups = new Map();
  const sorted = [...db.planting].sort((a, b) => (b.data.year || 0) - (a.data.year || 0) || (a.data.bed || '').localeCompare(b.data.bed || '') || a.data.plant.localeCompare(b.data.plant));
  for (const p of sorted) {
    if (p.data.bed) beds.add(p.data.bed);
    const key = `${p.data.year || 'Undated'} · ${p.data.bed || 'No bed'}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  $('#beds').replaceChildren(...[...beds].map((b) => el('option', { value: b })));
  const box = $('#plantings');
  if (!sorted.length) { box.replaceChildren(el('p', { class: 'empty', text: 'Nothing planted yet. The frost clock says when.' })); return; }
  box.replaceChildren(...[...groups].map(([key, ps]) => el('div', { class: 'bed' }, el('h3', { class: 'bed-name', text: key }),
    ps.map((p) => {
      const dates = [['started', 'started'], ['transplanted', 'out'], ['harvest_from', 'harvest']].map(([k, w]) => (p.data[k] ? `${w} ${short(parse(p.data[k]))}` : null)).filter(Boolean).join(' · ');
      return el('button', { type: 'button', class: 'plant', onclick: () => editPlanting(p) },
        el('span', {}, el('span', { class: 'plant-name', text: `${p.data.plant}${p.data.variety ? ` · ${p.data.variety}` : ''}` }), el('span', { class: 'job-meta', text: [p.data.method, dates].filter(Boolean).join(' · ') || ' ' }), p.pending ? el('span', { class: 'pending', text: 'not synced yet' }) : ''),
        el('span', { class: 'status', dataset: { s: p.data.status || 'planned' }, text: { planned: 'Planned', growing: 'Growing', harvested: 'Harvested', died: 'Died', removed: 'Pulled' }[p.data.status || 'planned'] }));
    }))));
}

const plDialog = $('#planting-dialog');
const plForm = $('#planting-form');
wireClose(plDialog, '#planting-delete', 'delete');
async function editPlanting(record) {
  const d = record?.data || {};
  const f = plForm.elements;
  $('#planting-dialog-title').textContent = record ? 'Planting' : 'New planting';
  f.plant.value = d.plant || '';
  f.variety.value = d.variety || '';
  f.bed.value = d.bed || '';
  f.year.value = d.year || today().getFullYear() + (today().getMonth() >= 9 ? 1 : 0);
  f.method.value = d.method || '';
  f.status.value = d.status || 'planned';
  f.started.value = d.started || '';
  f.transplanted.value = d.transplanted || '';
  f.harvest_from.value = d.harvest_from || '';
  f.notes.value = d.notes || '';
  $('#planting-delete').hidden = !record;
  const result = await openSheet(plDialog);
  if (result === 'delete') return removeWithUndo(record, d.plant);
  if (result !== 'save') return;
  const data = clean({ plant: f.plant.value.trim(), variety: f.variety.value.trim(), bed: f.bed.value.trim(), method: f.method.value, status: f.status.value, started: f.started.value, transplanted: f.transplanted.value, harvest_from: f.harvest_from.value, notes: f.notes.value.trim() });
  const yr = parseInt(f.year.value, 10);
  if (yr) data.year = yr;
  await save('planting', record, data);
  load();
}
$('#add-planting').addEventListener('click', () => editPlanting(null));

/* ---------- STUFF ---------- */
const stuffSearch = $('#stuff-search');
stuffSearch.addEventListener('input', () => renderStuff());
function renderStuff() {
  const q = stuffSearch.value.trim().toLowerCase();
  const list = db.thing.filter((t) => !q || Object.values(t.data).join(' ').toLowerCase().includes(q))
    .sort((a, b) => (a.data.category || '~').localeCompare(b.data.category || '~') || a.data.name.localeCompare(b.data.name));
  const box = $('#things');
  if (!list.length) { box.replaceChildren(el('p', { class: 'empty', text: q ? 'No match.' : 'Add the furnace first. Its filter size is the thing you always forget.' })); return; }
  const t = today();
  box.replaceChildren(...list.map((r) => {
    const d = r.data;
    const w = parse(d.warranty_until);
    const jobs = db.job.filter((j) => j.data.thing_id === r.id).length;
    const meta = [[d.make, d.model].filter(Boolean).join(' '), d.location].filter(Boolean).join(' · ');
    const warranty = w ? (w < t ? el('span', { class: 'job-meta', text: `Warranty ended ${shortY(w)}` }) : el('span', { class: days(t, w) < 90 ? 'job-meta warn' : 'job-meta', text: `Warranty to ${shortY(w)}` })) : '';
    return el('button', { type: 'button', class: 'thing', onclick: () => editThing(r) },
      d.category ? el('span', { class: 'thing-cat', text: d.category }) : '',
      el('span', { class: 'thing-name', text: d.name }),
      meta ? el('span', { class: 'job-meta', text: meta }) : '',
      d.specs ? el('span', { class: 'thing-specs', text: d.specs }) : '',
      warranty,
      jobs ? el('span', { class: 'job-meta', text: `${jobs} job${jobs > 1 ? 's' : ''}` }) : '',
      r.pending ? el('span', { class: 'pending', text: 'not synced yet' }) : '');
  }));
}

const thingDialog = $('#thing-dialog');
const thingForm = $('#thing-form');
wireClose(thingDialog, '#thing-delete', 'delete');
const THING_FIELDS = ['name', 'category', 'location', 'make', 'model', 'serial', 'specs', 'manual_url', 'installed', 'warranty_until', 'who', 'notes'];
async function editThing(record) {
  const d = record?.data || {};
  const f = thingForm.elements;
  $('#thing-dialog-title').textContent = record ? d.name : 'New thing';
  for (const k of THING_FIELDS) f[k].value = d[k] || '';
  $('#thing-delete').hidden = !record;
  const extra = [];
  if (d.manual_url?.startsWith('https://')) extra.push(el('a', { class: 'open-link', href: d.manual_url, target: '_blank', rel: 'noopener', text: 'Open the manual ↗' }));
  const jobs = record ? db.job.filter((j) => j.data.thing_id === record.id) : [];
  if (jobs.length) extra.push(el('h3', { text: 'Jobs' }), el('ul', {}, jobs.map((j) => el('li', { text: `${j.data.title} · ${ruleText(j.data)}` }))));
  $('#thing-jobs').replaceChildren(...extra);
  const result = await openSheet(thingDialog);
  if (result === 'delete') return removeWithUndo(record, d.name);
  if (result !== 'save') return;
  const data = {};
  for (const k of THING_FIELDS) data[k] = f[k].value.trim();
  await save('thing', record, clean(data));
  load();
}
$('#add-thing').addEventListener('click', () => editThing(null));

/* ---------- PLANS ---------- */
function renderPlans() {
  const rank = { doing: 0, planned: 1, idea: 2, done: 3 };
  const list = [...db.project].sort((a, b) => (rank[a.data.status || 'idea'] - rank[b.data.status || 'idea']) || a.data.title.localeCompare(b.data.title));
  const box = $('#projects');
  if (!list.length) { box.replaceChildren(el('li', { class: 'empty', text: 'No plans. Suspicious.' })); return; }
  box.replaceChildren(...list.map((r) => {
    const d = r.data;
    const steps = d.steps || [];
    const done = steps.filter((s) => s.done).length;
    const next = steps.find((s) => !s.done);
    const bar = el('span', {});
    bar.style.width = `${steps.length ? Math.round((done / steps.length) * 100) : 0}%`;
    const status = { idea: 'Idea', planned: 'Planned', doing: 'Doing', done: 'Done' }[d.status || 'idea'];
    return el('li', { class: 'project', dataset: { status: d.status || 'idea' } },
      el('button', { type: 'button', onclick: () => editProject(r) },
        el('span', { class: 'proj-title', text: d.title }),
        el('span', { class: 'proj-meta' }, el('span', { text: `${status}${d.area ? ` · ${areaName(d.area)}` : ''}` }), el('span', { text: [steps.length ? `${done}/${steps.length} steps` : '', d.budget ? money(d.budget) : '', d.target ? `by ${shortY(parse(d.target))}` : ''].filter(Boolean).join(' · ') })),
        steps.length ? el('span', { class: 'bar', 'aria-hidden': 'true' }, bar) : '',
        next && d.status !== 'done' ? el('span', { class: 'next-step', text: next.text }) : '',
        r.pending ? el('span', { class: 'pending', text: 'not synced yet' }) : ''));
  }));
}

const prDialog = $('#project-dialog');
const prForm = $('#project-form');
const stepList = $('#pr-steps');
wireClose(prDialog, '#project-delete', 'delete');
function stepRow(step = { text: '', done: false }) {
  const li = el('li', {});
  const n = stepList.children.length + 1;
  const check = el('input', { type: 'checkbox', 'aria-label': `Step ${n} done` });
  check.checked = !!step.done;
  const text = el('input', { type: 'text', 'aria-label': `Step ${n}`, value: step.text });
  const rm = el('button', { type: 'button', 'aria-label': `Remove step ${n}`, text: '×', onclick: () => li.remove() });
  li.append(check, text, rm);
  return li;
}
$('#pr-add-step').addEventListener('click', () => { const li = stepRow(); stepList.append(li); li.querySelector('input[type=text]').focus(); });
async function editProject(record) {
  const d = record?.data || {};
  const f = prForm.elements;
  $('#project-dialog-title').textContent = record ? 'Plan' : 'New plan';
  f.title.value = d.title || '';
  f.status.value = d.status || 'idea';
  fillSelect(f.area, AREAS, d.area || 'house');
  f.budget.value = d.budget ?? '';
  f.target.value = d.target || '';
  f.parts.value = (d.parts || []).join('\n');
  f.notes.value = d.notes || '';
  stepList.replaceChildren();
  for (const s of d.steps || []) stepList.append(stepRow(s));
  $('#project-delete').hidden = !record;
  const result = await openSheet(prDialog);
  if (result === 'delete') return removeWithUndo(record, d.title);
  if (result !== 'save') return;
  const steps = [...stepList.children].map((li) => ({ text: li.querySelector('input[type=text]').value.trim(), done: li.querySelector('input[type=checkbox]').checked })).filter((s) => s.text);
  const data = clean({ title: f.title.value.trim(), status: f.status.value, area: f.area.value, target: f.target.value, parts: lines(f.parts.value), notes: f.notes.value.trim(), steps });
  if (f.budget.value !== '') data.budget = Math.max(0, Number(f.budget.value));
  await save('project', record, data);
  load();
}
$('#add-project').addEventListener('click', () => editProject(null));

/* ---------- LOG ---------- */
function renderLog() {
  const list = [...db.deed].sort((a, b) => b.data.date.localeCompare(a.data.date) || b.updated?.localeCompare?.(a.updated || '') || 0);
  const y = String(today().getFullYear());
  const yearCost = list.filter((r) => r.data.date.startsWith(y)).reduce((a, r) => a + (r.data.cost || 0), 0);
  const yearCount = list.filter((r) => r.data.date.startsWith(y)).length;
  $('#log-kicker').textContent = `${y}: ${yearCount} done · ${money(yearCost)} spent`;
  const box = $('#deeds');
  if (!list.length) { box.replaceChildren(el('p', { class: 'empty', text: 'Nothing logged. Hit Done on a job and it lands here.' })); return; }
  const groups = new Map();
  for (const r of list) {
    const k = r.data.date.slice(0, 7);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(r);
  }
  box.replaceChildren(...[...groups].map(([k, rs]) => {
    const [yy, mm] = k.split('-').map(Number);
    const cost = rs.reduce((a, r) => a + (r.data.cost || 0), 0);
    return el('section', {}, el('h2', { class: 'log-month' }, el('span', { text: `${MONTHS[mm - 1]} ${yy}` }), el('span', { text: cost ? money(cost) : '' })),
      rs.map((r) => {
        const d = r.data;
        const dt = parse(d.date);
        return el('button', { type: 'button', class: 'deed', onclick: () => editDeed(r) },
          el('span', { class: 'deed-day', text: dt ? String(dt.getDate()) : '?' }),
          el('span', {}, el('span', { class: 'deed-title', text: d.title }), el('span', { class: 'job-meta', text: [d.who || 'me', areaName(d.area), d.notes].filter(Boolean).join(' · ') }), r.pending ? el('span', { class: 'pending', text: 'not synced yet' }) : ''),
          el('span', { class: 'deed-cost', text: d.cost ? money(d.cost) : '' }));
      }));
  }));
}

const deedDialog = $('#deed-dialog');
const deedForm = $('#deed-form');
wireClose(deedDialog, '#deed-delete', 'delete');
async function editDeed(record) {
  const d = record?.data || {};
  const f = deedForm.elements;
  $('#deed-dialog-title').textContent = record ? 'Log entry' : 'New log entry';
  f.title.value = d.title || '';
  f.date.value = d.date || fmt(today());
  fillSelect(f.area, AREAS, d.area || 'house');
  f.who.value = d.who || '';
  f.cost.value = d.cost ?? '';
  f.notes.value = d.notes || '';
  $('#deed-delete').hidden = !record;
  const result = await openSheet(deedDialog);
  if (result === 'delete') return removeWithUndo(record, d.title);
  if (result !== 'save') return;
  const data = clean({ ...d, title: f.title.value.trim(), date: f.date.value, area: f.area.value, who: f.who.value.trim(), notes: f.notes.value.trim() });
  delete data.cost;
  if (f.cost.value !== '') data.cost = Math.max(0, Number(f.cost.value));
  await save('deed', record, data);
  load();
}
$('#add-deed').addEventListener('click', () => editDeed(null));

/* ---------- platform events ---------- */
runtime();
function runtime() {
  handroll.on('change', load);
  handroll.on('update-ready', () => { $('#update').hidden = false; });
  $('#reload').addEventListener('click', () => handroll.applyUpdate());
  handroll.on('write-failed', (error) => { toast(`Not saved: ${error.message}`); load(); });
}

const start = (location.hash || '').slice(1);
show(['home', 'year', 'dirt', 'stuff', 'plans', 'log'].includes(start) ? start : 'home');
load();
