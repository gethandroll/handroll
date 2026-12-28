// The creature a sound is: its body is the sound's own shape, wrapped round from the crown, where it starts, down both
// sides to the feet, where it ends. A tone has round flanks, a hiss has prickles. So no two sounds look alike, and the
// same sound looks the same on every phone.
import { looks } from './sound.js';

const SVG = 'http://www.w3.org/2000/svg';
const el = (name, attributes) => {
  const e = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) e.setAttribute(key, value);
  return e;
};
const f = (n) => n.toFixed(1);

/** The outline of a sound as an SVG path in a square of 100, with where its face goes. */
export function bodyOf(data) {
  const { levels, hiss } = looks(data);
  const n = levels.length;
  const spiky = Math.max(0, Math.min(1, (hiss - 0.12) * 2.2));
  // Quiet stretches keep half the size, so that even a click is somebody.
  const radius = levels.map((v) => 22 + 25 * v ** 0.75);
  const side = [];
  for (let i = 0; i < n; i++) {
    const turn = (Math.PI * (i + 0.5)) / n - Math.PI / 2;
    const at = (r, t) => [50 + r * 1.02 * Math.cos(t), 52 + r * 0.94 * Math.sin(t)];
    side.push(at(radius[i], turn));
    // Between two levels the outline dips: deep for a hiss, hardly for a tone.
    if (i < n - 1) side.push(at(((radius[i] + radius[i + 1]) / 2) * (0.99 - 0.24 * spiky), turn + Math.PI / n / 2));
  }
  // Every creature fills its pad, whatever its outline: grown alike both ways, and stretched a little where that leaves room.
  const xs = side.map(([x]) => x - 50);
  const ys = side.map(([, y]) => y);
  const [top, foot, broad] = [Math.min(...ys), Math.max(...ys), Math.max(...xs)];
  const [wx, wy] = [47 / broad, 92 / (foot - top)];
  const [sx, sy] = [Math.min(wx, wy * 1.3), Math.min(wy, wx * 1.3)];
  for (const p of side) [p[0], p[1]] = [50 + (p[0] - 50) * sx, 50 + (p[1] - (top + foot) / 2) * sy];
  const round = [...side, ...side.map(([x, y]) => [100 - x, y]).reverse()];
  let path = '';
  if (spiky > 0.35) path = `M${round.map((p) => p.map(f).join(' ')).join('L')}Z`;
  else {
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2].map(f).join(' ');
    path = `M${mid(round.at(-1), round[0])}`;
    round.forEach((p, i) => (path += `Q${p.map(f).join(' ')} ${mid(p, round[(i + 1) % round.length])}`));
    path += 'Z';
  }
  // The face sits a little above where the body is widest, and never on its rim.
  const most = side.reduce((best, p) => (p[0] > best[0] ? p : best));
  const y = Math.max(34, Math.min(50, most[1] - 8));
  return { path, y, long: data.length, spiky };
}

/** An svg that shows a creature; `show` gives it another body. The page styles its parts and opens its mouth. */
export function creature() {
  const svg = el('svg', { viewBox: '0 0 100 100', 'aria-hidden': 'true' });
  let shown;
  return {
    svg,
    show(body) {
      if (shown === body) return;
      shown = body;
      if (!body) return svg.replaceChildren(egg());
      const { path, y, long, spiky } = body;
      // A long sound has a third eye, a hiss narrow ones.
      const eyes = long > 28000 ? [-16, 0, 16] : [-12, 12];
      const r = eyes.length > 2 ? 7.4 : 9.6;
      const face = el('g', { class: 'face' });
      for (const dx of eyes) {
        const lift = dx === 0 ? y - 7 : y;
        face.append(
          el('ellipse', { class: 'eye', cx: 50 + dx, cy: lift, rx: r, ry: spiky > 0.35 ? r * 0.7 : r }),
          el('circle', { class: 'pupil', cx: 50 + dx + (dx ? -Math.sign(dx) * 2 : 0), cy: lift + 1, r: r * 0.46 }),
        );
      }
      face.append(el('ellipse', { class: 'mouth', cx: 50, cy: y + 17, rx: 9, ry: 7.5 }));
      svg.replaceChildren(el('path', { class: 'body', d: path }), face);
    },
  };
}

function egg() {
  const g = el('g', { class: 'egg' });
  g.append(
    el('path', { class: 'shell', d: 'M50 12C66 12 79 38 79 57C79 75 66 88 50 88C34 88 21 75 21 57C21 38 34 12 50 12Z' }),
    el('path', { class: 'crack', d: 'M24 52L34 44L42 55L51 43L60 55L68 45L76 52' }),
  );
  return g;
}
