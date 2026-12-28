// Small tools for the page: elements, redrawing without losing a tap, messages and sheets.

export const $ = (id) => document.getElementById(id);
const SVG = new Set(['svg', 'path', 'g', 'rect', 'circle', 'line']);

/** An element: attributes by name, `key` to know it by at the next drawing, `vars` for its CSS variables, then its children. */
export function h(tag, attributes = {}, ...children) {
  const el = SVG.has(tag) ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (value === undefined || value === null || value === false) continue;
    if (name === 'vars') el.vars = value;
    else if (name === 'key') el.dataset.key = value;
    else el.setAttribute(name, value === true ? '' : value);
  }
  for (const [name, value] of Object.entries(el.vars ?? {})) el.style.setProperty(name, value);
  el.append(...children.flat(3).filter(Boolean));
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
    for (const name of kept.getAttributeNames()) if (name !== 'style' && !fresh.hasAttribute(name)) kept.removeAttribute(name);
    for (const { name, value } of fresh.attributes) if (name !== 'style' && kept.getAttribute(name) !== value) kept.setAttribute(name, value);
    for (const name of Object.keys(kept.vars ?? {})) if (!(name in (fresh.vars ?? {}))) kept.style.removeProperty(name);
    for (const [name, value] of Object.entries(fresh.vars ?? {})) if (kept.vars?.[name] !== value) kept.style.setProperty(name, value);
    kept.vars = fresh.vars;
    draw(kept, Array.from(fresh.childNodes));
  }
  while (at) {
    const gone = at;
    at = at.nextSibling;
    gone.remove();
  }
}

export const plural = (n, one, many) => `${new Intl.NumberFormat().format(n)} ${n === 1 ? one : many}`;

// ---- messages ----

let fading;
/** Says something at the foot of the screen, with one thing to do about it. */
export function toast(text, label, act) {
  clearTimeout(fading);
  const hide = () => $('toast').replaceChildren();
  const button = h('button', { type: 'button' }, label ?? 'Close');
  button.onclick = () => (hide(), act?.());
  $('toast').replaceChildren(h('div', {}, h('span', {}, text), button));
  fading = setTimeout(hide, act ? 9000 : 6000);
}

// ---- sheets ----

const GO_ON = 'Go on';
/** Opens a sheet as it was filled in. */
export function openSheet(sheet) {
  sheet.typed = false;
  sheet.showModal();
}
/** Closes a sheet whose words were saved, or were meant to go. */
export function closeSheet(sheet) {
  sheet.typed = false;
  sheet.close();
}
export function setUpSheets() {
  for (const sheet of document.querySelectorAll('dialog')) {
    sheet.addEventListener('input', () => (sheet.typed = true));
    // Closed by its cross, Escape or the phone's back: what was typed is one tap away.
    sheet.addEventListener('close', () => {
      if (sheet.typed && sheet.dataset.left) toast(sheet.dataset.left, GO_ON, () => sheet.showModal());
    });
    for (const el of sheet.querySelectorAll('[data-close]')) el.addEventListener('click', () => sheet.close());
    let outside = false;
    sheet.addEventListener('pointerdown', (e) => (outside = e.target === sheet));
    sheet.addEventListener('click', (e) => outside && e.target === sheet && sheet.close());
  }
}
/** Says what is wrong with a form, beside the field it is about. */
export function fail(form, text, field) {
  const error = form.querySelector('.error');
  error.textContent = text;
  for (const el of form.querySelectorAll('[aria-invalid]')) {
    el.removeAttribute('aria-invalid');
    el.removeAttribute('aria-describedby');
  }
  if (!field) return;
  error.id ||= `${form.id}-error`;
  field.setAttribute('aria-invalid', 'true');
  field.setAttribute('aria-describedby', error.id);
  field.focus();
}

/** Asks before something that cannot be taken back here. */
export function ask(title, text, yes, act) {
  const sheet = $('ask');
  $('ask-title').textContent = title;
  $('ask-text').textContent = text;
  const button = $('ask-yes');
  button.textContent = yes;
  button.onclick = () => (closeSheet(sheet), act());
  openSheet(sheet);
}

// ---- how it stands with the server ----

const say = (key, words, ...buttons) => h('div', { class: 'notice', key }, h('p', {}, words), buttons.length ? h('div', { class: 'row' }, buttons) : null);
const button = (label, act, id) => h('button', { type: 'button', 'data-do': act, 'data-id': id, key: `${act} ${id ?? ''}` }, label);

/** What the person must know of their changes. `named` says what one change was, `ours` whether one could be theirs. */
export function notices(store, named, ours = () => true) {
  const { signedOut, problem, unkept } = store.state();
  const unclaimed = store.unclaimed();
  return [
    signedOut && h('div', { class: 'notice', key: 'out' }, h('p', {}, 'You are signed out on this phone. What you do here is kept and sent once you sign in.'), h('a', { href: '/install' }, 'Sign in')),
    problem && say('problem', `Handroll could not be read: ${problem}`, button('Try again', 'reload')),
    unkept && say('unkept', 'This phone has no room to keep your last changes. Leave the app open until they are saved.'),
    unclaimed.length &&
      say(
        'unclaimed',
        `${plural(unclaimed.length, 'change was', 'changes were')} made here before the app knew who you are.`,
        unclaimed.every(ours) && button('They are mine', 'claim', 'yes'),
        button('Not mine', 'claim', 'no'),
      ),
    store.failed().map((op) =>
      say(
        `failed ${op.op}`,
        `Not saved: ${named(op)}. ${op.failed.message}`,
        button(op.failed.code === 'changed' ? 'Use mine' : 'Try again', 'retry', op.op),
        button(op.failed.code === 'changed' ? 'Keep theirs' : 'Give it up', 'give-up', op.op),
      ),
    ),
    store.absent().map((name) => say(`absent ${name}`, `What ${name} did here waits on this phone until they sign in again.`)),
  ];
}
/** The same in a word or two, for the top of the screen. */
export function standing(store) {
  const { reached } = store.state();
  const waiting = store.waiting();
  return waiting ? `${waiting} not sent yet` : reached === false ? 'No signal' : '';
}
