/**
 * A fixed-step game loop: `step` runs at a steady rate whatever the screen's refresh rate, and `draw` is told how far
 * the frame is into the next step, so a game can blend between its last two states.
 *
 * Choices the interface leaves open:
 * - `onHide` is called only when the loop was running; hiding a loop that is already stopped is not news.
 * - The loop listens for `visibilitychange` only while it runs, so a stopped loop holds nothing.
 * - Time comes from the timestamps `requestAnimationFrame` passes, and from `performance.now()` when the loop starts.
 * - A frame in which `step` stops the loop is still drawn, so the last state of a game that ended is seen.
 */

/**
 * @typedef {object} LoopOptions
 * @property {number} [hz] Steps a second of page time. Default 120.
 * @property {number} [maxGap] The longest gap between frames, in seconds, that counts in full. After a longer one,
 *   such as a stall or a slow frame, the game slows down for a moment instead of running many steps to catch up.
 *   Default 0.1.
 * @property {() => void} [onHide] Called once when the page is hidden and the loop stops. The loop does not start
 *   again when the page is shown: call `start()` for that.
 */

/**
 * @typedef {object} Loop
 * @property {() => void} start Starts the loop. Does nothing while it runs. After `stop()` it owes no steps for the
 *   time it was stopped.
 * @property {() => void} stop Stops the loop. Does nothing when it is stopped. Called inside `step`, no further step
 *   runs, and the frame is drawn once more.
 * @property {boolean} running Whether the loop is running.
 */

/**
 * Makes a loop. It does not run until `start()`.
 *
 * @param {() => void} step Advances the game by `1 / hz` seconds.
 * @param {(alpha: number) => void} draw Draws the game once a frame. `alpha` is in [0, 1): how far the frame is
 *   from the last step towards the next.
 * @param {LoopOptions} [options]
 * @returns {Loop}
 */
export function createLoop(step, draw, { hz = 120, maxGap = 0.1, onHide } = {}) {
  const dt = 1 / hz;
  let raf = 0;
  let last = 0;
  let owed = 0;

  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    // The first frame's timestamp can be earlier than `start()`: that frame adds no time.
    if (now > last) {
      owed += Math.min(maxGap, (now - last) / 1000);
      last = now;
    }
    // `step` may stop the loop, or stop and start it, which clears `owed`: so the step is paid for before it runs.
    while (raf && owed >= dt) {
      owed -= dt;
      step();
    }
    // Steps are still owed when `step` stopped the loop: only the part of one counts.
    draw((owed % dt) / dt);
  };

  const hidden = () => {
    if (document.visibilityState !== 'hidden') return;
    stop();
    onHide?.();
  };

  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
    document.removeEventListener('visibilitychange', hidden);
  };

  return {
    start() {
      if (raf) return;
      last = performance.now();
      owed = 0;
      document.addEventListener('visibilitychange', hidden);
      raf = requestAnimationFrame(frame);
    },
    stop,
    get running() {
      return raf !== 0;
    },
  };
}
