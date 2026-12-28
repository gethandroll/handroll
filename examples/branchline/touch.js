// What a thumb does to the map. A touch near an end, a town or a track draws; anywhere else it moves the view; and one that
// does not move is a tap. Everything a drag does can also be done with taps, from a town's card.
import { drag } from '/_handroll/lib/pointer@1.1.0/index.js';
import { makeDraft } from './draft.js';
import { LINE_COLOURS } from './glyphs.js';
import { survey } from './lay.js';

const TAP = 9; // pixels a tap may slip
const CATCH = 25; // how close to a town the thumb must come to take it in
const LIFT = 42; // and how close when it is let go there, which is meant even when it is not exact

/**
 * `on` hears what happened: `tap(what)`, `draw(draft)` while a line is drawn, `lay(line, spec, draft)`, `drop(draft)`, `took(draft)`
 * when a town is taken in or let go, and `refuse(why)`. `may()` says whether the map is to be touched, `look()` whether only looked at.
 */
export function makeHands(canvas, view, current, on) {
  let from = null;
  let draft = null;
  let mode = null; // 'draw', 'pan' or null while it may still be a tap
  let last = null;
  let on2 = null; // a second finger
  let tapping = null; // a line being made with taps
  const ways = new Map();

  const far = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const at = (o, y = o.y) => view.project(o.x, y, o.z);

  function nearestTown(p, reach) {
    const game = current();
    let best = null;
    for (let t = 0; t < game.state.towns.length; t++) {
      const q = game.place(t);
      const d = far(at(q, 0.62), p);
      if (d < reach && (!best || d < best.d)) best = { t, d };
    }
    return best;
  }

  /** What lies under a touch, nearest and most likely first. */
  function under(p) {
    const game = current();
    const { state, net } = game;
    for (const [i, tree] of state.trees.entries()) {
      const { way } = net.lines[tree.line].legs[tree.leg];
      const k = Math.min(tree.k, way.n - 1);
      const q = view.project(way.x[k], way.y[k], way.z[k]);
      if (far(q, p) < 26 || far({ x: q.x, y: q.y - 28 }, p) < 28) return { tree: i };
    }
    const spots = state.trains.map((train) => {
      const o = game.pose(train, 0.8, 0, [0, 0, 0, 0]);
      return { train, q: view.project(o[0], o[1] + 0.3, o[2]) };
    });
    for (const { train, q } of spots) if (train.sick > state.t && (far(q, p) < 28 || far({ x: q.x, y: q.y - 28 }, p) < 28)) return { sick: train };
    const town = nearestTown(p, 27);
    let knob = null;
    for (const k of view.knobs) {
      const d = far(at(k, k.y + 0.2), p);
      if (d < 24 && (!knob || d < knob.d)) knob = { ...k, d };
    }
    if (knob && (!town || knob.d < town.d)) return { knob };
    if (town) return { town: town.t };
    for (const c of net.signals) if (far(view.project(c.x, 0.6, c.z), p) < 19) return { signal: c.id };
    const train = spots.map((s) => ({ ...s, d: far(s.q, p) })).sort((a, b) => a.d - b.d)[0];
    let track = null;
    for (const line of net.lines)
      for (const leg of line?.legs ?? [])
        for (let k = 4; k < leg.way.n - 4; k += 2) {
          const d = far(view.project(leg.way.x[k], leg.way.y[k], leg.way.z[k]), p);
          if (d < 19 && (!track || d < track.d)) track = { line: leg.line, leg: leg.leg, d };
        }
    if (train && train.d < 22) return { train: train.train, track };
    if (track) return { track };
    return {};
  }

  function show() {
    const game = current();
    const list = draft.sketch();
    const seen = new Set();
    const hex = LINE_COLOURS[draft.line];
    view.sketch(
      list.map(({ pts, bad, live }) => {
        seen.add(pts);
        if (!ways.has(pts)) ways.set(pts, survey(game.land, pts));
        return { way: ways.get(pts), hex: bad ? '#ff1f3d' : hex, live };
      }),
      draft.line,
    );
    for (const pts of ways.keys()) if (!seen.has(pts)) ways.delete(pts);
  }

  function begin(what) {
    const game = current();
    const { state } = game;
    if (what.knob) return makeDraft(game, what.knob.line, { end: what.knob.end });
    if (what.town !== undefined) {
      const free = game.freeLine();
      if (free >= 0) return makeDraft(game, free, { town: what.town });
      // With every colour in use, a line that ends here goes on.
      const line = state.lines.findIndex((l) => l && !l.loop && (l.towns[0] === what.town || l.towns.at(-1) === what.town));
      if (line >= 0) return makeDraft(game, line, { end: state.lines[line].towns[0] === what.town ? 0 : 1 });
      on.refuse('nolines');
      return null;
    }
    if (what.track) return makeDraft(game, what.track.line, { leg: what.track.leg });
    return null;
  }

  function finish(done) {
    const line = draft.line;
    const spec = done ? draft.result() : undefined;
    const was = draft;
    draft = null;
    waiting = null;
    ways.clear();
    view.sketch(null);
    if (spec === undefined) on.drop(was, done);
    else on.lay(line, spec, was);
  }

  const start = (p) => {
    if (!on.may()) return;
    from = { p: { x: p.x, y: p.y }, what: on.look() ? {} : under(p) };
    last = { x: p.x, y: p.y };
    mode = null;
  };
  const move = (p) => {
    if (!from) return;
    if (on2) return;
    if (!mode) {
      if (Math.hypot(p.dx, p.dy) < TAP) return;
      const { what } = from;
      if (!tapping && (what.knob || what.town !== undefined || what.track)) {
        draft = begin(what);
        if (!draft) {
          from = null;
          return;
        }
        mode = 'draw';
      } else mode = 'pan';
    }
    if (mode === 'pan') {
      on.pan(p.x - last.x, p.y - last.y);
      last = { x: p.x, y: p.y };
      return;
    }
    last = { x: p.x, y: p.y };
    trace(last);
  };
  // A quick thumb passes many points in a frame. Each is tried for a town, so that none is missed; the way to the thumb
  // itself is laid and drawn once a frame.
  let due = 0;
  let waiting = null;
  function trace(p) {
    const town = nearestTown(p, CATCH);
    if (town && town.t !== draft.towns.at(-1)) {
      waiting = null;
      if (draft.move(view.pick(p.x, p.y), town.t)) on.took(draft);
    } else waiting = { p, town: town ? town.t : null };
    due ||= requestAnimationFrame(() => {
      due = 0;
      if (!draft) return;
      settle();
      show();
      on.draw(draft);
    });
  }
  function settle() {
    if (!waiting) return;
    const { p, town } = waiting;
    waiting = null;
    if (draft.move(view.pick(p.x, p.y), town)) on.took(draft);
  }
  const end = (p, cancelled) => {
    const was = from;
    from = null;
    if (!was) return;
    if (mode === 'draw' && draft) {
      settle();
      if (!cancelled) {
        // A thumb let go beside a town meant that town.
        const town = nearestTown(p, LIFT);
        if (town && !draft.towns.includes(town.t) && draft.between !== town.t && draft.move(view.pick(p.x, p.y), town.t)) on.took(draft);
      }
      finish(!cancelled);
    } else if (!mode && !cancelled && !on2) {
      if (tapping) tapTown(was.p);
      else on.tap(was.what, was.p);
    }
    mode = null;
  };
  drag(canvas, { start, move, end });

  // Two fingers move the view and bring it closer. The drag above follows only the first.
  const fingers = new Map();
  let pinch = null;
  const spread = () => {
    const [a, b] = [...fingers.values()];
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(20, far(a, b)) };
  };
  canvas.addEventListener('pointerdown', (e) => {
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size !== 2 || !on.may()) return;
    if (draft && mode === 'draw') finish(false);
    mode = 'pan';
    on2 = true;
    pinch = spread();
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size !== 2 || !pinch) return;
    const now = spread();
    view.move(now.x - pinch.x, now.y - pinch.y, now.d / pinch.d, now.x, now.y);
    on.pinch();
    pinch = now;
  });
  const up = (e) => {
    fingers.delete(e.pointerId);
    if (fingers.size < 2) pinch = null;
    if (!fingers.size) {
      on2 = null;
      from = null;
      mode = null;
    }
  };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, up);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      if (on.may()) view.move(0, 0, Math.exp(-e.deltaY * 0.0014), e.clientX, e.clientY);
    },
    { passive: false },
  );

  // ---------- the same with taps ----------

  function tapTown(p) {
    const town = nearestTown(p, 34);
    if (town) hands.add(town.t);
  }
  const hands = {
    get drawing() {
      return Boolean(draft);
    },
    get draft() {
      return draft;
    },
    get tapping() {
      return Boolean(tapping);
    },
    /** Starts a line that grows by taps, from a town or from an end. */
    tapFrom(what) {
      draft = begin(what);
      if (!draft) return false;
      tapping = true;
      show();
      on.draw(draft);
      return true;
    },
    add(town) {
      if (!draft) return;
      const { x, z } = current().place(town);
      if (draft.move({ x, z }, town)) on.took(draft);
      show();
      on.draw(draft);
    },
    finish(done) {
      tapping = null;
      if (draft) finish(done);
    },
    /** Lets go of everything, as when a screen opens over the map. */
    stop() {
      tapping = null;
      from = null;
      mode = null;
      if (draft) finish(false);
    },
  };
  return hands;
}
