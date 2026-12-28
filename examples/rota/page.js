// Small tools for the page: elements, the message at the bottom, the sheets, and taps that mean what was under the finger.

export const $ = (id) => document.getElementById(id);

/** An element: attributes by name, `on…` handlers, `key` to give the focus back after a redraw, then its children. */
export function h(tag, attributes, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'class') el.className = value;
    else if (name === 'key') el.dataset.key = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  return el;
}
export const button = (label, onclick, attributes = {}) => h('button', { type: 'button', onclick, ...attributes }, label);
/** For readers of the page by ear, where a picture says it to the eye. */
export const aside = (text) => h('span', { class: 'aside' }, text);

/** Draws `children` in `el` again. The focus stays on the button that had it, by its `key`. */
export function redraw(el, ...children) {
  const was = el.contains(document.activeElement) ? document.activeElement : null;
  const key = was?.dataset.key;
  const at = was instanceof HTMLInputElement ? was.selectionEnd : null;
  el.replaceChildren(...children.flat(9).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
  const now = key && [...el.querySelectorAll('[data-key]')].find((b) => b.dataset.key === key);
  now?.focus({ preventScroll: true });
  if (now && at !== null) now.setSelectionRange(at, at);
}

// ---- taps ----

// A list drawn again between a finger going down and up would lose the tap, or give it to what moved under it. So nothing
// is drawn while one is down, and for a moment after a list has moved by itself, Done does nothing.
let down = false;
let waiting = null;
let movedAt = -1e9;
/** Runs `draw` now, or once the finger that is down has let go. */
export function whenFree(draw) {
  if (down) waiting = draw;
  else draw();
}

// A second tap of a double tap comes down on whatever the first one has put there: another chore's Done, a tab, a button of
// a sheet that has just opened. It was meant for what was there before, so it does nothing.
const SECOND = 500;
let first = null; // the last tap: when, where, and on what
let second = false;
const on = (e) => e.target.closest?.('button, a, label, summary, select, input, textarea') ?? e.target;
const again = (e) => {
  if (!first || performance.now() - first.at > SECOND || Math.hypot(e.clientX - first.x, e.clientY - first.y) > 40) return false;
  const el = on(e);
  return el !== first.el && !(el.dataset?.key && el.dataset.key === first.key) && !first.el.contains(el) && !el.contains?.(first.el);
};
addEventListener('pointerdown', (e) => (second = again(e)), true);
for (const type of ['mousedown', 'click'])
  addEventListener(
    type,
    (e) => {
      if (!e.detail || !e.isTrusted) return; // the keyboard, or the field of a label that was tapped
      if (second) {
        e.preventDefault();
        e.stopImmediatePropagation();
      } else if (type === 'click') {
        const el = on(e);
        first = { at: performance.now(), x: e.clientX, y: e.clientY, el, key: el.dataset?.key };
      }
    },
    true,
  );
const free = () =>
  setTimeout(() => {
    down = false;
    const draw = waiting;
    waiting = null;
    draw?.();
  }, 0);
addEventListener('pointerdown', () => (down = true), true);
addEventListener('pointerup', free, true);
addEventListener('pointercancel', free, true);
export const listMoved = () => (movedAt = performance.now());
/** Whether what is under the finger has been there long enough to have been meant. */
export const meant = () => performance.now() - movedAt > 450;

export const calm = matchMedia('(prefers-reduced-motion: reduce)');

// ---- the message at the bottom ----

let fading = 0;
/** Says what was just done, with buttons that take it back or change it. It stays while somebody is on it. */
export function say(parts, { buttons = [], stay = 9000 } = {}) {
  const box = $('said');
  clearTimeout(fading);
  redraw($('said-text'), typeof parts === 'string' ? h('p', {}, parts) : parts);
  redraw($('said-do'), buttons);
  box.dataset.on = '';
  if (!calm.matches) box.animate([{ translate: '0 110%' }, { translate: '0 0' }], { duration: 220, easing: 'cubic-bezier(.2,.9,.3,1)' });
  const fade = () => {
    clearTimeout(fading);
    fading = setTimeout(() => (box.matches(':focus-within') || box.matches(':hover') ? fade() : hush()), stay);
  };
  fade();
}
export function hush() {
  clearTimeout(fading);
  delete $('said').dataset.on; // out of sight and still in the page: a reader hears words put in it only then
  $('said-text').replaceChildren();
  $('said-do').replaceChildren();
}

// ---- sheets ----

// A sheet is a step of its own for the phone's Back, which then closes it and leaves the app open. Closed in another way, the
// step is taken back once it is sure that no other sheet follows.
let leaving = false;
const step = () => !history.state?.sheet && history.pushState({ sheet: true }, '');
function unstep() {
  setTimeout(() => {
    if ($('sheet').open || !history.state?.sheet) return;
    leaving = true;
    history.back();
  });
}
addEventListener('popstate', () => {
  if (!leaving) return $('sheet').open && $('sheet').close();
  leaving = false;
  if ($('sheet').open) step(); // opened while the step before it was going
});

let closing = null; // what the open sheet does when it is closed by hand
let ending = null; // and when its work is done
/** Whether a sheet is open, and which. */
export const openSheet = () => ($('sheet').open ? $('sheet').dataset.name : null);
/**
 * Shows a sheet: `title`, its body, and the buttons at its foot. `closed` runs when it is closed by hand or another one takes
 * its place, `done` when a button in it has finished its work.
 */
export function sheet(name, title, body, { foot = [], closed = null, done = null, tint = null } = {}) {
  const box = $('sheet');
  const again = box.open && box.dataset.name === name;
  const top = again ? $('sheet-body').scrollTop : 0;
  if (box.open && !again) {
    const then = closing;
    closing = null;
    then?.();
  }
  closing = closed;
  ending = done;
  box.dataset.name = name;
  if (tint) box.dataset.c = tint;
  else delete box.dataset.c;
  redraw($('sheet-title'), title);
  redraw($('sheet-body'), body);
  redraw($('sheet-foot'), foot);
  $('sheet-foot').hidden = !foot.length;
  if (!box.open) {
    box.showModal();
    step();
    $('sheet-title').focus({ preventScroll: true });
    if (!calm.matches) box.animate([{ translate: '0 40px', opacity: 0.3 }, { translate: '0 0', opacity: 1 }], { duration: 200, easing: 'ease-out' });
  }
  $('sheet-body').scrollTop = top;
}
/** Closes the sheet as done with. */
export function finish() {
  const then = ending;
  closing = ending = null;
  then?.();
  if ($('sheet').open) $('sheet').close();
}
/** Puts a sheet away with nothing done: what was typed in it stays written down. */
export function putAway() {
  closing = ending = null;
  if ($('sheet').open) $('sheet').close();
}
export function setUpSheet() {
  const box = $('sheet');
  $('sheet-close').onclick = () => box.close();
  if (history.state?.sheet) history.replaceState(null, ''); // opened again with a sheet that is not there any more
  box.addEventListener('close', () => {
    unstep();
    const then = closing;
    closing = ending = null;
    then?.();
  });
  // A tap beside the sheet closes it. The press must begin there: selecting text can end outside.
  let outside = false;
  box.addEventListener('pointerdown', (e) => (outside = e.target === box));
  box.addEventListener('click', (e) => outside && e.target === box && box.close());
}

// ---- fields ----

/** A field with its label above it, and room for what is wrong with it below. */
export function labelled(label, control, hint) {
  const id = (control.id ||= `f-${label.toLowerCase().replace(/[^a-z]+/g, '-')}`);
  if (hint) control.setAttribute('aria-describedby', `${id}-hint`);
  return h('div', { class: 'field-row' }, h('label', { for: id }, label), control, hint && h('p', { class: 'hint', id: `${id}-hint` }, hint));
}
/** Says that a text is too long, and how long it may be, rather than cutting it off as it is typed. True when it is. */
export function tooLong(control, most) {
  const n = control.value.trim().length;
  if (n > most) wrong(control, `At most ${most} characters: this has ${n}.`);
  return n > most;
}
/** One of several, as tiles: native radio buttons, so arrows and readers work. `options` are `[value, label, picture]`. */
export function choice(legend, name, options, value, onchange, className = '') {
  return h(
    'fieldset',
    { class: `choice ${className}` },
    h('legend', {}, legend),
    h(
      'div',
      {},
      options.map(([v, label, art, more]) =>
        h('label', { ...more }, h('input', { type: 'radio', name, value: v, checked: v === value, onchange: () => onchange(v) }), h('span', {}, art, h('b', {}, label))),
      ),
    ),
  );
}
/** Says something in the open sheet itself: the message at the bottom is behind it. */
export function warn(text) {
  $('sheet-warn')?.remove();
  $('sheet-body').prepend(h('p', { class: 'wrong', id: 'sheet-warn', role: 'alert' }, text));
  $('sheet-body').scrollTop = 0;
}
/** Says what is wrong beside the field it is about, and puts the focus there. */
export function wrong(control, text) {
  const id = `${control.id}-wrong`;
  document.getElementById(id)?.remove();
  control.after(h('p', { class: 'wrong', id, role: 'alert' }, text));
  control.setAttribute('aria-invalid', 'true');
  control.setAttribute('aria-describedby', id);
  control.addEventListener(
    'input',
    () => {
      control.removeAttribute('aria-invalid');
      document.getElementById(id)?.remove();
    },
    { once: true },
  );
  control.focus();
}
