// Drawing the page. Every screen is a function that makes its elements anew from the log, and `draw` changes the page to
// match: only what differs, so a button is not taken from under a finger, nor a field from under its cursor.

const NS = 'http://www.w3.org/2000/svg';
const HANDLERS = ['onclick', 'onchange', 'oninput', 'onfocus', 'onblur', 'onkeydown', 'onpointerdown', 'onsubmit'];

function fill(el, props, children) {
  for (const [k, v] of Object.entries(props ?? {})) {
    if (k.startsWith('on')) el[k] = v;
    else if (k === 'value') {
      el.value = v ?? '';
      el.setAttribute('value', v ?? '');
    } else if (v === true) el.setAttribute(k, '');
    else if (v !== false && v !== undefined && v !== null) el.setAttribute(k, v);
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return el;
}
/** An element with its attributes, handlers and children. What a record holds only ever goes in as text. */
export const h = (tag, props, ...children) => fill(document.createElement(tag), props, children);
export const s = (tag, props, ...children) => fill(document.createElementNS(NS, tag), props, children);
export const button = (text, onclick, cls = '', more = {}) => h('button', { type: 'button', class: cls, onclick, ...more }, text);

const DRAWN = {
  train: 'M3 12h18M6.5 6v12M17.5 6v12M9.5 8.5v7M14.5 8.5v7',
  history: 'M4 6h16v14H4zM4 10.5h16M8.5 3v4.5M15.5 3v4.5',
  progress: 'M4 20V13M10 20V9M16 20V12M21 20V4',
  setup: 'M4 7h9m5 0h2M4 17h2m5 0h9M15.5 4.5v5M8.5 14.5v5',
  back: 'M15 4l-8 8 8 8',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  tick: 'M4.5 12.5l5 5L19.5 7',
  plus: 'M12 4v16M4 12h16',
  minus: 'M4 12h16',
  up: 'M12 20V5M5.5 11L12 4.5 18.5 11',
  erase: 'M9 5h12v14H9l-6-7zM12.5 9.5l5 5m0-5l-5 5',
  close: 'M5 5l14 14M19 5L5 19',
  box: 'M4 4h16v16H4z',
  star: 'M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.3L12 17.1 6.4 20.2l1.2-6.3L3 9.6l6.3-.8z',
  play: 'M7 4l13 8-13 8z',
};
export const icon = (name) => s('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true', class: `icon i-${name}` }, s('path', { d: DRAWN[name] }));

const twin = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && a.dataset?.key === b.dataset?.key;

/** What a field was drawn with, before the person changed it. */
const drawnWith = (el) => (el.nodeName === 'SELECT' ? ([...el.options].find((o) => o.hasAttribute('selected'))?.value ?? null) : /^(checkbox|radio)$/.test(el.type) ? el.hasAttribute('checked') : el.getAttribute('value'));

function match(old, fresh) {
  if (old.nodeType !== 1) return void (old.data !== fresh.data && (old.data = fresh.data));
  const field = ['INPUT', 'TEXTAREA', 'SELECT'].includes(old.nodeName);
  // Typed and not yet saved, it stays: a field is only written when the page has something new to say in it.
  const news = field && drawnWith(old) !== drawnWith(fresh);
  const own = old.nodeName === 'DETAILS' ? 'open' : null; // opened and closed by the person
  for (const name of old.getAttributeNames()) if (name !== own && !fresh.hasAttribute(name)) old.removeAttribute(name);
  for (const { name, value } of fresh.attributes) if (name !== own && old.getAttribute(name) !== value) old.setAttribute(name, value);
  for (const k of HANDLERS) old[k] = fresh[k];
  if (field) {
    if (old.nodeName === 'SELECT') draw(old, [...fresh.childNodes]);
    if (news && old !== document.activeElement) {
      old.value = fresh.value;
      old.checked = fresh.checked;
    }
  } else if (!old.classList.contains('error')) draw(old, [...fresh.childNodes]);
}

/** Makes the children of `el` the ones given. */
export function draw(el, fresh) {
  fresh = fresh.flat(3).filter((c) => c instanceof Node);
  let at = el.firstChild;
  for (const node of fresh) {
    let found = at;
    while (found && !twin(found, node)) found = found.nextSibling;
    if (!found) {
      el.insertBefore(node, at);
      continue;
    }
    if (found !== at) {
      // One with a key is moved to its place; without, what is between was taken out.
      if (node.dataset?.key) el.insertBefore(found, at);
      else while (at !== found) at = removed(at);
    }
    match(found, node);
    at = found.nextSibling;
  }
  while (at) at = removed(at);
}
function removed(node) {
  const next = node.nextSibling;
  node.remove();
  return next;
}

// ---- the sheet, and what was just done ----

const sheet = document.getElementById('sheet');
let content = null;
/** Opens a sheet from the bottom. `make` gives its title and what is in it, and is asked again whenever the log changes. */
export function openSheet(make) {
  const swap = sheet.open;
  content = make;
  document.body.append(said);
  sheet.replaceChildren();
  drawSheet();
  if (!swap) sheet.showModal();
  sheet.scrollTop = 0;
}
export function drawSheet() {
  if (!content) return;
  const [title, ...parts] = content();
  if (!content) return;
  draw(sheet, [h('header', { 'data-key': 'head' }, h('h2', { id: 'sheet-title' }, title), h('button', { type: 'button', class: 'square', 'aria-label': 'Close', onclick: closeSheet }, icon('close'))), h('div', { class: 'in' }, parts)]);
}
export function closeSheet() {
  content = null; // at once: what it showed can be gone before the browser says it is closed
  sheet.close();
  document.body.append(said);
}
// Told a moment later, when another can be open already.
sheet.addEventListener('close', () => {
  if (sheet.open) return;
  content = null;
  document.body.append(said);
  sheet.replaceChildren();
});
sheet.addEventListener('click', (e) => e.target === sheet && closeSheet()); // beside it

const said = document.getElementById('said');
let saidFor = 0;
/** One line about what was just done, with a way back where there is one. */
export function say(text, undo, word = 'Undo') {
  clearTimeout(saidFor);
  // A sheet covers the page, and all but itself is out of reach while it is open.
  (sheet.open ? sheet : document.body).append(said);
  said.replaceChildren(h('p', {}, text));
  if (undo) said.append(button(word, () => (say(''), undo())));
  said.hidden = !text;
  if (text) saidFor = setTimeout(() => say(''), undo ? 8000 : 4500);
}
