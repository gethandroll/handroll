import { handroll } from '/_handroll/client.js';
import { Unreadable, exported, lacking, makeZip, packs, readDayOne, takenOn, unzip } from '/dayone.js';
import { figures } from '/digits.js';
import { $, button, count, h, fitted, paint, shelf, toast } from '/page.js';
import { addDays, comesBack, dateOf, dayAt, dayFrom, daysIn, echoes, find, isDay, marked, monthOf, otherYears, questionFor, weekdayOf, words, writingDay, yearOf } from '/rules.js';
import { ask } from '/server.js';
import { createStore } from '/store.js';

const LOCALE = navigator.language?.startsWith('en') ? navigator.language : 'en-GB';
const full = (day) => words(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }, LOCALE);
const short = (day) => words(day, { day: 'numeric', month: 'long', year: 'numeric' }, LOCALE);
const weekday = (day) => words(day, { weekday: 'long' }, LOCALE);
const monthName = (m, month = 'long') => words(dayFrom(2024, m, 1), { month }, LOCALE);
/** Every year has a colour of its own, the same wherever it is shown. */
const hue = (year) => `hue${year % 6}`;

// ---- the journal ----

const storage = (() => {
  try {
    return localStorage;
  } catch {
    return null;
  }
})();
const waiting = new Map(); // by id, a photo not yet at Handroll, where the browser has no shelf
const store = createStore({
  ask: async (...request) => {
    const res = await ask(...request);
    $('auth').hidden = res.status !== 401;
    return res;
  },
  storage,
  shelf: { get: () => shelf.get('book'), set: (book) => shelf.set('book', book) },
  photos: {
    get: async (id) => waiting.get(id) ?? (await shelf.get(`photo:${id}`)),
    drop: async (id) => {
      waiting.delete(id);
      await shelf.drop(`photo:${id}`);
      // Shown once by its own address, it is kept for when there is no signal.
      if (urls.has(id)) fetch(handroll.files.url(id)).then((res) => res.blob()).catch(() => {});
    },
  },
  locks: navigator.locks,
  changed: () => render(),
  told: (what, day) =>
    toast(
      {
        both: `${short(day)} was changed on another device too. What you wrote here is kept as a line of its own.`,
        stays: `What you took out of ${short(day)} was changed on another device, so it is still there.`,
        photo: `Handroll did not take the photo of ${short(day)}. The words are safe.`,
      }[what],
    ),
});
addEventListener('storage', (e) => store.heard(e.key, e.newValue === null));
const written = (day) => {
  const { text, photos } = store.whole(day);
  return !!text || photos.length > 0;
};

// ---- where we are ----

let view = 'day';
let shown = writingDay(Date.now(), written);
/** The page stays on "today" as the days go by, until another day is opened. */
let following = true;
let more = 0; // questions asked for
let typedAt = 0; // 0 once the line is left
let lastTyped = 0;
let pause;
const line = $('line');
const today = () => dayAt(Date.now());
const editing = () => document.activeElement === line;
let undoable = null; // the place of a photo just taken off: it cannot go back once Handroll has forgotten it
/** The moments in which a photo can be had back: nothing of its day is sent, and it goes after. */
function undoing(place) {
  undoable = place;
  setTimeout(() => {
    if (undoable === place) undoable = null;
    store.send();
  }, 11_000);
}
store.hold((place) => {
  if (place === undoable) return true;
  const { place: here, photo } = store.day(shown);
  return place === here && view === 'day' && editing() && (Date.now() - typedAt < 1000 || (!line.value.trim() && !photo));
});

/** Opens a screen, or a day. `write` puts the cursor in the line, inside the tap that asked, or an iPhone shows no keyboard. */
function go(to, { write = false, replace = false } = {}) {
  leave();
  const day = isDay(to) ? to : null;
  view = day || to === 'day' ? 'day' : to;
  following = view !== 'day' ? following : !day || day === today();
  if (view === 'day') {
    const next = day ?? (following && shown === today() ? shown : writingDay(Date.now(), written));
    if (next !== shown) more = 0;
    shown = next;
  }
  if (view === 'days') [year, month] = [yearOf(shown), monthOf(shown)];
  const address = view !== 'day' ? `#${view}` : following ? '#' : `#${shown}`;
  if (location.hash !== (address === '#' ? '' : address)) history[replace ? 'replaceState' : 'pushState'](null, '', `/${address === '#' ? '' : address}`);
  draw(); // at once: a field still hidden takes no cursor
  scrollTo(0, 0);
  if (write) line.focus({ preventScroll: true });
  else if (view === 'find') $('query').focus({ preventScroll: true });
}
const fromAddress = () => {
  const to = location.hash.slice(1);
  return isDay(to) || ['days', 'find', 'more'].includes(to) ? to : 'day';
};
addEventListener('popstate', () => ($('box').close(), go(fromAddress(), { replace: true })));

/** The moment a day is left: what is typed goes out now. */
function leave() {
  clearTimeout(pause);
  typedAt = 0;
  if (view !== 'day') return;
  if (editing()) line.blur();
  else store.send();
}
const put = (day, patch) => {
  store.write(day, patch);
  store.send();
  render();
};

// ---- the line ----

line.addEventListener('input', () => {
  typedAt = lastTyped = Date.now();
  const blank = !store.day(shown).text;
  store.write(shown, { text: line.value });
  if (blank !== !line.value) render(); // the buttons are others for a blank line
  fit();
  state();
  clearTimeout(pause);
  pause = setTimeout(() => store.send(), 1500);
});
line.addEventListener('blur', () => {
  typedAt = 0;
  clearTimeout(pause);
  const [day, before] = [shown, store.day(shown).record?.data.text];
  if (before?.trim() && !line.value.trim()) toast(`The line of ${short(day)} is cleared.`, 'Undo', () => put(day, { text: before }));
  store.send();
  render();
});
line.addEventListener('focus', () => render());
$('finish').onclick = () => {
  leave();
  $('date').focus({ preventScroll: true });
  scrollTo({ top: 0 });
};
// The press would take the cursor out of the line first, and the page would move under the finger.
document.querySelector('.tools').onmousedown = (e) => e.preventDefault();
$('ask').onclick = () => {
  const { text, record } = store.day(shown);
  // A line just emptied can be had back for as long as the day is open.
  if (!text.trim() && record?.data.text.trim()) store.write(shown, { text: record.data.text });
  else more++;
  render();
  line.focus({ preventScroll: true });
};
// The whole coloured page is the line: a tap anywhere on it begins to write.
$('page').addEventListener('click', (e) => e.target.closest('button, label, a, #pieces, #photo') || editing() || line.focus({ preventScroll: true }));

/** Large while it is a line, smaller as it grows, and always whole. */
function fit() {
  line.dataset.size = line.value.length < 70 ? 'l' : line.value.length < 200 ? 'm' : 's';
  line.style.height = 'auto';
  line.style.height = `${line.scrollHeight}px`;
}
addEventListener('resize', () => view === 'day' && fit());

let saidSaved = false;
function state() {
  const day = store.day(shown);
  const { trouble } = store;
  let says = '';
  if (trouble && trouble.place === day.place) says = `Kept on this device, not saved: ${trouble.message}`;
  else if (waiting.has(day.photo)) says = 'This device has no room to keep the photo. Stay here until it is saved.';
  else if (day.frail) says = 'This device has no room to keep it. Stay here until it is saved.';
  else if (day.unsent && (day.text.trim() || day.photo)) says = navigator.onLine ? (editing() ? '' : 'Kept on this device') : 'Kept on this device. It is sent while Hindsight is open and there is a signal.';
  else if (!day.unsent && store.unsent() && navigator.onLine) says = `${count(store.unsent(), 'other change is', 'other changes are')} kept on this device only`;
  else if (day.record && !day.unsent && saidSaved) says = 'Saved';
  saidSaved ||= day.unsent;
  if ($('state').textContent !== says) $('state').textContent = says;
}

// ---- photos ----

const urls = new Map(); // by id, the photos chosen here, shown before they are sent
const picture = (id, attributes = {}) =>
  h('img', {
    src: urls.get(id) ?? handroll.files.url(id),
    alt: '',
    loading: 'lazy',
    ...attributes,
    onerror: (e) => e.target.replaceWith(h('span', { class: 'lost' }, navigator.onLine ? 'This photo did not load.' : 'This photo shows when there is a signal.')),
  });

/** Puts a photo on a day. It stays on the device until a record at Handroll holds it, so one just taken is not lost. */
async function setPhoto(day, file) {
  let photo;
  try {
    photo = await fitted(file);
  } catch {
    return toast('This device cannot read that file as a picture. Choose a JPEG or PNG.');
  }
  const id = crypto.randomUUID();
  urls.set(id, URL.createObjectURL(photo));
  waiting.set(id, photo);
  // A shelf that is full, broken or hangs: the photo is sent from memory, and the page says that it is not kept.
  const shelved = shelf.set(`photo:${id}`, photo).then(
    () => waiting.delete(id) && render(),
    () => {},
  );
  await Promise.race([shelved, new Promise((r) => setTimeout(r, 2000))]);
  const { place, photo: before } = store.day(day);
  store.write(day, { photo: id });
  if (before) {
    undoing(place);
    toast('The photo is replaced.', 'Undo', () => put(day, { photo: before }));
  }
  store.send();
  render();
}
/** The photos chosen before the page was closed. One that no line names any more goes. */
async function oldPhotos() {
  const wanted = store.waiting();
  for (const name of await shelf.names().catch(() => [])) {
    const id = String(name).startsWith('photo:') && name.slice(6);
    if (!id || urls.has(id)) continue;
    const photo = wanted.has(id) && (await shelf.get(name).catch(() => null));
    if (photo) urls.set(id, URL.createObjectURL(photo));
    else if (!wanted.has(id)) await shelf.drop(name).catch(() => {});
  }
}
const chosen = (input, does) =>
  input.addEventListener('change', () => {
    const [file] = input.files;
    input.value = '';
    if (file) does(file);
  });
chosen($('photo-file'), (file) => setPhoto(shown, file));

/** An old photo finds its own day. */
async function oldPhoto(file) {
  const day = await takenOn(file).catch(() => null);
  const place = (d) => {
    go(d, { write: true });
    setPhoto(d, file);
  };
  const open = (d) => {
    if (!store.day(d).photo) return place(d);
    box(
      `${short(d)} has a photo already`,
      picture(store.day(d).photo),
      h('p', {}, 'A day holds one photo of its own. Which one stays?'),
      h('div', { class: 'row' }, button('Use the new one', () => ($('box').close(), place(d))), button('Keep this one', () => ($('box').close(), go(d)))),
    );
  };
  if (day) {
    if (!store.day(day).photo) toast(`Taken on ${short(day)}. What was it?`);
    return open(day);
  }
  const input = h('input', { type: 'date', id: 'taken', required: true, max: today() });
  box(
    'When was this taken?',
    h('p', {}, 'The photo does not say. A guess is fine.'),
    h(
      'form',
      {
        onsubmit: (e) => {
          e.preventDefault();
          $('box').close();
          open(input.value);
        },
      },
      h('label', { for: 'taken' }, 'Date'),
      input,
      h('div', { class: 'row' }, h('button', { type: 'submit' }, 'Put it there'), button('Cancel', () => $('box').close())),
    ),
  );
}
for (const input of document.querySelectorAll('.old-photo')) chosen(input, oldPhoto);

// ---- drawing ----

const views = { day: drawDay, days: drawDays, find: drawFind, more: drawMore };
let drawing = false;
function render() {
  if (drawing) return;
  drawing = true;
  queueMicrotask(() => {
    drawing = false;
    draw();
  });
}
function draw() {
  for (const name of Object.keys(views)) $(name).hidden = name !== view;
  for (const b of document.querySelectorAll('nav button')) {
    if (b.dataset.view === (view === 'day' && !following ? '' : view)) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  document.documentElement.dataset.view = view;
  $('failed').hidden = !store.failure;
  views[view]();
}

const agoYears = (n) => (n === 1 ? 'A year ago' : `${n} years ago`);
/** How a day is spoken of from today. */
function relative(day) {
  const n = Math.round((Date.parse(day) - Date.parse(today())) / 86_400_000);
  return n === 0 ? 'Today' : n === -1 ? 'Yesterday' : n === 1 ? 'Tomorrow' : null;
}

const began = Date.now();
setTimeout(() => render(), 750);
function drawDay() {
  const now = today();
  if (following && shown > now && !written(shown)) shown = now; // flown west over the date line
  const it = store.day(shown);
  $('page').className = hue(yearOf(shown));
  paint($('figures'), shown, () => [figures(dateOf(shown))]);
  paint($('date'), [shown, now], () => [h('b', {}, relative(shown) ?? weekday(shown)), relative(shown) && h('span', {}, weekday(shown)), h('span', {}, words(shown, { month: 'long', year: 'numeric' }, LOCALE))]);
  $('date').setAttribute('aria-label', [relative(shown), full(shown)].filter(Boolean).join(', '));
  $('after').disabled = shown >= now && !written(addDays(shown, 1));

  // Between midnight and four, and when midnight passes with the page open, the day does not move by itself.
  const late = following && shown < now;
  const waits = it.waits && Date.now() - began > 700; // most answers come sooner
  $('notice').hidden = !late && !waits;
  if (waits) {
    $('notice').firstElementChild.textContent = 'Words of this day are kept here and not sent yet. They show once it is known who is signed in. You can write on.';
    $('notice').lastElementChild.textContent = 'They are mine, show them';
    $('notice').lastElementChild.onclick = () => store.claim();
  } else if (late) {
    $('notice').firstElementChild.textContent = `It is past midnight. This is still ${weekday(shown)}’s page.`;
    $('notice').lastElementChild.textContent = `Write for ${weekday(now)}`;
    $('notice').lastElementChild.onclick = () => go(now, { write: true });
  }

  if (line.value !== it.text) {
    const fromEnd = line.value.length - line.selectionEnd;
    line.value = it.text;
    if (editing()) line.selectionStart = line.selectionEnd = Math.max(0, it.text.length - fromEnd);
  }
  // A day that came from another journal shows that first, and the room to add to it after.
  const others = it.old.length > 0;
  $('page').classList.toggle('brought', others);
  line.placeholder = others ? 'Add a line of your own' : shown === now || late ? questionFor(shown, more) : 'What do you remember of this day?';
  line.setAttribute('aria-label', `Your line for ${full(shown)}`);
  fit();
  state();
  const emptied = !it.text.trim() && !!it.record?.data.text.trim();
  $('ask').textContent = emptied ? 'Bring the words back' : 'New question';
  $('ask').hidden = !emptied && (!!it.text || others || !(shown === now || late));
  $('finish').hidden = !editing() || !it.text;

  $('add-photo').querySelector('span').textContent = it.photo ? 'Change photo' : 'Photo';
  $('photo').hidden = !it.photo;
  paint($('photo'), [it.photo, urls.size], () => (it.photo ? [large(it.photo), button('Remove photo', removePhoto)] : []));
  const beside = [...it.twins, ...it.old];
  paint($('pieces'), [beside, urls.size], () => beside.map(piece));
  drawPast(now, it);
}
function removePhoto() {
  const { day, place, photo } = store.day(shown);
  undoing(place);
  put(day, { photo: null });
  toast('The photo is removed.', 'Undo', () => put(day, { photo }));
}

/** A photo on its day, cut to fit; a tap shows all of it. */
const large = (id) =>
  button(picture(id, { alt: 'The photo of this day', loading: 'eager' }), () => box('The photo', picture(id, { alt: 'The photo of this day' }), h('div', { class: 'row' }, button('Close', () => $('box').close()))), { class: 'large' });

const fromOf = (p) => (p.line ? 'Another line of this day' : `From ${p.source}`);
/** An entry brought in from another journal, as it is, on the day it belongs to. */
const piece = (p) =>
  h(
    'article',
    {},
    h('p', { class: 'from' }, `${fromOf(p)}${p.time ? `, ${p.time}` : ''}`),
    p.text && h('p', { class: 'text' }, p.text),
    p.photos.map(large),
    h(
      'div',
      { class: 'row' },
      button('Change', () => rewrite(p)),
      p.line && p.photos.length > 0 && p.text.trim() && button('Remove photo', () => (store.change(p, { photo: null }), toast('The photo is removed.'))),
      button('Take out', () => takeOut(p)),
    ),
  );
async function rewrite(p) {
  // What was typed and not saved, with the words it was begun from: they may have changed since.
  const unsaved = await store.note(p.place);
  if (unsaved === undefined) return toast('A change to this was begun here and not saved. It opens once Handroll answers.');
  const kept = unsaved ?? { from: p.text, text: p.text };
  const text = h('textarea', { id: 'old-text', rows: 8, 'aria-label': 'What it says', 'data-private': true });
  text.value = kept.text;
  text.oninput = () => store.note(p.place, { from: kept.from, text: text.value });
  const forget = () => {
    store.note(p.place, null);
    $('box').close();
  };
  box(
    `${fromOf(p)}, ${short(p.day)}`,
    text,
    h(
      'div',
      { class: 'row' },
      button(
        'Save the change',
        () => {
          if (!text.value.trim() && !p.photos.length) return toast('There is nothing left to save. Use “Take out” to remove the entry.');
          store.change(p, { text: text.value }, kept.from);
          forget();
        },
        { class: 'go' },
      ),
      button('Drop the change', forget),
    ),
  );
}
function takeOut(p) {
  box(
    'Take this entry out?',
    p.text && h('p', { class: 'text' }, p.text),
    h('p', {}, `This goes from ${short(p.day)}${p.photos.length ? ', with its photo' : ''}. ${p.line ? 'It cannot be had back.' : 'Bring the same file in again and it comes back as it is in the file, without what you changed here.'}`),
    h(
      'div',
      { class: 'row' },
      button('Take the entry out', () => {
        $('box').close();
        store.change(p, { out: true });
      }),
      button('Cancel', () => $('box').close()),
    ),
  );
}

// ---- the past ----

/** One day that comes back. A tap opens it. */
const card = (day, name, label, step) => {
  const { text, photos } = store.whole(day);
  const el = h(
    'a',
    { class: `card ${hue(yearOf(day))}`, href: `#${day}`, onclick: (e) => (e.preventDefault(), go(day)) },
    h('header', {}, name, h('p', {}, label)),
    text && h('p', { class: 'text' }, text),
    photos.length > 0 && h('div', { class: 'photos' }, picture(photos[0]), photos.length > 1 && h('span', {}, `${photos.length} photos`)),
  );
  el.style.setProperty('--step', Math.min(step, 5));
  return el;
};
function drawPast(now, it) {
  const days = store.days();
  const others = otherYears(shown, days);
  const near = shown === now || following ? echoes(shown, days).filter((e) => !others.includes(e.day)) : [];
  const asks = store.ready && !others.length && following;
  const lineIsThere = !!(it.text.trim() || it.photo || it.old.length);
  const say = (day) => {
    const { text, photos } = store.whole(day);
    return [day, text, photos];
  };
  const starting = days.length < 8 && !store.batches().length && following;
  $('empty').hidden = !store.ready || days.length > 0 || !!it.text;
  $('empty').textContent = 'Nothing is written yet. Say one thing about today, and it comes back in a week, in a month and every year.';
  paint($('past'), [urls.size, shown, now, following, others.map(say), near.map((e) => say(e.day)), asks, lineIsThere, days.length > 9, starting], () => {
    let step = 0;
    const year = (day) => {
      const n = yearOf(now) - yearOf(day);
      const exact = day.slice(5) === shown.slice(5);
      const when = [following && n > 0 ? agoYears(n) : null, exact ? weekday(day) : words(day, { weekday: 'long', day: 'numeric', month: 'long' }, LOCALE)].filter(Boolean).join(', ');
      return card(day, h('h2', { 'aria-label': String(yearOf(day)) }, figures(yearOf(day))), when, step++);
    };
    const out = [...others.map(year), ...near.map((e) => card(e.day, h('h2', {}, e.label), full(e.day), step++))];
    if (asks) {
      const last = shown.slice(5) === '02-29' ? addDays(shown, -366) : `${yearOf(shown) - 1}${shown.slice(4)}`;
      const el = h(
        'div',
        { class: `card blank ${hue(yearOf(last))}` },
        h('header', {}, h('h2', { 'aria-label': String(yearOf(last)) }, figures(yearOf(last))), h('p', {}, words(last, { weekday: 'long', day: 'numeric', month: 'long' }, LOCALE))),
        h('p', { class: 'text' }, 'Nothing is here yet. Do you remember any of that day, or have a photo of it?'),
        h('div', { class: 'row' }, button('Write what I remember', () => go(last, { write: true })), oldPhotoButton()),
      );
      el.style.setProperty('--step', Math.min(step++, 5));
      out.push(el);
    }
    const next = comesBack(shown, now);
    const years = next.some((d) => yearOf(d) !== yearOf(now));
    const dates = new Intl.ListFormat(LOCALE, { type: 'conjunction' }).format(next.map((d) => words(d, { day: 'numeric', month: 'long', ...(years && { year: 'numeric' }) }, LOCALE)));
    out.push(
      h(
        'div',
        { class: 'end' },
        h('p', {}, lineIsThere ? `This line comes back on ${dates}.` : days.length && (shown >= now || following) ? `Write a line now and it comes back on ${dates}.` : null),
        days.length > 9 && button('Open any day', anyDay),
        starting && button('Bring in a Day One journal', () => go('more')),
      ),
    );
    return out;
  });
}
const oldPhotoButton = () => {
  const input = h('input', { type: 'file', accept: 'image/*' });
  chosen(input, oldPhoto);
  return h('label', { class: 'button' }, h('span', {}, 'Use an old photo'), input);
};
function anyDay() {
  const days = store.days().filter((d) => d !== shown && d !== today());
  if (days.length) go(days[Math.floor(Math.random() * days.length)]);
}

// ---- the days ----

let year = yearOf(shown);
let month = monthOf(shown);
const FIRST_WEEKDAY = (() => {
  try {
    const l = new Intl.Locale(LOCALE);
    return (l.getWeekInfo?.() ?? l.weekInfo).firstDay % 7;
  } catch {
    return /-(US|CA|AU|IN|PH|ZA|JM)\b/.test(LOCALE) ? 0 : 1;
  }
})();
const lead = (y, m) => (weekdayOf(dayFrom(y, m, 1)) - FIRST_WEEKDAY + 7) % 7;
function step(n) {
  const at = year * 12 + month - 1 + n;
  [year, month] = [Math.floor(at / 12), (at % 12) + 1];
  render();
}
$('month-before').onclick = () => step(-1);
$('month-after').onclick = () => step(1);

function drawDays() {
  const now = today();
  const days = store.days();
  const has = new Set(days);
  $('days').className = `view ${hue(year)}`;
  const first = Math.min(days.length ? yearOf(days[0]) : yearOf(now), yearOf(now)) - 1;
  const last = Math.max(yearOf(now), days.length ? yearOf(days.at(-1)) : 0);
  let years = Array.from({ length: last - first + 1 }, (_, i) => last - i);
  if (years.length > 40) years = [...new Set([yearOf(now), yearOf(now) - 1, ...days.map(yearOf)])].sort((a, b) => b - a);
  if (!years.includes(year)) years.push(year);
  paint($('years'), [years, year], () =>
    years.map((y) => button(String(y), () => ((year = y), y === yearOf(now) && month > monthOf(now) && (month = monthOf(now)), render()), { class: hue(y), 'aria-pressed': String(y === year) })),
  );
  if ($('years').dataset.at !== String(year)) {
    $('years').dataset.at = year;
    const chip = $('years').querySelector('[aria-pressed="true"]');
    $('years').scrollLeft = chip.offsetLeft - ($('years').clientWidth - chip.offsetWidth) / 2;
  }
  const here = days.filter((d) => yearOf(d) === year);
  $('written').hidden = !here.length;
  $('written').textContent = `${count(here.length, 'day')} written in ${year}`;
  $('blank-year').hidden = here.length > 0;
  $('blank-year').textContent = `Nothing from ${year} yet. Open a day to add what you remember.`;
  paint($('months'), [year, month, here], () =>
    Array.from({ length: 12 }, (_, i) => {
      const m = i + 1;
      const n = here.filter((d) => monthOf(d) === m).length;
      const dots = h('span', { class: 'dots', 'aria-hidden': 'true' });
      for (let d = 1; d <= daysIn(year, m); d++) dots.append(h('i', { class: has.has(dayFrom(year, m, d)) && 'on' }));
      dots.firstChild.style.gridColumnStart = lead(year, m) + 1;
      return button([monthName(m, 'short'), dots], () => ((month = m), render()), { 'aria-pressed': String(m === month), 'aria-label': `${monthName(m, 'short')} ${year}, ${count(n, 'day')} written` });
    }),
  );
  $('month-name').textContent = `${monthName(month)} ${year}`;
  $('month-after').disabled = year * 12 + month >= yearOf(now) * 12 + monthOf(now) && !days.some((d) => d > dayFrom(year, month, 31));
  const size = daysIn(year, month);
  const cells = Array.from({ length: size }, (_, i) => dayFrom(year, month, i + 1));
  paint($('cells'), [urls.size, year, month, now, cells.map((d) => has.has(d) && store.whole(d))], () => [
    ...Array.from({ length: 7 }, (_, i) => h('span', { class: 'weekday', 'aria-hidden': 'true' }, words(addDays('2026-03-01', i + FIRST_WEEKDAY), { weekday: 'narrow' }, LOCALE))),
    ...cells.map((d, i) => {
      const { photos } = has.has(d) ? store.whole(d) : { photos: [] };
      const el = button([photos.length > 0 && picture(photos[0], { onerror: (e) => e.target.remove() }), h('b', {}, String(i + 1))], () => go(d, { write: !has.has(d) }), {
        class: [has.has(d) && 'on', d === now && 'now'].filter(Boolean).join(' '),
        disabled: d > now && !has.has(d),
        'aria-label': `${full(d)}${has.has(d) ? ', written' : ''}`,
      });
      if (!i) el.style.gridColumnStart = lead(year, month) + 1;
      return el;
    }),
  ]);
  $('jump-day').max = now;
}
$('jump').onsubmit = (e) => {
  e.preventDefault();
  go($('jump-day').value, { write: !written($('jump-day').value) });
};

// ---- finding ----

let most = 40;
$('query').addEventListener('input', () => ((most = 40), render()));
$('query').addEventListener('keydown', (e) => e.key === 'Enter' && $('query').blur());
function drawFind() {
  const query = $('query').value.trim();
  const days = store.days();
  if (!query) {
    const seen = days
      .map(store.whole)
      .filter((d) => d.photos.length)
      .reverse();
    $('found').textContent = days.length ? `${count(days.length, 'day')} to look through${seen.length ? `, ${seen.length} with a photo` : ''}` : 'Nothing is written yet. Lines you write are found here, by any word, month or year.';
    return paint($('results'), [urls.size, query, seen.slice(0, most).map((d) => [d.day, d.photos[0]]), days.length > 1], () => [
      days.length > 1 && button('Open any day', anyDay, { class: 'any' }),
      seen.length > 0 &&
        h('div', { class: 'wall' }, seen.slice(0, most).map((d) => h('a', { href: `#${d.day}`, class: hue(yearOf(d.day)), 'aria-label': `Photo of ${short(d.day)}`, onclick: (e) => (e.preventDefault(), go(d.day)) }, picture(d.photos[0]), h('span', {}, String(yearOf(d.day)))))),
      seen.length > most && button('Show more photos', () => ((most += 40), render())),
    ]);
  }
  const hits = find(
    days.map((day) => ({ day, text: store.whole(day).text, date: full(day) })),
    query,
  );
  $('found').textContent = hits.length ? count(hits.length, 'day') : `Nothing matches “${query}”.`;
  paint($('results'), [query, most, hits.slice(0, most)], () => [
    ...hits.slice(0, most).map((e) =>
      h(
        'a',
        { class: `hit ${hue(yearOf(e.day))}`, href: `#${e.day}`, onclick: (ev) => (ev.preventDefault(), go(e.day)) },
        h('h2', {}, full(e.day)),
        h('p', { class: 'text' }, excerpt(e.text, query).map(([t, on]) => (on ? h('mark', {}, t) : t))),
      ),
    ),
    hits.length > most && button(`Show more of ${hits.length}`, () => ((most += 40), render())),
    !hits.length &&
      button('Clear the search', () => {
        $('query').value = '';
        $('query').focus();
        render();
      }),
  ]);
}
/** The words around the first place found, in a long entry. */
function excerpt(text, query) {
  const parts = marked(text, query);
  const at = parts.findIndex((p) => p[1]);
  if (at > 0 && parts[at - 1][0].length > 90) parts.splice(0, at, [`… ${parts[at - 1][0].slice(-70).replace(/^\S*\s/, '')}`, false]);
  return parts;
}

// ---- in and out ----

function box(title, ...children) {
  $('box').replaceChildren(h('h2', { id: 'box-title' }, title), ...children);
  if (!$('box').open) $('box').showModal();
}
$('box').addEventListener('click', (e) => e.target === $('box') && !$('box').querySelector('textarea') && $('box').close());

let importing = null; // `{done, of, stop}` while a journal comes in
const HALF = 'hindsight.half'; // an import that was cut short
const half = (value) => {
  try {
    if (value === undefined) return JSON.parse(storage?.getItem(HALF) ?? 'null');
    if (value) storage?.setItem(HALF, JSON.stringify(value));
    else storage?.removeItem(HALF);
  } catch {}
  return null;
};
chosen($('journal'), async (file) => {
  if (importing) return toast('A journal is coming in already.');
  $('bringing').textContent = 'Reading the file…';
  try {
    // What is here already is only known once it is read.
    if (!(await store.load())) return box('There is no connection', h('p', {}, 'Bringing in a journal needs one, to see what is here already. Choose the file again when there is a signal.'), h('div', { class: 'row' }, button('Close', () => $('box').close())));
    look(file, await readDayOne(file, file.name));
  } catch (error) {
    box('This file cannot be brought in', h('p', {}, error instanceof Unreadable ? error.message : 'It is not as Day One writes it. Export the journal again as JSON, and choose the zip it makes.'), h('div', { class: 'row' }, button('Close', () => $('box').close())));
  } finally {
    $('bringing').textContent = '';
  }
});

const megabytes = (n) => (n < 1e6 ? 'under 1 MB' : `about ${Math.round(n / 1e6).toLocaleString('en')} MB`);
/** What is in the file, before any of it comes in. */
function look(file, found) {
  const missing = lacking(found.journals.flatMap((j) => j.entries), store.known());
  const left = new Map(found.journals.map((j) => [j, j.entries.flatMap((e) => missing.get(e))]));
  const news = (j) => left.get(j);
  const picks = new Set(found.journals.filter((j) => news(j).length));
  let photos = true;
  const body = h('div', { class: 'look' });
  const act = h('div', { class: 'row' });
  const show = () => {
    const entries = [...picks].flatMap(news).sort((a, b) => (a.day + a.time < b.day + b.time ? 1 : -1));
    const here = found.journals.reduce((n, j) => n + j.entries.filter((e) => !missing.get(e).length).length, 0);
    const pictures = entries.flatMap((e) => e.pictures);
    // Each photo is made smaller on the way in, to about 0.4 MB.
    const size = pictures.reduce((n, p) => n + Math.min(p.file.size, 400_000), 0);
    const { video, audio, pdf } = found.other;
    const marks = [...found.marks];
    const behind = [video && count(video, 'video'), audio && count(audio, 'recording'), pdf && count(pdf, 'PDF'), ...marks].filter(Boolean);
    let samples = 6;
    const list = h('ul', { class: 'samples', 'data-private': true });
    const fill = () => {
      list.replaceChildren(
        ...entries.slice(0, samples).map((e) => h('li', { class: hue(yearOf(e.day)) }, h('b', {}, `${short(e.day)}${e.time ? `, ${e.time}` : ''}`), h('p', {}, e.text || 'No words'), e.pictures.length > 0 && h('small', {}, count(e.pictures.length, 'photo')))),
      );
      if (entries.length > samples) list.append(h('li', {}, button(`Show more of ${entries.length.toLocaleString('en')}`, () => ((samples += 30), fill()))));
    };
    fill();
    body.replaceChildren(
      ...[
        found.journals.length > 1 &&
          h(
            'fieldset',
            {},
            h('legend', {}, 'Journals in this file'),
            found.journals.map((j) =>
              h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: picks.has(j), disabled: !news(j).length, onchange: () => (picks.has(j) ? picks.delete(j) : picks.add(j), show()) }), `${j.name}, ${count(news(j).length, 'new entry', 'new entries')}`),
            ),
          ),
        entries.length
          ? h('p', { class: 'sum' }, h('b', {}, count(entries.length, 'entry', 'entries')), ` on ${count(new Set(entries.map((e) => e.day)).size, 'day')}, from ${short(entries.at(-1).day)} to ${short(entries[0].day)}.`)
          : h('p', { class: 'sum' }, here ? 'Everything in this file is here already.' : 'Choose a journal.'),
        here > 0 && entries.length > 0 && h('p', {}, `${count(here, 'entry is', 'entries are')} here already and will not come in twice.`),
        pictures.length > 0 && h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: photos, onchange: (e) => (photos = e.target.checked) }), `Bring ${count(pictures.length, 'photo')} too, ${megabytes(size)}${pictures.length > 100 ? `, some ${Math.ceil(pictures.length / 100)} minutes` : ''}`),
        found.missing > 0 && h('p', {}, `${count(found.missing, 'photo is', 'photos are')} named in the entries but ${found.missing === 1 ? 'is' : 'are'} not in the file.`),
        behind.length > 0 && h('p', {}, `Staying behind: ${behind.join(', ')}. Hindsight keeps words and photos.`),
        found.undated > 0 && h('p', {}, `${count(found.undated, 'entry has', 'entries have')} no date and cannot come in.`),
        found.unread > 0 && h('p', {}, `${count(found.unread, 'file')} in the zip could not be read as a journal.`),
        entries.length > 0 && h('p', {}, 'Your own lines stay as they are. All of this can be taken out again.'),
        entries.length > 0 && list,
      ].filter(Boolean),
    );
    act.replaceChildren(
      ...(entries.length
        ? [button(`Bring in ${count(entries.length, 'entry', 'entries')}`, () => {
            // Said in the box, which covers the page.
            if (!navigator.onLine) act.append(h('p', { role: 'alert' }, 'Bringing in a journal needs a connection. Try again when there is a signal.'));
            else bring(file, [...picks], news, photos);
          }, { class: 'go' }), button('Cancel', () => $('box').close())]
        : [button('Close', () => $('box').close())]),
    );
  };
  show();
  box('Look before it comes in', body, act);
}

const nap = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
async function bring(file, journals, news, withPhotos) {
  $('box').close();
  const work = journals.flatMap((j) => packs(news(j).filter((e) => e.text || withPhotos || !e.key.includes('#'))).map((entries) => ({ source: j.name, entries })));
  importing = { done: 0, of: work.reduce((n, w) => n + w.entries.length, 0), stop: false };
  const [batch, at] = [crypto.randomUUID(), Date.now()];
  let lost = 0;
  let full = null;
  let writes = 0;
  let since = Date.now();
  /** An account may write 120 records and files a minute: some are left for the lines written meanwhile. */
  const slot = async () => {
    if (Date.now() - since > 62_000) [writes, since] = [0, Date.now()];
    if (++writes > 95) {
      await nap(62_000 - (Date.now() - since));
      [writes, since] = [1, Date.now()];
    }
  };
  half({ name: file.name });
  drawMore();
  try {
    for (const { source, entries } of work) {
      if (importing.stop) break;
      const [photos, photo_of] = [[], []];
      for (const [i, e] of entries.entries())
        for (const p of withPhotos ? e.pictures : []) {
          const photo = await unzip(file, p.file)
            .then((bytes) => fitted(new Blob([bytes], { type: p.type })))
            .catch(() => null);
          if (!photo || full) {
            lost++;
            continue;
          }
          await slot();
          try {
            photos.push(await store.upload(photo));
            photo_of.push(i);
          } catch (error) {
            if (!error.refused) throw error; // no answer: the import stops here, and can go on
            lost++;
            if (error.code === 'quota') full = error.message;
          }
        }
      const missed = (e, i) => (e.text || photo_of.includes(i) ? e.text : 'A photo was here.');
      await slot();
      await store.bring({ batch, source, at, days: entries.map((e) => e.day), times: entries.map((e) => e.time), moments: entries.map((e) => e.moment), zones: entries.map((e) => e.zone), texts: entries.map(missed), keys: entries.map((e) => e.key), photos, photo_of });
      importing.done += entries.length;
      render();
    }
    const { done, stop } = importing;
    if (!stop) half(null);
    toast(`${count(done, 'entry is', 'entries are')} in.${lost ? ` ${count(lost, 'photo')} did not come along${full ? `: ${full}` : ' because they could not be read or are not taken.'}` : ''}`, 'See the days', () => {
      go('days');
      const newest = work.flatMap((w) => w.entries.map((e) => e.day)).sort().at(-1);
      [year, month] = [yearOf(newest), monthOf(newest)];
      render();
    });
  } catch (error) {
    box('It stopped part of the way', h('p', {}, `${count(importing.done, 'entry is', 'entries are')} in. ${error.message}${error.refused ? '' : ' Choose the same file again and it goes on from there.'}`), h('div', { class: 'row' }, button('Close', () => $('box').close())));
  }
  importing = null;
  render();
}
addEventListener('beforeunload', (e) => (importing || waiting.size) && e.preventDefault());

let leaving = null;
function removeBatch(b) {
  box(
    `Take out ${count(b.entries, 'entry', 'entries')}?`,
    h('p', {}, `Everything that came in from ${b.source} goes, with its photos. Lines you wrote in Hindsight stay. Bring the same file in again and it all comes back as it is in the file, without what you changed here.`),
    h(
      'div',
      { class: 'row' },
      button(`Take out ${count(b.entries, 'entry', 'entries')}`, async () => {
        $('box').close();
        leaving = b.batch;
        try {
          for (const [i, r] of b.records.entries()) {
            if (i && i % 95 === 0) await nap(62_000);
            await store.takeOut(r);
            render();
          }
          toast(`What came in from ${b.source} is out again.`);
          half(null);
        } catch (error) {
          toast(`It stopped part of the way: ${error.message}`);
        }
        leaving = null;
        render();
      }),
      button('Cancel', () => $('box').close()),
    ),
  );
}

/** An agent can write any number for the time. */
const when = ({ at }) => (Math.abs(at) < 2.5e14 ? `, brought in on ${short(dayAt(at))}` : '');
function drawMore() {
  const cut = half();
  $('bringing').textContent = importing
    ? `${importing.done.toLocaleString('en')} of ${count(importing.of, 'entry', 'entries')} are in. Keep Hindsight open.`
    : cut
      ? `${cut.name} did not come in whole. Choose it again and it goes on from where it stopped.`
      : '';
  $('bring').hidden = !!importing;
  const batches = store.batches().map((b) => ({ ...b, source: b.sources.join(', ') }));
  paint($('batches'), [batches.map((b) => [b.batch, b.source, b.entries]), !!importing, leaving], () => [
    importing && h('li', {}, button('Stop here', () => (importing.stop = true))),
    ...batches.map((b) =>
      h(
        'li',
        {},
        h('p', {}, h('b', {}, b.source), ` ${count(b.entries, 'entry', 'entries')}${when(b)}`),
        leaving === b.batch ? h('p', {}, 'Taking it out…') : !importing && button('Take it out', () => removeBatch(b)),
      ),
    ),
  ]);
}

$('export').onclick = async () => {
  const days = store.days();
  if (!days.length) return toast('Nothing is written yet, so there is nothing to take out.');
  $('export').disabled = true;
  try {
    await store.send();
    const entries = days.flatMap((day) => {
      const { text, photo, place, twins, old } = store.day(day);
      const own = (text || photo) && { key: place.slice(5).replaceAll('-', '').toUpperCase(), day, time: '', text, photos: photo ? [photo] : [] };
      return [own, ...twins.map(({ text, photos, place }) => ({ key: place.slice(5).replaceAll('-', '').toUpperCase(), day, time: '', text, photos })), ...old].filter(Boolean);
    });
    const get = async (id) => {
      const res = await fetch(urls.get(id) ?? handroll.files.url(id));
      return res.ok ? { bytes: new Uint8Array(await res.arrayBuffer()), type: (res.headers.get('content-type') ?? 'image/jpeg').split(';')[0] } : null;
    };
    const { files, lost } = await exported(entries, get, full, (n) => ($('exporting').textContent = `${n} of ${entries.length}…`));
    const url = URL.createObjectURL(makeZip(files));
    h('a', { href: url, download: `hindsight-${today()}.zip` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
    $('exporting').textContent = `${count(entries.length, 'entry', 'entries')} in hindsight-${today()}.zip.${lost.length ? ` ${count(lost.length, 'photo')} could not be read, on ${lost.slice(0, 5).map(short).join('; ')}. Try again with a good connection.` : ''}`;
  } catch (error) {
    $('exporting').textContent = `The zip was not made: ${error.message}`;
  }
  $('export').disabled = false;
};

// ---- the app around it ----

$('before').onclick = () => go(addDays(shown, -1));
$('after').onclick = () => go(addDays(shown, 1));
for (const b of document.querySelectorAll('nav button'))
  b.onclick = () => {
    // The thumb rests here: on today already, it is the way to the line.
    if (b.dataset.view === 'day') go('day', { write: (view === 'day' && following) || !written(writingDay(Date.now(), written)) });
    else go(b.dataset.view);
  };
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && editing()) $('finish').onclick();
});

// With the keyboard up the date makes room for the words.
const size = () => document.documentElement.classList.toggle('keys', editing() && visualViewport.height < innerHeight * 0.78);
visualViewport?.addEventListener('resize', size);

/** Back in front, or a minute later: the day may be another. It never changes under words just typed. */
function clock(shownAgain) {
  const next = writingDay(Date.now(), written);
  const stay = !following || view !== 'day' || shown === next || shown === today() || Date.now() - lastTyped < 10 * 60_000;
  if (shownAgain && !stay) go('day', { replace: true, write: editing() });
  else render();
}
setInterval(() => clock(false), 20_000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') return clock(true);
  typedAt = 0;
  store.send();
});
addEventListener('pagehide', () => store.send());
addEventListener('online', () => store.load());
addEventListener('offline', () => render());
handroll.on('change', () => store.load());
handroll.on('auth-required', () => ($('auth').hidden = false));
$('failed').onclick = () => store.load();
/** Shared from another app: added to today's line. */
handroll.on('shared', ({ title, text, url, files }) => {
  go('day');
  const said = [title, text, url].filter(Boolean).filter((x, i, all) => all.findIndex((y) => y.includes(x)) === i).join('\n');
  if (said) put(shown, { text: [store.day(shown).text, said].filter((x) => x.trim()).join('\n') });
  const photo = files.find((f) => f.type.startsWith('image/'));
  if (photo) setPhoto(shown, photo);
});

go(fromAddress(), { replace: true });
if (view === 'day' && !store.day(shown).text) line.focus({ preventScroll: true });
oldPhotos().then(render);
store.start().then(() => {
  // Read now: at half past midnight, yesterday may turn out to be written already.
  clock(true);
});
