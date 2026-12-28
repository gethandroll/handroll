// The table on the screen: the throw, the dice kept, the box chosen, the phone's turn and the next player's. Every move
// is made by the rules (rules.js) and written down (keep.js) before anything is seen to move.
import { drag } from '/_handroll/lib/pointer@1.1.0/index.js';
import { settle } from '/_handroll/lib/settle@1.0.1/index.js';
import { $, fit, make, plural, say } from './dom.js';
import { diceFor } from './fair.js';
import { catchUp, now, put } from './keep.js';
import { decide } from './phone.js';
import { diceRow, pictureOf } from './pictures.js';
import { BONUS, BONUS_AT, EXTRA, NUMBERS, SHAPES, boxOf, filled, isExtra, scoreOf, standing, thrown, toggled } from './rules.js';

const less = matchMedia('(prefers-reduced-motion: reduce)');
/** A finger that leaves the floor faster than this, in pixels a millisecond, throws. A slower one puts the dice back. */
const FLICK = 0.4;

/**
 * `stage()` gives the drawn dice (stage.js), null while they load and false where there is no 3D. `ask` has a flight worked
 * out, `finished(game)` takes a game that is over, and `buzz` shakes the phone where it can.
 */
export function createTable({ stage, ask, sound, buzz, finished }) {
  let pencil = null; // the box chosen, not yet scored
  let flying = false; // from the tap on Throw until the dice lie still
  let hurried = false; // the phone's turn is to be over soon
  let said = ''; // what the phone did last
  let driver = 0; // the phone's turn being played; another number stops it
  let wake = null; // ends the pause the phone makes
  let shown = false;
  let playing = null; // the id of the game on the table

  const game = () => now().games[0];
  const keepGame = (next) => put(({ games }) => ({ games: [next, ...games.filter((g) => g.id !== next.id)] }));
  const playerOf = (g, { who }) => g.players[who];
  const three = () => stage() && !less.matches;

  // ---- the sheet ----

  const tiles = new Map();
  for (const [place, boxes] of [
    ['numbers', NUMBERS],
    ['shapes', SHAPES],
  ])
    for (const box of boxes) {
      const tile = make('button', { type: 'button', className: 'tile' }, pictureOf(box), make('span', { className: 'name', textContent: box.name }), ' ', make('b'));
      tile.addEventListener('click', () => choose(box.id));
      tiles.set(box.id, tile);
      $(place).append(tile);
    }

  function drawSheet(st, dice, phones) {
    const sheet = st.sheets[st.who];
    for (const [id, tile] of tiles) {
      const has = sheet.boxes[id];
      const full = has !== undefined;
      const would = !full && dice ? scoreOf(id, dice) : null;
      const chosen = pencil === id;
      tile.className = `tile${full ? ' full' : ''}${chosen ? ' chosen' : ''}${would === 0 ? ' none' : ''}`;
      tile.lastChild.textContent = full ? has : (would ?? '');
      tile.disabled = full || !dice || phones;
      tile.setAttribute('aria-pressed', chosen);
      const { name, rule } = boxOf(id);
      tile.ariaLabel = full ? `${name} ${plural(has, 'point', 'points')}, scored` : would === null ? `${name}, open. Scores ${rule}` : `${name} ${plural(would, 'point', 'points')} with these dice`;
    }
    const { numbers, bonus } = sheet;
    $('bonus').firstElementChild.style.scale = `${Math.min(1, numbers / BONUS_AT)} 1`;
    $('bonus').lastElementChild.textContent = bonus ? `Bonus +${BONUS} earned` : `${numbers} of ${BONUS_AT} for +${BONUS}`;
    $('bonus').classList.toggle('won', Boolean(bonus));
  }

  // ---- the dice ----

  const buttons = [...$('dice').children];
  function drawDice(g, st, phones) {
    const dice = flying ? null : st.dice;
    const flat = stage() === false;
    $('dice').classList.toggle('flat', flat);
    buttons.forEach((button, i) => {
      const kept = g.held.includes(i);
      button.hidden = !dice;
      if (!dice) return;
      button.disabled = phones || !st.left;
      button.setAttribute('aria-pressed', kept);
      button.ariaLabel = `Die ${i + 1}: ${dice[i]}${kept ? ', kept' : ''}`;
      button.replaceChildren(...(flat ? [diceRow([dice[i]], () => kept)] : []));
    });
    if (dice) placeDice();
  }
  /** Puts the buttons over the dice that are drawn, for the keyboard and a screen reader. */
  function placeDice() {
    if (!stage()) return;
    stage()
      .places()
      .forEach(({ at, wide }, i) => {
        const w = Math.max(44, wide * 1.06);
        Object.assign(buttons[i].style, { left: `${at[0] - w / 2}px`, top: `${at[1] - w / 2}px`, width: `${w}px`, height: `${w}px` });
      });
  }

  const PAUSE = { keep: 650, box: 900, start: 350 };
  const pause = (ms) =>
    new Promise((resolve) => {
      const timer = setTimeout(end, hurried ? 90 : ms);
      function end() {
        clearTimeout(timer);
        wake = null;
        resolve();
      }
      wake = end;
    });
  function hurry() {
    if (stage()) stage().hurry();
    const g = game();
    const st = g && standing(g);
    if (st && !st.over && playerOf(g, st).phone) hurried = true;
    wake?.();
  }

  // ---- the whole screen ----

  function draw() {
    const focused = document.activeElement;
    const g = game();
    if (!g || !shown) return;
    const st = standing(g);
    if (st.over) return;
    const player = playerOf(g, st);
    const phones = Boolean(player.phone);
    const dice = flying ? null : st.dice;
    $('who').textContent = player.name;
    $('round').textContent = `Turn ${st.round} of 13`;
    $('total').textContent = st.sheets[st.who].total;
    $('total-word').textContent = st.sheets[st.who].total === 1 ? 'point' : 'points';
    $('scores-open').ariaLabel = `${plural(st.sheets[st.who].total, 'point', 'points')}. Show all scores`;
    $('rivals').hidden = g.players.length < 2;
    $('rivals').replaceChildren(
      ...g.players.map((p, i) => make('li', { className: i === st.who ? 'now' : '' }, make('span', { textContent: p.name }), make('b', { textContent: st.sheets[i].total }))),
    );
    $('seal-open').lastElementChild.textContent = `Seal ${g.seal.slice(0, 8)}`;
    $('table').classList.toggle('phones', phones);
    drawSheet(st, dice, phones);
    drawDice(g, st, phones);

    const all = g.held.length === 5;
    const extra = dice && isExtra(dice, st.sheets[st.who].boxes) ? EXTRA : 0;
    $('line').textContent =
      (!phones && said) ||
      (phones || flying
        ? ''
        : extra
          ? `Five alike again: +${EXTRA} with any box`
          : !st.throws
            ? st.round === 1
              ? 'Flick, or tap Throw'
              : ''
            : st.left
              ? all
                ? 'Free a die to throw again'
                : st.round < 3 && !g.held.length
                  ? 'Tap dice to keep them'
                  : ''
              : '');
    const last = !st.left && !pencil;
    // What the phone does is told large, where the buttons are on a person's turn.
    $('must').hidden = !phones && (!last || flying);
    $('must').textContent = !phones ? 'Tap a box to score' : said || 'The phone throws';
    $('throw').hidden = phones || (!st.left && !flying);
    $('throw').ariaDisabled = flying || all;
    $('throw').firstElementChild.textContent = pencil ? 'Throw' : st.throws ? 'Throw again' : 'Throw';
    $('throw').ariaLabel = `${st.throws ? 'Throw again' : 'Throw'}, ${plural(st.left, 'throw', 'throws')} left`;
    [...$('throw').lastElementChild.children].forEach((pip, i) => pip.classList.toggle('spent', i >= st.left));
    $('score').hidden = !pencil || phones || flying;
    $('table').classList.toggle('both', Boolean(pencil && st.left && !phones));
    if (pencil && dice) {
      const points = scoreOf(pencil, dice) + extra;
      $('score').firstElementChild.textContent = `Score ${points}`;
      $('score').lastElementChild.textContent = boxOf(pencil).name;
    }

    const waits = !g.ready && !phones;
    if (waits && $('pass').hidden) showPass(g, st, player);
    if (!waits) $('pass').hidden = true;
    // Behind the screen that hands the phone on, nothing can be reached.
    $('table').inert = waits;
    // A key press can take away the very thing that was pressed: the focus goes to what comes next.
    if (!waits && $('table').contains(focused) && (focused.disabled || !focused.checkVisibility()))
      ($('throw').hidden ? [...tiles.values()].find((tile) => !tile.disabled) : $('throw'))?.focus({ preventScroll: true });
  }

  function showPass(g, st, player) {
    const done = g.turns.length;
    const before = done ? g.turns.at(-1) : null;
    const last = before && g.players[(done - 1) % g.players.length];
    $('pass-last').textContent = before ? `${last.name}: ${scoreOf(before.box, before.throws.at(-1).dice)} in ${boxOf(before.box).name}` : '';
    $('pass-to').textContent = before ? 'Pass the phone to' : 'First to throw';
    $('pass-name').textContent = player.name;
    $('pass-total').textContent = `${plural(st.sheets[st.who].total, 'point', 'points')} · turn ${st.round} of 13`;
    $('pass').hidden = false;
    fit($('pass-name'), 15);
    // The tap that scored must not also take the phone.
    settle($('pass'), { quiet: 350 });
    $('pass-name').focus({ preventScroll: true });
    say(`${$('pass-to').textContent} ${player.name}`);
  }

  /** Shows the game as it is kept, with nothing moving, and has the phone go on when it is its turn. */
  function refresh() {
    if (!shown) return;
    // Another window played it to its end: this one goes to the result too, and not to the next unfinished game.
    if (playing && now().over?.id === playing) return finished({ id: playing });
    const g = game();
    if (!g) return;
    playing = g.id;
    flying = false;
    pencil = null;
    const st = standing(g);
    if (st.over) return finished(g);
    if (stage()) stage().lay(st.dice, g.held);
    draw();
    drive();
  }

  /** False when another window has played on: the table then shows that, and the tap meant for the old one does nothing. */
  function fresh() {
    if (!catchUp()) return Boolean(game());
    refresh();
    return false;
  }

  // ---- moves ----

  const turnOfPerson = () => {
    const g = game();
    return g && !flying && g.ready && !playerOf(g, standing(g))?.phone;
  };

  async function cast(push = null) {
    const g = game();
    const st = standing(g);
    if (flying || !st.left || g.held.length === 5) return false;
    flying = true;
    const values = await diceFor(g.seed, st.thrown + 1);
    // Another window may have thrown while this was worked out.
    if (catchUp() || game() !== g) {
      refresh();
      return false;
    }
    const next = thrown(g, values);
    keepGame(next);
    pencil = null;
    said = '';
    draw();
    const { dice } = next.turns.at(-1).throws.at(-1);
    if (three()) {
      sound.play('lift');
      const flight = stage().fling(dice, push, ask);
      if (hurried) stage().hurry();
      await flight;
    } else if (stage()) stage().lay(dice, next.held);
    if (game() !== next) {
      refresh();
      return false;
    }
    flying = false;
    if (!shown) return false; // left while they flew
    draw();
    const after = standing(next);
    say(`${playerOf(next, after).phone ? `${playerOf(next, after).name} threw` : 'You threw'} ${dice.join(', ')}. ${plural(after.left, 'throw', 'throws')} left.`);
    if (dice.every((d) => d === dice[0])) shout();
    return true;
  }

  /** Keeps a die or frees it. False when it cannot be. */
  function hold(place) {
    if (!turnOfPerson() || !fresh()) return false;
    const next = toggled(game(), place);
    if (!next) return false;
    keepGame(next);
    const kept = next.held.includes(place);
    sound.play(kept ? 'keep' : 'free');
    buzz(8);
    if (three()) void stage().keep(next.held).then(placeDice);
    else if (stage()) stage().lay(standing(next).dice, next.held);
    draw();
    say(`${standing(next).dice[place]} ${kept ? 'kept' : 'free'}`);
    return true;
  }

  /** Marks a box as the one to score, or takes the mark away. Only the Score button scores: a box filled stays filled. */
  function choose(id) {
    if (!turnOfPerson() || !fresh()) return;
    pencil = pencil === id ? null : id;
    sound.play(pencil ? 'pencil' : 'free');
    draw();
  }

  function score() {
    if (!pencil || !turnOfPerson() || !fresh()) return;
    fill(pencil);
  }

  /** Fills a box, for a person or the phone, and goes on to whoever is next. */
  function fill(box) {
    const before = game();
    const next = filled(before, box);
    if (!next) return;
    const { dice, who } = standing(before);
    const points = scoreOf(box, dice);
    keepGame(next);
    pencil = null;
    hurried = false;
    const st = standing(next);
    const name = before.players[who].name;
    said = before.players[who].phone ? `${name} took ${boxOf(box).name} for ${points}` : '';
    sound.play(points ? 'score' : 'zero');
    buzz(points ? 14 : 30);
    say(`${name}: ${points} in ${boxOf(box).name}. ${plural(st.sheets[who].total, 'point', 'points')} in all.${st.over ? '' : ` ${playerOf(next, st).name}, turn ${st.round}.`}`);
    if (st.over) return finished(next);
    if (stage()) stage().lay(null);
    draw();
    drive();
  }

  /** Plays the phone's turn, when it is one: a step, a pause to follow it by, and the next. A tap makes it quick. */
  async function drive() {
    const mine = ++driver;
    const on = () => mine === driver && shown && !document.hidden;
    for (;;) {
      const g = game();
      const st = g && standing(g);
      if (!st || st.over || !on() || flying || !playerOf(g, st).phone) return;
      if (!st.dice) {
        await pause(PAUSE.start);
        if (!on() || !(await cast())) return;
        continue;
      }
      // All the phone is told: the dice on the table, its throws and its sheet.
      const { keep, box } = decide(st.dice, st.left, st.sheets[st.who].boxes, playerOf(g, st).phone);
      if (box) {
        pencil = box;
        said = `Takes ${boxOf(box).name} for ${scoreOf(box, st.dice)}`;
        draw();
        await pause(PAUSE.box);
        if (!on() || game() !== g) return;
        return fill(box);
      }
      const next = { ...g, held: keep };
      if (catchUp()) return refresh();
      keepGame(next);
      said = keep.length ? `Keeps ${keep.map((i) => st.dice[i]).join(' ')}` : 'Keeps none';
      if (three()) void stage().keep(keep);
      else if (stage()) stage().lay(st.dice, keep);
      draw();
      await pause(PAUSE.keep);
      if (!on() || game() !== next || !(await cast())) return;
    }
  }

  // ---- five alike ----

  let quiet = 0;
  /** The name of it in letters as large as the sheet, over the sheet, while the dice jump above. */
  function shout() {
    sound.play('five');
    buzz([40, 40, 40, 40, 120]);
    if (three() && !hurried) void stage().cheer();
    const sheet = $('sheet').getBoundingClientRect();
    const foot = $('throw').parentNode.getBoundingClientRect();
    const [wide, high] = [sheet.width, foot.bottom - sheet.top];
    Object.assign($('shout').style, { left: `${sheet.left}px`, top: `${sheet.top}px`, width: `${wide}px`, height: `${high}px` });
    $('shout').style.setProperty('--size', `${Math.min(wide * 0.4, high * 0.56)}px`);
    $('shout').hidden = false;
    clearTimeout(quiet);
    quiet = setTimeout(hush, hurried ? 500 : 1400);
  }
  /** A tap or a key takes it away at once. */
  function hush() {
    clearTimeout(quiet);
    $('shout').hidden = true;
  }
  $('shout').addEventListener('click', hush);
  addEventListener('keydown', hush, true);

  // ---- fingers and keys ----

  $('throw').addEventListener('click', () => canThrow() && fresh() && cast());
  $('score').addEventListener('click', score);
  buttons.forEach((button, i) => button.addEventListener('click', () => hold(i)));
  $('pass-go').addEventListener('click', () => {
    if (!fresh()) return;
    keepGame({ ...game(), ready: true });
    said = '';
    sound.play('pencil');
    draw();
    $('throw').focus({ preventScroll: true });
  });

  const canThrow = () => turnOfPerson() && standing(game()).left > 0 && game().held.length < 5;

  // A tap that began while the dice rolled was made to hurry them. They may lie still before it lifts, and then it must
  // not press what has just come alive under it. The same goes for a key that is held down and repeats.
  let early = false;
  $('table').addEventListener(
    'pointerdown',
    () => {
      early = flying;
      if (flying || wake) hurry();
    },
    true,
  );
  $('table').addEventListener('click', (e) => early && e.detail && !e.target.closest('.back, #scores-open, #seal-open') && e.stopPropagation(), true);
  $('table').addEventListener('keydown', (e) => e.repeat && ['Enter', ' '].includes(e.key) && e.preventDefault(), true);

  // Two fingers are a pinch or an accident, never a throw, until all are lifted.
  const fingers = new Set();
  let pinched = false;
  addEventListener(
    'pointerdown',
    (e) => {
      if (e.isPrimary) fingers.clear();
      fingers.add(e.pointerId);
      pinched = fingers.size > 1;
    },
    true,
  );
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (e) => fingers.delete(e.pointerId), true);

  let under = null; // the die the finger went down on: its place
  let moving = false; // something follows the finger
  /** The die at a point of the floor, or null. */
  const dieAt = (x, y) => {
    if (!stage() || !standing(game()).dice) return null; // drawn flat, the dice are buttons that lie over the floor
    const [near] = stage()
      .places()
      .map(({ at, wide }, i) => ({ i, far: Math.hypot(at[0] - x, at[1] - y), wide }))
      .sort((a, b) => a.far - b.far);
    return near.far < Math.max(30, near.wide * 0.75) ? near.i : null;
  };
  // A browser may take a flick for the start of a scroll all the same, and then swallows the next taps, as those that stop
  // a page that glides: right after a throw they are meant for the sheet. A touch that is taken here starts none.
  $('felt').addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  drag($('felt'), {
    start: ({ x, y }) => {
      moving = false;
      under = turnOfPerson() && standing(game()).left ? dieAt(x, y) : null;
    },
    move: ({ x, y, dx, dy }) => {
      if (!three() || early || !turnOfPerson() || (!moving && Math.hypot(dx, dy) < 12)) return;
      if (pinched) {
        if (moving) void stage().drop().then(placeDice);
        moving = false;
        return;
      }
      if (under !== null) stage().carry(under, x, y);
      else if (canThrow()) stage().grab(x, y);
      else return;
      moving = true;
    },
    end: ({ x, y, dx, dy, vx, vy }, cancelled) => {
      const back = () => {
        if (moving) void stage().drop().then(placeDice);
        moving = false;
      };
      if (cancelled || pinched || early || !turnOfPerson()) return back();
      const went = Math.hypot(dx, dy);
      if (under !== null) {
        const kept = game().held.includes(under);
        // A tap changes a die over; so does dragging it to where the kept ones are, or a kept one away from there.
        if (went < 12 || stage().overRack(x, y) !== kept) return hold(under) ? void (moving = false) : back();
        if (kept) return back();
      }
      if (went < 24 || Math.hypot(vx, vy) < FLICK || !canThrow() || !fresh()) return back();
      moving = false;
      void cast({ vx, vy });
    },
  });
  addEventListener('keydown', (e) => {
    if (!shown || e.ctrlKey || e.metaKey || e.altKey || e.repeat || !$('pass').hidden) return;
    if (/^[1-5]$/.test(e.key)) hold(Number(e.key) - 1);
    else if (e.key.toLowerCase() === 't') {
      if (flying) hurry();
      else if (canThrow() && fresh()) void cast();
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && shown && !flying) refresh();
  });

  return {
    /** Shows the table with the game played last. */
    open() {
      shown = true;
      playing = null;
      said = '';
      hurried = false;
      $('pass').hidden = true;
      refresh();
    },
    close() {
      shown = false;
      driver++;
      wake?.();
      hush();
      $('pass').hidden = true;
    },
    refresh,
    placeDice,
    get flying() {
      return flying;
    },
  };
}
