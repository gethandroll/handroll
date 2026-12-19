// Pointer input for an app's page: one drag at a time, and the keys held. Imports nothing.

/**
 * A pointer's place in a drag, in CSS pixels.
 * @typedef {object} DragPoint
 * @property {number} x Across, from the element's left edge.
 * @property {number} y Down, from the element's top edge.
 * @property {number} dx Across, from where the drag started.
 * @property {number} dy Down, from where the drag started.
 * @property {number} ms Milliseconds since the drag started, by the events' own timestamps.
 */

/**
 * @typedef {object} DragHandlers Each one may be left out.
 * @property {(p: DragPoint) => void} [start] The pointer went down.
 * @property {(p: DragPoint) => void} [move] The pointer moved.
 * @property {(p: DragPoint, cancelled: boolean) => void} [end] The drag is over: `cancelled` is false when the pointer
 *   was lifted, and true when the browser cancelled it or took the capture away.
 */

/**
 * Follows one pointer at a time on `element`, from its `pointerdown` to the end of the drag. The pointer is captured, so
 * `move` and `end` come even when it leaves the element. A second pointer that goes down during a drag is ignored, as
 * is a mouse button other than the main one. Sets `touch-action: none` on `element`, so the browser does not scroll
 * or zoom under the finger; `dispose` leaves it set.
 * @param {HTMLElement} element
 * @param {DragHandlers} handlers
 * @returns {() => void} `dispose`: removes every listener. A drag under way is released without calling `end`.
 */
export function drag(element, { start, move, end } = {}) {
  element.style.touchAction = 'none';
  /** @type {{ id: number, x: number, y: number, at: number } | undefined} The drag under way. */
  let active;

  /** @param {PointerEvent} e */
  const point = (e) => {
    const box = element.getBoundingClientRect();
    return {
      x: e.clientX - box.left,
      y: e.clientY - box.top,
      dx: e.clientX - active.x,
      dy: e.clientY - active.y,
      ms: e.timeStamp - active.at,
    };
  };
  /** @param {PointerEvent} e @param {boolean} cancelled */
  const finish = (e, cancelled) => {
    if (e.pointerId !== active?.id) return;
    const p = point(e);
    // Over before `end` runs, so the `lostpointercapture` that follows a lift or a cancel finds no drag to end.
    active = undefined;
    end?.(p, cancelled);
  };

  const down = (/** @type {PointerEvent} */ e) => {
    if (active || e.button !== 0) return;
    element.setPointerCapture(e.pointerId);
    active = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp };
    start?.(point(e));
  };
  const moved = (/** @type {PointerEvent} */ e) => {
    if (e.pointerId === active?.id) move?.(point(e));
  };
  const up = (/** @type {PointerEvent} */ e) => finish(e, false);
  const cancel = (/** @type {PointerEvent} */ e) => finish(e, true);

  const listeners = { pointerdown: down, pointermove: moved, pointerup: up, pointercancel: cancel, lostpointercapture: cancel };
  for (const [type, listener] of Object.entries(listeners)) element.addEventListener(type, listener);

  return () => {
    for (const [type, listener] of Object.entries(listeners)) element.removeEventListener(type, listener);
    if (active && element.hasPointerCapture(active.id)) element.releasePointerCapture(active.id);
    active = undefined;
  };
}

/**
 * Which keys are down, by `KeyboardEvent.code` (`KeyA`, `ShiftLeft`, `Space`), so that the layout and the case of
 * the letter do not matter. The browser sends no `keyup` to a page that lost focus or went out of sight, so all keys are
 * let go on `blur` and when the document is hidden.
 * @param {EventTarget} [target] Where key events are heard; the window by default.
 * @returns {{ held: (code: string) => boolean, dispose: () => void }}
 */
export function keys(target = window) {
  /** @type {Set<string>} */
  const down = new Set();
  const release = () => down.clear();
  const listeners = {
    keydown: (/** @type {KeyboardEvent} */ e) => down.add(e.code),
    keyup: (/** @type {KeyboardEvent} */ e) => down.delete(e.code),
    blur: release,
  };
  const hidden = () => document.hidden && release();

  for (const [type, listener] of Object.entries(listeners)) target.addEventListener(type, listener);
  document.addEventListener('visibilitychange', hidden);

  return {
    held: (code) => down.has(code),
    dispose() {
      for (const [type, listener] of Object.entries(listeners)) target.removeEventListener(type, listener);
      document.removeEventListener('visibilitychange', hidden);
      release();
    },
  };
}
