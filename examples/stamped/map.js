// Draws a page of world.js on a canvas. Coasts are drawn no finer than the screen can show, so that the whole world and a
// single harbour both take a few milliseconds.
import { band, rosette } from './engrave.js';
import { PRINT, TEXT, printed } from './stamps.js';
import { lakes } from './atlas.js';
import { RING, placed, project, shownRing, toPage, toScreen, within } from './world.js';

export const COLOURS = {
  page: '#1c0258',
  deep: '#2607a8',
  sea: '#4a1cff',
  land: ['#ff2aa1', '#f0189b', '#ff4a8d', '#dc0f9a', '#ff3478'],
  been: '#c6ff00',
  lived: '#ffffff',
  want: '#ff8a00',
  line: '#2a0468',
};

// ---- paths, each made once for each fineness ----

/**
 * Points moved to a grid of `step`, those that fall together left out: a border shared by two places stays one line. `coast`:
 * to be drawn as a line, so without the sides where the map itself is cut. */
function traced(path, rings, step, coast = false) {
  for (const ring of rings) {
    let [px, py, n] = [NaN, NaN, 0];
    for (let i = 0; i < ring.length; i += 2) {
      const [x, y] = step ? [Math.round(ring[i] / step) * step, Math.round(ring[i + 1] / step) * step] : [ring[i], ring[i + 1]];
      if (x === px && y === py) continue;
      path[n++ && !(coast && ring.cuts?.has(i)) ? 'lineTo' : 'moveTo'](x, y);
      [px, py] = [x, y];
    }
    // The last point is the first one again, but for a ring drawn whole.
    if (n && !(coast && ring.cuts)) path.closePath();
  }
  return path;
}
/** How fine a scale needs its paths: 0, 1, 2 and so on, each three times finer. */
const fineness = (k) => Math.min(5, Math.max(0, Math.ceil(Math.log(k) / Math.log(3))));
const stepOf = (level) => (level === 5 ? 0 : 0.42 / 3 ** level);
function pathOf(part, level) {
  part.paths ??= [];
  return (part.paths[level] ??= traced(new Path2D(), part.rings, stepOf(level)));
}
function coastOf(part, level) {
  if (!part.rings.some((ring) => ring.cuts)) return pathOf(part, level);
  part.coasts ??= [];
  return (part.coasts[level] ??= traced(new Path2D(), part.rings, stepOf(level), true));
}

/** The great lakes of a page, as parts of its charts. */
const watersOf = (page) =>
  lakes.flatMap((ring) =>
    page.charts.flatMap((of, chart) => {
      const line = [];
      let seen = true;
      for (let i = 0; i < ring.length; i += 2) {
        const [x, y, near] = project(of, ring[i], ring[i + 1]);
        if (!of.flat && near < Math.cos((of.reach * Math.PI) / 180)) seen = false;
        line.push(x, y);
      }
      if (!seen) return [];
      const xs = line.filter((_, i) => i % 2 === 0);
      const ys = line.filter((_, i) => i % 2);
      return [{ chart, rings: [line], box: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }];
    }),
  );

// ---- the engraving under and round the charts ----

/** The paper a page lies on, the bands woven round its charts, and the flowers in its seas. */
function engraved(page) {
  if (page.engraving) return page.engraving;
  const { W, H, charts } = page;
  const back = new Path2D();
  rosette(back, W * 0.86, H * 0.985, 150, { loops: 17, turns: 6, dent: 0.32, rings: 3 });
  rosette(back, W * 0.02, H * 0.6, 120, { loops: 13, turns: 5, dent: 0.36, rings: 3 });
  rosette(back, W * 1.02, H * 0.02, 130, { loops: 15, turns: 4, dent: 0.4, rings: 3 });
  rosette(back, W * -0.02, 0, 110, { loops: 11, turns: 4, dent: 0.36, rings: 3 });
  page.engraving = { back, bands: [], wide: [], seas: [], waters: watersOf(page) };
  if (page.flat) {
    // Where the oceans are widest, and none across the seam: the page goes on there.
    const sea = new Path2D();
    for (const [x, y, r] of [[0.1, 0.62, 120], [0.42, 0.78, 105], [0.7, 0.72, 110], [0.36, 0.3, 80], [0.9, 0.5, 90]]) rosette(sea, W * x, H * y, r, { loops: 23, turns: 8, dent: 0.36, rings: 1 });
    page.engraving.seas.push(sea);
    // A hem along the top and the foot of the map.
    for (const [list, high, long] of [[page.engraving.bands, 4, 14], [page.engraving.wide, 8, 34]]) {
      const hem = new Path2D();
      const n = Math.round(W / long);
      for (const y of [-high - 1, H + high + 1])
        for (let s = 0; s < 4; s++)
          for (let i = 0; i <= n * 10; i++) hem[i ? 'lineTo' : 'moveTo']((W * i) / (n * 10), y + high * Math.sin((Math.PI * 2 * i) / 10 + (s * Math.PI) / 2));
      list.push(hem);
    }
    return page.engraving;
  }
  for (const of of charts) {
    page.engraving.bands.push(band(new Path2D(), of.x, of.y, of.r + 0.6, of.r + (of.r > 100 ? 8 : 6), { lobes: Math.round(of.r / 2.4), strands: 4, steps: 4 }));
    page.engraving.wide.push(band(new Path2D(), of.x, of.y, of.r + 1, of.r + (of.r > 100 ? 15 : 11), { lobes: Math.round(of.r / 8), strands: 6, steps: 6 }));
    page.engraving.seas.push(rosette(new Path2D(), of.x, of.y, of.r * 1.02, { loops: 36, turns: 13, dent: 0.36, rings: 1 }));
  }
  return page.engraving;
}

const patterns = new Map();
/** A small drawing that repeats, made for a scale between 1 and 2 and halved or doubled for others. */
function pattern(ctx, name, view) {
  let tile = patterns.get(name);
  if (!tile) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 48;
    const c = canvas.getContext('2d');
    c.lineWidth = 1.5;
    if (name === 'sea') {
      c.strokeStyle = 'rgb(190 160 255 / 0.3)';
      for (const y of [-12, 0, 12, 24, 36, 48]) {
        c.beginPath();
        c.moveTo(-24, y);
        for (let i = -1; i < 4; i++) c.bezierCurveTo(i * 24 + 8, y - 7, i * 24 + 16, y + 7, i * 24 + 24, y);
        c.stroke();
      }
    } else {
      c.strokeStyle = name === 'want' ? 'rgb(120 20 0 / 0.42)' : name === 'open' ? '#fff' : name === 'been' ? 'rgb(30 90 0 / 0.26)' : 'rgb(255 255 255 / 0.17)';
      c.lineWidth = name === 'land' || name === 'been' ? 1.4 : 4;
      const gap = name === 'land' || name === 'been' ? 6 : 12;
      c.beginPath();
      for (let i = -48; i <= 48; i += gap) {
        c.moveTo(i, name === 'been' ? 0 : 48);
        c.lineTo(i + 48, name === 'been' ? 48 : 0);
      }
      c.stroke();
    }
    tile = canvas;
    patterns.set(name, tile);
  }
  const p = ctx.createPattern(tile, 'repeat');
  // The canvas is drawn in units of the page, so the tile is made as many of those as it has pixels.
  const near = view.k / 2 ** Math.floor(Math.log2(view.k / view.fit)) / view.fit;
  p.setTransform(new DOMMatrix().scale((near * 0.5) / view.k));
  return p;
}

// ---- where the stamps go ----

const sees = (view, [a, b, c, d]) => {
  const reach = Math.hypot(view.w, view.h) / 2 / view.k;
  return a < view.x + reach && c > view.x - reach && b < view.y + reach && d > view.y - reach;
};
/** The flat map goes round: how far aside each copy of it lies that can be seen. */
const copies = (view) => (view.page.flat ? [-view.page.W, 0, view.page.W].filter((dx) => sees(view, [dx, 0, dx + view.page.W, view.page.H])) : [0]);
/** Draws on in units of the page. */
function onPage(ctx, view, ratio) {
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.translate(view.w / 2, view.h / 2);
  ctx.rotate(view.turn);
  ctx.scale(view.k, view.k);
  ctx.translate(-view.x, -view.y);
}

/** How large stamps are on the map: small seals on the whole world, to be read when near. */
const stampSize = (view) => Math.min(96, Math.max(24, 25 * Math.min(1.4, view.fit) + 15 * Math.log2(view.k / view.fit)));
const SMALL = 22; // no stamp on the map is smaller than this
const GRAIN = 4; // pixels of the screen to one of the sketch below

let sketch;
/** A small sketch of what is on the screen: 1 where there is land, 2 where there is a stamped place that a stamp would hide. */
function covered(view, marks, size) {
  const [w, h] = [Math.ceil(view.w / GRAIN), Math.ceil(view.h / GRAIN)];
  sketch ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  sketch.canvas.width = w;
  sketch.canvas.height = h;
  const level = fineness(view.k / GRAIN);
  onPage(sketch, view, 1 / GRAIN);
  sketch.lineWidth = GRAIN / view.k;
  const late = [];
  for (const dx of copies(view)) {
    sketch.save();
    sketch.translate(dx, 0);
    sketch.fillStyle = sketch.strokeStyle = '#f00';
    for (const spot of view.page.spots)
      for (const part of spot.parts) {
        if (!sees({ ...view, x: view.x - dx }, part.box)) continue;
        if (marks.get(spot.code)?.mark && spot.size * view.k < size * 4) late.push([dx, part]);
        else sketch.fill(pathOf(part, level), 'evenodd');
      }
    sketch.restore();
  }
  sketch.fillStyle = sketch.strokeStyle = '#0f0';
  for (const [dx, part] of late) {
    sketch.save();
    sketch.translate(dx, 0);
    sketch.fill(pathOf(part, level), 'evenodd');
    // A small island is less than a pixel of the sketch.
    sketch.stroke(pathOf(part, level));
    sketch.restore();
  }
  const { data } = sketch.getImageData(0, 0, w, h);
  return (x, y, side) => {
    let [land, own, n] = [0, 0, 0];
    for (let j = Math.floor((y - side / 2) / GRAIN); j <= (y + side / 2) / GRAIN; j++)
      for (let i = Math.floor((x - side / 2) / GRAIN); i <= (x + side / 2) / GRAIN; i++) {
        n++;
        if (i < 0 || j < 0 || i >= w || j >= h) continue;
        if (data[(j * w + i) * 4 + 1] > 90) own++;
        else if (data[(j * w + i) * 4] > 90) land++;
      }
    return [land / n, own / n];
  };
}

/**
 * Which stamps are put on the map, and where. A stamp never hides the land it is for: it lies on it where there is land to
 * be seen all round it, or else beside it, at sea if it can, with a line to it. For the rest their own green is the sign
 * until the map is nearer. `first`: the stamp put down last, before which others make way.
 */
export function laidOut(view, marks, first) {
  const size = stampSize(view);
  const out = [];
  const free = (x, y, side) => out.every((o) => Math.abs(o.x - x) > (o.size + side) * 0.46 || Math.abs(o.y - y) > (o.size + side) * 0.42);
  const list = [...marks.values()]
    .filter((m) => m.mark !== 'want')
    .map((mark) => {
      const spot = placed(view.page, mark);
      const [x, y] = toScreen(view, spot.x, spot.y);
      return { mark, spot, x, y, room: spot.room * view.k };
    })
    .filter(({ x, y }) => x > -size && y > -size && x < view.w + size && y < view.h + size)
    .sort((a, b) => (b.mark.key === first) - (a.mark.key === first) || b.room - a.room || (a.mark.key < b.mark.key ? -1 : 1));
  const aside = [];
  for (const one of list) {
    const { mark, x, y, room } = one;
    const side = Math.min(size, room * 1.5);
    if (side >= SMALL && free(x, y, side)) out.push({ mark, x, y, size: side });
    else aside.push(one);
  }
  // Many lines across a whole world would be a tangle.
  const most = list.length > 24 && view.k < view.fit * 2 ? 0 : 14;
  if (!aside.length || !most) return out;
  const [ox, oy] = view.over ?? [0, 0]; // the drawing goes on this far beyond the screen, where nobody sees a stamp
  const under = covered(view, marks, size);
  const lines = [];
  const side_ = ([ax, ay], [bx, by], [cx, cy]) => (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0;
  const cross = (a, b, [c, d]) => side_(a, b, c) !== side_(a, b, d) && side_(c, d, a) !== side_(c, d, b);
  for (const { mark, spot, x, y } of aside) {
    if (lines.length === most) break;
    if (x < ox || y < oy || x > view.w - ox || y > view.h - oy) continue;
    const side = Math.max(SMALL + 4, size * 0.86);
    const [left, top] = [ox + side * 0.6, oy + side * 0.6];
    const reach = side * 0.62 + Math.min(18, (spot.size * view.k) / 2);
    let best = null;
    let least = 0.62; // no worse than this: mostly over land of others
    for (const more of [4, 14, 28, 44, 62])
      for (let i = 0; i < 16; i++) {
        const [cx, cy] = [x + (reach + more) * Math.cos((Math.PI * i) / 8), y + (reach + more) * Math.sin((Math.PI * i) / 8)];
        if (cx < left || cy < top || cx > view.w - left || cy > view.h - top || !free(cx, cy, side)) continue;
        const [land, own] = under(cx, cy, side * 0.95);
        const cost = land * 0.6 + more / 160 + (lines.some((l) => cross([x, y], [cx, cy], l)) ? 0.4 : 0);
        if (own < 0.03 && cost < least) [best, least] = [[cx, cy], cost];
      }
    if (!best) continue;
    lines.push([[x, y], best]);
    out.push({ mark, x: best[0], y: best[1], size: side, from: [x, y] });
  }
  return out;
}

/** One stamp of `laidOut`. `coming`: how far it has come down, from 0 to 1; `flat`: it fades in and does not move. */
export function putDown(ctx, { mark, x, y, size, from }, ratio, coming = 1, flat = false) {
  if (from) {
    ctx.globalAlpha = coming;
    ctx.lineCap = 'round';
    for (const [colour, wide] of [[COLOURS.line, 4], ['#fff', 1.6]]) {
      ctx.strokeStyle = colour;
      ctx.lineWidth = wide;
      ctx.beginPath();
      ctx.moveTo(...from);
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    // Its end has the colour of the land it is for, which may be too small to be seen.
    ctx.beginPath();
    ctx.arc(...from, 3.4, 0, 7);
    ctx.fillStyle = COLOURS[mark.mark];
    ctx.strokeStyle = COLOURS.line;
    ctx.fill();
    ctx.stroke();
  }
  const print = printed(mark, size * ratio, { rough: size < 52, paper: true });
  const side = size * PRINT * (flat ? 1 : landed(coming));
  ctx.globalAlpha = flat ? coming : Math.min(1, coming * 4);
  ctx.drawImage(print, x - side / 2, y - side / 2, side, side);
  ctx.globalAlpha = 1;
}

// ---- drawing ----

/** Whether a point of the screen is on a place's own land, so that its name is not read as its neighbour's. */
const onLand = (view, spot, sx, sy) => {
  const [x, y] = toPage(view, sx, sy);
  return spot.parts.some((part) => part.chart === spot.home && within(part.rings, view.page.flat ? spot.x + ((x - spot.x) % view.page.W) : x, y));
};
/** Names, once the map is near enough for them: each where its place has room for it, none over a stamp or another name. */
function named(ctx, view, stamps, stars) {
  if (view.k < view.fit * 1.7) return;
  const taken = [...stamps.map(({ x, y, size }) => [x - size * 0.5, y - size * 0.45, x + size * 0.5, y + size * 0.45]), ...stars.map(([x, y, r]) => [x - r, y - r, x + r, y + r])];
  // A stamp large enough to be read says the name itself.
  const said = new Set(stamps.filter((s) => s.size >= 52).map((s) => s.mark.key));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  const list = view.page.spots.filter((s) => !said.has(s.code)).map((spot) => [spot, ...toScreen(view, spot.x, spot.y)]).filter(([, x, y]) => x > -40 && y > -20 && x < view.w + 40 && y < view.h + 20);
  for (const [spot, x, y] of list.sort(([a], [b]) => b.size - a.size)) {
    const across = spot.wide * view.k;
    const ring = shownRing(spot, view.k);
    if (!ring && across < 26) continue;
    let size = ring ? 12 : Math.min(17, Math.max(12, across / 7));
    ctx.font = `600 ${size}px ${TEXT}`;
    const words = spot.name.split(' ');
    const lines = !ring && words.length > 1 && ctx.measureText(spot.name).width > across ? [words.slice(0, Math.ceil(words.length / 2)).join(' '), words.slice(Math.ceil(words.length / 2)).join(' ')] : [spot.name];
    const wide = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (!ring && wide > across * 1.3) continue;
    // Under its ring, on its land, or a little above or below a stamp that lies there.
    for (const down of ring ? [RING + 8, -RING - 8] : [0, -size * 1.6, size * 1.6].filter((d) => !d || onLand(view, spot, x, y + d))) {
      const box = [x - wide / 2 - 2, y + down - (size * lines.length) / 2, x + wide / 2 + 2, y + down + (size * lines.length) / 2];
      if (taken.some((t) => t[0] < box[2] && t[2] > box[0] && t[1] < box[3] && t[3] > box[1])) continue;
      taken.push(box);
      ctx.strokeStyle = COLOURS.line;
      ctx.fillStyle = '#fff';
      ctx.lineWidth = 3.5;
      lines.forEach((l, i) => {
        const at = y + down + (i - (lines.length - 1) / 2) * size;
        ctx.strokeText(l, x, at);
        ctx.fillText(l, x, at);
      });
      break;
    }
  }
}

/**
 * `marks`: what the person has marked, by key: { key, mark, name, short, year, at }. `stamps`: as `laidOut` gives them.
 * `without`: a stamp left out, as it is still coming down. `rings`: with the rings and names that a finger needs.
 */
export function drawMap(ctx, view, marks, { ratio = 1, stamps = [], without, rings = true } = {}) {
  const { k, w, h, page } = view;
  const { back: paper, bands, wide, seas, waters } = engraved(page);
  ctx.save();
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = COLOURS.page;
  ctx.fillRect(0, 0, w, h);
  onPage(ctx, view, ratio);
  const px = 1 / k;
  const near = k / (page.flat ? 1 : view.fit);
  ctx.lineJoin = 'round';
  if (k * page.H < h * 4) {
    ctx.strokeStyle = 'rgb(196 0 255 / 0.5)';
    ctx.lineWidth = 0.55;
    ctx.stroke(paper);
  }
  const level = fineness(k);
  for (const dx of copies(view)) {
    ctx.save();
    ctx.translate(dx, 0);
    const from = { ...view, x: view.x - dx };
    page.charts.forEach((of, chart) => drawChart(ctx, from, marks, { of, chart, level, px, near, bands, wide, seas, waters }));
    ctx.restore();
  }
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);

  for (const spot of page.spots) {
    const mark = marks.get(spot.code)?.mark;
    const ring = rings && shownRing(spot, k);
    // A stamped place too small to be seen has a dot of its colour in any case.
    if (!ring && !(mark && spot.size * k < (rings ? 6 : 3))) continue;
    const [sx, sy] = toScreen(view, spot.x, spot.y);
    if (sx < -20 || sy < -20 || sx > w + 20 || sy > h + 20) continue;
    ctx.beginPath();
    ctx.arc(sx, sy, ring ? RING - 2 : rings ? 3.6 : 1.8, 0, 7);
    ctx.fillStyle = mark ? COLOURS[mark] : 'rgb(28 2 88 / 0.35)';
    ctx.fill();
    ctx.strokeStyle = mark ? COLOURS.line : '#fff';
    ctx.lineWidth = rings ? 1.6 : 0.7;
    ctx.stroke();
    if (mark) continue;
    ctx.beginPath();
    ctx.arc(sx, sy, 2, 0, 7);
    ctx.fillStyle = '#ff5ab8';
    ctx.fill();
  }

  const stars = [];
  for (const mark of marks.values()) {
    if (mark.mark !== 'want') continue;
    const spot = placed(page, mark);
    const [sx, sy] = toScreen(view, spot.x, spot.y);
    if (mark.short && spot.room * k < 9) continue;
    stars.push([sx, sy, mark.short ? Math.min(12, spot.room * k * 0.6) : 7]);
    star(ctx, ...stars.at(-1));
  }
  if (rings) named(ctx, view, stamps, stars);
  // Lines first, so that none lies over a stamp.
  const drawn = stamps.filter((one) => one.mark.key !== without);
  for (const one of drawn.filter((s) => s.from)) putDown(ctx, one, ratio);
  for (const one of drawn.filter((s) => !s.from)) putDown(ctx, one, ratio);
  ctx.restore();
}

function drawChart(ctx, view, marks, { of, chart, level, px, near, bands, wide, seas, waters }) {
  const { k, page } = view;
  const { W, H } = page;
  if (!of.flat && !sees(view, [of.x - of.r - 16, of.y - of.r - 16, of.x + of.r + 16, of.y + of.r + 16])) return;
  if (near < 12) {
    ctx.lineWidth = 0.5;
    ctx.strokeStyle = '#ff2aa1';
    ctx.stroke(wide[chart]);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 0.55;
    ctx.stroke(bands[chart]);
  }
  ctx.save();
  ctx.beginPath();
  let light;
  if (of.flat) {
    // A hair wider than the map, so that no seam is seen between two copies of it.
    ctx.rect(-px, 0, W + 2 * px, H);
    light = ctx.createLinearGradient(0, 0, 0, H);
    light.addColorStop(0, COLOURS.deep);
    light.addColorStop(0.3, '#5a28ff');
    light.addColorStop(0.65, COLOURS.sea);
    light.addColorStop(1, COLOURS.deep);
  } else {
    ctx.arc(of.x, of.y, of.r, 0, 7);
    light = ctx.createRadialGradient(of.x - of.r * 0.3, of.y - of.r * 0.4, of.r * 0.1, of.x, of.y, of.r);
    light.addColorStop(0, '#6a35ff');
    light.addColorStop(0.55, COLOURS.sea);
    light.addColorStop(1, COLOURS.deep);
  }
  ctx.fillStyle = light;
  ctx.fill();
  ctx.clip();
  ctx.fillStyle = pattern(ctx, 'sea', view);
  if (of.flat) ctx.fillRect(0, 0, W, H);
  else ctx.fillRect(of.x - of.r, of.y - of.r, of.r * 2, of.r * 2);
  if (near < 6) {
    ctx.strokeStyle = 'rgb(255 120 240 / 0.28)';
    ctx.lineWidth = 0.4;
    ctx.stroke(seas[chart]);
  }
  const shown = [];
  page.spots.forEach((spot, i) => {
    for (const part of spot.parts) if (part.chart === chart && sees(view, part.box)) shown.push([part, i, marks.get(spot.code)?.mark]);
  });
  // The coast's glow lies under every land, so that it is only seen on the water.
  const coast = new Path2D();
  for (const [part] of shown) coast.addPath(coastOf(part, level));
  ctx.strokeStyle = 'rgb(255 190 255 / 0.5)';
  ctx.lineWidth = Math.min(5, 2 + near * 0.4) * px;
  ctx.stroke(coast);
  for (const [part, i, mark] of shown) {
    ctx.fillStyle = mark ? COLOURS[mark] : COLOURS.land[(i * 7 + (i >> 3)) % 5];
    ctx.fill(pathOf(part, level), 'evenodd');
  }
  const lined = (name, is) => {
    const some = shown.filter(([, , mark]) => is(mark));
    if (!some.length) return;
    ctx.fillStyle = pattern(ctx, name, view);
    for (const [part] of some) ctx.fill(pathOf(part, level), 'evenodd');
  };
  lined('land', (m) => !m);
  lined('been', (m) => m === 'been' || m === 'lived');
  lined('want', (m) => m === 'want');
  ctx.strokeStyle = COLOURS.line;
  ctx.lineWidth = Math.min(1.5, 0.45 + near * 0.12) * px;
  ctx.stroke(coast);
  for (const area of page.undecided)
    for (const part of area.parts) {
      if (part.chart !== chart || !sees(view, part.box)) continue;
      ctx.fillStyle = '#8f3fe0';
      ctx.fill(pathOf(part, level));
      ctx.fillStyle = pattern(ctx, 'open', view);
      ctx.fill(pathOf(part, level));
      ctx.stroke(pathOf(part, level));
    }
  ctx.fillStyle = COLOURS.sea;
  for (const part of waters) if (part.chart === chart && (part.box[2] - part.box[0]) * k > 3 && sees(view, part.box)) ctx.fill(pathOf(part, level));
  ctx.restore();
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  if (of.flat) {
    ctx.moveTo(0, 0);
    ctx.lineTo(W, 0);
    ctx.moveTo(0, H);
    ctx.lineTo(W, H);
  } else ctx.arc(of.x, of.y, of.r, 0, 7);
  ctx.stroke();
}

/** Where the keys aim: a cross in the middle. */
export function drawCross(ctx, x, y) {
  ctx.lineWidth = 6;
  for (const colour of [COLOURS.line, '#fff']) {
    ctx.strokeStyle = colour;
    ctx.beginPath();
    ctx.arc(x, y, 15, 0, 7);
    for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.moveTo(x + a * 8, y + b * 8);
      ctx.lineTo(x + a * 24, y + b * 24);
    }
    ctx.stroke();
    ctx.lineWidth = 2.5;
  }
}

/** A stamp comes down fast from above, presses a little and springs back. */
const landed = (t) => (t < 0.45 ? 2.6 - 1.72 * (t / 0.45) ** 2 : t < 0.7 ? 0.88 + 0.2 * ((t - 0.45) / 0.25) : 1.08 - 0.08 * ((t - 0.7) / 0.3));

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI * i) / 5;
    const d = i % 2 ? r * 0.45 : r;
    ctx.lineTo(x + d * Math.sin(a), y - d * Math.cos(a));
  }
  ctx.closePath();
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = COLOURS.line;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fill();
}
