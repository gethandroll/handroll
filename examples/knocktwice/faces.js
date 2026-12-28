// The cards' faces and the eyes behind the doors, all drawn here. A card that counts ten and has a face is a door of its own:
// painted in its suit's colour, with a hatch and someone looking out.
import { nameOf, rankOf, suitOf } from './gin.js';

const NS = 'http://www.w3.org/2000/svg';
const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
/** Each suit's sign in text, for a sentence. */
export const SIGNS = ['♠', '♥', '♦', '♣'];
export const shortName = (card) => `${RANKS[rankOf(card)]}${SIGNS[suitOf(card)]}\uFE0E`;

/** Each suit in a box 24 by 24, built from straight lines and circles. */
const PIPS = [
  'M12 1.5 21.4 11a5.6 5.6 0 0 1-7.6 8.2L15.6 23H8.4l1.8-3.8A5.6 5.6 0 0 1 2.6 11z',
  'M12 22.5 2.6 13A5.9 5.9 0 0 1 11 4.6l1 1 1-1A5.9 5.9 0 0 1 21.4 13z',
  'M12 .8 21.2 12 12 23.2 2.8 12z',
  'M12 1.2a5.2 5.2 0 0 1 4.6 7.7 5.2 5.2 0 1 1-2.9 9.6L15.6 23H8.4l1.9-4.5a5.2 5.2 0 1 1-2.9-9.6A5.2 5.2 0 0 1 12 1.2z',
];

export function svg(box, shapes, name) {
  const el = document.createElementNS(NS, 'svg');
  el.setAttribute('viewBox', box);
  if (name) el.setAttribute('class', name);
  el.setAttribute('aria-hidden', 'true');
  for (const [tag, attributes] of shapes) {
    const shape = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
    el.append(shape);
  }
  return el;
}

export const pip = (suit, name = 'pip') => svg('0 0 24 24', [['path', { d: PIPS[suit] }]], name);

/** Who looks out of a court card: the jack with one eye shut, the queen with lashes, the king under heavy brows. */
const LOOKS = [
  [
    ['circle', { cx: 15, cy: 12, r: 6.5, class: 'white' }],
    ['circle', { cx: 17, cy: 12, r: 3, class: 'dark' }],
    ['path', { d: 'M29 13q6 4 12 0', class: 'line' }],
  ],
  [
    ['path', { d: 'M7 14q8-10 16 0-8 7-16 0zM25 14q8-10 16 0-8 7-16 0z', class: 'white' }],
    ['circle', { cx: 15, cy: 13.4, r: 3, class: 'dark' }],
    ['circle', { cx: 33, cy: 13.4, r: 3, class: 'dark' }],
    ['path', { d: 'M7 12 3 8M10 9 8 4.5M41 12l4-4M38 9l2-4.5', class: 'line' }],
  ],
  [
    ['circle', { cx: 15, cy: 14, r: 5.5, class: 'white' }],
    ['circle', { cx: 33, cy: 14, r: 5.5, class: 'white' }],
    ['circle', { cx: 15, cy: 15, r: 2.8, class: 'dark' }],
    ['circle', { cx: 33, cy: 15, r: 2.8, class: 'dark' }],
    ['path', { d: 'M5 5.5 22 9v4L5 9.5zM43 5.5 26 9v4l17-3.5z', class: 'white' }],
  ],
];

/** A card as a button with its face; the class `down` turns it over. */
export function makeCard(card) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `card suit${suitOf(card)}`;
  el.dataset.card = card;
  el.setAttribute('aria-label', nameOf(card));
  const rank = rankOf(card);
  const face = document.createElement('span');
  face.className = 'face';
  const number = document.createElement('b');
  number.textContent = RANKS[rank];
  if (rank === 9) number.className = 'ten';
  face.append(number, pip(suitOf(card)));
  if (rank > 9) {
    el.classList.add('court');
    face.append(svg('0 0 48 24', LOOKS[rank - 10], 'hatch'));
  } else face.append(pip(suitOf(card), rank ? 'big' : 'big ace'));
  el.append(face);
  return el;
}

/** The eyes in each door's hatch, in a box 120 by 44. `lid` closes over them, and the pupils turn by --look-x and --look-y. */
const EYES = {
  // Wide open and close together, brows up: in a hurry.
  pip: { white: [['circle', { cx: 42, cy: 25, r: 15 }], ['circle', { cx: 78, cy: 25, r: 15 }]], pupils: [[42, 25, 7], [78, 25, 7]], brows: 'M28 6q12-7 24 0M68 6q12-7 24 0' },
  // Half shut under one long brow: in no hurry at all.
  otto: { white: [['path', { d: 'M18 21h38a19 17 0 0 1-38 0zM64 21h38a19 17 0 0 1-38 0z' }]], pupils: [[37, 27, 8], [83, 27, 8]], brows: 'M12 13q24-9 46 2 24-11 50-2' },
  // Long, turned up at the ends, behind round glasses: misses nothing.
  vera: { white: [['path', { d: 'M20 27Q34 9 56 24 42 38 20 27zM100 27Q86 9 64 24 78 38 100 27z' }]], pupils: [[40, 24, 6.5], [80, 24, 6.5]], brows: 'M20 27 9 17M100 27l11-10M27 19l-7-9M93 19l7-9' },
};

export function makeEyes(name) {
  const { white, pupils, brows } = EYES[name];
  const el = svg('0 0 120 44', [], `eyes ${name}`);
  const add = (tag, attributes, to = el) => {
    const shape = document.createElementNS(NS, tag);
    for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
    to.append(shape);
    return shape;
  };
  const open = add('g', { class: 'open' });
  for (const [tag, attributes] of white) add(tag, { ...attributes, class: 'white' }, open);
  const turning = add('g', { class: 'pupils' }, open);
  for (const [cx, cy, r] of pupils) {
    add('circle', { cx, cy, r, class: 'dark' }, turning);
    add('circle', { cx: cx + r * 0.35, cy: cy - r * 0.35, r: r * 0.28, class: 'glint' }, turning);
  }
  add('path', { d: 'M24 26q18 9 32 0M64 26q18 9 32 0', class: 'shut' });
  add('path', { d: brows, class: 'brows' });
  return el;
}
