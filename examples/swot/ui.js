// Small tools for the pages: elements, messages, sheets, and a card's side drawn from its text.
import { handroll } from '/_handroll/client.js';
import { partsOf, plain } from './text.js';

export const $ = (id) => document.getElementById(id);

/** An element: attributes by name, `on…` handlers, then its children. */
export function h(tag, attributes = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'class') el.className = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
export const button = (label, onclick, attributes = {}) => h('button', { type: 'button', onclick, ...attributes }, label);

const ICONS = {
  close: 'M6 6l12 12M18 6L6 18',
  back: 'M14.5 5.5L8 12l6.5 6.5',
  undo: 'M8.5 5L4 9.5 8.5 14M4.5 9.5h9a5.5 5.5 0 0 1 0 11H9',
  pen: 'M5 19l1-4.5L16.5 4 20 7.5 9.5 18zM14 6.5l3.5 3.5',
  plus: 'M12 5v14M5 12h14',
  play: 'M8 5.5v13l10.5-6.5z',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.5v5M9 14.5v5',
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

const plural = new Intl.PluralRules('en');
const number = new Intl.NumberFormat('en');
export const say = (n) => number.format(n);
export const count = (n, one, many) => `${say(n)} ${plural.select(n) === 'one' ? one : many}`;
export const cardsOf = (n) => count(n, 'card', 'cards');
const date = (options) => new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' });
const [NEAR, FAR, WEEKDAY] = [date({ weekday: 'short', day: 'numeric', month: 'short' }), date({ day: 'numeric', month: 'short', year: 'numeric' }), date({ weekday: 'short' })];
const DAY = 86_400_000;
export const weekday = (day) => WEEKDAY.format(day * DAY);
/** A study day in words, seen from today. */
export const dayWords = (day, today) => (day <= today ? 'today' : day === today + 1 ? 'tomorrow' : (day - today < 200 ? NEAR : FAR).format(day * DAY));

// ---- messages ----

let fading;
export function toast(text, undo) {
  clearTimeout(fading);
  const hide = () => $('toast').replaceChildren();
  const act = async () => {
    hide();
    try {
      await undo();
    } catch (error) {
      toast(wrong(error));
    }
  };
  // A sheet covers the page, and what is under it: a message then stands in the sheet.
  ([...document.querySelectorAll('dialog[open]')].at(-1) ?? document.body).append($('toast'));
  $('toast').replaceChildren(h('div', {}, h('span', {}, text), undo ? button('Undo', act) : button(icon('close'), hide, { class: 'bare', 'aria-label': 'Close message' })));
  fading = setTimeout(hide, undo ? 8000 : 5000);
}
/** What went wrong, for the person. */
export function wrong(error) {
  if (error?.code === 'offline' || (error?.status === 0 && error.code !== 'expired')) return 'There is no connection. Try again when there is.';
  if (error?.status === 429) return 'Handroll takes 120 changes a minute. Wait a minute and try again.';
  if (error?.code === 'stale') return 'This changed on another device. Look at it again.';
  return error?.message || 'That did not work. Try again.';
}

// ---- sheets ----

/** Opens a sheet from the bottom and gives its dialog. It is taken away when it closes. */
export function sheet(title, ...content) {
  const box = h('dialog', { 'aria-labelledby': 'sheetTitle' }, h('header', {}, h('h2', { id: 'sheetTitle' }, title), button(icon('close'), () => box.close(), { 'aria-label': 'Close' })), ...content);
  box.addEventListener('close', () => {
    if (box.contains($('toast'))) document.body.append($('toast'));
    box.remove();
    // What opened it may have been drawn again meanwhile.
    if (document.activeElement === document.body) $('view').focus({ preventScroll: true });
  });
  // A tap beside the sheet closes it, unless something is being typed in it.
  box.addEventListener('click', (e) => e.target === box && !box.querySelector('textarea') && box.close());
  document.body.append(box);
  box.showModal();
  return box;
}

// ---- a card's side ----

const player = new Audio();
let playing = null;
player.addEventListener('ended', () => playing?.removeAttribute('data-on'));
export function hush() {
  player.pause();
  playing?.removeAttribute('data-on');
  playing = null;
}
function play(el, id) {
  hush();
  player.src = handroll.files.url(id);
  playing = el;
  el.dataset.on = '';
  // Refused before the first tap, or a kind of sound this browser does not know.
  player.play().catch((error) => {
    el.removeAttribute('data-on');
    if (error.name === 'NotSupportedError') el.replaceChildren('This sound cannot be played here');
  });
}

/** A side as it is shown: its words, pictures and sounds in their places. */
export function sideOf(text, attributes = {}) {
  const length = plain(text).length;
  const size = length > 110 || text.split('\n').length > 5 ? 'long' : length <= 22 ? 'short' : '';
  const el = h('div', { ...attributes, class: `side ${size} ${attributes.class ?? ''}`, dir: 'auto' });
  for (const part of partsOf(text)) {
    if (part.text) el.append(part.text);
    else if (part.bold) el.append(h('strong', {}, part.bold));
    else if (part.picture) {
      const { picture } = part;
      const img = h('img', { src: handroll.files.url(picture), alt: 'Picture on this card' });
      img.addEventListener('error', () => img.replaceWith(h('span', { class: 'lost' }, navigator.onLine ? 'The picture is missing.' : 'The picture shows once you are online.')));
      el.append(img);
    } else {
      const listen = h('button', { type: 'button', class: 'sound', 'aria-label': 'Play the sound' }, icon('play'));
      listen.addEventListener('click', (e) => (e.stopPropagation(), play(listen, part.sound)));
      el.append(listen);
    }
  }
  return el;
}
/** Plays the first sound of a side just shown. */
export const playFirst = (el) => el.querySelector('.sound')?.click();
