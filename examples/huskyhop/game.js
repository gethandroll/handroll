// Husky Hop engine. World y grows downward, so climbing makes y more negative.
// The world is 360 units wide on every screen; a taller screen shows more of the climb.
const W = 360;
const GRAVITY = 1500;
const JUMP = 730;
const SPRING = 1220;
const MAX_VX = 340;
const PW = 64;
const HALF = 20; // player centre to feet

const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const TAU = Math.PI * 2;

function hex(c) { const n = parseInt(c.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function mix(a, b, t) { const A = hex(a), B = hex(b); return `rgb(${A.map((v, i) => Math.round(lerp(v, B[i], t))).join(',')})`; }

const SKY = [
  [0, '#0f1c44', '#2c3d78'],
  [4000, '#0b1436', '#22306a'],
  [9000, '#070d27', '#18224f'],
  [16000, '#03050f', '#0d1336'],
];
function sky(h) {
  for (let i = 0; i < SKY.length - 1; i++) {
    const [h0, t0, b0] = SKY[i], [h1, t1, b1] = SKY[i + 1];
    if (h <= h1) { const t = clamp((h - h0) / (h1 - h0), 0, 1); return [mix(t0, t1, t), mix(b0, b1, t)]; }
  }
  const last = SKY[SKY.length - 1];
  return [last[1], last[2]];
}

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
function ell(ctx, x, y, rx, ry, rot = 0) { ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, TAU); ctx.fill(); }
function tri(ctx, a, b, c, d, e, f) { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.lineTo(e, f); ctx.closePath(); ctx.fill(); }

function drawJetpack(ctx, x, y, flame) {
  ctx.save();
  ctx.translate(x, y);
  if (flame) {
    const f = 8 + Math.random() * 9;
    ctx.fillStyle = '#ff9f3a';
    tri(ctx, -7, 10, -4.5, 10 + f, -2, 10);
    tri(ctx, 2, 10, 4.5, 10 + f, 7, 10);
    ctx.fillStyle = '#ffe27a';
    tri(ctx, -6, 10, -4.5, 10 + f * 0.55, -3, 10);
    tri(ctx, 3, 10, 4.5, 10 + f * 0.55, 6, 10);
  }
  ctx.fillStyle = '#b9c4cf'; rr(ctx, -8, -10, 7, 20, 3.5); ctx.fill(); rr(ctx, 1, -10, 7, 20, 3.5); ctx.fill();
  ctx.fillStyle = '#eef3f8'; rr(ctx, -7, -8, 2, 14, 1); ctx.fill(); rr(ctx, 2, -8, 2, 14, 1); ctx.fill();
  ctx.fillStyle = '#e5484d'; rr(ctx, -8, -12, 7, 5, 2.5); ctx.fill(); rr(ctx, 1, -12, 7, 5, 2.5); ctx.fill();
  ctx.fillStyle = '#5b6672'; rr(ctx, -9, -2, 18, 4, 2); ctx.fill();
  ctx.restore();
}

function drawHusky(ctx, p) {
  const fur = '#5f6b78', dark = '#434d58', white = '#f7fafc', ink = '#1b232b';
  const up = p.vy < 0;
  ctx.save();
  ctx.translate(p.x, p.y);
  if (p.spin) ctx.rotate(p.spin * p.face);
  if (!p.alive) ctx.rotate(Math.PI * Math.min(1, p.deadT * 2));
  ctx.translate(0, HALF);
  ctx.scale(p.face / Math.sqrt(p.squash), p.squash);
  ctx.translate(0, -HALF);

  // tail
  ctx.lineCap = 'round';
  ctx.strokeStyle = fur;
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(-14, 2);
  ctx.quadraticCurveTo(-31, -2, -24, -16);
  ctx.quadraticCurveTo(-20, -23, -14, -16);
  ctx.stroke();
  ctx.fillStyle = white;
  ell(ctx, -14.5, -16.5, 4, 4);

  // legs
  const legY = up ? 7 : 10;
  const kick = up ? 4 : 0;
  for (const lx of [-12 - kick, -4 - kick, 6 + kick, 13 + kick]) {
    ctx.fillStyle = dark; rr(ctx, lx, legY, 6, 11, 3); ctx.fill();
    ctx.fillStyle = white; rr(ctx, lx, legY + 7, 6, 4, 2); ctx.fill();
  }

  // body
  ctx.fillStyle = fur; ell(ctx, 0, 4, 18, 11);
  ctx.fillStyle = white; ell(ctx, 3, 9, 14, 6);
  // collar
  ctx.fillStyle = '#e5484d'; rr(ctx, 6, -5, 5, 12, 2.5); ctx.fill();
  ctx.fillStyle = '#ffd24a'; ell(ctx, 9, 8, 2.4, 2.4);
  if (p.jet > 0) drawJetpack(ctx, -5, -8, true);

  // ears
  ctx.fillStyle = dark;
  tri(ctx, 7, -16, 9, -31, 16, -19);
  tri(ctx, 15, -19, 20, -31, 24, -15);
  ctx.fillStyle = '#f2b6b3';
  tri(ctx, 10, -19, 10.5, -27, 14, -19);
  tri(ctx, 17, -19, 19.5, -27, 21.5, -17);

  // head and mask
  ctx.fillStyle = fur; ell(ctx, 15, -9, 12, 11.5);
  ctx.fillStyle = white;
  ell(ctx, 18, -3, 9, 7.5);
  ell(ctx, 26, -4, 7, 5);
  ell(ctx, 20, -15.5, 2.6, 1.8);
  ctx.fillStyle = ink; ell(ctx, 32, -6, 2.8, 2.2);

  // eye
  if (p.alive) {
    ctx.fillStyle = ink; ell(ctx, 20, -10, 3.3, 3.3);
    ctx.fillStyle = '#62ccff'; ell(ctx, 20, -10, 2.5, 2.5);
    ctx.fillStyle = ink; ell(ctx, 20.7, -10, 1.15, 1.15);
    ctx.fillStyle = '#fff'; ell(ctx, 19.3, -11.1, 0.8, 0.8);
  } else {
    ctx.strokeStyle = ink; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(17.5, -12.5); ctx.lineTo(22.5, -7.5); ctx.moveTo(22.5, -12.5); ctx.lineTo(17.5, -7.5); ctx.stroke();
  }

  // tongue
  if (up && p.alive) { ctx.fillStyle = '#f27b8b'; ell(ctx, 27, 1.5, 2.8, 3.8); }
  ctx.restore();
}

function drawSquirrel(ctx, x, y, t, face, rot) {
  const c = '#b0652e', d = '#7d4520';
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(face, 1);
  const sway = Math.sin(t * 4) * 1.5;
  ctx.fillStyle = d; ell(ctx, -9, -6 + sway, 7, 12.5, -0.4);
  ctx.fillStyle = c; ell(ctx, -8.5, -7 + sway, 4.8, 10, -0.4);
  ctx.fillStyle = c; ell(ctx, 2, 3, 8, 9);
  ctx.fillStyle = '#f0d2a8'; ell(ctx, 4.5, 5, 4, 6);
  ctx.fillStyle = c; ell(ctx, 5, -8, 6.5, 6);
  tri(ctx, 1, -12, 3, -19, 6, -13);
  ctx.fillStyle = '#1b232b'; ell(ctx, 7.5, -9, 1.6, 1.8);
  ell(ctx, 11.3, -7, 1.2, 1);
  // acorn
  ctx.fillStyle = '#8a5a2b'; ell(ctx, 9, 1, 3, 3.6);
  ctx.fillStyle = '#5b3a1a'; ell(ctx, 9, -2, 3.4, 1.6);
  ctx.restore();
}

function boneShape(ctx, x, y) {
  ctx.beginPath();
  ctx.rect(x - 8, y - 3, 16, 6);
  for (const [cx, cy] of [[x - 9, y - 3], [x - 9, y + 3], [x + 9, y - 3], [x + 9, y + 3]]) {
    ctx.moveTo(cx + 3.8, cy);
    ctx.arc(cx, cy, 3.8, 0, TAU);
  }
}
function drawBone(ctx, x, y, rot) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = '#c99a5b'; boneShape(ctx, 1, 1.5); ctx.fill();
  ctx.fillStyle = '#fff3d6'; boneShape(ctx, 0, 0); ctx.fill();
  ctx.restore();
}

function drawPlat(ctx, p) {
  const { x, y, w } = p;
  ctx.save();
  if (p.broken) {
    ctx.globalAlpha = clamp(1 - p.fall * 1.6, 0, 1);
    ctx.translate(x + w / 2, y);
    ctx.rotate(p.fall * p.rot);
    ctx.translate(-(x + w / 2), -y);
  }
  if (p.type === 'crumble') {
    ctx.fillStyle = '#c9bca8'; rr(ctx, x, y + 2, w, 12, 6); ctx.fill();
    ctx.fillStyle = '#f1ece3'; rr(ctx, x, y, w, 11, 5.5); ctx.fill();
    ctx.strokeStyle = '#a8977f';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(x + 18, y + 1); ctx.lineTo(x + 24, y + 6); ctx.lineTo(x + 20, y + 11);
    ctx.moveTo(x + 44, y + 1); ctx.lineTo(x + 40, y + 7); ctx.lineTo(x + 46, y + 11);
    ctx.stroke();
  } else {
    const move = p.type === 'move';
    const top = move ? '#c9eeff' : '#ffffff';
    const bot = move ? '#3d9fd9' : '#9fd3ee';
    ctx.fillStyle = bot;
    for (let i = 9; i < w - 8; i += 13) {
      ctx.beginPath();
      ctx.moveTo(x + i, y + 11);
      ctx.lineTo(x + i + 3, y + 19 + ((i * 7) % 5));
      ctx.lineTo(x + i + 6, y + 11);
      ctx.fill();
    }
    const g = ctx.createLinearGradient(0, y, 0, y + 14);
    g.addColorStop(0, top);
    g.addColorStop(1, bot);
    ctx.fillStyle = g; rr(ctx, x, y, w, 14, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.95)'; rr(ctx, x + 5, y + 2, w - 10, 3, 1.5); ctx.fill();
  }
  if (p.spring) {
    const sx = p.x + p.spring.x;
    const ht = p.spring.t > 0 ? 18 : 9;
    ctx.strokeStyle = '#7d8995';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(sx + 2, y);
    const n = 4;
    for (let i = 1; i <= n; i++) ctx.lineTo(sx + (i % 2 ? 12 : 2), y - (ht * i) / n);
    ctx.stroke();
    ctx.fillStyle = '#e5484d'; rr(ctx, sx - 1, y - ht - 4, 16, 5, 2.5); ctx.fill();
  }
  if (p.jetpack) drawJetpack(ctx, p.x + p.jetpack.ox, p.y - 14, false);
  ctx.restore();
}

const FAR = [[0, 110], [50, 190], [110, 120], [180, 235], [250, 140], [310, 200], [360, 130]];
const NEAR = [[0, 60], [40, 120], [95, 50], [160, 150], [215, 70], [290, 135], [360, 55]];
function drawMountains(ctx, base, color, snow, peaks) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, base + 500);
  for (const [px, ph] of peaks) ctx.lineTo(px, base - ph);
  ctx.lineTo(W, base + 500);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = snow;
  for (let i = 1; i < peaks.length - 1; i++) {
    const [px, ph] = peaks[i], [ax, ah] = peaks[i - 1], [bx, bh] = peaks[i + 1];
    if (ph < ah || ph < bh) continue;
    const k = 0.3;
    ctx.beginPath();
    ctx.moveTo(lerp(px, ax, k), base - lerp(ph, ah, k));
    ctx.lineTo(px, base - ph);
    ctx.lineTo(lerp(px, bx, k), base - lerp(ph, bh, k));
    ctx.lineTo(lerp(px, bx, k * 0.5), base - lerp(ph, bh, k * 0.8));
    ctx.lineTo(px, base - lerp(ph, Math.min(ah, bh), k * 0.7));
    ctx.lineTo(lerp(px, ax, k * 0.5), base - lerp(ph, ah, k * 0.8));
    ctx.closePath();
    ctx.fill();
  }
}

export function createGame(canvas, hooks) {
  const ctx = canvas.getContext('2d');
  let H = 640, scale = 1, dpr = 1;
  let state = 'menu';
  let input = 0;
  let player, plats, treats, foes, particles, cam, cam0, lastCam, topY;
  let climb = 0, bonus = 0, treatCount = 0, deadT = 0, reported = false, time = 0;
  let lastScore = -1, lastTreats = -1;
  const flakes = Array.from({ length: 35 }, () => ({ x: Math.random() * W, y: Math.random() * 900, r: rand(1, 2.6), s: rand(18, 55), d: rand(0, TAU) }));
  const stars = Array.from({ length: 130 }, () => ({ x: Math.random() * W, y: Math.random(), r: rand(0.5, 1.5), tw: rand(0, 6) }));

  function sound(name) { if (state === 'play' && hooks.sound) hooks.sound(name); }

  function resize() {
    const cssH = window.innerHeight;
    const cssW = Math.min(window.innerWidth, Math.round(cssH * 0.62));
    canvas.parentElement.style.width = cssW + 'px';
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    scale = cssW / W;
    const oldH = H;
    H = cssH / scale;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    if (cam !== undefined && state === 'menu') reset();
    else if (cam !== undefined) { cam -= H - oldH; }
  }

  // 0 at the start, rising to 1 at a height of 14,000 units.
  function difficulty() { return clamp(-topY / 14000, 0, 1); }

  // Ledges are laid out a row at a time, just above the screen, as the climb goes up. The higher it gets, the wider the
  // gaps, and the more ledges move or crumble and squirrels wait on them.
  function spawnRow() {
    const d = difficulty();
    const gap = rand(38 + 55 * d, 62 + 70 * d);
    topY -= gap;
    const alt = -topY;
    const type = alt > 700 && Math.random() < 0.08 + 0.3 * d ? 'move' : 'ice';
    const p = {
      x: rand(0, W - PW), y: topY, w: PW, type,
      vx: type === 'move' ? (Math.random() < 0.5 ? -1 : 1) * rand(50 + 90 * d, 80 + 120 * d) : 0,
      broken: false, fall: 0, dy: 0, rot: 0,
    };
    plats.push(p);
    if (type === 'ice' && alt > 300 && Math.random() < 0.07) p.spring = { x: rand(8, PW - 22), t: 0 };
    else if (alt > 1200 && Math.random() < 0.028) p.jetpack = { ox: rand(14, PW - 14) };
    else if (alt > 1500 && Math.random() < 0.035 + 0.07 * d) foes.push({ plat: p, ox: rand(14, PW - 14), alive: true, t: Math.random() * 6, x: 0, y: 0, vy: 0, rot: 0 });
    if (Math.random() < 0.22) treats.push({ x: clamp(p.x + PW / 2 + rand(-70, 70), 16, W - 16), y: p.y - rand(40, 85), t: Math.random() * 6 });
    if (alt > 800 && Math.random() < 0.06 + 0.18 * d) {
      plats.push({ x: rand(0, W - PW), y: topY + gap * rand(0.3, 0.7), w: PW, type: 'crumble', vx: 0, broken: false, fall: 0, dy: 0, rot: 0 });
    }
  }

  function reset() {
    plats = []; treats = []; foes = []; particles = [];
    player = { x: W / 2, y: -HALF, vx: 0, vy: -JUMP, face: 1, squash: 1, spin: 0, alive: true, deadT: 0, jet: 0 };
    cam = cam0 = lastCam = -(H - 90);
    plats.push({ x: W / 2 - 42, y: 0, w: 84, type: 'base', vx: 0, broken: false, fall: 0, dy: 0, rot: 0 });
    topY = 0;
    climb = 0; bonus = 0; treatCount = 0; deadT = 0; reported = false;
    while (topY > cam - 220) spawnRow();
  }

  function puff(x, y, n, color, spread = 120) {
    for (let i = 0; i < n; i++) {
      const life = rand(0.35, 0.7);
      particles.push({ x, y, vx: rand(-spread, spread), vy: rand(-spread, spread * 0.2), life, max: life, r: rand(1.5, 3.5), color });
    }
  }

  function die() {
    if (!player.alive) return;
    player.alive = false;
    state = 'dead';
    deadT = 0;
    sound('fall');
    if (hooks.onDie) hooks.onDie();
  }

  function score() { return Math.floor(climb / 5) + bonus; }

  function update(dt) {
    time += dt;
    const pl = player;

    for (const p of plats) {
      if (p.vx) {
        p.x += p.vx * dt;
        if (p.x < 0) { p.x = 0; p.vx = -p.vx; } else if (p.x > W - p.w) { p.x = W - p.w; p.vx = -p.vx; }
      }
      if (p.broken) { p.fall += dt; p.dy += 900 * dt; p.y += p.dy * dt; }
      if (p.spring && p.spring.t > 0) p.spring.t -= dt;
    }

    if (state === 'play') {
      pl.vx = lerp(pl.vx, input * MAX_VX, 1 - Math.exp(-dt * 10));
      if (Math.abs(input) > 0.12) pl.face = input > 0 ? 1 : -1;
    } else {
      pl.vx *= Math.exp(-dt * 6);
      if (state === 'menu') pl.x = lerp(pl.x, W / 2, 1 - Math.exp(-dt * 4));
    }
    pl.x += pl.vx * dt;
    if (pl.x < -22) pl.x = W + 22; else if (pl.x > W + 22) pl.x = -22;

    const prevFeet = pl.y + HALF;
    pl.vy += GRAVITY * dt;
    if (pl.jet > 0 && pl.alive) {
      pl.jet -= dt;
      pl.vy = lerp(pl.vy, -1050, 1 - Math.exp(-dt * 5));
      pl.spin = 0;
      particles.push({ x: pl.x - 5 * pl.face + rand(-3, 3), y: pl.y + 6, vx: rand(-30, 30), vy: rand(150, 260), life: 0.35, max: 0.35, r: rand(2, 4), color: Math.random() < 0.5 ? '#ffb347' : '#ffe27a' });
    }
    pl.y += pl.vy * dt;
    const feet = pl.y + HALF;
    pl.squash = lerp(pl.squash, 1, 1 - Math.exp(-dt * 12));
    if (pl.spin) { pl.spin += dt * 11; if (pl.spin >= TAU) pl.spin = 0; }
    if (!pl.alive) pl.deadT += dt;

    // Coming down on a squirrel knocks it off and bounces the husky. Touching one any other way ends the run, unless the
    // husky has a jetpack.
    let stomped = false;
    if (pl.alive && pl.vy > 0) {
      for (const f of foes) {
        if (!f.alive) continue;
        const fx = f.plat.x + f.ox, top = f.plat.y - 24;
        if (Math.abs(pl.x - fx) < 22 && prevFeet <= top + 8 && feet >= top) {
          f.alive = false; f.x = fx; f.y = f.plat.y - 12; f.vy = -260;
          pl.y = top - HALF; pl.vy = -JUMP * 1.05; pl.squash = 0.7;
          bonus += 50; stomped = true;
          puff(fx, top + 6, 12, '#d9a06b');
          sound('stomp');
          break;
        }
      }
      if (!stomped) {
        for (const p of plats) {
          if (p.broken) continue;
          if (state === 'menu' && p.type !== 'base') continue;
          if (prevFeet <= p.y && feet >= p.y && pl.x + 14 > p.x && pl.x - 14 < p.x + p.w) {
            // A crumbling ledge breaks under the husky, who falls through it.
            if (p.type === 'crumble') {
              p.broken = true; p.rot = rand(-1.5, 1.5);
              puff(p.x + p.w / 2, p.y + 4, 14, '#f1ece3');
              sound('crunch');
              continue;
            }
            pl.y = p.y - HALF;
            pl.squash = 0.68;
            if (p.spring && Math.abs(pl.x - (p.x + p.spring.x + 7)) < 16) {
              pl.vy = -SPRING; p.spring.t = 0.3; pl.spin = 0.001;
              sound('spring');
            } else {
              pl.vy = -JUMP;
              sound('jump');
            }
            puff(pl.x, p.y, 6, '#ffffff', 70);
            break;
          }
        }
      }
    }

    if (pl.alive && !stomped) {
      for (const f of foes) {
        if (!f.alive) continue;
        const fx = f.plat.x + f.ox, fy = f.plat.y - 12;
        if (Math.abs(pl.x - fx) < 20 && Math.abs(pl.y - fy) < 24) {
          if (pl.jet > 0) {
            f.alive = false; f.x = fx; f.y = fy; f.vy = -100; bonus += 50;
            puff(fx, fy, 12, '#d9a06b');
            sound('stomp');
          } else { pl.vy = -280; die(); break; }
        }
      }
    }

    for (const f of foes) {
      f.t += dt;
      if (!f.alive) { f.vy += GRAVITY * dt; f.y += f.vy * dt; f.rot += dt * 8; }
    }

    if (pl.alive) {
      for (const p of plats) {
        if (!p.jetpack) continue;
        const jx = p.x + p.jetpack.ox, jy = p.y - 14;
        if (Math.abs(pl.x - jx) < 22 && Math.abs(pl.y - jy) < 28) {
          p.jetpack = null; pl.jet = 2.6;
          puff(jx, jy, 12, '#ffd24a', 90);
          sound('jet');
        }
      }
      for (const tr of treats) {
        if (tr.got) continue;
        if (Math.abs(pl.x - tr.x) < 22 && Math.abs(pl.y - tr.y) < 26) {
          tr.got = true; treatCount++; bonus += 25;
          puff(tr.x, tr.y, 10, '#ffe08a', 90);
          sound('treat');
        }
      }
    }

    // The camera only moves up. Falling below the bottom of the screen ends the run.
    if (state !== 'menu' && pl.alive) {
      const target = pl.y - H * 0.42;
      if (target < cam) cam = target;
      climb = Math.max(climb, -(pl.y + HALF));
      if (pl.y - HALF > cam + H) die();
    }

    // The game-over screen comes 0.9 s after the husky is out, so its tumble is seen.
    if (state === 'dead') {
      deadT += dt;
      if (!reported && deadT > 0.9) {
        reported = true;
        if (hooks.onGameOver) hooks.onGameOver({ score: score(), height: Math.floor(climb / 5), treats: treatCount });
      }
    }

    while (topY > cam - 220) spawnRow();
    const floor = cam + H + 80;
    plats = plats.filter((p) => p.y < floor);
    foes = foes.filter((f) => (f.alive ? f.plat.y < floor : f.y < floor));
    treats = treats.filter((t) => !t.got && t.y < floor);

    for (const q of particles) { q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 500 * dt; q.life -= dt; }
    particles = particles.filter((q) => q.life > 0);

    const dc = cam - lastCam;
    lastCam = cam;
    for (const f of flakes) {
      f.y += f.s * dt - dc * 0.5;
      f.x += Math.sin(time * 0.8 + f.d) * 12 * dt;
      if (f.y > H + 5) { f.y -= H + 10; f.x = Math.random() * W; }
      if (f.x < -5) f.x += W + 10; else if (f.x > W + 5) f.x -= W + 10;
    }

    const s = score();
    if (s !== lastScore || treatCount !== lastTreats) {
      lastScore = s; lastTreats = treatCount;
      if (hooks.onScore) hooks.onScore(s, treatCount);
    }
  }

  function draw() {
    const h = cam0 - cam;
    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, 0, 0);
    const [top, bot] = sky(h);
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, top);
    g.addColorStop(1, bot);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    ctx.fillStyle = '#ffffff';
    for (const s of stars) {
      const y = (((s.y * H + h * 0.03) % H) + H) % H;
      ctx.globalAlpha = 0.4 + 0.6 * Math.abs(Math.sin(time * 1.3 + s.tw));
      ctx.fillRect(s.x, y, s.r * 1.6, s.r * 1.6);
    }
    ctx.globalAlpha = 1;

    const mx = W - 78, my = 118 + Math.min(h * 0.01, 160);
    const glow = ctx.createRadialGradient(mx, my, 10, mx, my, 85);
    glow.addColorStop(0, 'rgba(255,248,220,.32)');
    glow.addColorStop(1, 'rgba(255,248,220,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(mx - 90, my - 90, 180, 180);
    ctx.fillStyle = '#fbf3d5'; ell(ctx, mx, my, 24, 24);
    ctx.fillStyle = 'rgba(190,180,150,.45)';
    ell(ctx, mx - 8, my - 6, 5, 5); ell(ctx, mx + 7, my + 7, 6.5, 6.5); ell(ctx, mx + 9, my - 10, 3, 3);

    const aa = clamp(0.75 + h / 8000, 0, 1);
    for (let b = 0; b < 3; b++) {
      const base = 190 + b * 60 + Math.sin(time * 0.3 + b) * 10;
      const ag = ctx.createLinearGradient(0, base - 55, 0, base + 35);
      const c = b === 1 ? '120,200,255' : '90,255,170';
      ag.addColorStop(0, `rgba(${c},0)`);
      ag.addColorStop(0.65, `rgba(${c},.42)`);
      ag.addColorStop(1, `rgba(${c},0)`);
      ctx.globalAlpha = aa;
      ctx.fillStyle = ag;
      ctx.beginPath();
      const wave = (x) => base + Math.sin(x / 55 + time * 0.5 + b * 2) * 18;
      ctx.moveTo(0, wave(0) - 55);
      for (let x = 20; x <= W; x += 20) ctx.lineTo(x, wave(x) - 55);
      for (let x = W; x >= 0; x -= 20) ctx.lineTo(x, wave(x) + 35);
      ctx.closePath();
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    const dc = cam - cam0;
    const t = clamp(h / 9000, 0, 1);
    const farBase = H - 30 - dc * 0.15;
    const nearBase = H + 30 - dc * 0.35;
    if (farBase - 240 < H) drawMountains(ctx, farBase, mix('#2e4180', '#1c2756', t), mix('#cfdcf5', '#aab6dc', t), FAR);
    if (nearBase - 160 < H) drawMountains(ctx, nearBase, mix('#1c2a5c', '#121a40', t), mix('#e8efff', '#c0caea', t), NEAR);

    ctx.save();
    ctx.translate(0, -cam);
    for (const p of plats) drawPlat(ctx, p);
    for (const tr of treats) drawBone(ctx, tr.x, tr.y + Math.sin(time * 3 + tr.t) * 3, Math.sin(time * 2 + tr.t) * 0.3);
    for (const f of foes) {
      if (f.alive) drawSquirrel(ctx, f.plat.x + f.ox, f.plat.y - 12, f.t, player.x > f.plat.x + f.ox ? 1 : -1, 0);
      else drawSquirrel(ctx, f.x, f.y, f.t, 1, f.rot);
    }
    for (const q of particles) {
      ctx.globalAlpha = clamp(q.life / q.max, 0, 1);
      ctx.fillStyle = q.color;
      ell(ctx, q.x, q.y, q.r, q.r);
    }
    ctx.globalAlpha = 1;
    drawHusky(ctx, player);
    ctx.restore();

    ctx.fillStyle = 'rgba(255,255,255,.85)';
    for (const f of flakes) ell(ctx, f.x, f.y, f.r, f.r);
  }

  // The game moves in steps of 1/120 s whatever the screen's rate, so a jump is as high on every phone. A frame plays the
  // whole number of steps nearest to the time since the last one and carries the rest over. It plays at most 50 ms, so a
  // return to the app does not leap ahead.
  const STEP = 1 / 120;
  let last = 0, owed = 0;
  function frame(ts) {
    requestAnimationFrame(frame);
    if (last && state !== 'paused') {
      owed += Math.min(0.05, (ts - last) / 1000);
      const steps = Math.max(0, Math.round(owed / STEP));
      owed -= steps * STEP;
      for (let i = 0; i < steps; i++) update(STEP);
    }
    last = ts;
    draw();
  }

  window.addEventListener('resize', resize);
  resize();
  reset();
  requestAnimationFrame(frame);

  return {
    start() { reset(); state = 'play'; lastScore = -1; },
    menu() { reset(); state = 'menu'; },
    pause() { if (state === 'play') state = 'paused'; },
    resume() { if (state === 'paused') { state = 'play'; last = 0; } },
    setInput(v) { input = clamp(v, -1, 1); },
    get state() { return state; },
  };
}
