// Small tools for the page: elements, lists that keep their rows, messages, sheets, and forms that keep what was typed.
import { same } from './rules.js';

export const $ = (id) => document.getElementById(id);

/** An element: attributes by name, `on…` handlers, then its children. Text goes in as text, never as markup. */
export function h(tag, attributes = {}, ...children) {
  const el = tag === 'svg' || tag === 'path' ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    if (name.startsWith('on')) el.addEventListener(name.slice(2), value);
    else el.setAttribute(name, value === true ? '' : value);
  }
  el.append(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}
/** Makes these an element's only children, leaving out what there is none of. */
export const put = (el, ...children) => el.replaceChildren(...children.flat(3).filter((c) => c !== null && c !== undefined && c !== false));
export const button = (label, onclick, attributes = {}) => h('button', { type: 'button', onclick, ...attributes }, label);

const ICONS = {
  find: 'M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 0 0 0-13zM15.5 15.5L21 21',
  scan: 'M3 8V3h5M16 3h5v5M21 16v5h-5M8 21H3v-5M7 8v8M11 8v8M14 8v8M17 8v8',
  camera: 'M2 7h5l2-3h6l2 3h5v13H2zM12 9.5a4 4 0 1 0 0 8a4 4 0 0 0 0-8z',
  add: 'M12 3v18M3 12h18',
  close: 'M4 4l16 16M20 4L4 20',
  back: 'M14 4l-8 8l8 8',
  on: 'M9 4l8 8l-8 8',
  move: 'M3 12h16M13 5l7 7l-7 7',
  bin: 'M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
};
/** A drawing for a control that is named in words beside it or by its label. */
export const icon = (name) => h('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, h('path', { d: ICONS[name] }));

const rules = new Intl.PluralRules('en');
export const count = (n, one, many = `${one}s`) => `${new Intl.NumberFormat().format(n)} ${rules.select(n) === 'one' ? one : many}`;

// ---- letters as wide as the screen, and words that are not broken ----

export const FACE = "'Stowaway Stencil', Impact, 'Haettenschweiler', 'Arial Narrow Bold', 'Roboto Condensed', sans-serif";
const ruler = document.createElement('canvas').getContext('2d');
/** Tells an element how many letter heights its text is wide, so that the style can make it fill the screen. */
export function measure(el) {
  ruler.font = `900 100px ${FACE}`;
  el.style.setProperty('--wide', (ruler.measureText(el.textContent).width / 100).toFixed(3));
}

/** Tells an element how wide its longest word is in letter heights: the style sets it as large as that still fits. */
export function fitWord(el) {
  ruler.font = `900 100px ${FACE}`;
  const widest = Math.max(...el.textContent.toLocaleUpperCase().split(/\s+/).map((word) => ruler.measureText(word).width));
  el.style.setProperty('--word', (widest / 100 + 0.05).toFixed(3));
  el.classList.add('whole');
  return el;
}

/**
 * Makes a parent's children say `items`, keeping the element of each whose `sign` is what it was: a list of thousands
 * changes only where it changed, pictures do not load again, and the focus stays.
 */
export function sync(parent, items, sign, make) {
  const old = new Map([...parent.children].map((el) => [el.dataset.key, el]));
  const focused = parent.contains(document.activeElement) ? document.activeElement.closest('[data-key]')?.dataset.key : null;
  let at = parent.firstElementChild;
  for (const item of items) {
    const key = item.id;
    const now = JSON.stringify(sign(item));
    let el = old.get(key);
    old.delete(key);
    if (el?.dataset.sign !== now) {
      const made = make(item);
      made.dataset.key = key;
      made.dataset.sign = now;
      if (el) {
        if (at === el) at = made;
        el.replaceWith(made);
      }
      el = made;
      if (focused === key) queueMicrotask(() => made.focus());
    }
    if (el === at) at = at.nextElementSibling;
    else parent.insertBefore(el, at);
  }
  for (const el of old.values()) el.remove();
}

/** What this phone keeps of the page itself: drafts and the last places used. */
export const local = {
  get(key) {
    try {
      return JSON.parse(localStorage.getItem(`stowaway.${key}`));
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      if (value === null) localStorage.removeItem(`stowaway.${key}`);
      else localStorage.setItem(`stowaway.${key}`, JSON.stringify(value));
      return true;
    } catch {
      return false; // no room, or a browser that keeps nothing
    }
  },
};

// ---- messages ----

/** The part of the page that scrolls: the message and the bar have rows of their own under it, and lie over nothing. */
export const scroller = $('scroll');

/** Puts the message where it can be seen and tapped: at the foot of the sheet that is open, or of the page. */
export function placeToast() {
  const el = $('toast');
  const top = [...document.querySelectorAll('dialog[open]')].at(-1);
  if (el.parentElement === (top ?? document.body)) return;
  if (top) top.insertBefore(el, top.querySelector(':scope > footer'));
  else $('bar').before(el);
}
/** Changes the message. What it takes from the page above, it takes from the end that nobody is using. */
function say(...parts) {
  const el = $('toast');
  const save = document.querySelector('.save');
  const edge = () => scroller.getBoundingClientRect().bottom;
  const seen = save && save.getBoundingClientRect().bottom <= edge() + 1;
  el.replaceChildren(...parts);
  placeToast();
  const under = seen ? save.getBoundingClientRect().bottom - edge() : 0;
  if (under > 0) scroller.scrollTop += Math.ceil(under);
}
export const hush = () => say();

let fading = 0;
/** Says one thing for a while, with a button to act on it. */
export function toast(text, label, act) {
  clearTimeout(fading);
  say(h('p', {}, text), act ? button(label, () => (hush(), act())) : button(icon('close'), hush, { 'aria-label': 'Close message' }));
  fading = setTimeout(hush, act ? 9000 : 6000);
}

// ---- sheets ----

/** Opens a sheet over the page. `close()` shuts it; Escape, the phone's Back and a tap beside it do too. */
export function openSheet(title, ...content) {
  const el = h('dialog', { class: 'sheet', 'aria-labelledby': 'sheetTitle' });
  const close = () => el.close();
  el.append(h('header', {}, fitWord(h('h2', { id: 'sheetTitle' }, title)), button(icon('close'), close, { 'aria-label': 'Close', class: 'square' })), h('div', { class: 'inside' }, content));
  let outside = false;
  el.addEventListener('pointerdown', (e) => (outside = e.target === el));
  el.addEventListener('click', (e) => outside && e.target === el && close());
  el.addEventListener('close', () => {
    placeToast();
    el.remove();
  });
  document.body.append(el);
  el.showModal();
  placeToast();
  return { el, close };
}

// ---- forms ----

/** Who types here. What is half typed is theirs: it is kept under their name, and nobody else is shown it. */
export const typist = { id: undefined };
const drafts = {
  get: (key) => (typist.id === undefined ? null : local.get(`draft.${typist.id}.${key}`)),
  /** Whether it is kept: only once it is known whose it is. */
  set: (key, value) => typist.id !== undefined && local.set(`draft.${typist.id}.${key}`, value),
};

/**
 * A form for a record's fields that keeps what is typed until it is saved, through a refresh and a closed app.
 * Each field is `{name, label, el, text(value), value(text)}`: how it is shown, and what a text means, which throws an
 * Error with words for one it cannot take. `save({patch, was})` gets only what was changed, with what was shown then.
 */
export function makeForm(key, fields, { data = {}, save, foot }) {
  const shown = {}; // what each field said when it was last untouched
  const error = h('p', { class: 'error', role: 'alert', id: 'formError' });
  const form = h('form', { novalidate: true });
  for (const f of fields) {
    f.el.name = f.name;
    f.el.id = `field-${f.name}`;
    shown[f.name] = data[f.name] ?? null;
    f.el.value = f.text(shown[f.name]);
    form.append(h('div', { class: `field ${f.wide ? 'wide' : ''}` }, h('label', { for: f.el.id }, f.label), f.beside ? h('div', { class: 'joined' }, f.el, f.beside) : f.el, f.hint && h('p', { class: 'hint' }, f.hint)));
  }
  const typed = () => fields.filter((f) => f.el.value !== f.text(shown[f.name]));
  const unsaved = h('p', { class: 'unsaved' });
  let safe = false; // what is typed was written down on this phone
  const mark = () => {
    unsaved.textContent = !typed().length ? '' : safe ? 'Not saved yet. It is kept here as you typed it.' : 'Not saved yet.';
  };
  const keep = () => {
    const now = typed();
    safe = drafts.set(key, now.length ? Object.fromEntries(now.map((f) => [f.name, { text: f.el.value, was: shown[f.name] }])) : null);
    mark();
  };
  /** Fills in what this person had typed; what they are typing already stays. */
  const recall = () => {
    const kept = drafts.get(key);
    for (const f of fields)
      if (kept?.[f.name] && f.el.value === f.text(shown[f.name])) {
        shown[f.name] = kept[f.name].was;
        f.el.value = kept[f.name].text;
      }
    keep();
  };
  recall();
  form.append(error, unsaved, foot);
  form.addEventListener('input', keep);
  mark();

  /** What was changed, or null with the words of what is wrong beside its field. */
  function read(quiet) {
    const patch = {};
    const was = {};
    for (const f of fields) {
      f.el.removeAttribute('aria-invalid');
      f.el.removeAttribute('aria-describedby');
    }
    error.textContent = '';
    for (const f of typed()) {
      try {
        patch[f.name] = f.value(f.el.value);
        was[f.name] = shown[f.name];
      } catch (e) {
        if (quiet) return null;
        error.textContent = e.message;
        f.el.setAttribute('aria-invalid', 'true');
        f.el.setAttribute('aria-describedby', error.id);
        f.el.focus();
        return null;
      }
    }
    return { patch, was };
  }
  const forget = () => drafts.set(key, null);
  let saving = false;
  let again = false;
  /** One save at a time: Enter twice makes one box, and what was typed in between is saved after. */
  async function submit() {
    if (saving) return void (again = true);
    const made = read(false);
    if (!made) return;
    saving = true;
    try {
      await save(made);
    } finally {
      saving = false;
      if (again && form.isConnected && typed().length) submit();
      again = false;
    }
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    submit();
  });
  const touched = (f) => f.el.value !== f.text(shown[f.name]);
  /** Whether what is typed in a field means this value, in whatever way it is typed. */
  const means = (f, value) => {
    try {
      return same(f.value(f.el.value), value);
    } catch {
      return false;
    }
  };
  /** The field now stands on this value. What it says follows, unless something else is being typed in it. */
  const stand = (f, value) => {
    const free = !touched(f) || means(f, value);
    shown[f.name] = value ?? null;
    if (free && touched(f)) f.el.value = f.text(shown[f.name]);
  };
  return {
    form,
    read,
    forget,
    /** Empty again, once what it held was made. */
    reset() {
      for (const f of fields) f.el.value = f.text(shown[f.name]);
    },
    recall,
    dirty: () => typed().length > 0,
    kept: () => safe,
    fail: (text) => (error.textContent = text),
    /** This phone changed the record, by a save or an undo: what is typed from now on is typed on that. */
    settle(patch) {
      for (const f of fields) if (f.name in patch) stand(f, patch[f.name]);
      keep();
    },
    /** The record says something else now: fields nobody is typing in follow it. */
    follow(now) {
      for (const f of fields) if (!touched(f) || means(f, now[f.name] ?? null)) stand(f, now[f.name]);
      if (drafts.get(key)) keep();
      mark();
    },
  };
}
