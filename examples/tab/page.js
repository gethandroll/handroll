// Small tools for the page: elements, drawings, and putting a new page in place of the old one without losing the
// person's place in it.
import { figures } from './figures.js';
import { money, moneyParts } from './money.js';

/** An element: attributes by name, `on…` handlers, `key` to find it again after a redraw, then its children. */
export function h(tag, attributes = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'class') el.className = value;
    else if (name === 'key') el.dataset.key = value;
    else if (name === 'value') el.value = value;
    else if (name === 'checked') el.checked = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return el;
}
export const button = (label, onclick, attributes = {}) => h('button', { type: 'button', onclick, ...attributes }, label);

/** An amount as a picture, with its words for those who cannot see it. */
export const amount = (n, currency, options = {}) => h('span', { class: `amount ${options.class ?? ''}` }, figures(moneyParts(n, currency, options), currency), h('span', { class: 'hide' }, money(n, currency, options)));

const ICONS = {
  back: 'M15 4 7 12l8 8',
  close: 'M5 5l14 14M19 5 5 19',
  plus: 'M12 4v16M4 12h16',
  erase: 'M9 5h12v14H9L2 12zM12 9.5l5 5M17 9.5l-5 5',
  more: 'M4 6h16M4 12h16M4 18h16',
  check: 'M4 12.5l5.5 5.5L20 6.5',
  arrow: 'M4 12h15M13 5.5l6.5 6.5-6.5 6.5',
  down: 'M5 9l7 7 7-7',
};
export function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  path.setAttribute('d', ICONS[name]);
  svg.append(path);
  return svg;
}

/**
 * Puts `next` where `old` is. What has the focus keeps it, with its cursor, and what was scrolled stays where it was, as
 * long as it is still there: found by its `key`.
 */
export function replace(old, next) {
  const at = document.activeElement;
  const key = old.contains(at) ? at.closest('[data-key]')?.dataset.key : null;
  const cursor = key && typeof at.selectionStart === 'number' ? [at.selectionStart, at.selectionEnd] : null;
  const scrolled = [...old.querySelectorAll('[data-scroll]')].map((el) => [el.dataset.scroll, el.scrollTop, el.scrollLeft]);
  old.replaceWith(next);
  for (const [name, top, left] of scrolled) {
    const el = next.querySelector(`[data-scroll="${name}"]`);
    if (el) Object.assign(el, { scrollTop: top, scrollLeft: left });
  }
  if (!key) return;
  const same = next.querySelector(`[data-key="${CSS.escape(key)}"]`);
  same?.focus({ preventScroll: true });
  if (cursor && typeof same?.selectionStart === 'number') same.setSelectionRange(...cursor);
}

// ---- messages ----

let fading;
export const hush = () => document.getElementById('toast').replaceChildren();
/** Says something for a while, with a way to take it back when there is one. */
export function toast(text, action, label = 'Undo') {
  clearTimeout(fading);
  const box = document.getElementById('toast');
  box.replaceChildren(h('div', { class: 'toast' }, h('p', {}, text), action ? button(label, () => (hush(), action())) : button(icon('close'), hush, { 'aria-label': 'Close message' })));
  fading = setTimeout(hush, action ? 9000 : 5000);
}

/** Hands text to the phone's share sheet, or to the clipboard where there is none. Says what it did, or null when the person gave up. */
export async function share(text, title) {
  if (navigator.share) {
    try {
      await navigator.share({ title, text });
      return null;
    } catch (error) {
      if (error.name === 'AbortError') return null;
    }
  }
  return copy(text);
}
export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return 'Copied.';
  } catch {
    return 'This browser does not let the app copy. Select the text and copy it.';
  }
}
export function download(text, name) {
  const link = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' })), download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
