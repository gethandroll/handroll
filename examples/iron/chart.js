// The charts: one line over time, and bars for weeks. Drawn as SVG, in the page's own colours. A finger or an arrow key
// on the line reads a day off it; what a chart shows is also in the list under it.
import { h, s } from './page.js';

const W = 340;
const H = 190;
const EDGE = { left: 6, right: 44, top: 14, bottom: 22 };

/** Round numbers from below `low` to above `high`, three or four of them. */
function steps(low, high) {
  const span = high - low || Math.max(1, Math.abs(high) * 0.1);
  const rough = span / 2;
  const ten = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((n) => n * ten).find((n) => n >= rough);
  const from = Math.floor(low / step + 1e-9) * step;
  const out = [];
  for (let v = from; out.length < 2 || out.at(-1) < high - 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
  return out;
}

const short = (t, wide) => new Intl.DateTimeFormat(undefined, wide ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' }).format(t);

/** `points` are `{t, value, best}`, the oldest first; `say` puts a value in words; `picked` is the one read off, `pick` changes it. */
export function lineChart(points, { say, tick = say, picked, pick, label }) {
  const marks = steps(Math.min(...points.map((p) => p.value)), Math.max(...points.map((p) => p.value)));
  const [low, high] = [marks[0], marks.at(-1)];
  const [first, last] = [points[0].t, points.at(-1).t];
  const right = W - EDGE.right;
  const x = (t) => (last === first ? (EDGE.left + right) / 2 : EDGE.left + 6 + ((t - first) / (last - first)) * (right - EDGE.left - 12));
  const y = (v) => H - EDGE.bottom - ((v - low) / (high - low)) * (H - EDGE.top - EDGE.bottom);
  const at = Math.min(picked ?? points.length - 1, points.length - 1);
  const on = points[at];
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.value).toFixed(1)}`).join('');
  const near = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    pick(points.reduce((b, p, i) => (Math.abs(x(p.t) - px) < Math.abs(x(points[b].t) - px) ? i : b), 0));
  };
  const keys = (e) => {
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: points.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    pick(Math.max(0, Math.min(points.length - 1, to)));
  };
  const wide = last - first > 300 * 86_400_000;
  return h(
    'figure',
    { class: 'chart' },
    h('figcaption', {}, h('b', {}, say(on.value)), h('span', {}, new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(on.t)), on.best && h('em', {}, 'a best')),
    s(
      'svg',
      { viewBox: `0 0 ${W} ${H}`, role: 'slider', tabindex: '0', 'aria-label': label, 'aria-valuemin': 1, 'aria-valuemax': points.length, 'aria-valuenow': at + 1, 'aria-valuetext': `${say(on.value)}, ${short(on.t, false)}`, onclick: near, onkeydown: keys },
      marks.map((v) => [s('path', { class: 'grid', d: `M${EDGE.left} ${y(v)}H${right}` }), s('text', { x: W - 2, y: y(v) + 4, 'text-anchor': 'end' }, tick(v))]),
      s('path', { class: 'under', d: `${line}L${x(last).toFixed(1)} ${H - EDGE.bottom}L${x(first).toFixed(1)} ${H - EDGE.bottom}Z` }),
      s('path', { class: 'at', d: `M${x(on.t)} ${EDGE.top - 6}V${H - EDGE.bottom}` }),
      s('path', { class: 'line', d: line }),
      points.map((p, i) => (p.best || points.length < 20 || i === at) && s('circle', { class: `${p.best ? 'best' : ''} ${i === at ? 'on' : ''}`, cx: x(p.t), cy: y(p.value), r: i === at ? 7 : p.best ? 5 : 4 })),
      s('text', { x: EDGE.left, y: H - 4 }, short(first, wide)),
      last !== first && s('text', { x: right, y: H - 4, 'text-anchor': 'end' }, short(last, wide)),
    ),
  );
}

/** A small line with no words, for a list. */
export function spark(values) {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const x = (i) => (values.length < 2 ? 30 : 3 + (i / (values.length - 1)) * 54);
  const y = (v) => (high === low ? 14 : 25 - ((v - low) / (high - low)) * 22);
  return s(
    'svg',
    { class: 'spark', viewBox: '0 0 60 28', 'aria-hidden': 'true' },
    values.length > 1 && s('path', { d: values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('') }),
    s('circle', { cx: x(values.length - 1), cy: y(values.at(-1)), r: 3 }),
  );
}

/** A bar for each week: `{t, n}`, the oldest first. */
export function weekBars(weeks, label) {
  const top = Math.max(3, ...weeks.map((w) => w.n));
  return h(
    'ol',
    { class: 'weeks', 'aria-label': label },
    weeks.map((w, i) => {
      const words = `Week of ${short(w.t, false)}: ${w.n}`;
      return h('li', { class: `${w.n ? '' : 'none'} ${i === weeks.length - 1 ? 'now' : ''}`, title: words }, h('span', { class: 'vh' }, words), h('b', { 'aria-hidden': 'true' }, w.n || ''), s('svg', { viewBox: `0 0 20 ${top * 20}`, preserveAspectRatio: 'none', 'aria-hidden': 'true' }, Array.from({ length: w.n }, (_, k) => s('rect', { x: 0, y: (top - 1 - k) * 20 + 2, width: 20, height: 18, rx: 2 }))), h('small', { 'aria-hidden': 'true' }, i % 3 === 2 ? short(w.t, false) : ''));
    }),
  );
}
