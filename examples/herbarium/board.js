// Where the tiles go on the screen. No page here, so that a test can ask about any phone.

/** A tile's height for its width: 1.2 fits the drawings, and the rest gives way to the space there is. */
const TALL = 1.32;
const SHORT = 1.12;
const WIDEST = 96;
const EDGE = 7;

/**
 * The largest tiles that fit: `w` and `h` of one, `t` how thick it is, and where the first lies. A layer is moved up and to
 * the left by a tile's thickness, so that what is on top looks it.
 */
export function fit(layout, width, height) {
  const thick = 0.1;
  const [across, down] = [layout.across + layout.high * thick, layout.high * thick];
  let w = Math.min((width - EDGE * 2) / across, WIDEST);
  let h = Math.min((height - EDGE * 2 - w * down) / layout.down, w * TALL);
  if (h < w * SHORT) {
    w = (height - EDGE * 2) / (layout.down * SHORT + down);
    h = w * SHORT;
  }
  const t = w * thick;
  const up = (layout.high - 1) * t;
  return {
    w,
    h,
    t,
    x: (width - layout.across * w - layout.high * t) / 2 + up,
    y: (height - layout.down * h - layout.high * t) / 2 + up,
  };
}

/** The corner of a place. */
export const spot = (size, p) => ({ x: size.x + (p.x * size.w) / 2 - p.z * size.t, y: size.y + (p.y * size.h) / 2 - p.z * size.t });

/** The nearest of the places `among` from place `i` towards an arrow key, or undefined at the edge. */
export function towards(layout, among, i, key) {
  const from = layout.places[i];
  const [dx, dy] = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[key];
  const cost = (p) => {
    const ahead = (p.x - from.x) * dx + (p.y - from.y) * dy;
    const aside = Math.abs((p.x - from.x) * dy) + Math.abs((p.y - from.y) * dx);
    return ahead > 0 && ahead >= aside / 2 ? ahead + aside * 2 : Infinity;
  };
  const [best] = among.filter((k) => k !== i && cost(layout.places[k]) < Infinity).sort((a, b) => cost(layout.places[a]) - cost(layout.places[b]));
  return best;
}
