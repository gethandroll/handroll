// Line work as on banknotes and in passports, drawn by code: guilloche bands, rosettes and waves. Each gives a Path2D.
const TURN = Math.PI * 2;

/** A band between two circles, woven from `strands` waves of `lobes` crests each. */
export function band(path, x, y, inner, outer, { lobes = 24, strands = 5, steps = 5, second = 0 } = {}) {
  const [mid, half] = [(inner + outer) / 2, (outer - inner) / 2];
  const n = lobes * steps * 2;
  for (let s = 0; s < strands; s++) {
    const shift = (TURN * s) / strands;
    for (let i = 0; i <= n; i++) {
      const a = (TURN * i) / n;
      const wave = second ? 0.68 * Math.sin(lobes * a + shift) + 0.32 * Math.sin(second * a - shift * 2) : Math.sin(lobes * a + shift);
      const r = mid + half * wave;
      path[i ? 'lineTo' : 'moveTo'](x + r * Math.cos(a), y + r * Math.sin(a));
    }
  }
  return path;
}

/** A flower of crossing loops, as a geometric lathe cuts it: `turns` loops round the middle and `loops` round each other. */
export function rosette(path, x, y, r, { loops = 7, turns = 3, dent = 0.45, rings = 1 } = {}) {
  const n = 40 * loops;
  for (let k = 0; k < rings; k++) {
    const size = r * (1 - k * 0.17);
    const lean = (k * Math.PI) / loops / 2;
    for (let i = 0; i <= n; i++) {
      const a = (TURN * turns * i) / n;
      const d = size * (1 - dent + dent * Math.cos((loops / turns) * a));
      path[i ? 'lineTo' : 'moveTo'](x + d * Math.cos(a + lean), y + d * Math.sin(a + lean));
    }
  }
  return path;
}

/** Rows of waves over a box, the rows leaning into each other. */
export function waves(path, x, y, w, h, { gap = 9, high = 5, long = 46, lean = 0.55 } = {}) {
  for (let row = 0; row * gap < h + high * 2; row++) {
    for (let i = 0; i <= w; i += long / 8) {
      const at = y - high + row * gap + high * Math.sin((TURN * i) / long + row * lean) * Math.cos((TURN * i) / (long * 7) + row * 0.13);
      path[i ? 'lineTo' : 'moveTo'](x + i, at);
    }
  }
  return path;
}
