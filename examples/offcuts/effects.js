// What moves by itself: a piece going home, a piece settling, a line coming off, the words that name a clear. Each is made
// with the moment it starts and draws itself from the time since. The rules are done before any of them starts, so the
// next piece can be picked up while they run. With `still` (reduced motion) nothing flies, turns or swells: it fades.
import { SIZE } from './board.js';
import { drawHem, joinsAt, threadsOf } from './cloth.js';

const out = (t) => 1 - (1 - t) ** 3;
const clamp = (t) => Math.min(1, Math.max(0, t));

export function createEffects() {
  /** @type {{ from: number, ms: number, draw: (ctx: CanvasRenderingContext2D, t: number, ms: number) => void, done?: () => void }[]} */
  let running = [];
  return {
    get busy() {
      return running.length > 0;
    },
    add(from, ms, draw, done) {
      running.push({ from, ms, draw, done });
    },
    draw(ctx, now) {
      const over = running.filter((e) => now >= e.from + e.ms);
      running = running.filter((e) => now < e.from + e.ms);
      for (const e of running) if (now >= e.from) e.draw(ctx, (now - e.from) / e.ms, now - e.from);
      for (const e of over) e.done?.();
    },
    /** Ends everything at once, as when the screen is left or laid out afresh. */
    finish() {
      const over = running;
      running = [];
      for (const e of over) e.done?.();
    },
  };
}

/** How big a clear looks: one line, two at once, three or more. */
const SIZES = [
  { snips: 2, fly: 0.75, swell: 0.1, word: 1 },
  { snips: 4, fly: 1.25, swell: 0.22, word: 1.4 },
  { snips: 6, fly: 1.6, swell: 0.3, word: 1.7 },
];

/** The words for a clear, by how many lines it took. */
const WORDS = ['', '', 'Double seam', 'Triple seam', 'Full quilt'];

/**
 * A clear: a thread is drawn down each line from the piece outwards, the patches come loose behind it, and snips of their
 * thread fall. More lines at once make more snips that fly further, bigger patches and words, and set the hem running.
 */
export function clearing(effects, now, { did, place, patches, look, still }) {
  const { left, top, cell } = place;
  const big = SIZES[Math.min(did.count, 3) - 1];
  const middleOf = (i) => [left + ((i % SIZE) + 0.5) * cell, top + (Math.floor(i / SIZE) + 0.5) * cell];
  // Everything spreads from the middle of the piece that did it.
  const cells = did.cells;
  const home = [
    left + (did.col + cells.reduce((sum, [, c]) => sum + c + 0.5, 0) / cells.length) * cell,
    top + (did.row + cells.reduce((sum, [r]) => sum + r + 0.5, 0) / cells.length) * cell,
  ];

  if (!still) {
    for (const [lines, across] of [
      [did.rows, true],
      [did.cols, false],
    ])
      for (const n of lines)
        effects.add(now, 300, (ctx, t) => {
          const at = (across ? top : left) + (n + 0.5) * cell;
          const from = across ? left : top;
          const start = across ? home[0] : home[1];
          const reach = out(clamp(t / 0.6));
          ctx.save();
          ctx.globalAlpha = 1 - clamp((t - 0.6) / 0.4);
          ctx.strokeStyle = look.halo;
          ctx.lineCap = 'round';
          ctx.lineWidth = cell * (0.1 + 0.05 * did.count);
          ctx.beginPath();
          const [a, b] = [start + (from - start) * reach, start + (from + SIZE * cell - start) * reach];
          ctx.moveTo(...(across ? [a, at] : [at, a]));
          ctx.lineTo(...(across ? [b, at] : [at, b]));
          ctx.stroke();
          ctx.restore();
        });
  }

  for (const { i, value } of did.off) {
    const [x, y] = middleOf(i);
    const far = Math.hypot(x - home[0], y - home[1]) / cell;
    const wait = still ? 0 : 60 + far * 26;
    const joins = joinsAt(did.full, i);
    const turn = (((i * 37) % 11) / 5 - 1) * 0.6;
    effects.add(now, wait + (still ? 160 : 230), (ctx, _t, ms) => {
      const t = clamp((ms - wait) / (still ? 160 : 230));
      ctx.save();
      ctx.globalAlpha = 1 - t * t;
      ctx.translate(x, y);
      if (!still && t > 0) {
        ctx.rotate(turn * t);
        const size = t < 0.3 ? 1 + big.swell * (t / 0.3) : (1 + big.swell) * (1 - 0.75 * ((t - 0.3) / 0.7));
        ctx.scale(size, size);
      }
      // It comes loose from its neighbours as it goes.
      patches.square(ctx, value % 8, t > 0 && !still ? 0 : joins, -cell / 2, -cell / 2, cell);
      ctx.restore();
    });
    if (still) continue;
    const colours = threadsOf(value);
    for (let n = 0; n < big.snips; n++) {
      const angle = (i * 2.4 + n * ((Math.PI * 2) / big.snips) + 0.7) % (Math.PI * 2);
      const speed = cell * big.fly * (2.2 + ((i * 13 + n * 29) % 10) / 6);
      const [vx, vy] = [Math.cos(angle) * speed, Math.sin(angle) * speed - cell * 3];
      const life = 480 + ((i * 17 + n * 41) % 220) + did.count * 60;
      effects.add(now + wait + 40, life, (ctx, t, ms) => {
        const s = ms / 1000;
        ctx.save();
        ctx.globalAlpha = 1 - t ** 3;
        ctx.translate(x + vx * s, y + vy * s + cell * 13 * s * s);
        ctx.rotate(angle + s * 7 * (n % 2 ? 1 : -1));
        ctx.strokeStyle = colours[n % 2];
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(2, cell * 0.075);
        const long = cell * 0.24;
        ctx.beginPath();
        ctx.moveTo(-long, 0);
        ctx.bezierCurveTo(-long / 3, -long * 0.9, long / 3, long * 0.9, long, 0);
        ctx.stroke();
        ctx.restore();
      });
    }
  }

  if (did.count > 1 || did.bare) {
    const last = did.count > 2 || did.bare ? 1300 : 900;
    effects.add(now, last, (ctx, t, ms) => {
      const alpha = Math.min(1, 6 * t, 2.2 * (1 - t));
      drawHem(ctx, look, place, still ? 0 : ms * 0.13, alpha, 4.5);
    });
  }

  // The words, over the middle of the clear and inside the cloth.
  const middle = did.off.map(({ i }) => middleOf(i)).reduce(([a, b], [x, y]) => [a + x / did.off.length, b + y / did.off.length], [0, 0]);
  const title = did.bare ? 'Bare cloth' : WORDS[Math.min(did.count, 4)];
  const size = Math.min(cell * 0.62, 30) * big.word;
  const side = SIZE * cell;
  const cx = Math.min(left + side - size * 3, Math.max(left + size * 3, middle[0]));
  const cy = Math.min(top + side - size * 1.5, Math.max(top + size * 1.8, middle[1]));
  effects.add(now + (still ? 0 : 90), did.count > 1 || did.bare ? 1150 : 760, (ctx, t) => {
    ctx.save();
    ctx.globalAlpha = Math.min(1, 8 * t, 3.5 * (1 - t));
    ctx.translate(cx, cy - (still ? 0 : cell * 0.55 * out(t)));
    if (!still) {
      const pop = 1 + 0.3 * (1 - out(clamp(t * 5)));
      ctx.scale(pop, pop);
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const text = (words, y, px, fill) => {
      ctx.font = `800 ${px}px ui-rounded, 'SF Pro Rounded', 'Nunito', system-ui, sans-serif`;
      ctx.lineWidth = px * 0.28;
      ctx.strokeStyle = look.halo;
      ctx.strokeText(words, 0, y);
      ctx.fillStyle = fill;
      ctx.fillText(words, 0, y);
    };
    if (title) text(title, -size * 0.55, size * 0.72, look.ink);
    text(`+${did.points}`, title ? size * 0.4 : 0, size * 1.05, look.mark);
    ctx.restore();
  });
}
