// The match on the screen: the camera, the pots and their faces, what flies, and what a bang throws up. It reads the
// rules' state and is told their events; it changes neither.
//
// The sky and the ground are canvases of their own under the live one. They change seldom, so the browser only moves them,
// which an old phone does without effort; drawing both again each frame took three times a frame's time.
import { BACK, NIGHT, backdrop, createGround } from './ground.js';
import { CELL, H, MID, W } from './garden.js';
import { INK, LOOKS, SIDES } from './art.js';
import { CAT, MOON } from './sim.js';

const FONT = "ui-rounded, 'SF Pro Rounded', 'Nunito', system-ui, sans-serif";
const POT = 0.77; // the pot's picture, 66 wide, in the world
const SKYLINE = 190; // no garden is made higher than this, plants and all
const CLOSE = 1.45; // how near the camera goes to follow a throw
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** What a bang says, by what made it. */
const WORDS = { potato: 'THUD', carrot: 'POK!', pea: 'pip', beetroot: 'BOP', broccoli: 'FLUMP', onion: 'SNIFF', garlic: 'PONG!', chilli: 'HOT HOT!', pumpkin: 'KA-SPLODGE!' };
const JUICE = { potato: '#ffd76a', carrot: '#ff7417', pea: '#a6ec1e', beetroot: '#e01b74', broccoli: '#25c767', onion: '#b45cff', garlic: '#fff3fb', chilli: '#ff1f3d', pumpkin: '#ff8a00' };

export function createView(canvas, art, { calm = false } = {}) {
  const ctx = canvas.getContext('2d');
  const ground = createGround();
  const stage = canvas.parentElement;
  const under = (own, w, h, name) => { own.className = `under ${name}`; own.style.width = `${w}px`; own.style.height = `${h}px`; own.setAttribute('aria-hidden', 'true'); stage.insertBefore(own, canvas); return own; };
  under(ground.out, W, H, 'ground');
  let shownNight = -1;
  let [placed, lain] = ['', ''];
  let [width, height, dpr, base, foot] = [1, 1, 1, 1, 0];
  let look = LOOKS.noon;
  let back;
  let dark = null;
  let night = 0;
  let nightTo = 0;
  let time = 0;
  let [sharp, pace, drawn] = [2, 0.016, 0]; // pixels to a CSS pixel at the most, and how the frames come
  let shake = 0;
  const cam = { x: MID, y: 300, z: 1 };
  /** Where to look once what flew has landed. */
  const focus = { x: MID, y: 400, until: 0 };
  let was = new Map();
  let bits = [];
  let stamps = [];
  let bubbles = [];
  let runners = [];
  let clouds = [];
  const pieces = new Map();
  const moods = Array.from({ length: 6 }, () => ({ hurt: 0, hop: 0, glad: 0, hot: 0, flee: 0, blink: Math.random() * 4, shown: 100 }));
  let trail = [];
  /** The way of each pot's last throw, and which pot of a side threw last. */
  let trails = [];
  const latest = [-1, -1];
  const paw = { until: 0, gone: null };

  // ---- text, drawn once each ----

  const texts = new Map();
  /** A word as a picture, thick with ink round it. */
  function word(text, size, colour, { edge = INK, thick = 0.26 } = {}) {
    const key = `${text}|${size}|${colour}|${edge}`;
    let made = texts.get(key);
    if (made) return made;
    if (texts.size > 160) texts.clear();
    const [scale, own] = [2.4, document.createElement('canvas')];
    const pen = own.getContext('2d');
    const font = `900 ${size}px ${FONT}`;
    pen.font = font;
    const w = pen.measureText(text).width + size * 0.7;
    const h = size * 1.5;
    own.width = Math.ceil(w * scale);
    own.height = Math.ceil(h * scale);
    pen.scale(scale, scale);
    pen.font = font;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.lineJoin = 'round';
    pen.strokeStyle = edge;
    pen.lineWidth = size * thick;
    pen.strokeText(text, w / 2, h / 2);
    pen.fillStyle = colour;
    pen.fillText(text, w / 2, h / 2);
    made = { own, w, h };
    texts.set(key, made);
    return made;
  }
  const put = (made, x, y, size = 1) => ctx.drawImage(made.own, x - (made.w * size) / 2, y - (made.h * size) / 2, made.w * size, made.h * size);

  function bubble(text) {
    const [scale, own, size] = [2.4, document.createElement('canvas'), 14];
    const pen = own.getContext('2d');
    pen.font = `800 ${size}px ${FONT}`;
    const words = text.split(' ');
    const lines = [''];
    for (const next of words) {
      const last = lines[lines.length - 1];
      if (last && pen.measureText(`${last} ${next}`).width > 128) lines.push(next);
      else lines[lines.length - 1] = last ? `${last} ${next}` : next;
    }
    const w = Math.max(...lines.map((line) => pen.measureText(line).width)) + 22;
    const h = lines.length * 17 + 14;
    own.width = Math.ceil((w + 6) * scale);
    own.height = Math.ceil((h + 6) * scale);
    pen.scale(scale, scale);
    pen.font = `800 ${size}px ${FONT}`;
    pen.fillStyle = '#fff';
    pen.strokeStyle = INK;
    pen.lineWidth = 3;
    pen.beginPath();
    pen.roundRect(3, 3, w, h, 9);
    pen.fill();
    pen.stroke();
    pen.fillStyle = INK;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    lines.forEach((line, i) => pen.fillText(line, 3 + w / 2, 12 + i * 17 + 8));
    return { own, w: w + 6, h: h + 6 };
  }

  // ---- setting up ----

  function resize(bar) {
    const box = canvas.getBoundingClientRect();
    [width, height] = [box.width, box.height];
    dpr = Math.min(devicePixelRatio || 1, sharp);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    base = width / W;
    foot = bar;
  }
  /** On a phone that cannot keep up, what moves is drawn with fewer pixels: it is less sharp, and smooth again. */
  function keepUp(gap) {
    if (gap > 0.2) return;
    pace = lerp(pace, gap, 0.03);
    if (++drawn < 60 || pace < 0.023 || Math.min(devicePixelRatio, sharp) <= 1) return;
    sharp = Math.min(devicePixelRatio, sharp) - 0.35;
    [pace, drawn] = [0.016, 0];
    resize(foot);
  }
  /** The lowest the camera's middle may be, so that the bed of the world sits on the bar. */
  const low = (z) => H - (height / 2 - foot) / (base * z);
  /**
   * Where a turn is played from: the bed on the bar, and all of both gardens in sight. On a screen too short for that, a
   * phone held sideways, the deep soil goes under the bar, and then the pot whose turn it is stays in the middle.
   */
  function home(s) {
    const top = SKYLINE - 56 / base + height / 2 / base; // the highest place a pot starts from, just under the meters
    const free = (height - foot - 56) / base;
    if (H - SKYLINE <= free) return { x: MID, y: low(1), z: 1 };
    const who = s?.pots[s.who];
    const y = !who || free >= 430 ? top : who.y - 20 + (foot - 56) / 2 / base;
    return { x: MID, y: Math.min(low(1), y), z: 1 };
  }

  function sheet(colours, seed, late) {
    const made = under(backdrop(colours, seed, late), BACK.w, BACK.h, 'sky');
    stage.insertBefore(made, ground.out);
    return made;
  }

  function load(s) {
    look = Object.values(LOOKS)[(s.seed >>> 3) % 3];
    back?.remove();
    dark?.remove();
    back = sheet(look, s.seed, false);
    dark = null;
    night = nightTo = s.round >= MOON ? 1 : 0;
    shownNight = -1;
    if (night) dark = sheet({ ...look, ...NIGHT }, s.seed, true);
    stage.style.background = look.deep;
    document.body.style.background = look.sky[0]; // beside the stage, on a computer
    ground.load(s, look);
    [bits, stamps, bubbles, runners, trail] = [[], [], [], [], []];
    placed = '';
    trails = [];
    latest[0] = latest[1] = -1;
    was.clear();
    pieces.clear();
    for (const c of s.chunks) pieces.set(c.id, ground.cut(c));
    paw.gone = null;
    s.pots.forEach((p, i) => { moods[i].shown = p.hp; });
    clouds = Array.from({ length: 5 }, (_, i) => ({ x: i * 150 - 80, y: -260 + ((i * 97) % 4) * 105, size: 0.8 + ((i * 7) % 5) * 0.16 }));
    Object.assign(cam, home(s));
    focus.until = 0;
  }

  // ---- what happened ----

  const bit = (x, y, vx, vy, r, colour, life, kind = 0) => { if (bits.length < 170) bits.push({ x, y, vx, vy, r, colour, life, max: life, kind, turn: Math.random() * 6 }); };
  function spray(x, y, n, colours, fast, r, kind = 0) {
    for (let i = 0; i < n; i++) {
      const [turn, v] = [Math.random() * TAU, fast * (0.35 + Math.random() * 0.65)];
      bit(x, y, Math.cos(turn) * v, Math.sin(turn) * v - fast * 0.45, r * (0.5 + Math.random() * 0.7), colours[i % colours.length], 0.5 + Math.random() * 0.5, kind);
    }
  }
  const stamp = (text, x, y, size, colour, star) => stamps.push({ made: word(text, size, colour), x, y, at: time, star, r: size });

  function say(pot, text) {
    bubbles = bubbles.filter((b) => b.pot !== pot).slice(-2);
    bubbles.push({ pot, made: bubble(text), at: time, until: time + 1.3 + text.length * 0.045 });
  }

  function event(s, e) {
    const look2 = (x, y, hold = 0.9) => { focus.x = x; focus.y = y; focus.until = time + hold; };
    switch (e.type) {
      case 'turn': focus.until = 0; break;
      case 'throw': trail = []; moods[e.pot.id].hop = 1; break;
      case 'bang':
        look2(e.x, e.y);
        spray(e.x, e.y, Math.min(26, 6 + e.r * 0.45), [JUICE[e.by], JUICE[e.by], look.soil, look.stone[0], '#fff'], 120 + e.r * 5, 2 + e.r * 0.09);
        for (let i = 0; i < 4 + e.r / 9; i++) bit(e.x + (Math.random() - 0.5) * e.r, e.y + (Math.random() - 0.5) * e.r, (Math.random() - 0.5) * 50, -20 - Math.random() * 40, e.r * 0.28, '#fff', 0.45, 1);
        stamp(WORDS[e.by], e.x, e.y - 8, e.by === 'pumpkin' ? 34 : e.by === 'pea' ? 13 : e.by === 'beetroot' ? 19 : 25, e.by === 'garlic' ? '#fff' : JUICE[e.by], e.by !== 'pea');
        if (!calm) shake = Math.min(9, shake + e.r * 0.11);
        break;
      case 'carve': {
        const box = (r) => ({ x0: Math.floor((e.x - r) / CELL), x1: Math.ceil((e.x + r) / CELL), y0: Math.floor((e.y - r) / CELL), y1: Math.ceil((e.y + r) / CELL) });
        ground.touch(box(e.r));
        break;
      }
      case 'crumb': ground.touch(e.box); spray(e.x, e.y, 5, [look.soil, look.stone[1]], 60, 3); break;
      case 'loose': pieces.set(e.chunk.id, ground.cut(e.chunk)); ground.touch(e.chunk.box); break;
      case 'land': {
        const { chunk } = e;
        const picture = pieces.get(chunk.id);
        if (picture) ground.settle(picture, chunk.down);
        pieces.delete(chunk.id);
        const { x0, x1, y0, y1 } = chunk.box;
        ground.touch({ x0, x1, y0: y0 + chunk.down, y1: y1 + chunk.down });
        for (let x = x0; x < x1; x += 7) bit(x * CELL, (y1 + chunk.down) * CELL, (Math.random() - 0.5) * 120, -Math.random() * 60, 5, '#fff', 0.5, 1);
        if (!calm) shake = Math.min(8, shake + Math.sqrt(chunk.cells.length) * 0.07);
        look2(((x0 + x1) / 2) * CELL, (y1 + chunk.down) * CELL);
        if (chunk.cells.length > 350) stamp('CRUMP', ((x0 + x1) / 2) * CELL, (y0 + chunk.down) * CELL, 22, '#ffd400', true);
        break;
      }
      case 'grow':
        ground.grow(e);
        ground.touch({ x0: Math.floor((e.x - e.r) / CELL), x1: Math.ceil((e.x + e.r) / CELL), y0: Math.floor((e.y - e.r) / CELL), y1: Math.ceil((e.y + e.r) / CELL) });
        stamp('FWUMP', e.x, e.y - 30, 26, '#a8f04a', true);
        spray(e.x, e.y, 14, ['#86e63a', '#3cb81e'], 190, 5);
        look2(e.x, e.y);
        break;
      case 'hurt':
        moods[e.pot.id].hurt = 0.9;
        stamps.push({ made: word(`−${e.n}`, 24, '#fff', { edge: SIDES[e.pot.side].deep }), pot: e.pot, x: e.pot.x, y: e.pot.y - 44, at: time, up: 1 });
        spray(e.pot.x, e.pot.y, 5, [SIDES[e.pot.side].glaze, SIDES[e.pot.side].light], 130, 4, 2);
        look2(e.pot.x, e.pot.y);
        break;
      case 'clink': bit(e.pot.x, e.pot.y + 14, 30, -20, 4, '#fff', 0.35, 1); bit(e.pot.x, e.pot.y + 14, -30, -20, 4, '#fff', 0.35, 1); break;
      case 'hop': moods[e.pot.id].hop = 1; break;
      case 'cry': moods[e.pot.id].hurt = 0; break;
      case 'flee': moods[e.pot.id].flee = 1.6; break;
      case 'hot': moods[e.pot.id].hot = 1.7; look2(e.pot.x, e.pot.y); break;
      case 'cloud': for (let i = 0; i < 16; i++) { const [turn, far] = [Math.random() * TAU, Math.random() * e.r * 0.8]; bit(e.x + Math.cos(turn) * far * 0.3, e.y + Math.sin(turn) * far * 0.3, Math.cos(turn) * far, Math.sin(turn) * far * 0.7, 22, e.by === 'onion' ? '#d9a8ff' : '#d8ff5e', 1.5, 3); } break;
      case 'pod': spray(e.x, e.y, 6, ['#35b81f'], 90, 5); break;
      case 'open': stamp('fwip', e.x, e.y - 24, 15, '#fff'); break;
      case 'bore': stamp('BRRRRR', e.x, e.y - 22, 20, '#ffb52e', true); break;
      case 'boing': spray(e.x, e.y, 3, [look.grass], 60, 3); if (e.heavy) stamp('DONK', e.x, e.y - 30, 22, '#ff8a00', true); break;
      case 'swat': paw.until = time + 0.8; stamp('BAT!', e.x, e.y - 20, 28, '#ffd400', true); if (!calm) shake = 4; break;
      case 'catleaves': paw.gone = { x: e.x, y: e.y, vx: s.side ? 120 : -120, vy: -330, at: time }; stamp('MROWW!', e.x, e.y - 36, 20, '#ff8a1f'); break;
      case 'catback': paw.gone = null; break;
      case 'gone': if (e.kind !== 'pea') stamp(e.x < 0 === (s.side === 1) ? 'TOO FAR!' : 'OOPS', clamp(e.x, 60, W - 60), clamp(e.y, cam.y - 150, cam.y + 150), 24, '#ffd400'); break;
      case 'smash': {
        const p = e.pot;
        const { glaze, light, deep } = SIDES[p.side];
        spray(p.x, p.y, 24, [glaze, light, deep], 260, 8, 2);
        stamp('SMASH!', p.x, p.y - 14, 32, '#fff', true);
        runners.push({ plant: p.plant, x: p.x, y: p.y, vx: 0, vy: -230, away: p.side ? 1 : -1, at: time, floor: p.y + 14 });
        look2(p.x, p.y, 1.6);
        if (!calm) shake = 6;
        break;
      }
      case 'moon': nightTo = 1; dark?.remove(); dark = sheet({ ...look, ...NIGHT }, s.seed, true); shownNight = -1; break;
      case 'over': {
        const winners = s.pots.filter((p) => p.side === s.winner && !p.out);
        for (const p of winners) moods[p.id].glad = 99;
        if (winners.length) look2(winners.reduce((n, p) => n + p.x, 0) / winners.length, winners.reduce((n, p) => n + p.y, 0) / winners.length, 9);
        break;
      }
      default:
    }
  }

  /** Remembers where everything is before a step, to draw between the two. */
  function before(s) {
    for (const p of s.pots) keep(p, p.id);
    for (const v of s.veg) keep(v, 100 + v.born);
    for (const c of s.chunks) keep(c, 10_000 + c.id);
    if (s.veg.length && s.veg[0].kind !== 'pea' && s.spent % 3 === 0) trail.push(s.veg[0].x, s.veg[0].y);
  }
  const keep = (b, key) => { const old = was.get(key); if (old) { old.x = b.x; old.y = b.y; } else was.set(key, { x: b.x, y: b.y }); };
  const spot = { x: 0, y: 0 };
  const between = (b, key, part) => { const old = was.get(key); spot.x = old ? lerp(old.x, b.x, part) : b.x; spot.y = old ? lerp(old.y, b.y, part) : b.y; return spot; };

  /** Keeps the path just flown, for the pot's next throw to be measured against. */
  function keepTrail({ who, side }) {
    if (trail.length < 6) return;
    const path = new Path2D();
    for (let i = 0; i < trail.length; i += 2) { path.moveTo(trail[i] + 2, trail[i + 1]); path.arc(trail[i], trail[i + 1], 2, 0, TAU); }
    trails[who] = path;
    latest[side] = who;
  }

  // ---- a frame ----

  function follow(s, dt) {
    const to = home(s);
    if (!calm) {
      if (s.phase === 'fly' && s.veg.length) {
        let [x, y] = [0, 0];
        for (const v of s.veg) { x += v.x + v.vx * 0.13; y += v.y + v.vy * 0.1; }
        [to.x, to.y, to.z] = [x / s.veg.length, y / s.veg.length, CLOSE];
      } else if (s.phase !== 'aim' && focus.until) {
        const moving = s.pots.find((p) => !p.out && !p.rest && (p.vy < -80 || p.vy > 200));
        [to.x, to.y, to.z] = [moving?.x ?? focus.x, moving?.y ?? focus.y, CLOSE];
      }
    } else if (s.phase === 'fly' && s.veg.length) to.y = Math.min(to.y, s.veg[0].y + height / base / 4);
    const quick = 1 - Math.exp(-dt * (s.veg.length ? 7 : 4.5));
    cam.z = lerp(cam.z, to.z, 1 - Math.exp(-dt * 3.4));
    cam.x = lerp(cam.x, to.x, quick);
    cam.y = lerp(cam.y, to.y, quick);
    const side = W / 2 / cam.z;
    cam.x = clamp(cam.x, side, W - side);
    cam.y = Math.min(cam.y, low(cam.z));
  }

  function draw(s, part, dt, aim) {
    keepUp(dt);
    time += dt;
    ground.mend(s);
    follow(s, dt);
    night = clamp(night + Math.sign(nightTo - night) * dt * 0.6, 0, 1);
    shake = Math.max(0, shake - dt * 18);
    const zoom = base * cam.z * dpr;
    const [jx, jy] = shake > 0.2 ? [(Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake] : [0, 0];
    const [ox, oy] = [(width / 2) * dpr - (cam.x + jx) * zoom, (height / 2) * dpr - (cam.y + jy) * zoom];

    // The background moves less than the garden.
    const far = base * (1 + (cam.z - 1) * 0.45);
    const at = { y: low(1) };
    const [bx, by] = [width / 2 - (MID + (cam.x - MID) * 0.45) * far, height / 2 - (at.y + (cam.y - at.y) * 0.45) * far];
    const place = `translate(${(bx + BACK.x * far).toFixed(2)}px, ${(by + BACK.y * far).toFixed(2)}px) scale(${far.toFixed(4)})`;
    if (place !== placed) { placed = back.style.transform = place; if (dark) dark.style.transform = place; }
    const lie = `translate(${(ox / dpr).toFixed(2)}px, ${(oy / dpr).toFixed(2)}px) scale(${(zoom / dpr).toFixed(4)})`;
    if (lie !== lain) lain = ground.out.style.transform = lie;
    if (dark && night !== shownNight) { shownNight = night; dark.style.opacity = night; dark.style.transform = place; }

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(far * dpr, 0, 0, far * dpr, bx * dpr, by * dpr);
    drawClouds(s, dt);

    ctx.setTransform(zoom, 0, 0, zoom, ox, oy);
    drawCat(s);
    for (const c of s.chunks) {
      const picture = pieces.get(c.id);
      if (picture) ctx.drawImage(picture.lined, picture.x, picture.y + between(c, 10_000 + c.id, part).y, picture.w, picture.h);
    }
    // Its own last throw, bright, or else the last of its side, in the side's colour.
    const path = s.phase === 'aim' ? (trails[s.who] ?? trails[latest[s.side]]) : null;
    if (path) {
      ctx.lineWidth = 3;
      ctx.strokeStyle = INK;
      ctx.stroke(path);
      ctx.fillStyle = trails[s.who] ? '#fff' : SIDES[s.side].light;
      ctx.fill(path);
    }
    ctx.globalAlpha = 1;

    const threat = s.veg[0];
    for (const p of s.pots) if (!p.out) drawPot(s, p, part, dt, aim, threat);
    for (const p of s.pots) if (!p.out) drawTag(s, p, part, dt);
    drawVeg(s, part);
    drawRunners(dt);
    drawBits(dt);
    drawStamps();
    drawBubbles(part, zoom, ox);
    if (threat && threat.y < cam.y - height / 2 / (base * cam.z)) pointUp(threat);
  }

  function drawClouds(s, dt) {
    ctx.fillStyle = night > 0.5 ? NIGHT.cloud : look.cloud;
    ctx.beginPath();
    for (const c of clouds) {
      c.x += (s.wind * 7 + 1.5) * dt;
      if (c.x > W + 130) c.x = -130;
      if (c.x < -130) c.x = W + 130;
      for (const [dx, dy, r] of [[-30, 4, 16], [-8, -6, 23], [20, 0, 18], [38, 7, 11]]) { ctx.moveTo(c.x + dx * c.size + r * c.size, c.y + dy); ctx.arc(c.x + dx * c.size, c.y + dy * c.size, r * c.size, 0, TAU); }
    }
    ctx.fill();
    // Leaves on the wind: more of them, and faster, the harder it blows.
    if (Math.random() < Math.abs(s.wind) * dt * 0.9) bit(s.wind > 0 ? -10 : W + 10, Math.random() * 340, s.wind * 34, 14, 4, look.grass, 5, 4);
  }

  function drawCat(s) {
    const { cat } = s;
    if (paw.gone) {
      const g = paw.gone;
      const t = time - g.at;
      if (t < 2) art.draw(ctx, 'cat', g.x + g.vx * t, g.y - 17 + g.vy * t + 380 * t * t, { frame: 2, size: 0.66, turn: t * 5 * Math.sign(g.vx), flip: g.vx < 0 });
      return;
    }
    if (cat.away) return;
    if (cat.awake && s.phase === 'aim') {
      // As far as it reaches.
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 6]);
      ctx.lineDashOffset = -time * 8;
      ctx.beginPath(); ctx.arc(cat.x, cat.y - 14, CAT + 8, 0, TAU); ctx.stroke();
      ctx.setLineDash([]);
    }
    const frame = time < paw.until ? 2 : cat.awake ? 1 : 0;
    const breath = frame ? 1 : 1 + Math.sin(time * 2.2) * 0.02;
    ctx.save();
    ctx.translate(cat.x, cat.y + 2);
    ctx.scale(1, breath);
    art.draw(ctx, 'cat', 0, -18.5, { frame, size: 0.66, flip: s.side === 0 });
    ctx.restore();
    if (!frame && Math.sin(time * 0.9) > 0.2) put(word('z z', 12, '#fff'), cat.x + 16, cat.y - 42 - Math.sin(time * 1.4) * 3);
  }

  function drawPot(s, p, part, dt, aim, threat) {
    const mood = moods[p.id];
    for (const key of ['hurt', 'hop', 'hot', 'flee', 'glad']) mood[key] = Math.max(0, mood[key] - dt * (key === 'hop' ? 3 : 1));
    mood.blink -= dt;
    if (mood.blink < -0.13) mood.blink = 1.5 + Math.random() * 4;
    const { x, y } = between(p, p.id, part);
    const mine = s.phase === 'aim' && s.who === p.id;
    const pull = mine && aim?.on ? aim : null;
    const way = pull ? Math.cos((pull.angle * Math.PI) / 180) : 0;

    if (pull) drawArm(x, y, pull);
    ctx.save();
    ctx.translate(x, y + 16);
    const lean = pull ? -way * 0.22 * pull.power : p.rest ? 0 : clamp(p.vx * 0.0016, -0.5, 0.5);
    const glad = mood.glad > 1 ? Math.abs(Math.sin(time * 7 + p.id)) * 9 : 0;
    const squash = 1 + (p.rest ? Math.sin(time * 2.6 + p.id * 2) * 0.018 : clamp(-p.vy * 0.0005, -0.12, 0.14)) - mood.hop * mood.hop * 0.08;
    ctx.translate(0, -glad);
    ctx.rotate(lean);
    ctx.scale(POT / squash, POT * squash);
    ctx.translate(-33, -58);

    // The plant sways a little behind, and leans with the wind.
    ctx.save();
    ctx.translate(33, 12);
    ctx.rotate(Math.sin(time * 1.9 + p.id) * 0.05 + s.wind * 0.012 - lean * 0.6 + clamp(p.vx * -0.002, -0.5, 0.5));
    art.draw(ctx, p.plant, 0, -27, { size: 0.98 });
    ctx.restore();
    art.draw(ctx, 'pot', 33, 30, { frame: p.side });
    if (p.hp < 78) art.draw(ctx, 'crack', 33, 30, { frame: p.hp < 28 ? 2 : p.hp < 55 ? 1 : 0 });

    face(s, p, mood, x, y, pull, threat);
    ctx.restore();
    if (mood.hot > 0 && Math.random() < dt * 60) bit(x, y - 16, (Math.random() - 0.5) * 60, -60 + Math.random() * 90, 6, Math.random() < 0.5 ? '#ff4b2b' : '#ffd400', 0.4, 1);
    if (p.cry && Math.random() < dt * 14) for (const to of [-1, 1]) bit(x + to * 8, y - 4, to * (30 + Math.random() * 30), -60, 3, '#36d3ff', 0.7);
  }

  function face(s, p, mood, x, y, pull, threat) {
    const near = threat && Math.hypot(threat.x - x, threat.y - y) < 130;
    // Eyes go to what flies; else to whoever is throwing; the thrower looks where it aims.
    let [dx, dy] = [0, 0];
    if (threat) [dx, dy] = [threat.x - x, threat.y - y];
    else if (pull) [dx, dy] = [Math.cos((pull.angle * Math.PI) / 180), -Math.sin((pull.angle * Math.PI) / 180)];
    else if (s.phase === 'aim' && s.who !== p.id) [dx, dy] = [s.pots[s.who].x - x, s.pots[s.who].y - y];
    else [dx, dy] = [Math.sin(time * 0.7 + p.id) * 2 + (p.side ? -1 : 1), 0.2];
    const long = Math.hypot(dx, dy) || 1;
    const scared = near || mood.flee > 0 || mood.hot > 0;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (mood.hurt > 0.25) {
      ctx.beginPath();
      ctx.moveTo(18, 25); ctx.lineTo(28, 30); ctx.lineTo(18, 35);
      ctx.moveTo(48, 25); ctx.lineTo(38, 30); ctx.lineTo(48, 35);
      ctx.stroke();
    } else if (mood.blink < 0 && !scared) {
      ctx.beginPath(); ctx.moveTo(17, 31); ctx.lineTo(29, 31); ctx.moveTo(37, 31); ctx.lineTo(49, 31); ctx.stroke();
    } else {
      const r = scared ? 8.4 : 7;
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(23, 30, r, 0, TAU); ctx.moveTo(43 + r, 30); ctx.arc(43, 30, r, 0, TAU);
      ctx.fill(); ctx.stroke();
      const [px, py] = [(dx / long) * (r - 3.6), (dy / long) * (r - 3.6)];
      ctx.fillStyle = INK;
      const pupil = scared ? 2.2 : 3.2;
      ctx.beginPath(); ctx.arc(23 + px, 30 + py, pupil, 0, TAU); ctx.arc(43 + px, 30 + py, pupil, 0, TAU); ctx.fill();
      // Brows: keen when it throws, worried when it is nearly done for.
      const brow = pull ? 3 : p.hp < 35 || p.cry ? -3 : 0;
      if (brow) { ctx.beginPath(); ctx.moveTo(15, 20 - brow); ctx.lineTo(28, 20 + brow); ctx.moveTo(51, 20 - brow); ctx.lineTo(38, 20 + brow); ctx.stroke(); }
    }
    ctx.beginPath();
    if (scared || mood.hurt > 0.25) { ctx.fillStyle = INK; ctx.ellipse(33, 46, 4.5, 5.5, 0, 0, TAU); ctx.fill(); }
    else if (mood.glad > 0) { ctx.fillStyle = '#fff'; ctx.moveTo(24, 42); ctx.lineTo(42, 42); ctx.quadraticCurveTo(33, 55, 24, 42); ctx.fill(); ctx.stroke(); }
    else if (p.cry) { ctx.arc(33, 50, 6, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke(); }
    else if (pull) { ctx.moveTo(28, 46); ctx.lineTo(39, 44); ctx.stroke(); }
    else { ctx.arc(33, 41, 6, 0.3, Math.PI - 0.3); ctx.stroke(); }
  }

  /** The vegetable drawn back on a leafy arm, and the first moments of its way. */
  function drawArm(x, y, pull) {
    const turn = (pull.angle * Math.PI) / 180;
    const [dx, dy] = [Math.cos(turn), -Math.sin(turn)];
    const back = 18 + pull.power * 26;
    const [hx, hy] = [x - dx * back, y - 8 - dy * back];
    ctx.lineCap = 'round';
    for (const [colour, wide] of [[INK, 9], ['#2fbf3a', 4.5]]) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = wide;
      ctx.beginPath();
      ctx.moveTo(x, y - 6);
      ctx.quadraticCurveTo(x - dx * back * 0.4 + dy * 10, y - 6 - dy * back * 0.4 - Math.abs(dx) * 10, hx, hy);
      ctx.stroke();
    }
    // The arrow: longer for a harder throw. It tells the way and the strength, and leaves the landing to you.
    const long = 34 + pull.power * 74;
    ctx.save();
    ctx.translate(x, y - 8);
    ctx.rotate(-turn);
    const hot = pull.power > 0.985 ? '#ff2f3d' : '#fff';
    for (const [colour, wide] of [[INK, 11], [hot, 5]]) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = wide;
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(26, 0); ctx.lineTo(long, 0);
      ctx.moveTo(long - 9, -8); ctx.lineTo(long, 0); ctx.lineTo(long - 9, 8);
      ctx.stroke();
    }
    ctx.restore();
    if (pull.last) {
      // Where this side's last arrow ended.
      const t = (pull.last.angle * Math.PI) / 180;
      const far = 34 + pull.last.power * 74;
      const [lx, ly] = [x + Math.cos(t) * far, y - 8 - Math.sin(t) * far];
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(lx, ly, 5, 0, TAU); ctx.fill();
      ctx.fillStyle = '#ffd400'; ctx.beginPath(); ctx.arc(lx, ly, 2.8, 0, TAU); ctx.fill();
    }
    art.draw(ctx, pull.kind, hx, hy, { size: pull.kind === 'pumpkin' ? 0.62 : 0.5, turn: -turn });
  }

  /** What a pot has left, over its head, and whose turn it is. */
  function drawTag(s, p, part, dt) {
    const mood = moods[p.id];
    if (mood.shown > p.hp) mood.shown = Math.max(p.hp, mood.shown - dt * 45);
    const { x, y } = between(p, p.id, part);
    const size = 1 / Math.sqrt(cam.z);
    const mine = s.phase === 'aim' && s.who === p.id;
    const up = y - 65 - (mine ? 6 : 0);
    put(word(String(Math.ceil(mood.shown)), 17, '#fff', { edge: INK, thick: 0.36 }), clamp(x, 20, W - 20), up, size);
    if (!mine) return;
    const bob = Math.abs(Math.sin(time * 4)) * 5;
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.moveTo(x - 13, up - 28 - bob); ctx.lineTo(x + 13, up - 28 - bob); ctx.lineTo(x, up - 9 - bob); ctx.fill();
    ctx.fillStyle = SIDES[p.side].glaze;
    ctx.beginPath(); ctx.moveTo(x - 8, up - 25.5 - bob); ctx.lineTo(x + 8, up - 25.5 - bob); ctx.lineTo(x, up - 13.5 - bob); ctx.fill();
  }

  function drawVeg(s, part) {
    for (const v of s.veg) {
      const { x, y } = between(v, 100 + v.born, part);
      const spins = v.kind !== 'carrot' && !v.open;
      const size = { pumpkin: 0.68, pea: 0.6, cabbage: 0.52 }[v.kind] ?? 0.5;
      const turn = v.open ? Math.sin(time * 4) * 0.16 : spins ? v.age * 0.13 * (v.vx < 0 ? -1 : 1) * (v.kind === 'pumpkin' ? 0.7 : 1) : Math.atan2(v.vy, v.vx);
      art.draw(ctx, v.open ? 'broccoliOpen' : v.kind, x, y, { size: v.open ? 0.74 : size, turn });
      if (v.bore && Math.random() < 0.7) bit(x, y, -v.vx * 0.4 + (Math.random() - 0.5) * 90, -v.vy * 0.4 + (Math.random() - 0.5) * 90, 3, look.stone[1], 0.4);
      if (v.kind === 'chilli' && Math.random() < 0.6) bit(x, y, 0, -20, 4, '#ffb01f', 0.35, 1);
    }
  }

  /** A plant whose pot has broken gets up on its roots and runs for home. */
  function drawRunners(dt) {
    runners = runners.filter((r) => r.x > -60 && r.x < W + 60);
    for (const r of runners) {
      const t = time - r.at;
      r.vy += 620 * dt;
      r.y += r.vy * dt;
      if (t > 0.75) r.vx = lerp(r.vx, r.away * 190, dt * 4);
      r.x += r.vx * dt;
      if (r.y > r.floor) { r.y = r.floor; r.vy = t > 0.75 ? -120 : 0; }
      const kick = Math.sin(time * 26) * (t > 0.75 ? 7 : 1);
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(r.x - 4, r.y - 8); ctx.lineTo(r.x - 4 + kick, r.y + 1);
      ctx.moveTo(r.x + 4, r.y - 8); ctx.lineTo(r.x + 4 - kick, r.y + 1);
      ctx.stroke();
      art.draw(ctx, r.plant, r.x, r.y - 28, { size: 0.72, turn: r.vx * 0.0012 + Math.sin(time * 13) * 0.1 });
      ctx.fillStyle = '#fff';
      ctx.lineWidth = 2;
      for (const dx of [-5, 5]) { ctx.beginPath(); ctx.arc(r.x + dx, r.y - 14, 4.4, 0, TAU); ctx.fill(); ctx.stroke(); }
      ctx.fillStyle = INK;
      for (const dx of [-5, 5]) { ctx.beginPath(); ctx.arc(r.x + dx + r.away * 1.6, r.y - 14, 1.8, 0, TAU); ctx.fill(); }
    }
  }

  // The kinds of bit: 0 a round drop, 1 a puff, 2 a shard, 3 a cloud of smell, 4 a leaf on the wind.
  function drawBits(dt) {
    let kept = 0;
    for (const b of bits) {
      b.life -= dt;
      if (b.life <= 0) continue;
      bits[kept++] = b;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      const left = b.life / b.max;
      if (b.kind === 0 || b.kind === 2) b.vy += 560 * dt;
      else if (b.kind !== 4) { b.vx *= 1 - dt * 3; b.vy *= 1 - dt * 3; }
      ctx.fillStyle = b.colour;
      if (b.kind === 2) {
        b.turn += dt * 9;
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.turn);
        ctx.strokeStyle = INK;
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(-b.r, b.r * 0.7); ctx.lineTo(b.r, b.r * 0.4); ctx.lineTo(-b.r * 0.2, -b.r); ctx.closePath();
        ctx.fill(); ctx.stroke();
        ctx.restore();
        continue;
      }
      const r = b.kind === 1 ? b.r * (0.4 + (1 - left) * 0.9) : b.kind === 3 ? b.r * (0.6 + (1 - left)) : b.r * Math.min(1, left * 2.5);
      if (b.kind) ctx.globalAlpha = b.kind === 3 ? 0.42 * Math.min(1, left * 2) : Math.min(1, left * 1.6) * (b.kind === 1 ? 0.8 : 1);
      ctx.beginPath();
      if (b.kind === 4) ctx.ellipse(b.x, b.y + Math.sin(time * 5 + b.turn) * 5, b.r * 1.6, b.r * 0.7, time * 3 + b.turn, 0, TAU);
      else ctx.arc(b.x, b.y, r, 0, TAU);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    bits.length = kept;
  }

  function drawStamps() {
    stamps = stamps.filter((m) => time - m.at < (m.up ? 1.5 : 0.75));
    for (const m of stamps) {
      const t = time - m.at;
      const pop = Math.min(1, t * 9);
      const size = (0.4 + pop * 0.6 + Math.max(0, 0.12 - Math.abs(t - 0.14)) * 1.6) / Math.sqrt(cam.z);
      if (m.up) { put(m.made, m.x, m.y - 16 - t * 26, size * 1.15); continue; }
      if (m.star && t < 0.3) {
        const r = (m.r * 1.2 + m.made.w * 0.42) * pop * size;
        ctx.fillStyle = '#fff';
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.beginPath();
        for (let i = 0; i < 20; i++) { const [turn, far] = [(i / 20) * TAU + m.at, i % 2 ? r * 0.72 : r]; ctx.lineTo(m.x + Math.cos(turn) * far * 1.15, m.y + Math.sin(turn) * far * 0.8); }
        ctx.closePath(); ctx.fill(); ctx.stroke();
      }
      put(m.made, m.x, m.y - t * 14, size);
    }
  }

  function drawBubbles(part, zoom, ox) {
    bubbles = bubbles.filter((b) => time < b.until);
    const size = 1.02 / cam.z / Math.max(base, 0.62);
    for (const b of bubbles) {
      const p = b.pot;
      const run = p.out && runners.find((r) => r.plant === p.plant);
      if (p.out && !run) continue;
      const { x, y } = run ?? between(p, p.id, part);
      const pop = Math.min(1, (time - b.at) * 8);
      const [w, h] = [b.made.w * size * pop, b.made.h * size * pop];
      const edge = 5 / cam.z;
      const [lo, hi] = [-ox / zoom + edge, (canvas.width - ox) / zoom - edge];
      const left = clamp(x - w / 2, lo, Math.max(lo, hi - w));
      const top = y - 98 - h - (b.pot.hp > 0 ? 6 : 0);
      ctx.drawImage(b.made.own, left, top, w, h);
      ctx.fillStyle = '#fff';
      ctx.strokeStyle = INK;
      ctx.lineWidth = 3 * size;
      const tip = clamp(x, left + 14, left + w - 14);
      ctx.beginPath(); ctx.moveTo(tip - 6, top + h - 4.4 * size); ctx.lineTo(tip, top + h + 12); ctx.lineTo(tip + 6, top + h - 4.4 * size);
      ctx.fill(); ctx.stroke();
    }
  }

  /** Gone over the top of the screen: an arrow says where it is. */
  function pointUp(v) {
    const top = cam.y - height / 2 / (base * cam.z) + 110 / (base * cam.z);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = INK;
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(v.x - 12, top + 16); ctx.lineTo(v.x + 12, top + 16); ctx.lineTo(v.x, top - 4); ctx.closePath(); ctx.fill(); ctx.stroke();
  }

  return {
    resize, load, before, event, draw, say, keepTrail,
    /** Whether the camera is still away from where a turn is played. */
    get away() { return cam.z > 1.08; },
    /** Where a pot is on the screen, in CSS pixels. */
    place: (p) => ({ x: width / 2 + (p.x - cam.x) * base * cam.z, y: height / 2 + (p.y - cam.y) * base * cam.z }),
  };
}
