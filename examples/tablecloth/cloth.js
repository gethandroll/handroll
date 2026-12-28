// The cloth on the screen: a square for each question, with the print of its row once its fact is known. A square not yet
// known is the yellow check of the cloth itself; one known on a day or two has a patch laid on it, larger each day and
// held by a loose thread. So how far a square is shows by size and by thread, not by colour alone.
import { DAYS, LOWEST, factId, isSewn, standing } from './facts.js';
import { asUrl, print, thread } from './art.js';

export const el = (tag, props = {}, ...kids) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...kids);
  return node;
};
const picture = (svg) => `url("${asUrl(svg)}")`;
const THREAD = picture(thread());
const prints = new Map();
const printOf = (row, alt) => {
  const key = `${row}${alt}`;
  if (!prints.has(key)) prints.set(key, picture(print(row, alt)));
  return prints.get(key);
};
/** The print of one square, by its place on the cloth. */
export const patchOf = (a, b) => printOf(a, (a + b) % 2 === 1);

const count = new Intl.PluralRules('en');
/** A number and its thing: `many(1, 'square')`, or with a plural that is not made with an s. */
export const many = (n, one, more = `${one}s`) => `${n.toLocaleString('en')} ${count.select(n) === 'one' ? one : more}`;
/** A product as it is written, which no line breaks. */
export const times = (a, b) => `${a}\u00a0×\u00a0${b}`;

/** How a square stands, in the child's words. */
export function told(state) {
  if (isSewn(state)) return `Sewn on. You knew it on ${DAYS} different days.`;
  if (state.days) return `You knew it on ${many(state.days, 'day')}. ${DAYS - state.days} more, and it is sewn on.`;
  if (state.asked) return `You have met this one. Know it on ${DAYS} different days, and it is sewn on.`;
  return 'You have not met this one yet.';
}
const short = (state) => (isSewn(state) ? 'sewn on' : state.days ? `known on ${many(state.days, 'day')}` : state.asked ? 'met' : 'not met yet');

/** A square drawn large, as it stands: `sewn`, or the days it was known. */
export function patch(a, b, days) {
  const ground = el('div', { className: 'patch' });
  ground.dataset.days = Math.min(days, DAYS);
  const cloth = el('i');
  cloth.style.backgroundImage = patchOf(a, b);
  const seam = el('b');
  seam.style.backgroundImage = THREAD;
  ground.append(cloth, seam);
  return ground;
}

export function makeCloth(open) {
  const table = el('div', { className: 'cloth' });
  table.role = 'group';
  let size = 0;
  let cells = new Map();
  let here = [LOWEST, LOWEST];

  const focus = (a, b) => {
    const cell = cells.get(`${a},${b}`);
    if (!cell) return false;
    cells.get(`${here}`).tabIndex = -1;
    cell.tabIndex = 0;
    here = [a, b];
    return true;
  };

  function build(upto) {
    size = upto;
    cells = new Map();
    here = [LOWEST, LOWEST];
    table.style.setProperty('--n', upto - 1);
    const numbers = Array.from({ length: upto - 1 }, (_, i) => i + LOWEST);
    const label = (text) => {
      const node = el('span', { className: 'number', textContent: text });
      node.ariaHidden = 'true';
      return node;
    };
    table.replaceChildren(
      label('×'),
      ...numbers.map(label),
      ...numbers.flatMap((a) => [
        label(a),
        ...numbers.map((b) => {
          const cell = el('button', { type: 'button', className: 'cell', tabIndex: -1 }, el('i'));
          cell.dataset.at = `${a},${b}`;
          cell.dataset.check = `${a % 2}${b % 2}`;
          cells.set(`${a},${b}`, cell);
          return cell;
        }),
      ]),
    );
    cells.get(`${here}`).tabIndex = 0;
  }

  table.addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell) return;
    const [a, b] = cell.dataset.at.split(',').map(Number);
    focus(a, b);
    open(a, b);
  });
  table.addEventListener('keydown', (e) => {
    const [down, across] = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] }[e.key] ?? [];
    if (down === undefined) return;
    e.preventDefault();
    if (focus(here[0] + down, here[1] + across)) cells.get(`${here}`).focus();
  });

  return {
    table,
    cell: (a, b) => cells.get(`${a},${b}`),
    has: (a, b) => cells.has(`${a},${b}`),
    /** Shows how every fact stands. */
    paint(states, upto) {
      if (upto !== size) build(upto);
      let sewn = 0;
      for (const [at, cell] of cells) {
        const [a, b] = at.split(',').map(Number);
        const state = standing(states, factId(a, b));
        const days = Math.min(state.days, DAYS);
        if (days === DAYS) sewn++;
        cell.dataset.days = days;
        const [patch] = cell.children;
        if (days && !patch.style.backgroundImage) patch.style.backgroundImage = patchOf(a, b);
        cell.ariaLabel = `${times(a, b)}, ${short(state)}`;
      }
      table.ariaLabel = `The cloth: ${many(sewn, 'square')} of ${cells.size} sewn on. Arrow keys go from square to square.`;
      return { sewn, all: cells.size };
    },
  };
}

const HOW = {
  tens: ({ across, makes }) => [`${times(10, across)} is ${across} tens.`, `${across} tens make ${makes}.`],
  half: ({ across, parts: [ten], makes }) => [`${times(10, across)} is ${ten}.`, `${times(5, across)} is half of that: ${makes}.`],
  less: ({ across, parts: [ten], makes }) => [`${times(10, across)} is ${ten}.`, `Take one ${across} away: ${makes}.`],
  double: ({ rows: [half], across, parts: [part], makes }) => [...(half > 1 ? [`${times(half, across)} is ${part}.`] : []), `Double ${part} is ${makes}.`],
  more: ({ rows: [base, rest], across, parts: [first, second], makes }) => [
    `${times(base, across)} is ${first}.`,
    rest === 1 ? `One more ${across} makes ${makes}.` : `${times(rest, across)} is ${second}.`,
    ...(rest === 1 ? [] : [`${first} and ${second} make ${makes}.`]),
  ],
};
/** How to see a fact, in short sentences. */
export const howTo = (view, a, b) => [...(view.turned ? [`${times(a, b)} is the same as ${times(b, a)}.`] : []), ...HOW[view.how](view)];

/** Draws a fact as rows of dots, in two colours where it is made of two parts. */
export function drawDots(box, view) {
  const rows = view.rows.reduce((x, y) => x + y) + view.hollow;
  box.style.setProperty('--across', view.across);
  box.style.setProperty('--rows', rows);
  box.ariaLabel = `${view.rows.reduce((x, y) => x + y)} rows of ${view.across} dots`;
  const row = (kind) => {
    const line = el('div', { className: `row ${kind}` });
    line.append(...Array.from({ length: view.across }, () => el('i')));
    return line;
  };
  const [first, second = 0] = view.rows;
  box.replaceChildren(...Array.from({ length: rows }, (_, i) => row(i < first ? 'one' : i < first + second ? 'two' : 'none')));
}
