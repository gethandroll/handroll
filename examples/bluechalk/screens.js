// Blue Chalk's screens beside the table: the school, the record and the settings. Each is painted from what it is given and
// says back only what was tapped.
import { LEVELS } from './ai.js';
import { LESSONS } from './lessons.js';
import { LENGTH, POCKETS, WIDTH } from './sim.js';
import { colourOf } from './scene.js';

export const h = (tag, props = {}, ...kids) => {
  const el = Object.assign(document.createElement(tag), props);
  el.append(...kids);
  return el;
};
export const FACES = ['rookie', 'regular', 'shark', 'friend'];

/** Puts other controls in the place of the ones there, and leaves the keyboard's focus on the one it was on. */
function repaint(el, kids) {
  const all = () => [...el.querySelectorAll('button, input')];
  const at = all().indexOf(document.activeElement);
  el.replaceChildren(...kids);
  if (at >= 0) all()[at]?.focus({ preventScroll: true });
}

/** A row of choices, one of them on. */
export function choices(el, list, value, pick) {
  repaint(el, list.map(([key, text]) => {
    const b = h('button', { type: 'button', role: 'radio', textContent: text });
    b.setAttribute('aria-checked', String(key === value));
    b.addEventListener('click', () => pick(key));
    return b;
  }));
}

/** A lesson's table, small and on its side: the balls, the ring and the pocket meant. */
function picture({ balls, goal }) {
  const svg = (name, props) => {
    const el = document.createElementNS('http://www.w3.org/2000/svg', name);
    for (const [k, v] of Object.entries(props)) el.setAttribute(k, v);
    return el;
  };
  // The far end is to the right.
  const X = (y) => ((y + LENGTH / 2) * 40).toFixed(1), Y = (x) => ((x + WIDTH / 2) * 40).toFixed(1);
  const el = svg('svg', { viewBox: '-6 -6 105.5 58.7', class: 'mini', 'aria-hidden': 'true' });
  el.append(svg('rect', { x: -5, y: -5, width: 103.5, height: 56.7, rx: 5, fill: '#ff2b7d' }), svg('rect', { x: 0, y: 0, width: 93.5, height: 46.7, fill: '#0fb3e6' }));
  const meant = Object.values(goal.pot ?? {});
  POCKETS.forEach((p, k) => el.append(svg('circle', { cx: X(p.y * 0.985), cy: Y(p.x * 0.97), r: 3.4, fill: meant.includes(k) || meant.includes(-1) ? '#ffd400' : '#180a55' })));
  if (goal.back !== undefined) el.append(svg('rect', { x: X(goal.back), y: 0, width: 2, height: 46.7, fill: '#ff2b7d' }));
  if (goal.land) el.append(svg('circle', { cx: X(goal.land[1]), cy: Y(goal.land[0]), r: Math.max(4, goal.land[2] * 40), fill: 'none', stroke: '#ff2b7d', 'stroke-width': 2 }));
  for (const [n, [x, y]] of Object.entries(balls)) el.append(svg('circle', { cx: X(y), cy: Y(x), r: 2.7, fill: colourOf(Number(n)) }));
  return el;
}

export function paintSchool(el, done, open) {
  el.replaceChildren(...[['learn', 'Shots to learn'], ['trick', 'Tricks']].map(([shelf, title]) => {
    const all = LESSONS.filter((l) => l.shelf === shelf);
    const list = h('ol', { className: 'lessons' }, ...all.map((lesson) => {
      const how = done.get(lesson.id);
      const b = h('button', { type: 'button' }, picture(lesson), h('b', { textContent: lesson.name }), h('span', { textContent: how ? (how.tries === 1 ? '✓ First try' : `✓ ${how.tries} tries`) : '' }));
      if (how) b.classList.add('done');
      b.addEventListener('click', () => open(lesson));
      return h('li', {}, b);
    }));
    return h('section', {}, h('h3', { textContent: `${title} · ${all.filter((l) => done.has(l.id)).length} of ${all.length}` }), list);
  }));
}

export function paintRecord(el, matches, done) {
  const boxes = [];
  const fact = (name, value, note = '') => boxes.push(h('div', { className: 'fact' }, h('b', { textContent: String(value) }), h('span', { textContent: name }), h('small', { textContent: note })));
  for (const [game, words] of [['eight', 'eight-ball'], ['nine', 'nine-ball']])
    FACES.slice(0, 3).forEach((face, i) => {
      const all = matches.filter((m) => m.game === game && m.against === face);
      const won = all.filter((m) => m.won).length;
      if (all.length) fact(`${won === 1 ? 'win' : 'wins'} at ${words} against ${LEVELS[i].name}`, won, `of ${all.length}`);
    });
  const runs = matches.map((m) => m.best ?? 0);
  if (runs.length) fact('balls in your best run', Math.max(...runs));
  const clears = matches.filter((m) => m.game === 'clear').map((m) => m.shots);
  if (clears.length) fact('shots, your fewest to clear the table', Math.min(...clears), `${clears.length} ${clears.length === 1 ? 'table' : 'tables'} cleared`);
  if (done.size) fact('lessons and tricks done', done.size, `of ${LESSONS.length}`);
  el.replaceChildren(...boxes);
}

/** `set(name, value)` keeps a setting; the screen is then painted again, but for a name, which stands in its box already. */
export function paintSettings(el, prefs, soundOn, set) {
  const row = (title, note, name, list, value) => {
    const pick = h('div', { className: 'pick', role: 'radiogroup', ariaLabel: title });
    choices(pick, list, value, (v) => set(name, v));
    return h('div', { className: 'option' }, h('h3', { textContent: title }), h('p', { textContent: note }), pick);
  };
  const names = h('div', { className: 'option names' }, h('h3', { textContent: 'Names for two' }), ...[0, 1].map((i) => {
    const input = h('input', { type: 'text', value: prefs.names[i], maxLength: 12, autocomplete: 'off', ariaLabel: `Name of player ${i + 1}, up to 12 letters` });
    input.addEventListener('focus', () => input.select());
    input.addEventListener('change', () => {
      prefs.names[i] = input.value = input.value.trim() || `Player ${i + 1}`;
      set('names', prefs.names);
    });
    return input;
  }));
  repaint(el, [
    row('Sound', 'Clicks, cushions and pockets.', 'sound', [[true, 'On'], [false, 'Off']], soundOn),
    row('Race', 'Racks to win a match. From the next match.', 'race', [[1, 'To 1'], [3, 'To 3'], [5, 'To 5']], prefs.race),
    row('Guide', 'How far past the hit the lines go.', 'guide', [['long', 'Long'], ['short', 'Short'], ['off', 'None']], prefs.guide),
    row('Hand', 'Which way the cue pulls.', 'hand', [['right', 'Right'], ['left', 'Left']], prefs.hand),
    row('Calling, at eight-ball', 'The world rules call every shot. From the next rack.', 'callAll', [[false, 'Only the 8'], [true, 'Every shot']], prefs.callAll),
    names,
  ]);
}
