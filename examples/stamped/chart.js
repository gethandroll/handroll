// The map on the screen: fingers, wheel and keys move it, and a tap is told apart from a pan and a pinch.
//
// The map is drawn with all its engraving on a sheet a little larger than the screen, and while it moves that sheet is
// moved, by the part of the browser that also scrolls pages: a slow phone could not draw it again sixty times a second.
// Under it lies the whole world, for what the sheet does not reach. When the map stands still the sheet is drawn anew.
// The canvas on top holds only a stamp coming down and the cross of the keys, and hears the fingers.
import { drawCross, drawMap, laidOut, putDown } from './map.js';
import { centred, furthest, globe, pageOf, panned, placed, tapped, toPage, toScreen, whole, zoomed } from './world.js';

const SLOP = 9; // a finger that moved further than this was moving the map
const TWICE = 280; // a second tap within this many milliseconds zooms, and takes the first one back

/**
 * `kind`: which map it opens with, 'flat' or 'seals'. `tap(what)`: a tap on something, as world.js reads it. It is answered at once with a function that makes it count,
 * called when no second tap has come (`count`), and one that takes back what was shown of it (`undo`), or with null when it
 * does nothing. `own`: what of the person's own a point is on, given the view and the stamps now on the map.
 */
export function createChart(canvas, { kind, marks, tap, own, moved }) {
  const ctx = canvas.getContext('2d');
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let ratio = 1;
  let view = null;
  let asked = false;
  let flight = null; // { from, to, at, ms }
  let landing = null;
  let glide = null;
  let target = false;
  let pinned = false; // the cross stays, whatever moves the map
  const down = new Map(); // the fingers on the map
  let moving = false; // they are moving it, or were two

  const layer = () => {
    const el = document.createElement('canvas');
    el.className = 'layer';
    el.setAttribute('aria-hidden', 'true');
    canvas.before(el);
    return { canvas: el, view: null, marks: '', stamps: [] };
  };
  const world = layer();
  const sheet = layer();
  let latest; // the stamp put down last: others make room for it
  let movedAt = 0;
  let dirty = false; // something is on the canvas on top
  let resting = 0;

  let sign = ''; // what the map shows, to tell whether a drawing of it is old
  const signs = () => JSON.stringify([[...marks().values()].map((m) => [m.key, m.mark, m.year, ...m.at]), latest, document.fonts.size]);
  function render(on, of, without) {
    const [w, h] = [Math.round(of.w * ratio), Math.round(of.h * ratio)];
    if (on.canvas.width !== w || on.canvas.height !== h) {
      [on.canvas.width, on.canvas.height] = [w, h];
      [on.canvas.style.width, on.canvas.style.height] = [`${of.w}px`, `${of.h}px`];
    }
    on.stamps = laidOut(of, marks(), latest);
    drawMap(on.canvas.getContext('2d', { alpha: false }), of, marks(), { ratio, stamps: on.stamps, without });
    [on.view, on.marks] = [of, sign];
  }
  const spread = (of) => ({ ...of, w: of.w * 1.2, h: of.h * 1.2, over: [of.w * 0.1, of.h * 0.1] });
  const same = (a, b) => a && a.page === b.page && a.x === b.x && a.y === b.y && a.k === b.k && a.w === b.w;
  /** The stamps on the sheet, where they are on the screen now. */
  const lying = () =>
    sheet.stamps.map((one) => {
      const at = (x, y) => toScreen(view, ...toPage(sheet.view, x, y));
      const [x, y] = at(one.x, one.y);
      return { ...one, x, y, size: (one.size * view.k) / sheet.view.k, ...(one.from && { from: at(...one.from) }) };
    });
  /** Puts a drawing of one view where it belongs in the view now. */
  function lay({ canvas: el, view: of }) {
    if (!of) return;
    const [x, y] = toScreen(view, of.x, of.y);
    el.style.transform = `translate(${x - of.w / 2}px, ${y - of.h / 2}px) rotate(${view.turn - of.turn}rad) scale(${view.k / of.k})`;
  }

  function frame(time) {
    asked = false;
    if (!view) return;
    if (flight) {
      const t = Math.min(1, (time - flight.at) / flight.ms);
      const e = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
      const { from, to } = flight;
      const k = from.k * (to.k / from.k) ** e;
      // Going nearer, the place comes to the middle early; going out, late: the ground passes at one pace.
      const p = Math.abs(to.k - from.k) < 0.001 * from.k ? e : (1 / from.k - 1 / k) / (1 / from.k - 1 / to.k);
      // On the flat map the way goes over the seam when that is shorter.
      const over = from.page.flat ? from.page.W * Math.round((from.x - to.x) / from.page.W) : 0;
      view = t < 1 ? centred(from, from.x + (to.x + over - from.x) * p, from.y + (to.y - from.y) * p, k, to.chart) : to;
      if (t === 1) flight = null;
      else movedAt = time;
    } else if (glide) {
      const ms = Math.min(40, time - glide.at);
      glide.at = movedAt = time;
      view = panned(view, glide.vx * ms, glide.vy * ms);
      glide.vx *= 0.995 ** ms;
      glide.vy *= 0.995 ** ms;
      if (Math.hypot(glide.vx, glide.vy) < 0.03) glide = null;
    }
    const wanted = spread(view);
    const going = flight || glide || (moving && down.size) || time - movedAt < 90;
    if (!sheet.view || sheet.view.page !== view.page || sheet.view.fit !== view.fit || sheet.view.w !== wanted.w || sheet.marks !== sign || (!going && !same(sheet.view, wanted))) {
      render(sheet, wanted, landing?.key);
    }
    if (going && !flight && !glide) {
      clearTimeout(resting);
      resting = setTimeout(draw, 100);
    }
    lay(world);
    lay(sheet);
    if (dirty) {
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, view.w, view.h);
    }
    dirty = !!landing || target;
    if (landing) {
      landing.at ??= time;
      const t = Math.min(1, (time - landing.at) / 420);
      const one = lying().find((o) => o.mark.key === landing.key);
      if (one) putDown(ctx, one, ratio, t, still.matches);
      if (t === 1) {
        // It is on the sheet from now on, without drawing all of that again.
        const print = sheet.stamps.find((o) => o.mark.key === landing.key);
        const on = sheet.canvas.getContext('2d');
        on.setTransform(ratio, 0, 0, ratio, 0, 0);
        if (print) putDown(on, print, ratio);
        landing = null;
      }
    }
    if (target) drawCross(ctx, view.w / 2, view.h / 2);
    if (flight || glide || landing) draw();
    else if (!going) {
      moved?.(view);
      clearTimeout(later);
      if (world.marks !== sign || world.view?.page !== view.page || world.view.fit !== view.fit) later = setTimeout(renderWorld, 250);
    }
  }
  /** The whole world, or on the flat map, which has no end, one screen more to each side than is seen at first. */
  const backdrop = () => {
    const of = whole(view.w, view.h, view.page);
    return of.page.flat ? { ...of, x: view.x, w: Math.min(of.w * 3, of.page.W * of.k * 1.5) } : of;
  };
  let later = 0;
  /** The whole world is drawn while nothing moves. */
  function renderWorld() {
    if (flight || glide || down.size || landing) return void (later = setTimeout(renderWorld, 250));
    render(world, backdrop());
    lay(world);
  }
  function draw() {
    if (asked) return;
    asked = true;
    requestAnimationFrame(frame);
  }
  function set(next) {
    flight = glide = null;
    view = next;
    movedAt = performance.now();
    draw();
  }
  function fly(to) {
    glide = null;
    if (still.matches) return set(to);
    flight = { from: view, to, at: performance.now(), ms: 480 };
    draw();
  }

  /** Which page fits a screen: on its side a phone has the seals in a row. */
  const shape = (w, h) => (kind === 'flat' ? 'flat' : w > h * 1.45 ? 'sealsWide' : 'seals');
  new ResizeObserver(() => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    ratio = Math.min(3, devicePixelRatio || 1);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const fresh = whole(w, h, pageOf(shape(w, h)));
    const was = view?.page === fresh.page ? view : null;
    flight = null;
    view = !was ? fresh : was.page.flat ? centred(fresh, was.x, was.y, (was.k * fresh.fit) / was.fit, 0) : was.k > was.fit * 1.05 ? centred(fresh, was.x, was.y, Math.max(fresh.fit, was.k), was.chart) : fresh;
    // At once, not in the next frame: a canvas that was given a new size is empty.
    frame(performance.now());
  }).observe(canvas);

  // ---- fingers ----

  let trail = [];
  let held = null; // a tap that waits to see whether a second one comes: { at, x, y, count, undo, timer }

  const place = (e) => {
    const box = canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  const settle = () => {
    if (!held) return;
    clearTimeout(held.timer);
    const { count } = held;
    held = null;
    count?.();
  };
  /** What waits counts now: the page is being left. */
  addEventListener('pagehide', settle);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && settle());

  function hit(x, y, mouse) {
    const time = performance.now();
    if (held && time - held.at < TWICE && Math.hypot(held.x - x, held.y - y) < 40) {
      const { undo, went } = held;
      clearTimeout(held.timer);
      held = null;
      undo?.();
      if (!went) fly(zoomed(view, view.k * 2.6, x, y));
      return;
    }
    settle();
    const what = own(view, x, y, lying()) ?? tapped(view, x, y);
    if (what?.nearer) {
      fly(what.nearer);
      held = { at: time, x, y, went: true, timer: setTimeout(settle, TWICE) };
      return;
    }
    const answer = what && tap(what);
    held = { at: time, x, y, count: answer?.count, undo: answer?.undo, timer: setTimeout(settle, mouse ? 220 : TWICE) };
  }

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    if (e.isPrimary) down.clear();
    if (!down.size) [moving, trail] = [false, []];
    canvas.setPointerCapture(e.pointerId);
    const [x, y] = place(e);
    down.set(e.pointerId, { x, y, x0: x, y0: y });
    if (down.size > 1) moving = true;
    if (flight || glide) {
      // The touch that stops a moving map is no tap on what happens to be there.
      moving ||= !!glide || Math.abs(flight.to.k - view.k) > 0.05 * view.k;
      flight = glide = null;
    }
    target = pinned;
  });
  canvas.addEventListener('pointermove', (e) => {
    const finger = down.get(e.pointerId);
    if (!finger) return;
    const [x, y] = place(e);
    if (!moving && Math.hypot(x - finger.x0, y - finger.y0) > (e.pointerType === 'mouse' ? 4 : SLOP)) moving = true;
    if (!moving) return;
    const before = [...down.values()].map((f) => [f.x, f.y]);
    [finger.x, finger.y] = [x, y];
    const after = [...down.values()].map((f) => [f.x, f.y]);
    if (after.length === 1) {
      view = panned(view, x - before[0][0], y - before[0][1]);
      trail = [...trail.filter((p) => e.timeStamp - p.t < 90), { x, y, t: e.timeStamp }];
    } else {
      const [mid, gap] = [between, apart].map((f) => [f(before), f(after)]);
      view = zoomed(view, (view.k * Math.max(8, gap[1])) / Math.max(8, gap[0]), ...mid[0]);
      view = panned(view, mid[1][0] - mid[0][0], mid[1][1] - mid[0][1]);
      trail = [];
    }
    movedAt = performance.now();
    draw();
  });
  const between = ([a, b]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const apart = ([a, b]) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const lift = (e) => {
    const finger = down.get(e.pointerId);
    if (!finger) return;
    down.delete(e.pointerId);
    if (down.size) return;
    if (!moving && e.type === 'pointerup') return hit(finger.x0, finger.y0, e.pointerType === 'mouse');
    const first = trail[0];
    const ms = first ? e.timeStamp - first.t : 0;
    if (!still.matches && trail.length > 2 && ms > 0 && ms < 160) {
      glide = { vx: (finger.x - first.x) / ms, vy: (finger.y - first.y) / ms, at: performance.now() };
      draw();
    } else draw();
  };
  canvas.addEventListener('pointerup', lift);
  canvas.addEventListener('pointercancel', lift);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      set(zoomed(view, view.k * Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : e.deltaMode ? 0.06 : 0.0022)), ...place(e)));
    },
    { passive: false },
  );

  // ---- keys ----

  const STEP = 64;
  canvas.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    const way = { ArrowLeft: [STEP, 0], ArrowRight: [-STEP, 0], ArrowUp: [0, STEP], ArrowDown: [0, -STEP] }[e.key];
    if (way) set(panned(view, ...way.map((d) => (e.shiftKey ? d / 4 : d))));
    else if (e.key === '+' || e.key === '=') set(zoomed(view, view.k * 1.6));
    else if (e.key === '-') set(zoomed(view, view.k / 1.6));
    else if (e.key === '0') set(furthest(view));
    else if (e.key === 'Enter' || e.key === ' ') {
      if (e.repeat) return e.preventDefault();
      const [x, y] = [view.w / 2, view.h / 2];
      const what = own(view, x, y, lying()) ?? tapped(view, x, y);
      if (what?.nearer) fly(what.nearer);
      else if (what) tap(what)?.count?.();
    } else return;
    target = true;
    e.preventDefault();
    draw();
  });
  canvas.addEventListener('focus', () => canvas.matches(':focus-visible') && ((target = true), draw()));
  canvas.addEventListener('blur', () => target && ((target = pinned), draw()));

  return {
    /** The marks are others now. */
    draw() {
      sign = signs();
      draw();
    },
    zoom: (by) => fly(zoomed(view, view.k * by)),
    /** All of the page, and pressed again on the flat map, which is then a strip, as it was at first. */
    all: () => fly(view.k > view.least * 1.01 ? furthest(view) : whole(view.w, view.h, view.page)),
    /** To where a mark is, `k` times as near as the page opens. */
    show(mark, k) {
      if (!view) return;
      const { x, y, home } = placed(view.page, mark);
      fly(centred(view, x, y, k * view.fit, home));
    },
    /** The other map, with what was in the middle still there when it was near. */
    turn(to) {
      kind = to;
      const near = view.k / view.fit;
      const of = view.page.charts[view.chart];
      const on = view.page.flat || Math.hypot(view.x - of.x, view.y - of.y) <= of.r;
      const at = globe(of, view.x, view.y);
      view = whole(view.w, view.h, pageOf(shape(view.w, view.h)));
      world.view = null;
      if (near > 1.3 && on) {
        const { x, y, home } = placed(view.page, { key: '', at });
        view = centred(view, x, y, near * view.fit, home);
      }
      flight = glide = landing = null;
      sign = signs();
      draw();
    },
    /** Where on the screen a mark is, so that no message is put over it. */
    whereIs(mark) {
      const { x, y } = placed(view.page, mark);
      return toScreen(view, x, y);
    },
    land(key) {
      landing = { key };
      latest = key;
      sign = signs();
      draw();
    },
    settle,
    cross(on) {
      target = pinned = on;
      draw();
    },
    get view() {
      return view;
    },
    get aimed() {
      return target;
    },
  };
}
