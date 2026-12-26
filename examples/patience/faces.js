// The cards' faces, drawn as paths: our own numerals, suits and court hats, the same on every phone whatever fonts it has.
import { nameOf, rankOf, suitOf } from './rules.js';

/** Each rank as strokes in a box 28 high, with the width it takes. */
const NUMERALS = [
  [20, 'M3 26 10 3l7 23M5.5 18h9'],
  [20, 'M4 9.5C4 .8 16.5.8 16.5 9.5 16.5 15 4 20 4 25.5h13'],
  [20, 'M4 3h12l-7 8.5c11 0 10.5 14-.5 14-3 0-5-1.3-6-3.5'],
  [20, 'M13.5 26V3L3 18.5h15'],
  [20, 'M16 3H6L5 12.5c5-3 12-.5 12 5.5 0 8-11 9.5-14 4'],
  [20, 'M14.5 3C8 6.5 3.5 12 3.5 18.5a6.7 6.7 0 1 0 2-5'],
  [20, 'M3 3h14L8.5 26'],
  [20, 'M10 13a5 5 0 1 0-.1 0M10 13a6.3 6.3 0 1 0 .1 0'],
  [20, 'M5.5 26c6.5-3.5 11-9 11-15.5a6.7 6.7 0 1 0-2 5'],
  [27, 'M2.5 7 7 3v23M18 3c-8.5 0-8.5 23 0 23s8.5-23 0-23'],
  [20, 'M14.5 3v16c0 9-11 9-11.5 1'],
  [22, 'M10.5 3c-10 0-10 22.5 0 22.5S20.5 3 10.5 3M12 18.5l8 8'],
  [20, 'M4 3v23M16.5 3 4 16.5M8.5 12 17.5 26'],
];

/** Each suit filled, in a box 24 by 24. */
export const PIPS = [
  'M12 1.5C15 7 22.5 9.5 22.5 15.3c0 4.5-5.8 6-8.8 2.7.2 2 1 3.5 2.3 4.5H8c1.3-1 2.1-2.5 2.3-4.5-3 3.3-8.8 1.8-8.8-2.7C1.5 9.5 9 7 12 1.5z',
  'M12 22.5C8 17.5 1.2 14 1.2 7.7 1.2 1.7 9.3.2 12 6c2.7-5.8 10.8-4.3 10.8 1.7C22.8 14 16 17.5 12 22.5z',
  'M12 1.5a5 5 0 0 1 4.3 7.6 5 5 0 1 1-2.5 8.6c.2 2.2 1 3.8 2.2 4.8H8c1.2-1 2-2.6 2.2-4.8a5 5 0 1 1-2.5-8.6A5 5 0 0 1 12 1.5z',
  'M12 1c2.3 4.3 5 7.8 8.5 11-3.5 3.2-6.2 6.7-8.5 11-2.3-4.3-5-7.8-8.5-11C7 8.8 9.7 5.3 12 1z',
];

/** What a court card wears: the jack a feathered cap, the queen a coronet, the king a crown. */
const HATS = [
  'M2 20c0-1 .5-2 1.5-2.3C3 10 8 7.5 14 8.5c2-4.5 5-6.5 9-7-.5 4.5-2.5 7.5-5.5 9 1.5 2 2 4.5 2 7.2 1 .3 1.5 1.3 1.5 2.3z',
  'M4 21 2 10.5a2 2 0 1 1 2.3-.6C6 12.5 9 12 10.6 6.8a2.3 2.3 0 1 1 2.8 0C15 12 18 12.5 19.7 9.9a2 2 0 1 1 2.3.6L20 21z',
  'M3 21 1 5.5l6.2 5.3L12 2l4.8 8.8L23 5.5 21 21zM5.5 17.2h13',
];

function svg(box, path, name) {
  const el = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  el.setAttribute('viewBox', box);
  el.setAttribute('class', name);
  el.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', path);
  el.append(p);
  return el;
}

export const pip = (suit, name = 'pip') => svg('0 0 24 24', PIPS[suit], name);

/** A card as a button, face and back both, which CSS turns by the class `down`. */
export function makeCard(card) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = `card suit${suitOf(card)}`;
  el.dataset.card = card;
  el.setAttribute('aria-label', nameOf(card));
  const rank = rankOf(card);
  const [width, path] = NUMERALS[rank];
  const middle = rank > 9 ? svg('0 0 24 24', HATS[rank - 10], 'middle hat') : pip(suitOf(card), rank ? 'middle' : 'middle ace');
  el.append(svg(`0 0 ${width} 29`, path, 'rank'), pip(suitOf(card)), middle);
  return el;
}
