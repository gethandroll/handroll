// Small tools for the page: elements, drawings, and the message at the bottom.
export const $ = (id) => document.getElementById(id);

/** An element: attributes by name, `on…` handlers, then its children. Text goes in as text. */
export function h(tag, attributes = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'class') el.className = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return el;
}
export const button = (label, onclick, attributes = {}) => h('button', { type: 'button', onclick, ...attributes }, label);

function svg(tag, attributes, ...children) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [name, value] of Object.entries(attributes)) el.setAttribute(name, value);
  el.append(...children);
  return el;
}

/** One shape for each kind of booking and each control, filled, on a grid of 24. */
const SHAPES = {
  flight: 'M2 15.5 22 4l-6 16-4.5-5L8 20v-6.5z',
  train: 'M6 2h12a3 3 0 0 1 3 3v11a3 3 0 0 1-2 2.8L21 22h-3l-1.5-3h-9L6 22H3l2-3.2A3 3 0 0 1 3 16V5a3 3 0 0 1 3-3zm0 3v6h12V5zm1 8.5v2h3v-2zm7 0v2h3v-2z',
  stay: 'M2 4h3v9h17v7h-3v-3H5v3H2zm5 3h4a2 2 0 0 1 2 2v2H7zm8 1h4a3 3 0 0 1 3 3h-7z',
  car: 'M6 4h12l3 7v9h-4v-3H7v3H3v-9zm1.8 3L6.2 11h11.6l-1.6-4zM6 13v2h3v-2zm9 0v2h3v-2z',
  ticket: 'M2 5h20v5a2 2 0 0 0 0 4v5H2v-5a2 2 0 0 0 0-4zm12 2v2h2V7zm0 4v2h2v-2zm0 4v2h2v-2z',
  other: 'M4 2h3v2h14l-4 5 4 5H7v8H4z',
  next: 'M13 3 22 12l-9 9v-6H2V9h11z',
  plan: 'M2 3h20v5H2zm0 7h20v4H2zm0 6h20v5H2z',
  pack: 'M9 2h6a2 2 0 0 1 2 2v3h5v14H2V7h5V4a2 2 0 0 1 2-2zm1 3v2h4V5zM8 13v2h8v-2z',
  trip: 'M12 2a10 10 0 1 1 0 20 10 10 0 0 1 0-20zm5 5-7 3-3 7 7-3z',
  plus: 'M9.5 2h5v7.5H22v5h-7.5V22h-5v-7.5H2v-5h7.5z',
  tick: 'm2 12 4-4 4 4L19 3l4 4-13 13z',
  paper: 'M5 2h9l6 6v14H5zm8 2v5h5z',
  back: 'M11 3 2 12l9 9v-6h11V9H11z',
  close: 'm5 2 7 7 7-7 3 3-7 7 7 7-3 3-7-7-7 7-3-3 7-7-7-7z',
};
export const icon = (name) =>
  svg('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, svg('path', { d: SHAPES[name], fill: 'currentColor', 'fill-rule': 'evenodd' }));

/**
 * The poster's drawing: a horizon that climbs, a sun or moon where it stands in that place's day, and what they travel
 * in on the slope. `hour` is the local hour, 0 to 24; `along` how far they are, 0 to 1.
 */
export function scene(type, hour, along = 0.24) {
  const day = hour >= 6 && hour < 19;
  const turn = day ? (hour - 6) / 13 : ((hour + 5) % 24) / 11;
  const slope = (x) => 134 - x * 0.17;
  // Half behind the slope as it rises and sets, and clear of it at noon.
  const cx = 62 + turn * 262;
  const cy = Math.max(46, slope(cx) - 17 - Math.sin(turn * Math.PI) * 36);
  const x = 20 + along * 300;
  const mark = svg('g', { transform: `translate(${x} ${slope(x + 26) - 52}) rotate(${type === 'flight' ? 0 : -9.6} 26 44) scale(2.2)`, class: 'mark' }, svg('path', { d: SHAPES[type] ?? SHAPES.other, 'fill-rule': 'evenodd' }));
  return svg(
    'svg',
    { viewBox: '0 0 390 138', preserveAspectRatio: 'none', class: 'scene', 'aria-hidden': 'true' },
    svg('g', { class: day ? 'sun' : 'moon' }, svg('circle', { cx, cy, r: 44 }), ...(day ? [] : [svg('circle', { cx: cx + 23, cy: cy - 12, r: 38, class: 'bite' })])),
    svg('path', { d: 'M0 120 390 54v20L0 140z', class: 'stripe' }),
    mark,
    svg('path', { d: 'M0 138 390 72v66z', class: 'land' }),
  );
}

let pen = null;
const widths = new Map();
/** How wide a text is in the heaviest letters, in parts of their size. */
function widthOf(text) {
  if (!widths.has(text)) {
    pen ??= document.createElement('canvas').getContext('2d');
    pen.font = `800 100px ${getComputedStyle(document.documentElement).fontFamily}`;
    widths.set(text, pen.measureText(text).width / 100);
  }
  return widths.get(text);
}
document.fonts.addEventListener('loadingdone', () => widths.clear());
/**
 * Sets the size of a line that must fit its poster whatever it says: as large as `most` hundredths of the width allow, and never
 * wider than the poster is, unless that were smaller than `least`: then it goes on on a second line. `half` is what is after it in letters `small` times as large, such as PM.
 */
export function fit(el, text, { half = '', small = 0.3, most = 34, least = 0, cap = '100rem' } = {}) {
  const wide = widthOf(text) + (half ? widthOf(half) * small + 0.25 : 0);
  el.style.fontSize = `min(${Math.max(least, Math.min(most, 87 / Math.max(wide, 0.1))).toFixed(2)}cqw, ${cap})`;
  return el;
}

let fading;
let offered = []; // the changes the message shown offers to undo
/** Takes the message away: what it offered to undo stands. */
export function hush() {
  clearTimeout(fading);
  offered = [];
  $('toast').replaceChildren();
}
/** Takes back a message about a change that did not come to stand after all. */
export const unsay = (key) => offered.includes(key) && hush();
/** Says something at the bottom, with one thing to do about it. `keys` are the changes it is about. */
export function toast(text, does, label = 'Undo', ms = 8000, keys = []) {
  hush();
  const hide = hush;
  offered = keys;
  $('toast').replaceChildren(h('div', {}, h('span', {}, text), does ? button(label, () => (hide(), does())) : button(icon('close'), hide, { 'aria-label': 'Close message' })));
  fading = setTimeout(hide, ms);
}

export async function copy(text, said) {
  try {
    await navigator.clipboard.writeText(text);
    toast(said, null, '', 3000);
  } catch {
    toast('This phone did not let Jaunt copy. Hold the text to select it.');
  }
}

/** Puts `next` in the place of what `el` holds, unless it says the same: what is being tapped or selected stays. */
export function redraw(el, ...next) {
  const box = el.cloneNode(false);
  box.append(...next.flat(3).filter(Boolean));
  if (el.childNodes.length && el.isEqualNode(box)) return;
  const focus = el.contains(document.activeElement) ? document.activeElement.dataset.key : null;
  el.replaceChildren(...box.childNodes);
  if (focus) el.querySelector(`[data-key="${CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
}
