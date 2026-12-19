// A play: the steps of a run, played on one page of a browser, and what the page showed while they ran. It takes a
// Playwright page and nothing of the Worker, so the same code runs in the Worker and in a test's own Chromium.
import type { Page } from '@cloudflare/playwright';
import { CoreError, LIMITS, type Check, type LayerCheck, type PlayInput, type PlayResult, type PlayStep } from '../contract';

const WINDOW = { width: 390, height: 844 };
const TAP_MS = 100; // what a tap adds to a play's length: a touch held for half of it, then the rest of the time to settle
const FRAME_EVERY_MS = 500;
const TAIL_MS = 1_000; // frames go on this long after the last step, so what the steps did is seen
const QUIET_MS = 2_000; // a run with no steps and no page: the front page is given this long to draw
const POLL_MS = 100;
const FIND_MS = 1_000; // how long a tap by name looks for its control
const MOVE_EVERY_MS = 25; // one touchMove at least this often in a drag
const ROLES = ['button', 'link', 'textbox', 'tab', 'checkbox'] as const;

// The in-page code is strings, not functions: this file is bundled for the Worker, and a bundler may rewrite a function's
// body (a helper call added for its name) in a way that does not exist in the page it is sent to.

// Runs before any page script, in the top frame. `window.__handroll` is what `play` reads back: the page's own
// requestAnimationFrame count, the first title that reported a check, and whether `getContext` was asked for WebGL and
// answered with a context.
const INIT_SCRIPT = `(() => {
  if (window.top !== window) return;
  const s = (window.__handroll = { frames: 0, born: performance.now(), report: null, wanted: false, got: false });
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
const SHEET_SCRIPT = `async ({ frames, times, tile, cols, qualities, scales, max }) => {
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
    c.font = 'bold ' + Math.max(7, Math.round(w * 0.07)) + 'px sans-serif';
    c.textBaseline = 'top';
    images.forEach((image, i) => {
      const x = (i % cols) * w, y = Math.floor(i / cols) * h;
      c.drawImage(image, x, y, w, h);
      const label = (times[i] / 1000).toFixed(1) + 's';
      const pad = Math.max(2, w * 0.015);
      c.fillStyle = 'rgba(0,0,0,0.75)';
      c.fillRect(x, y, c.measureText(label).width + 2 * pad, w * 0.07 + 2 * pad);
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

const bad = (message: string) => new CoreError(400, 'bad_request', message);
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms)));
const sleepUntil = (at: number) => sleep(at - Date.now());
const shown = (value: unknown) => {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 80 ? `${text.slice(0, 79)}…` : text;
};

const isPoint = (p: unknown): p is [number, number] =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
  p[0] >= 0 &&
  p[0] <= WINDOW.width &&
  p[1] >= 0 &&
  p[1] <= WINDOW.height;
const isMs = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0;

const STEP_KEYS = { tap: [], drag: ['ms'], key: ['ms'], type: [], wait: [] } as const;
const STEP_WORDS = 'tap, drag, key, type or wait';

/** A step's length in ms, as `LIMITS.play_ms` counts it. */
const lengthOf = (step: PlayStep): number => {
  if ('tap' in step) return TAP_MS;
  if ('drag' in step) return step.ms;
  if ('key' in step) return step.ms ?? 0;
  if ('wait' in step) return step.wait;
  return 0;
};

function checkStep(raw: unknown, n: number): PlayStep {
  const at = `step ${n}`;
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw bad(`${at} is ${shown(raw)}: a step is an object with one of ${STEP_WORDS}`);
  const step = raw as Record<string, unknown>;
  const kinds = (Object.keys(STEP_KEYS) as (keyof typeof STEP_KEYS)[]).filter((k) => k in step);
  if (kinds.length !== 1) throw bad(`${at} is ${shown(raw)}: a step has exactly one of ${STEP_WORDS}`);
  const kind = kinds[0];
  const extra = Object.keys(step).find((k) => k !== kind && !(STEP_KEYS[kind] as readonly string[]).includes(k));
  if (extra !== undefined) throw bad(`${at} has "${extra}", which a ${kind} step does not take`);
  const off = (what: string) =>
    bad(`${at}: ${what} is outside the ${WINDOW.width} by ${WINDOW.height} window; give x from 0 to ${WINDOW.width} and y from 0 to ${WINDOW.height}`);
  switch (kind) {
    case 'tap':
      if (typeof step.tap === 'string' && step.tap !== '') return { tap: step.tap };
      if (isPoint(step.tap)) return { tap: step.tap };
      if (Array.isArray(step.tap) && step.tap.length === 2 && step.tap.every((v) => typeof v === 'number')) throw off(`the point ${shown(step.tap)}`);
      throw bad(`${at}: tap takes a point [x, y] or the name of a control such as "Save", not ${shown(step.tap)}`);
    case 'drag': {
      if (!Array.isArray(step.drag) || step.drag.length < 2) throw bad(`${at}: drag takes at least two points, [[x, y], [x, y], …]`);
      const bounds = step.drag.find((p) => !isPoint(p));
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
  }
}

/** What a page has shown since `open`: kept beside the page, since `open` and `play` are separate calls. */
interface Seen {
  lines: { level: string; text: string }[];
  total: number;
  refused: Set<string>;
  /** The first uncaught error's message. */
  threw: string | null;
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

function watch(page: Page): Seen {
  const s: Seen = { lines: [], total: 0, refused: new Set(), threw: null };
  seen.set(page, s);
  page.on('console', (message) => {
    // Chromium also logs a failed load without its address; the request events below say it with the address.
    if (message.type() === 'error' && message.text().startsWith('Failed to load resource')) return;
    record(s, message.type(), message.text());
  });
  page.on('pageerror', (error) => {
    s.threw ??= error.message;
    record(s, 'error', `uncaught: ${error.message}`);
  });
  page.on('dialog', (dialog) => {
    record(s, 'dialog', `${dialog.type()}: ${dialog.message()}`);
    dialog.dismiss().catch(() => {});
  });
  page.on('requestfailed', (request) => {
    const why = request.failure()?.errorText ?? 'failed';
    if (why.includes('ERR_ABORTED')) return; // the page itself stopped it
    record(s, 'error', `request failed: ${request.url()} (${why})`);
    if (why.includes('BLOCKED')) {
      const host = hostOf(request.url());
      if (host) s.refused.add(host);
    }
  });
  page.on('response', (response) => {
    if (response.status() < 400) return;
    if (response.status() === 403 && response.headers()['cf-mitigated'] === 'guardrails') {
      record(s, 'error', `refused: ${response.url()}`);
      const host = hostOf(response.url());
      if (host) s.refused.add(host);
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

/** The ms from the first step at which frames are taken: every 0.5 s, or `LIMITS.play_frames` evenly spaced over the same span. */
function frameTimes(stepsMs: number, hasSteps: boolean): number[] {
  if (!hasSteps) return [0];
  const span = stepsMs + TAIL_MS;
  const n = Math.min(LIMITS.play_frames, Math.floor(span / FRAME_EVERY_MS) + 1);
  return Array.from({ length: n }, (_, i) => (n === 1 ? 0 : (i * span) / (n - 1)));
}

type Touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number, y?: number) => Promise<unknown>;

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

async function perform(page: Page, touch: Touch, step: PlayStep): Promise<void> {
  const start = Date.now();
  if ('tap' in step) {
    const { x, y } = typeof step.tap === 'string' ? await findControl(page, step.tap) : { x: step.tap[0], y: step.tap[1] };
    await touch('touchStart', x, y);
    await sleep(TAP_MS / 2);
    await touch('touchEnd');
  } else if ('drag' in step) {
    const [first, ...rest] = step.drag;
    const each = step.ms / rest.length;
    await touch('touchStart', first[0], first[1]);
    let from = first;
    for (const [i, to] of rest.entries()) {
      // Each segment takes an equal share of `ms`, in moves at least MOVE_EVERY_MS apart.
      const moves = Math.max(1, Math.round(each / MOVE_EVERY_MS));
      for (let m = 1; m <= moves; m++) {
        await sleepUntil(start + i * each + (m / moves) * each);
        const f = m / moves;
        await touch('touchMove', from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f);
      }
      from = to;
    }
    await sleepUntil(start + step.ms);
    await touch('touchEnd');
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
async function playSteps(page: Page, s: Seen, steps: PlayStep[], t0: number): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const touch: Touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined || y === undefined ? [] : [{ x, y }] });
  try {
    let planned = t0;
    for (const [i, step] of steps.entries()) {
      await sleepUntil(planned);
      try {
        await perform(page, touch, step);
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
async function takeFrames(page: Page, t0: number, times: number[]): Promise<{ at: number; image: string }[]> {
  const taken: { at: number; image: string }[] = [];
  for (const planned of times) {
    await sleepUntil(t0 + planned);
    const at = Date.now() - t0;
    taken.push({ at: Math.round(at), image: await shoot(page) });
  }
  return taken;
}

/** One JPEG of the frames, at most `LIMITS.play_sheet_bytes`, drawn in a second page of the browser. */
async function sheetOf(page: Page, taken: { at: number; image: string }[]): Promise<Uint8Array> {
  const n = taken.length;
  const [tile, cols] = n <= 3 ? [390, 3] : n <= 8 ? [292, 4] : [195, 6];
  const other = await page.context().newPage();
  try {
    const arg = {
      frames: taken.map((f) => f.image),
      times: taken.map((f) => f.at),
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

const seenOn = (page: Page): Seen => {
  const s = seen.get(page);
  if (!s) throw new Error('player.open must run on a page before player.play');
  return s;
};

/** An object, so a test replaces a method. */
export const player: {
  /** The input, checked before any browser opens: 400 for a step, a length or an address a play cannot take. */
  check(input: unknown): PlayInput;
  /** Sets the colour scheme, opens `url` and says whether the page asked for a WebGL context and whether it got one. */
  open(page: Page, url: string, input: PlayInput): Promise<{ wanted_webgl: boolean; webgl: boolean }>;
  /** Plays the steps on the open page and answers with the frames, the console and what a check page reported. */
  play(page: Page, input: PlayInput): Promise<PlayResult>;
  /**
   * Runs each of a layer's checks on the open page, in order, with what the play saw. A check that throws fails with
   * the error's message.
   */
  runChecks(page: Page, checks: NonNullable<PlayInput['checks']>, seen: Parameters<Check>[1]): Promise<LayerCheck[]>;
} = {
  check(input) {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) throw bad('the play is an object: { page?, steps?, dark? }');
    const { page, steps, dark } = input as Record<string, unknown>;
    const checked: PlayInput = {};
    if (page !== undefined && page !== '') {
      if (typeof page !== 'string') throw bad(`"page" is a path of the app such as "/levels.html", not ${shown(page)}`);
      if (/^[a-z][a-z0-9+.-]*:/i.test(page) || page.startsWith('//') || page.includes('\\'))
        throw bad(`"page" is a path of the app such as "/levels.html", not an address: ${shown(page)}`);
      let decoded = page;
      try {
        decoded = decodeURIComponent(page);
      } catch {
        // an escape that does not decode is left as written; the path is still checked as written
      }
      if (page.includes('..') || decoded.includes('..')) throw bad(`"page" must not contain "..": ${shown(page)}; give the path from the app's root`);
      checked.page = page.startsWith('/') ? page : `/${page}`;
    }
    if (steps !== undefined) {
      if (!Array.isArray(steps)) throw bad('"steps" is a list of steps, each one of tap, drag, key, type or wait');
      if (steps.length > LIMITS.play_steps)
        throw bad(`${steps.length} steps is too many: a play has at most ${LIMITS.play_steps}; join waits and drop steps that do not matter`);
      checked.steps = steps.map((step, i) => checkStep(step, i + 1));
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
    watch(page);
    await page.setViewportSize(WINDOW);
    await page.emulateMedia({ colorScheme: input.dark ? 'dark' : 'light' });
    await page.addInitScript(INIT_SCRIPT);
    await page.goto(url, { waitUntil: 'load' });
    const asked = (await page.evaluate(`(() => { const s = window.__handroll; return { wanted: !!(s && s.wanted), got: !!(s && s.got) }; })()`)) as {
      wanted: boolean;
      got: boolean;
    };
    return { wanted_webgl: asked.wanted, webgl: asked.got };
  },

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
        true,
      );
      [, taken] = await Promise.all([playSteps(page, s, steps, t0), takeFrames(page, t0, times)]);
      result = await verdict(page, s);
    } else {
      // A check page reports in its title, so the run waits for that; the front page is only given time to draw.
      if (input.page) {
        const until = t0 + LIMITS.check_ms;
        while (Date.now() < until && (result = await verdict(page, s)) === null) await sleep(Math.min(POLL_MS, until - Date.now()));
        if (result === null)
          record(s, 'error', `play: the page never reported: its title did not start with "pass:" or "fail:" in ${LIMITS.check_ms / 1000} s`);
      } else await sleep(QUIET_MS);
      taken = await takeFrames(page, Date.now(), [0]);
      taken[0].at = Date.now() - t0;
    }
    const after = await sample(page);
    return {
      result,
      console: s.lines,
      cut: s.total - s.lines.length,
      frames: taken.map((f) => f.at),
      frames_per_second: ratePerSecond(before, after),
      refused: [...s.refused],
      sheet: await sheetOf(page, taken),
    };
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
