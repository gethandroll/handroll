// Keeping up: when to draw with less detail. It is told when each frame came and how much is left out now, and answers how much
// to leave out from here on: 0 is nothing. Late frames cost a step at a time. If two steps leave them at 30 a second all the
// same, the screen itself is held to that, as a phone saving power is, and the detail comes back for good.

/** Frames looked at together, in milliseconds a frame: more than LATE is too slow for 60 a second. */
const LOOK = 50;
const LATE = 18.6;

export function createPace(most) {
  let sum = 0, n = 0, last = 0, fixed = false;
  const tried = [];
  return (now, level) => {
    const gap = now - last;
    last = now;
    // A pause is no slow frame.
    if (gap > 250 || fixed) return level;
    sum += gap;
    if (++n < LOOK) return level;
    const mean = sum / n;
    sum = n = 0;
    if (mean < LATE || level === most) return level;
    tried.push(mean);
    if (tried.length > 2 && tried.slice(-3).every((ms) => Math.abs(ms - 33.3) < 1.2)) {
      fixed = true;
      return Math.max(0, level - 2);
    }
    return level + 1;
  };
}
