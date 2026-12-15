# Games

For an app drawn on a `<canvas>` or played in real time. Read `design` for the menus around it, and `browser` for libraries, WebAssembly, WebGPU and what an app page refuses. `get_example` has Husky Hop (canvas, real time), Pawnroll (turns, plain HTML) and Nines (a puzzle, plain HTML).

## Decide the game with the user

- **Settle the feel first:** one sentence on what the player does over and over, how long a run lasts, one hand or two, portrait or landscape, and a game they already like. Offer two that differ on purpose.
- **Write the rules down before code:** inputs, what scores, what ends a run, how it restarts, how it gets harder. Show the user the list. Check the finished game against it line by line: agents leave out requirements more often than they write broken code.
- **First version: one level, one enemy, one twist, start to finish.** Publish it, let them play, then add. You cannot feel the controls; the user can. Ask "too floaty, too fast, too hard?" after the first play.
- **Say what it cannot be** (below) before they approve, not after.

## Canvas or not

Boards, cards, words and turns are better as HTML: buttons come with focus, labels, text scaling and screen-reader support. Use canvas for many moving things or free drawing. Even then, put the score, menus, pause and game-over screens in HTML over the canvas.

| Need | Use |
|---|---|
| Up to a few hundred moving shapes or sprites | Canvas 2D, no library: the first choice |
| Tilemaps, many scenes, a ready-made engine | LittleJS or Kaplay (small), Phaser (full) |
| Thousands of sprites | PixiJS |
| 3D | three.js on WebGL 2 |
| Physics past boxes and circles | planck or matter-js; Rapier in 3D |

Sizes and the settings each needs are in `browser`. A library must earn its size, and most small games need none. WebGPU and WebAssembly are for a game that has been measured and needs them.

## What a game here cannot be

**Not possible:** live multiplayer, a leaderboard across people, play between two devices in real time. **Possible:** solo play, passing one phone round, a daily puzzle from the date, your own history and bests.

**On an iPhone** there is no vibration, no orientation lock and no full screen: design without them.

**Godot and Unity:** a stock Godot export is about 40 MB and does not fit. Build the game in JavaScript, or tell the user that this is the wrong home for it.

## The loop

Keep the rules apart from the drawing. `sim.js` touches no DOM, clock or `Math.random`, so the same seed and inputs give the same game: that is what lets you test it.

```js loop.js
export const STEP = 1 / 120;
// Runs `step` at a fixed rate whatever the screen's, and `draw` once a frame with how far it is into the next step.
export function createLoop(step, draw) {
  let raf = 0, last = 0, owed = 0;
  const frame = (now) => {
    raf = requestAnimationFrame(frame);
    owed += Math.min(0.1, (now - last) / 1000); // after a stall the game slows; it does not leap
    last = now;
    while (owed >= STEP) { step(); owed -= STEP; }
    draw(owed / STEP);
  };
  return {
    start() { if (!raf) { last = performance.now(); owed = 0; raf = requestAnimationFrame(frame); } },
    stop() { cancelAnimationFrame(raf); raf = 0; },
  };
}
```

- Phones draw at 30 (iPhone Low Power Mode), 60 or 120 frames a second. Scaling movement by the frame's time instead makes jumps a different height on each.
- `draw` places things between their last two positions: `lerp(o.px, o.x, alpha)`.
- **Stop the loop, the music and the wake lock when hidden** (`visibilitychange`), and come back to a pause screen. A turn-based game draws on change and needs no loop.

## Drawing

- Size the canvas to its box times `Math.min(devicePixelRatio, 2)`, rounded, again on resize. Draw in world units. Pixel art: a small canvas scaled up with `image-rendering: pixelated`.
- Stay under 4,096 x 4,096 pixels a canvas on iPhone, and reuse canvases.
- Draw a repeated sprite once to a spare canvas, then `drawImage` it. No `shadowBlur`, gradients or text layout per frame.
- Make no objects in the loop that you can reuse, and touch the DOM only when a value changed.
- WebGL: handle `webglcontextlost` and `webglcontextrestored`.

## Touch and sound

- Pointer events, with `touch-action: none` on the canvas only, never the page: menus must still zoom. Act on `pointerdown`, take `setPointerCapture`, track each `pointerId`, and treat `pointercancel` as a lift.
- Controls at the bottom, 44 px or more, spaced, clear of the safe area. Keys work too.
- Be generous: take a jump pressed about 0.1 s early or just past a ledge.
- Start the `AudioContext` from a tap. On every tap, `if (ctx.state !== 'running') ctx.resume()`: an iPhone leaves it `'interrupted'`, not `'suspended'`, after a switch of apps.
- Sound off, music off and vibration off are separate switches. Nothing is said by sound alone.

## Everyone can play

- Nothing by colour alone. No more than three flashes a second.
- Under `prefers-reduced-motion`, no screen shake, flashes or parallax.
- Offer a slower speed or an easier mode, and let text wait for a tap.
- Give the canvas an `aria-label`, announce results in a `role="status"` line, and tell the user plainly if a game cannot be played with a screen reader.

## Records

- Save at the end of a run, level or turn, never in the loop: an account has 120 writes a minute.
- One `run` record for each finished run gives history and bests. A long game keeps one `save` record. Device choices such as sound go in `localStorage`, inside `try`.
- Show the result before the save finishes; say when it waits or failed.
- Show "update ready" on the menu, not mid-run: `applyUpdate()` reloads the page.

## Test it

A screenshot shows that it draws, not that it plays. Before publishing:

1. **Step the rules without the screen.** Import `sim.js` in a temporary `check.html`, run scripted inputs for thousands of steps, and assert the rules: it can be won, lost and restarted; each level can be finished; doing nothing ends or stays safe; the score never goes wrong.
2. **Play it in the preview** with real taps and keys: start, score, lose, restart, pause, hide and return. Read the console. Your browser may hold a page that is not in front to few frames, so judge speed by steps, not by watching.
3. **Do not save while testing.** The preview writes to the user's real records. Turn saving off in `check.html`, and delete any run you made.
4. Look at 320 px wide, a tall phone and landscape: no control or banner covers the player.
5. Delete `check.html`, publish, and ask the user to play on their phone. What you could not check (feel, heat, sound), say so.
