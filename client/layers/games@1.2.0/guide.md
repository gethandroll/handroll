# Games

For an app drawn on a `<canvas>` or played in real time. **Start from the draft's starter**, the files `create_app` with `layers: ["games"]` puts in version 1, shown at the end: write over them without reading them back. Read `design` for menus, `browser` for libraries and what a page refuses. `get_example` has Marble (3D, uses the modules below), Husky Hop (canvas) and Pawnroll (turns, HTML).

## Decide the game with the user

- **Settle the feel first:** one sentence on what the player does over and over, how long a run lasts, one hand or two, portrait or landscape, a game they already like.
- **Write the rules down before code:** inputs, what scores, what ends a run, how it restarts, how it gets harder. Show the user the list, and check the finished game against it line by line.
- **First version: one level, one enemy, one twist.** Publish, let them play, ask "too floaty, too fast, too hard?", then add.
- **Say what it cannot be** (below) before they approve.

## Canvas or not

Boards, cards, words and turns are better as HTML. Use canvas for many moving things or free drawing, with the score and menus in HTML over it.

| Need | Use |
|---|---|
| Up to a few hundred moving shapes or sprites | Canvas 2D: the first choice |
| Tilemaps, an engine | LittleJS or Kaplay (small), Phaser (full) |
| Thousands of sprites | PixiJS |
| 3D | three.js on WebGL 2 |
| Physics past boxes and circles | planck or matter-js; Rapier in 3D |

## Modules

Import these from `/_handroll/lib/<id>/index.js`, and write no frame loop, timer or pointer listener of your own.

| Need | Import |
|---|---|
| A loop, a tick, a timer | `createLoop` from `loop@1.0.1` |
| A swipe, drag, flick, throw or aim; keys held | `drag`, `keys` from `pointer@1.1.0` |
| A 3D camera that frames or follows; what is seen | `frame`, `follow`, `inView`, `hidden` from `view3d@1.0.0` |
| Sprites, tiles, textures | `sprites` from `sprites@1.0.0` |
| Sound effects, a short tune | `createSound` from `sound@1.0.0` |

## Pictures and sound

Make them from text with these (8 KB, offline too) before you ask for a file.

```js
const art = await sprites({
  bee: { w: 48, h: 48, svg: [wingsUp, wingsDown] }, // SVG text, one a frame, at the largest size shown
});
const ground = await sprites({ grass: { w: 64, h: 64, draw(ctx, frame) { … } } });
art.draw(ctx, 'bee', x, y, { frame: seconds * 8, turn, size, flip }); // x, y: its middle
const sound = createSound({
  zap: { hz: 900, to: 200, s: 0.2, wave: 'sawtooth', noise: 0.2, gain: 0.3 },
  win: { hz: [523, 659, 784], s: 0.5, hold: 0.6 }, // in turn, loud for 0.6 of it
});
sound.play('pickup'); // or blip, hit, putt; { pitch: 1.2, gain: 0.5 } varies one
sound.start({ bpm: 110, lead: 'C4 E4 G4 -', bass: 'C2 . G2 .', drums: 'k h s h' }); // half beats; stop()
```

- A texture: `new THREE.CanvasTexture(ground.canvas('grass'))`. An engine: `art.sheet` and `art.cell(name, frame)`.
- A sheet of SVG alone is kept on the phone, so `draw` has its own.
- `sound` waits for a tap and is quiet in the background. Give the player switches for `sound.effectsOn` and `sound.musicOn`: it remembers them.

## What a game here cannot be

**Not possible:** live multiplayer, a leaderboard across people. **Possible:** passing one phone round, a daily puzzle from the date, your own history and bests.

**On an iPhone** there is no vibration, orientation lock or full screen.

## The loop

Keep the rules in `sim.js`, with no DOM, clock or `Math.random`: the same seed and inputs then give the same game.

```js
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
const loop = createLoop(() => sim.step(), (alpha) => draw(alpha), { onHide: showPause });
loop.start();
```

`step` runs `hz` (120) times a second on any screen; `draw(alpha)` once a frame. A stall counts as at most `maxGap` (0.1 s). `stop()`, or hiding, stops it, and it never restarts itself.

- A game that moves on a tick, like a snake, counts steps: `if (++t >= every) { t = 0; move(); }`.
- `draw` places things between their last two positions: `lerp(o.px, o.x, alpha)`.
- When hidden (`onHide`), `sound.stop()`, release any wake lock and show a pause screen. A turn-based game draws on change, with no loop.

## Drawing

- Size the canvas to its box times `Math.min(devicePixelRatio, 2)`, again on resize. Pixel art: a small canvas scaled up with `image-rendering: pixelated`.
- At most 4,096 x 4,096 px a canvas on iPhone.
- No `shadowBlur`, gradients or text layout per frame.
- In the loop, reuse objects and touch the DOM only when a value changed.
- WebGL: handle `webglcontextlost` and `webglcontextrestored`.

## Touch

- From `pointer@1.1.0`, `drag(canvas, { start, move, end })` captures the pointer and sets `touch-action: none` on the canvas; menus must zoom. A swipe is a drag: in `end(p, cancelled)`, `p.vx` and `p.vy` give the direction of the throw and `Math.hypot(p.vx, p.vy)` its speed, in px a millisecond, 0 after a rest. `p.dx`, `p.dy` and `p.ms` include the aiming. Never refuse a swipe for being slow: a slow one is a weak throw. `cancelled` is not a lift. `keys().held('Space')` says if a key is down.
- Controls at the bottom, 44 px or more, clear of the safe area.
- Be generous: take a jump pressed about 0.1 s early or just past a ledge.

## Everyone can play

- Nothing by colour or sound alone. At most three flashes a second.
- Under `prefers-reduced-motion`, no shake, flashes or parallax.
- Offer an easier mode, and let text wait for a tap.
- Give the canvas an `aria-label`, announce results in a `role="status"` line, and say if a screen reader cannot play it.

## Records

- Save at the end of a run, level or turn, never in the loop (120 writes a minute).
- One `run` record a finished run gives history and bests. A long game keeps one `save` record. Device choices: `localStorage`, inside `try`.
- Show the result before the save ends.
- Show "update ready" on the menu, not mid-run: `applyUpdate()` reloads the page.

## Test it

A screenshot shows it draws, not that it plays. Before publishing:

1. **Step the rules without the screen.** Import `sim.js` in a temporary `check.html`, run scripted inputs for thousands of steps, and assert the rules: it can be won, lost and restarted; each level can be finished; the score never goes wrong. Run it with `run_preview`, its path as `page` and no steps. A check page reports by setting `document.title` to `pass: …` or `fail: …`; an uncaught error fails it.
2. **In 3D, check what the player sees** on each frame of a scripted play in `check.html` with `view3d@1.0.0`: `inView(THREE, camera, piece.position)` and not `hidden(THREE, camera, piece.position, solids)`, and once it stops, the goal is `inView` too. What they see decides the outcome: a ball that looks in is in: the hole is a real opening or a physics sensor, not a speed rule. The screen and the physics import every size from `sim.js`.
3. **Play it with `run_preview`**, as `steps` of taps, drags and keys: start, score, lose, restart, pause, hide and return. Read the console, then look at the sheet. Run it again with `checks: true`: the page must fit a phone, draw, and log no error. 3D is slow there: judge speed by steps, not frames.
4. **Test saving in the preview.** It writes a scratch, never the user's records.
5. Look at 320 px wide, a tall phone and landscape: nothing covers the player.
6. Delete `check.html`, publish, and ask the user to play on their phone. Say what you could not check (feel, sound).
