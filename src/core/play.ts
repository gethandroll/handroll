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
const COMPUTER_FRAMES = 4; // a computer's frame is wide: more of them, in the bytes of one sheet, and its text cannot be read
const QUIET_MS = 2_000; // a run with no steps and no page: the front page is given this long to draw
const POLL_MS = 100;
const FIND_MS = 1_000; // how long a tap by name looks for its control
const MOVE_EVERY_MS = 25; // one touchMove at least this often in a drag
const WORKER_MS = 10_000; // how long a play with an offline step waits for the service worker to control the page
const BROKEN_MAX = 20; // why a page did not start, as many reasons as are kept of each kind
const ROLES = ['button', 'link', 'textbox', 'tab', 'checkbox'] as const;

// The in-page code is strings, not functions: this file is bundled for the Worker, and a bundler may rewrite a function's
// body (a helper call added for its name) in a way that does not exist in the page it is sent to.

// Runs before any page script, in the top frame. `window.__handroll` is what `play` reads back: the page's own
// requestAnimationFrame count, the first title that reported a check, whether `getContext` was asked for WebGL and
// answered with a context, where each uncaught error was, and each script that did not load. A missing static import
// raises no error of its own: only the `error` event of the script tag that asked for it tells, and it does not bubble.
const INIT_SCRIPT = `(() => {
  if (window.top !== window) return;
  const s = (window.__handroll = { frames: 0, born: performance.now(), report: null, wanted: false, got: false, errors: [], unloaded: [] });
  addEventListener('error', (e) => {
    if (e.target instanceof HTMLScriptElement) s.unloaded.length < ${BROKEN_MAX} && s.unloaded.push(e.target.src);
    else if (e instanceof ErrorEvent && s.errors.length < ${BROKEN_MAX}) s.errors.push({ text: e.message, url: e.filename, line: e.lineno });
  }, true);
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

// Lays the frames out on a canvas, each with its time, and encodes it: the best quality that fits, at the largest scale
// that has one. Evaluated in a second page, which has a canvas and the page's own JPEG encoder.
const SHEET_SCRIPT = `async ({ frames, times, mark, tile, cols, qualities, scales, max }) => {
  const images = await Promise.all(frames.map(async (b64) => {
    const image = new Image();
    image.src = 'data:image/jpeg;base64,' + b64;
    await image.decode();
    return image;
  }));
  const th = Math.round((images[0].height * tile) / images[0].width);
  const across = Math.min(cols, images.length);
  const rows = Math.ceil(images.length / cols);
  const canvas = document.createElement('canvas');
  for (const scale of scales) {
    const w = tile * scale, h = th * scale;
    canvas.width = Math.round(across * w);
    canvas.height = Math.round(rows * h);
    const c = canvas.getContext('2d');
    c.fillStyle = '#fff';
    c.fillRect(0, 0, canvas.width, canvas.height);
    c.font = 'bold ' + Math.max(7, Math.round(Math.min(w, h) * mark)) + 'px sans-serif';
    c.textBaseline = 'top';
    images.forEach((image, i) => {
      const x = (i % cols) * w, y = Math.floor(i / cols) * h;
      c.drawImage(image, x, y, w, h);
      if (images.length === 1) return; // its time tells nothing, and would cover the page
      const label = (times[i] / 1000).toFixed(1) + 's';
      const pad = Math.max(2, (w * mark) / 5);
      c.fillStyle = 'rgba(0,0,0,0.75)';
      c.fillRect(x, y, c.measureText(label).width + 2 * pad, Math.min(w, h) * mark + 2 * pad);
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

/** Puts the finger or the mouse button down at a point, moves it there, or lets it go. */
type Press = { down(x: number, y: number): Promise<unknown>; move(x: number, y: number): Promise<unknown>; up(): Promise<unknown> };

async function findControl(page: Page, name: string): Promise<{ x: number; y: number }> {
  const until = Date.now() + FIND_MS;
  for (;;) {
    // The exact name first, so "Save" is not the first of "Saved items" and "Save".
    for (const exact of [true, false]) {
      const found = ROLES.map((role) => page.getByRole(role, { name, exact }))
        .reduce((a, b) => a.or(b))
        .first();
      if ((await found.count()) === 0) continue;
      await found.scrollIntoViewIfNeeded({ timeout: FIND_MS });
      const box = await found.boundingBox({ timeout: FIND_MS });
      if (box) return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    }
    if (Date.now() >= until) throw new Error(`no button, link, textbox, tab or checkbox is named "${name}"`);
    await sleep(POLL_MS);
  }
}

/** Runs `work` once the last frame or `open` step is over: Chromium may never answer a screenshot that a navigation overtakes. */
function inTurn<T>(s: Seen, work: () => Promise<T>): Promise<T> {
  const mine = s.turn.then(work);
  s.turn = mine.catch(() => {});
  return mine;
}

async function perform(page: Page, s: Seen, press: Press, step: PlayStep): Promise<void> {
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
    const { x, y } = typeof step.tap === 'string' ? await findControl(page, step.tap) : { x: step.tap[0], y: step.tap[1] };
    await press.down(x, y);
    await sleep(TAP_MS / 2);
    await press.up();
  } else if ('drag' in step) {
    const [first, ...rest] = step.drag;
    const each = step.ms / rest.length;
    await press.down(first[0], first[1]);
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
    ? { down: (x, y) => page.mouse.move(x, y).then(() => page.mouse.down()), move: (x, y) => page.mouse.move(x, y), up: () => page.mouse.up() }
    : { down: (x, y) => touch('touchStart', { x, y }), move: (x, y) => touch('touchMove', { x, y }), up: () => touch('touchEnd') };
  try {
    let planned = t0;
    for (const [i, step] of steps.entries()) {
      await sleepUntil(planned);
      try {
        await perform(page, s, press, step);
      } catch (error) {
        record(s, 'error', `play: step ${i + 1} failed: ${(error instanceof Error ? error.message : String(error)).split('\n')[0]}`);
      }
      planned += lengthOf(step);
    }
    await sleepUntil(planned);
  } finally {
    await cdp.detach().catch(() => {});
  }
}

async function shoot(page: Page): Promise<string> {
  const picture = await page.screenshot({ type: 'jpeg', quality: 60, scale: 'css' });
  return picture.toString('base64');
}

/** Screenshots at their planned times from `t0`; each is stamped with the time it was really taken. */
async function takeFrames(page: Page, s: Seen, t0: number, times: number[]): Promise<{ at: number; image: string }[]> {
  const taken: { at: number; image: string }[] = [];
  for (const planned of times) {
    await sleepUntil(t0 + planned);
    await inTurn(s, async () => {
      const at = Date.now() - t0;
      taken.push({ at: Math.round(at), image: await shoot(page) });
    });
  }
  return taken;
}

/** One JPEG of the frames, at most `LIMITS.play_sheet_bytes`, drawn in a second page of the browser. */
async function sheetOf(page: Page, taken: { at: number; image: string }[], computer: boolean): Promise<Uint8Array> {
  const n = taken.length;
  const [tile, cols] = computer ? (n === 1 ? [1280, 1] : [640, 2]) : n <= 3 ? [390, 3] : n <= 8 ? [292, 4] : [195, 6];
  const other = await page.context().newPage();
  try {
    const arg = {
      frames: taken.map((f) => f.image),
      times: taken.map((f) => f.at),
      mark: computer ? 0.03 : 0.07, // the time's height in a frame: a computer's top left is where its tabs and title are
      tile,
      cols,
      qualities: [0.8, 0.65, 0.5, 0.35, 0.2],
      scales: [1, 0.75, 0.55, 0.4, 0.3, 0.2, 0.14, 0.1],
      max: LIMITS.play_sheet_bytes,
    };
    const b64 = (await other.evaluate(`(${SHEET_SCRIPT})(${JSON.stringify(arg)})`)) as string | null;
    if (b64 === null) throw new Error(`a sheet of ${n} frames does not fit in ${LIMITS.play_sheet_bytes} bytes`);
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
  /** Plays the steps on the open page and answers with the frames, the console and what a check page reported. */
  play(page: Page, input: PlayInput): Promise<PlayResult>;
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
    }
    return webglOf(page);
  },

  webgl: (page) => webglOf(page).catch(() => ({ wanted_webgl: false, webgl: false })),

  async play(page, input) {
    const s = seenOn(page);
    const steps = input.steps ?? [];
    const t0 = Date.now();
    const before = await sample(page);
    let taken: { at: number; image: string }[];
    let result: PlayResult['result'] = null;
    if (steps.length > 0) {
      const times = frameTimes(
        steps.reduce((sum, step) => sum + lengthOf(step), 0),
        input.computer ? COMPUTER_FRAMES : LIMITS.play_frames,
      );
      [, taken] = await Promise.all([playSteps(page, s, steps, t0, Boolean(input.computer)), takeFrames(page, s, t0, times)]);
      result = await verdict(page, s);
    } else {
      // A check page reports in its title, so the run waits for that; the front page is only given time to draw.
      if (input.page) {
        const until = t0 + LIMITS.check_ms;
        while (Date.now() < until && (result = await verdict(page, s)) === null) await sleep(Math.min(POLL_MS, until - Date.now()));
        if (result === null)
          record(s, 'error', `play: the page never reported: its title did not start with "pass:" or "fail:" in ${LIMITS.check_ms / 1000} s`);
      } else await sleep(QUIET_MS);
      taken = await takeFrames(page, s, Date.now(), [0]);
      taken[0].at = Date.now() - t0;
    }
    const after = await sample(page);
    return {
      result,
      console: [...s.lines], // the page goes on after its play, and what it logs then is not the play's
      cut: s.total - s.lines.length,
      frames: taken.map((f) => f.at),
      frames_per_second: ratePerSecond(before, after),
      refused: [...s.refused],
      pictures: [...s.pictures],
      broken: await brokenOf(page, s),
      sheet: await sheetOf(page, taken, Boolean(input.computer)),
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
