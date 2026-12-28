// What every screen uses: finding things, moving between screens, sounds, a passing note and the menu sheet.
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';
import { pieceEl } from './pieces.js';

export const $ = (id) => document.getElementById(id);
export const on = (id, act) => $(id).addEventListener('click', act);
export function make(tag, props = {}, ...inside) {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...inside.filter((x) => x !== null && x !== undefined));
  return el;
}

export const sound = createSound({
  lay: { hz: 340, to: 190, s: 0.07, wave: 'triangle', noise: 0.35, gain: 0.35 },
  take: { hz: 240, to: 90, s: 0.13, wave: 'triangle', noise: 0.5, gain: 0.45 },
  check: { hz: [620, 830], s: 0.16, wave: 'triangle', gain: 0.2 },
  right: { hz: [587, 880, 1175], s: 0.3, wave: 'triangle', gain: 0.2, hold: 0.4 },
  wrong: { hz: [220, 165], s: 0.28, wave: 'triangle', gain: 0.25, hold: 0.4 },
  win: { hz: [392, 523, 659, 784, 1047], s: 0.8, wave: 'triangle', gain: 0.22, hold: 0.5 },
  lose: { hz: [392, 330, 262], s: 0.7, wave: 'triangle', gain: 0.2, hold: 0.5 },
});
/** The sound of a move that led to `position`. */
export const click = (took, check) => sound.play(check ? 'check' : took ? 'take' : 'lay');

// ---------- Screens ----------

const screens = {};
let open = null;
let steps = 0;
let shows = 0;
/**
 * Marks this showing of the screen, and gives a question: is it still the one on show? Whatever waits for an answer asks it
 * before it draws or goes anywhere, since the person may be in another game by then, or back in this one from elsewhere.
 */
export function visit() {
  const mine = shows;
  return () => mine === shows;
}
/** Says what a screen does when it is shown, with the rest of its address, and when it is left. */
export const screen = (name, { show, leave }) => (screens[name] = { show, leave });
export const showing = (name) => open === name;
export function go(address) {
  steps++;
  if (location.hash === `#${address}`) route();
  else location.hash = address;
}
/** Back to where the person came from, or home when they came from outside. */
export function back() {
  if (steps > 0 && history.length > 1) {
    steps = Math.max(0, steps - 2);
    history.back();
  } else go('home');
}
export function route() {
  const [name, ...rest] = location.hash.slice(1).split('/');
  const next = screens[name] ? name : 'home';
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  if (open && open !== next) screens[open].leave?.();
  open = next;
  shows++;
  for (const main of document.querySelectorAll('main')) main.hidden = main.id !== next;
  scrollTo(0, 0);
  screens[next].show(rest.join('/'));
}
/** Shows the first screen. Until then no address does. */
export function openScreens() {
  addEventListener('hashchange', route);
  route();
}

// ---------- Small things ----------

let timer;
/** A note at the foot of the page, with something to do about it or not. */
export function note(text, action, act) {
  clearTimeout(timer);
  const [span, button] = $('toast').children;
  span.textContent = text;
  button.hidden = !action;
  button.textContent = action ?? '';
  button.onclick = () => {
    $('toast').hidden = true;
    act();
  };
  $('toast').hidden = false;
  timer = setTimeout(() => ($('toast').hidden = true), action ? 9000 : 5000);
}

/** The sheet of things to do: each { text, act, plain, stay }. */
export function menu(title, items) {
  $('menu-title').textContent = title;
  $('menu-items').replaceChildren(
    ...items.filter(Boolean).map(({ text, act, strong, says }) => {
      if (says) return make('p', { textContent: says });
      const b = make('button', { type: 'button', textContent: text, className: strong ? 'danger' : 'plain' });
      b.addEventListener('click', () => {
        $('menu').close();
        act();
      });
      return b;
    }),
  );
  // A second tap meant for the button before must not land on the one that has taken its place.
  $('menu-items').inert = true;
  setTimeout(() => ($('menu-items').inert = false), 500);
  if (!$('menu').open) $('menu').showModal();
}
/** Asks before what cannot be undone. */
export const sure = (title, text, act) => menu(title, [{ text, act, strong: true }]);

for (const d of document.querySelectorAll('dialog')) {
  d.querySelector('[data-close]').addEventListener('click', () => d.close());
  // Beside the sheet, not on it: a tap on a part of it that takes none yet also comes from the dialog.
  d.addEventListener('click', (e) => {
    const box = d.getBoundingClientRect();
    if (e.target === d && (e.clientY < box.top || e.clientY > box.bottom || e.clientX < box.left || e.clientX > box.right)) d.close();
  });
}

export async function copy(text, said) {
  try {
    await navigator.clipboard.writeText(text);
    note(said);
  } catch {
    note('This browser does not let the app copy.');
  }
}

export const plural = (n, one, many = `${one}s`) => `${n.toLocaleString()} ${new Intl.PluralRules('en').select(n) === 'one' ? one : many}`;

const ORDER = 'qrbnp';
const WORTH = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
/** Shows what a side has taken, and by how much it is ahead. */
export function taken(board, side, line, lead) {
  const count = (letter) => board.filter((p) => p === letter).length;
  const full = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const theirs = (t) => (side === 'w' ? t : t.toUpperCase());
  line.replaceChildren(...[...ORDER].flatMap((t) => Array.from({ length: Math.max(0, full[t] - count(theirs(t))) }, () => pieceEl(theirs(t)))));
  const sum = (white) => board.reduce((n, p) => n + (p && p < 'a' === white ? WORTH[p.toLowerCase()] : 0), 0);
  const ahead = (sum(true) - sum(false)) * (side === 'w' ? 1 : -1);
  lead.textContent = ahead > 0 ? `+${ahead}` : '';
}
