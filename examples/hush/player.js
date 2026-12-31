// Plays a night's file (mix.js), and knows what was heard.
//
// The sound goes through an <audio> element with a file behind it, not through an AudioContext: iPhones have suspended
// the latter behind a locked screen in one version or another, and a page asleep cannot fade anything itself. An
// element's `volume` cannot be set on an iPhone either, which is one more reason for the fade to be in the file.
//
// A changed mix is a new file of the same night, which a second element takes up where the first one is.
import { CLIP, LONGEST, SOFT, fadeFor, faded, gainOf, silence } from './mix.js';

const RESUME = 15 * 60_000; // stopped for less than this, it goes on where it was, its timer too
const NIGHT = 'hush.night';
const now = Date.now;

export function createPlayer({ changed, storage }) {
  const worker = new Worker('/worker.js', { type: 'module' });
  const elements = [new Audio(), new Audio()];
  const nothing = URL.createObjectURL(silence());
  let current = elements[0];
  let opened = false; // a tap has played both elements, so they may sound later, when no tap is near
  let mix = {};
  let minutes = null;
  /** How long a file may be, in seconds. A phone that will not play a long one gets shorter ones, one after another. */
  const limits = [LONGEST, 3600, 600];

  /** Where in the night a file is: the night, the second of it the file begins at, and when it is silent, in its own seconds. */
  let course = null;
  let asked = { id: 0 }; // the latest file asked of the worker, and its course
  let file = null; // that file, once it is here: { url, course }
  let asking;

  const state = {
    phase: 'stopped', // or 'starting', 'playing'
    note: null, // what the person should be told: { kind, at, minutes }
  };
  let held = false; // what was stopped can go on, and `asked` is for that
  let mark = null; // where the sound was at some time of the clock
  let night = null; // kept on the device: { from, heard, last, ends, over }

  const place = () => current.currentTime;
  const left = () => (course?.until == null ? null : Math.max(0, course.until - place()));
  /** A course from another second of the night, silent at the same time. */
  const from = (it, start) => ({ ...it, start, until: it.until && it.until + it.start - start });
  const real = (el) => el.src.startsWith('blob:') && el.src !== nothing;
  const keep = () => {
    try {
      storage?.setItem(NIGHT, JSON.stringify(night));
    } catch {} // full or refused: only the word about last night is missed
  };

  // ---- the file ----

  /** Asks for the file of the mix and timer as they are: from where the sound is, or for a new night. */
  function ask() {
    clearTimeout(asking);
    file = null;
    let next = { night: Math.floor(Math.random() * 2 ** 31), start: 0, until: minutes && minutes * 60, fade: fadeFor((minutes ?? 0) * 60) };
    if (state.phase === 'playing' || held) {
      // A little before the place it takes over at, which leaves the soft beginning of the file unheard. One that was
      // stopped begins with it.
      const back = held ? 0 : place() < 4 ? place() : 3;
      next = from(course, course.start + Math.floor(place() - back));
    }
    asked = { id: asked.id + 1, course: next };
    worker.postMessage({ id: asked.id, sounds: Object.entries(mix).map(([id, loud]) => [id, gainOf(loud)]), ...next, limit: limits[0], hurry: state.phase !== 'playing' });
  }
  const forget = (url) => url && elements.every((el) => el.src !== url) && URL.revokeObjectURL(url);
  worker.onmessage = ({ data: { id, blob } }) => {
    if (id !== asked.id) return;
    const old = file?.url;
    file = { url: URL.createObjectURL(blob), course: asked.course };
    forget(old);
    if (state.phase === 'playing') swap();
    else if (state.phase === 'starting' && course !== asked.course && (!held || current.paused)) begin();
  };
  function broken(error) {
    state.phase = 'stopped';
    state.note = { kind: error?.name === 'NotAllowedError' ? 'tap' : 'broken' };
    changed();
  }
  worker.onerror = broken;
  /** The phone refused a file. False when even the shortest was. */
  function shorter() {
    if (limits.length < 2) return false;
    limits.shift();
    ask();
    return true;
  }

  function load(el, url) {
    const old = real(el) && el.src !== url ? el.src : null;
    el.src = url;
    el.loop = url !== nothing && course.until === null;
    forget(old);
  }

  // ---- sounding ----

  /** From the start of the file. */
  async function begin() {
    const it = file;
    held = false;
    // Not the one that is still on its way out.
    current = elements.find((el) => el.paused) ?? current;
    course = it.course;
    for (const el of elements) if (el === current || el.paused) load(el, el === current ? it.url : nothing);
    slide(current, 1, 0);
    try {
      await current.play();
    } catch (error) {
      // A better file that came meanwhile has taken its place.
      if (file !== it || state.phase !== 'starting') return;
      course = null;
      if (!current.error || !shorter()) broken(error);
    }
  }

  const once = (el, type) =>
    new Promise((done, fail) => {
      el.addEventListener(type, done, { once: true });
      el.addEventListener('error', fail, { once: true });
    });
  const slides = (() => {
    const el = new Audio();
    el.volume = 0.5;
    return el.volume === 0.5 ? new Map() : null;
  })();
  /** Louder or quieter in `ms`, by the clock, for a hidden page's timers are slow. On an iPhone it changes nothing. */
  function slide(el, to, ms) {
    if (!slides) return;
    clearInterval(slides.get(el));
    if (!ms) return void (el.volume = to);
    return new Promise((done) => {
      const from = el.volume;
      const start = performance.now();
      const step = () => {
        const part = Math.min(1, (performance.now() - start) / ms);
        el.volume = from + (to - from) * part;
        if (part === 1) done(clearInterval(slides.get(el)));
      };
      slides.set(el, setInterval(step, 15));
    });
  }
  /** Quiets an element in `ms`, stops it and lets go of its file. Where volume cannot be set it stops at once. */
  async function quiet(el, ms) {
    if (slides) await slide(el, 0, ms);
    el.pause();
    if (el !== current) load(el, nothing);
  }

  let leaving = false; // stopped by a tap, and not yet silent
  let swapping = false;
  let undo = null; // gives the sound back to the old file, while the new one was told to play and has not begun
  /** Takes the sound over to the newest file, at the same place of the night. */
  async function swap() {
    if (swapping) return;
    swapping = true;
    while (file && state.phase === 'playing' && current.src !== file.url) {
      const it = file;
      const old = current;
      const was = course;
      const next = elements.find((el) => el !== old);
      try {
        slide(next, 0, 0);
        next.src = it.url;
        next.loop = it.course.until === null;
        await once(next, 'loadedmetadata');
        const there = once(next, 'seeked');
        next.currentTime = Math.max(0, old.currentTime + was.start - it.course.start + 0.04);
        await there;
      } catch {
        if (file === it && shorter()) break;
        if (file !== it) continue;
        break; // the sound goes on as it was
      }
      if (state.phase !== 'playing' || current !== old) continue;
      beat();
      const back = () => {
        undo = null;
        current = old;
        course = from(asked.course, was.start);
      };
      undo = back;
      // Before `play`: a phone that lets one element sound at a time pauses the old one, and that is no interruption.
      current = next;
      // Of the latest file asked for, as the timer may have been set again since this one was.
      course = from(asked.course, it.course.start);
      mark = null;
      const refused = await next.play().then(
        () => false,
        () => true,
      );
      if (undo !== back) continue; // stopped meanwhile
      if (refused) {
        back();
        mark = { at: now(), place: place() };
        if (old.ended) ended();
        else if (old.paused) paused(old);
        if (file === it) break;
        continue;
      }
      undo = null;
      // Not waited for: a tap on Stop takes the element's volume over, and this would never be done.
      slide(next, 1, 120);
      await quiet(old, 120);
    }
    swapping = false;
  }

  /**
   * Writes down that the sound was heard until now. One that stood still while the page slept shows as less sound than
   * time has passed.
   */
  function beat() {
    if (!mark) return;
    const at = now();
    const heard = place() - mark.place;
    const lost = (at - mark.at) / 1000 - heard;
    // A file that came round to its beginning tells nothing about the time before.
    if (heard > -1) {
      if (lost > 8) state.note = { kind: 'gap', minutes: lost / 60 };
      night.heard += heard;
    }
    if (heard > 0.01 || heard < -1) night.last = heard > -1 && lost > 8 ? mark.at + heard * 1000 : at;
    night.ends = left() === null ? null : at + left() * 1000;
    mark = { at, place: place() };
    keep();
  }

  function sounding() {
    beat();
    if (state.phase !== 'playing') {
      const silent = night && !night.over ? (now() - night.last) / 60_000 : 0;
      if (!night || night.over) night = { from: now(), heard: 0 };
      // The phone went on by itself after a call: nobody asked it to.
      else if (state.phase === 'stopped' && silent > 0.2) state.note = { kind: 'gap', minutes: silent };
      if (state.phase === 'starting') state.note = null;
      state.phase = 'playing';
    }
    mark = { at: now(), place: place() };
    night.last = now();
    beat();
    lockScreen();
    changed();
    // Gone on with where it was: the file made to begin there again is not wanted.
    if (held) {
      held = false;
      ask();
    } else if (file && current.src !== file.url) swap();
  }
  /** `mine`: by a tap here or on the lock screen. */
  function paused(el, mine = false) {
    if (el !== current || el.ended || state.phase !== 'playing') return;
    beat();
    mark = null;
    if (undo) {
      // The old file is the one that is heard: it is what stops, and what goes on later.
      undo();
      el.pause();
      load(el, nothing);
      if (!mine) current.pause();
    }
    state.phase = 'stopped';
    // Not mine: a call, another app, headphones pulled out.
    state.note = mine ? null : { kind: 'stopped', at: night.last };
    night.over = mine;
    held = true;
    keep();
    lockScreen();
    ask();
    changed();
  }
  function ended() {
    beat();
    mark = null;
    // The file was shorter than the timer: the next one goes on from here.
    held = left() > CLIP + 1;
    state.phase = held ? 'starting' : 'stopped';
    if (!held) {
      state.note = { kind: 'done', at: night.last };
      night.over = true;
      keep();
    }
    lockScreen();
    ask();
    changed();
  }
  for (const el of elements) {
    el.preload = 'auto';
    const listen = (type, run) => el.addEventListener(type, () => el === current && real(el) && run());
    // The word follows the sound: a browser says 'playing' somewhat before anything moves, and one stopped before that is
    // still on its way out.
    listen('playing', () => {
      const from = place();
      const look = () => {
        if (el !== current || el.paused || leaving) return;
        if (place() > from) sounding();
        else setTimeout(look, 20);
      };
      look();
    });
    listen('pause', () => paused(el));
    listen('ended', () => state.phase === 'playing' && ended());
    listen('error', () => state.phase === 'playing' && !swapping && !shorter() && broken());
    listen('timeupdate', () => {
      if (state.phase !== 'playing' || !mark || now() - mark.at < 10_000) return;
      beat();
      changed();
    });
  }
  // A phone asleep may have stopped the sound and told no one: look as soon as the page is awake.
  document.addEventListener('visibilitychange', () => (beat(), changed()));
  addEventListener('pagehide', beat);

  /** Call it in the tap itself: a browser lets nothing else begin a sound. */
  function play() {
    if (state.phase !== 'stopped' || !Object.keys(mix).length) return;
    try {
      // Heard with the ring switch on silent, as a music app is.
      if (navigator.audioSession) navigator.audioSession.type = 'playback';
    } catch {}
    if (held && (now() - night.last > RESUME || (left() ?? 99) < 20)) {
      held = false;
      ask();
    }
    state.phase = 'starting';
    state.note = null;
    leaving = false;
    if (night && !held) night.over = true;
    if (!opened) {
      opened = true;
      for (const el of elements) {
        el.src = nothing;
        el.play().catch((error) => error.name === 'NotAllowedError' && (opened = false));
      }
    }
    if (file) begin();
    // Not made yet: what was stopped goes on as it is, and a new night begins when it comes.
    else if (held && current.paused) current.play().catch(broken);
    else if (held) {
      // Still on its way out, so nothing will say that it plays: it only has to come back.
      slide(current, 1, 200);
      sounding();
    }
    changed();
  }
  function stop() {
    if (state.phase === 'playing') paused(current, true);
    state.phase = 'stopped';
    leaving = true;
    quiet(current, SOFT * 1000).then(() => (leaving = false));
    changed();
  }

  // ---- the lock screen ----

  let title = 'Hush';
  function lockScreen() {
    try {
      navigator.mediaSession.metadata = new MediaMetadata({ title, artist: 'Hush', artwork: [{ src: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }] });
      navigator.mediaSession.playbackState = state.phase === 'stopped' ? 'paused' : 'playing';
    } catch {} // this browser shows no controls
  }
  for (const [action, run] of Object.entries({ play, pause: stop, stop }))
    try {
      navigator.mediaSession.setActionHandler(action, run);
    } catch {} // nor this one

  return {
    state,
    play,
    stop,
    left,
    /** How far the timer has faded the sound now, from 1 to 0. */
    level: () => (state.phase !== 'playing' || course.until === null ? 1 : faded(left(), course.fade)),
    /** Seconds heard since it was started, and whether that has ended. */
    heard() {
      beat();
      return night?.heard ?? 0;
    },
    over: () => !night || night.over,
    /** What to play: `{ rain: 60 }`, and what the lock screen calls it. */
    set(next, name) {
      const same = JSON.stringify(next) === JSON.stringify(mix);
      mix = next;
      title = name;
      if (state.phase === 'playing') lockScreen();
      if (same) return;
      if (state.phase === 'stopped') held = false;
      clearTimeout(asking);
      if (Object.keys(mix).length) asking = setTimeout(ask, 60);
      else {
        stop();
        asked = { id: asked.id + 1 };
        file = null;
        held = false;
      }
    },
    /** The timer: minutes from now, or null for none. */
    timer(next) {
      minutes = next;
      if (state.phase === 'playing') course = { ...course, until: next && place() + next * 60, fade: fadeFor((next ?? 0) * 60) };
      else held = false;
      if (Object.keys(mix).length) ask();
      changed();
    },
  };
}

/** Whether the sound was going when the app was last closed, and until when: `{ last, heard }` or null. It is told once. */
export function cutShort(storage) {
  try {
    const night = JSON.parse(storage.getItem(NIGHT));
    if (!night || night.over || !Number.isFinite(night.last)) return null;
    storage.setItem(NIGHT, JSON.stringify({ ...night, over: true }));
    return night.ends && night.ends - night.last < 20_000 ? null : { last: night.last, heard: Number(night.heard) || 0 };
  } catch {
    return null;
  }
}
