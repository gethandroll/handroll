// Holds the buttons of a game's result until the player has stopped tapping. Imports nothing.
//
// A round ends while the player is still playing, so the next tap lands on whatever button the result put there, and the
// score is gone before anyone has read it. A fixed wait is not enough: whoever taps fast goes on tapping.

/** The fingers, and the keys that press a button, that are down now: heard from the moment the module is loaded. */
const down = new Set();
/** The result being held, if one is. */
let held;
/** The one let go last, and `at`, when that was. */
let opened;
let timer = 0;

/** The time now on the clock of the events' own `timeStamp`. */
const now = () => new Event('now').timeStamp;

function open() {
  clearTimeout(timer);
  const { buttons } = held;
  opened = { ...held, at: now() };
  held = undefined;
  for (const button of buttons) {
    button.disabled = false;
    button.style.pointerEvents = '';
  }
  buttons.find((button) => !button.hidden)?.focus({ preventScroll: true });
}

function hold(buttons, quiet) {
  for (const button of buttons) {
    button.disabled = true;
    // Not every browser tells of a tap on a disabled button. Now the tap is on what lies under it, and is heard.
    button.style.pointerEvents = 'none';
  }
  held = { buttons, quiet };
}

/** Starts the pause again. It cannot start while something is down. */
function rest() {
  clearTimeout(timer);
  if (held && !down.size) timer = setTimeout(open, held.quiet);
}

/** @param {any} e A PointerEvent or a KeyboardEvent. */
function hear(e) {
  const key = e.type.startsWith('key');
  // Any other key can press nothing, and Tab is how a keyboard gets to the buttons.
  if (key && e.key !== 'Enter' && e.key !== ' ') return;
  // A page busy with drawing hears of a tap late, and its timer can end first. One made while the buttons were held holds
  // them again before it can press any.
  if (!held && opened && e.timeStamp < opened.at) hold(opened.buttons, opened.quiet);
  if (e.type === 'pointerdown') {
    // A first finger has no other beside it, so one whose lift the browser never told of is forgotten here.
    if (e.isPrimary) down.clear();
    down.add(e.pointerId);
  } else if (key) {
    if (e.type === 'keydown') down.add(e.key);
    else down.delete(e.key);
  } else down.delete(e.pointerId);
  rest();
}
for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'keydown', 'keyup']) window.addEventListener(type, hear, true);
// A page that is left hears of no lift.
window.addEventListener('blur', () => {
  if (!down.size) return;
  down.clear();
  rest();
});

/**
 * Disables the buttons in `screen` until nothing has been tapped or pressed for `quiet` milliseconds, then enables them
 * and focuses the first that is not `hidden`, which a screen reader says. Call it when the result is shown; for a dialog,
 * just before `showModal()`, which would focus a button at once. A finger or key that is down as the round ends holds them
 * until it lifts. Style `:disabled`, so that a player sees when they are ready; a screen reader says it.
 * @param {HTMLElement} screen What shows the result.
 * @param {{ quiet?: number }} [options] `quiet`: longer than the time between two taps of the game. Default 600.
 */
export function settle(screen, { quiet = 600 } = {}) {
  if (held) open();
  /** @type {HTMLButtonElement[]} */
  const buttons = [...screen.querySelectorAll('button:not(:disabled)')];
  hold(buttons, quiet);
  rest();
}
