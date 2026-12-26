// Sound effects from a few numbers and a short tune from a few lines of notes, made with Web Audio. For an app whose
// files are all text. Imports nothing.
//
// Choices the interface leaves open:
// - Nothing sounds, and no AudioContext exists, until the person taps or presses a key. An effect asked for in the same
//   tap is held for the moment the audio takes to start. An older one is dropped, not played late.
// - The audio is suspended while the page is hidden. Every tap wakes it when it is not running, because an iPhone leaves
//   it 'interrupted' after a switch of apps.
// - Effects and music are two switches, kept on the device.
// - A tune is rendered once to a buffer, which the browser repeats by itself: a slow frame cannot make it stumble. Two
//   rounds are rendered and the second is repeated, so that a note which rings past the end rings into the start.

/**
 * An effect.
 * @typedef {object} Effect
 * @property {number | number[]} hz Its pitch, or several played in turn.
 * @property {number} [to] The pitch it slides to by its end.
 * @property {number} [s] Seconds it lasts. Default 0.15.
 * @property {OscillatorType} [wave] `sine` is soft, `triangle` rounder, `square` and `sawtooth` like an old console. Default `sine`.
 * @property {number} [noise] From 0, a tone, to 1, a hiss around `hz`. Default 0.
 * @property {number} [gain] Loudness at its start, up to about 0.5. Default 0.2.
 * @property {number} [hold] The part of its length it stays loud before it fades, 0 to 1. Default 0.
 */

/** @type {Record<string, Effect>} */
const EFFECTS = {
  blip: { hz: 660, s: 0.07, wave: 'square', gain: 0.1 },
  hit: { hz: 300, to: 55, s: 0.22, wave: 'square', noise: 0.6, gain: 0.3 },
  pickup: { hz: [988, 1319], s: 0.24, wave: 'square', gain: 0.1, hold: 0.3 },
  putt: { hz: 420, to: 190, s: 0.08, wave: 'triangle', noise: 0.25, gain: 0.45 },
};

/** @type {Record<string, Effect>} */
const DRUMS = {
  k: { hz: 150, to: 45, s: 0.16, gain: 0.35 },
  s: { hz: 1800, s: 0.12, noise: 1, gain: 0.3 },
  h: { hz: 8000, s: 0.04, noise: 1, gain: 0.15 },
};

const SWITCHES = 'handroll-sound';
/** How long an effect waits for the audio to start, in milliseconds. */
const LATE = 300;
/** A tune's sample rate: half the usual, for half the memory. */
const RATE = 22050;
/** The longest tune, in seconds. */
const LONGEST = 60;

/** @type {WeakMap<BaseAudioContext, AudioBuffer>} */
const hisses = new WeakMap();

function hiss(/** @type {BaseAudioContext} */ ctx) {
  let buffer = hisses.get(ctx);
  if (!buffer) {
    buffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    hisses.set(ctx, buffer);
  }
  return buffer;
}

/**
 * Where everything sounding goes: up to 0.6 it passes as it is, and louder it bends towards 1 and never past it, so that
 * many effects at once do not crackle. A shaper reads its curve from -1 to 1, so what comes in is made four times smaller.
 */
function speaker(/** @type {BaseAudioContext} */ ctx) {
  const input = ctx.createGain();
  input.gain.value = 1 / 4;
  const limit = ctx.createWaveShaper();
  limit.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    const x = i / 512 - 4;
    const over = Math.abs(x) - 0.6;
    return over < 0 ? x : Math.sign(x) * (0.6 + 0.4 * Math.tanh(over / 0.4));
  });
  input.connect(limit).connect(ctx.destination);
  return input;
}

/** Plays one effect at `at`, in the context's seconds. */
function voice(
  /** @type {BaseAudioContext} */ ctx,
  /** @type {AudioNode} */ out,
  /** @type {Effect} */ { hz, to, s = 0.15, wave = 'sine', noise = 0, gain = 0.2, hold = 0 },
  /** @type {number} */ at,
  pitch = 1,
  loud = 1,
) {
  const end = at + s;
  const notes = [hz].flat();
  const start = (
    /** @type {AudioScheduledSourceNode} */ source,
    /** @type {AudioParam} */ frequency,
    /** @type {AudioNode} */ last,
    /** @type {number} */ level,
  ) => {
    notes.forEach((note, i) => frequency.setValueAtTime(note * pitch, at + (i * s) / notes.length));
    if (to) frequency.exponentialRampToValueAtTime(to * pitch, end);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0, at);
    envelope.gain.linearRampToValueAtTime(level, at + 0.004);
    envelope.gain.setValueAtTime(level, at + Math.max(0.004, s * hold));
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    last.connect(envelope).connect(out);
    source.start(at);
    source.stop(end);
  };
  if (noise < 1) {
    const tone = ctx.createOscillator();
    tone.type = wave;
    start(tone, tone.frequency, tone, gain * loud * (1 - noise));
  }
  if (noise > 0) {
    const source = ctx.createBufferSource();
    source.buffer = hiss(ctx);
    source.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    source.connect(band);
    start(source, band.frequency, band, gain * loud * noise);
  }
}

/**
 * A tune that repeats. Each track is words with a space between, each half a beat; a shorter track repeats under a longer.
 * @typedef {object} Tune
 * @property {number} [bpm] Beats a minute. Default 120.
 * @property {string} [lead] Notes such as `C4`, `F#4` or `Bb3`, `-` to hold the one before, `.` for a rest.
 * @property {string} [bass] The same, on a softer voice.
 * @property {string} [drums] `k` kick, `s` snare, `h` hat, `.` for a rest.
 * @property {OscillatorType} [wave] The lead's. Default `square`.
 * @property {number} [gain] Its loudness beside the effects. Default 1.
 */

/** A track as effects, each with the word it starts at. */
function read(/** @type {string} */ track, /** @type {string} */ words, /** @type {number} */ half, /** @type {Effect} */ sort) {
  /** @type {{ at: number, effect: Effect }[]} */
  const notes = [];
  const list = words.trim().split(/\s+/);
  let held = false;
  list.forEach((word, at) => {
    if (word === '-' && held) {
      const last = notes[notes.length - 1].effect;
      last.s = (last.s ?? 0) + half;
      return;
    }
    held = false;
    if (word === '.') return;
    if (track === 'drums' && DRUMS[word]) return void notes.push({ at, effect: DRUMS[word] });
    const note = track !== 'drums' && /^([A-G])([#b]?)([0-8])$/.exec(word);
    if (!note)
      throw new Error(`sound: "${word}" in ${track} is not ${track === 'drums' ? 'k, s, h or .' : 'a note such as C4, F#4 or Bb3, - after a note, or .'}`);
    const steps = 'C D EF G A B'.indexOf(note[1]) + (note[2] === '#' ? 1 : note[2] ? -1 : 0) + 12 * (Number(note[3]) - 4) - 9;
    notes.push({ at, effect: { ...sort, hz: 440 * 2 ** (steps / 12), s: half } });
    held = true;
  });
  return { notes, words: list.length };
}

/** Reads a tune, throwing at a word it cannot read, and gives what renders it to a buffer. */
function compose(/** @type {Tune} */ { bpm = 120, lead, bass, drums, wave = 'square', gain = 1 }) {
  const half = 30 / bpm;
  const tracks = [
    lead && read('lead', lead, half, { hz: 0, wave, gain: 0.05, hold: 0.6 }),
    bass && read('bass', bass, half, { hz: 0, wave: 'triangle', gain: 0.14, hold: 0.6 }),
    drums && read('drums', drums, half, { hz: 0 }),
  ].filter((track) => !!track);
  const words = Math.max(0, ...tracks.map((track) => track.words));
  const seconds = words * half;
  if (!(seconds > 0 && seconds <= LONGEST)) throw new Error(`sound: a tune lasts up to ${LONGEST} seconds, and this one ${seconds}`);
  return async () => {
    const ctx = new OfflineAudioContext(1, Math.ceil(2 * seconds * RATE), RATE);
    for (const track of tracks)
      for (const round of [0, words])
        for (let from = 0; from < words; from += track.words)
          for (const { at, effect } of track.notes) if (from + at < words) voice(ctx, ctx.destination, effect, (round + from + at) * half, 1, gain);
    return { buffer: await ctx.startRendering(), seconds };
  };
}

/** The switches as this device keeps them. */
function kept() {
  try {
    return JSON.parse(localStorage.getItem(SWITCHES) ?? '{}');
  } catch {
    return {};
  }
}

/**
 * The app's sound. Make one, when the app starts.
 * @param {Record<string, Effect>} [effects] The app's own effects by name, beside `blip`, `hit`, `pickup` and `putt`.
 */
export function createSound(effects = {}) {
  for (const [name, { hz, to = 1, s = 1 }] of Object.entries(effects)) {
    const numbers = [hz, to, s].flat();
    // An empty list of pitches leaves two numbers.
    if (numbers.length < 3 || !numbers.every((number) => Number.isFinite(number) && number > 0))
      throw new Error(`sound: "${name}" needs hz, its pitch or a list of them, and hz, to and s are numbers above 0`);
  }
  const all = { ...EFFECTS, ...effects };
  const on = { effects: true, music: true, ...kept() };
  /** @type {AudioContext | undefined} */
  let ctx;
  /** @type {AudioNode} */
  let out;
  /** @type {{ effect: Effect, pitch: number, gain: number, at: number } | undefined} */
  let waiting;
  /** @type {{ made: Promise<{ buffer: AudioBuffer, seconds: number } | undefined> } | undefined} The tune asked for. */
  let tune;
  /** @type {{ source: AudioBufferSourceNode, level: GainNode } | undefined} The tune sounding. */
  let playing;

  const resume = () => void ctx?.resume().catch(() => {});

  const wake = () => {
    // The browser starts audio only for a tap or a key it counts: for a finger, the lift and not the touch.
    if (document.hidden || !(on.effects || on.music) || navigator.userActivation?.isActive === false) return;
    if (!ctx) {
      try {
        // Beside the person's own music, and silent when the phone's switch is.
        const { audioSession } = /** @type {any} */ (navigator);
        if (audioSession) audioSession.type = 'ambient';
        ctx = new AudioContext();
      } catch {
        return; // No audio here: the app plays silent.
      }
      out = speaker(ctx);
      ctx.addEventListener('statechange', started);
      void begin();
    }
    if (ctx.state !== 'running') resume();
  };

  const started = () => {
    if (ctx?.state !== 'running') return;
    if (waiting && on.effects && performance.now() - waiting.at < LATE) voice(ctx, out, waiting.effect, ctx.currentTime, waiting.pitch, waiting.gain);
    waiting = undefined;
  };

  const begin = async () => {
    const mine = tune;
    const made = await mine?.made;
    if (!made || mine !== tune || !ctx || !on.music || playing) return;
    const source = ctx.createBufferSource();
    source.buffer = made.buffer;
    source.loop = true;
    source.loopStart = made.seconds;
    source.loopEnd = 2 * made.seconds;
    const level = ctx.createGain();
    source.connect(level).connect(out);
    source.start();
    playing = { source, level };
  };

  const halt = () => {
    if (!playing || !ctx) return;
    const { source, level } = playing;
    const now = ctx.currentTime;
    // A short fade: cut off, it clicks.
    level.gain.setValueAtTime(1, now);
    level.gain.linearRampToValueAtTime(0, now + 0.05);
    source.stop(now + 0.05);
    playing = undefined;
  };

  const turn = (/** @type {'effects' | 'music'} */ which, /** @type {boolean} */ value) => {
    on[which] = value;
    try {
      localStorage.setItem(SWITCHES, JSON.stringify(on));
    } catch {
      // Refused: the switch lasts until the app closes.
    }
    if (value) wake();
  };

  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(type, wake, true);
  document.addEventListener('visibilitychange', () => (document.hidden ? void ctx?.suspend().catch(() => {}) : resume()));

  return {
    /**
     * Plays an effect by its name.
     * @param {string} name
     * @param {{ pitch?: number, gain?: number }} [how] `pitch` 2 is an octave up; `gain` 0.5 is half as loud, as for a soft putt.
     */
    play(name, { pitch = 1, gain = 1 } = {}) {
      const effect = all[name];
      if (!effect) throw new Error(`sound: there is no "${name}". There are: ${Object.keys(all).join(', ')}`);
      if (!on.effects || document.hidden) return;
      if (ctx?.state === 'running') voice(ctx, out, effect, ctx.currentTime, pitch, gain);
      else waiting = { effect, pitch, gain, at: performance.now() };
    },
    /**
     * Starts a tune, in place of any other, and repeats it until `stop`. Asked for before the first tap, it starts with it.
     * @param {Tune} notes
     */
    start(notes) {
      const render = compose(notes);
      halt();
      tune = { made: render().catch(() => undefined) };
      void begin();
    },
    /** Stops the tune. */
    stop() {
      halt();
      tune = undefined;
    },
    /** Whether effects sound: set it from a switch in the app. Kept on this device. */
    get effectsOn() {
      return on.effects;
    },
    set effectsOn(value) {
      turn('effects', value);
    },
    /** Whether the tune sounds, likewise. Turned on again, it starts from its beginning. */
    get musicOn() {
      return on.music;
    },
    set musicOn(value) {
      turn('music', value);
      if (value) void begin();
      else halt();
    },
  };
}
