// The places a page can open on. Each is a stage: a backdrop with its own skyline, strips of scenery that stand across the
// book, the ground printed on the page, where the floor is in each row, and the dressing that is there before the story
// adds anything.
import { arcTop, box, dark, el, fluff, lay, mix, poly, rib, star, stream } from './paper.js';

export const HALF = 4.1; // half the book's width, less a margin
export const LIGHTS = ['day', 'dusk', 'night', 'dawn'];

/** The paper the sky is cut from, by the hour: the sheet behind, then arcs of light rising from the horizon. */
const SKY = {
  day: { sheet: '#69b9de', arcs: ['#8accE6', '#b2deec', '#d9eff0'], star: 0, hill: 0 },
  dawn: { sheet: '#8aa9d8', arcs: ['#d7a9c3', '#f6b9a4', '#fcdca4'], star: 0.25, hill: 0.12 },
  dusk: { sheet: '#4b4a8c', arcs: ['#8d5794', '#dd7674', '#f8ae62'], star: 0.5, hill: 0.22 },
  night: { sheet: '#203a7c', arcs: ['#294891', '#3459a5', '#4a72b8'], star: 1, hill: 0.36 },
};

/** A stage colour as it looks at this hour: the paper itself is darker at night. */
const tone = (hour) => (colour) => mix(colour, hour === 'dawn' ? '#7a5a9a' : hour === 'dusk' ? '#4a2f6e' : '#152a63', SKY[hour].hill);

/** The skyline: a strip from the left edge to the right whose top follows `top(x)` in `k` steps, cut smooth or straight. */
function skyline(top, k = 24, smooth = true) {
  const p = [];
  for (let i = 0; i <= k; i++) {
    const x = -HALF + (2 * HALF * i) / k;
    p.push(x, top(x, i));
  }
  if (!smooth) return poly(-HALF, 0, ...p, HALF, 0);
  // The top is one smooth cut; the sides and the foot are straight.
  const c = p.length / 2;
  const g = (i) => [p[Math.min(c - 1, Math.max(0, i)) * 2], p[Math.min(c - 1, Math.max(0, i)) * 2 + 1]];
  let d = `M${-HALF} 0 L${g(0).join(' ')}`;
  for (let i = 0; i < c - 1; i++) {
    const [a, b, e, f] = [g(i - 1), g(i), g(i + 1), g(i + 2)];
    d += ` C${[b[0] + (e[0] - a[0]) / 6, b[1] + (e[1] - a[1]) / 6].map(r3).join(' ')} ${[e[0] - (f[0] - b[0]) / 6, e[1] - (f[1] - b[1]) / 6].map(r3).join(' ')} ${e.map(r3).join(' ')}`;
  }
  return `${d} L${HALF} 0 Z`;
}
const r3 = (v) => Math.round(v * 1000) / 1000;

/** Scallops: `k` round lobes whose tops follow `h(t)`, t from 0 to 1 across. */
function scallops(k, h, bulge = 0.62) {
  let d = `M${-HALF} 0 L${-HALF} ${r3(h(0) - 0.2)}`;
  const w = (2 * HALF) / k;
  for (let i = 0; i < k; i++) {
    const a = -HALF + i * w;
    const y0 = i ? h(i / k) - 0.05 : h(0) - 0.2;
    const y1 = i < k - 1 ? h((i + 1) / k) - 0.05 : h(1) - 0.2;
    const t = h((i + 0.5) / k) + bulge;
    d += ` C${r3(a - w * 0.06)} ${r3(y0 + (t - y0) * 0.75)} ${r3(a + w * 0.16)} ${r3(t)} ${r3(a + w / 2)} ${r3(t)} C${r3(a + w * 0.84)} ${r3(t)} ${r3(a + w * 1.06)} ${r3(y1 + (t - y1) * 0.75)} ${r3(a + w)} ${r3(y1)}`;
  }
  return `${d} L${HALF} 0 Z`;
}

const dome = (lo, hi) => (t) => lo + Math.sin(Math.PI * Math.min(1, Math.max(0, t))) * (hi - lo);

/** A strip of waves, `h` high, whose crests lean one way. */
function waves(h, amp, k, lean = 0.35) {
  const w = (2 * HALF) / k;
  let d = `M${-HALF} 0 L${-HALF} ${h}`;
  for (let i = 0; i < k; i++) {
    const a = -HALF + i * w;
    d += ` C${r3(a + w * 0.3)} ${r3(h)} ${r3(a + w * (0.35 + lean * 0.3))} ${r3(h + amp)} ${r3(a + w * (0.5 + lean * 0.4))} ${r3(h + amp)} C${r3(a + w * (0.72 + lean * 0.35))} ${r3(h + amp)} ${r3(a + w * 0.86)} ${r3(h + amp * 0.1)} ${r3(a + w)} ${h}`;
  }
  return `${d} L${HALF} 0 Z`;
}

/** The arcs of light behind everything, inside a skyline that is `top` high in the middle. */
const arcs = (hour, cx, foot, radii) =>
  radii.map((r, i) => {
    const left = Math.max(-HALF, cx - r);
    const right = Math.min(HALF, cx + r);
    const y = (x) => foot + Math.sqrt(Math.max(0, r * r - (x - cx) ** 2)) * 0.86;
    let d = `M${r3(left)} 0`;
    for (let s = 0; s <= 28; s++) {
      const x = left + ((right - left) * s) / 28;
      d += ` L${r3(x)} ${r3(y(x))}`;
    }
    return lay(SKY[hour].arcs[i], i + 1, `${d} L${r3(right)} 0 Z`);
  });

/** Stars cut from bright paper, kept off the horizon and off the edge. */
function stars(hour, seed, inside, z = 4) {
  const r = stream(seed);
  const out = [];
  const many = Math.round(30 * SKY[hour].star);
  for (let i = 0; i < 90 && out.length < many; i++) {
    const x = (r() * 2 - 1) * (HALF - 0.35);
    const y = 1.1 + r() * 2.9;
    const size = 0.035 + r() ** 3 * 0.075;
    if (y + 0.25 < inside(x)) out.push(lay('#ffe28a', z, star(x, y, size, 5, 0.45, r() * 0.6), { glow: 0.85, thin: true }));
  }
  return out;
}

const PLACES = {
  sea(hour, seed) {
    const t = tone(hour);
    const h = dome(2.35, 3.55);
    const top = (x) => h((x + HALF) / (2 * HALF));
    const blue = ['#136b98', '#1892bb', '#2fbad0', '#86dfd8'].map(t);
    return {
      back: [lay(SKY[hour].sheet, 0, scallops(7, h)), ...arcs(hour, -0.9, 0.35, [3.1, 2.3, 1.55]), ...stars(hour, seed, top)],
      strips: [
        { z: -1.72, slide: 0.03, layers: [lay(dark(blue[0], 0.16), 0, waves(0.5, 0.13, 13))] },
        { z: -0.8, slide: 0.05, layers: [lay(blue[0], 0, waves(0.46, 0.18, 10)), lay(mix(blue[0], '#8fdcec', 0.24), 1, waves(0.24, 0.16, 11, 0.1))] },
        { z: 0.42, slide: -0.06, layers: [lay(blue[1], 0, waves(0.4, 0.2, 9)), lay(mix(blue[1], '#9be6ef', 0.28), 1, waves(0.19, 0.15, 10, 0.1))] },
        { z: 1.62, slide: 0.06, layers: [lay(blue[2], 0, waves(0.32, 0.18, 9)), lay(mix(blue[2], '#b9f2ee', 0.36), 1, waves(0.14, 0.13, 10, 0.1))] },
        { z: 2.36, slide: -0.05, layers: [lay(blue[3], 0, waves(0.17, 0.14, 10)), lay(mix(blue[3], '#effcf2', 0.5), 1, waves(0.05, 0.1, 11, 0.1))] },
      ],
      floor: { back: 0.12, middle: 0.1, front: 0.06 },
      ground: { base: t('#1b7c9f'), ink: t('#2f97b6'), print: 'waves' },
      wet: true,
      dress: [
        { piece: 'headland', at: 9.6, row: 'back', size: 0.8 },
        { piece: 'cloud', at: 1.1, row: 'sky', size: 0.9 },
        { piece: 'cloud', at: 7.2, row: 'sky', size: 0.7 },
      ],
    };
  },

  underwater(hour, seed) {
    const deep = { day: 0, dawn: 0.12, dusk: 0.3, night: 0.45 }[hour];
    const t = (c) => mix(c, '#0f2a5c', deep);
    const sand = (c) => mix(c, '#4a86a6', deep * 1.5);
    const top = (x) => 3.3 + Math.sin(x * 1.5 + 0.4) * 0.16 + Math.sin(x * 3.1) * 0.07;
    const ray = (x, w, lean) => lay('#4c7f78', 3, poly(x, 3.05, x + w, 3.05, x + w * 2.4 + lean, 0, x + lean - w, 0), { veil: true, thin: true });
    const r = stream(seed);
    return {
      back: [
        lay(t('#8fdcdc'), 0, skyline(top, 26)), lay(t('#4dbccb'), 1, skyline((x) => top(x + 0.8) - 0.34, 26)), lay(t('#2a9dbb'), 2, skyline((x) => top(x * 0.8 + 2) - 1, 22)), lay(t('#1f7ea6'), 3, skyline((x) => 1.3 + Math.sin(x * 1.1) * 0.3, 20)),
        ray(-1.6, 0.4, -0.5), ray(1, 0.3, 0.5), ...Array.from({ length: 14 }, () => { const [x, y, q] = [(r() * 2 - 1) * 3.6, 0.9 + r() * 1.9, 0.04 + r() * 0.05]; return lay(t('#d6f6f4'), 4, `${el(x, y, q)}|${el(x, y, q * 0.65)}`, { thin: true }); }),
      ],
      strips: [
        { z: -1.75, layers: [lay(t('#1b6a94'), 0, skyline((x) => 0.75 + Math.abs(Math.sin(x * 1.3 + 1)) * 0.5, 18, false))] },
        { z: 1.75, layers: [lay(sand('#e9cf96'), 0, skyline((x) => 0.2 + Math.sin(x * 1.4) * 0.09, 22)), lay(sand('#d4b272'), 1, skyline((x) => 0.1 + Math.sin(x * 1.9 + 2) * 0.05, 22))] },
        { z: 2.4, layers: [-3.7, -3.2, 3.3, 3.75].map((x, i) => lay(t(i % 2 ? '#2f9d80' : '#1f8272'), i % 2, rib(0.17, 0.04, x, 0, x + 0.12, 0.4, x - 0.08, 0.75, x + 0.06, 1.05 + (i % 2) * 0.2))) },
      ],
      floor: { back: 0, middle: 0, front: 0 }, ground: { base: sand('#e4c88d'), ink: sand('#c9a566'), print: 'sand' }, under: true,
      dress: [{ piece: 'reef', at: 9.2, row: 'middle' }, { piece: 'seaweed', at: 0.4, row: 'middle' }, { piece: 'shell', at: 8.9, row: 'front', size: 0.7 }, { piece: 'reef', at: 1.8, row: 'back', colour: 'coral', size: 0.9 }],
    };
  },
  woods(hour, seed) {
    const t = tone(hour);
    const h = (x) => 2.95 + Math.cos(x * 0.42) * 0.45;
    // Treetops, not scallops: a run of points of many heights.
    const tops = (y, step, phase) => skyline((x, i) => y + Math.cos(x * 0.42) * 0.42 + (i % 2 ? 0.42 : 0) + Math.sin(i * 2.3 + phase) * 0.14, step, false);
    const trunk = (x, w, z, c) => lay(c, z, `M${x - w} 0 C${x - w * 0.5} .6 ${x - w * 0.6} 1.6 ${x - w * 0.5} 2.4 L${x + w * 0.5} 2.4 C${x + w * 0.6} 1.6 ${x + w * 0.5} .6 ${x + w} 0 Z`);
    return {
      back: [lay(SKY[hour].sheet, 0, tops(h(0) - 0.35, 30, 0)), ...arcs(hour, 0.7, 0.2, [2.7, 2, 1.3]), ...stars(hour, seed, (x) => h(x) - 0.5), lay(t('#5d9a86'), 5, skyline((x, i) => 1 + (i % 2 ? 0.5 : 0) + Math.sin(i * 1.7) * 0.16 + Math.abs(x) * 0.1, 26, false))],
      strips: [
        { z: -1.75, layers: [...[-3.55, -2.7, 3.0, 3.72].map((x, i) => trunk(x, 0.2 + (i % 2) * 0.06, i % 2, t(i % 2 ? '#5e4436' : '#7a5a44'))), lay(t('#2e7358'), 2, `M${-HALF} 1.9 C${-HALF} 3 -3.3 2.9 -2.9 2.6 C-2.3 2.6 -1.9 2.2 -2.3 1.9 C-2.7 1.6 -3.6 1.5 ${-HALF} 1.9 Z`), lay(t('#3b8a68'), 2, `M${HALF} 1.9 C${HALF} 3 3.3 2.9 2.9 2.55 C2.4 2.5 2.1 2.2 2.4 1.9 C2.8 1.6 3.6 1.5 ${HALF} 1.9 Z`)] },
        { z: -0.75, layers: [lay(t('#3f8f66'), 0, skyline((x) => 0.26 + Math.sin(x * 2.1) * 0.08 + Math.abs(x) * 0.05, 26))] },
        { z: 2.1, layers: [lay(t('#2f7a55'), 0, skyline((x, i) => 0.1 + (i % 2 ? 0.16 : 0) + Math.sin(i * 1.9) * 0.04, 64, false)), lay(t('#56a36c'), 1, skyline((x, i) => 0.05 + (i % 2 ? 0.11 : 0) + Math.sin(i * 2.7) * 0.03, 56, false))] },
      ],
      floor: { back: 0, middle: 0, front: 0 }, ground: { base: t('#4f9a68'), ink: t('#7fbf78'), print: 'leaves' },
      dress: [{ piece: 'pine', at: 1.7, row: 'back', size: 0.95 }, { piece: 'pine', at: 8.3, row: 'back', size: 0.85 }, { piece: 'mushroom', at: 9.4, row: 'front', size: 0.7 }, { piece: 'bush', at: 0.4, row: 'middle', size: 0.8 }],
    };
  },
  meadow(hour, seed) {
    const t = tone(hour);
    const top = (x) => 3.35 - (x / HALF) ** 2 * 1.25;
    return {
      back: [lay(SKY[hour].sheet, 0, skyline(top, 30)), ...arcs(hour, 1.4, 0.4, [2.5, 1.8, 1.15]), ...stars(hour, seed, top), lay(t('#8cc48a'), 5, skyline((x) => 0.95 + Math.sin(x * 0.9 + 0.6) * 0.3, 20)), lay(t('#6bb173'), 6, skyline((x) => 0.7 + Math.sin(x * 0.8 + 3) * 0.24, 20))],
      strips: [
        { z: -1.7, layers: [lay(t('#56a467'), 0, skyline((x) => 0.4 + Math.sin(x * 0.75 + 1) * 0.2, 20))] },
        { z: 2.1, slide: 0.02, layers: [lay(t('#4b9a5c'), 0, skyline((x, i) => 0.08 + (i % 2 ? 0.2 : 0) + Math.sin(i * 1.9) * 0.05, 70, false)), ...[-3.5, -2.9, -1.2, 0.8, 2.6, 3.4].flatMap((x, i) => [lay(t(['#f39cb1', '#ffc93c', '#fdf8ec'][i % 3]), 1, fluff(x, 0.32 + (i % 2) * 0.08, 0.07, 6, 0.07, 0.5)), lay(t('#f2963a'), 2, el(x, 0.32 + (i % 2) * 0.08, 0.03), { thin: true })])] },
      ],
      floor: { back: 0, middle: 0, front: 0 }, ground: { base: t('#74b96b'), ink: t('#4f9e5e'), print: 'grass' },
      dress: [{ piece: 'tree', at: 0.7, row: 'back', size: 0.9 }, { piece: 'cloud', at: 8, row: 'sky', size: 0.8 }, { piece: 'flower', at: 9.5, row: 'front', size: 0.75 }, { piece: 'bush', at: 9, row: 'middle', size: 0.7 }],
    };
  },
  town(hour, seed) {
    const t = tone(hour);
    const roofs = [[-4.1, 0.95, 2.1, 0], [-3.15, 0.85, 2.6, 1], [-2.3, 1.1, 2.3, 2], [-1.2, 0.8, 3, 1], [-0.4, 1.2, 2.5, 0], [0.8, 0.85, 3.1, 2], [1.65, 0.95, 2.5, 1], [2.6, 0.7, 2.85, 0], [3.3, 0.8, 2.2, 2]];
    // One sheet of roofs: the town's own outline, with the sky painted in the windows' light behind.
    let d = `M${-HALF} 0`;
    for (const [x, w, h, kind] of roofs) d += kind === 0 ? ` L${r3(x)} ${h - 0.3} L${r3(x + w / 2)} ${h + 0.3} L${r3(x + w)} ${h - 0.3}` : kind === 1 ? ` L${r3(x)} ${h} L${r3(x + w)} ${h}` : ` L${r3(x)} ${h - 0.3} C${r3(x)} ${h + 0.2} ${r3(x + w)} ${h + 0.2} ${r3(x + w)} ${h - 0.3}`;
    const r = stream(seed);
    const front = [['#c56a5a', -4.05, 1.1, 1.5], ['#d9a15c', -2.95, 0.9, 1.15], ['#6f8fa8', -2.05, 1.2, 1.65], ['#b9726e', -0.85, 1, 1.2], ['#7ba28d', 0.15, 1.15, 1.5], ['#cf8a62', 1.3, 0.95, 1.1], ['#7f7fae', 2.25, 0.95, 1.6], ['#c9a15f', 3.2, 0.88, 1.3]];
    return {
      back: [
        lay(SKY[hour].sheet, 0, skyline((x) => 3.55 - Math.abs(x) * 0.1 - (Math.abs(x) > 3.6 ? 0.25 : 0), 24)), ...arcs(hour, -0.4, 0.3, [2.9, 2.1, 1.3]), ...stars(hour, seed, (x) => 3.3 - Math.abs(x) * 0.1),
        lay(t('#54688f'), 5, `${d} L${HALF} 0 Z`),
        ...roofs.flatMap(([x, w, h]) => [0.24, 0.62].flatMap((f) => [1.75, 2.1, 2.45].filter((y) => y < h - 0.45 && r() < 0.75).map((y) => lay('#ffd873', 6, box(r3(x + w * f), y, 0.12, 0.17), { glow: SKY[hour].star ? 0.9 : 0.15, thin: true })))),
      ],
      strips: [
        { z: -1.75, layers: front.flatMap(([c, x, w, h], i) => [lay(t(c), i % 2, i % 3 === 1 ? poly(x, 0, x, h, x + w / 2, h + 0.5, x + w, h, x + w, 0) : box(x, 0, w, h + 0.2)), ...(i % 3 === 1 ? [] : [lay(t(dark(c, 0.3)), 2, box(x - 0.04, h + 0.12, w + 0.08, 0.12))]), ...[0.22, 0.62].flatMap((f) => [0.45, 0.95].filter((y) => y < h - 0.25).map((y) => lay('#ffe08a', 2, arcTop(x + w * f - 0.02, y, 0.2, 0.3, 0.08), { glow: (i * 3 + y * 20 + f * 10) % 3 < 2 && SKY[hour].star ? 0.9 : 0.15, thin: true })))]) },
        { z: 2.15, layers: [lay(t('#8794a4'), 0, box(-HALF, 0, HALF * 2, 0.16)), ...Array.from({ length: 14 }, (_, i) => lay(t('#a7b2be'), 1, box(-HALF + 0.05 + i * 0.585, 0.09, 0.5, 0.07, 0.02), { thin: true }))] },
      ],
      floor: { back: 0, middle: 0, front: 0 }, ground: { base: t('#8c9bab'), ink: t('#a7b4c0'), print: 'stones' },
      dress: [{ piece: 'lamp post', at: 1.2, row: 'middle' }, { piece: 'tree', at: 9.2, row: 'middle', size: 0.7 }],
    };
  },
  snow(hour, seed) {
    const t = tone(hour);
    const peaks = [-HALF, 2.0, -3.3, 2.75, -2.6, 2.2, -1.5, 3.55, -0.5, 2.5, 0.2, 2.9, 1, 2.3, 2.1, 3.3, 3, 2.35, 3.6, 2.7, HALF, 2.1];
    const cap = (x, y, w, h) => lay(t('#f6fbff'), 6, poly(x, y, x + w, y - h, x + w * 0.5, y - h * 0.8, x + w * 0.15, y - h * 1.15, x - w * 0.25, y - h * 0.75, x - w * 0.6, y - h * 1.1, x - w, y - h));
    return {
      back: [
        lay(SKY[hour].sheet, 0, poly(-HALF, 0, ...peaks, HALF, 0)), ...arcs(hour, 0.4, 0.4, [2.5, 1.9, 1.25]), ...stars(hour, seed, (x) => 2.4 - Math.abs(x) * 0.05),
        lay(t('#7d9fc4'), 5, poly(-HALF, 0, -HALF, 1.1, -2.9, 2.2, -1.9, 1.2, -1.2, 1.6, 0, 0.8, 1.2, 1.7, 1.7, 1.4, 2.8, 2.35, HALF, 1.2, HALF, 0)), cap(-2.9, 2.2, 0.5, 0.5), cap(2.8, 2.35, 0.55, 0.52), cap(1.2, 1.7, 0.3, 0.26),
      ],
      strips: [
        { z: -1.7, layers: [lay(t('#c3d9ea'), 0, skyline((x) => 0.55 + Math.sin(x * 0.9 + 2) * 0.24, 20)), ...[-3.4, -2.9, 2.5, 3.1, 3.6].map((x, i) => lay(t(i % 2 ? '#4f8a80' : '#3b7470'), 1, poly(x - 0.24, 0.3, x, 1.15 + (i % 2) * 0.24, x + 0.24, 0.3)))] },
        { z: 0.45, layers: [lay(t('#dbe9f4'), 0, skyline((x) => 0.12 + Math.abs(x) * 0.05 + Math.sin(x * 1.7) * 0.05, 22))] },
        { z: 2.1, layers: [lay(t('#f4f9fd'), 0, skyline((x) => 0.2 + Math.sin(x * 1.2 + 1) * 0.1, 22))] },
      ],
      floor: { back: 0, middle: 0, front: 0 }, ground: { base: t('#e6f0f8'), ink: t('#c4d8e8'), print: 'snow' },
      dress: [{ piece: 'pine', at: 0.8, row: 'back', size: 0.8 }, { piece: 'pine', at: 9.3, row: 'middle', size: 0.65 }, { piece: 'rock', at: 9.4, row: 'front', size: 0.6, colour: 'white' }],
    };
  },
  sky(hour, seed) {
    const t = (c) => mix(c, { day: '#ffffff', dawn: '#f3b8b0', dusk: '#d98fae', night: '#7f97dc' }[hour], { day: 0, dawn: 0.35, dusk: 0.4, night: 0.5 }[hour]);
    const h = (x) => 2.7 + Math.cos(x * 0.55) * 0.7;
    // A bank of clouds for a skyline: round heads of many sizes.
    const bank = (y, sizes, wobble) => {
      let d = `M${-HALF} 0 L${-HALF} ${y}`;
      let x = -HALF;
      const all = sizes.reduce((p, q) => p + q, 0);
      for (const [i, s] of sizes.entries()) {
        const w = (s / all) * 2 * HALF;
        const [y0, y1] = [y + Math.sin(i * 2.1) * wobble, i === sizes.length - 1 ? y : y + Math.sin((i + 1) * 2.1) * wobble];
        d += ` C${r3(x - w * 0.12)} ${r3((i ? y0 : y) + w * 0.72)} ${r3(x + w * 1.12)} ${r3(y1 + w * 0.72)} ${r3(x + w)} ${r3(y1)}`;
        x += w;
      }
      return `${d} L${HALF} 0 Z`;
    };
    return {
      back: [lay(SKY[hour].sheet, 0, skyline(h, 28)), ...arcs(hour, 0, 0.3, [3.2, 2.4, 1.6]), ...stars(hour, seed, h)],
      strips: [
        { z: -1.75, slide: 0.05, layers: [lay(t('#cfe0ee'), 0, bank(0.55, [1.3, 0.8, 1.6, 1, 1.4, 0.7, 1.5], 0.12)), lay(t('#e3edf5'), 1, bank(0.24, [0.9, 1.4, 0.8, 1.5, 1, 1.3], 0.06))] },
        { z: 0.45, slide: -0.06, layers: [lay(t('#dfeaf3'), 0, bank(0.1, [1, 1.3, 0.7, 1.2, 0.9, 1.4, 0.8], 0.05))] },
        { z: 1.95, slide: 0.07, layers: [lay(t('#f4f8fb'), 0, bank(0.02, [1.4, 0.8, 1.2, 1, 1.5, 0.7, 1.1], 0.03))] },
      ],
      floor: { back: 0.1, middle: 0.06, front: 0.04 }, ground: { base: t('#e8f0f6'), ink: t('#ccdce8'), print: 'snow' },
      dress: [{ piece: 'star', at: 8.8, row: 'sky', size: 0.6 }, { piece: 'cloud', at: 1.2, row: 'sky', size: 0.75 }],
    };
  },
  room(hour, seed) {
    // Four papers for the walls, so not every story ends in the same room.
    const [gable, wallpaper, stripe] = [['#c0584c', '#f4c9a0', '#efb98c'], ['#2f7f86', '#bfe3d6', '#a6d5c6'], ['#5a63a8', '#cfd6f2', '#bcc5ea'], ['#c9843a', '#f7e0a3', '#f0d186']][seed % 4];
    const t = (c) => mix(c, hour === 'night' ? '#1d2558' : hour === 'dusk' ? '#4a2f6e' : '#ffffff', { night: 0.32, dusk: 0.16, dawn: 0.06, day: 0 }[hour]);
    const wall = `M${-HALF} 0 L${-HALF} 2.3 L-3.5 2.3 L0 3.75 L3.5 2.3 L${HALF} 2.3 L${HALF} 0 Z`;
    return {
      back: [
        lay(t(gable), 0, wall), lay(t(wallpaper), 1, 'M-3.8 0 L-3.8 2.08 L-3.4 2.08 L0 3.48 L3.4 2.08 L3.8 2.08 L3.8 0 Z'),
        ...Array.from({ length: 11 }, (_, i) => lay(t(stripe), 2, box(-3.55 + i * 0.66, 0.6, 0.24, 1.4 + Math.max(0, 1.1 - Math.abs(-3.43 + i * 0.66) * 0.42) * 0.95), { thin: true })), lay(t('#fbe6cc'), 3, box(-3.8, 0, 7.6, 0.62)), lay(t('#d99a72'), 4, box(-3.8, 0.58, 7.6, 0.09)),
        ...[[-2.7, 1.35, '#2f70b5'], [2.6, 1.4, '#3f9a69']].flatMap(([x, y, c], i) => [lay(t('#a9713f'), 3, box(x - 0.34, y - 0.02, 0.68, 0.56)), lay(t(mix(c, '#ffffff', 0.55)), 4, box(x - 0.28, y + 0.04, 0.56, 0.44), { thin: true }), lay(t(c), 5, i ? poly(x - 0.2, y + 0.04, x, y + 0.36, x + 0.2, y + 0.04) : star(x, y + 0.26, 0.15), { thin: true })]),
      ],
      strips: [{ z: 2.2, layers: [lay(t(gable), 0, skyline((x, i) => (i % 2 ? 0.12 : 0.03), 66, false)), lay(t('#ffd98a'), 1, box(-HALF, 0, 2 * HALF, 0.045))] }],
      floor: { back: 0, middle: 0, front: 0 }, ground: { base: t('#c98f5e'), ink: t('#a87144'), print: 'boards' }, indoors: true,
      dress: [{ piece: 'window', at: 5, row: 'back' }, { piece: 'lamp', at: 9.4, row: 'middle', size: 0.9 }, { piece: 'bookshelf', at: 0.9, row: 'back', size: 0.9 }, { piece: 'ball', at: 9.4, row: 'front', size: 0.6 }],
    };
  },
};

export const PLACE_NAMES = Object.keys(PLACES);
export const stage = (place, hour, seed) => ({ ...PLACES[place](hour, seed), sky: SKY[hour].sheet });
