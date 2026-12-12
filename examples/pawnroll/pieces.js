// Custom woodcut-style inline SVG chess pieces (no Unicode glyph drift across OSes).
const NS = 'http://www.w3.org/2000/svg';

function svgEl(tag, attrs = {}) {
  const node = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
  return node;
}

const SHAPES = {
  P: (g) => {
    g.append(
      svgEl('circle', { cx: 24, cy: 14.5, r: 6.2 }),
      svgEl('path', { d: 'M17 24h14l-2 9 5 5H14l5-5z' }),
      svgEl('rect', { x: 11, y: 38, width: 26, height: 5, rx: 2 }),
      svgEl('path', { d: 'M18.5 24h11', fill: 'none', stroke: 'var(--p-trim)', 'stroke-width': 2.2 })
    );
  },
  R: (g) => {
    g.append(
      svgEl('path', { d: 'M12 10h5v4h4.5v-4h5v4H31v-4h5v10l-3 3v12l3 3H12l3-3V23l-3-3z' }),
      svgEl('rect', { x: 10, y: 38, width: 28, height: 5, rx: 2 }),
      svgEl('path', { d: 'M16 23h16M16 34h16', fill: 'none', stroke: 'var(--p-trim)', 'stroke-width': 2 })
    );
  },
  N: (g) => {
    g.append(
      svgEl('path', { d: 'M15 38l2-11-5-2 1-5 6-6-1-5 6 2c7 1 12 7 12 15 0 5-2 9-4 12z' }),
      svgEl('rect', { x: 10, y: 38, width: 28, height: 5, rx: 2 }),
      svgEl('circle', { cx: 21, cy: 17.5, r: 1.6, fill: 'var(--p-stroke)', stroke: 'none' }),
      svgEl('path', { d: 'M27 16c3 2.5 4.5 7 3.5 13', fill: 'none', stroke: 'var(--p-trim)', 'stroke-width': 2 })
    );
  },
  B: (g) => {
    g.append(
      svgEl('circle', { cx: 24, cy: 9.5, r: 2.8 }),
      svgEl('path', { d: 'M24 12.5c-6.5 4-9 10-7.5 16.5L15 35l-2 3h22l-2-3-1.5-6C33 22.5 30.5 16.5 24 12.5z' }),
      svgEl('rect', { x: 10, y: 38, width: 28, height: 5, rx: 2 }),
      svgEl('path', { d: 'M20 19l8 8M18 33h12', fill: 'none', stroke: 'var(--p-trim)', 'stroke-width': 2.2 })
    );
  },
  Q: (g) => {
    g.append(
      svgEl('path', { d: 'M9 16l6 10 4-13 5 11 5-11 4 13 6-10-4 22H13z' }),
      svgEl('circle', { cx: 9, cy: 14, r: 2.2 }),
      svgEl('circle', { cx: 19, cy: 11, r: 2.2 }),
      svgEl('circle', { cx: 29, cy: 11, r: 2.2 }),
      svgEl('circle', { cx: 39, cy: 14, r: 2.2 }),
      svgEl('rect', { x: 10, y: 38, width: 28, height: 5, rx: 2 }),
      svgEl('path', { d: 'M15 33h18', fill: 'none', stroke: 'var(--p-trim)', 'stroke-width': 2.2 })
    );
  },
  K: (g) => {
    g.append(
      svgEl('path', { d: 'M24 5v9M20 9h8', fill: 'none', stroke: 'var(--p-trim)', 'stroke-width': 3.2 }),
      svgEl('path', { d: 'M13 20c0-4 4-6 11-6s11 2 11 6l-2 15 2 3H13l2-3z' }),
      svgEl('rect', { x: 10, y: 38, width: 28, height: 5, rx: 2 }),
      svgEl('path', { d: 'M17 24h14M24 18v14', fill: 'none', stroke: 'var(--p-trim)', 'stroke-width': 2 })
    );
  },
  W: (g) => {
    g.append(
      svgEl('polygon', { points: '24,5 28,15 39,12 33,22 42,29 31,31 32,41 24,35 16,41 17,31 6,29 15,22 9,12 20,15' }),
      svgEl('circle', { cx: 24, cy: 24, r: 5.5, fill: 'var(--p-stroke)', stroke: 'var(--p-trim)', 'stroke-width': 2 }),
      svgEl('circle', { cx: 24, cy: 24, r: 2, fill: 'var(--p-trim)', stroke: 'none' })
    );
  },
};

export function pieceSvg(type, side) {
  const svg = svgEl('svg', {
    viewBox: '0 0 48 48',
    class: `piece-svg ${side}`,
    'aria-hidden': 'true',
  });
  const g = svgEl('g', {
    fill: 'var(--p-fill)',
    stroke: 'var(--p-stroke)',
    'stroke-width': 2.4,
    'stroke-linejoin': 'round',
    'stroke-linecap': 'round',
  });
  (SHAPES[type] || SHAPES.P)(g);
  svg.append(g);
  return svg;
}
