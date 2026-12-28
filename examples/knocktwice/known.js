// The sheet of cards already seen: the same memory the one behind the door may have, made from the same view.
import { nameOf, RANKS, suitOf } from './gin.js';
import { pip } from './faces.js';

const $ = (id) => document.getElementById(id);

export function openKnown(view, name) {
  const theirs = new Set();
  for (const { mine, act, card } of view.log) {
    if (mine) continue;
    if (act === 'take') theirs.add(card);
    if (act === 'throw') theirs.delete(card);
  }
  const cells = [];
  for (let card = 0; card < 52; card++) {
    if (card % 13 === 0) {
      const sign = pip(suitOf(card));
      sign.classList.add(`suit${suitOf(card)}`);
      cells.push(sign);
    }
    const [state, words] = view.hand.includes(card) ? ['mine', 'yours'] : theirs.has(card) ? ['theirs', `${name} has it`] : view.pile.includes(card) ? ['gone', 'thrown'] : ['', 'not seen'];
    const el = document.createElement('span');
    el.className = `cell ${state}`;
    el.setAttribute('role', 'img');
    el.setAttribute('aria-label', `${nameOf(card)}: ${words}`);
    el.textContent = card % 13 && card % 13 < 10 ? (card % 13) + 1 : RANKS[card % 13][0];
    cells.push(el);
  }
  $('known-cards').replaceChildren(...cells);
  $('known-who').textContent = `${name} took`;
  $('known').showModal();
}
