// Ever After: a pop-up bedtime story each night. This file is the screens; the book is in book.js, a scene is made in scene.js.
import { handroll } from '/_handroll/client.js';
import { ANIMALS } from './animals.js';
import { canDraw, createBook } from './book.js';
import { COAT, HAIR, MARKS, PEOPLE, PETS, SKIN, STYLES, drawFigure, look } from './figures.js';
import { createFlat, paintFigure, paintPage } from './flat.js';
import outfit from './font-text.js';
import youngSerif from './font-title.js';
import { PAPER } from './paper.js';
import rows from './samples.js';
import { arrange, read } from './scene.js';
import spanish from './spanish.js';

const $ = (s) => document.querySelector(s);
/** An element with its properties, `data-` and `aria-` attributes, and children. */
function make(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) if (/^(aria|data)-|^(role|for)$/.test(k)) e.setAttribute(k, v); else e[k] = v;
  e.append(...children);
  return e;
}
const same = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const text = (v) => (typeof v === 'string' ? v : '');
const MOST_PAGES = 12; // a record can hold thousands, and each is laid out to fit the sheet to the longest
const pagesOf = (story) => (Array.isArray(story?.pages) ? story.pages : []).filter((p) => text(p?.text).trim()).slice(0, MOST_PAGES);
const today = () => new Date().toLocaleDateString('en-CA');
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

// ---------- what is kept ----------
let stories = [];
let figures = [];
let notes = [];
const madeUp = (kind) => rows.filter((r) => r.kind === kind).map((r) => ({ id: null, created: 0, data: r.data }));
const samples = { stories: madeUp('story'), figures: madeUp('figure') };
const mine = (all) => all.filter((r) => r.data.sample !== true);
const own = () => mine(stories).sort((a, b) => text(b.data.date).localeCompare(text(a.data.date)) || b.created - a.created);
/** The stories that came with the app: kept as records in a copy that starts with them, else from the app's own file. */
const withOnce = () => (stories.some((s) => s.data.sample === true) ? stories.filter((s) => s.data.sample === true) : samples.stories);
const family = () => (mine(figures).length ? mine(figures) : samples.figures);

async function all(kind) {
  const found = [];
  let cursor;
  do {
    const page = await handroll.records.list({ kind, cursor, limit: 100 });
    found.push(...page.records);
    cursor = page.cursor;
  } while (cursor);
  return found;
}
async function load() {
  [stories, figures, notes] = await Promise.all(['story', 'figure', 'note'].map(all));
  figures.sort((a, b) => a.created - b.created);
}

// ---------- who is who ----------
const first = (from, types) => from.find((f) => types.includes(f.data.type))?.data;
/** Who `{child}` and `{pet}` are: one of the family, else the figure that stands in for them. A type the app does not know is drawn as a child, and stars only when nobody else can. */
const child = () => first(family(), ['child']) ?? first(family(), PEOPLE) ?? family().find((f) => look(f.data).type === 'child')?.data ?? first(samples.figures, PEOPLE);
const pet = () => first(family(), PETS) ?? first(samples.figures, PETS);
const standingIn = () => [child(), pet()].filter((d) => d && !mine(figures).some((f) => f.data === d)).map((d) => d.name);
const nameOf = (who) => (same(who, 'child') || who === '{child}' ? child()?.name : same(who, 'pet') || who === '{pet}' ? pet()?.name : who) ?? who;
const cast = (name) => [...family(), ...samples.figures].find((f) => same(f.data.name, name))?.data;
const filled = (t) => text(t).replace(/\{(child|pet)\}/g, (_, who) => nameOf(who)).replace(/(?<=\p{L})'/gu, '’');

// ---------- the story on the page ----------
let story = null; // a record, or one that came with the app
let at = 0;
const changed = { light: false, white: false, spanish: false };
const animalOf = (data) => pagesOf(data).flatMap((p) => read(p.scene).pieces.map((x) => x.piece)).find((p) => p in ANIMALS);
const inSpanish = () => changed.spanish && isFirst(story);
const isFirst = (s) => s?.data.sample === true && s.data.title === samples.stories[0]?.data.title;
const wordsOn = (i) => filled(inSpanish() ? spanish.pages[i] : pagesOf(story.data)[i]?.text).trim();
const languageOf = (s) => (inSpanish() ? 'es' : text(s.data.lang) || 'en');

const narrow = matchMedia('(max-width: 760px) and (orientation: portrait), (max-width: 540px)');
const stillness = matchMedia('(prefers-reduced-motion: reduce)');
const night = matchMedia('(prefers-color-scheme: dark)');

function sceneOf(data, i) {
  const raw = pagesOf(data)[i]?.scene;
  const scene = raw && typeof raw === 'object' ? { ...raw } : {};
  if (Array.isArray(scene.who)) scene.who = scene.who.map((w) => (w && typeof w === 'object' ? { ...w, name: nameOf(w.name) } : nameOf(w)));
  return scene;
}
function pictureOf(s, i, options = {}) {
  const scene = sceneOf(s.data, i);
  const lit = changed.light && animalOf(s.data);
  if (lit && Array.isArray(scene.pieces)) scene.pieces = scene.pieces.map((p) => (read({ pieces: [p] }).pieces[0]?.piece === lit ? { ...(typeof p === 'object' ? p : { piece: p }), glow: true } : p));
  return arrange(scene, cast, { seed: s.data.title, white: changed.white, tight: narrow.matches, ...options });
}

const canvas = $('#book');
let book;
function cover(c, w, h) {
  c.clearRect(0, 0, w, h);
  c.textAlign = 'center';
  c.fillStyle = '#ffd86b';
  c.font = `${h * 0.17}px 'Young Serif', serif`;
  c.fillText('Ever', w / 2, h * 0.24);
  c.fillText('After', w / 2, h * 0.4);
  c.beginPath();
  c.arc(w / 2, h * 0.6, w * 0.17, 0, 7);
  c.fill();
  c.fillStyle = '#d2452f';
  c.beginPath();
  c.arc(w / 2 + w * 0.07, h * 0.585, w * 0.15, 0, 7);
  c.fill();
  c.fillStyle = '#fff3dc';
  c.font = `${h * 0.045}px 'Young Serif', serif`;
  c.fillText(`Stories for ${child()?.name ?? 'bedtime'}`.slice(0, 28), w / 2, h * 0.86, w * 0.86);
}

let shown = 0;
/** Shows page `i`: at once, or by a turn ahead (1) or back (-1). `settled` runs once the paper is at rest on it. */
function show(i, { turn = 0, quiet = false, settled } = {}) {
  const mark = ++shown;
  const rest = () => {
    if (mark !== shown) return; // turned on before the paper had settled
    canvas.dataset.book = 'still';
    settled?.();
  };
  const pages = pagesOf(story.data);
  at = Math.min(Math.max(0, i), Math.max(0, pages.length - 1));
  const picture = pictureOf(story, at);
  canvas.setAttribute('aria-label', picture.alt);
  canvas.dataset.book = 'moving';
  tell(quiet);
  if (turn) book.turn(picture, turn > 0, rest);
  else book.open(picture, rest);
}

const sentences = (t, lang) => {
  try {
    return [...new Intl.Segmenter(lang, { granularity: 'sentence' }).segment(t)].map((s) => s.segment);
  } catch {
    return [t];
  }
};
/** Puts the page's words on the sheet, a span to a sentence, so the one being read aloud can be marked. */
function tell(quiet) {
  const { data } = story;
  const pages = pagesOf(data);
  const lang = languageOf(story);
  const title = inSpanish() ? spanish.title : filled(data.title) || 'A story';
  $('#title').textContent = title;
  $('#title').lang = $('#words').lang = lang;
  $('#tell').classList.toggle('first', at === 0);
  const minutes = Math.max(1, Math.round(pages.reduce((n, p) => n + p.text.split(/\s+/).length, 0) / 130));
  const written = data.sample === true ? '' : text(data.noted) ? ` Written by your agent. You noted: “${data.noted}”` : ' Written by your agent.';
  $('#byline').textContent = `${plural(minutes, 'minute')} to read.${written}`;
  $('#words').setAttribute('aria-live', quiet ? 'off' : 'polite');
  $('#words').replaceChildren(make('p', {}, ...sentences(wordsOn(at), lang).map((s) => make('span', { textContent: s }))));
  $('#tell').scrollTop = 0;
  if ($('#changes').hidden) $('.paper').scrollTop = 0; // what scrolls when text is large
  const sample = data.sample === true && at === 0;
  $('#empty').hidden = !sample;
  if (sample) {
    const others = standingIn();
    $('#empty-say').textContent = `This story comes with Ever After.${others.length ? ` ${listed(others)} ${others.length > 1 ? 'are' : 'is'} standing in for your family.` : ''}`;
    $('#empty-do').textContent = others.length ? 'Make your own figures' : 'How new stories come';
    $('#empty-do').dataset.open = others.length ? 'family' : 'tomorrow';
  }
  $('#count').textContent = `Page ${at + 1} of ${Math.max(1, pages.length)}`;
  $('#back').disabled = at === 0;
  $('#next').textContent = at >= pages.length - 1 ? 'Start again' : 'Turn the page';
  $('#star').hidden = data.sample === true;
  showStar();
}
const showStar = () => $('#star').setAttribute('aria-pressed', String(story.data.starred === true));

function open(s, { from = 0 } = {}) {
  const again = story !== null;
  hush();
  story = s;
  history.replaceState(null, '', s.id ? `?story=${encodeURIComponent(s.id)}` : location.pathname);
  backToStory();
  show(from, { turn: again ? 1 : 0 });
  fit();
}

function go(step) {
  if (!story || $('dialog[open]')) return;
  const last = pagesOf(story.data).length - 1;
  if (at + step < 0) return;
  // Turned by hand while it reads, it goes on from the top of the new page, unless it is stopped before the paper settles.
  if (voice.reading) (at + step > last ? hush : pause)();
  screenOn(voice.reading || at + step < last); // the last page is the end: the phone may sleep as it always does
  $('#said').textContent = '';
  const { turn } = voice;
  if (at + step > last) show(0, { turn: -1 });
  else show(at + step, { turn: step, quiet: voice.reading, settled: () => voice.reading && turn === voice.turn && speak() });
}

/**
 * Whether text is larger than usual and leaves a phone little room across. The whole sheet then scrolls, not the story alone,
 * and the header is at its foot, so the book has the top of the screen to itself.
 */
let large = false;
function dressSheet() {
  const root = document.documentElement; // its width, as the window's own grows with a page that is too wide
  const size = parseFloat(getComputedStyle(root).fontSize);
  const now = size > 16 && root.clientWidth < 22.5 * size;
  if (now === large) return;
  large = now;
  document.body.classList.toggle('large', large);
  if (large) $('.paper').append($('header'));
  else $('main').before($('header'));
}

/** Fits the book to the room the sheet of words leaves it. The sheet is as tall as the story's longest page needs. */
function fit() {
  dressSheet();
  if (narrow.matches && story) {
    const words = $('#words');
    const keep = [...words.childNodes];
    const sheetClass = $('#tell').classList;
    const sheet = $('#sheet');
    sheet.style.minHeight = '';
    let tall = 0;
    pagesOf(story.data).forEach((_, i) => {
      if (i === at) return;
      sheetClass.toggle('first', i === 0);
      words.replaceChildren(make('p', { textContent: wordsOn(i) }));
      tall = Math.max(tall, sheet.offsetHeight);
    });
    sheetClass.toggle('first', at === 0);
    words.replaceChildren(...keep);
    sheet.style.minHeight = `${Math.max(tall, sheet.offsetHeight)}px`;
  } else $('#sheet').style.minHeight = '';
  const r = $('#stage').getBoundingClientRect();
  book.resize({ w: innerWidth, h: innerHeight, x: r.left, y: r.top, vw: r.width, vh: r.height, tight: narrow.matches });
}

// ---------- the screen kept on ----------
let asking = Promise.resolve();
/** Keeps the screen on, or lets it sleep again. One at a time, so a release never overtakes the request before it. */
const screenOn = (on) => { asking = asking.then(() => (on ? handroll.wakeLock.request() : handroll.wakeLock.release())).catch(() => {}); };

// ---------- the device's own voice ----------
const voice = { reading: false, turn: 0 };
/** A voice that is on the device itself, so no word of a story leaves it. */
const localVoice = (lang) => {
  const near = (v) => v.lang.toLowerCase().replace('_', '-').split('-')[0] === lang.toLowerCase().split('-')[0];
  const found = speechSynthesis.getVoices().filter((v) => v.localService && near(v));
  return found.find((v) => v.lang.replace('_', '-') === navigator.language) ?? found.find((v) => v.default) ?? found[0];
};
async function voiceFor(lang) {
  if (!('speechSynthesis' in window)) return null;
  // Some browsers list their voices a moment after they are first asked.
  if (!speechSynthesis.getVoices().length) await new Promise((go) => { speechSynthesis.addEventListener('voiceschanged', go, { once: true }); setTimeout(go, 1500); });
  return localVoice(lang) ?? null;
}
const mark = (i) => $('#words').querySelectorAll('span').forEach((s, k) => s.classList.toggle('now', k === i));
function pause() {
  voice.turn++;
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  mark(-1);
}
function hush(why = '') {
  pause();
  voice.reading = false;
  screenOn(false);
  $('#aloud').setAttribute('aria-pressed', 'false');
  $('#aloud').textContent = 'Read aloud';
  $('#said').textContent = why;
}
async function speak() {
  const turn = ++voice.turn;
  voice.reading = true;
  $('#aloud').setAttribute('aria-pressed', 'true');
  $('#aloud').textContent = 'Stop reading';
  $('#said').textContent = '';
  $('#words').setAttribute('aria-live', 'off'); // one voice at a time
  const lang = languageOf(story);
  const chosen = await voiceFor(lang);
  if (turn !== voice.turn) return;
  if (!chosen) return hush('This device has no voice of its own for this story’s language. You can still read it aloud yourself.');
  screenOn(true); // a phone that locks would stop the story
  const refused = 'This device would not read aloud just now. You can still read it yourself.';
  const lines = [...$('#words').querySelectorAll('span')].map((s) => s.textContent.trim());
  const say = (i) => {
    if (turn !== voice.turn) return;
    if (i >= lines.length) {
      if (at >= pagesOf(story.data).length - 1) return hush();
      mark(-1);
      return show(at + 1, { turn: 1, quiet: true, settled: () => turn === voice.turn && speak() });
    }
    const u = new SpeechSynthesisUtterance(lines[i]);
    u.voice = chosen;
    u.lang = chosen.lang;
    u.rate = 0.88;
    const patience = setTimeout(() => turn === voice.turn && hush(refused), 5000);
    u.onstart = () => clearTimeout(patience);
    u.onend = () => { clearTimeout(patience); say(i + 1); };
    u.onerror = (e) => {
      clearTimeout(patience);
      if (turn === voice.turn && !['interrupted', 'canceled'].includes(e.error)) hush(refused);
    };
    mark(i);
    speechSynthesis.speak(u);
  };
  say(0);
}

// ---------- ready-made changes ----------
function changes() {
  const list = $('#change-list');
  const animal = animalOf(story.data);
  const offers = [
    ...(animal ? [['light', `Give the ${animal} a night light`]] : []),
    ['white', 'Cut it all from white paper'],
    ...(isFirst(story) ? [['spanish', 'Tell it in Spanish']] : []),
  ];
  list.replaceChildren(...offers.map(([key, label]) => make('button', {
    type: 'button', textContent: label, 'aria-pressed': String(changed[key]),
    onclick: (e) => {
      changed[key] = !changed[key];
      e.currentTarget.setAttribute('aria-pressed', String(changed[key]));
      hush();
      // A light belongs where the animal is: turn to the first page that has it.
      const has = (i) => read(sceneOf(story.data, i)).pieces.some((p) => p.piece === animal);
      if (key === 'light' && changed.light && !has(at)) show(pagesOf(story.data).findIndex((_, i) => has(i)), { turn: 1 });
      else {
        const picture = pictureOf(story, at);
        canvas.setAttribute('aria-label', picture.alt);
        book.change(picture, key === 'light' ? animal : undefined);
        tell(false);
      }
      fit();
    },
  })));
}
function backToStory() {
  $('#changes').hidden = true;
  $('#tell').hidden = $('#turning').hidden = $('#extras').hidden = false;
}
$('#try').onclick = () => {
  hush();
  changes();
  $('#changes').hidden = false;
  $('#tell').hidden = $('#turning').hidden = $('#extras').hidden = true;
  $('#changes-title').focus();
};
$('#changes-done').onclick = () => {
  backToStory();
  $('#try').focus();
};

// ---------- the drawers ----------
const FILL = { stories: fillShelf, family: fillFamily, tomorrow: fillTomorrow };
function openDrawer(name) {
  hush();
  $(`#${name} .problem`).hidden = true;
  FILL[name]();
  $(`#${name}`).showModal();
}
function problem(name, message) {
  const p = $(`#${name} .problem`);
  p.textContent = message;
  p.hidden = false;
}
const why = (e) => (e?.status === 403 ? 'This device may only read here.' : e?.status === 409 ? 'It had been changed somewhere else, so this was not saved. Close this, look again and try once more.' : 'That was not saved. Check your connection and try again.');
/** Whether a press is on what is behind an open drawer. The drawer's own margin is the drawer. */
const behind = (e) => {
  if (!e.target.matches?.('dialog')) return false;
  const r = e.target.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
};
let pressed = false; // a drag that began in the drawer, as when choosing words, is no tap behind it
document.addEventListener('pointerdown', (e) => { pressed = behind(e); });
document.addEventListener('click', (e) => {
  const to = e.target.closest('[data-open]');
  if (to) openDrawer(to.dataset.open);
  if (e.target.closest('[data-close]') || (pressed && behind(e))) e.target.closest('dialog').close();
});

// What was said stays, with its way back, when the drawer it was said in closes.
for (const d of document.querySelectorAll('dialog')) d.addEventListener('close', () => document.body.append($('#toast')));
/** Says what was done, with a way back when there is one. */
let toastFor = 0;
function toast(message, undo) {
  const home = $('dialog[open]') ?? document.body; // a dialog covers what is outside it
  const t = $('#toast');
  home.append(t);
  t.replaceChildren(message, ...(undo ? [make('button', { type: 'button', textContent: 'Undo', onclick: async () => { t.replaceChildren(); try { await undo(); } catch { toast('That could not be undone.'); } } })] : []));
  clearTimeout(toastFor);
  toastFor = setTimeout(() => t.replaceChildren(), 8000);
}
const undoOf = (res, done) => (res.queued ? undefined : async () => { await handroll.undo(res.event_id); await refresh(); done?.(); });

const painting = new IntersectionObserver((seen) => {
  for (const { isIntersecting, target } of seen)
    if (isIntersecting) {
      painting.unobserve(target);
      requestAnimationFrame(() => target.paint());
    }
});
function shelfItem(s) {
  const title = filled(s.data.title) || 'A story';
  const thumb = make('canvas', { width: 360, height: 240, 'aria-hidden': 'true' });
  thumb.paint = () => paintPage(thumb.getContext('2d'), pictureOf(s, 0, { white: false, tight: false }), 360, 240);
  painting.observe(thumb);
  const day = /^\d{4}-\d\d-\d\d$/.test(text(s.data.date)) ? new Date(`${s.data.date}T12:00`).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) : '';
  const li = make('li', {}, make('button', { type: 'button', className: 'cover', onclick: () => { $('#stories').close(); open(s); } }, thumb, make('span', { className: 'name', textContent: title }), ...(day ? [make('span', { className: 'small', textContent: day })] : [])));
  if (s.data.sample !== true)
    li.append(make('div', { className: 'row' },
      make('button', { type: 'button', className: 'quiet star', textContent: 'Favourite', 'aria-pressed': String(s.data.starred === true), 'aria-label': `Favourite: ${title}`, onclick: () => favourite(s) }),
      make('button', { type: 'button', className: 'quiet', textContent: 'Delete', 'aria-label': `Delete: ${title}`, onclick: async () => { if (await remove('stories', s, `Deleted “${title}”`)) $('#stories [data-close]').focus(); } })));
  return li;
}
let onlyStarred = false;
function fillShelf() {
  const kept = own();
  const starred = kept.filter((s) => s.data.starred === true);
  $('#own').hidden = !kept.length;
  $('#only-starred').hidden = !kept.length;
  $('#only-starred').setAttribute('aria-pressed', String(onlyStarred));
  $('#own-list').replaceChildren(...(onlyStarred ? starred : kept).map(shelfItem));
  $('#none-starred').hidden = !(onlyStarred && !starred.length);
  $('#with').hidden = onlyStarred && kept.length > 0;
  $('#with-list').replaceChildren(...withOnce().map(shelfItem));
}
$('#only-starred').onclick = () => { onlyStarred = !onlyStarred; fillShelf(); };

async function favourite(s) {
  try {
    const { record } = await handroll.records.update(s.id, { ...s.data, starred: s.data.starred !== true }, s.version);
    Object.assign(s, { data: record.data, version: record.version });
    if (story.id === s.id) showStar();
    if ($('#stories').open) {
      fillShelf();
      [...$('#own-list').querySelectorAll('.star')].find((b) => b.getAttribute('aria-label').endsWith(`: ${filled(s.data.title)}`))?.focus();
    }
  } catch (e) {
    if ($('#stories').open) problem('stories', why(e));
    else $('#said').textContent = why(e);
    await refresh();
  }
}
$('#star').onclick = () => favourite(story);

async function remove(drawer, record, message) {
  try {
    const res = await handroll.records.remove(record.id, record.version);
    await refresh();
    if (story.id === record.id) open(own()[0] ?? withOnce()[0]);
    toast(message, undoOf(res, drawer === 'family' ? restage : undefined));
    return true;
  } catch (e) {
    problem(drawer, why(e));
    return false;
  }
}

// ---------- the family ----------
let editing = null; // { record, data }
const FIELDS = {
  person: [['type', 'Who', PEOPLE], ['skin', 'Skin', SKIN], ['hair', 'Hair colour', HAIR], ['style', 'Hair', STYLES], ['wear', 'Clothes', PAPER]],
  pet: [['type', 'What kind', PETS], ['coat', 'Coat', COAT], ['mark', 'Markings', MARKS], ['coat2', 'Colour of the markings', COAT]],
};
function portrait(c, data) {
  paintFigure(c.getContext('2d'), drawFigure(look(data), 'stand'), c.width, c.height);
}
function fillFamily() {
  $('#figures').hidden = false;
  $('#editor').hidden = true;
  editing = null;
  const ours = mine(figures);
  const on = document.activeElement?.dataset.figure; // drawn again, the list keeps the focus where it was
  $('#figures-say').textContent = ours.length ? 'They star in every story. Tap one to change it.' : `${listed(samples.figures.map((f) => f.data.name))} are standing in. Make your own, and your family stars in every story, the ones that came with Ever After too.`;
  $('#figure-list').replaceChildren(...family().map((f) => {
    const c = make('canvas', { width: 220, height: 250, 'aria-hidden': 'true' });
    portrait(c, f.data);
    const name = make('span', { className: 'name', textContent: f.data.name });
    return make('li', {}, ours.length ? make('button', { type: 'button', 'aria-label': `Change ${f.data.name}`, 'data-figure': f.id, onclick: () => edit(f) }, c, name) : make('div', {}, c, name));
  }));
  if (on) $(`[data-figure="${on}"]`)?.focus();
}
const listed = (names) => new Intl.ListFormat('en').format(names);
const START = { person: { type: 'child', skin: 'honey', hair: 'brown', style: 'bob', wear: 'teal' }, pet: { type: 'cat', coat: 'ginger', coat2: 'cream', mark: 'bib' } };
function edit(record, kind = PETS.includes(record?.data.type) ? 'pet' : 'person') {
  editing = { record, data: { ...START[kind], ...record?.data } };
  const { data } = editing;
  if (record) for (const [key] of FIELDS[kind]) data[key] ??= START[kind][key];
  $('#figures').hidden = true;
  $('#editor').hidden = false;
  $('#editor-remove').hidden = !record;
  const paint = () => portrait($('#preview'), data);
  const field = (id, label, value, props = {}) => [make('label', { for: id, textContent: label }), make('input', { id, value: text(value), maxLength: 80, autocomplete: 'off', ...props, oninput: (e) => { data[id.slice(2)] = e.target.value; } })];
  const choices = FIELDS[kind].map(([key, label, from]) => {
    const swatch = !Array.isArray(from);
    const names = swatch ? Object.keys(from) : from;
    return make('fieldset', { className: swatch ? 'swatches' : 'chips' }, make('legend', { textContent: label }), ...names.map((name) => {
      const input = make('input', { type: 'radio', name: key, value: name, checked: data[key] === name, onchange: () => { data[key] = name; paint(); } });
      if (!swatch) return make('label', {}, input, make('span', { textContent: name === 'none' && key === 'style' ? 'no hair' : name }));
      input.setAttribute('aria-label', name);
      const dot = make('span', { title: name });
      dot.style.backgroundColor = from[name];
      return make('label', {}, input, dot);
    }));
  });
  const glasses = make('input', { type: 'checkbox', checked: data.glasses === true, onchange: (e) => { data.glasses = e.target.checked; paint(); } });
  $('#fields').replaceChildren(
    ...field('f-name', 'Name', data.name, { required: true, maxLength: 30 }),
    ...choices,
    ...(kind === 'person' ? [make('label', { className: 'check' }, glasses, 'Glasses'), ...field('f-age', 'Age', data.age, { maxLength: 20 })] : []),
    ...field('f-loves', kind === 'person' ? 'What do they love?' : 'What should a story know about them?', data.loves, { placeholder: kind === 'person' ? 'Boats, the moon, their blue blanket' : 'Afraid of the vacuum, sleeps in the sink', maxLength: 300 }),
  );
  paint();
  $('#family').scrollTop = 0;
  $('#f-name').focus();
}
$('#add-person').onclick = () => edit(null, 'person');
$('#add-pet').onclick = () => edit(null, 'pet');
$('#editor-cancel').onclick = () => { fillFamily(); $('#add-person').focus(); };
$('#editor-remove').onclick = async () => { const { record } = editing; if (await remove('family', record, `Removed ${record.data.name}`)) { fillFamily(); restage(); $('#add-person').focus(); } };
$('#editor').onsubmit = async (e) => {
  e.preventDefault();
  const { record, data } = editing;
  const kept = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, typeof v === 'string' ? v.trim() : v]).filter(([, v]) => v !== '' && v !== false && v !== undefined));
  if (!kept.name) return problem('family', 'Give them a name first.');
  if (mine(figures).some((f) => f.id !== record?.id && same(f.data.name, kept.name))) return problem('family', `There is already a figure called ${kept.name}. Two in one family need two names, so a story can tell them apart.`);
  try {
    if (record) await handroll.records.update(record.id, kept, record.version);
    else await handroll.records.create('figure', kept);
    $('#family .problem').hidden = true;
    await refresh();
    fillFamily();
    $('#add-pet').focus();
    toast(`${kept.name} is in the book.`);
    restage();
  } catch (err) {
    problem('family', why(err));
  }
};
/** The page again, with the figures as they are now. */
function restage() {
  book.bind();
  show(at);
}

// ---------- tomorrow ----------
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
function askWords() {
  const time = $('#time').value || '18:30';
  $('#ask').value = `In my Handroll app Ever After, read the file writing.md and do what it says. Set up a nightly story: every evening it should be ready by ${time}, ${zone} time. Then write one now from my notes, so I can see how it looks.`;
}
$('#time').oninput = askWords;
$('#copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('#ask').value);
    toast('Copied. Paste the words to your agent.');
  } catch {
    $('#ask').select();
    toast('Copying was refused. The words are selected: copy them from here.');
  }
};
const PUSH = {
  on: ['Notifications are on', 'This device is told when a new story is ready.'],
  off: ['Notify this device', 'One notification an evening, when the story is ready to read.'],
  blocked: ['Notify this device', 'Notifications are blocked for this app. Allow them in this device’s settings, then come back.'],
  unsupported: ['Notify this device', 'This browser cannot be notified. On an iPhone, add the app to the home screen first.'],
};
function sayPush(state) {
  const [label, say] = PUSH[state] ?? PUSH.unsupported;
  $('#push').textContent = label;
  $('#push').setAttribute('aria-pressed', String(state === 'on'));
  $('#push').disabled = state === 'blocked' || state === 'unsupported';
  $('#push-say').textContent = say;
}
$('#push').onclick = async () => {
  try {
    sayPush(await ($('#push').getAttribute('aria-pressed') === 'true' ? handroll.push.disable() : handroll.push.enable()));
  } catch {
    $('#push-say').textContent = 'That did not work. Check your connection and try again.';
  }
};
function fillTomorrow() {
  askWords();
  handroll.push.status().then(sayPush, () => sayPush('unsupported'));
  fillNotes();
}
function fillNotes() {
  $('#notes').replaceChildren(...notes.filter((n) => n.data.used !== true).map((n) => make('li', {}, make('span', { textContent: n.data.text }), make('button', { type: 'button', className: 'quiet', textContent: 'Remove', 'aria-label': `Remove the note: ${n.data.text}`, onclick: async () => { if (await remove('tomorrow', n, 'Note removed')) $('#note').focus(); } }))));
}
$('#note-form').onsubmit = async (e) => {
  e.preventDefault();
  const words = $('#note').value.trim();
  if (!words) return $('#note').focus();
  try {
    await handroll.records.create('note', { text: words, date: today() });
    $('#note').value = '';
    $('#tomorrow .problem').hidden = true;
    await refresh();
    toast('Kept for the next story.');
  } catch (err) {
    problem('tomorrow', why(err));
  }
};

// ---------- turning ----------
$('#next').onclick = () => go(1);
$('#back').onclick = () => go(-1);
$('#aloud').onclick = () => (voice.reading ? hush() : speak());
addEventListener('keydown', (e) => {
  if (e.altKey || e.ctrlKey || e.metaKey || e.target.closest?.('input, textarea, dialog') || !$('#changes').hidden) return;
  if (e.key === 'ArrowRight' || e.key === 'PageDown') go(1);
  else if (e.key === 'ArrowLeft' || e.key === 'PageUp') go(-1);
  else return;
  e.preventDefault();
});
{
  let from = null;
  canvas.addEventListener('pointerdown', (e) => { from = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointermove', (e) => book.lean(e.pointerType === 'mouse' || from ? (e.clientX / innerWidth) * 2 - 1 : 0));
  canvas.addEventListener('pointerup', (e) => {
    if (!from || !$('#changes').hidden) return;
    const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
    from = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) go(dx < 0 ? 1 : -1);
    else if (Math.hypot(dx, dy) < 10) {
      const r = $('#stage').getBoundingClientRect();
      go(e.clientX > r.left + r.width / 2 ? 1 : -1);
    }
  });
  canvas.addEventListener('pointercancel', () => { from = null; });
}
document.addEventListener('visibilitychange', () => (document.hidden ? hush() : book.wake()));

// ---------- keeping up ----------
async function refresh() {
  await load();
  if (story) {
    story = stories.find((s) => s.id && s.id === story.id) ?? story; // the one being read, as it is now
    showStar();
  }
  if ($('#stories').open) fillShelf();
  if ($('#tomorrow').open) fillNotes();
  if ($('#family').open && !editing) fillFamily();
}
handroll.on('change', () => refresh().catch(() => {}));
handroll.on('write-failed', () => toast('A change made while you were offline could not be saved.'));
handroll.on('auth-required', () => toast('This device was signed out of Ever After. Open it from Handroll to sign in again.'));

// ---------- begin ----------
const fonts = [['Young Serif', youngSerif], ['Outfit', outfit]].map(async ([name, base64]) => {
  const font = new FontFace(name, Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)));
  document.fonts.add(await font.load());
});
await Promise.allSettled(fonts);
let trouble = '';
try {
  await load();
} catch {
  trouble = 'Your own stories could not be read just now. They are safe: open Ever After again when you have a signal.';
}
book = canDraw() ? createBook(canvas, { dark: night.matches, still: stillness.matches, cover }) : createFlat(canvas);
night.addEventListener('change', () => book.dress(night.matches));
const asked = new URLSearchParams(location.search).get('story');
const wanted = asked && stories.find((s) => s.id === asked);
if (asked && !wanted && !trouble) trouble = 'That story is not here any more.';
const opening = wanted || own()[0] || withOnce()[0];
document.body.classList.add('ready');
open(opening);
$('#said').textContent = trouble;
const sizes = new ResizeObserver(fit);
sizes.observe(document.documentElement);
sizes.observe($('#text-size'));
narrow.addEventListener('change', () => { hush(); fit(); show(at); });
