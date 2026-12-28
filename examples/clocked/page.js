// Small tools for the page: elements, messages, and boxes that keep what was typed in them.

export const $ = (id) => document.getElementById(id);
export const all = (selector, inside = document) => [...inside.querySelectorAll(selector)];

/** An element: attributes by name, `on…` handlers, `key` to give the focus back after a redraw, then its children. */
export function h(tag, attributes = {}, ...children) {
  const el = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else if (name === 'class') el.className = value;
    else if (name === 'key') el.dataset.key = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
export const button = (label, onclick, attributes = {}) => h('button', { type: 'button', onclick, ...attributes }, label);
/** Between facts on one line: it never begins the next line. */
export const DOT = '\u00a0· ';
export const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// ---- messages ----

let fading;
export function toast(text, undo, label = 'Undo') {
  clearTimeout(fading);
  const el = $('toast');
  const hide = () => el.replaceChildren();
  el.dataset.label = undo ? label : '';
  el.replaceChildren(
    h('div', {}, h('span', {}, text), undo && button(label, () => (hide(), undo())), !undo && button('✕', hide, { 'aria-label': 'Close message' })),
  );
  fading = setTimeout(hide, undo ? 9000 : 6000);
}

// ---- boxes ----

const GO_ON = 'Go on editing';
/** Opens a box as it was filled in. What was typed in it before can no longer be gone back to. */
export function openBox(box) {
  box.typed = false;
  if ($('toast').dataset.label === GO_ON) $('toast').replaceChildren();
  box.showModal();
}
/** Closes a box whose words were saved, or were meant to go. */
export function done(box) {
  box.typed = false;
  box.close();
}
for (const box of all('dialog')) {
  box.addEventListener('input', () => (box.typed = true));
  // Closed by its cross, Escape or the phone's back: what was typed is one tap away.
  box.addEventListener('close', () => {
    if (box.typed && box.dataset.left) toast(box.dataset.left, () => box.showModal(), GO_ON);
  });
  for (const el of all('[data-close]', box)) el.onclick = () => box.close();
  // A tap beside a box closes it while nothing was typed. The press must begin there: selecting text can end outside.
  let outside = false;
  box.addEventListener('pointerdown', (e) => (outside = e.target === box));
  box.addEventListener('click', (e) => outside && e.target === box && !(box.typed && box.dataset.left) && box.close());
}

export const fail = (form, text, field) => {
  const box = form.querySelector('.error');
  box.textContent = text;
  for (const el of all('[aria-invalid]', form)) el.removeAttribute('aria-invalid');
  if (field) {
    field.setAttribute('aria-invalid', 'true');
    box.id = `${form.id}Error`;
    field.setAttribute('aria-describedby', box.id);
    field.closest('details')?.setAttribute('open', '');
    field.focus();
  }
};

// ---- lists to choose from ----

export const fill = (select, options, value) => {
  const text = JSON.stringify(options);
  if (select.dataset.options !== text) {
    select.dataset.options = text;
    select.replaceChildren(...options.map(([v, label]) => h('option', { value: v }, label)));
  }
  if (document.activeElement !== select || value !== undefined) select.value = value ?? '';
};
