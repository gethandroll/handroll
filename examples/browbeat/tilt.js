// What the phone's movement means. Nothing here touches the page, so a test can run made-up motion through it.
//
// The sensor gives angles that jump: a phone upright on its side sits exactly where `gamma` flips from 90 to -90. So the
// angles are first turned back into one arrow, straight up as the phone sees it, which moves smoothly whatever the angles
// do. How far that arrow comes out of the glass is the tilt: 0 upright, -90 with the screen to the floor, 90 to the ceiling.
// It is the same number with the phone on either side or turned a little, and the screen's rotation lock has no part in it.

const RAD = Math.PI / 180;

/** Straight up, seen from the phone: x towards its right edge, y towards its top edge, z out of the glass. */
export function upFrom(beta, gamma) {
  const [b, g] = [beta * RAD, gamma * RAD];
  return { x: -Math.cos(b) * Math.sin(g), y: Math.sin(b), z: Math.cos(b) * Math.cos(g) };
}

/** Degrees the screen faces up (above 0) or down (below 0). */
export const leanOf = (up) => Math.asin(Math.max(-1, Math.min(1, up.z))) / RAD;

/**
 * How the page must turn a word, in degrees clockwise, so that it stands upright along the longer side of the screen.
 * `angle` is how far the browser has already turned the page (0 while the rotation is locked), and `wide` whether the page
 * is wider than high. Null when the phone lies too flat, or stands too much on end, to say.
 */
export function turnFor(up, angle, wide) {
  const a = angle * RAD;
  const right = up.x * Math.cos(a) - up.y * Math.sin(a);
  const top = up.x * Math.sin(a) + up.y * Math.cos(a);
  const along = wide ? top : right;
  if (Math.abs(along) < 0.5) return null;
  if (wide) return top > 0 ? 0 : 180;
  return right > 0 ? 90 : -90;
}

/** Degrees from the player's own upright at which a tilt counts. */
const FIRE = 35;
/** Back within this many degrees, the next tilt can count. */
const BACK = 20;
/** Past this many, a tilt has begun. */
const BEGUN = 10;
/** Someone who comes to rest further out than BACK, but within this, is taken to be upright again. */
const REST = 30;
/** An upright further from true than this is not believed. */
const FURTHEST = 25;
/** After a tilt, the other way counts only once the phone has been back this long: the swing back can overshoot. */
const SWING_MS = 220;
/** A phone has come to rest when it has kept within STILL degrees for REST_MS. */
const STILL = 5;
const REST_MS = 700;

const within = (n, most) => Math.max(-most, Math.min(most, n));

/** Counts tilts. `upright` is the lean of this player's upright, from the countdown. */
export function createTilt(upright = 0) {
  const first = within(upright, FURTHEST);
  let zero = first;
  let quick = upright; // free of the sensor's noise
  let slow = upright; // free of a shaking hand
  let rest = { at: upright, ms: 0 };
  /** @type {'right' | 'pass' | null} The tilt the phone is still in. */
  let side = null;
  let last = null;
  let backMs = SWING_MS;
  let heldMs = 0;

  return {
    get side() {
      return side;
    },
    /** How long the phone has been held tilted. */
    get heldMs() {
      return heldMs;
    },
    /** Whether a tilt has begun that has not counted yet. */
    get leaning() {
      return !side && Math.abs(quick - zero) > BEGUN;
    },
    /** Moves on by `ms` with the phone at `lean`. Gives 'right' (down) or 'pass' (up) at the moment one counts. */
    feed(lean, ms) {
      quick += (lean - quick) * (1 - Math.exp(-ms / 35));
      slow += (lean - slow) * (1 - Math.exp(-ms / 200));
      if (Math.abs(slow - rest.at) > STILL) rest = { at: slow, ms: 0 };
      else rest.ms += ms;
      const still = rest.ms >= REST_MS;
      const off = quick - zero;

      if (side) {
        heldMs += ms;
        const out = side === 'right' ? -off : off;
        if (still && out < REST) zero = within(slow, FURTHEST);
        else if (out > BACK) return null;
        last = side;
        side = null;
        backMs = heldMs = 0;
        return null;
      }
      backMs += ms;
      // Measured from the first upright too: someone who rested a tilted phone comes back up without passing.
      if (Math.abs(off) >= FIRE && (quick - first) * Math.sign(off) > BACK) {
        const to = off < 0 ? 'right' : 'pass';
        if (to !== last && backMs < SWING_MS) return null;
        side = to;
        return side;
      }
      // Heads sink and backs lean over a round: a phone at rest near upright is the new upright.
      if (still && Math.abs(slow - zero) < BACK) zero = within(slow, FURTHEST);
      return null;
    },
  };
}
