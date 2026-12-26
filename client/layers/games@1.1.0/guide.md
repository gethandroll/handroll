# Games

For an app drawn on a `<canvas>` or played in real time. **Start from the draft's starter**, the files `create_app` with `layers: ["games"]` puts in version 1, shown at the end: write the game over them without reading them back. Read `design` for menus, `browser` for libraries and what a page refuses. `get_example` has Marble (3D, uses the modules below), Husky Hop (canvas), Pawnroll (turns, HTML) and Nines (a puzzle, HTML).

## Decide the game with the user

- **Settle the feel first:** one sentence on what the player does over and over, how long a run lasts, one hand or two, portrait or landscape, and a game they already like.
- **Write the rules down before code:** inputs, what scores, what ends a run, how it restarts, how it gets harder. Show the user the list. Check the finished game against it line by line: agents leave out requirements more often than they write broken code.
- **First version: one level, one enemy, one twist.** You cannot feel the controls: publish, let them play, ask "too floaty, too fast, too hard?", then add.
- **Say what it cannot be** (below) before they approve.

## Canvas or not

Boards, cards, words and turns are better as HTML, with focus, labels and text scaling. Use canvas for many moving things or free drawing, and even then put the score, menus, pause and game-over screens in HTML over the canvas.

| Need | Use |
|---|---|
| Up to a few hundred moving shapes or sprites | Canvas 2D, no library: the first choice |
| Tilemaps, many scenes, a ready-made engine | LittleJS or Kaplay (small), Phaser (full) |
| Thousands of sprites | PixiJS |
| 3D | three.js on WebGL 2 |
| Physics past boxes and circles | planck or matter-js; Rapier in 3D |

Sizes are in `browser`, as is your own `.wasm`.

## Modules

Import these tested modules from `/_handroll/lib/<id>/index.js`. Use them; write no frame loop, timer or pointer listener of your own.

| Need | Import |
|---|---|
| A loop, a tick, a timer | `createLoop` from `loop@1.0.1` |
| A swipe, drag, flick, throw or aim; keys held | `drag`, `keys` from `pointer@1.1.0` |
| A 3D camera that frames or follows; what is seen | `frame`, `follow`, `inView`, `hidden` from `view3d@1.0.0` |

## What a game here cannot be

**Not possible:** live multiplayer, a leaderboard across people, play between two devices in real time. **Possible:** solo play, passing one phone round, a daily puzzle from the date, your own history and bests.

**On an iPhone** there is no vibration, no orientation lock and no full screen.

**Godot and Unity:** an export (about 40 MB) does not fit. Build in JavaScript, or say it is the wrong home.

## The loop

Keep the rules apart from the drawing. `sim.js` touches no DOM, clock or `Math.random`, so the same seed and inputs give the same game, which you can test.

```js
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
const loop = createLoop(() => sim.step(), (alpha) => draw(alpha), { onHide: showPause });
loop.start();
```

`step` runs `hz` (120) times a second on any screen; `draw(alpha)` once a frame. A stall counts as at most `maxGap` (0.1 s): the game slows, it does not leap. `stop()`, or hiding, stops it; hiding calls `onHide`. It never restarts itself.

- A game that moves on a tick, like a snake, counts steps: `if (++t >= every) { t = 0; move(); }`. Lower `every` to speed up.
- `draw` places things between their last two positions: `lerp(o.px, o.x, alpha)`.
- **Stop the music and the wake lock when hidden** (`onHide`), and come back to a pause screen. A turn-based game draws on change, with no loop.

## Drawing

- Size the canvas to its box times `Math.min(devicePixelRatio, 2)`, rounded, again on resize. Pixel art: a small canvas scaled up with `image-rendering: pixelated`.
- Stay under 4,096 x 4,096 pixels a canvas on iPhone, and reuse canvases.
- Draw a repeated sprite once to a spare canvas, then copy it. No `shadowBlur`, gradients or text layout per frame.
- Make no objects in the loop that you can reuse, and touch the DOM only when a value changed.
- WebGL: handle `webglcontextlost` and `webglcontextrestored`.

## Touch and sound

- `import { drag, keys } from '/_handroll/lib/pointer@1.1.0/index.js'`. `drag(canvas, { start, move, end })` captures the pointer and sets `touch-action: none` on it, not on the page: menus must zoom. A swipe is a drag: in `end(p, cancelled)`, `p.vx` and `p.vy` give the direction of the throw and `Math.hypot(p.vx, p.vy)` its speed, in px a millisecond; both are 0 after a rest. `p.dx`, `p.dy` and `p.ms` include the aiming. Never refuse a swipe for being slow: a slow one is a weak throw. `cancelled` is not a lift. `keys().held('Space')` says if a key is down.
- Controls at the bottom, 44 px or more, spaced, clear of the safe area.
- Be generous: take a jump pressed about 0.1 s early or just past a ledge.
- Start the `AudioContext` from a tap. On every tap, `if (ctx.state !== 'running') ctx.resume()`: an iPhone leaves it `'interrupted'`, not `'suspended'`, after a switch of apps.
- Sound off, music off and vibration off are separate switches. Say nothing by sound alone.

## Everyone can play

- Nothing by colour alone. No more than three flashes a second.
- Under `prefers-reduced-motion`, no screen shake, flashes or parallax.
- Offer a slower speed or an easier mode, and let text wait for a tap.
- Give the canvas an `aria-label`, announce results in a `role="status"` line, and say plainly if a game cannot be played with a screen reader.

## Records

- Save at the end of a run, level or turn, never in the loop: an account has 120 writes a minute.
- One `run` record for each finished run gives history and bests. A long game keeps one `save` record. Device choices such as sound go in `localStorage`, inside `try`.
- Show the result before the save ends; say if it failed.
- Show "update ready" on the menu, not mid-run: `applyUpdate()` reloads the page.

## Test it

A screenshot shows it draws, not that it plays. Before publishing:

1. **Step the rules without the screen.** Import `sim.js` in a temporary `check.html`, run scripted inputs for thousands of steps, and assert the rules: it can be won, lost and restarted; each level can be finished; doing nothing ends or stays safe; the score never goes wrong. Run it with `run_preview`, its path as `page` and no steps. A check page reports by setting `document.title` to `pass: …` or `fail: …`; an uncaught error fails it.
2. **In 3D, check what the player sees** on each frame of a scripted play in `check.html` with `view3d@1.0.0`: `inView(THREE, camera, piece.position)` and not `hidden(THREE, camera, piece.position, solids)`, and once it stops, the goal is `inView` too. What they see decides the outcome: a ball that looks in is in: the hole is a real opening or a physics sensor, not a speed rule. The screen and the physics import every size from `sim.js`.
3. **Play it with `run_preview`**, as `steps` of taps, drags and keys: start, score, lose, restart, pause, hide and return. Read the console, then look at the sheet. Run it again with `checks: true`: it checks that the page fits a phone, draws, and logs no error. 3D is drawn in software, slowly: judge speed by steps, not by frames.
4. **Test saving in the preview.** It writes the preview's scratch, never the user's records.
5. Look at 320 px wide, a tall phone and landscape: nothing covers the player.
6. Delete `check.html`, publish, and ask the user to play on their phone. Say what you could not check (feel, heat, sound).
