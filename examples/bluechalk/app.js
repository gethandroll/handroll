import { handroll } from '/_handroll/client.js';
import * as THREE from '/_handroll/lib/three@0.187.0/index.js';
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
import { drag } from '/_handroll/lib/pointer@1.1.0/index.js';
import { frame } from '/_handroll/lib/view3d@1.0.0/index.js';
import { HEAD, LIMIT_X, LIMIT_Y, POCKETS, R, WIDTH, free, play, where } from './sim.js';
import { CHOICES, FOULS, choose, judge, kindOf, mustCall, newGame, targets } from './rules.js';
import { LEVELS, decide, plan } from './ai.js';
import { FASTEST, SLOWEST, bound, firstAim, fullness, guide, speedOf } from './aim.js';
import { downNow, praise, whyMissed } from './tell.js';
import { LESSONS, check, layout } from './lessons.js';
import { colourOf, createScene } from './scene.js';
import { FACES, choices, h, paintRecord, paintSchool, paintSettings } from './screens.js';
import { createSound } from './sound.js';
import { createKeeper } from './keep.js';

const $ = (s) => document.querySelector(s);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const canvas = $('#table');

// ---------- kept on this device ----------
const prefs = { game: 'eight', against: 0, guide: 'long', hand: 'right', callAll: false, race: 1, view: 'cue', names: ['Player 1', 'Player 2'] };
try { Object.assign(prefs, JSON.parse(localStorage.getItem('bluechalk') || '{}')); } catch { /* private browsing: as they come */ }
const keep = () => { try { localStorage.setItem('bluechalk', JSON.stringify(prefs)); } catch { /* lasts until the app closes */ } };

const GAMES = { eight: 'Eight-ball', nine: 'Nine-ball', clear: 'Alone' };
const FRIEND = 3;
const AGAINST = [...LEVELS.map((l) => l.name), 'A friend'];

const sound = createSound();
let scene = null;

// ---------- what is going on ----------
/**
 * `mode` is what the screen waits for: `menu`, `aim`, `place` (the cue ball in hand), `think` (the opponent), `run` (balls
 * rolling), `choice`, `over` (the last ball has dropped; nothing can be tapped) or `end` (the result).
 */
let mode = 'loading';
/** @type {{ kind: string, against: number, game: object, lesson: object | null, tally: object, tries: number } | null} */
let session = null;
let run = null; // the shot being shown: {result, t, next, done, replay}
let last = null; // the last shot, to show again
const aim = { angle: 0, side: 0, top: 0, lift: 0, pull: 0, pulling: false, call: null, called: false, push: false };
let shown = null; // the guide as last worked out
let opponent = null; // the phone's turn as it is acted out

const mine = () => session && (session.kind === 'lesson' || session.against === FRIEND || session.kind === 'clear' || session.game.turn === 0);
const nameOf = (player) => (session.against === FRIEND ? prefs.names[player] : player === 0 ? 'You' : LEVELS[session.against]?.name ?? 'You');
const heading = () => ({ dx: Math.sin(aim.angle), dy: Math.cos(aim.angle) });
const table = () => session.game.balls;

function setMode(next) {
  mode = next;
  $('#stage').dataset.mode = next;
  const playing = ['aim', 'place', 'think', 'run', 'choice'].includes(next);
  $('#hud').hidden = !playing;
  $('#controls').hidden = next !== 'aim';
  $('#placing').hidden = next !== 'place';
  if (next !== 'aim') $('#full').hidden = true;
  $('#card').hidden = !(next === 'aim' && session?.kind === 'lesson');
  $('#skip').hidden = true;
  $('#choice').hidden = next !== 'choice';
  $('#end').hidden = next !== 'end';
  if (next !== 'aim' && !$('#spin').hidden) showSpin(false);
  if (next !== 'aim') $('#calls').hidden = true;
  if (!playing || (next === 'aim' && session?.lesson)) $('#say').hidden = true;
  stale = true;
  wake();
}

function say(text, tone = '') {
  // A lesson says it on its card, which is up while there is aiming to do.
  const el = session?.lesson && mode === 'aim' ? $('#card-note') : $('#say');
  $('#full').hidden = true;
  el.textContent = text;
  el.dataset.tone = tone;
  el.hidden = !text;
}

// ---------- the view ----------
let spinRound = 0;
let bars = { top: 0, bottom: 0 };
let controls = 0; // how high they stand, which larger words change
/** What of the screen is taken, above and below: the table is always drawn between, so that nothing lies on a pocket or a ball. */
function measure() {
  const safe = getComputedStyle($('#safe'));
  const high = (id) => ($(id).hidden ? 0 : $(id).offsetHeight);
  const safeBelow = parseFloat(safe.paddingBottom);
  // From above, the table keeps one size from the aim to the last ball at rest.
  if (high('#controls')) controls = $('#controls').offsetHeight + 4;
  const usual = Math.max(controls, safeBelow + 146);
  const below = !$('#spin').hidden ? high('#spin') : mode === 'choice' ? high('#choice') : mode === 'end' ? high('#end') : mode === 'aim' || prefs.view === 'top' ? usual : mode === 'place' ? Math.max(usual, high('#placing') + 4) : safeBelow + 16;
  const hud = high('#hud') || parseFloat(safe.paddingTop) + 54;
  $('#stage').style.setProperty('--hud', `${hud}px`);
  bars = { top: hud + 6 + (high('#card') ? high('#card') + 4 : ['over', 'end'].includes(mode) ? -50 : Math.max(48, high('#say') + 4)), bottom: below };
  scene.clear(bars.top, bars.bottom);
}
/** The name is as wide as the screen, whatever letters the phone has. */
function fitName() {
  for (const el of document.querySelectorAll('.brand')) {
    el.style.fontSize = '100px';
    if (el.scrollWidth) el.style.fontSize = `${Math.min(((innerWidth - 32) / el.scrollWidth) * 100, innerHeight * 0.21)}px`;
  }
}
function resize() {
  if (!scene) return;
  fitName();
  scene.resize(innerWidth, innerHeight);
  view();
  scene.move(Infinity);
  stale = true;
  wake();
}
/** Points the camera at what matters now. */
function view() {
  if (!scene) return;
  measure();
  const cue = session && table()[0];
  if (mode === 'menu' || mode === 'loading') scene.look('show', { x: 0, y: 0.25, turn: spinRound });
  else if (run?.replay) scene.look(run.chase.many ? 'watch' : 'chase', run.chase);
  else if (mode === 'over' || mode === 'end') scene.look('watch');
  else if (mode === 'aim' && prefs.view === 'cue' && cue) scene.look('cue', { x: cue.x, y: cue.y, ...heading(), tilt, near: !$('#spin').hidden });
  else if (['aim', 'place', 'choice'].includes(mode)) scene.look('top', { ...(cue && { y: cue.y }), ...heading(), near: mode === 'aim' && !$('#spin').hidden });
  else scene.look(prefs.view === 'cue' || leaps ? 'watch' : 'top', { low: leaps });
}
let tilt = 0.5;
let leaps = false; // the shot is a jump, which is seen from the side and not from above

// ---------- the loop ----------
let clock = 0;
let stale = true; // the lines and the cue are to be drawn again
let quiet = 0;
let slow = { frames: 0, over: 0 };
const spots = Array.from({ length: 16 }, () => ({}));
const loop = createLoop(() => {}, draw);
function wake() {
  quiet = 0;
  if (scene && !loop.running && !document.hidden) {
    clock = performance.now();
    loop.start();
  }
}
document.addEventListener('visibilitychange', wake);

function draw() {
  const now = performance.now();
  const late = now - clock;
  const dt = Math.min(0.05, late / 1000);
  clock = now;
  let busy = false;
  if (mode === 'menu') {
    if (!reduced.matches) spinRound += dt * 0.12;
    busy = !reduced.matches;
    view();
  }
  // A pause stops the balls and the opponent where they are, and nothing else has to be put back after it.
  if (run && !paused()) { advance(dt); busy = true; if (run?.replay) view(); }
  if (opponent && !paused()) { act(dt); busy = true; }
  if (stale) { stale = false; paintAim(); view(); busy = true; }
  if (scene.move(dt, reduced.matches)) { busy = true; }
  if (!$('#calls').hidden) placeCalls();
  scene.draw();
  // Frames that keep coming late are answered with fewer pixels.
  if (busy && late < 250) {
    slow.frames++;
    if (late > 24) slow.over++;
    if (slow.frames >= 45) {
      if (slow.over > 22) scene.coarser();
      slow = { frames: 0, over: 0 };
    }
  }
  quiet = busy ? 0 : quiet + 1;
  if (quiet > 3) loop.stop();
}

// ---------- the balls run ----------
/** When a shot's last contact is: after it only rolling is left, and that is shown faster. */
const lastContact = (events) => events.reduce((t, e) => Math.max(t, e.type === 'land' ? 0 : e.t), 0);

function start(result, done, { replay = false, pace = 1 } = {}) {
  run = { result, t: 0, next: 0, done, replay, chase: replay && chased(result), pace, calm: lastContact(result.events), left: {} };
  for (const s of spots) s.track = null;
  scene.lines(ringOnly);
  scene.cue(null);
  if (!replay) sound.tip(Math.hypot(result.tracks[0][0].vx, result.tracks[0][0].vy));
  wake();
}

/** What a replay follows: the last ball to go down, from behind, on its way to the pocket. */
function chased(result) {
  const last = result.events.findLast((e) => e.type === 'pocket' && e.a) ?? { a: 0, t: result.seconds };
  const p = POCKETS[last.pocket ?? 0];
  const from = result.tracks[last.a][0];
  const l = Math.hypot(p.x - from.x, p.y - from.y) || 1;
  return { ball: last.a, many: result.events.filter((e) => e.type === 'pocket' && e.a).length > 1, until: last.pocket === undefined ? Infinity : last.t + 0.6, x: from.x, y: from.y, dx: (p.x - from.x) / l, dy: (p.y - from.y) / l };
}

function advance(dt) {
  const { result, calm } = run;
  // Once nothing more can happen the balls are hurried to rest, little by little.
  const after = run.t - calm;
  const rate = run.pace * (after > 0.25 ? Math.min(3, 1 + (after - 0.25) * 1.6) : 1);
  const step = dt * rate;
  run.t += step;
  let moving = 0;
  for (let n = 0; n < 16; n++) {
    const track = result.tracks[n];
    if (!track || (track.length === 1 && track[0].state === 4)) { scene.ball(n, null); continue; }
    const p = where(track, run.t, spots[n]);
    const gone = run.left[n];
    scene.ball(n, p, step, gone ? (run.t - gone.t) / run.pace : 0, gone?.pocket ?? null);
    if (p.state !== 4) moving += Math.hypot(p.vx, p.vy);
  }
  if (run.replay) {
    const p = spots[run.chase.ball];
    if (p.state !== 4) Object.assign(run.chase, { x: p.x, y: p.y });
  }
  sound.rolling(moving);
  while (run.next < result.events.length && result.events[run.next].t <= run.t) {
    const e = result.events[run.next++];
    const x = where(result.tracks[e.a], e.t).x;
    const pan = clamp((x / WIDTH) * 1.4, -0.7, 0.7);
    if (e.type === 'ball') sound.balls(e.speed, pan);
    else if (e.type === 'rail') sound.rail(e.speed, pan);
    else if (e.type === 'land') sound.slate(e.speed, pan);
    else if (e.type === 'pocket') { sound.pocket(e.speed, pan); run.left[e.a] = e; if (!run.replay) pottedNow(e.a); }
    else if (e.type === 'off') { sound.slate(2, pan); run.left[e.a] = { t: e.t }; }
  }
  const lastOut = Math.max(0, ...Object.values(run.left).map((e) => e.t + 0.6));
  if ((run.t >= result.seconds && run.t >= lastOut) || (run.replay && run.t > run.chase.until)) {
    const { done } = run;
    run = null;
    sound.rolling(0);
    done();
  }
}

// ---------- the aim ----------
const shotNow = (pull = aim.pull) => ({ ...heading(), speed: pull > 0.02 ? speedOf(pull) : 2.4, side: aim.side, top: aim.top, lift: aim.lift });

function paintAim() {
  if (mode !== 'aim' && mode !== 'place' && !opponent) { if (!run) scene.lines(ringOnly); return; }
  const balls = table();
  if (!balls[0]) { scene.lines(ringOnly); scene.cue(null); return; }
  if (mode === 'place') {
    scene.cue(null);
    scene.lines((pen) => {
      ringOnly(pen);
      const { x, y } = balls[0];
      pen.ring(x, y, R * 1.9, 0.007, '#ffd400');
      if (session.game.hand === 'head') pen.segment(-WIDTH / 2, HEAD, WIDTH / 2, HEAD, 0.008, '#ffd400', 0.9);
    });
    return;
  }
  const acting = opponent;
  const d = acting ? { dx: Math.sin(acting.angle), dy: Math.cos(acting.angle) } : heading();
  scene.cue({ x: balls[0].x, y: balls[0].y, ...d, side: aim.side, top: aim.top, lift: aim.lift, pull: (acting ? acting.pull : aim.pull) * 0.32 });
  if (acting) { scene.lines(ringOnly); return; }
  const shot = shotNow();
  shown = guide(balls, shot, prefs.guide);
  const full = fullness(shown, balls);
  $('#full').hidden = full === null || !$('#say').hidden || !!session.lesson;
  if (full !== null) {
    $('#full').style.setProperty('--off', full.toFixed(3));
    $('#full').style.setProperty('--ball', colourOf(shown.ball));
  }
  const wanted = session.kind === 'lesson' ? null : targets(session.game);
  const wrong = shown.ball && wanted && !wanted.includes(shown.ball) && !aim.push;
  // The pocket called is the one the ball is headed for, until another is tapped. The 8 always has one.
  if (needsCall() && !aim.called) aim.call = shown.ball ? bound(shown.object.length ? shown.object : guide(balls, shot, 'long').object, balls[shown.ball], shown.ball === 8) : -1;
  scene.lines((pen) => {
    ringOnly(pen);
    // At nine-ball the ball that must be hit first has a ring round it.
    if (session.kind === 'nine' && balls[wanted[0]]) pen.ring(balls[wanted[0]].x, balls[wanted[0]].y, R * 1.7, 0.006, '#ffd400');
    const along = (points, colour, width, a0, a1) => {
      for (let i = 0; i + 1 < points.length; i++) {
        const k = points.length > 2 ? i / (points.length - 1) : 0;
        pen.segment(...points[i], ...points[i + 1], width, colour, a0 + (a1 - a0) * k, a0 + (a1 - a0) * ((i + 1) / (points.length - 1)));
      }
    };
    along(shown.path, '#ffffff', 0.006, 0.95, shown.ghost ? 0.95 : 0.1);
    if (!shown.ghost) return;
    const [x, y] = shown.ghost;
    pen.ring(x, y, R - 0.002, 0.005, wrong ? '#ff1238' : '#ffffff');
    if (wrong) {
      const c = R * 0.55;
      pen.segment(x - c, y - c, x + c, y + c, 0.007, '#ff1238');
      pen.segment(x - c, y + c, x + c, y - c, 0.007, '#ff1238');
      return;
    }
    along(shown.object, '#ffd400', 0.008, 1, 0.15);
    along(shown.after, '#ffffff', 0.005, 0.75, 0.05);
  });
  paintCalls();
}
/** The ring a lesson wants the cue ball in. */
function ringOnly(pen) {
  if (session?.lesson && mode !== 'menu') for (const k of Object.values(session.lesson.goal.pot ?? {})) if (k >= 0) pen.pocket(k);
  const back = session?.lesson?.goal.back;
  if (back !== undefined && mode !== 'menu') pen.segment(-WIDTH / 2, back, WIDTH / 2, back, 0.014, '#ff2b7d');
  const land = session?.lesson?.goal.land;
  if (land && mode !== 'menu') {
    pen.ring(land[0], land[1], land[2], 0.012, '#ff2b7d', 1, 40);
    pen.ring(land[0], land[1], land[2] - 0.016, 0.005, '#ffd400', 1, 40);
  }
}

const needsCall = () => session?.kind === 'eight' && mode === 'aim' && mustCall(session.game);
function paintCalls() {
  const calling = needsCall();
  $('#calls').hidden = !calling;
  if (!calling) return;
  document.querySelectorAll('#calls button').forEach((b, k) => b.setAttribute('aria-pressed', String(k === aim.call)));
  placeCalls();
}
function placeCalls() {
  document.querySelectorAll('#calls button').forEach((b, k) => {
    const p = POCKETS[k];
    const s = scene.toScreen(p.x, p.y, 0.05);
    const inside = s.seen && s.x > 6 && s.x < innerWidth - 6 && s.y > bars.top - 6 && s.y < innerHeight - bars.bottom + 20;
    b.hidden = !inside;
    b.style.translate = `${clamp(s.x, 26, innerWidth - 26) - 24}px ${s.y - 24}px`;
  });
}
POCKETS.forEach((p, k) => {
  const b = h('button', { type: 'button', ariaLabel: `Call the ${p.y > 0 ? 'far' : p.y < 0 ? 'near' : 'middle'} ${p.x > 0 ? 'right' : 'left'} pocket` });
  b.append(h('i'));
  b.addEventListener('click', () => { aim.call = k; aim.called = true; stale = true; wake(); });
  $('#calls').append(b);
});

function turnAim(by) {
  aim.angle += by;
  if (aim.called) aim.called = Math.abs((aim.turned = (aim.turned || 0) + by)) < 0.12;
  $('#wheel').setAttribute('aria-valuenow', String(Math.round((Math.atan2(Math.sin(aim.angle), Math.cos(aim.angle)) * 180) / Math.PI)));
  // The message has been read once the aim moves: it no longer covers the far cushion.
  if ($('#say').dataset.tone !== 'ask') say('');
  stale = true;
  wake();
}

/** Begins a player's turn at the table. */
function takeAim() {
  const { game } = session;
  Object.assign(aim, { side: 0, top: 0, lift: 0, pull: 0, pulling: false, call: -1, called: false, turned: 0, push: false });
  paintSpin();
  paintPull();
  if (!game.balls[0]) {
    game.balls[0] = startPlace(game);
    scene.ball(0, { ...game.balls[0], state: 0 });
  }
  aim.angle = session.lesson?.start ?? (game.breaking ? frontOf(game.balls) : firstAim(game.balls, session.lesson ? [session.lesson.goal.first ?? 1].filter((n) => game.balls[n]) : targets(game)));
  $('#move').hidden = !game.hand;
  $('#push').hidden = !game.mayPush;
  $('#push').setAttribute('aria-pressed', 'false');
  $('#show').hidden = session.kind !== 'lesson';
  setMode(game.hand && !game.breaking ? 'place' : 'aim');
}
const frontOf = (balls) => {
  const front = balls.slice(1).reduce((a, b) => (b && (!a || b.y < a.y) ? b : a), null);
  return Math.atan2(front.x - balls[0].x, front.y - balls[0].y);
};
/** A clear place for a cue ball in hand, near the middle of where it may go. */
function startPlace(game) {
  const y0 = game.hand === 'head' ? HEAD - 0.03 : -0.2;
  for (let k = 0; k < 400; k++) {
    const a = k * 2.4, r = 0.03 * Math.sqrt(k);
    const x = r * Math.cos(a), y = y0 + r * Math.sin(a);
    if ((game.hand !== 'head' || y < HEAD) && free(game.balls, x, y, 0)) return { x, y };
  }
  return { x: 0, y: y0 };
}

// ---------- the stroke ----------
function strike() {
  const { game } = session;
  const shot = shotNow();
  // With no pocket called it is a safety: nothing that drops keeps the turn.
  const said = { call: needsCall() && aim.call >= 0 ? { ball: game.callAll ? shown?.ball : 8, pocket: aim.call } : null, push: aim.push };
  // What was meant, to say afterwards why it missed.
  const at = shown?.object.length ? bound(shown.object, table()[shown.ball]) : -1;
  meant = shown?.ball && at >= 0 ? { ball: shown.ball, pocket: said.call?.pocket ?? at } : null;
  shoot(shot, said);
}

let meant = null;
let decided = null; // what the shot that rolls has come to: it was counted as it was struck
function shoot(shot, said) {
  if (!mine()) meant = null;
  else {
    lastPull = Math.sqrt((shot.speed - SLOWEST) / (FASTEST - SLOWEST));
    paintPull();
  }
  const balls = table().map((b) => b && { ...b });
  const result = play(balls, shot);
  last = { balls, shot, result };
  leaps = (shot.lift ?? 0) > 0.42;
  // What the shot comes to is settled and kept as it is struck: closing the app while the balls roll takes nothing back.
  const verdict = session.kind === 'lesson' ? null : count(said, result);
  say('');
  setMode('run');
  decided = verdict;
  start(result, () => (verdict ? settled(verdict) : lessonDone(result)), { pace: leaps ? 0.6 : 1 });
}

/** Judges a shot, adds it to the tally and keeps the game as it now stands. */
function count(said, result) {
  const before = session.game;
  const me = before.turn;
  const verdict = judge(before, said, result);
  const t = session.tally;
  const down = verdict.potted.filter((p) => p.ball).length;
  const won = verdict.game.winner === me;
  t.shots[me]++;
  t.potted[me] += verdict.foul ? 0 : down;
  if (verdict.foul) t.fouls[me]++;
  t.run = !verdict.foul && down && (verdict.stays || won) ? t.run + down : 0;
  t.best[me] = Math.max(t.best[me], t.run);
  const good = !verdict.foul && down && (verdict.stays || won);
  verdict.feat = good ? praise(before, result, verdict, last.shot.lift ?? 0, won && before.breaker === me && !t.shots[1 - me] && session.kind !== 'clear') : '';
  verdict.why = meant && !verdict.foul && !down ? whyMissed(result, meant.ball, meant.pocket) : '';
  if (verdict.game.winner === null) saveGame(verdict.game);
  else keepResult(verdict);
  return verdict;
}

function pottedNow() { paintPlates(); }

/** The balls have stopped: the referee speaks. */
function settled(verdict) {
  const me = session.game.turn;
  decided = null;
  session.game = verdict.game;
  scene.set(session.game.balls);
  paintPlates();
  if (session.game.winner !== null) return finish(verdict);
  if (verdict.foul) sound.foul();
  else if (verdict.stays && verdict.potted.length) sound.good();
  nextTurn();
  announce(verdict, me);
}

function announce(verdict, me) {
  const { game } = session;
  if (verdict.game.choice) return; // the choice speaks for itself
  const down = verdict.potted.map((p) => p.ball).filter(Boolean);
  const friend = session.against === FRIEND;
  const parts = [];
  if (session.kind === 'clear') {
    const left = game.balls.filter((b, i) => b && i).length;
    if (verdict.foul) parts.push(`Foul. ${FOULS[verdict.foul]} That costs a shot.`);
    else parts.push(verdict.feat, down.length ? `${downNow(down)} ${left} left.` : verdict.why);
    return say(parts.filter(Boolean).join(' '), verdict.foul ? 'foul' : verdict.feat ? 'good' : '');
  }
  const you = (player) => (!friend && player === 0 ? 'You' : nameOf(player));
  if (verdict.foul) parts.push(`${you(me)} fouled. ${FOULS[verdict.foul]}`);
  else parts.push(verdict.feat);
  if (verdict.said === 'groups') parts.push(`${you(me)} ${you(me) === 'You' ? 'have' : 'has'} the ${game.groups[me]}s.`);
  else {
    if (down.length && !verdict.foul) parts.push(downNow(down));
    parts.push(verdict.said, verdict.why);
    if (!friend && me === 1 && !down.length && !verdict.foul) parts.push(`${nameOf(1)} missed.`);
  }
  if (verdict.spotted.length) parts.push(`The ${verdict.spotted.join(' and ')} is back up.`);
  if (!verdict.stays) {
    const next = you(game.turn);
    if (game.hand) parts.push(next === 'You' ? 'Place the cue ball.' : `${next} places the cue ball.`);
    else if (friend) parts.push(`Pass the phone to ${next}.`);
    else if (next === 'You') parts.push('Your shot.');
  }
  if (mode === 'aim' && needsCall() && !session.toldCall) {
    session.toldCall = true;
    parts.push(targets(game).includes(8) ? 'On the 8: tap a pocket to call it.' : 'Tap a pocket to call it. With none called it is a safety.');
  }
  // Red is for one's own fouls: the other's is good news.
  const mineToo = friend || me === 0;
  say(parts.filter(Boolean).join(' '), verdict.foul ? (mineToo ? 'foul' : 'good') : verdict.stays && mineToo ? 'good' : friend || game.turn === 0 ? 'turn' : '');
}

function nextTurn() {
  const { game } = session;
  paintPlates();
  if (game.choice) return ask();
  if (mine()) return takeAim();
  think();
}

/** What the rules leave to a player: on a sheet, or in the phone's head. */
function ask() {
  const { choice } = session.game;
  const human = session.against === FRIEND || choice.who === 0;
  if (!human) {
    const option = decide(session.game, session.against);
    session.game = choose(session.game, option);
    const does = { accept: 'plays it as it lies', hand: 'takes the cue ball in hand', rack: 'racks again and breaks', again: 'makes you break again', shoot: 'takes the shot', pass: 'hands the shot back to you' }[option];
    say(`${choice.why} ${nameOf(choice.who)} ${does}.`, 'turn');
    paintPlates();
    scene.set(session.game.balls);
    saveGame();
    setMode('think');
    later(1900, () => mode === 'think' && nextTurn());
    return;
  }
  $('#choice-title').textContent = session.against === FRIEND ? `${nameOf(choice.who)}, choose` : 'Your choice';
  $('#choice-why').textContent = choice.why;
  $('#choice-options').replaceChildren(...choice.options.map((option, i) => {
    const b = h('button', { type: 'button', className: i ? '' : 'go', textContent: CHOICES[option] });
    b.addEventListener('click', () => {
      session.game = choose(session.game, option);
      say('');
      scene.set(session.game.balls);
      saveGame();
      nextTurn();
    });
    return b;
  }));
  setMode('choice');
  settle($('#choice'));
}

// ---------- the opponent ----------
let thinker = null;
let asked = 0;
/** Has the shot worked out off the page's thread, or on it where no worker starts. */
function thought(game, level, seed) {
  const id = ++asked;
  return new Promise((resolve) => {
    const here = () => resolve(plan(game, level, seed));
    try {
      thinker ??= new Worker('thinker.js', { type: 'module' });
    } catch {
      return void here();
    }
    const answer = ({ data }) => { if (data.id === id) { stop(); resolve(data.plan); } };
    const failed = () => { stop(); thinker = null; here(); };
    const stop = () => { thinker?.removeEventListener('message', answer); thinker?.removeEventListener('error', failed); };
    thinker.addEventListener('message', answer);
    thinker.addEventListener('error', failed);
    thinker.postMessage({ id, game, level, seed });
  });
}

async function think() {
  setMode('think');
  const mySession = session;
  const { game } = session;
  const began = performance.now();
  const answer = await thought(game, session.against, (game.seed * 31 + game.shots * 977) % 2147483647);
  await new Promise((r) => setTimeout(r, Math.max(0, 500 - (performance.now() - began))));
  if (session !== mySession || mode !== 'think') return;
  const { shot, place, call } = answer;
  const to = Math.atan2(shot.dx, shot.dy);
  const at = game.balls[0] ?? place;
  if (place) game.balls[0] = { ...at };
  Object.assign(aim, { side: shot.side ?? 0, top: shot.top ?? 0, lift: 0 });
  // It looks along a line a little off, comes onto the one it wants, draws back and strikes.
  const near = Math.atan2(Math.sin(aim.angle - to), Math.cos(aim.angle - to));
  opponent = { t: 0, from: to + clamp(near, -0.5, 0.5) * (game.breaking ? 0.2 : 1), to, angle: to, pull: 0, power: Math.sqrt((shot.speed - SLOWEST) / (FASTEST - SLOWEST)), place, at, shot, call };
  if (call && targets(game).includes(8)) say(`The 8, ${pocketWords(call.pocket)}.`);
  wake();
}
const pocketWords = (k) => `${POCKETS[k].y > 0 ? 'far' : POCKETS[k].y < 0 ? 'near' : 'middle'} ${POCKETS[k].x > 0 ? 'right' : 'left'}`;

function act(dt) {
  const o = opponent;
  o.t += dt;
  const ease = (a, b) => { const k = clamp((o.t - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };
  const placing = o.place ? 0.5 : 0;
  if (o.place) {
    const k = ease(0, placing);
    const ball = { x: o.at.x + (o.place.x - o.at.x) * k, y: o.at.y + (o.place.y - o.at.y) * k };
    table()[0] = k === 1 ? o.place : ball;
    scene.ball(0, { ...table()[0], state: 0 });
  }
  const k = ease(placing, placing + 0.9);
  o.angle = o.from + (o.to - o.from) * k + Math.sin(o.t * 7) * 0.012 * (1 - k);
  // Two feathers of the cue, then the stroke.
  const s = o.t - placing - 0.8;
  o.pull = s < 0 ? 0 : s < 0.9 ? (0.5 - 0.5 * Math.cos((s / 0.45) * 2 * Math.PI)) * 0.25 : o.power * Math.sin(Math.min(1, (s - 0.9) / 0.45) * (Math.PI / 2));
  stale = true;
  if (s > 1.5) {
    opponent = null;
    shoot(o.shot, { call: o.call });
  }
}

// ---------- the end of a game ----------
/**
 * The last ball has dropped. The result comes in two steps, and no tap of the game before it can skip either: first the
 * words over the table, which take no taps at all, then the sheet, whose buttons start to answer a moment after it is up.
 */
function finish(verdict) {
  const { game, kind, tally: t, race } = session;
  const won = game.winner === 0;
  const alone = kind === 'clear', friend = session.against === FRIEND;
  const over = alone || race.won[game.winner] >= race.to;
  const good = alone || friend || won;
  setMode('over');
  const who = nameOf(game.winner);
  const title = alone ? 'Cleared!' : race.to === 1 || over ? (who === 'You' ? 'You win!' : `${who} wins`) : who === 'You' ? 'Your rack' : `${who}’s rack`;
  if (good) sound.win(); else sound.lose();
  const banner = $('#banner');
  const score = race.to > 1 && !alone ? `${nameOf(0)} ${race.won[0]}, ${nameOf(1)} ${race.won[1]}` : '';
  banner.dataset.tone = $('#end').dataset.tone = good ? 'won' : 'lost';
  banner.querySelector('b').textContent = title;
  banner.querySelector('span').textContent = score || verdict.feat || (alone ? `${game.shots} shots` : verdict.said);
  // The balls rain down for a win.
  banner.querySelector('div').replaceChildren(...(good ? Array.from({ length: 22 }, (_, i) => {
    const ball = disc((i % 15) + 1);
    ball.style.left = `${(i * 37) % 100}%`;
    ball.style.animationDelay = `${(i * 83) % 700}ms`;
    return ball;
  }) : []));
  banner.hidden = false;

  const clears = keeper.matches().filter((m) => m.game === 'clear' && m.rack !== session.counted).map((m) => m.shots);
  $('#end-title').textContent = title;
  $('#end-why').textContent = [verdict.feat, alone ? (clears.length && game.shots < Math.min(...clears) ? 'Your fewest yet.' : clears.length ? `Your fewest is ${Math.min(...clears, game.shots)}.` : 'Now do it in fewer.') : verdict.said, score && `${score}. First to ${race.to}.`].filter(Boolean).join(' ');
  const line = (name, a, b) => [h('dt', { textContent: name }), h('dd', { textContent: String(a) }), ...(alone ? [] : [h('dd', { textContent: String(b) })])];
  $('#end-facts').dataset.columns = alone ? '1' : '2';
  $('#end-facts').replaceChildren(
    ...(alone ? [] : [h('dt', { className: 'who', textContent: '' }), h('dd', { className: 'who', textContent: nameOf(0) }), h('dd', { className: 'who', textContent: nameOf(1) })]),
    ...line('Shots', alone ? game.shots : t.shots[0], t.shots[1]), ...line('Potted', t.potted[0], t.potted[1]), ...line('Best run', t.best[0], t.best[1]), ...line('Fouls', t.fouls[0], t.fouls[1]),
  );
  $('#end-again').textContent = over ? 'Play again' : 'Next rack';
  paintKept();
  $('#end-leave').textContent = 'Menu';
  later(2200, () => { if (mode === 'over') showEnd(); });
}
/** Keeps a finished rack in the record, as its last ball is struck. The match goes on from the next one, if it does. */
function keepResult({ game }) {
  const { kind, tally: t, against, race } = session;
  const alone = kind === 'clear';
  race.won[game.winner]++;
  session.counted = session.rack;
  if (against !== FRIEND)
    keeper.addMatch({
      rack: session.rack, game: kind, against: alone ? 'nobody' : FACES[against], won: game.winner === 0, shots: alone ? game.shots : t.shots[0], potted: t.potted[0],
      best: t.best[0], fouls: t.fouls[0], seconds: Math.round((Date.now() - t.began) / 1000),
    });
  if (alone || race.won[game.winner] >= race.to) keeper.dropGame(session.slot);
  else {
    session.rack = crypto.randomUUID();
    saveGame(newGame(kind, { seed: seedNow(), breaker: 1 - session.breaker, callAll: prefs.callAll && kind === 'eight' }), { tally: tallyOf(), breaker: 1 - session.breaker });
  }
}
function showEnd() {
  $('#banner').hidden = true;
  scene.set(session.game.balls);
  setMode('end');
  settle($('#end'));
}
/**
 * A sheet that has just come up takes no tap until none has come for a moment: a finger still busy with the table meant
 * those for the table.
 */
function settle(sheet) {
  sheet.inert = true;
  let calm = performance.now();
  const tapped = () => { calm = performance.now(); };
  addEventListener('pointerdown', tapped, true);
  const look = () => {
    if (!sheet.hidden && performance.now() - calm < 700) return void setTimeout(look, 60);
    removeEventListener('pointerdown', tapped, true);
    sheet.inert = false;
  };
  look();
}

// ---------- games ----------
const tallyOf = () => ({ shots: [0, 0], potted: [0, 0], best: [0, 0], fouls: [0, 0], run: 0, began: Date.now() });
let racks = 0;

const seedNow = () => (Date.now() + racks++ * 7919) % 2147483647;
function startGame(kind, against, breaker = 0, race = { to: kind === 'clear' ? 1 : prefs.race, won: [0, 0] }, slot = keeper.slot()) {
  session = { kind, against: kind === 'clear' ? -1 : against, game: newGame(kind, { seed: seedNow(), breaker, callAll: prefs.callAll && kind === 'eight' }), lesson: null, tally: tallyOf(), tries: 0, breaker, race, slot, rack: crypto.randomUUID() };
  begin();
  if (kind === 'clear') say('Break them open, then any ball, any order.', 'turn');
  else if (against !== FRIEND && breaker) say(`${nameOf(1)} breaks.`);
  else say(`${against === FRIEND ? `${nameOf(breaker)}, break` : 'Your break'}. Tap a ball or drag to aim. Pull the cue sideways, and let go.`, 'turn');
  handroll.count?.('played');
}
function begin() {
  leaps = false;
  decided = null;
  opponent = null;
  run = null;
  closeAll();
  scene.set(session.game.balls);
  paintPlates();
  nextTurn();
  stale = true;
}
function leave() {
  decided = null;
  opponent = null;
  run = null;
  session = null;
  sound.rolling(0);
  $('#banner').hidden = true;
  closeAll();
  scene.cue(null);
  scene.lines();
  scene.set(newGame('eight', { seed: 11 }).balls);
  setMode('menu');
  covered('menu');
  fitName();
  paintMenu();
}

// ---------- what is kept: see keep.js ----------
let player; // the id of who is signed in, null for the owner
const keeper = createKeeper({
  records: handroll.records,
  storage: { getItem: (k) => localStorage.getItem(k), setItem: (k, v) => localStorage.setItem(k, v) },
  async who() {
    const { me } = await (await fetch('/api/me')).json(); // with no signal, as the phone keeps it
    if (player !== undefined && player !== me.id) location.reload(); // somebody else has signed in: none of this is theirs
    player = me.id;
    return me.id ?? 'owner';
  },
  async server(path) {
    const res = await fetch(path, { cache: 'no-store', signal: AbortSignal.timeout(5000) }).catch(() => { throw new Error('There is no connection'); });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`Handroll answered ${res.status}`);
    return res.json();
  },
  changed: () => { if (mode === 'menu') paintMenu(); paintKept(); },
});
function saveGame(game = session.game, more = {}) {
  const { kind, against, tally, breaker, race, rack, slot } = session;
  keeper.saveGame(slot, { kind, against, breaker, tally, race, rack, ...more, game: { ...game, balls: game.balls.map((b) => b && { x: b.x, y: b.y }) } });
}
/** Says on the screens that a game is left from whether all of it has been saved. */
function paintKept() {
  const trouble = keeper.trouble();
  $('#end-saved').textContent = $('#unsaved-why').textContent = trouble;
  $('#unsaved').hidden = !trouble;
  $('#pause-note').textContent = !session || session.kind === 'lesson' ? '' : trouble || 'Leave any time. The game is kept, and a shot once struck counts.';
}
const titleOf = (state) => `${state.kind === 'clear' ? 'Clearing the table' : `${GAMES[state.kind]} against ${state.against === FRIEND ? 'a friend' : AGAINST[state.against]}`}${state.race.to > 1 ? `, ${state.race.won.join(' to ')}` : ''}`;
function resume({ slot, state }) {
  session = { ...state, slot, lesson: null, tries: 0 };
  begin();
  if (['aim', 'place'].includes(mode)) say(session.against === FRIEND ? `${nameOf(session.game.turn)}, your shot.` : 'Your shot.', 'turn');
}
function games() {
  const list = keeper.games();
  $('#games-list').replaceChildren(...list.map((kept) => h('li', {}, kept.state
    ? h('button', { type: 'button', onclick: () => resume(kept) }, h('b', { textContent: titleOf(kept.state) }), h('small', { textContent: `${kept.state.game.shots} ${kept.state.game.shots === 1 ? 'shot' : 'shots'} played, ${new Date(kept.at).toLocaleString([], { weekday: 'short', hour: 'numeric', minute: '2-digit' })}` }))
    : h('p', { textContent: 'This game was damaged and cannot be opened.' }),
  h('button', { type: 'button', className: 'drop', textContent: 'Drop', ariaLabel: `Drop ${kept.state ? titleOf(kept.state) : 'the damaged game'}`, onclick: (e) => {
    if (e.target.textContent === 'Drop') { e.target.textContent = 'Sure?'; return; }
    keeper.dropGame(kept.slot);
    if (keeper.games().length) games(); else back();
  } }))));
}

// ---------- the school ----------
function openLesson(lesson) {
  const again = session?.lesson === lesson;
  session = {
    kind: 'lesson', against: -1, lesson, tally: tallyOf(), tries: again ? session.tries : 0, how: again ? session.how : '',
    game: { kind: 'lesson', balls: layout(lesson), turn: 0, breaking: false, hand: false, mayPush: false, groups: [null, null], winner: null, choice: null, shots: 0 },
  };
  $('#card-name').textContent = lesson.name;
  // After two misses the reason comes with the task.
  $('#card-say').textContent = session.tries > 1 ? `${lesson.say} ${lesson.why}` : lesson.say;
  $('#card-note').hidden = true;
  begin();
}
function lessonDone(result) {
  const { lesson } = session;
  const { done, said } = check(lesson, result);
  if (session.showing) return later(900, () => { openLesson(lesson); say(`Now you: ${session.how}.`, 'turn'); });
  session.tries++;
  if (!done) {
    say(said, 'foul');
    const kept = { angle: aim.angle, side: aim.side, top: aim.top, lift: aim.lift };
    later(1100, () => {
      if (mode !== 'run') return;
      openLesson(lesson);
      Object.assign(aim, kept); // the next try starts from the last: change one thing and see
      paintSpin();
      say(`${said} Try again.`, 'foul');
      stale = true;
    });
    return;
  }
  sound.win();
  const first = !keeper.lessons().has(lesson.id);
  const { tries } = session;
  if (first) {
    keeper.addLesson({ id: lesson.id, tries });
  }
  session.game.balls = result.end;
  const next = nextLesson(lesson);
  setMode('over');
  $('#end-leave').textContent = 'School';
  $('#end-title').textContent = tries === 1 ? 'First try!' : 'Got it!';
  $('#end-why').textContent = lesson.why;
  $('#end-facts').replaceChildren();
  $('#end').dataset.tone = 'won';
  $('#end-again').textContent = next ? `Next: ${next.name}` : 'Back to school';
  paintKept();
  later(700, () => { if (mode === 'over') showEnd(); });
}
/** The next one not done yet, from here on and then from the beginning. */
function nextLesson(lesson) {
  const k = LESSONS.indexOf(lesson) + 1;
  return [...LESSONS.slice(k), ...LESSONS.slice(0, k)].find((l) => !keeper.lessons().has(l.id));
}
function showMe() {
  const { lesson } = session;
  openLesson(lesson);
  session.showing = true;
  const { show } = lesson;
  Object.assign(aim, { side: show.side ?? 0, top: show.top ?? 0, lift: show.lift ?? 0 });
  const to = Math.atan2(show.dx, show.dy);
  setMode('think');
  const degrees = Math.round((Math.asin(show.lift ?? 0) * 180) / Math.PI);
  const pull = Math.round(Math.sqrt((show.speed - SLOWEST) / (FASTEST - SLOWEST)) * 100);
  session.how = `pull ${pull}, ${word() === 'Middle' ? 'tip in the middle' : word().toLowerCase()}${degrees ? `, cue raised ${degrees}°` : ''}`;
  say(`${session.how[0].toUpperCase()}${session.how.slice(1)}. ${lesson.why}`, 'turn');
  lastPull = pull / 100; // marked on the cue, for the try that follows
  leaps = (show.lift ?? 0) > 0.42;
  const l = Math.hypot(show.dx, show.dy);
  opponent = { t: 0, from: to + 0.15, to, angle: to, pull: 0, power: pull / 100, shot: { ...show, dx: show.dx / l, dy: show.dy / l }, call: null };
}

const school = () => { paintSchool($('#shelves'), keeper.lessons(), openLesson); open('school'); };

// ---------- the plates ----------
function disc(ball, down) {
  const el = h('i', { className: `disc${ball > 8 ? ' stripe' : ''}${down ? ' down' : ''}` });
  el.style.setProperty('--ball', colourOf(ball));
  return el;
}
function paintPlates() {
  if (!session) return;
  const { game, kind } = session;
  // While the balls run, one that has gone down leaves its plate at once.
  const up = (n) => game.balls[n] && !run?.left[n];
  $('#hud').dataset.kind = kind;
  for (const player of [0, 1]) {
    const plate = $(`#plate${player}`);
    plate.classList.toggle('on', game.turn === player && game.winner === null);
    const who = plate.querySelector('.who'), rack = plate.querySelector('.rack');
    if (kind === 'lesson') {
      who.textContent = player ? 'School' : session.lesson.shelf === 'trick' ? 'Trick' : 'Lesson';
      rack.textContent = player ? `${keeper.lessons().size} of ${LESSONS.length} done` : `Try ${session.tries + 1}`;
      continue;
    }
    if (kind === 'clear' && player) {
      const clears = keeper.matches().filter((m) => m.game === 'clear').map((m) => m.shots);
      who.textContent = `${game.balls.filter((_, n) => n && up(n)).length} left`;
      rack.textContent = clears.length ? `Fewest ${Math.min(...clears)}` : ' ';
      continue;
    }
    who.textContent = kind === 'clear' ? 'Alone' : `${nameOf(player)}${session.race.to > 1 ? ` ${session.race.won[player]}` : ''}`;
    if (kind === 'clear') rack.textContent = `${game.shots} ${game.shots === 1 ? 'shot' : 'shots'}`;
    else if (kind === 'nine') {
      const [low] = targets(game);
      rack.replaceChildren(...(game.turn === player && low ? ['On the ', disc(low), ` ${low}`] : [game.fouls[player] ? `${game.fouls[player]} ${game.fouls[player] === 1 ? 'foul' : 'fouls'}` : ' ']));
    } else if (!game.groups[player]) rack.textContent = game.turn === player ? (game.breaking ? 'Break' : 'Open table') : ' ';
    else {
      const group = Array.from({ length: 15 }, (_, i) => i + 1).filter((n) => kindOf(n) === game.groups[player]);
      const left = group.filter(up);
      rack.replaceChildren(...(left.length ? group.map((n) => disc(n, !up(n))) : [disc(8), ' On the 8']));
      rack.setAttribute('aria-label', left.length ? `${game.groups[player]}s, ${left.length} left` : 'On the 8');
    }
  }
}

// ---------- the controls ----------
let gesture = null;
/** How much a finger's way counts: a slow one moves the aim by a hair, a quick one carries it across the table. */
const gain = (p) => clamp(0.22 + Math.hypot(p.vx, p.vy) * 1.5, 0.22, 1.25);
let from = { x: 0, y: 0 };
drag(canvas, {
  start(p) {
    gesture = { way: null, x: p.x, y: p.y };
    from = { x: p.x, y: p.y };
  },
  move(p) {
    if (!gesture || !session) return;
    const mx = p.x - from.x, my = p.y - from.y;
    from = { x: p.x, y: p.y };
    if (mode === 'place') return movePlace(mx, my);
    if (mode !== 'aim') return;
    if (!gesture.way) {
      if (Math.hypot(p.dx, p.dy) < 7) return;
      gesture.way = prefs.view === 'cue' && Math.abs(p.dy) > Math.abs(p.dx) * 1.6 ? 'tilt' : 'turn';
    }
    if (gesture.way === 'tilt') {
      tilt = clamp(tilt + my * 0.004, 0, 1);
      stale = true;
      return wake();
    }
    // Behind the cue the table goes with the finger, as a thing pushed does.
    if (prefs.view === 'cue') turnAim(-mx * 0.0042 * gain(p));
    else {
      // From above, the aim is a stick pinned at the cue ball: the finger pushes it round from wherever it is.
      const c = scene.toScreen(table()[0].x, table()[0].y);
      const rx = p.x - c.x, ry = p.y - c.y;
      const r = Math.max(110, Math.hypot(rx, ry));
      turnAim(((rx * my - ry * mx) / (Math.hypot(rx, ry) || 1) / r) * gain(p));
    }
  },
  end(p, cancelled) {
    const g = gesture;
    gesture = null;
    if (!g || cancelled || mode !== 'aim' || g.way || p.ms > 400) return;
    // A tap: aim at the ball there, or at the place.
    const at = scene.toTable(p.x, p.y);
    if (!at) return;
    let best = null;
    table().forEach((b, n) => {
      if (!b || !n) return;
      const s = scene.toScreen(b.x, b.y);
      const far = Math.hypot(s.x - p.x, s.y - p.y);
      // On the ball, or a hair off a small one. A tap beside it is a place to aim at, for a cut.
      const wide = Math.abs(scene.toScreen(b.x, b.y, 2 * R).y - scene.toScreen(b.x, b.y, 0).y) / 2;
      if (far < Math.max(13, wide) && (!best || far < best.far)) best = { far, b };
    });
    const to = best ? best.b : at;
    const c = table()[0];
    if (Math.hypot(to.x - c.x, to.y - c.y) < 2 * R) return;
    const angle = Math.atan2(to.x - c.x, to.y - c.y);
    turnAim(Math.atan2(Math.sin(angle - aim.angle), Math.cos(angle - aim.angle)));
  },
});

function movePlace(mx, my) {
  const { game } = session;
  const c = scene.toScreen(game.balls[0].x, game.balls[0].y);
  // Kept where the finger has carried it, so that it can slide round a ball instead of sticking to it.
  gesture.x = (gesture.sx ?? c.x) + mx;
  gesture.y = (gesture.sy ?? c.y) + my;
  gesture.sx = gesture.x;
  gesture.sy = gesture.y;
  const want = scene.toTable(gesture.sx, gesture.sy);
  if (!want) return;
  const limit = game.hand === 'head' ? HEAD - 0.001 : LIMIT_Y;
  want.x = clamp(want.x, -LIMIT_X, LIMIT_X);
  want.y = clamp(want.y, -LIMIT_Y, limit);
  for (let k = 0; k < 60; k++) {
    const a = k * 2.4, r = 0.008 * Math.sqrt(k) * (k ? 1.6 : 0);
    const x = clamp(want.x + r * Math.cos(a), -LIMIT_X, LIMIT_X), y = clamp(want.y + r * Math.sin(a), -LIMIT_Y, limit);
    if (!free(game.balls, x, y, 0)) continue;
    game.balls[0] = { x, y };
    scene.ball(0, { x, y, state: 0 });
    break;
  }
  stale = true;
  wake();
}
$('#placed').addEventListener('click', () => {
  say('');
  aim.angle = session.game.breaking ? frontOf(table()) : firstAim(table(), targets(session.game));
  setMode('aim');
});
$('#move').addEventListener('click', () => setMode('place'));

// The wheel turns the aim by hundredths of a degree.
let ticks = 0;
function wheel(mx) {
  if (mode !== 'aim') return;
  ticks += mx;
  $('#wheel .ticks').style.translate = `${((ticks % 12) + 12) % 12}px`;
  turnAim((prefs.view === 'cue' ? -mx : mx) * 0.00035);
}
drag($('#wheel'), { start(p) { from = { x: p.x, y: p.y }; }, move(p) { wheel(p.x - from.x); from = { x: p.x, y: p.y }; } });

// The cue: pulled back along the bar, it strikes when let go. Pushed home again, it does not.
const TRAVEL = () => Math.max(120, $('#cue').clientWidth - 90);
const LEAST = 0.035;
drag($('#cue'), {
  start() { if (mode === 'aim') aim.pulling = true; },
  move(p) {
    if (!aim.pulling || mode !== 'aim') return;
    aim.pull = clamp((prefs.hand === 'left' ? -p.dx : p.dx) / TRAVEL(), 0, 1);
    paintPull();
    stale = true;
    wake();
  },
  end(_, cancelled) {
    if (!aim.pulling) return;
    aim.pulling = false;
    if (mode === 'aim' && !cancelled && aim.pull > LEAST) strike();
    else { aim.pull = 0; stale = true; wake(); }
    paintPull();
  },
});
let lastPull = 0; // the strength of the last stroke, marked on the bar
function paintPull() {
  const p = mode === 'run' ? 0 : aim.pull;
  const el = $('#cue');
  $('#mark').hidden = !lastPull;
  el.style.setProperty('--last', String(lastPull));
  $('#mark').textContent = String(Math.round(lastPull * 100));
  if (p > LEAST && needsCall() && aim.call < 0) say('No pocket called: a safety', 'ask');
  el.style.setProperty('--pull', String(p));
  el.classList.toggle('pulled', p > LEAST);
  el.setAttribute('aria-valuenow', String(Math.round(p * 100)));
  $('#power').textContent = p > LEAST ? String(Math.round(p * 100)) : aim.pulling && p > 0 ? 'Let go to cancel' : 'Pull back';
}

const word = () => {
  const { side, top } = aim;
  const parts = [];
  if (top > 0.06) parts.push('follow'); else if (top < -0.06) parts.push('draw');
  if (side > 0.06) parts.push('right'); else if (side < -0.06) parts.push('left');
  if (!parts.length) return 'Middle';
  const much = Math.hypot(side, top) > 0.38 ? 'Full ' : Math.hypot(side, top) < 0.18 ? 'A touch of ' : '';
  const text = parts.join(' and ');
  return much + (much ? text : text[0].toUpperCase() + text.slice(1));
};
function paintSpin() {
  // The small ball shows the tip where it is; the pad is the middle of the ball seen close.
  for (const [el, k] of [[$('#dot'), 50], [$('#tip'), 80]]) {
    el.style.left = `${50 + aim.side * k}%`;
    el.style.top = `${50 - aim.top * k}%`;
  }
  $('#spin-word').textContent = word();
  $('#spin-open').setAttribute('aria-label', `Where the tip strikes: ${word().toLowerCase()}`);
  const degrees = Math.round((Math.asin(aim.lift) * 180) / Math.PI);
  $('#lift').value = String(degrees);
  $('#lift-text').textContent = `${degrees}°${degrees >= 25 && aim.top > -0.3 && Math.abs(aim.side) < 0.2 ? ' · jump' : degrees >= 12 && Math.abs(aim.side) >= 0.15 ? ' · swerve' : ''}`;
  $('#stage').classList.toggle('spun', aim.side !== 0 || aim.top !== 0 || aim.lift !== 0);
}
function setTip(side, top) {
  const l = Math.hypot(side, top);
  const k = l > 0.5 ? 0.5 / l : 1;
  aim.side = side * k;
  aim.top = top * k;
  paintSpin();
  stale = true;
  wake();
}
const pad = $('#pad');
const tipAt = (p) => {
  const r = pad.clientWidth / 2;
  const side = (0.625 * (p.x - r)) / r, top = (0.625 * (r - p.y)) / r;
  setTip(Math.abs(side) < 0.03 ? 0 : side, Math.abs(top) < 0.03 ? 0 : top);
};
drag(pad, { start: tipAt, move: tipAt });
/** The spin sheet comes up, and the table moves up with it, so that the lines are seen to bend as the tip moves. */
function showSpin(up) {
  $('#spin').hidden = !up;
  $('#stage').classList.toggle('spinning', up);
  stale = true;
  wake();
}
$('#spin-open').addEventListener('click', () => showSpin($('#spin').hidden));
$('#spin-close').addEventListener('click', () => showSpin(false));
$('#spin-reset').addEventListener('click', () => { aim.lift = 0; setTip(0, 0); });
$('#lift').addEventListener('input', (e) => { aim.lift = Math.sin((Number(e.target.value) * Math.PI) / 180); setTip(aim.side, aim.top); });

function toggleView() {
  if (mode !== 'aim') return;
  prefs.view = prefs.view === 'cue' ? 'top' : 'cue';
  keep();
  paintView();
  stale = true;
  wake();
}
function paintView() {
  $('#view').setAttribute('aria-label', prefs.view === 'cue' ? 'See the table from above' : 'Look along the cue');
  $('#view span').textContent = prefs.view === 'cue' ? 'Above' : 'Cue';
}
$('#view').addEventListener('click', toggleView);
$('#push').addEventListener('click', () => {
  aim.push = !aim.push;
  $('#push').setAttribute('aria-pressed', String(aim.push));
  say(aim.push ? 'Push out: roll the cue ball anywhere. The other chooses who plays on.' : '', 'turn');
  stale = true;
  wake();
});
$('#show').addEventListener('click', showMe);

addEventListener('keydown', (e) => {
  if (e.target.matches?.('input')) return;
  const own = e.target === canvas || e.target === document.body || e.target.id === 'cue' || e.target.id === 'wheel';
  if (e.code === 'Escape') {
    if (!$('#spin').hidden) showSpin(false);
    else if (top() === 'pause') unpause();
    else if (top()) back();
    else if (session && ['aim', 'place', 'think', 'run'].includes(mode)) pause();
    return;
  }
  if (!own || top()) return;
  const step = e.shiftKey ? 0.0006 : 0.012;
  if (e.target === pad) return;
  if (mode === 'place' && e.code.startsWith('Arrow')) {
    gesture = {};
    movePlace({ ArrowLeft: -6, ArrowRight: 6 }[e.code] ?? 0, { ArrowUp: -6, ArrowDown: 6 }[e.code] ?? 0);
    gesture = null;
  } else if (mode !== 'aim') return;
  else if (e.code === 'ArrowLeft') turnAim(-step);
  else if (e.code === 'ArrowRight') turnAim(step);
  else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
    aim.pull = clamp(aim.pull + (e.code === 'ArrowUp' ? 0.04 : -0.04), 0, 1);
    paintPull();
    stale = true;
    wake();
  } else if (e.code === 'Space') { if (aim.pull <= LEAST) aim.pull = 0.45; strike(); } else if (e.code === 'KeyV') toggleView();
  else return;
  e.preventDefault();
});
pad.addEventListener('keydown', (e) => {
  const by = { ArrowLeft: [-0.05, 0], ArrowRight: [0.05, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }[e.code];
  if (!by) return;
  setTip(aim.side + by[0], aim.top + by[1]);
  e.preventDefault();
});

// ---------- the screens over the table ----------
const COVERS = ['menu', 'games', 'school', 'record', 'settings', 'rules', 'pause'];
const stack = []; // the covers opened over one another
const top = () => stack.at(-1);
function covered(id) {
  for (const other of COVERS) $(`#${other}`).hidden = other !== id;
  $('#stage').classList.toggle('covered', !!id);
}
function closeAll() {
  stack.length = 0;
  covered(null);
}
function open(id) {
  stack.push(id);
  covered(id);
  $(`#${id}`).scrollTop = 0;
  $(`#${id} button`)?.focus({ preventScroll: true });
}
function back() {
  stack.pop();
  const under = top() ?? (session ? null : 'menu');
  covered(under);
  if (under === 'menu') paintMenu();
}
for (const b of document.querySelectorAll('.back')) b.addEventListener('click', back);

/** A cover over a game stops it. */
const paused = () => !!session && stack.length > 0;
const waiting = []; // what came due during a pause
/** Does something of this game's or lesson's after `ms`: not in a pause, but when it ends, and not at all once another is on. */
function later(ms, todo) {
  const mine = session;
  const go = () => { if (session === mine) todo(); };
  setTimeout(() => { if (paused()) waiting.push(go); else go(); }, ms);
}
function pause() {
  paintKept();
  sure = false;
  // With the last ball on its way the rack is won or lost already.
  $('#pause-again').hidden = decided !== null && decided.game.winner !== null;
  $('#pause-again').textContent = session.kind === 'lesson' ? 'Start over' : session.kind === 'clear' ? 'Rack again' : 'Give up the rack';
  sound.rolling(0);
  open('pause');
}
function unpause() {
  closeAll();
  for (const go of waiting.splice(0)) go();
  stale = true;
  wake();
}
$('#menu-open').addEventListener('click', pause);
$('#pause-on').addEventListener('click', unpause);
$('#pause-settings').addEventListener('click', () => { settings(); open('settings'); });
$('#pause-rules').addEventListener('click', () => open('rules'));
$('#pause-again').addEventListener('click', () => {
  const { lesson, kind, against, game, tally: t } = session;
  const fresh = lesson || kind === 'clear' || t.shots[0] + t.shots[1] === 0;
  if (!fresh && !sure) {
    sure = true;
    $('#pause-again').textContent = 'Really? It counts as lost';
    return;
  }
  if (decided && decided.game.winner !== null) return unpause();
  run = opponent = null;
  if (lesson) return openLesson(lesson);
  if (fresh) return startGame(kind, against, session.breaker, session.race, session.slot);
  // A rack given up is lost, or leaving it would undo a miss.
  const verdict = { game: { ...game, winner: against === FRIEND ? 1 - game.turn : 1, choice: null }, said: 'The rack was given up.', feat: '', potted: [] };
  decided = null;
  closeAll();
  keepResult(verdict);
  session.game = verdict.game;
  scene.set(game.balls);
  finish(verdict);
});
$('#pause-leave').addEventListener('click', () => { const lesson = session.kind === 'lesson'; leave(); if (lesson) school(); });

$('#open-school').addEventListener('click', school);
$('#open-record').addEventListener('click', () => { const matches = keeper.matches(); $('#unplayed').hidden = matches.length > 0; paintRecord($('#tally'), matches, keeper.lessons()); open('record'); });
$('#open-settings').addEventListener('click', () => { settings(); open('settings'); });
$('#open-rules').addEventListener('click', () => open('rules'));
$('#play').addEventListener('click', () => startGame(prefs.game, prefs.against));
$('#resume').addEventListener('click', () => {
  const kept = keeper.games().find((g) => g.state);
  if (kept) resume(kept);
});
$('#open-games').addEventListener('click', () => { games(); open('games'); });
$('#unsaved-again').addEventListener('click', () => keeper.retry());
$('#end-again').addEventListener('click', () => {
  if (session.kind !== 'lesson') {
    const { kind, against, breaker, race, slot } = session;
    const on = kind !== 'clear' && Math.max(...race.won) < race.to;
    return startGame(kind, against, kind === 'clear' ? 0 : 1 - breaker, on ? race : undefined, on ? slot : undefined);
  }
  const next = nextLesson(session.lesson);
  if (next) return openLesson(next);
  leave();
  school();
});
$('#end-leave').addEventListener('click', () => {
  const { lesson } = session;
  leave();
  if (lesson) school();
});
$('#end-replay').addEventListener('click', () => {
  scene.set(last.balls);
  setMode('over');
  start(last.result, () => { if (mode === 'over') showEnd(); }, { replay: true, pace: 0.5 });
  $('#skip').hidden = false;
  view();
  scene.move(Infinity);
});
$('#skip').addEventListener('click', () => { run = null; sound.rolling(0); showEnd(); });

let sure = false; // giving up a rack is asked for twice
function paintMenu() {
  $('#empty').hidden = !keeper.fresh();
  const kept = keeper.games();
  const first = kept.find((g) => g.state);
  $('#resume').hidden = !first;
  if (first) $('#resume').replaceChildren('Carry on', h('small', { textContent: titleOf(first.state) }));
  const more = kept.length - (first ? 1 : 0);
  $('#open-games').hidden = more === 0;
  $('#open-games').textContent = first ? `All ${kept.length} games under way` : 'Games under way';
  $('#play').classList.toggle('second', !!first);
  $('#play').textContent = first ? 'New game' : 'Play';
  choices($('#pick-game'), Object.entries(GAMES), prefs.game, (game) => { prefs.game = game; keep(); paintMenu(); });
  choices($('#pick-against'), AGAINST.map((name, i) => [i, name]), prefs.against, (i) => { prefs.against = i; keep(); paintMenu(); });
  $('#pick-against').hidden = prefs.game === 'clear';
  $('#about').textContent = prefs.game === 'clear' ? 'Alone. All fifteen, in the fewest shots you can.' : prefs.against === FRIEND ? 'Two of you, one phone. Pass it when the shot passes.' : LEVELS[prefs.against].about;
}
function settings() {
  paintSettings($('#options'), prefs, sound.on, (name, value) => {
    if (name === 'sound') sound.on = value; else prefs[name] = value;
    keep();
    paintHand();
    if (name !== 'names') settings();
    stale = true;
  });
}
const paintHand = () => { $('#stage').dataset.hand = prefs.hand; };

// ---------- start ----------
addEventListener('resize', resize);
handroll.on('change', () => keeper.load());
handroll.on('write-failed', (e) => keeper.refused(e));
handroll.on('auth-required', () => { $('#auth').hidden = false; });

function boot() {
  try {
    scene = createScene(THREE, canvas, { frame, onLost: () => loop.stop(), onRestored: () => { stale = true; wake(); } });
  } catch {
    $('#loading-text').textContent = 'This browser cannot draw in 3D (it has no WebGL 2), so there is no table to play on.';
    return;
  }
  paintHand();
  paintView();
  // For the end-to-end spec and for checks: what is on the table, and the camera that sees it.
  window.bluechalk = { scene, aim, prefs, get mode() { return mode; }, get session() { return session; }, get run() { return run; } };
  leave();
  resize();
  keeper.load();
  $('#loading').hidden = true;
}
boot();
