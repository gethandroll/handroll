import { handroll } from '/_handroll/client.js';
import { toast } from '/_handroll/ui.js';

const CATEGORY_ART = {
  'Live Music': 'img/music.svg',
  'Festival & Market': 'img/festival.svg',
  'Food & Drink': 'img/food.svg',
  'Art & Culture': 'img/art.svg',
  'Shop & Local': 'img/shop.svg',
  'Outdoors & Family': 'img/outdoors.svg',
};

const state = {
  records: [],
  city: 'All',
  category: 'All',
  savedOnly: false,
  activeRecord: null,
  activeTileEl: null,
};

const els = {
  gallery: document.querySelector('#gallery'),
  empty: document.querySelector('#empty'),
  count: document.querySelector('#count-label'),
  syncedFor: document.querySelector('#synced-for'),
  cityOptions: document.querySelector('#city-options'),
  cityPills: document.querySelector('#city-pills'),
  catPills: document.querySelector('#category-pills'),
  search: document.querySelector('#search'),
  updateBanner: document.querySelector('#update-banner'),
  reloadBtn: document.querySelector('#reload-btn'),
  addBtn: document.querySelector('#add-btn'),
  addDialog: document.querySelector('#add-dialog'),
  addForm: document.querySelector('#add-form'),
  notifyBtn: document.querySelector('#notify-btn'),
  detailBackdrop: document.querySelector('#detail-backdrop'),
  detailCard: document.querySelector('#detail-card'),
  detailImg: document.querySelector('#detail-img'),
  detailClose: document.querySelector('#detail-close'),
  detailCity: document.querySelector('#detail-city'),
  detailCategory: document.querySelector('#detail-category'),
  detailPrice: document.querySelector('#detail-price'),
  detailTitle: document.querySelector('#detail-title'),
  detailDate: document.querySelector('#detail-date'),
  detailLocation: document.querySelector('#detail-location'),
  detailDesc: document.querySelector('#detail-desc'),
  detailTags: document.querySelector('#detail-tags'),
  btnGcal: document.querySelector('#btn-gcal'),
  btnIcs: document.querySelector('#btn-ics'),
  btnShare: document.querySelector('#btn-share'),
  btnSave: document.querySelector('#btn-save'),
  btnVisit: document.querySelector('#btn-visit'),
};

function fallbackArt(category) {
  return CATEGORY_ART[category] || 'img/festival.svg';
}

function attachSafeImage(imgEl, url, category, alt) {
  const fallback = fallbackArt(category);
  imgEl.alt = alt || '';
  imgEl.src = url || fallback;
  imgEl.onerror = () => {
    if (imgEl.dataset.fbApplied) return;
    imgEl.dataset.fbApplied = '1';
    imgEl.src = fallback;
  };
}

// The cities the picks name, the one with the most picks first and a tie by name, so a city gets its filter as soon
// as one pick names it.
function citiesOf(records) {
  const counts = new Map();
  for (const { data } of records) if (data.city) counts.set(data.city, (counts.get(data.city) || 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([city]) => city);
}

// The page is in English, so its list of cities is joined in English too, as "A, B, & C".
const cityList = new Intl.ListFormat('en', { style: 'short', type: 'conjunction' });

// The footer and the add form's suggestions name every city the picks hold.
function renderCities(cities) {
  els.syncedFor.hidden = !cities.length;
  els.syncedFor.textContent = cities.length ? `Synced for ${cityList.format(cities.map((c) => c.split(',')[0]))}` : '';
  els.cityOptions.replaceChildren(
    ...cities.map((city) => {
      const option = document.createElement('option');
      option.value = city;
      return option;
    })
  );
}

function getAllCategories(records) {
  const cats = new Set(records.map((r) => r.data.category).filter(Boolean));
  return ['All', ...Array.from(cats).sort()];
}

function renderFilterPills() {
  const cities = ['All', ...citiesOf(state.records)];
  const cityBtns = cities.map((c) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pill';
    btn.textContent = c === 'All' ? 'All Trips & Home' : c.split(',')[0];
    btn.setAttribute('aria-pressed', String(state.city === c && !state.savedOnly));
    btn.addEventListener('click', () => {
      state.city = c;
      state.savedOnly = false;
      renderFilterPills();
      renderGallery();
    });
    return btn;
  });

  const savedBtn = document.createElement('button');
  savedBtn.type = 'button';
  savedBtn.className = 'pill pill-accent';
  savedBtn.textContent = 'Saved';
  savedBtn.setAttribute('aria-pressed', String(state.savedOnly));
  savedBtn.addEventListener('click', () => {
    state.savedOnly = !state.savedOnly;
    renderFilterPills();
    renderGallery();
  });
  els.cityPills.replaceChildren(...cityBtns, savedBtn);

  const categories = getAllCategories(state.records);
  els.catPills.replaceChildren(
    ...categories.map((cat) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'pill';
      btn.textContent = cat;
      btn.setAttribute('aria-pressed', String(state.category === cat));
      btn.addEventListener('click', () => {
        state.category = cat;
        renderFilterPills();
        renderGallery();
      });
      return btn;
    })
  );
}

function filteredRecords() {
  return state.records
    .filter((r) => {
      const d = r.data;
      if (d.status === 'archived') return false;
      if (state.savedOnly && !d.saved) return false;
      if (!state.savedOnly && state.city !== 'All' && d.city !== state.city) return false;
      if (state.category !== 'All' && d.category !== state.category) return false;
      return true;
    })
    .sort((a, b) => (a.data.start_iso || '9999').localeCompare(b.data.start_iso || '9999'));
}

function renderGallery() {
  const items = filteredRecords();
  els.count.textContent = `${items.length} ${items.length === 1 ? 'pick' : 'picks'}`;
  if (!items.length) {
    // With no picks at all, #empty says what Scout is for and the gallery stays bare.
    if (!els.empty.hidden) {
      els.gallery.replaceChildren();
      return;
    }
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.textContent = 'No picks match this filter yet.';
    els.gallery.replaceChildren(empty);
    return;
  }

  const cards = items.map((record, idx) => {
    const d = record.data;
    const isHero = idx === 0 && !els.search.value.trim() && items.length > 2;
    const card = document.createElement('button');
    card.type = 'button';
    card.className = isHero ? 'tile tile-hero' : 'tile';

    const media = document.createElement('div');
    media.className = 'tile-media';
    const img = document.createElement('img');
    img.className = 'tile-img';
    img.loading = isHero ? 'eager' : 'lazy';
    attachSafeImage(img, d.image_url, d.category, d.image_alt || d.title);
    media.append(img);

    const city = (d.city || '').split(',')[0];
    const badge = document.createElement('span');
    badge.className = 'tile-badge';
    badge.textContent = isHero ? ['UP NEXT', city].filter(Boolean).join(' · ') : city;
    if (badge.textContent) media.append(badge);

    if (d.saved) {
      const dot = document.createElement('span');
      dot.className = 'tile-save-dot';
      dot.textContent = '★';
      // An icon with a name: the star reads as "Saved", and the stub's name is the rest of what it shows.
      dot.setAttribute('role', 'img');
      dot.setAttribute('aria-label', 'Saved');
      media.append(dot);
    }

    const body = document.createElement('div');
    body.className = 'tile-body';
    const kicker = document.createElement('div');
    kicker.className = 'tile-kicker';
    kicker.textContent = d.category;
    const title = document.createElement('h2');
    title.className = 'tile-title';
    title.textContent = d.title;

    const meta = document.createElement('div');
    meta.className = 'tile-meta';
    const dateLine = document.createElement('span');
    dateLine.textContent = d.date_display;
    const locLine = document.createElement('span');
    locLine.textContent = d.neighborhood ? `${d.neighborhood}${d.price ? ` · ${d.price}` : ''}` : (d.price || '');
    meta.append(dateLine);
    if (locLine.textContent) meta.append(locLine);

    body.append(kicker, title, meta);
    card.append(media, body);
    card.addEventListener('click', () => openDetail(record, card));
    return card;
  });

  els.gallery.replaceChildren(...cards);
}

function toGoogleCalDate(iso) {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function defaultCalRange(record) {
  const d = record.data;
  const start = toGoogleCalDate(d.start_iso);
  if (start) {
    const end = toGoogleCalDate(d.end_iso) || toGoogleCalDate(new Date(new Date(d.start_iso).getTime() + 7200000).toISOString());
    return { start, end };
  }
  const tomorrow = new Date(Date.now() + 86400000);
  tomorrow.setHours(11, 0, 0, 0);
  const end = new Date(tomorrow.getTime() + 7200000);
  return {
    start: tomorrow.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z'),
    end: end.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z'),
  };
}

function buildGoogleCalendarUrl(record) {
  const d = record.data;
  const { start, end } = defaultCalRange(record);
  const details = [d.description, d.url ? `More info: ${d.url}` : ''].filter(Boolean).join('\n\n');
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: d.title,
    dates: `${start}/${end}`,
    location: d.location,
    details,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

function escapeIcs(text) {
  return String(text || '').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;');
}

function downloadIcs(record) {
  const d = record.data;
  const { start, end } = defaultCalRange(record);
  const details = [d.description, d.url ? `Link: ${d.url}` : ''].filter(Boolean).join('\n\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Scout//Handroll//EN',
    'BEGIN:VEVENT',
    `UID:${record.id}@${location.hostname}`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${escapeIcs(d.title)}`,
    `LOCATION:${escapeIcs(d.location)}`,
    `DESCRIPTION:${escapeIcs(details)}`,
    d.url ? `URL:${d.url}` : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ].filter(Boolean);
  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(d.title || 'event').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.ics`;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  toast('Calendar file downloaded');
}

function populateDetail(record) {
  const d = record.data;
  state.activeRecord = record;
  delete els.detailImg.dataset.fbApplied;
  attachSafeImage(els.detailImg, d.image_url, d.category, d.image_alt || d.title);
  els.detailCity.textContent = [d.city, d.neighborhood].filter(Boolean).join(' · ');
  els.detailCity.hidden = !els.detailCity.textContent;
  els.detailCategory.textContent = d.category;
  els.detailPrice.hidden = !d.price;
  els.detailPrice.textContent = d.price || '';
  els.detailTitle.textContent = d.title;
  els.detailDate.textContent = d.date_display;
  els.detailLocation.textContent = d.location;
  els.detailDesc.textContent = d.description;

  const tags = Array.isArray(d.tags) ? d.tags : [];
  els.detailTags.hidden = !tags.length;
  els.detailTags.replaceChildren(
    ...tags.map((t) => {
      const span = document.createElement('span');
      span.className = 'tag-chip';
      span.textContent = `#${t}`;
      return span;
    })
  );

  els.btnGcal.href = buildGoogleCalendarUrl(record);
  els.btnSave.textContent = d.saved ? '★ Saved' : '☆ Save Pick';
  els.btnSave.classList.toggle('btn-primary', Boolean(d.saved));
  els.btnVisit.hidden = !d.url;
  if (d.url) els.btnVisit.href = d.url;
}

function openDetail(record, tileEl) {
  state.activeTileEl = tileEl || null;
  populateDetail(record);
  els.detailBackdrop.hidden = false;
  document.body.style.overflow = 'hidden';

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!reduced && tileEl && els.detailCard.animate) {
    const first = tileEl.getBoundingClientRect();
    const last = els.detailCard.getBoundingClientRect();
    const dx = first.left + first.width / 2 - (last.left + last.width / 2);
    const dy = first.top + first.height / 2 - (last.top + last.height / 2);
    const sx = Math.max(0.25, first.width / last.width);
    const sy = Math.max(0.25, first.height / last.height);
    els.detailBackdrop.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 220, easing: 'ease-out' });
    els.detailCard.animate(
      [
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0.75 },
        { transform: 'translate(0, 0) scale(1, 1)', opacity: 1 },
      ],
      { duration: 300, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' }
    );
  }
  els.detailClose.focus();
}

function closeDetail() {
  if (els.detailBackdrop.hidden) return;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const tileEl = state.activeTileEl;
  const finish = () => {
    els.detailBackdrop.hidden = true;
    document.body.style.overflow = '';
    if (tileEl) tileEl.focus();
    state.activeRecord = null;
    state.activeTileEl = null;
  };
  if (!reduced && tileEl && els.detailCard.animate) {
    const first = tileEl.getBoundingClientRect();
    const last = els.detailCard.getBoundingClientRect();
    const dx = first.left + first.width / 2 - (last.left + last.width / 2);
    const dy = first.top + first.height / 2 - (last.top + last.height / 2);
    const sx = Math.max(0.25, first.width / last.width);
    const sy = Math.max(0.25, first.height / last.height);
    els.detailBackdrop.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 180, easing: 'ease-in' });
    const anim = els.detailCard.animate(
      [
        { transform: 'translate(0, 0) scale(1, 1)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(${sx}, ${sy})`, opacity: 0 },
      ],
      { duration: 200, easing: 'cubic-bezier(0.4, 0, 1, 1)' }
    );
    anim.onfinish = finish;
  } else {
    finish();
  }
}

async function toggleSaveActive() {
  const record = state.activeRecord;
  if (!record) return;
  const nextSaved = !record.data.saved;
  const nextData = { ...record.data, saved: nextSaved };
  try {
    const { record: updated } = await handroll.records.update(record.id, nextData, record.version);
    populateDetail(updated);
    await load();
    toast(nextSaved ? 'Saved to your picks' : 'Removed from saved');
  } catch (err) {
    if (err.status === 409) {
      toast('Updated elsewhere — refreshing');
      await load();
    } else {
      toast(`Could not save: ${err.message}`);
    }
  }
}

async function shareActive() {
  const record = state.activeRecord;
  if (!record) return;
  const d = record.data;
  const shareText = `${d.title} — ${d.date_display} at ${d.location}`;
  const shareData = { title: d.title, text: shareText, url: d.url || location.href };
  if (navigator.share) {
    try {
      await navigator.share(shareData);
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  try {
    await navigator.clipboard.writeText(`${shareText}${d.url ? `\n${d.url}` : ''}`);
    toast('Copied details to clipboard');
  } catch {
    toast('Ready to share: ' + (d.url || d.title));
  }
}

async function load() {
  const text = els.search.value.trim();
  const { records } = text
    ? await handroll.records.search(text, { kind: 'pick', limit: 100 })
    : await handroll.records.list({ kind: 'pick', limit: 100 });
  state.records = records;
  // A search finds some of the picks, so it leaves the cities and the note for an empty Scout as they were.
  if (!text) {
    renderCities(citiesOf(records));
    els.empty.hidden = records.length > 0;
  }
  renderFilterPills();
  renderGallery();
}

els.detailClose.addEventListener('click', closeDetail);
els.detailBackdrop.addEventListener('click', (e) => {
  if (e.target === els.detailBackdrop) closeDetail();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !els.detailBackdrop.hidden) closeDetail();
});
els.btnIcs.addEventListener('click', () => { if (state.activeRecord) downloadIcs(state.activeRecord); });
els.btnShare.addEventListener('click', shareActive);
els.btnSave.addEventListener('click', toggleSaveActive);

let searchTimer = null;
els.search.addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(load, 140);
});

els.addBtn.addEventListener('click', async () => {
  const { returnValue } = await els.addDialog.api.open();
  if (returnValue !== 'save') return;
  const f = els.addForm.elements;
  const cat = f.category.value;
  await handroll.records.create('pick', {
    title: f.title.value.trim(),
    category: cat,
    city: f.city.value.trim(),
    neighborhood: f.neighborhood.value.trim(),
    date_display: f.date_display.value.trim(),
    location: f.location.value.trim(),
    description: f.description.value.trim(),
    url: f.url.value.trim(),
    image_url: fallbackArt(cat),
    // A pick comes in without a star, however it comes in: the star marks the ones you mean to go to.
    saved: false,
    status: 'active',
  });
  els.addForm.reset();
  toast('Added to Scout');
  load();
});

let pushState = 'unsupported';
function renderPush() {
  els.notifyBtn.hidden = pushState === 'unsupported';
  els.notifyBtn.disabled = pushState === 'blocked';
  els.notifyBtn.textContent = pushState === 'on' ? 'Alerts On' : pushState === 'blocked' ? 'Alerts Blocked' : 'Enable Alerts';
}
els.notifyBtn.addEventListener('click', async () => {
  try {
    pushState = await (pushState === 'on' ? handroll.push.disable() : handroll.push.enable());
    renderPush();
  } catch (err) {
    toast(err.message || 'Could not update notifications');
  }
});
handroll.push.status().then((s) => { pushState = s; renderPush(); });

handroll.on('change', load);
handroll.on('update-ready', () => { els.updateBanner.hidden = false; });
els.reloadBtn.addEventListener('click', () => handroll.applyUpdate());
handroll.on('write-failed', (err) => toast(`Not saved: ${err.message}`));
handroll.on('auth-required', () => toast('Sign in again to sync changes.', { action: { label: 'Sign in', onAction: () => location.assign('/install') } }));
handroll.on('shared', async ({ title, text, url }) => {
  if (!url && !title && !text) return;
  // A share names no city, so it goes under the city with the most picks. With none to read, it goes under no city
  // rather than being lost.
  const { records } = await handroll.records.list({ kind: 'pick', limit: 100 }).catch(() => ({ records: [] }));
  await handroll.records.create('pick', {
    title: title || url || 'Shared Spot',
    category: 'Shop & Local',
    city: citiesOf(records)[0] || '',
    date_display: 'Check details',
    location: 'Shared link',
    description: text || url || 'Shared from your device.',
    url: url || '',
    image_url: 'img/shop.svg',
    saved: false,
    status: 'active',
  });
  toast('Added shared spot to Scout');
  load();
});

// Keep add-pick dialog above the mobile virtual keyboard.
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

load();
