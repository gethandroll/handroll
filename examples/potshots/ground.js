// The ground on the screen. The rules keep it as cells; here a painted skin is cut to those cells and given an outline,
// and only the part that changed is made again. Pieces that fall are cut from the same skin and take it along.
import { BRICK, CELL, GH, GRASS, GW, H, LEAF, SOIL, W, WOOD, random } from './garden.js';
import { INK, NIGHT, SIDES } from './art.js';

/** Pixels of the pictures here to a unit of the world, and to a cell. */
const SCALE = 2;
const PX = SCALE * CELL;
const EDGE = 4.5; // the outline, in those pixels
const AROUND = [[1, 0], [0.7, 0.7], [0, 1], [-0.7, 0.7], [-1, 0], [-0.7, -0.7], [0, -1], [0.7, -0.7]].map(([x, y]) => [x * EDGE, y * EDGE]);

const canvasOf = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h });
const rgb = [1, 3, 5].map((i) => parseInt(INK.slice(i, i + 2), 16));

export function createGround() {
  const skin = canvasOf(W * SCALE, H * SCALE);
  const out = canvasOf(W * SCALE, H * SCALE);
  const mask = canvasOf(GW, GH);
  const scrap = canvasOf(W * SCALE, H * SCALE);
  // For the small boxes a match changes: a browser may copy a canvas whole when it is drawn from and then drawn on.
  const small = canvasOf(420, 420);
  const smallPen = small.getContext('2d');
  /** The cells that changed since the last frame. */
  let stale = null;
  const [skinPen, pen, maskPen, scrapPen] = [skin, out, mask, scrap].map((c) => c.getContext('2d'));
  let tufts = [];
  let look;

  /** Writes a box of cells into the mask, as ink where `is` says so. */
  function stencil(grid, { x0, y0, x1, y1 }, is) {
    const [w, h] = [x1 - x0 + 1, y1 - y0 + 1];
    const image = maskPen.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const at = (y + y0) * GW + x + x0;
      const i = (y * w + x) * 4;
      [image.data[i], image.data[i + 1], image.data[i + 2]] = rgb;
      image.data[i + 3] = is ? (is(grid[at]) ? 255 : 0) : cover(grid, at, x + x0, y + y0);
    }
    maskPen.putImageData(image, x0, y0);
  }

  /** How solid a cell is drawn, from the nine around it: a slope of square cells then has a smooth edge and no stairs. */
  function cover(grid, at, x, y) {
    let n = 0;
    for (let dy = -1; dy < 2; dy++) for (let dx = -1; dx < 2; dx++) {
      const [cx, cy] = [Math.max(0, Math.min(GW - 1, x + dx)), y + dy];
      if (cy >= GH || (cy >= 0 && grid[cy * GW + cx])) n++;
    }
    return Math.max(0, Math.min(255, (n - 2.5) * 64));
  }

  /** Draws what `paint` paints, cut to the cells of one material, onto the skin. */
  function layer(grid, is, paint) {
    maskPen.clearRect(0, 0, GW, GH);
    stencil(grid, { x0: 0, y0: 0, x1: GW - 1, y1: GH - 1 }, is);
    scrapPen.globalCompositeOperation = 'source-over';
    scrapPen.clearRect(0, 0, scrap.width, scrap.height);
    scrapPen.save();
    scrapPen.scale(SCALE, SCALE);
    paint(scrapPen);
    scrapPen.restore();
    scrapPen.globalCompositeOperation = 'destination-in';
    // A little wide, so that no seam shows where two materials meet.
    scrapPen.drawImage(mask, -2, -2, W * SCALE + 4, H * SCALE + 4);
    scrapPen.globalCompositeOperation = 'source-over';
    skinPen.drawImage(scrap, 0, 0);
  }

  function paintSoil(ctx, dice) {
    ctx.fillStyle = look.soil;
    ctx.fillRect(0, 0, W, H);
    // Bands of deeper soil, like cut cake.
    ctx.fillStyle = look.deep;
    for (let band = 0; band < 4; band++) {
      const y = 420 + band * 92 + random(dice) * 20;
      const wave = random(dice) * 6;
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= W; x += 10) ctx.lineTo(x, y + Math.sin(x / 38 + wave) * 9);
      for (let x = W; x >= 0; x -= 10) ctx.lineTo(x, y + 30 + band * 5 + Math.sin(x / 31 + wave) * 7);
      ctx.fill();
    }
    for (let i = 0; i < 90; i++) {
      const [x, y, r] = [random(dice) * W, 340 + random(dice) * 410, 2.5 + random(dice) ** 3 * 11];
      ctx.fillStyle = look.stone[Math.floor(random(dice) * 3)];
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.3, r, random(dice) * 3, 0, 7);
      ctx.fill();
      if (r < 6) continue;
      ctx.fillStyle = '#ffffff66';
      ctx.beginPath();
      ctx.ellipse(x - r * 0.4, y - r * 0.4, r * 0.4, r * 0.22, -0.5, 0, 7);
      ctx.fill();
    }
    // Lost things: bones, a key, a teacup, a ball.
    ctx.lineCap = 'round';
    for (let i = 0; i < 7; i++) {
      ctx.save();
      ctx.translate(30 + random(dice) * (W - 60), 480 + random(dice) * 240);
      ctx.rotate(random(dice) * 6);
      LOST[i % LOST.length](ctx);
      ctx.restore();
    }
  }

  function paintBrick(ctx) {
    ctx.fillStyle = '#ffd0a6';
    ctx.fillRect(0, 0, W, H);
    for (let row = 0; row * 10 < H; row++)
      for (let x = (row % 2) * -9; x < W; x += 18) {
        ctx.fillStyle = (row * 7 + Math.round(x / 18) * 5) % 4 ? '#f04a24' : '#c92f1a';
        ctx.fillRect(x + 1, row * 10 + 1, 16, 8);
        ctx.fillStyle = '#ff8055';
        ctx.fillRect(x + 1, row * 10 + 1, 16, 2);
      }
  }

  function paintWood(ctx) {
    ctx.fillStyle = '#ffbf2e';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#d98200';
    ctx.lineWidth = 1.5;
    for (let y = 3; y < H; y += 4) { ctx.beginPath(); ctx.moveTo(0, y); for (let x = 0; x <= W; x += 20) ctx.lineTo(x, y + Math.sin(x / 9 + y) * 0.9); ctx.stroke(); }
  }

  /** Turf hangs over the top of the soil in drips. */
  function paintTurf(grid) {
    const drip = (x) => 11 + Math.sin(x / 5) * 2.5 + Math.sin(x / 2.3) * 1.8;
    for (const [colour, more] of [[look.blade, 3.5], [look.grass, 0]]) {
      skinPen.fillStyle = colour;
      for (let cx = 0; cx < GW; cx++)
        for (let cy = 1; cy < GH; cy++)
          if (grid[cy * GW + cx] === GRASS && grid[(cy - 1) * GW + cx] !== GRASS) skinPen.fillRect(cx * PX - 1, cy * PX - 4, PX + 2, (drip(cx * CELL) + more) * SCALE);
    }
  }

  function load(s, colours) {
    look = colours;
    const dice = { rng: s.seed ^ 0x1234 };
    const { grid } = s;
    skinPen.clearRect(0, 0, skin.width, skin.height);
    layer(grid, (c) => c && c !== WOOD && c !== BRICK && c !== LEAF, (ctx) => paintSoil(ctx, dice));
    paintTurf(grid);
    layer(grid, (c) => c === BRICK, paintBrick);
    layer(grid, (c) => c === WOOD, paintWood);
    // A match taken up again: where its cabbages grew is not kept, so theirs is a bed of leaves.
    if (grid.includes(LEAF)) layer(grid, (c) => c === LEAF, (ctx) => { for (let y = 0; y < H + 40; y += 44) for (let x = 0; x < W + 40; x += 44) { ctx.save(); ctx.translate(x + (y % 88) / 2, y); head(ctx, 34); ctx.restore(); } });
    tufts = [];
    for (let cx = 3; cx < GW - 3; cx += 3 + Math.floor(random(dice) * 6))
      for (let cy = 1; cy < GH; cy++)
        if (grid[cy * GW + cx] === GRASS && !grid[(cy - 1) * GW + cx]) {
          const bloom = random(dice);
          tufts.push({ cx, cy, bloom: bloom < 0.22 ? ['#ffffff', '#ff5fa2', '#ffd400', '#ff4b2b'][Math.floor(bloom * 18)] : null, high: 5 + random(dice) * 6 });
        }
    pen.clearRect(0, 0, out.width, out.height);
    touch({ x0: 0, y0: 0, x1: GW - 1, y1: GH - 1 });
    mend(s);
  }

  /** Notes that a box of cells changed. They are made again once a frame, by `mend`, however often they change in it. */
  function touch({ x0, y0, x1, y1 }) {
    stale = stale ? { x0: Math.min(stale.x0, x0), y0: Math.min(stale.y0, y0), x1: Math.max(stale.x1, x1), y1: Math.max(stale.y1, y1) } : { x0, y0, x1, y1 };
  }

  function mend({ grid }) {
    if (!stale) return;
    const near = { x0: Math.max(0, stale.x0 - 3), y0: Math.max(0, stale.y0 - 3), x1: Math.min(GW - 1, stale.x1 + 3), y1: Math.min(GH - 1, stale.y1 + 3) };
    stale = null;
    if (near.x0 > near.x1 || near.y0 > near.y1) return;
    stencil(grid, near);
    const [x, y, w, h] = [near.x0 * PX, near.y0 * PX, (near.x1 - near.x0 + 1) * PX, (near.y1 - near.y0 + 1) * PX];
    const [own, ownPen] = w <= small.width && h <= small.height ? [small, smallPen] : [scrap, scrapPen];
    ownPen.save();
    ownPen.clearRect(0, 0, w, h);
    ownPen.beginPath();
    ownPen.rect(0, 0, w, h);
    ownPen.clip();
    part(ownPen, x, y, w, h, -x, -y);
    ownPen.globalCompositeOperation = 'source-in';
    ownPen.drawImage(skin, x, y, w, h, 0, 0, w, h);
    ownPen.restore();

    pen.save();
    pen.beginPath();
    pen.rect(x, y, w, h);
    pen.clip();
    pen.clearRect(x, y, w, h);
    for (const [dx, dy] of AROUND) part(pen, x, y, w, h, dx, dy);
    for (const t of tufts) {
      if (t.cx * PX < x - 20 || t.cx * PX > x + w + 20 || t.cy * PX < y - 4 || t.cy * PX > y + h + 40) continue;
      if (grid[t.cy * GW + t.cx] !== GRASS || grid[(t.cy - 1) * GW + t.cx]) continue;
      tuft(pen, t);
    }
    pen.drawImage(own, 0, 0, w, h, x, y, w, h);
    pen.restore();
  }

  /** The mask, as large as the skin, near one box of it and moved a little. */
  function part(ctx, x, y, w, h, dx, dy) {
    const [sx, sy] = [Math.max(0, x / PX - 3), Math.max(0, y / PX - 3)];
    const [sw, sh] = [Math.min(GW - sx, w / PX + 6), Math.min(GH - sy, h / PX + 6)];
    ctx.drawImage(mask, sx, sy, sw, sh, sx * PX + dx, sy * PX + dy, sw * PX, sh * PX);
  }

  function tuft(ctx, { cx, cy, bloom, high }) {
    const [x, y] = [cx * PX, cy * PX + 4];
    ctx.lineCap = 'round';
    for (const [colour, wide] of [[INK, 9], [bloom ? look.blade : look.grass, 4]]) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = wide;
      ctx.beginPath();
      if (!bloom) for (const lean of [-7, 0, 7]) { ctx.moveTo(x + lean * 0.4, y); ctx.lineTo(x + lean, y - high - (lean ? 3 : 8)); }
      else { ctx.moveTo(x, y); ctx.lineTo(x, y - 18); }
      ctx.stroke();
    }
    if (!bloom) return;
    ctx.fillStyle = INK;
    ctx.beginPath(); ctx.arc(x, y - 22, 10, 0, 7); ctx.fill();
    ctx.fillStyle = bloom;
    ctx.beginPath(); ctx.arc(x, y - 22, 6.5, 0, 7); ctx.fill();
    ctx.fillStyle = bloom === '#ffd400' ? '#ff4b2b' : '#ffd400';
    ctx.beginPath(); ctx.arc(x, y - 22, 2.6, 0, 7); ctx.fill();
  }

  /** A loose piece as a picture of its own, with where it was. */
  function cut({ cells, box }) {
    const [w, h] = [box.x1 - box.x0 + 1, box.y1 - box.y0 + 1];
    const cutout = canvasOf(w + 4, h + 4);
    const cutPen = cutout.getContext('2d');
    const image = cutPen.createImageData(w + 4, h + 4);
    for (const c of cells) {
      const i = ((Math.floor(c / GW) - box.y0 + 2) * (w + 4) + (c % GW) - box.x0 + 2) * 4;
      [image.data[i], image.data[i + 1], image.data[i + 2]] = rgb;
      image.data[i + 3] = 255;
    }
    cutPen.putImageData(image, 0, 0);
    const plain = canvasOf((w + 4) * PX, (h + 4) * PX);
    const plainPen = plain.getContext('2d');
    plainPen.drawImage(cutout, 0, 0, plain.width, plain.height);
    plainPen.globalCompositeOperation = 'source-in';
    plainPen.drawImage(skin, -(box.x0 - 2) * PX, -(box.y0 - 2) * PX);
    const lined = canvasOf(plain.width, plain.height);
    const linedPen = lined.getContext('2d');
    for (const [dx, dy] of AROUND) linedPen.drawImage(cutout, dx, dy, plain.width, plain.height);
    linedPen.drawImage(plain, 0, 0);
    return { plain, lined, x: (box.x0 - 2) * CELL, y: (box.y0 - 2) * CELL, w: (w + 4) * CELL, h: (h + 4) * CELL };
  }

  /** The leaves of a cabbage that has swelled: rings of them, on the cells that are new. */
  function grow({ x, y, r, leaves }) {
    skinPen.save();
    skinPen.scale(SCALE, SCALE);
    skinPen.beginPath();
    for (const at of leaves) skinPen.rect((at % GW) * CELL - 0.5, Math.floor(at / GW) * CELL - 0.5, CELL + 1, CELL + 1);
    skinPen.clip();
    skinPen.translate(x, y);
    head(skinPen, r);
    skinPen.restore();
  }

  /** A head of cabbage: rings of leaves. */
  function head(ctx, r) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#1f7a10';
    ['#3cb81e', '#5fd02a', '#8dea3e', '#c1f96a'].forEach((colour, ring) => {
      const far = r * (1.05 - ring * 0.27);
      ctx.fillStyle = colour;
      for (let i = 0; i < 6 - ring; i++) {
        const turn = (i / (6 - ring)) * Math.PI * 2 + ring;
        ctx.beginPath();
        ctx.ellipse(Math.cos(turn) * far * 0.45, Math.sin(turn) * far * 0.45, far * 0.62, far * 0.5, turn, 0, 7);
        ctx.fill();
        ctx.stroke();
      }
    });
  }

  return {
    out, load, touch, mend, cut, grow,
    /** Puts a fallen piece's skin where it came down. */
    settle(picture, down) { skinPen.drawImage(picture.plain, picture.x * SCALE, (picture.y + down * CELL) * SCALE); },
  };
}

const LOST = [
  // A bone.
  (ctx) => { ctx.strokeStyle = '#fff'; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.stroke(); ctx.fillStyle = '#fff'; for (const [x, y] of [[-11, -3], [-11, 3], [11, -3], [11, 3]]) { ctx.beginPath(); ctx.arc(x, y, 4, 0, 7); ctx.fill(); } },
  // A key.
  (ctx) => { ctx.strokeStyle = '#ffd400'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.arc(-9, 0, 5, 0, 7); ctx.moveTo(-4, 0); ctx.lineTo(13, 0); ctx.lineTo(13, 6); ctx.moveTo(8, 0); ctx.lineTo(8, 5); ctx.stroke(); },
  // A teacup.
  (ctx) => { ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(-9, -7); ctx.lineTo(9, -7); ctx.quadraticCurveTo(8, 8, 0, 8); ctx.quadraticCurveTo(-8, 8, -9, -7); ctx.fill(); ctx.beginPath(); ctx.arc(10, -1, 4, 0, 7); ctx.stroke(); ctx.fillStyle = '#ff2f7d'; ctx.beginPath(); ctx.arc(-1, 0, 3, 0, 7); ctx.fill(); },
  // A ball.
  (ctx) => { ctx.fillStyle = '#ff4b2b'; ctx.beginPath(); ctx.arc(0, 0, 9, 0, 7); ctx.fill(); ctx.fillStyle = '#fff'; ctx.fillRect(-9, -2, 18, 4); },
];

// ---- what is behind ----

/** Where the picture of the background lies in the world. */
export const BACK = { x: -70, y: -1000, w: W + 140, h: 1000 + H, scale: 1.25 };

/** The sky, the hills and the two houses: made once for a time of day. */
export function backdrop(colours, seed, night = false) {
  const canvas = canvasOf(BACK.w * BACK.scale, BACK.h * BACK.scale);
  const ctx = canvas.getContext('2d', { alpha: false }); // nothing shows through the sky, so nothing under it is mixed in
  const dice = { rng: seed ^ 0x77 };
  ctx.scale(BACK.scale, BACK.scale);
  ctx.translate(-BACK.x, -BACK.y);
  const [left, right] = [BACK.x, BACK.x + BACK.w];
  ctx.fillStyle = colours.sky[0];
  ctx.fillRect(left, BACK.y, BACK.w, BACK.h);

  const [sx, sy, sr] = night ? [260, -40, 118] : [150 + random(dice) * 220, 20, 54];
  if (night) {
    ctx.fillStyle = '#fff7c9';
    for (let i = 0; i < 80; i++) { ctx.beginPath(); ctx.arc(left + random(dice) * BACK.w, BACK.y + random(dice) * 1240, 0.8 + random(dice) * 1.8, 0, 7); ctx.fill(); }
  } else {
    // Rays, as on a seed packet.
    ctx.fillStyle = colours.sky[1];
    for (let i = 0; i < 14; i++) {
      const turn = (i / 14) * Math.PI * 2 + 0.1;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(turn) * 1500, sy + Math.sin(turn) * 1500);
      ctx.lineTo(sx + Math.cos(turn + 0.22) * 1500, sy + Math.sin(turn + 0.22) * 1500);
      ctx.fill();
    }
  }
  ctx.fillStyle = colours.sun;
  ctx.beginPath(); ctx.arc(sx, sy, sr, 0, 7); ctx.fill();
  if (night) { ctx.fillStyle = '#ff8a0a'; for (const [x, y, r] of [[-40, -30, 22], [35, 20, 30], [-20, 55, 15], [50, -50, 12]]) { ctx.beginPath(); ctx.arc(sx + x, sy + y, r, 0, 7); ctx.fill(); } }

  ctx.fillStyle = colours.sky[2];
  hills(ctx, dice, left, right, 235, 34, 75);
  ctx.fillStyle = colours.far;
  hills(ctx, dice, left, right, 330, 30, 58);
  house(ctx, 0, colours, night);
  house(ctx, 1, colours, night);
  ctx.fillStyle = colours.near;
  // A hedge, all round tops.
  for (let x = left; x < right + 30; x += 26) { ctx.beginPath(); ctx.arc(x, 425 + Math.sin(x) * 7, 25, 0, 7); ctx.fill(); }
  ctx.fillRect(left, 425, BACK.w, H - 425);
  return canvas;
}

function hills(ctx, dice, left, right, y, high, long) {
  const at = random(dice) * 9;
  ctx.beginPath();
  ctx.moveTo(left, H);
  for (let x = left; x <= right; x += 8) ctx.lineTo(x, y + Math.sin(x / long + at) * high + Math.sin(x / (long * 0.43) + at * 2) * high * 0.4);
  ctx.lineTo(right, H);
  ctx.fill();
}

function house(ctx, side, colours, night) {
  const x = side ? W - 92 : -8;
  const { glaze, deep, light } = SIDES[side];
  const [wall, roof] = night ? ['#31209c', '#1a1066'] : [light, deep];
  ctx.save();
  ctx.translate(x, 0);
  ctx.fillStyle = roof;
  ctx.fillRect(side ? 14 : 66, 158, 18, 60);
  ctx.beginPath(); ctx.moveTo(-14, 262); ctx.lineTo(50, 178); ctx.lineTo(114, 262); ctx.fill();
  ctx.fillStyle = wall;
  ctx.fillRect(0, 262, 100, 220);
  for (const [wx, wy] of [[16, 284], [60, 284], [16, 346], [60, 346]]) {
    ctx.fillStyle = roof;
    ctx.fillRect(wx - 3, wy - 3, 30, 40);
    ctx.fillStyle = night ? '#ffd400' : '#fff7c9';
    ctx.fillRect(wx, wy, 24, 34);
    ctx.fillStyle = roof;
    ctx.fillRect(wx + 11, wy, 2, 34);
    ctx.fillRect(wx, wy + 15, 24, 2);
  }
  ctx.fillStyle = night ? roof : glaze;
  ctx.beginPath(); ctx.arc(50, 238, 15, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff';
  ctx.font = '900 21px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(SIDES[side].number, 50, 245.5);
  ctx.restore();
}

export { NIGHT, SOIL };
