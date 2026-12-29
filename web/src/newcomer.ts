// What only someone new to Handroll sees: the Connect card, for a person with no agent, and the cards of the first four
// weeks' tips. One file, fetched when either is needed: apart, they are 0.2 kB gzipped more (`pnpm size`).
export { card, nextIn } from './connect';
export { PlayCard, TipCard } from './tips';
