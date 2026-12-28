// The cloths: two pieces of strong colour sewn together. Each lasts twelve levels, and they come round.
import { mix } from './stitch.js';

/**
 * `board` is the cloth the words are on, `loop` the one the letters lie on, `thread` what is traced with by day and `glow` at
 * night, when the two cloths are the deep ones in `night`. `ink` sews the letters.
 */
const CLOTHS = [
  { name: 'Marigold', board: '#ffc800', loop: '#f0186e', thread: '#ffe100', glow: '#ffe100', ink: '#1b2bff', night: ['#18268c', '#c21054'] },
  { name: 'Lagoon', board: '#00b5ad', loop: '#ff5426', thread: '#1b1290', glow: '#2ff5e0', ink: '#cf0038', night: ['#00616e', '#b8122f'] },
  { name: 'Violet', board: '#7d22e0', loop: '#ffb700', thread: '#4a0fb0', glow: '#ffd23d', ink: '#6a14cc', night: ['#4a12a8', '#b0127a'] },
  { name: 'Clover', board: '#00a24f', loop: '#ff6fc8', thread: '#10186e', glow: '#7dffa8', ink: '#10186e', night: ['#005c31', '#a3187f'] },
  { name: 'Poppy', board: '#f5301f', loop: '#22b8ff', thread: '#8f0014', glow: '#ffe14a', ink: '#c4001d', night: ['#a80d1c', '#0b52a6'] },
  { name: 'Midnight', board: '#231aa0', loop: '#ff6a00', thread: '#1c1496', glow: '#8dffd6', ink: '#231aa0', night: ['#140d66', '#7d18bd'] },
  { name: 'Limeade', board: '#b2e600', loop: '#7a1fd6', thread: '#c8ff2e', glow: '#c8ff2e', ink: '#6312b8', night: ['#3c6b00', '#5212a6'] },
  { name: 'Sky', board: '#1597ff', loop: '#e3123c', thread: '#ffe600', glow: '#ffe600', ink: '#0b3fc0', night: ['#0a50ae', '#a80c3c'] },
];
export const CLOTH_COUNT = CLOTHS.length;

/** How light a colour is to the eye, from 0 to 1. */
export function light(colour) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export const contrast = (a, b) => {
  const [x, y] = [light(a), light(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};
const DARKEST = '#140a2e';
/** Near black or white, whichever reads on a colour. */
export const readable = (colour) => (contrast(colour, DARKEST) >= contrast(colour, '#ffffff') ? DARKEST : '#ffffff');

/** A cloth's colours, by its number from 0. At night the cloths go deep and the thread is bright. */
export function lookOf(cloth, night) {
  const plain = CLOTHS[cloth % CLOTHS.length];
  const [board, loop] = night ? plain.night : [plain.board, plain.loop];
  const thread = night ? plain.glow : plain.thread;
  return {
    name: plain.name,
    board,
    loop,
    thread,
    ink: plain.ink,
    patch: night ? '#f1ebff' : '#ffffff',
    closed: mix(board, light(board) < 0.06 ? '#ffffff' : '#000000', 0.27),
    closedEdge: mix(board, light(board) < 0.06 ? '#000000' : '#ffffff', 0.6),
    onBoard: readable(board),
    onLoop: readable(loop),
    onThread: readable(thread),
    gold: '#ffb300',
  };
}
