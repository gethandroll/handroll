// Small tools for the page: elements, redrawing without losing a tap or a word, messages and sheets.

export const $ = (id) => document.getElementById(id);
const SVG = new Set(['svg', 'path', 'g']);

/** An element: attributes by name, `key` to know it by at the next drawing, then its children. Text only ever goes in as text. */
export function h(tag, attributes = {}, ...children) {
  const el = SVG.has(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    if (name === 'key') el.dataset.key = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat(3).filter((c) => c || c === 0));
  return el;
}

/**
 * Makes what `old` holds the same as `children`, keeping each element that is still there. An element replaced between
 * a finger's going down and coming up loses the tap, and one replaced while it has the focus loses that.
 */
export function draw(old, ...children) {
  const byKey = new Map([...old.children].filter((el) => el.dataset.key).map((el) => [el.dataset.key, el]));
  let at = old.firstChild;
  for (const node of children.flat(3).filter(Boolean)) {
    const fresh = typeof node === 'string' ? document.createTextNode(node) : node;
    const key = fresh.dataset?.key;
    let kept = key ? byKey.get(key) : at;
    if (kept && (kept.nodeName !== fresh.nodeName || kept.dataset?.key !== key)) kept = undefined;
    if (!kept) {
      old.insertBefore(fresh, at);
      continue;
    }
    if (kept === at) at = at.nextSibling;
    else old.insertBefore(kept, at);
    if (kept.nodeType === 3) {
      if (kept.data !== fresh.data) kept.data = fresh.data;
      continue;
    }
    // Open or closed, and what a canvas shows, is for the page to say.
    const own = { DETAILS: ['open'], CANVAS: ['width', 'height', 'style'], INPUT: ['aria-invalid', 'aria-describedby'] }[kept.nodeName] ?? [];
    for (const name of kept.getAttributeNames()) if (!own.includes(name) && !fresh.hasAttribute(name)) kept.removeAttribute(name);
    for (const { name, value } of fresh.attributes) if (!own.includes(name) && kept.getAttribute(name) !== value) kept.setAttribute(name, value);
    // What is in it is somebody else's to draw.
    if (!('own' in (fresh.dataset ?? {}))) draw(kept, Array.from(fresh.childNodes));
  }
  while (at) {
    const gone = at;
    at = at.nextSibling;
    gone.remove();
  }
}

const DRAWN = {
  shelf: 'M3 20h18M5 20V6h4v14M9 20V4h4v16M14.5 8.2l3.4-.9L21 19',
  pile: 'M4 20h16M6 16h13v4M4 12h13v4H4zM7 8h12v4M5 4h12v4H5z',
  add: 'M12 4v16M4 12h16',
  year: 'M4 20V11h4v9M10 20V4h4v16M16 20v-6h4v6M2.5 20h19',
  find: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L21 21',
  order: 'M4 7h16M4 12h11M4 17h6',
  far: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  near: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  close: 'M5 5l14 14M19 5L5 19',
  left: 'M15 4l-8 8 8 8',
};
export const icon = (name) => h('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: `icon i-${name}` }, h('path', { d: DRAWN[name] }));
/** A button that does `act`, with `id` to do it to. Clicks are heard by the page as a whole. */
export const button = (label, act, more = {}) => h('button', { type: 'button', 'data-do': act, ...more }, label);

// ---- messages ----

let fading;
/** Says what was just done, with up to two things to do about it, each `[words, what to do]`. */
export function toast(text, ...ways) {
  clearTimeout(fading);
  const box = $('toast');
  // All but an open sheet is out of reach, so a message goes into it.
  (document.querySelector('dialog[open]') ?? document.body).append(box);
  const hide = () => (box.replaceChildren(), document.body.append(box));
  const buttons = [...ways, ['Close']].map(([label, act]) => {
    const b = h('button', { type: 'button', ...(label === 'Close' && { class: 'square', 'aria-label': 'Close the message' }) }, label === 'Close' ? icon('close') : label);
    b.onclick = () => (hide(), act?.());
    // It comes up under a thumb that may tap twice: for a moment it takes no taps.
    b.disabled = true;
    setTimeout(() => (b.disabled = false), 700);
    return b;
  });
  box.replaceChildren(h('div', {}, h('span', {}, text), h('span', { class: 'ways' }, buttons)));
  fading = setTimeout(hide, ways.length ? 9000 : 5000);
}

// ---- sheets ----

export function openSheet(id) {
  const sheet = $(id);
  if (!sheet.open) sheet.showModal();
  sheet.scrollTop = 0;
  return sheet;
}
export const closeSheet = (id) => $(id).close();
export const openNow = () => document.querySelector('dialog[open]');
/** `closed(id)` is told when a sheet has gone, however that came about. */
export function setUpSheets(closed) {
  for (const sheet of document.querySelectorAll('dialog')) {
    sheet.addEventListener('close', () => {
      if (sheet.contains($('toast'))) document.body.append($('toast'));
      closed(sheet.id);
    });
    // A tap beside it closes it, but not a finger that slid out of it.
    let outside = false;
    sheet.addEventListener('pointerdown', (e) => (outside = e.target === sheet));
    sheet.addEventListener('click', (e) => outside && e.target === sheet && sheet.close());
  }
  // The keyboard of an iPhone lies over the page: sheets stand on top of it.
  const view = window.visualViewport ?? { height: innerHeight, offsetTop: 0 };
  const lift = () => {
    document.documentElement.style.setProperty('--keys', `${Math.max(0, Math.round(innerHeight - view.height - view.offsetTop))}px`);
    document.documentElement.classList.toggle('tight', view.height < 480);
  };
  lift();
  view.addEventListener?.('resize', lift);
  view.addEventListener?.('scroll', lift);
}

/** Says what is wrong beside the field it is about, or, with no words, that nothing is any more. */
export function fail(field, words) {
  const error = $(`${field.id}-error`);
  if (!error) return;
  error.textContent = words ?? '';
  if (words) {
    field.setAttribute('aria-invalid', 'true');
    field.setAttribute('aria-describedby', error.id);
  } else {
    field.removeAttribute('aria-invalid');
    field.removeAttribute('aria-describedby');
  }
}
