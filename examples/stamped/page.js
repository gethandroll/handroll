// Small tools for the page: elements, messages, and days in words.

export const $ = (id) => document.getElementById(id);
export const all = (selector, inside = document) => [...inside.querySelectorAll(selector)];

/** An element: attributes by name, `on…` handlers, then its children. */
export function h(tag, attributes = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'class') el.className = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return el;
}
export const button = (label, onclick, attributes = {}) => h('button', { type: 'button', onclick, ...attributes }, label);
export const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** Text put in only when it is other text, so that a status is not said again. */
export const say = (el, text) => {
  if (el.textContent !== text) el.textContent = text;
};

let fading;
/** Puts the message where it hides nothing, each time one comes: the app says where. */
let settleToast = () => {};
export const placeToast = (fn) => (settleToast = fn);
/** A message with what can be done about it: `[label, what it does]`. */
export function toast(text, ...doings) {
  clearTimeout(fading);
  settleToast();
  const el = $('toast');
  const hide = () => el.replaceChildren();
  el.replaceChildren(h('div', {}, h('span', {}, text), ...doings.map(([label, fn]) => button(label, () => (hide(), fn())))));
  // It comes up where fingers are tapping the map: until they have had time to stop, a tap goes to what lies under it.
  const box = el.firstChild;
  box.inert = true;
  setTimeout(() => (box.inert = false), 450);
  fading = setTimeout(hide, doings.length ? 9000 : 5000);
}
export const hush = () => {
  clearTimeout(fading);
  $('toast').replaceChildren();
};

// ---- days ----

const LOCALE = navigator.language;
const MONTHS = ['en', LOCALE].map((locale) =>
  Array.from({ length: 12 }, (_, i) => ['long', 'short'].map((month) => new Intl.DateTimeFormat(locale, { month, timeZone: 'UTC' }).format(Date.UTC(2024, i, 1)).toLowerCase().replace('.', ''))),
);
const monthOf = (word) => {
  const w = word.toLowerCase().replace('.', '');
  for (const list of MONTHS) {
    const i = list.findIndex((names) => names.includes(w) || (w.length > 2 && names[0].startsWith(w)));
    if (i >= 0) return String(i + 1).padStart(2, '0');
  }
  return null;
};

const two = (n) => String(n).padStart(2, '0');
/**
 * The days typed, as they are kept: "2019", "May 2019", "03/2021", "14 May 2019", "May 14, 2019", "2019-05-14", and
 * "2018-2019" for a stay over a new year. `{ days }`, or `{ why }` it cannot be told: "05/06/2019" is one day in London and
 * another in New York.
 */
export function typedDays(text) {
  const t = text.trim();
  const never = { why: 'Enter a year or a date, like 2019 or 14 May 2019.' };
  if (/^\d{4}(-\d\d){0,2}$/.test(t)) return { days: [t] };
  let m = /^(\d{4})\s*[-–/]\s*(\d{4})$/.exec(t);
  if (m) return Number(m[2]) === Number(m[1]) + 1 ? { days: [m[1], m[2]] } : { why: 'Add each year you were there by itself.' };
  m = /^(\d{1,2})[./-](\d{4})$/.exec(t) ?? /^(\d{4})[./](\d{1,2})$/.exec(t);
  if (m) {
    const [year, month] = m[1].length === 4 ? [m[1], m[2]] : [m[2], m[1]];
    return { days: [`${year}-${two(month)}`] };
  }
  m = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/.exec(t);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a > 12 && b <= 12) return { days: [`${m[3]}-${two(b)}-${two(a)}`] };
    if (b > 12 && a <= 12) return { days: [`${m[3]}-${two(a)}-${two(b)}`] };
    if (a === b) return { days: [`${m[3]}-${two(a)}-${two(b)}`] };
    return { why: 'Write the month as a word, like 5 June 2019: these numbers can be read two ways.' };
  }
  const [, d = '', name, y] = /^(?:(\d{1,2})\.?\s+)?(\p{L}+)\.?\s+(\d{4})$/u.exec(t) ?? [];
  const [, name2, d2, y2] = /^(\p{L}+)\.?\s+(\d{1,2}),?\s+(\d{4})$/u.exec(t) ?? [];
  const month = monthOf(name ?? name2 ?? '');
  if (!month) return never;
  const day = d || d2;
  return { days: [`${y ?? y2}-${month}${day ? `-${two(day)}` : ''}`] };
}

/** "2019", "May 2019" or "14 May 2019", as the person's language writes it. */
export function spoken(day) {
  const [y, m, d] = day.split('-').map(Number);
  if (!m) return day;
  return new Intl.DateTimeFormat(LOCALE, { year: 'numeric', month: d ? 'short' : 'long', ...(d && { day: 'numeric' }), timeZone: 'UTC' }).format(Date.UTC(y, m - 1, d || 1));
}
