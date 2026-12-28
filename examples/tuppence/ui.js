// The small parts every screen is made of. What a record holds only ever goes in as text.
import { icon } from './icons.js';

export const $ = (id) => document.getElementById(id);

/** An element with its properties and children. */
export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') el.className = v;
    else if (k === 'key') el.dataset.key = v;
    else if (k === 'value') el.value = v;
    else if (k.startsWith('on')) el[k] = v;
    else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v !== undefined && v !== null) el.setAttribute(k, v);
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return el;
}
export const button = (text, onclick, cls = '', more = {}) => h('button', { type: 'button', class: cls, onclick, ...more }, text);
export const iconButton = (name, label, onclick, more = {}) => h('button', { type: 'button', class: 'plain', 'aria-label': label, onclick, ...more }, icon(name));

/** Puts new children in an element. The button that had the focus has it again, if it is still there. */
export function fill(el, ...children) {
  const held = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  el.replaceChildren(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  if (held) [...el.querySelectorAll('[data-key]')].find((b) => b.dataset.key === held)?.focus({ preventScroll: true });
}

/** A category's or an account's picture on its own colour. */
export const mark = ({ picture, ink = 9 }, cls = '') => h('span', { class: `mark ink${ink} ${cls}` }, icon(picture));

let n = 0;
/** A field with its label, and a line for what is wrong with it. */
export function field(label, input, hint) {
  const id = input.id || (input.id = `f${++n}`);
  return h('div', { class: 'field' }, h('label', { for: id }, label), input, hint && h('p', { class: 'hint' }, hint));
}
export const select = (options, value, onchange) => {
  const el = h('select', { onchange }, options.map((o) => (o.options ? h('optgroup', { label: o.label }, o.options.map(([v, t]) => h('option', { value: v }, t))) : h('option', { value: o[0] }, o[1]))));
  el.value = value ?? '';
  if (el.selectedIndex < 0) el.selectedIndex = 0;
  return el;
};
/** A few choices side by side, one of them on. */
export function choice(label, options, value, onpick) {
  const el = h('div', { class: 'choice', role: 'group', 'aria-label': label });
  const draw = (now) => fill(el, options.map(([v, t]) => button(t, () => (draw(v), onpick(v)), '', { 'aria-pressed': String(v === now), key: v })));
  draw(value);
  return el;
}
export function complain(input, words) {
  const box = input.closest('.field, .part') ?? input.parentElement;
  if (!box) return; // a field this entry has no use for
  box.querySelector('.error')?.remove();
  input.removeAttribute('aria-invalid');
  if (!words) return;
  const id = `${input.id}-error`;
  box.append(h('p', { class: 'error', id }, words));
  input.setAttribute('aria-invalid', 'true');
  input.setAttribute('aria-describedby', id);
  input.focus();
}

// ---- sheets ----

// A sheet that opens or closes puts other buttons under the same thumb: the second tap of two, on the same spot, lands
// on nothing. Only that one: a tap anywhere else says that the person has moved on.
let last = null; // where the last tap was
let guarded = null; // the spot of the tap that opened or closed a sheet, and when
const swap = () => (guarded = last && { spot: last, at: performance.now() });
addEventListener(
  'click',
  (e) => {
    const spot = e.detail ? [e.clientX, e.clientY] : null; // none for a key, or for what a screen reader presses
    const again = spot && guarded && performance.now() - guarded.at < 350 && Math.hypot(spot[0] - guarded.spot[0], spot[1] - guarded.spot[1]) < 24;
    guarded = null;
    last = again ? null : spot;
    if (!again) return;
    e.stopPropagation();
    e.preventDefault();
  },
  true,
);

/** Opens a sheet, over the one that may be open. `close()` takes it away; so do Escape, the cross and a tap beside it, which offer to go back to what was typed. */
export function sheet(title, build) {
  const id = `s${++n}`;
  const box = h('dialog', { 'aria-labelledby': id });
  let typed = false;
  let left = false; // closed by the person, not by what they saved
  // The guard is set with the tap itself: `close` as an event comes later, after another tap perhaps.
  const close = () => {
    if (!box.open) return;
    box.close();
    place();
    swap();
  };
  const leave = () => {
    left = true;
    close();
  };
  const body = h('div', { class: 'body' });
  box.append(h('header', {}, h('h2', { id }, title), iconButton('close', 'Close', leave)), body);
  const open = () => {
    left = false;
    document.body.append(box);
    box.showModal();
    place();
    swap();
  };
  // A file chooser that is closed says `cancel` too.
  box.oncancel = (e) => {
    if (e.target === box) left = true;
  };
  box.onclose = () => {
    place();
    box.remove();
    if (left && typed) toast('Closed without saving.', ['Go back', open]);
  };
  let pressed = null;
  box.onpointerdown = (e) => (pressed = e.target);
  // In braces: a handler that gives back false cancels the click, and with it every button that saves a form.
  box.onclick = (e) => {
    if (e.target === box && pressed === box) leave();
  };
  // What was wrong with a field is not said any longer once it is changed.
  body.addEventListener('input', (e) => {
    typed = true;
    (e.target.closest('.field, .part') ?? e.target.parentElement).querySelector('.error')?.remove();
    e.target.removeAttribute('aria-invalid');
  });
  build(body, close);
  open();
  return close;
}
/** Asks before what cannot be taken back. `answers` are `[words, fn, class]`. */
export const ask = (title, text, answers) => sheet(title, (body, close) => body.append(h('p', {}, text), h('div', { class: 'acts' }, answers.map(([words, fn, cls]) => button(words, () => (close(), fn()), cls)), button('Cancel', close))));

// ---- what was just done ----

let until = 0;
/**
 * What is said has a place of its own on every screen, and lies over nothing: the head of the sheet that is open, the
 * line of the pad where that shows, and else a strip on top of the tabs.
 */
let held = 0; // how wide the screen was then
export function place() {
  const box = $('toast');
  const said = $('said');
  const to = [...document.querySelectorAll('dialog[open] > header')].at(-1) ?? (said.offsetParent ? said : document.body);
  if (box.parentElement !== to) to.append(box);
  // The pad's line stays as high as it got until the pad is left: the keys do not move under a thumb when the words go.
  if (to !== said || held !== innerWidth) said.style.minHeight = '';
  if (to === said) said.style.minHeight = `${said.offsetHeight}px`;
  held = innerWidth;
  strip();
}
/** The page ends that much higher, so that its last line scrolls clear of the strip. */
const strip = () => document.documentElement.style.setProperty('--strip', `${$('toast').offsetHeight}px`);
new ResizeObserver(strip).observe($('toast'));
export function hush() {
  clearTimeout(until);
  fill($('toast'));
}
/** The line that says what happened, with at most a few things to do about it. It goes after a while, or with the next. */
export function toast(text, ...acts) {
  const drop = hush;
  drop();
  place();
  const line = h('div', {}, h('p', {}, text), acts.filter(Boolean).map(([words, fn]) => button(words, () => (drop(), fn()))));
  fill($('toast'), line);
  place();
  if (!line.closest('body > #toast')) line.scrollIntoView({ block: 'nearest', behavior: 'instant' }); // with large text the pad is longer than the screen, and the head of a sheet scrolls
  until = setTimeout(drop, acts.length ? 9000 : 5000);
}

/** Gives a file to the person: to the share sheet of a phone that has one, else to the downloads. */
export async function hand(file) {
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] });
    } catch (error) {
      if (error.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const link = h('a', { href: url, download: file.name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  toast(`${file.name} is with your downloads.`);
}
