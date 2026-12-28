// A finger that traces letters: which ones it has taken, from where it has been. Nothing here draws or listens.
//
// A thumb hides what it traces, cuts corners and is seen only some sixty times a second. So a letter is taken
//  - when the way between two places seen passes over its middle part, however fast;
//  - when the finger comes near it and turns away there, which is a corner cut short;
//  - when the finger lifts near it.
// Going back over the letter before the last gives the last one up. But a finger that went straight on past the edge of a
// letter, from one to another, did not mean it: once it gets to the other, what the one between did is taken back. On a
// loop no three letters lie in a line, so a way that was meant to go over one always turns there.

/** How far apart, in pixels, the way of the finger is looked at. */
const STEP = 3;
/** A turn sharper than this near a letter means that letter. */
const TURN = Math.cos((50 * Math.PI) / 180);
/** A way that turned less than this at a letter went past it. */
const STRAIGHT = (24 * Math.PI) / 180;
/** This near the middle, in letters' widths, a letter was meant whichever way the finger went. */
const CORE = 0.17;

/** How close is on a letter, and how close is near it, for a loop of letters this far apart. */
export function reaches(points, size) {
  const gaps = points.flatMap((a, i) => points.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.y - b.y)));
  const gap = Math.min(...gaps, size * 2);
  // How far a straight way from one letter to the next but one stays from the letter between them.
  let clear = Infinity;
  for (let i = 0; points.length > 4 && i < points.length; i++) {
    const [a, b, c] = [points[i], points[(i + 1) % points.length], points[(i + 2) % points.length]];
    const long = Math.hypot(c.x - a.x, c.y - a.y);
    clear = Math.min(clear, Math.abs((c.x - a.x) * (a.y - b.y) - (a.x - b.x) * (c.y - a.y)) / long);
  }
  const on = Math.min(size * 0.52, clear * 0.8, gap * 0.42);
  return { on, near: Math.max(on, Math.min(size * 0.85, gap * 0.49)) };
}

/**
 * @param {{ x: number, y: number }[]} points The middle of each letter.
 * @param {number} size How wide a letter is.
 */
export function createTrace(points, size) {
  const { on, near } = reaches(points, size);
  /** @type {number[]} The letters taken, in order. */
  const taken = [];
  let last = { x: 0, y: 0 };
  /** The letter come near to and not taken, with the way the finger came in. @type {{ i: number, x: number, y: number } | null} */
  let by = null;
  /** The last places seen, a few pixels apart, to tell a turn from a tremble. @type {{ x: number, y: number }[]} */
  let trail = [];
  /**
   * The letter the finger was at last, where it was nearest to its middle, and where it had been nearest to the one before.
   * `gave` is a letter given up by coming here.
   * @type {{ i: number, d: number, x: number, y: number, from: { x: number, y: number } | null, gave: number | null } | null}
   */
  let visit = null;

  const nearest = (x, y) => {
    let best = { i: -1, d: Infinity };
    points.forEach((p, i) => {
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < best.d) best = { i, d };
    });
    return best;
  };

  /** Takes back what the letter between did, when the finger only went past it on its way to x, y. */
  const judge = (x, y) => {
    if (!visit?.from || visit.d < size * CORE) return;
    const [a, b] = [Math.atan2(visit.y - visit.from.y, visit.x - visit.from.x), Math.atan2(y - visit.y, x - visit.x)];
    if (Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))) > STRAIGHT) return;
    if (visit.gave !== null) taken.push(visit.gave);
    else if (taken.length > 1 && taken[taken.length - 1] === visit.i) taken.pop();
  };

  const take = (i, x, y, back = true) => {
    const spot = taken.indexOf(i);
    const gives = back && spot >= 0 && spot === taken.length - 2;
    if (spot >= 0 && !gives) return;
    judge(x, y);
    // Judged first: a letter given back may stand between again.
    let gave = null;
    if (!gives) taken.push(i);
    else if (taken[taken.length - 2] === i) gave = taken.pop() ?? null;
    visit = { i, d: Math.hypot(points[i].x - x, points[i].y - y), x, y, from: visit && { x: visit.x, y: visit.y }, gave };
  };

  const pass = (x, y) => {
    const { i, d } = nearest(x, y);
    const tail = trail[0];
    trail.push({ x, y });
    if (trail.length > 6) trail.shift();
    if (visit?.i === i && d < visit.d) Object.assign(visit, { d, x, y });
    if (d > near || i === taken[taken.length - 1]) {
      by = null;
      return;
    }
    // To give a letter up the finger goes well onto the one before: a wide swing past it does not count.
    const given = taken.includes(i);
    if (d <= (given ? on * 0.8 : on)) {
      by = null;
      take(i, x, y);
      return;
    }
    if (given || !tail) return;
    const way = { x: x - tail.x, y: y - tail.y };
    const long = Math.hypot(way.x, way.y) || 1;
    if (by?.i !== i) by = { i, x: way.x / long, y: way.y / long };
    else if ((way.x * by.x + way.y * by.y) / long < TURN) {
      by = null;
      take(i, x, y);
    }
  };

  return {
    on,
    near,
    taken,
    /** The finger goes down. Gives whether it is at a letter. */
    start(x, y) {
      taken.length = 0;
      by = null;
      trail = [];
      last = { x, y };
      const { i, d } = nearest(x, y);
      if (d > near * 1.1) return false;
      visit = null;
      take(i, x, y);
      return true;
    },
    move(x, y) {
      const long = Math.hypot(x - last.x, y - last.y);
      const steps = Math.ceil(long / STEP);
      for (let s = 1; s <= steps; s++) pass(last.x + ((x - last.x) * s) / steps, last.y + ((y - last.y) * s) / steps);
      last = { x, y };
    },
    /** The finger lifts: near a letter it has not taken, it meant that one. */
    end() {
      const { i, d } = nearest(last.x, last.y);
      if (taken.length && d <= near * 0.95) take(i, last.x, last.y, false);
      return taken;
    },
  };
}
