// What happens on the cloth at the end of a round. Each fact learned is a patch held up large, sewn round by a needle, that
// then flies to its square, and its twin to the other one. The cloth already shows how things stand before any of it
// begins, so nothing here has to finish: the moving pieces lie over the cloth and are taken away.
import { DAYS, pairOf } from './facts.js';
import { patch } from './cloth.js';

/** Facts shown one by one. The rest of a long list go on together. */
const ONE_BY_ONE = 3;
const EASE = 'cubic-bezier(.3, 1.3, .5, 1)';

const NEEDLE =
  '<svg viewBox="0 0 60 60" aria-hidden="true"><path d="M8 52 47 13" stroke="#15161f" stroke-width="9" stroke-linecap="round"/><path d="M8 52 47 13" stroke="#e8eef4" stroke-width="5" stroke-linecap="round"/><path d="m41 19 5-5" stroke="#15161f" stroke-width="2.4" stroke-linecap="round"/><path d="M45 13C58 4 52 26 60 34" fill="none" stroke="#ff3b2a" stroke-width="4" stroke-linecap="round"/></svg>';

/**
 * Sews `facts` on and gives `moved` their larger patches, over `cloth`, which stands in `stage`. `sound(name, pitch)` plays.
 * Returns a promise of the end, and `stop`, which takes every piece away at once.
 */
export function sew({ cloth, stage, facts, moved, still, sound }) {
  const goal = new Map(); // squares that show how they stood before the round, until their patch lands
  const pieces = new Set();
  const running = new Set();
  let stopped = false;

  const move = (node, frames, options) => {
    const one = node.animate(frames, { fill: 'both', ...options });
    running.add(one);
    return one.finished.catch(() => {}).finally(() => running.delete(one));
  };
  const put = (node) => {
    pieces.add(node);
    stage.append(node);
    return node;
  };
  const squares = (id) => {
    const [a, b] = pairOf(id);
    return a === b ? [[a, b]] : [[a, b], [b, a]];
  };
  const land = (cell) => {
    cell.dataset.days = goal.get(cell);
    goal.delete(cell);
    if (!still) move(cell.firstChild, [{ scale: '1.45' }, { scale: '.92' }, { scale: '1' }], { duration: 260, easing: 'ease-out', fill: 'none' });
  };

  /** A patch in the middle of the cloth, sewn along its four sides, then taken to its squares. */
  async function show(id) {
    const [a, b] = pairOf(id);
    const box = stage.getBoundingClientRect();
    const side = Math.min(190, box.width * 0.56);
    const hero = patch(a, b, DAYS);
    hero.classList.add('hero');
    hero.style.width = `${side}px`;
    hero.append(Object.assign(document.createElement('span'), { textContent: `${a} × ${b} = ${a * b}` }));
    const seam = hero.children[1];
    const hidden = { top: 'inset(0 100% 90% 0)', right: 'inset(0 0 100% 90%)', bottom: 'inset(90% 0 0 100%)', left: 'inset(100% 90% 0 0)' };
    const shown = { top: 'inset(0 0 90% 0)', right: 'inset(0 0 0 90%)', bottom: 'inset(90% 0 0 0)', left: 'inset(0 90% 0 0)' };
    // Four seams, each shown from its beginning to its end: only their clip moves.
    seam.remove();
    const sides = ['top', 'right', 'bottom', 'left'].map((name) => {
      const line = seam.cloneNode();
      line.className = name;
      line.style.clipPath = hidden[name];
      return line;
    });
    hero.append(...sides);
    const needle = document.createElement('div');
    needle.className = 'needle';
    needle.innerHTML = NEEDLE;
    hero.append(needle);
    put(hero);
    sound('lift');
    await move(hero, [{ scale: '.3', rotate: '-14deg', opacity: 0 }, { scale: '1', rotate: '-3deg', opacity: 1 }], { duration: 320, easing: EASE });
    const corners = [
      [0, 0],
      [side, 0],
      [side, side],
      [0, side],
      [0, 0],
    ].map(([x, y]) => ({ translate: `${x}px ${y}px` }));
    const LAP = 1080;
    sides.forEach((line, i) => {
      move(line, [{ clipPath: hidden[line.className] }, { clipPath: shown[line.className] }], { duration: LAP / 4, delay: (i * LAP) / 4 });
    });
    for (let i = 0; i < 12; i++) setTimeout(() => !stopped && hero.isConnected && sound('stitch', 1 + (i % 3) * 0.12), (i * LAP) / 12);
    await move(needle, corners, { duration: LAP });
    needle.remove();
    if (stopped) return;
    const from = hero.getBoundingClientRect();
    const twins = squares(id).map(([x, y], i) => {
      const piece = i ? put(patch(x, y, DAYS)) : hero;
      if (i) {
        piece.classList.add('hero');
        piece.style.width = `${side}px`;
      }
      return { piece, cell: cloth.cell(x, y) };
    });
    sound('fly');
    await Promise.all(
      twins.map(async ({ piece, cell }, i) => {
        const to = cell.getBoundingClientRect();
        const by = `${to.x + to.width / 2 - from.x - from.width / 2}px ${to.y + to.height / 2 - from.y - from.height / 2}px`;
        await move(piece, [{ translate: '0 0', scale: '1', rotate: '-3deg', opacity: 1 }, { translate: by, scale: `${to.width / side}`, rotate: '0deg', opacity: 1 }], {
          duration: 420,
          delay: i * 90,
          easing: 'cubic-bezier(.5, 0, .4, 1)',
        });
        piece.remove();
        land(cell);
        sound('land', i ? 1.25 : 1);
      }),
    );
  }

  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const waiting = facts.flatMap(squares).map(([a, b]) => cloth.cell(a, b)).filter(Boolean);
  const larger = moved.flatMap(squares).map(([a, b]) => cloth.cell(a, b)).filter(Boolean);

  async function run() {
    if (still) return;
    for (const cell of [...waiting, ...larger]) {
      goal.set(cell, cell.dataset.days);
      cell.dataset.days -= 1;
    }
    await wait(250);
    for (const id of facts.slice(0, ONE_BY_ONE)) {
      if (stopped) return;
      await show(id);
    }
    const rest = waiting.filter((cell) => goal.has(cell));
    for (const cell of [...rest, ...larger]) {
      if (stopped) return;
      land(cell);
      sound(rest.includes(cell) ? 'land' : 'stitch', 1 + Math.random() * 0.3);
      await wait(70);
    }
  }
  const stop = () => {
    stopped = true;
    for (const one of running) one.cancel();
    for (const piece of pieces) piece.remove();
    for (const [cell, days] of goal) cell.dataset.days = days;
    goal.clear();
  };
  // Whatever goes wrong on the way, the cloth is left as it stands.
  return { ended: run().finally(stop), stop };
}
