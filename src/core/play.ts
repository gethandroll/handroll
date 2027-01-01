// A play: the steps of a run, played on one page of a browser, and what the page showed while they ran. It takes a
// Playwright page and nothing of the Worker, so the same code runs in the Worker and in a test's own Chromium.
import type { Page } from '@cloudflare/playwright';
import {
  CoreError,
  LIBRARY_PREFIX,
  LIMITS,
  type Broken,
  type Check,
  type LayerCheck,
  type PlayInput,
  type PlayResult,
  type PlayStep,
  type WidthCheck,
} from '../contract';

type Size = { width: number; height: number };
const PHONE: Size = { width: 390, height: 844 };
const COMPUTER: Size = { width: 1280, height: 800 };
/** What the browser is while it plays: a phone with a touch screen, or a computer with a mouse and none. */
export const deviceOf = (computer = false) =>
  computer ? { viewport: COMPUTER, isMobile: false, hasTouch: false } : { viewport: PHONE, isMobile: true, hasTouch: true };
// Not the widths beside an app's own media queries too: each would add about a second to every run.
/** The widths a page is checked at beside the play's own: the narrowest phone, between a phone and a computer, and a computer. */
export const WIDTHS = [320, 700, COMPUTER.width];
const IDLE_MS = 1_500; // how long a page opened to be measured may take to stop loading: one that never stops is measured then
const STILL_MS = 300; // a page that scrolls sideways is looked at again after this, so one that only moved in is not at fault
const ELEMENT_CHARS = 80;
const TAP_MS = 100; // what a tap adds to a play's length: a touch held for half of it, then the rest of the time to settle
const FRAME_EVERY_MS = 500;
const TAIL_MS = 1_000; // frames go on this long after the last step, so what the steps did is seen
const LATE_MS = 500; // of that, what the last frame leaves steps that ran late
const COMPUTER_FRAMES = 4; // a computer's frame is wide: more of them, in the bytes of one sheet, and its text cannot be read
const SHOWN = 5; // frames of a phone a sheet shows. A model pays for a picture by its size, and again at each turn after it
const QUIET_MS = 2_000; // a run with no steps and no page: the front page is given this long to draw
const POLL_MS = 100;
const SHOT_MS = 3_000; // how long a frame may take before it is taken again: with 3D drawn in software, one took up to 1.6 s
const FIND_MS = 2_000; // how long a tap by name waits for its control, whose name may come with the page's records, and for it to be still, enabled and uncovered
const REST_MS = 8_000; // what the steps leave of a run's time, for the last frame, the sheet and the console
const PART_MS = 1_000; // how long one that only has the name in its own is looked for
const BUSY_MS = 15_000; // how long a page may take to say where that control is: one that draws 3D in software answers late
const MOVE_EVERY_MS = 25; // one touchMove at least this often in a drag
const WORKER_MS = 10_000; // how long a play with an offline step waits for the service worker to control the page
const READS_MS = 5_000; // how long that play then waits for the page's first reads: a page that never stops asking goes offline then
const LISTED_MAX = 10; // of the controls of one name, how many from each end are looked at
const BROKEN_MAX = 20; // why a page did not start, as many reasons as are kept of each kind
/** What a person presses, as Chromium's accessibility tree calls it. */
const PRESSED = new Set(
  'button link textbox searchbox combobox spinbutton tab checkbox switch radio slider option menuitem menuitemcheckbox menuitemradio DisclosureTriangle DisclosureTriangleGrouped Date DateTime InputTime ColorWell'.split(
    ' ',
  ),
);

type Role = Parameters<Page['getByRole']>[0];
/** Those of them that a page can give an element: the ones most taps are for, and the rest. */
const COMMON = ['button', 'link', 'textbox', 'tab', 'checkbox'] as const;
const OTHERS = [...PRESSED].filter((role) => role === role.toLowerCase() && !(COMMON as readonly string[]).includes(role)) as Role[];
/** The elements that may be one of those, and the label that a press is passed on by. */
const PRESSABLE = [
  'a, area, button, input, select, textarea, summary, option, label, [contenteditable]',
  ...[...COMMON, ...OTHERS].map((role) => `[role~=${role}]`),
].join();

// The in-page code is strings, not functions: this file is bundled for the Worker, and a bundler may rewrite a function's
// body (a helper call added for its name) in a way that does not exist in the page it is sent to.

// Runs before any page script, in the top frame. `window.__handroll` is what `play` reads back: the page's own
// requestAnimationFrame count, the first title that reported a check, whether `getContext` was asked for WebGL and
// answered with a context, where each uncaught error was, and each script that did not load. A missing static import
// raises no error of its own: only the `error` event of the script tag that asked for it tells, and it does not bubble.
const INIT_SCRIPT = `(() => {
  if (window.top !== window) return;
  const s = (window.__handroll = { frames: 0, born: performance.now(), report: null, found: {}, all: {}, own: [], called: '', there: null, aimed: false, refused: false, seen: null, wanted: false, got: false, errors: [], unloaded: [] });
  addEventListener('error', (e) => {
    if (e.target instanceof HTMLScriptElement) s.unloaded.length < ${BROKEN_MAX} && s.unloaded.push(e.target.src);
    else if (e instanceof ErrorEvent && s.errors.length < ${BROKEN_MAX}) s.errors.push({ text: e.message, url: e.filename, line: e.lineno });
  }, true);
  // A tap by name: place says where a control is, for a finger, and there says what the finger meets.
  const pathOf = (el) => { const path = []; for (; el; el = el.assignedSlot || el.parentElement || el.getRootNode().host) path.push(el); return path; };
  const at = (x, y) => {
    let el = document.elementFromPoint(x, y);
    for (let inner; el && el.shadowRoot && (inner = el.shadowRoot.elementFromPoint(x, y)) && inner !== el; ) el = inner;
    return el;
  };
  // The middle of what shows of an element, which the browser itself works out: of its widest line, as a link may wrap. When
  // something is over its middle, as the next card of a row is, a point by one of its edges at which it is met itself.
  const middle = async (el, isOwn) => {
    const seen = await new Promise((done) => {
      const box = el.getBoundingClientRect();
      const observer = new IntersectionObserver(([entry]) => { observer.disconnect(); done(el.isConnected ? entry.intersectionRect : box); });
      observer.observe(el);
    });
    const line = [...el.getClientRects()].sort((a, b) => b.width - a.width)[0] || seen;
    const left = Math.max(seen.left, line.left), right = Math.min(seen.right, line.right), top = Math.max(seen.top, line.top), bottom = Math.min(seen.bottom, line.bottom);
    if (right - left <= 1 || bottom - top <= 1) return null;
    const points = [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5], [0.5, 0.1], [0.5, 0.9]].map(([x, y]) => ({ x: left + (right - left) * x, y: top + (bottom - top) * y }));
    return points.find(({ x, y }) => isOwn(at(x, y))) || points[0];
  };
  // Brings an element to the middle of the window, clear of a bar that is fixed at its edge, at once whatever the page's style
  // says. What a person cannot scroll stays where it was: a drawer that waits beside the page is not to be pulled in.
  const bring = (el) => {
    const before = pathOf(el).slice(1).map((box) => [box, box.scrollLeft, box.scrollTop]);
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    for (const [box, left, top] of before) {
      // What <body> hides, the window does not scroll to.
      const styles = (box.localName === 'html' ? [box, document.body] : [box]).map((el) => getComputedStyle(el));
      if (styles.some((style) => style.overflowX === 'hidden')) box.scrollTo({ left, behavior: 'instant' });
      if (styles.some((style) => style.overflowY === 'hidden')) box.scrollTo({ top, behavior: 'instant' });
    }
  };
  // While something in the page may still stop a touch, Chromium holds the page's timers back for about as long as a tap takes,
  // so that they do not put another control under the finger.
  const still = () => {};
  // With covered, a control of the same name that something is over: this one must then be over that thing, as in the dialog
  // that is open. Else it is another row's.
  s.place = async (rank, i, covered) => {
    const control = s.found[rank][i], choice = choiceOf(control, rank);
    addEventListener('touchstart', still, { passive: false });
    if (!control.isConnected) return 'gone';
    // A switch often hides its checkbox at no size, or one pixel, and shows its label: that is then what a person taps.
    const own = (s.own = [control, ...(control.labels || [])]);
    s.called = nameOf(control);
    const shown = own.length > 1 && Math.min(control.offsetWidth, control.offsetHeight) < 2 ? own[1] : control;
    const isOwn = (there) => !!there && pathOf(there).some((one) => own.includes(one));
    const now = () => shown.getBoundingClientRect();
    let box = now();
    if (!isOwn(at(box.x + box.width / 2, box.y + box.height / 2))) { bring(shown); box = now(); }
    // It must stay under a finger for as long as a tap takes. One that pulses in place does.
    const start = performance.now();
    let moved = 0;
    for (let i = 0; i < 2; i++) {
      const from = box;
      await new Promise(requestAnimationFrame);
      box = now();
      moved += Math.hypot(box.x - from.x + (box.width - from.width) / 2, box.y - from.y + (box.height - from.height) / 2);
    }
    const took = performance.now() - start;
    const centre = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    let point = isOwn(at(centre.x, centre.y)) ? centre : await middle(shown, isOwn);
    // A link around what floats has no box of its own.
    point ||= [...shown.querySelectorAll('*')].map((el) => el.getBoundingClientRect()).map(({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 })).find(({ x, y }) => isOwn(at(x, y)));
    if (!shown.isConnected) return 'gone';
    const hit = point && at(point.x, point.y);
    if (!hit) return 'nowhere';
    if (covered !== null) {
      const cover = pathOf(s.over).filter((layer) => !pathOf(s.found[rank][covered]).includes(layer)).pop();
      if (!document.elementsFromPoint(point.x, point.y).includes(cover)) return 'nowhere';
    } else s.over = hit;
    return { ...point, choice, disabled: control.matches(':disabled'), moves: (moved * ${TAP_MS}) / took > Math.min(box.width, box.height) / 8 };
  };
  // What the page itself calls an element, to say what a tap landed on. It picks nothing: Playwright's name of it may be another.
  const nameOf = (el) => {
    const idsOf = (el.getAttribute('aria-labelledby') || '').split(' ').map((id) => id && el.getRootNode().getElementById(id));
    const textOf = (els) => [...(els || [])].map((one) => (one && (one.innerText || one.textContent)) || '').join(' ').trim();
    const img = el.querySelector('img[alt], svg[aria-label]');
    return textOf(idsOf) || el.getAttribute('aria-label') || textOf(el.labels) || (/^(button|submit|reset)$/.test(el.type) && el.value) || el.placeholder
      || (el.localName === 'select' ? '' : textOf([el])) || (img && (img.alt || img.getAttribute('aria-label'))) || el.title || '';
  };
  // Keeps the controls Playwright found in one look for a name, as they come on the page, and answers with how many there are. The
  // first is what a tap is for, but where that is plainly not to be reached: behind a dialog, when one that is in it was found
  // too. Of a long list the last are looked at beside the first, as a sheet over the list is at the end of the page; place says
  // when one of those is meant.
  s.take = (named, rank) => {
    const els = named.filter((el) => el.getClientRects().length); // not the choices of a select that is closed
    const modal = [...document.querySelectorAll(':modal')], open = els.filter((el) => pathOf(el).some((one) => modal.includes(one)));
    const all = open.length ? open : els;
    s.found[rank] = all.length > ${2 * LISTED_MAX} ? [...all.slice(0, ${LISTED_MAX}), ...all.slice(-${LISTED_MAX})] : all;
    s.all[rank] = els;
    return s.found[rank].length;
  };
  // What a finger meets at a point: the element, and the label it is in with the control that a press there is passed on to.
  s.meet = (x, y) => {
    const there = (s.there = at(x, y));
    const label = there && pathOf(there).find((el) => el.localName === 'label' && el.control);
    s.met = [there, label, label && label.control].filter(Boolean);
    s.aimed = true;
    s.seen = null;
    return { words: there ? there.localName + (there.id ? '#' + there.id : there.classList[0] ? '.' + there.classList[0] : '') : '', label: label ? label.innerText : '' };
  };
  // Which of those found by the same name a control is, for when there was more than one. A button in a link is one with it.
  const choiceOf = (control, rank) => {
    const els = new Set(s.all[rank]), outer = s.all[rank].filter((el) => !pathOf(el).slice(1).some((one) => els.has(one)));
    return { of: outer.length, nth: outer.findIndex((el) => pathOf(control).includes(el)) + 1 };
  };
  // The middle of a control's box, whatever is there, for a tap that is not held to anything. Null when it is not on the page.
  s.box = (els, { rank, i }) => {
    const control = s.take(els, rank) && (s.found[rank][i] || s.found[rank][0]);
    if (!control) return null;
    control.scrollIntoViewIfNeeded();
    s.own = [control, ...(control.labels || [])];
    s.called = nameOf(control);
    s.seen = null;
    s.aimed = s.refused = false;
    const { x, y, width, height } = control.getBoundingClientRect();
    return { x: x + width / 2, y: y + height / 2, choice: choiceOf(control, rank) };
  };
  // Whether something is that: in the control itself, though the page writes that anew all the time, or else the very element.
  const isThere = (el) => el === s.there || (!!el && pathOf(el).some((one) => s.own.includes(one)));
  s.isKept = (x, y) => isThere(at(x, y));
  // A press that comes down on something else than what was asked about, as a page that draws all anew may put there in the
  // meantime, never reaches the page, whose own listeners all come after this one.
  const guard = (e) => {
    if (!e.isTrusted) return;
    if (e.type === 'pointerdown') {
      s.refused = s.aimed && !isThere(e.composedPath()[0]);
      s.aimed = false;
    }
    // What a tap reaches is seen here, before the page has heard of it: the control that was found, or something else.
    if (e.type === 'click' && !(s.seen && s.seen.found)) {
      const path = e.composedPath(), el = path.find((el) => el.matches && el.matches('${PRESSABLE}')), other = el ? nameOf(el) : '';
      // One drawn anew by the press is that one still, when the page calls it the same.
      s.seen = { found: path.some((el) => s.own.includes(el)) || (!!other && other === s.called), other };
    }
    if (!s.refused) return;
    e.stopImmediatePropagation();
    if (!e.type.startsWith('touch')) e.preventDefault();
  };
  for (const type of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown', 'mouseup', 'click'])
    addEventListener(type, guard, { capture: true, passive: type.startsWith('touch') });
  const tick = () => { s.frames++; requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  const read = () => { if (!s.report && /^(pass|fail):/.test(document.title)) s.report = document.title; };
  new MutationObserver(read).observe(document, { childList: true, subtree: true, characterData: true });
  const wrap = (Canvas) => {
    if (!Canvas) return;
    const original = Canvas.prototype.getContext;
    Canvas.prototype.getContext = function (type) {
      const context = original.apply(this, arguments);
      if (/^(experimental-)?webgl2?$/.test(type)) { s.wanted = true; if (context) s.got = true; }
      return context;
    };
  };
  wrap(window.HTMLCanvasElement);
  wrap(window.OffscreenCanvas);
})()`;

// Draws each frame in its place on a canvas, with its time, and encodes it: the best quality that fits, at the largest
// scale that has one. Evaluated in a second page, which has a canvas and the page's own JPEG encoder.
const SHEET_SCRIPT = `async ({ frames, times, places, width, height, qualities, scales, max }) => {
  const images = await Promise.all(frames.map(async (b64) => {
    const image = new Image();
    image.src = 'data:image/jpeg;base64,' + b64;
    await image.decode();
    return image;
  }));
  const canvas = document.createElement('canvas');
  for (const scale of scales) {
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    const mark = Math.max(7, Math.round(13 * scale)), pad = Math.max(2, 3 * scale);
    c.font = 'bold ' + mark + 'px sans-serif';
    c.textBaseline = 'top';
    images.forEach((image, i) => {
      const [x, y, w, h] = places[i].map((n) => n * scale);
      c.drawImage(image, x, y, w, h);
      if (images.length === 1) return; // its time tells nothing, and would cover the page
      const label = (times[i] / 1000).toFixed(1) + 's';
      c.fillStyle = 'rgba(0,0,0,0.75)';
      c.fillRect(x, y, c.measureText(label).width + 2 * pad, mark + 2 * pad);
      c.fillStyle = '#fff';
      c.fillText(label, x + pad, y + pad);
    });
    for (const q of qualities) {
      const url = canvas.toDataURL('image/jpeg', q);
      const b64 = url.slice(url.indexOf(',') + 1);
      const bytes = Math.floor((b64.length * 3) / 4) - (b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0);
      if (bytes <= max) return b64;
    }
  }
  return null;
}`;

// Whether a person can move the page sideways: `page_width`, `element` and `scroller` of `WidthCheck`. `wide` is the
// window's width as it was set. The window takes its overflow from <html>, or from <body> when <html> sets none; with <html>
// set, <body> may be a scroller of its own. A phone lays a page out wider than its window when something sticks out, and
// a finger moves over all of that, though `overflow-x` is hidden on one of the two: `innerWidth` has then grown past `wide`,
// which a computer's scrollbar never makes it do. An overflow of 1 px or less is rounding, and nobody sees it move.
// An element is named only when its own edge is where the content ends, and nothing around it clips or scrolls it: the
// outermost such, else the innermost whose content (a long word) ends there.
const SIDEWAYS_SCRIPT = `((wide) => {
  const root = document.documentElement, body = document.body;
  const none = { page_width: null, element: null, scroller: null };
  if (!body) return none;
  const overflow = (el) => getComputedStyle(el).overflowX;
  const over = (el) => el.scrollWidth > el.clientWidth + 1;
  const words = (el) => (el.getAttribute('id') ? '#' + el.getAttribute('id') : '') + [...el.classList].slice(0, 2).map((name) => '.' + name).join('');
  const name = (el) => {
    const tag = el.localName + words(el);
    const near = words(el) || el === body ? null : el.parentElement.closest('[id], [class]');
    return near && near !== body && near !== root ? near.localName + words(near) + ' ' + tag : tag;
  };
  const sticksOut = (box, width) => {
    const start = box === root ? -scrollX : box.getBoundingClientRect().left + box.clientLeft - box.scrollLeft;
    const ends = (x) => Math.abs(x - start - width) <= 1;
    const free = (el) => {
      for (let at = el; at && at !== box && at !== body; at = at.parentElement) {
        if (getComputedStyle(at).position === 'fixed' || (at !== el && overflow(at) !== 'visible')) return false;
      }
      return true;
    };
    const all = [...(box === root ? [body] : []), ...(box === root ? body : box).querySelectorAll('*')];
    const found = all.find((el) => { const at = el.getBoundingClientRect(); return at.width > 0 && at.height > 0 && ends(at.right) && free(el); })
      || all.reverse().find((el) => el !== body && over(el) && el.clientWidth > 0 && overflow(el) === 'visible'
        && ends(el.getBoundingClientRect().left + el.clientLeft + el.scrollWidth) && free(el));
    return found ? name(found) : null;
  };
  const own = overflow(root) !== 'visible';
  if (innerWidth > wide + 1 && innerWidth > root.clientWidth + 1) {
    const width = Math.max(innerWidth, root.scrollWidth); // a phone lays out at most four times its window
    return { ...none, page_width: width, element: sticksOut(root, width) };
  }
  const page = over(root) && !/hidden|clip/.test(overflow(own ? root : body)) ? root : own && over(body) && /auto|scroll/.test(overflow(body)) ? body : null;
  if (page) return { ...none, page_width: page.scrollWidth, element: sticksOut(page, page.scrollWidth) };
  const fills = (el) => {
    const at = el.getBoundingClientRect();
    return Math.min(at.right, wide) - Math.max(at.left, 0) >= wide * 0.9 && Math.min(at.bottom, innerHeight) - Math.max(at.top, 0) >= innerHeight / 2;
  };
  const scroller = [...body.querySelectorAll('*')].find((el) => over(el) && fills(el) && /auto|scroll/.test(overflow(el)) && el.checkVisibility({ opacityProperty: true, visibilityProperty: true }));
  return scroller ? { ...none, element: sticksOut(scroller, scroller.scrollWidth), scroller: name(scroller) } : none;
})`;

const bad = (message: string) => new CoreError(400, 'bad_request', message);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)));
const sleepUntil = (at: number) => sleep(at - Date.now());
const shown = (value: unknown) => {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
};

const isPoint = (p: unknown, window: Size): p is [number, number] =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
  p[0] >= 0 &&
  p[0] <= window.width &&
  p[1] >= 0 &&
  p[1] <= window.height;
const isMs = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

const STEP_KEYS = { tap: [], drag: ['ms'], key: ['ms'], type: [], wait: [], offline: [], open: [] } as const;
const STEP_WORDS = 'tap, drag, key, type, wait, offline or open';

/** A path of the app such as "/levels.html", with a slash in front. `what` names it in the refusal: `"page"`, or the step that holds it. */
function checkPath(path: string, what: string): string {
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('//') || path.includes('\\'))
    throw bad(`${what} is a path of the app such as "/levels.html", not an address: ${shown(path)}`);
  let decoded = path;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    // an escape that does not decode is left as written; the path is still checked as written
  }
  if (path.includes('..') || decoded.includes('..')) throw bad(`${what} must not contain "..": ${shown(path)}; give the path from the app's root`);
  return path.startsWith('/') ? path : `/${path}`;
}

/** A step's length in ms, as `LIMITS.play_ms` counts it. */
const lengthOf = (step: PlayStep): number => {
  if ('tap' in step) return TAP_MS;
  if ('drag' in step) return step.ms;
  if ('key' in step) return step.ms ?? 0;
  if ('wait' in step) return step.wait;
  return 0;
};

function checkStep(raw: unknown, n: number, window: Size): PlayStep {
  const at = `step ${n}`;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw bad(`${at} is ${shown(raw)}: a step is an object with one of ${STEP_WORDS}`);
  const step = raw as Record<string, unknown>;
  const kinds = (Object.keys(STEP_KEYS) as (keyof typeof STEP_KEYS)[]).filter((k) => k in step);
  if (kinds.length !== 1) throw bad(`${at} is ${shown(raw)}: a step has exactly one of ${STEP_WORDS}`);
  const kind = kinds[0];
  const extra = Object.keys(step).find((k) => k !== kind && !(STEP_KEYS[kind] as readonly string[]).includes(k));
  if (extra !== undefined) throw bad(`${at} has "${extra}", which a ${kind} step does not take`);
  const off = (what: string) =>
    bad(`${at}: ${what} is outside the ${window.width} by ${window.height} window; give x from 0 to ${window.width} and y from 0 to ${window.height}`);
  switch (kind) {
    case 'tap':
      if (typeof step.tap === 'string' && step.tap !== '') return { tap: step.tap };
      if (isPoint(step.tap, window)) return { tap: step.tap };
      if (Array.isArray(step.tap) && step.tap.length === 2 && step.tap.every((v) => typeof v === 'number')) throw off(`the point ${shown(step.tap)}`);
      throw bad(`${at}: tap takes a point [x, y] or the name of a control such as "Save", not ${shown(step.tap)}`);
    case 'drag': {
      if (!Array.isArray(step.drag) || step.drag.length < 2) throw bad(`${at}: drag takes at least two points, [[x, y], [x, y], …]`);
      const bounds = step.drag.find((p) => !isPoint(p, window));
      if (bounds !== undefined) {
        if (Array.isArray(bounds) && bounds.length === 2 && bounds.every((v) => typeof v === 'number')) throw off(`the point ${shown(bounds)}`);
        throw bad(`${at}: ${shown(bounds)} is not a point; a drag is [[x, y], [x, y], …]`);
      }
      if (!isMs(step.ms)) throw bad(`${at}: drag needs "ms", how long the touch takes, a number of milliseconds`);
      return { drag: step.drag as [number, number][], ms: step.ms };
    }
    case 'key':
      if (typeof step.key !== 'string' || step.key === '') throw bad(`${at}: key takes the name of a key such as "ArrowLeft" or "Enter"`);
      if (step.ms !== undefined && !isMs(step.ms)) throw bad(`${at}: key's "ms", how long it is held, is a number of milliseconds`);
      return step.ms === undefined ? { key: step.key } : { key: step.key, ms: step.ms };
    case 'type':
      if (typeof step.type !== 'string') throw bad(`${at}: type takes the text to type, a string`);
      return { type: step.type };
    case 'wait':
      if (!isMs(step.wait)) throw bad(`${at}: wait takes a number of milliseconds`);
      return { wait: step.wait };
    case 'offline':
      if (typeof step.offline !== 'boolean') throw bad(`${at}: offline is true to cut the network or false to restore it, not ${shown(step.offline)}`);
      return { offline: step.offline };
    case 'open':
      if (typeof step.open !== 'string' || step.open === '') throw bad(`${at}: open takes a path of the app such as "/levels.html", not ${shown(step.open)}`);
      return { open: checkPath(step.open, `${at}: open`) };
  }
}

/** What a page has shown since `open`: kept beside the page, since `open` and `play` are separate calls. */
interface Seen {
  /** The draft's origin: where an `open` step goes. */
  origin: string;
  /** Whether the play has cut the network and not yet restored it. */
  cut: boolean;
  /** When the steps must be over, so that the run still answers with its picture and its console. */
  until: number;
  /** What was over the control of a tap by name for as long as one waits. */
  cover: string | null;
  /** The frame being taken or the page being opened: the two take turns, see `inTurn`. */
  turn: Promise<unknown>;
  lines: { level: string; text: string }[];
  total: number;
  refused: Set<string>;
  pictures: Set<string>;
  /** The first uncaught error's message. */
  threw: string | null;
  /** The uncaught errors that say the page's own code is wrong. */
  faults: Error[];
  /** What Handroll failed to answer: the page itself, or something the page asked it for. */
  unserved: 'page' | 'file' | null;
  /** What Handroll answered for each library it has withdrawn: which it was, and what to import instead. */
  withdrawn: Promise<string>[];
}
const seen = new WeakMap<Page, Seen>();

const clip = (text: string) => (text.length > LIMITS.play_console_chars ? `${text.slice(0, LIMITS.play_console_chars - 1)}…` : text);
const record = (s: Seen, level: string, text: string) => {
  s.total++;
  if (s.lines.length < LIMITS.play_console_lines) s.lines.push({ level, text: clip(text) });
};
const hostOf = (url: string) => {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
};

/**
 * Whether an uncaught error says that the page's own code is wrong: a name that does not exist, an import its module
 * does not export, `null` used as an element. A `TypeError` that starts "Failed to" is the network's or the platform's
 * (a fetch, a service worker, a caught import), but for a module specifier that is no path. A `SyntaxError` about JSON is
 * a wrong answer, not wrong code; the words are V8's for JSON, so code that only names JSON still counts. Nor is what
 * works on a phone and not here: full screen, which wants a tap, and sharing, which this browser lacks.
 */
function isFault({ name, message }: Error): boolean {
  if (message === 'Permissions check failed' || /^navigator\.(?:share|canShare) is not a function/.test(message)) return false;
  if (name === 'TypeError') return !message.startsWith('Failed to ') || message.startsWith('Failed to resolve module specifier');
  if (name === 'SyntaxError') return !/\b(?:valid JSON|JSON input|(?:in|after) JSON)\b/.test(message);
  return name === 'ReferenceError';
}

/** The path an address on the page's own origin names; null for any other. */
function fileOf(url: string, origin: string): string | null {
  if (!url.startsWith(`${origin}/`)) return null;
  try {
    const path = decodeURIComponent(new URL(url).pathname.slice(1));
    return path === '' || path.endsWith('/') ? `${path}index.html` : path;
  } catch {
    return null;
  }
}

/** Where an error's stack says it was thrown: the first line in a file of the app's own, else the first there is. */
function thrownAt(stack: string | undefined): { url: string; line: number } | null {
  const frames = [...(stack ?? '').matchAll(/(https?:\/\/[^\s()]+?):(\d+):\d+/g)].map((m) => ({ url: m[1]!, line: Number(m[2]) }));
  return frames.find((f) => !f.url.includes('/_handroll/')) ?? frames[0] ?? null;
}

/** `PlayResult.broken`: the faults, then the scripts that did not load, after any withdrawn library. The page can write to `__handroll`, so what is read there is held to its type. */
async function brokenOf(page: Page, s: Seen): Promise<Broken[] | null> {
  const heard = (await page.evaluate(`(() => { const s = window.__handroll; return { errors: s.errors, unloaded: s.unloaded }; })()`).catch(() => null)) as {
    errors: unknown;
    unloaded: unknown;
  } | null;
  const listed = (value: unknown): unknown[] => (Array.isArray(value) ? value.slice(0, BROKEN_MAX) : []);
  const errors = listed(heard?.errors).map((e) => {
    const { text, url, line } = (e ?? {}) as Record<string, unknown>;
    return { text: typeof text === 'string' ? text : '', url: typeof url === 'string' ? url : '', line: Number.isInteger(line) ? (line as number) : null };
  });
  const faults = s.faults.map((error) => {
    // A syntax error has no stack; the window heard where it was.
    const at = thrownAt(error.stack) ?? errors.find((e) => e.text.endsWith(error.message));
    const file = at ? fileOf(at.url, s.origin) : null;
    return { file, line: file === null ? null : at!.line, error: clip(`${error.name}: ${error.message}`) };
  });
  const unloaded = listed(heard?.unloaded)
    .filter((src) => typeof src === 'string')
    .map((src) => ({ file: fileOf(src || page.url(), s.origin), line: null, error: null }));
  const broken = [...faults, ...unloaded];
  if (s.unserved === 'page' || (s.unserved && broken.length)) return null;
  // A page that starts without the library has no need of it.
  if (!broken.length) return broken;
  const withdrawn = (await Promise.all(s.withdrawn)).filter(Boolean).map((error) => ({ file: null, line: null, error: clip(error) }));
  return [...withdrawn, ...broken];
}

function watch(page: Page, origin: string): Seen {
  const s: Seen = {
    origin,
    cut: false,
    until: Infinity,
    cover: null,
    turn: Promise.resolve(),
    lines: [],
    total: 0,
    refused: new Set(),
    pictures: new Set(),
    threw: null,
    faults: [],
    unserved: null,
    withdrawn: [],
  };
  seen.set(page, s);
  page.on('console', (message) => {
    // Chromium also logs a failed load without its address; the request events below say it with the address.
    if (message.type() === 'error' && message.text().startsWith('Failed to load resource')) return;
    record(s, message.type(), message.text());
  });
  page.on('pageerror', (error) => {
    s.threw ??= error.message;
    if (isFault(error) && s.faults.length < BROKEN_MAX) s.faults.push(error);
    record(s, 'error', `uncaught: ${error.message}`);
  });
  page.on('dialog', (dialog) => {
    record(s, 'dialog', `${dialog.type()}: ${dialog.message()}`);
    dialog.dismiss().catch(() => {});
  });
  page.on('requestfailed', (request) => {
    const why = request.failure()?.errorText ?? 'failed';
    if (why.includes('ERR_ABORTED')) return; // the page itself stopped it
    if (s.cut && why.includes('ERR_INTERNET_DISCONNECTED')) return; // the browser's own line for the network the play cut
    record(s, 'error', `request failed: ${request.url()} (${why})`);
    if (request.url().startsWith(`${origin}/`) && !/BLOCKED|csp/i.test(why)) s.unserved ??= 'file';
    const host = hostOf(request.url());
    if (host && why.includes('BLOCKED')) s.refused.add(host);
    // `csp` is what a request reads that the page's policy stopped.
    if (host && /BLOCKED|csp/.test(why) && request.resourceType() === 'image') s.pictures.add(host);
  });
  page.on('response', (response) => {
    if (response.status() < 400) return;
    if (response.url().startsWith(`${origin}/`)) {
      // Who may ask, how often, and every 5xx are Handroll's to answer for. Any other answer to a script is about what the page asked for.
      if (response.status() >= 500 || ([401, 403, 429].includes(response.status()) && response.request().resourceType() === 'script')) s.unserved ??= 'file';
      if (response.status() === 410 && response.url().startsWith(`${origin}${LIBRARY_PREFIX}`)) s.withdrawn.push(response.text().catch(() => ''));
    }
    if (response.status() === 403 && response.headers()['cf-mitigated'] === 'guardrails') {
      record(s, 'error', `refused: ${response.url()}`);
      const host = hostOf(response.url());
      if (host) s.refused.add(host);
      if (host && response.request().resourceType() === 'image') s.pictures.add(host);
    } else record(s, 'error', `${response.status()} ${response.url()}`);
  });
  return s;
}

/** The title of a check page, if it reports: `pass: …` or `fail: …`, colon included. */
const parseReport = (title: unknown): { pass: boolean; text: string } | null => {
  const m = typeof title === 'string' ? /^(pass|fail):\s*([\s\S]*)$/.exec(title) : null;
  return m ? { pass: m[1] === 'pass', text: clip(m[2].trim()) } : null;
};

const readTitle = (page: Page): Promise<unknown> =>
  page.evaluate(`(() => { const s = window.__handroll; return (s && s.report) || document.title; })()`).catch(() => null);

/** What the page has reported. A fail, in a title or an uncaught error, outranks a pass: a page that threw did not pass. */
async function verdict(page: Page, s: Seen): Promise<PlayResult['result']> {
  const report = parseReport(await readTitle(page));
  if (report && !report.pass) return report;
  if (s.threw !== null) return { pass: false, text: clip(s.threw) };
  return report;
}

const sample = (page: Page): Promise<{ frames: number; now: number; born: number } | null> =>
  page
    .evaluate(`(() => { const s = window.__handroll; return { frames: s.frames, now: performance.now(), born: s.born }; })()`)
    .then((v) => v as { frames: number; now: number; born: number })
    .catch(() => null);

/** requestAnimationFrame callbacks a second, over the play; over the page's whole life if the play moved to another page. */
const ratePerSecond = (from: Awaited<ReturnType<typeof sample>>, to: Awaited<ReturnType<typeof sample>>): number => {
  if (!to) return 0;
  const [frames, ms] = from && from.born === to.born ? [to.frames - from.frames, to.now - from.now] : [to.frames, to.now - to.born];
  return ms > 0 ? Math.round((frames / ms) * 10_000) / 10 : 0;
};

/** The ms from the first step at which frames are taken: every 0.5 s, or `most` evenly spaced over the same span. */
function frameTimes(stepsMs: number, most: number): number[] {
  const span = stepsMs + TAIL_MS;
  const n = Math.min(most, Math.floor(span / FRAME_EVERY_MS) + 1);
  return Array.from({ length: n }, (_, i) => (n === 1 ? 0 : (i * span) / (n - 1)));
}

/** Brings the mouse over a point, puts the finger or the mouse button down there, moves it there, or lets it go. */
type Press = {
  over(x: number, y: number): Promise<unknown>;
  down(x: number, y: number): Promise<unknown>;
  move(x: number, y: number): Promise<unknown>;
  up(): Promise<unknown>;
};

type Cdp = Awaited<ReturnType<ReturnType<Page['context']>['newCDPSession']>>;
/** A control, or the label of one that is not shown, by Chromium's own account of the page. */
interface Control {
  id: number;
  role: string;
  name: string;
}
type Ax = {
  ignored?: boolean;
  nodeId: string;
  parentId?: string;
  backendDOMNodeId?: number;
  role?: { value?: string };
  name?: { value?: string };
};

const plain = (text: unknown) =>
  String(text ?? '')
    .replace(/\s+/g, ' ')
    .trim();
const roleOf = (node: Ax | undefined) => (node && !node.ignored && node.role?.value) || '';

const controlOf = (node: Ax): Control => ({
  id: node.backendDOMNodeId!,
  role: roleOf(node),
  name: plain(node.name?.value),
});
/** What Chromium calls an element of the page. */
const controlAt = async (cdp: Cdp, objectId: string): Promise<Control> =>
  controlOf((await cdp.send('Accessibility.getPartialAXTree', { objectId, fetchRelatives: false })).nodes[0] as Ax);

// What Playwright hands an element to is a function all the same, but one without a name: a bundler has no helper to add to it.
type InPage = { __handroll: { take(els: unknown[], rank: Rank): number; box(els: unknown[], one: One): Choice | null } };
/** How a control has the name of a tap, the best first: all of it, on a common role or on another, or as a part of its own. */
type Rank = 'exact' | 'rare' | 'part';
type Found = { rank: Rank; n: number };
type One = { rank: Rank; i: number };

const lookup = (page: Page, name: string, rank: Rank) =>
  (rank === 'rare' ? OTHERS : COMMON).map((role) => page.getByRole(role, { name, exact: rank !== 'part' })).reduce((a, b) => a.or(b));

/**
 * The controls of this name, the best first, which the page keeps as `__handroll.found`. Playwright finds them, and nothing else
 * does: a name worked out here as well differed from Playwright's, over a soft hyphen, a picture or a space, and pressed another.
 * It is asked for all of them at once, from the least to the best, so that what the page draws at one go is not half seen: the
 * very name, drawn with one that was found by a part, is there when it is looked for.
 */
async function named(page: Page, name: string, isInTime: () => boolean): Promise<Found[]> {
  const look = async (rank: Rank): Promise<Found> => ({
    rank,
    n: await lookup(page, name, rank).evaluateAll((els, rank) => (globalThis as unknown as InPage).__handroll.take(els, rank), rank),
  });
  const [part, rare, exact] = await Promise.all([look('part'), look('rare'), look('exact')]);
  // A later one may be another, beside the one that was meant. Those of the very name are among these too.
  if (!isInTime() || part.n <= exact.n) part.n = 0;
  return [exact, rare, part].filter(({ n }) => n);
}

/**
 * What a finger that comes down at this point would press, by the name the browser gives it. `words` say what is there when
 * that is no control, and `kept` whether it was still there once the browser had answered. All of it is sent at once, as the
 * page may put something else there in between.
 */
async function met(cdp: Cdp, { x, y }: Point, id: number): Promise<{ control: Control | null; words: string; kept: boolean }> {
  const ask = async (code: string, returnByValue = true) =>
    (await cdp.send('Runtime.evaluate', { expression: `window.__handroll.${code}`, returnByValue })).result;
  const [there, ...ids] = await Promise.all([ask(`meet(${x}, ${y})`), ...[0, 1, 2].map((n) => ask(`met[${n}]`, false))]);
  const { words, label } = there.value as { words: string; label: string };
  const nodesOf = async (n: number) =>
    ids[n]!.objectId ? ((await cdp.send('Accessibility.getPartialAXTree', { objectId: ids[n]!.objectId })).nodes as Ax[]) : [];
  const [nodes, [labelled], [passed], { value }] = await Promise.all([nodesOf(0), nodesOf(1), nodesOf(2), ask(`isKept(${x}, ${y})`)]);
  const kept = value === true;
  const by = new Map(nodes.map((node) => [node.nodeId, node]));
  for (let node = nodes[0]; node; node = by.get(node.parentId ?? '')!) {
    const control = controlOf(node);
    if (control.id === id || (PRESSED.has(control.role) && control.name)) return { control, words, kept };
    // One that is not shown at all has no name but its label's.
    if (labelled && control.id === labelled.backendDOMNodeId)
      return { control: { ...controlOf(passed!), name: plain(passed!.name?.value) || plain(label) }, words, kept };
  }
  return { control: null, words, kept };
}

type Point = { x: number; y: number };

/** Where to press a control, and which it is of how many of its name. */
type Choice = Point & { choice: { of: number; nth: number } };
/**
 * Why a control was not pressed: only what was seen when it was looked at, as it may be otherwise by now. `one` is that
 * that is pressed all the same in the end, as Playwright would: not one that moves, or that has left the page.
 */
type Unpressed = { why: string; one?: One; called?: string; instead?: boolean; covered?: boolean; unseen?: boolean };

/** Where to press the first of these controls that a finger can reach, or what was seen instead. */
async function placeOf(
  cdp: Cdp,
  press: Press,
  name: string,
  { rank, n }: Found,
): Promise<(Choice & { one: One; called: string; instead?: boolean }) | Unpressed> {
  let covered: number | null = null;
  let called = '';
  let why = 'no part of it was found in the window';
  for (let i = 0; i < n; i++) {
    const one = { rank, i };
    const [control, { result }] = await Promise.all([
      cdp.send('Runtime.evaluate', { expression: `window.__handroll.found.${rank}[${i}]` }).then(({ result }) => controlAt(cdp, result.objectId!)),
      cdp.send('Runtime.evaluate', {
        expression: `window.__handroll.place("${rank}", ${i}, ${covered})`,
        awaitPromise: true,
        returnByValue: true,
      }),
    ]);
    const placed = result.value as 'gone' | 'nowhere' | (Choice & { moves: boolean; disabled: boolean });
    if (placed === 'gone') return { why: 'it went out of the page' };
    if (placed === 'nowhere') continue;
    if (typeof placed?.x !== 'number') throw new Error('the page broke what looks at it');
    const [{ control: there, words, kept }] = await Promise.all([met(cdp, placed, control.id), press.over(placed.x, placed.y)]);
    if (!kept) return { why: 'what was at its place changed', one, called: control.name };
    // Chromium's name is compared with itself. A button in a link of the same name is pressed for it, and one that counts in its
    // name is the same for as long as what was asked for is in it.
    const same = there?.name === control.name ? there.id === control.id || there.name : there?.id === control.id && there.name.includes(name);
    if (same) {
      if (placed.moves) return { why: 'it was moving' };
      if (placed.disabled) return { why: 'it was disabled', one, called: control.name };
      return { ...placed, one, called: control.name };
    }
    if (there?.id === control.id) return { why: 'its name changed', one, called: control.name };
    // One of the same name in another row is not meant: only one over what covers the first, as in a sheet.
    if (covered === null) why = `${there ? `${there.role} "${there.name.slice(0, 40)}"` : words} was where it would be pressed`;
    if (covered === null) called = control.name;
    covered ??= i;
    if (rank === 'part') break; // one that has the name in its own in another way is another control
  }
  return { why, one: { rank, i: covered ?? 0 }, called, covered: covered !== null, unseen: covered === null };
}

/**
 * Presses at the point as any tap does. Answers with what the agent is to know of it, or null when the press was refused. It
 * says what was seen and no more: a page may take a tap without a click, or be another one by then.
 */
async function pressAt(page: Page, press: Press, { x, y }: Point, name: string): Promise<string | null> {
  await press.down(x, y);
  await sleep(TAP_MS / 2);
  await press.up();
  const state = '(() => { const { refused, seen, own } = window.__handroll; return { refused, seen, opened: !own.length }; })()';
  const after = (await orNull(
    page.evaluate(state).catch(() => ({ opened: true })),
    Date.now() + FIND_MS,
  )) as {
    refused?: boolean;
    seen?: { found: boolean; other: string } | null;
    opened: boolean;
  } | null;
  if (after?.refused) return null;
  if (after?.opened || after?.seen?.found) return '';
  // The page can write to `__handroll`, so what is read there is held to its type.
  const other = typeof after?.seen?.other === 'string' ? after.seen.other : '';
  if (!other) return `the run could not tell what the tap for "${name}" reached. Look at the picture`;
  return `the tap for "${name}" landed on "${plain(other).slice(0, 40)}"`;
}

/** Which control a tap was for, when there was more than one it could be for. The page answered it, so it is held to its type. */
function chosen(name: string, { choice }: Choice, { called = '', instead }: { called?: string; instead?: boolean }): string {
  if (instead) return `A control named "${name}" was found, but no part of it in the window, and the tap was for "${called.slice(0, 40)}"`;
  const [of, nth] = [Number(choice?.of), Number(choice?.nth)];
  return of > 1 ? `${of} controls were found for "${name}", and the tap was for number ${nth} of them${called && `, "${called.slice(0, 40)}"`}` : '';
}

/** Taps what has this name. Answers with what the agent is to know of the tap, if anything. */
async function tapNamed(page: Page, s: Seen, cdp: Cdp, name: string, press: Press): Promise<string> {
  let first = 0; // when the page first answered: one that is still loading may take long to
  let last: Unpressed | null = null; // what was seen of it, once it was found
  let isPart = false; // whether it was found by a part of its name
  for (;;) {
    const waited = first && Date.now() - first;
    const late = waited >= FIND_MS;
    const find = async (): Promise<{ place: Awaited<ReturnType<typeof placeOf>> | null }> => {
      const found = await named(page, name, () => isPart || !first || Date.now() - first < PART_MS);
      const [best] = found;
      if (!best) return { place: null };
      isPart ||= found.some(({ rank }) => rank === 'part');
      // One of the other roles is for when the common ones have had all their time: one of those may still be coming.
      if (best.rank === 'rare' && !late) return { place: { why: 'it was not one of the common controls' } };
      const place = await placeOf(cdp, press, name, best);
      // In the end one that can be seen is better than one that cannot, whatever its name.
      for (const next of late && 'unseen' in place && place.unseen ? found.slice(1) : []) {
        const other = await placeOf(cdp, press, name, next);
        if (!('unseen' in other && other.unseen)) return { place: { ...other, instead: true } };
      }
      return { place };
    };
    const got = await orNull(
      find().catch(() => ({ place: { why: 'the page did not say where it was' } as Unpressed })),
      Math.min(Date.now() + BUSY_MS, s.until),
    );
    if (Date.now() >= s.until) return new Promise(() => {}); // the step is over, and playSteps is about to say so
    if (!got) throw new Error(`the page did not say in ${BUSY_MS / 1000} s where "${name}" was. Tap its point, or have the page do less`);
    first ||= Date.now();
    let { place } = got;
    if (place && 'x' in place) {
      const how = await pressAt(page, press, place, name);
      if (how !== null) return [how, chosen(name, place, place)].filter(Boolean).join('. ');
      place = { why: 'what was at its place changed', one: place.one, called: place.called, instead: place.instead };
    }
    // What was over an earlier one for all that time is not waited for again.
    if (late || (place?.covered && place.why === s.cover)) {
      if (place?.covered) s.cover = place.why;
      // Found anew: the page may have drawn it again since.
      const one = place?.one;
      const box = one
        ? await orNull(
            lookup(page, name, one.rank).evaluateAll((els, one) => (globalThis as unknown as InPage).__handroll.box(els, one), one),
            Math.min(Date.now() + BUSY_MS, s.until),
          )
        : null;
      if (box) {
        await press.over(box.x, box.y);
        const how = await pressAt(page, press, box, name);
        return [how, `Before the tap, when "${name}" was last looked at, ${place!.why}`, chosen(name, box, place!)].filter(Boolean).join('. ');
      }
      if (place) throw new Error(`"${name}" was not tapped: when last looked at, ${place.why}. Tap its point`);
      const modal = await page.evaluate("!!document.querySelector('dialog:modal')").catch(() => false);
      const missing = last
        ? `"${name}" was found, and then was not found any more`
        : `no button, link, field, tab, checkbox or other control named "${name}" was found`;
      throw new Error(`${missing}${modal === true ? '. A modal dialog is open' : ''}`);
    }
    last = place ?? last;
    await sleep(POLL_MS * Math.random()); // not in step with a page's own timer
  }
}

/** Runs `work` once the last frame or `open` step is over: Chromium may never answer a screenshot that a navigation overtakes. */
function inTurn<T>(s: Seen, work: () => Promise<T>): Promise<T> {
  const mine = s.turn.then(work);
  s.turn = mine.catch(() => {});
  return mine;
}

async function perform(page: Page, s: Seen, cdp: Cdp, press: Press, step: PlayStep): Promise<void> {
  const start = Date.now();
  if ('offline' in step) {
    await page.context().setOffline(step.offline);
    s.cut = step.offline;
    // The page's network is back before its worker's, so the `online` the page heard asked for the queue to be sent too
    // early, and the worker does not try again. On a device both are back at once: say it again now that they are.
    if (!step.offline) await page.evaluate("void dispatchEvent(new Event('online'))");
  } else if ('open' in step) {
    await inTurn(s, () => page.goto(`${s.origin}${step.open}`, { waitUntil: 'load' }));
  } else if ('tap' in step) {
    if (typeof step.tap === 'string') {
      try {
        const line = await tapNamed(page, s, cdp, step.tap, press);
        if (line) record(s, 'info', `play: ${line}`);
      } catch (error) {
        // The next press is not held to this name.
        await orNull(page.evaluate('void (window.__handroll.aimed = window.__handroll.refused = false)'), Date.now() + FIND_MS);
        throw error;
      }
    } else {
      await press.over(...step.tap);
      await press.down(...step.tap);
      await sleep(TAP_MS / 2);
      await press.up();
    }
  } else if ('drag' in step) {
    const [first, ...rest] = step.drag;
    const each = step.ms / rest.length;
    await press.over(...first);
    await press.down(...first);
    let from = first;
    for (const [i, to] of rest.entries()) {
      // Each segment takes an equal share of `ms`, in moves at least MOVE_EVERY_MS apart.
      const moves = Math.max(1, Math.round(each / MOVE_EVERY_MS));
      for (let m = 1; m <= moves; m++) {
        await sleepUntil(start + i * each + (m / moves) * each);
        const f = m / moves;
        await press.move(from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f);
      }
      from = to;
    }
    await sleepUntil(start + step.ms);
    await press.up();
  } else if ('key' in step) {
    await page.keyboard.down(step.key);
    await sleepUntil(start + (step.ms ?? 0));
    await page.keyboard.up(step.key);
  } else if ('type' in step) {
    await page.keyboard.type(step.type);
  } else {
    await sleep(step.wait);
  }
}

/** Plays the steps from `t0`: each starts at its planned time, or at once when the one before ran late. */
async function playSteps(page: Page, s: Seen, steps: PlayStep[], t0: number, computer: boolean): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...touchPoints: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  const press: Press = computer
    ? { over: (x, y) => page.mouse.move(x, y), down: () => page.mouse.down(), move: (x, y) => page.mouse.move(x, y), up: () => page.mouse.up() }
    : {
        over: async () => {},
        down: (x, y) => touch('touchStart', { x, y }),
        move: (x, y) => touch('touchMove', { x, y }),
        up: () => touch('touchEnd'),
      };
  try {
    let planned = t0;
    for (const [i, step] of steps.entries()) {
      await sleepUntil(planned);
      const done = await orNull(
        perform(page, s, cdp, press, step).then(
          () => ({ error: null }),
          (error) => ({ error }),
        ),
        s.until,
      );
      if (!done) {
        record(s, 'error', `play: the time was up in step ${i + 1} of ${steps.length}, and no more were done. Play fewer steps in a run`);
        return;
      }
      if (done.error)
        record(s, 'error', `play: step ${i + 1} failed: ${(done.error instanceof Error ? done.error.message : String(done.error)).split('\n')[0]}`);
      planned += lengthOf(step);
    }
    await sleepUntil(planned);
  } finally {
    cdp.detach().catch(() => {}); // not waited for: a page that has stopped for good does not answer it
  }
}

async function shoot(page: Page, timeout?: number): Promise<string> {
  const picture = await page.screenshot({ type: 'jpeg', quality: 60, scale: 'css', timeout });
  return picture.toString('base64');
}

/**
 * Screenshots at their planned times from `t0`, each stamped with the time it was really taken. One that shows what the
 * one before it showed is left out, and so is one so late that the next is due as well. The last is taken at
 * `end`, which is after the steps, however late a slow page made them, so that it shows what they did. A page that never
 * answers has those taken before.
 */
async function takeFrames(page: Page, s: Seen, t0: number, times: number[], ends: number, end?: Promise<number>): Promise<{ at: number; image: string }[]> {
  const taken: { at: number; image: string }[] = [];
  for (const [i, planned] of times.entries()) {
    if (Date.now() - t0 >= (times[i + 1] ?? Infinity)) continue;
    await sleepUntil((i === times.length - 1 && (await end)) || t0 + planned);
    const shot = inTurn(s, async () => {
      const take = async (timeout?: number) => ({ at: Date.now() - t0, image: await shoot(page, timeout) });
      // Chromium may refuse or never answer a frame of a page that a tap on a link then left. The page it opened answers.
      return take(SHOT_MS).catch(() => take());
    });
    const frame = await orNull(shot, ends);
    if (frame && frame.image !== taken.at(-1)?.image) taken.push(frame);
  }
  return taken;
}

/** The first of the frames, the last, and as many between them as make `most`, evenly spaced. */
const thin = <T>(taken: T[], most: number): T[] =>
  taken.length <= most ? taken : Array.from({ length: most }, (_, i) => taken[Math.round((i * (taken.length - 1)) / (most - 1))]!);

/**
 * Where each of `n` frames goes on the sheet, as [x, y, width, height] in its pixels. A phone's last frame is large enough
 * to read, and those before it are half as wide, in two rows to its left. A computer's are in two columns.
 */
function layoutOf(n: number, computer: boolean): { width: number; height: number; places: number[][] } {
  if (computer) {
    const [w, h] = n === 1 ? [1280, 800] : [640, 400];
    return { width: Math.min(n, 2) * w, height: Math.ceil(n / 2) * h, places: Array.from({ length: n }, (_, i) => [(i % 2) * w, Math.floor(i / 2) * h, w, h]) };
  }
  const [w, h] = n <= 3 ? [195, 422] : [146, 316];
  const cols = Math.ceil((n - 1) / 2);
  const before = Array.from({ length: n - 1 }, (_, i) => [(i % cols) * w, Math.floor(i / cols) * h, w, h]);
  return { width: (cols + 2) * w, height: 2 * h, places: [...before, [cols * w, 0, 2 * w, 2 * h]] };
}

/** One JPEG of the frames, at most `LIMITS.play_sheet_bytes`, drawn in a second page of the browser. */
async function sheetOf(page: Page, taken: { at: number; image: string }[], computer: boolean): Promise<Uint8Array> {
  const other = await page.context().newPage();
  try {
    const arg = {
      frames: taken.map((f) => f.image),
      times: taken.map((f) => f.at),
      ...layoutOf(taken.length, computer),
      qualities: [0.8, 0.65, 0.5, 0.35, 0.2],
      scales: [1, 0.75, 0.55, 0.4, 0.3, 0.2, 0.14, 0.1],
      max: LIMITS.play_sheet_bytes,
    };
    const b64 = (await other.evaluate(`(${SHEET_SCRIPT})(${JSON.stringify(arg)})`)) as string | null;
    if (b64 === null) throw new Error(`a sheet of ${taken.length} frames does not fit in ${LIMITS.play_sheet_bytes} bytes`);
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } finally {
    await other.close().catch(() => {});
  }
}

export const unchecked = (width: number): WidthCheck => ({ width, checked: false, page_width: null, element: null, scroller: null });

/** `work`'s answer, or null once `until` has passed or it failed: for a check whose failure must cost the run nothing. */
export async function orNull<T>(work: Promise<T>, until: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), Math.max(0, until - Date.now()));
  });
  try {
    return await Promise.race([work.catch(() => null), late]);
  } finally {
    clearTimeout(timer);
  }
}

const seenOn = (page: Page): Seen => {
  const s = seen.get(page);
  if (!s) throw new Error('player.open must run on a page before player.play');
  return s;
};

const webglOf = async (page: Page) =>
  (await page.evaluate(`(() => { const s = window.__handroll; return { wanted_webgl: !!(s && s.wanted), webgl: !!(s && s.got) }; })()`)) as {
    wanted_webgl: boolean;
    webgl: boolean;
  };

/** An object, so a test replaces a method. */
export const player: {
  /** The input, checked before any browser opens: 400 for a step, a length or an address a play cannot take. */
  check(input: unknown): PlayInput;
  /** Sets the colour scheme, opens `url` and says whether the page asked for a WebGL context and whether it got one. */
  open(page: Page, url: string, input: PlayInput): Promise<{ wanted_webgl: boolean; webgl: boolean }>;
  /** The same of the open page now, since a page may ask only after it loaded. One that cannot say, as it moves to another page, asked for none. */
  webgl(page: Page): Promise<{ wanted_webgl: boolean; webgl: boolean }>;
  /** Plays the steps on the open page and answers, by `ends`, with the frames, the console and what a check page reported. */
  play(page: Page, input: PlayInput, ends?: number): Promise<PlayResult>;
  /** Whether the open page scrolls sideways at the width it has, and what sticks out. */
  sideways(page: Page): Promise<WidthCheck>;
  /**
   * Closes the played page and opens `url` at each width in turn, in the same browser, until `until`. Always answers, with
   * `checked: false` for a width that failed or was not reached. The caller has seen to it that the page can write nothing.
   */
  widths(page: Page, url: string, input: PlayInput, widths: number[], until: number): Promise<WidthCheck[]>;
  /**
   * Runs each of a layer's checks on the open page, in order, with what the play saw. A check that throws fails with
   * the error's message.
   */
  runChecks(page: Page, checks: NonNullable<PlayInput['checks']>, seen: Parameters<Check>[1]): Promise<LayerCheck[]>;
} = {
  check(input) {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) throw bad('the play is an object: { page?, steps?, dark?, computer? }');
    const { page, steps, dark, computer } = input as Record<string, unknown>;
    const checked: PlayInput = {};
    if (computer !== undefined) {
      if (typeof computer !== 'boolean') throw bad(`"computer" is true or false, not ${shown(computer)}`);
      checked.computer = computer;
    }
    if (page !== undefined && page !== '') {
      if (typeof page !== 'string') throw bad(`"page" is a path of the app such as "/levels.html", not ${shown(page)}`);
      checked.page = checkPath(page, '"page"');
    }
    if (steps !== undefined) {
      if (!Array.isArray(steps)) throw bad(`"steps" is a list of steps, each one of ${STEP_WORDS}`);
      if (steps.length > LIMITS.play_steps)
        throw bad(`${steps.length} steps is too many: a play has at most ${LIMITS.play_steps}; join waits and drop steps that do not matter`);
      checked.steps = steps.map((step, i) => checkStep(step, i + 1, deviceOf(checked.computer).viewport));
      const ms = checked.steps.reduce((sum, step) => sum + lengthOf(step), 0);
      if (ms > LIMITS.play_ms) {
        throw bad(
          `this play is ${ms.toLocaleString('en-US')} ms long and a play is at most ${LIMITS.play_ms.toLocaleString('en-US')} ms (a tap counts ${TAP_MS} ms): shorten a wait, a drag or a held key, or split it in two runs`,
        );
      }
    }
    if (dark !== undefined) {
      if (typeof dark !== 'boolean') throw bad(`"dark" is true or false, not ${shown(dark)}`);
      checked.dark = dark;
    }
    return checked;
  },

  async open(page, url, input) {
    const s = watch(page, new URL(url).origin);
    await page.setViewportSize(deviceOf(input.computer).viewport);
    await page.emulateMedia({ colorScheme: input.dark ? 'dark' : 'light' });
    await page.addInitScript(INIT_SCRIPT);
    if ((await page.goto(url, { waitUntil: 'load' }))?.status() !== 200) s.unserved = 'page';
    if (input.steps?.some((step) => 'offline' in step)) {
      // A page the worker did not control reads from the network, and what it read is not kept. A person's second visit is
      // the first one the worker answers, so a play that goes offline starts there.
      // Asked with `evaluate`, over and over: `waitForFunction` runs its text with `eval`, which the page's policy refuses.
      const until = Date.now() + WORKER_MS;
      let controlled = false;
      while (!(controlled = Boolean(await page.evaluate('!!(navigator.serviceWorker && navigator.serviceWorker.controller)'))) && Date.now() < until)
        await sleep(POLL_MS);
      if (!controlled)
        throw new CoreError(
          502,
          'upstream',
          `The app's service worker did not take control of the page within ${WORKER_MS / 1000} s, so the play could not test offline. The worker keeps every file of the draft before it starts: remove files the app does not load, or shrink large ones, and run again.`,
        );
      await page.goto(url, { waitUntil: 'load' });
      // The worker keeps a read once it is answered. Cut before that, the page has no records to show and looks at fault.
      await page.waitForLoadState('networkidle', { timeout: READS_MS }).catch(() => {});
    }
    return webglOf(page);
  },

  webgl: (page) => webglOf(page).catch(() => ({ wanted_webgl: false, webgl: false })),

  async play(page, input, ends = Date.now() + LIMITS.browser_run_ms) {
    const s = seenOn(page);
    const steps = input.steps ?? [];
    const t0 = Date.now();
    // The picture is drawn after its last frame.
    const shots = ends - REST_MS / 4;
    s.until = ends - REST_MS;
    const before = await orNull(sample(page), s.until);
    let taken: { at: number; image: string }[];
    let result: PlayResult['result'] = null;
    if (steps.length > 0) {
      const times = frameTimes(
        steps.reduce((sum, step) => sum + lengthOf(step), 0),
        input.computer ? COMPUTER_FRAMES : LIMITS.play_frames,
      );
      const end = playSteps(page, s, steps, t0, Boolean(input.computer)).then(() => Math.max(t0 + times.at(-1)!, Date.now() + LATE_MS));
      [, taken] = await Promise.all([end, takeFrames(page, s, t0, times, shots, end)]);
      taken = thin(taken, input.computer ? COMPUTER_FRAMES : SHOWN);
      result = await orNull(verdict(page, s), shots);
    } else {
      // A check page reports in its title, so the run waits for that; the front page is only given time to draw.
      if (input.page) {
        const until = t0 + LIMITS.check_ms;
        while (Date.now() < until && (result = await verdict(page, s)) === null) await sleep(Math.min(POLL_MS, until - Date.now()));
        if (result === null)
          record(s, 'error', `play: the page never reported: its title did not start with "pass:" or "fail:" in ${LIMITS.check_ms / 1000} s`);
      } else await sleep(QUIET_MS);
      taken = (await takeFrames(page, s, Date.now(), [0], shots)).map(({ image }) => ({ at: Date.now() - t0, image }));
    }
    const after = await orNull(sample(page), shots);
    const broken = await orNull(brokenOf(page, s), shots);
    const sheet = taken.length ? await orNull(sheetOf(page, taken, Boolean(input.computer)), ends) : null;
    if (!sheet) record(s, 'error', 'play: the page did not let a picture of it be taken');
    return {
      result,
      console: [...s.lines], // the page goes on after its play, and what it logs then is not the play's
      cut: s.total - s.lines.length,
      frames: sheet ? taken.map((f) => f.at) : [],
      frames_per_second: ratePerSecond(before, after),
      refused: [...s.refused],
      pictures: [...s.pictures],
      broken,
      sheet: sheet ?? new Uint8Array(),
    };
  },

  async sideways(page) {
    const { width } = page.viewportSize()!;
    // The page can change what its own code is answered, so what is read is held to its type.
    const look = async (): Promise<WidthCheck> => {
      const found = (await page.evaluate(`${SIDEWAYS_SCRIPT}(${width})`)) as Record<string, unknown> | null;
      const said = (name: unknown) => (typeof name === 'string' ? name.slice(0, ELEMENT_CHARS) : null);
      const page_width = Number.isFinite(found?.page_width) ? (found!.page_width as number) : null;
      return { width, checked: true, page_width, element: said(found?.element), scroller: said(found?.scroller) };
    };
    const first = await look();
    if (first.page_width === null && first.scroller === null) return first;
    await sleep(STILL_MS);
    return look();
  },

  async widths(page, url, input, widths, until) {
    const context = page.context();
    const measure = async (width: number): Promise<WidthCheck> => {
      const other = await context.newPage();
      try {
        await other.setViewportSize({ width, height: width < COMPUTER.width ? PHONE.height : COMPUTER.height });
        await other.emulateMedia({ colorScheme: input.dark ? 'dark' : 'light' });
        const status = (await other.goto(url, { waitUntil: 'load' }))?.status();
        if (status !== 200) throw new Error(`the page answered ${status}`);
        await other.waitForLoadState('networkidle', { timeout: IDLE_MS }).catch(() => {});
        return await player.sideways(other);
      } finally {
        await other.close().catch(() => {});
      }
    };
    // Closed first: it would go on running beside the others. The network it may have cut is the whole browser's.
    const ready = async () => {
      await page.close();
      if (seen.get(page)?.cut) await context.setOffline(false);
      return true;
    };
    const open = await orNull(ready(), until);
    const found: WidthCheck[] = [];
    for (const width of widths) {
      const one = open && Date.now() < until ? await orNull(measure(width), until) : null;
      found.push(one ?? unchecked(width));
    }
    return found;
  },

  async runChecks(page, checks, seen) {
    const found: LayerCheck[] = [];
    for (const { layer, name, check } of checks) {
      let verdict: unknown;
      try {
        verdict = await check(page, seen);
      } catch (error) {
        verdict = error instanceof Error ? error.message : String(error);
      }
      // A check answers true or a sentence; anything else is a check that is wrong, and fails with what it answered.
      const pass = verdict === true;
      found.push({
        layer,
        name,
        pass,
        text: pass ? '' : clip(typeof verdict === 'string' && verdict !== '' ? verdict : `the check answered ${shown(verdict)}`),
      });
    }
    return found;
  },
};
