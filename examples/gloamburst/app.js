// Gloamburst on the screen: the thumb, the screens over the night, what is kept, and the clock that turns the rules in
// sim.js. What the night looks like is in scene.js, and what it sounds like in music.js.
import { handroll } from '/_handroll/client.js';
import { createLoop } from '/_handroll/lib/loop@1.0.1/index.js';
import { drag, keys } from '/_handroll/lib/pointer@1.1.0/index.js';
import { LANTERN_ART, PICTURES } from './art.js';
import { BLEND, CHARMS, CHARM_TOP, GREATS, KINDS, LABELS, LANTERNS, NIGHTS, PARTNER, TOOLS, TOOL_TOP } from './data.js';
import { ICONS, picture } from './icons.js';
import { createEar } from './music.js';
import { createScene } from './scene.js';
import { EXTRAS, choose, cost, earned, newRun, own, pack, reroll, step, summary, together, unpack } from './sim.js';

const $ = (id) => document.getElementById(id);
const el = (tag, words = '', cls = '') => Object.assign(document.createElement(tag), { textContent: words, className: cls });
const img = (svg, alt = '') => Object.assign(new Image(), { src: picture(svg), alt });
const canvas = $('game');
const number = new Intl.NumberFormat();
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
const say = (words) => ($('say').textContent = words);

// ---- who plays, and what this device keeps for them ----

/** Whose nights these are, as their part of a key: `owner`, a person's id, or `unknown` until Handroll has said once. */
let who = 'unknown';
const LAST = 'gloamburst.who';
/** A key of this person's own: two people may use one phone, and one's nights and lanterns are not the other's. */
const mine = (key) => `gloamburst.${who}.${key}`;
const { me: signedIn } = handroll;
/** Who is signed in here, as Handroll says; null when it cannot be asked. */
const asked = () => signedIn().then(({ me }) => me.id ?? 'owner', () => null);
const identity = asked();
const load = (key, otherwise) => {
  try {
    return JSON.parse(localStorage.getItem(mine(key))) ?? otherwise;
  } catch {
    return otherwise;
  }
};
const keep = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(mine(key));
    else localStorage.setItem(mine(key), typeof value === 'string' ? value : JSON.stringify(value));
  } catch {
    // No room, or not allowed: the game goes on, and is not there next time.
  }
};
const keptRun = () => {
  try {
    return localStorage.getItem(mine('run'));
  } catch {
    return null;
  }
};
const still = matchMedia('(prefers-reduced-motion: reduce)');
const set = { buzz: true, calm: still.matches, soft: false, lantern: 'tin', night: 0, met: [] };
const change = (more) => keep('set', Object.assign(set, more));

const ear = createEar();
const buzz = (pattern) => {
  if (set.buzz && navigator.vibrate && navigator.userActivation?.hasBeenActive) navigator.vibrate(pattern);
};

// ---- the run ----

/** The run being played, and behind the menu another that nobody plays. */
let run = null;
let show = night();
/** @type {'home' | 'play' | 'pick' | 'paused' | 'ending' | 'end'} */
let state = 'home';
/** How fast the night goes, up to 1: it comes up to speed after a choice, and slows for the great moments. */
let pace = 1;
let owed = 0;
let ended = 0;

function night() {
  const s = newRun({ lantern: 'moon', seed: 20 });
  Object.assign(s, { safe: true, time: 300, next: 99, tools: [{ id: 'carp', level: 4 }, { id: 'rockets', level: 2 }, { id: 'beam', level: 3 }] });
  return s;
}

// ---- the thumb ----

/** The thumb's circle: full speed from this many pixels on, and past its edge it comes along, so that a turn answers at once. */
const FULL = 13;
const EDGE = 40;
const thumb = { x: 0, y: 0, ox: 0, oy: 0, down: false };
const stick = $('stick');
drag(canvas, {
  start(p) {
    if (state !== 'play') return;
    Object.assign(thumb, { x: 0, y: 0, ox: p.x, oy: p.y, down: true });
    stick.hidden = false;
    place();
    if ($('hint').dataset.first) hint('');
  },
  move(p) {
    if (!thumb.down) return;
    const [dx, dy] = [p.x - thumb.ox, p.y - thumb.oy];
    const far = Math.hypot(dx, dy);
    if (far > EDGE) {
      thumb.ox += (dx / far) * (far - EDGE);
      thumb.oy += (dy / far) * (far - EDGE);
    }
    const push = far < 3 ? 0 : Math.min(1, far / FULL);
    thumb.x = far ? (dx / far) * push : 0;
    thumb.y = far ? (dy / far) * push : 0;
    place();
  },
  end: lift,
});
function lift() {
  Object.assign(thumb, { x: 0, y: 0, down: false });
  stick.hidden = true;
}
function place() {
  stick.style.transform = `translate(${thumb.ox}px, ${thumb.oy}px)`;
  stick.firstElementChild.style.transform = `translate(${thumb.x * 26}px, ${thumb.y * 26}px)`;
}
const pressed = keys();
function pointed() {
  if (thumb.down) return [thumb.x, thumb.y];
  const on = (...codes) => (codes.some(pressed.held) ? 1 : 0);
  const [x, y] = [on('ArrowRight', 'KeyD') - on('ArrowLeft', 'KeyA'), on('ArrowDown', 'KeyS') - on('ArrowUp', 'KeyW')];
  const long = Math.hypot(x, y) || 1;
  return [x / long, y / long];
}

// ---- the clock ----

let scene;
let slow = { frames: 0, ms: 0 };
const loop = createLoop(tick, frame, { hz: 60, onHide: hidden });

function tick() {
  if (state === 'home') {
    const s = show;
    if (s.choice) choose(s, 0);
    if (s.level > 12) Object.assign(show = night(), {});
    return step(show, Math.cos(s.time * 0.35) * 0.45, Math.sin(s.time * 0.35) * 0.45);
  }
  if (state !== 'play' && state !== 'ending') return;
  pace = Math.min(1, pace + 1 / 60);
  owed += pace;
  if (owed < 1) return;
  owed -= 1;
  step(run, ...pointed());
  if (run.choice) offer();
  if (run.over && state === 'play') {
    state = 'ending';
    ended = performance.now();
    $('hud').hidden = true;
    $('low').hidden = true;
    settle();
  }
}

let before = 0;
function frame(alpha) {
  const now = performance.now();
  const dt = Math.max(0, Math.min(0.1, (now - before) / 1000));
  before = now;
  const s = state === 'home' ? show : run;
  const moving = state === 'home' || ((state === 'play' || state === 'ending') && !s.over);
  if (s.events.length) {
    scene.see(s.events, set.calm, s.c.n, s.p.x, s.p.y);
    if (state !== 'home') told(s);
    s.events.length = 0;
  }
  scene.draw(s, moving ? alpha : 1, state === 'pick' || state === 'paused' ? 0 : dt, set.calm);
  tune(s);
  if (state === 'play') {
    gauges(s);
    ease(now - (slow.at ?? now));
    slow.at = now;
  } else slow.at = undefined;
  if (state === 'ending' && now - ended > (run.over === 'dawn' ? 1200 : 1900)) finish();
}
/** On a phone that cannot keep up, fewer pixels rather than fewer frames. */
function ease(ms) {
  if (ms > 90) return;
  slow.frames++;
  slow.ms += ms;
  if (slow.frames < 100) return;
  if (slow.ms / slow.frames > 21 && scene.scale > 1) scene.resize(Math.max(1, scene.scale - 0.25));
  slow = { frames: 0, ms: 0 };
}
function tune(s) {
  if (state === 'home' || state === 'end') ear.mood('home', 0.3);
  else if (s.dawn) ear.mood('dawn', 0.6);
  else if (s.great) ear.mood('great', 1);
  else if (s.calm > 0) ear.mood('home', 0.12);
  else ear.mood(s.time < 210 ? 'dusk' : s.time < 435 ? 'midnight' : 'small', Math.min(1, 0.16 + Math.sqrt(s.c.n / 900) * 0.72 + s.time / 4000));
  ear.tick(state === 'pick' || state === 'paused' || state === 'home' || state === 'end');
}

/** What the run told, for the ear, the hand and the words on the screen. */
function told(s) {
  ear.hear(s.events);
  for (const { type, how } of s.events) {
    if (type === 'hurt') {
      buzz(s.over ? [60, 60, 160] : 35);
      const wound = $('wound');
      wound.getAnimations().forEach((a) => a.cancel());
      wound.animate([{ opacity: set.calm ? 0.35 : 0.8 }, { opacity: 0 }], { duration: 420, easing: 'ease-out' });
    }
    if (type === 'drip' && !set.met.includes(FINDS[how][0])) meet(how);
    if (type === 'arrive') {
      const { name, id } = KINDS[how];
      hint(TELLS[id][0], 4200);
      say(`${name} is here. ${TELLS[id][0]}`);
      buzz([40, 60, 40, 60, 90]);
    }
    if (type === 'turn' && how && !opened.has(s.great.id)) {
      opened.add(s.great.id);
      hint(TELLS[s.great.id][1], 3000);
    }
    if (type === 'found') hint('The dark finds who stands still. Move!', 2000);
    if (type === 'stare') hint('Get behind a stone!', 2200);
    if (type === 'fallen') {
      pace = set.calm ? 1 : 0.25;
      hint(how < 2 ? 'It is down. Breathe.' : '', 4000);
    }
    if (type === 'dawn') {
      hint('Dawn.', 5000);
      // Won from here on, even if the phone goes out before the light comes.
      keepRun();
    }
    if (type === 'crown') hint('One with a crown. It carries a gift.', 2600);
    if (type === 'blend') {
      hint(`${TOOLS[s.blends.at(-1)].blend[0]}!`, 3000);
      $('hint').classList.add('loud');
      pace = set.calm ? 1 : 0.2;
      buzz([30, 40, 30, 40, 120]);
    }
  }
}
const TELLS = {
  velvet: ['Step out of the striped path', 'It is resting. Get close!'],
  warden: ['Leave its shadow, then walk through the gap', 'It has tipped over. Get close!'],
  dark: ['Hide from its eye behind the stones', 'The eye is open. Get close!'],
};
/** What lies in the grass, by its sort: its picture, what to call it, and what it is for. */
const FINDS = [
  ['spark', 'Sparks', 'Gather sparks to gain levels. Blue ones hold more.'],
  ['oil', 'Oil', 'Oil mends your light, and your light is your life.'],
  ['gift', 'Gift', 'A gift! Its cards are worth up to two levels.'],
  ['chime', 'Chime', 'A chime calls every spark to you.'],
];
/** Names a thing the first time it lies there, unless there is something more pressing to say. */
function meet(sort) {
  if ($('hint').textContent && sort < 2) return;
  hint(FINDS[sort][2], 3400);
  change({ met: [...set.met, FINDS[sort][0]] });
}
const opened = new Set();
let hintUntil = 0;
function hint(words, ms = 1e9) {
  const at = $('hint');
  at.textContent = words;
  delete at.dataset.first;
  at.classList.remove('loud');
  hintUntil = performance.now() + ms;
}

// ---- the gauges ----

const shown = {};
/** Touches the page only when what it shows has changed. */
const once = (key, value, write) => {
  if (shown[key] === value) return;
  shown[key] = value;
  write(value);
};
const NIGHT_LONG = GREATS.at(-1).at + 60;
for (const { at } of GREATS) {
  const notch = el('b');
  notch.style.left = `${(at / NIGHT_LONG) * 100}%`;
  $('moon').before(notch);
}
function gauges(s) {
  once('xp', Math.round((s.spark / cost(s.level)) * 100) / 100, (v) => ($('xp').firstElementChild.style.transform = `scaleX(${Math.min(1, v)})`));
  once('time', Math.floor(s.time), (v) => ($('time').lastElementChild.textContent = clock(v)));
  once('low', s.p.hp < s.p.max * 0.3 && !s.dawn, (v) => {
    $('low').hidden = !v;
    $('low').classList.toggle('beat', !set.calm);
    if (v) {
      ear.sound.play('low');
      hint('Your light is your life, and it is low. Find oil.', 3000);
    }
  });
  once('level', s.level, (v) => ($('level').lastElementChild.textContent = v));
  once('moon', Math.round(Math.min(1, s.time / NIGHT_LONG) * 400) / 4, (v) => ($('moon').style.left = `${v}%`));
  once('greats', s.greats, (v) => $('sky').querySelectorAll('b').forEach((notch, i) => notch.classList.toggle('past', i < v)));
  const great = s.great && !s.great.fallen ? s.great : null;
  once('great', great?.id ?? '', (id) => {
    $('great').hidden = !id;
    if (id) $('great-name').textContent = KINDS.find((kind) => kind.id === id).name;
  });
  if (great) {
    once('open', great.open > 1, (v) => $('great').classList.toggle('open', v));
    const at = s.c.kind.findIndex((kind, i) => i < s.c.n && KINDS[kind].move === 'great');
    if (at >= 0) once('great-hp', Math.round((s.c.hp[at] / s.c.max[at]) * 200) / 200, (v) => ($('great').querySelector('i').style.transform = `scaleX(${v})`));
  }
  if ($('hint').textContent && performance.now() > hintUntil) hint('');
}

// ---- the screens ----

const SCREENS = ['home', 'pick', 'paused', 'end'];
/**
 * Shows one screen, or none. It takes no tap until none has come for `rest` milliseconds: those were meant for the game, and
 * whoever goes on tapping has not seen it yet.
 */
let ready = 0;
/** Starts the wait of the screen that has just come up, again for each tap. */
let wait = () => {};
addEventListener('pointerdown', () => wait(), true);
function screen(id, rest = 0) {
  for (const name of SCREENS) $(name).hidden = name !== id;
  $('hud').hidden = id === 'home' || id === 'end' || state === 'ending';
  if ($('hud').hidden) $('low').hidden = true;
  lift();
  clearTimeout(ready);
  wait = () => {};
  if (!id) return;
  const at = $(id);
  at.scrollTop = 0;
  at.classList.add('new');
  at.inert = true;
  wait = () => {
    clearTimeout(ready);
    ready = setTimeout(() => {
      wait = () => {};
      at.classList.remove('new');
      at.inert = false;
      if (!matchMedia('(pointer: coarse)').matches) at.querySelector('.card, .big')?.focus({ focusVisible: false, preventScroll: true });
    }, rest);
  };
  wait();
}

function pips(from, level, top) {
  const at = el('span', '', 'pips');
  at.append(...Array.from({ length: top }, (_, i) => el('i', '', i < from ? 'on' : i < level ? 'next' : '')));
  return at;
}
/** The line on what a card blends with; with what you hold, it says how. */
const pairs = (name, held, made) => (made ? `Part of your ${made}` : held ? `Blends with your ${name} at tool level 5` : `Pairs with ${name}`);
const percent = (v) => `${Math.round(v * 100)}%`;
/** What a card says: its name, what it does or how it gets better, and what it pairs with. */
function words(card, s) {
  if (card.sort === 'extra') return { ...EXTRAS[card.id], pair: '' };
  if (card.sort === 'blend') {
    const { blend, name, with: charm } = TOOLS[card.id];
    return { name: blend[0], line: blend[1], pair: `${name} + ${CHARMS[charm].name}` };
  }
  if (card.sort === 'charm') {
    const { name, line, v } = CHARMS[card.id];
    const now = `${card.from ? `${percent(v[card.from - 1])}\u00a0→\u00a0` : ''}${percent(v[card.level - 1])}`;
    const partner = PARTNER[card.id];
    const has = s.tools.some((tool) => tool.id === partner);
    return { name, line: line.replaceAll('{}', now), pair: pairs(TOOLS[partner].name, has, s.blends.includes(partner) && TOOLS[partner].blend[0]) };
  }
  const { name, line, stats, with: charm } = TOOLS[card.id];
  const pair = pairs(CHARMS[charm].name, s.charms[charm]);
  if (!card.from) return { name, line, pair };
  // What is counted is shown as it is, and what is measured by how much better it gets.
  const better = Object.entries(stats).flatMap(([key, v]) => {
    const [was, is] = [v[card.from - 1], v[card.level - 1]];
    if (was === is) return [];
    const much = key === 'every' || key === 'steps' ? was / is - 1 : is / was - 1;
    return [(['power', 'count', 'jumps'].includes(key) ? `${LABELS[key]} ${was} → ${is}` : `${LABELS[key]} +${percent(much)}`).replaceAll(' ', '\u00a0')];
  });
  return { name, line: better.join(', '), pair };
}
const face = (card) => ICONS[card.id];

function offer() {
  state = 'pick';
  deal();
  screen('pick', 420);
  keepRun();
}
function deal() {
  const s = run;
  const { why, cards } = s.choice;
  $('pick-title').textContent = why === 'start' ? 'Pick your first tool' : why === 'gift' ? 'A gift! Up to two levels' : s.owed > 1 ? `Level up: ${s.owed} to choose` : `Level ${s.level}`;
  $('cards').replaceChildren(
    ...cards.map((card, k) => {
      const { name, line, pair } = words(card, s);
      const button = el('button', '', `card ${card.sort}`);
      button.type = 'button';
      const head = el('span', '', 'name');
      head.append(name, card.sort === 'blend' ? el('span', 'Blend', 'tag') : card.sort === 'extra' ? '' : !card.from ? el('span', card.sort === 'charm' ? 'New charm' : 'New tool', 'tag') : pips(card.from, card.level, card.sort === 'tool' ? TOOL_TOP : CHARM_TOP));
      if (card.from && card.sort !== 'blend') head.append(el('span', `, to level ${card.level}`, 'unseen'));
      button.append(img(face(card)), head, el('span', line, 'line'));
      if (pair) button.append(el('span', pair, 'pair'));
      button.addEventListener('click', () => take(k));
      return button;
    }),
  );
  const holds = [...s.tools.map((t) => [ICONS[t.id], TOOLS[t.id].name]), ...Object.keys(s.charms).map((id) => [ICONS[id], CHARMS[id].name])];
  $('held').replaceChildren(...holds.map(([svg]) => img(svg)));
  $('held').setAttribute('aria-label', holds.length ? `You hold ${holds.map(([, name]) => name).join(', ')}` : 'You hold nothing yet');
  $('reroll').textContent = `Other cards (${s.rerolls})`;
  $('reroll').disabled = !s.rerolls || cards.every((card) => card.sort === 'extra');
  say(`${$('pick-title').textContent}. ${cards.length} cards.`);
}
function take(k) {
  if (state !== 'pick' || $('pick').inert || !choose(run, k)) return;
  ear.sound.play('tap');
  if (run.choice) return offer();
  state = 'play';
  pace = 0.15;
  screen(null);
}
$('reroll').addEventListener('click', () => {
  if (!reroll(run)) return;
  ear.sound.play('tap');
  deal();
  keepRun();
});

function begin(s) {
  run = s;
  opened.clear();
  for (const key in shown) delete shown[key];
  scene.forget();
  hint('');
  if (s.time < 1) {
    hint('Put your thumb down anywhere, and move');
    $('hint').dataset.first = '1';
  }
  owed = 0;
  pace = 0.15;
  state = 'play';
  screen(null);
  gauges(run);
  if (run.choice) offer();
}
const fresh = () => begin(newRun({ ...chosen(), soft: set.soft, seed: crypto.getRandomValues(new Uint32Array(1))[0] }));
$('begin').addEventListener('click', () => {
  if (!sure($('begin'))) return;
  fresh();
});
$('again').addEventListener('click', fresh);
$('go-on').addEventListener('click', () => {
  const s = unpack(keptRun());
  if (!s) return home();
  begin(s);
  if (state === 'play') pause();
});

function keepRun() {
  if (run && !run.over) keep('run', pack(run));
}
function hidden() {
  if (state === 'play') pause();
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) {
    before = performance.now();
    loop.start();
  }
});
addEventListener('pagehide', () => state !== 'home' && state !== 'end' && keepRun());

function pause() {
  state = 'paused';
  keepRun();
  const s = run;
  $('paused-line').textContent = `${NIGHTS[s.night].name}, ${clock(s.time)} gone. ${number.format(s.felled)} felled.`;
  $('paused-held').replaceChildren(
    ...s.tools.map((tool, i) => {
      const li = el('li');
      li.append(img(ICONS[tool.id]), el('span', tool.level === BLEND ? TOOLS[tool.id].blend[0] : TOOLS[tool.id].name), el('small', `${tool.level === BLEND ? 'Blend' : `Level ${tool.level}`}, ${percent(s.dealt[i] / (s.dealt.reduce((a, b) => a + b, 0) || 1))} of damage`));
      return li;
    }),
    ...Object.entries(s.charms).map(([id, level]) => {
      const li = el('li', '', 'charm');
      li.append(img(ICONS[id]), el('span', CHARMS[id].name), el('small', `Level ${level}`));
      return li;
    }),
  );
  screen('paused', 250);
}
$('pause').addEventListener('click', () => state === 'play' && pause());
$('resume').addEventListener('click', () => {
  state = 'play';
  pace = 0.15;
  screen(null);
});
/** Asks once more on the button itself, for what cannot be undone. */
function sure(button) {
  const kept = button.dataset.sure;
  if (button.id === 'begin' && $('go-on').hidden) return true;
  if (kept) {
    button.textContent = kept;
    delete button.dataset.sure;
    return true;
  }
  button.dataset.sure = button.textContent;
  button.textContent = button.id === 'begin' ? 'Leave that night? Tap again' : 'Tap again to end it';
  setTimeout(() => {
    if (!button.dataset.sure) return;
    button.textContent = button.dataset.sure;
    delete button.dataset.sure;
  }, 3000);
  return false;
}
$('give-up').addEventListener('click', () => {
  if (!sure($('give-up'))) return;
  // The last great creature has fallen: this night is won, whoever cannot wait for the light.
  run.over = run.dawn ? 'dawn' : 'out';
  settle();
  finish();
});
addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  if (e.code === 'Escape' || e.code === 'KeyP') {
    if (state === 'play') pause();
    else if (state === 'paused' && !$('paused').inert) $('resume').click();
  }
  if (state === 'pick' && !$('pick').inert && /^[123]$/.test(e.key)) take(Number(e.key) - 1);
});

// ---- the end of a night ----

/** Nights this phone holds until Handroll has them, the newest last. `refused` ones wait for the player to try again. */
let unsent = [];
/** Those on their way, by their seed. */
const sending = new Set();
let signedOut = false;
/** The night that has just ended, with what was lit and the longest before it. */
let ending = null;

/** Keeps a night's result, the moment it ends: on this phone first, so that nothing that happens next can lose it. */
function settle() {
  const done = summary(run);
  ending = { done, had: has(), best: Math.max(0, ...nights.filter((n) => n.night === done.night).map((n) => n.seconds)) };
  hold(done);
  keep('run', null);
  nights.push(done);
  keep('earned', has());
  void send(done);
}
function hold(night, refused = false) {
  unsent = [...unsent.filter(({ night: { seed } }) => seed !== night.seed), { night, refused }];
  keep('unsent', unsent);
}
async function send(night) {
  // Sent under the name of whoever is signed in: so not before that is known to be who played it.
  if (sending.has(night.seed) || !known) return;
  sending.add(night.seed);
  try {
    const { queued } = await handroll.records.create('run', night);
    unsent = unsent.filter(({ night: { seed } }) => seed !== night.seed);
    keep('unsent', unsent);
    notices(queued ? 'This night is kept on this phone, and sent when you are online.' : '');
  } catch (error) {
    // Out of reach or signed out, it is sent the next time the app opens. Refused, the player says when.
    hold(night, error.status >= 400 && ![401, 408, 429].includes(error.status) && error.status < 500);
    notices();
  }
  sending.delete(night.seed);
}
/** Says what is not saved yet, on the first screen and under a night's result, with what to do about it. */
function notices(calm = '') {
  const refused = unsent.filter((it) => it.refused);
  const say = (words, act) => [el('span', words), ...(act ? [act] : [])];
  let parts = calm ? say(calm) : [];
  if (refused.length || (unsent.length && !signedOut && unsent.some(({ night }) => !sending.has(night.seed)))) {
    const again = el('button', 'Try again');
    again.type = 'button';
    parts = say(unsent.length === 1 ? 'One night is not saved yet. It is kept on this phone.' : `${unsent.length} nights are not saved yet. They are kept on this phone.`, again);
  }
  if (signedOut) parts = say('This phone is signed out. Your nights wait on it until you sign in.', Object.assign(el('a', 'Sign in'), { href: '/install' }));
  $('saved').replaceChildren(...parts);
  $('waiting').replaceChildren(...parts.map((part) => part.cloneNode(true)));
}
for (const id of ['saved', 'waiting'])
  $(id).addEventListener('click', (e) => {
    if (!e.target.closest('button')) return;
    for (const { night } of unsent) void send(night);
  });

/** Shows the night that has ended. */
function finish() {
  state = 'end';
  const s = run;
  const { done, had, best } = ending;
  const lights = has();
  $('end-title').textContent = done.dawn ? 'You brought the light to dawn' : 'The light went out';
  $('end-line').textContent = done.dawn
    ? `${NIGHTS[done.night].name}, with the ${LANTERNS[done.lantern].name}.`
    : done.seconds > best && best
      ? `Your longest yet. ${left(s)}`
      : left(s);
  const tally = [['Time', clock(done.seconds)], ['Felled', number.format(done.felled)], ['Level', done.level]];
  $('end-tally').replaceChildren(
    ...tally.map(([name, value]) => {
      const div = el('div');
      div.append(el('dt', name), el('dd', value));
      return div;
    }),
  );
  const all = s.dealt.reduce((a, b) => a + b, 0) || 1;
  const did = s.tools.map((tool, i) => [ICONS[tool.id], tool.level === BLEND ? TOOLS[tool.id].blend[0] : TOOLS[tool.id].name, s.dealt[i]]).concat([[LANTERN_ART[s.lantern], 'Your light and charms', s.dealt[5] + s.dealt[6]]]).sort((a, b) => b[2] - a[2]);
  $('end-tools').replaceChildren(
    ...did.map(([svg, name, dealt]) => {
      const li = el('li');
      li.append(img(svg), el('span', name), el('small', `${percent(dealt / all)} of damage`));
      return li;
    }),
  );
  const list = new Intl.ListFormat('en');
  const lamps = lights.lanterns.filter((id) => !had.lanterns.includes(id)).map((id) => LANTERNS[id].name);
  const pairs = lights.blends.filter((id) => !had.blends.includes(id)).map((id) => TOOLS[id].blend[0]);
  const lit = [
    ...(lamps.length ? [`You lit the ${list.format(lamps)}`] : []),
    ...(pairs.length ? [`New in the night book: ${list.format(pairs)}`] : []),
    ...(lights.nights > had.nights ? [`${NIGHTS[lights.nights].name} is open`] : []),
  ];
  $('end-lit').replaceChildren(
    ...lit.map((line) => {
      const p = el('p');
      p.append(img(LANTERN_ART[lights.lanterns.at(-1)]), el('span', line));
      return p;
    }),
  );
  screen('end', 1000);
  say(`${$('end-title').textContent}. ${clock(done.seconds)}, ${done.felled} felled, level ${done.level}. ${lit.join('. ')}`);
}
/** How near the dawn was. */
function left(s) {
  const next = GREATS[s.greats];
  const name = KINDS.find((kind) => kind.id === next.kind).name;
  if (s.great) return `${name} was the last thing you saw.`;
  const met = s.by ? `It was ${/^[AEIOU]/.test(s.by) ? 'an' : 'a'} ${s.by}. ` : '';
  return `${met}${name} was ${clock(Math.max(1, next.at - s.time))} away.`;
}
$('end-home').addEventListener('click', home);

// ---- home ----

/** This person's finished nights, from the records. Others' are never counted: a best or a lantern is one's own. */
let nights = [];
/** Whether Handroll has said, since the page opened, that `who` is who plays. */
let known = false;
/** Takes up what this device keeps for `id`. */
function adopt(id) {
  who = id;
  Object.assign(set, load('set', {}));
  unsent = load('unsent', []);
  nights = unsent.map(({ night }) => night);
  for (const paint of switches) paint();
}
/** Asks who plays. False when it cannot be known, or is another than was thought: the page then opens again as theirs. */
async function whoPlays() {
  const id = await asked();
  if (!id) return false;
  const other = id !== who;
  if (other && state !== 'home') return false;
  try {
    localStorage.setItem(LAST, id);
    // What was played before anybody was known here is this first person's.
    if (other && who === 'unknown')
      for (const key of ['set', 'run', 'unsent', 'earned']) {
        const kept = localStorage.getItem(mine(key));
        if (kept) localStorage.setItem(`gloamburst.${id}.${key}`, kept);
        localStorage.removeItem(mine(key));
      }
  } catch {
    // Nothing is kept here: there is nothing to hand over.
  }
  if (other) location.reload();
  known = !other;
  return known;
}
async function loadNights() {
  try {
    if (!(await whoPlays())) return;
    const all = [];
    let cursor;
    do {
      const page = await handroll.records.list({ kind: 'run', cursor, limit: 200 });
      all.push(...own(page.records, who === 'owner' ? null : who));
      cursor = page.cursor;
    } while (cursor);
    signedOut = false;
    // What Handroll has is no longer this phone's to hold; the rest is a night all the same, and goes on its way.
    unsent = unsent.filter(({ night }) => !all.some(({ seed }) => seed === night.seed));
    keep('unsent', unsent);
    nights = [...all, ...unsent.map(({ night }) => night)];
    for (const { night, refused } of unsent) if (!refused) void send(night);
    keep('earned', has());
    notices();
    if (state === 'home') renderHome();
  } catch {
    // A first open with no connection: what this device knows is shown.
  }
}
/** What is lit: by the nights read, and by what this phone has seen, since offline a read can lack some. */
const has = () => together(earned(nights), load('earned', null));

/** The lantern and the night chosen last, where they are lit and open: until the records have come, that may not be known. */
function chosen() {
  const { lanterns, nights: open } = has();
  return { lantern: lanterns.includes(set.lantern) ? set.lantern : 'tin', night: Math.min(set.night, open) };
}

function home() {
  state = 'home';
  run = null;
  scene.forget();
  renderHome();
  screen('home', 300);
}
function renderHome() {
  const { lanterns, nights: open } = has();
  const { lantern: held, night: tonight } = chosen();
  $('lanterns').replaceChildren(
    ...Object.entries(LANTERNS).map(([id, lantern]) => {
      const button = el('button', '', lanterns.includes(id) ? '' : 'dark');
      button.type = 'button';
      button.append(img(LANTERN_ART[id]));
      button.setAttribute('aria-label', lanterns.includes(id) ? lantern.name : `${lantern.name}, not lit yet. In one night, ${lantern.deed}`);
      button.setAttribute('aria-pressed', String(id === held));
      button.addEventListener('click', () => {
        ear.sound.play('tap');
        if (!lanterns.includes(id)) return about(id, false);
        change({ lantern: id });
        renderHome();
      });
      return button;
    }),
  );
  about(held, true);
  // Who has no night behind them is told what this is; anyone else, what there is to beat.
  const [best] = nights.filter((n) => n.night === tonight).sort((a, b) => b.dawn - a.dawn || (a.dawn ? a.seconds - b.seconds : b.seconds - a.seconds));
  $('empty').hidden = !!best;
  $('best').hidden = !best;
  if (best) $('best').textContent = best.dawn ? `Dawn in ${clock(best.seconds)}, your quickest` : `Your longest night: ${clock(best.seconds)}`;
  $('nights').hidden = open < 1;
  $('night-name').textContent = NIGHTS[tonight].name;
  $('night-line').textContent = NIGHTS[tonight].line;
  $('easier').disabled = tonight < 1;
  $('harder').disabled = tonight >= open;
  const kept = unpack(keptRun());
  $('go-on').hidden = !kept;
  if (kept) $('go-on').textContent = `Go on from ${clock(kept.time)}`;
  $('begin').textContent = kept ? 'Begin a new night' : 'Light the lantern';
  delete $('begin').dataset.sure;
  $('begin').classList.toggle('big', !kept);
}
function about(id, lit) {
  const { name, line, deed } = LANTERNS[id];
  $('lantern-name').textContent = `${name}.`;
  $('lantern-line').textContent = lit ? line : `Not lit yet. In one night, ${deed}.`;
}
const turnNight = (by) => {
  change({ night: Math.max(0, Math.min(has().nights, chosen().night + by)) });
  renderHome();
};
$('easier').addEventListener('click', () => turnNight(-1));
$('harder').addEventListener('click', () => turnNight(1));

$('open-book').addEventListener('click', () => {
  const { blends } = has();
  const top = [...nights].sort((a, b) => b.dawn - a.dawn || (a.dawn ? b.night - a.night || a.seconds - b.seconds : b.seconds - a.seconds)).slice(0, 5);
  $('no-nights').hidden = top.length > 0;
  $('nights-kept').replaceChildren(
    ...top.map((n) => {
      const li = el('li', '', n.dawn ? 'dawn' : '');
      li.append(el('b', n.dawn ? `Dawn, ${NIGHTS[n.night].name.toLowerCase()}` : clock(n.seconds)), el('span', `${LANTERNS[n.lantern]?.name ?? ''}, ${number.format(n.felled)} felled`));
      return li;
    }),
  );
  $('finds').replaceChildren(
    ...FINDS.map(([id, name, line]) => {
      const li = el('li');
      li.append(img(PICTURES[id].svg[0], name), el('span', line));
      return li;
    }),
  );
  $('blend-count').textContent = `${blends.length} of ${Object.keys(TOOLS).length}`;
  $('blends').replaceChildren(
    ...Object.entries(TOOLS).map(([id, tool]) => {
      const li = el('li', '', blends.includes(id) ? 'found' : '');
      const text = el('div');
      text.append(el('b', blends.includes(id) ? tool.blend[0] : 'Not made yet'), el('span', blends.includes(id) ? tool.blend[1] : `${tool.name} + ${CHARMS[tool.with].name}`));
      li.append(img(ICONS[id]), img(ICONS[tool.with]), text);
      return li;
    }),
  );
  $('book').showModal();
});
for (const id of ['open-settings', 'paused-settings']) $(id).addEventListener('click', () => $('settings').showModal());
for (const close of document.querySelectorAll('.close')) close.addEventListener('click', () => close.closest('dialog').close());

const SWITCHES = {
  'set-music': [() => ear.sound.musicOn, (on) => (ear.sound.musicOn = on)],
  'set-effects': [() => ear.sound.effectsOn, (on) => (ear.sound.effectsOn = on)],
  'set-buzz': [() => set.buzz, (buzz) => change({ buzz })],
  'set-calm': [() => set.calm, (calm) => change({ calm })],
  'set-soft': [() => set.soft, (soft) => change({ soft })],
};
const switches = Object.entries(SWITCHES).map(([id, [is, turn]]) => {
  const at = $(id);
  const paint = () => at.setAttribute('aria-checked', String(is()));
  at.addEventListener('click', () => {
    turn(!is());
    paint();
    ear.sound.play('tap');
  });
  return paint;
});
$('set-buzz').hidden = !navigator.vibrate;

/** The name, cut from thick strokes, with a flame where the O is. */
const LETTERS = {
  G: 'M44 16 L34 6 H16 L6 16 V44 L16 54 H34 L44 44 V32 H27',
  L: 'M8 4 V54 H42',
  O: 'M16 6 H34 L44 16 V44 L34 54 H16 L6 44 V16Z',
  A: 'M5 57 L24 5 L43 57 M13 40 H35',
  M: 'M5 57 V6 L25 34 L45 6 V57',
  B: 'M8 5 V55 H33 L43 46 V38 L34 30 H8 M34 30 L40 22 V13 L32 5 H8',
  U: 'M6 3 V44 L16 54 H34 L44 44 V3',
  R: 'M8 57 V5 H34 L43 14 V24 L34 33 H8 M26 33 L44 57',
  S: 'M43 14 L34 5 H15 L6 14 V21 L15 29 H34 L44 37 V45 L34 54 H15 L5 45',
  T: 'M2 6 H48 M25 6 V57',
};
$('mark').innerHTML = [['GLOAM', 2, 0, '#c6ff1a'], ['BURST', 12, 76, '#ff2f8e']]
  .flatMap(([word, x0, y, fill]) =>
    [['#160540', 25, 3], ['#160540', 21, 0], [fill, 13, 0]].map(([stroke, wide, drop]) =>
      [...word].map((letter, i) => `<path d="${LETTERS[letter]}" transform="translate(${x0 + 4 + i * 57} ${y + 8 + drop})" fill="${letter === 'O' && wide === 13 ? '#160540' : 'none'}" stroke="${stroke}" stroke-width="${wide}" stroke-linejoin="round" stroke-linecap="round"/>`).join(''),
    ),
  )
  .join('')
  .concat('<path d="M147 20 C158 32 155 49 146 50 C136 49 135 34 147 20Z" transform="translate(-2 2)" fill="#ff8a00"/><path d="M147 32 C152 39 151 49 146 50 C140 49 141 39 147 32Z" transform="translate(-2 2)" fill="#fff4a8"/>');

// Whoever is signed in; where that cannot be asked soon, whoever was here last.
const patience = new Promise((resolve) => setTimeout(resolve, 3000, null));
const last = () => {
  try {
    return localStorage.getItem(LAST);
  } catch {
    return null;
  }
};
adopt((await Promise.race([identity, patience])) ?? last() ?? 'unknown');
handroll.on('change', loadNights);
handroll.on('write-failed', (error) => {
  // One that waited and was then turned down. It may be told more than once, and is held once.
  const night = error.request?.body?.data;
  if (night?.seed === undefined) return;
  hold(night, true);
  notices();
});
handroll.on('auth-required', () => {
  signedOut = true;
  notices();
});

scene = await createScene(canvas);
if (scene) {
  const fit = () => scene.resize(Math.min(devicePixelRatio, 2));
  fit();
  addEventListener('resize', fit);
  before = performance.now();
  home();
  loop.start();
  void loadNights();
} else $('broken').hidden = false;
