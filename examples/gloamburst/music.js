// Gloamburst's sound. Effects are few numbers each, played by the platform's sound module. The music is made here, a beat
// at a time, because it follows the night: more of it plays as more of them come, it drops to a pulse when a great creature
// stands before you, breathes out when it falls, and turns to the major at dawn.
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';

const EFFECTS = {
  tap: { hz: 520, to: 700, s: 0.06, gain: 0.12 },
  fell: { hz: 330, to: 120, s: 0.07, wave: 'triangle', noise: 0.35, gain: 0.11 },
  spark: { hz: 1180, to: 1400, s: 0.05, wave: 'triangle', gain: 0.07 },
  hurt: { hz: 210, to: 60, s: 0.28, wave: 'sawtooth', noise: 0.4, gain: 0.42 },
  low: { hz: [330, 262], s: 0.5, wave: 'triangle', gain: 0.26, hold: 0.6 },
  level: { hz: [523, 659, 784, 1047], s: 0.36, wave: 'triangle', gain: 0.22, hold: 0.6 },
  blend: { hz: [392, 523, 659, 784, 1047, 1319], s: 0.75, wave: 'triangle', gain: 0.28, hold: 0.7 },
  gift: { hz: [784, 1047, 1319], s: 0.3, wave: 'triangle', gain: 0.2, hold: 0.5 },
  mend: { hz: [440, 660], s: 0.28, gain: 0.2, hold: 0.4 },
  chime: { hz: [1319, 1175, 988, 784], s: 0.6, gain: 0.16, hold: 0.7 },
  flies: { hz: 900, to: 1300, s: 0.07, gain: 0.03 },
  sickle: { hz: 1500, to: 420, s: 0.18, noise: 0.85, gain: 0.12 },
  storm: { hz: 2400, to: 300, s: 0.16, wave: 'sawtooth', noise: 0.6, gain: 0.13 },
  bell: { hz: 392, to: 385, s: 0.7, gain: 0.15 },
  launch: { hz: 500, to: 1500, s: 0.2, noise: 0.7, gain: 0.07 },
  pop: { hz: 170, to: 50, s: 0.2, noise: 0.65, gain: 0.2 },
  breath: { hz: 3400, to: 1300, s: 0.3, noise: 1, gain: 0.12 },
  drum: { hz: 130, to: 46, s: 0.2, gain: 0.34 },
  bite: { hz: 420, to: 180, s: 0.06, wave: 'square', gain: 0.05 },
  coin: { hz: [1568, 2093], s: 0.09, wave: 'square', gain: 0.03 },
  crowd: { hz: 90, to: 130, s: 1.1, wave: 'sawtooth', noise: 0.5, gain: 0.16, hold: 0.5 },
  arrive: { hz: [98, 104, 98, 73], s: 1.7, wave: 'sawtooth', noise: 0.15, gain: 0.3, hold: 0.7 },
  swoop: { hz: 260, to: 1700, s: 0.35, noise: 0.8, gain: 0.26 },
  warn: { hz: [740, 740, 988], s: 0.3, wave: 'square', gain: 0.07, hold: 0.7 },
  slam: { hz: 110, to: 30, s: 0.6, noise: 0.35, gain: 0.55 },
  open: { hz: [330, 494, 659], s: 0.4, wave: 'triangle', gain: 0.24, hold: 0.6 },
  stare: { hz: 120, to: 900, s: 1.8, wave: 'sawtooth', noise: 0.2, gain: 0.13, hold: 0.9 },
  stared: { hz: 1900, to: 90, s: 0.7, wave: 'sawtooth', noise: 0.5, gain: 0.32 },
  fallen: { hz: [196, 247, 294, 392, 494, 587, 784], s: 1.5, wave: 'triangle', gain: 0.32, hold: 0.8 },
  out: { hz: [392, 330, 262, 196, 131], s: 1.8, wave: 'triangle', gain: 0.28, hold: 0.7 },
};
/** What each event sounds as, how long before it sounds again (in milliseconds), and how it varies. */
const HEARD = {
  fell: ['fell', 42, 0.35],
  spark: ['spark', 38],
  hurt: ['hurt', 0],
  level: ['level', 0],
  gift: ['gift', 0],
  blend: ['blend', 0],
  mend: ['mend', 0],
  chime: ['chime', 0],
  flies: ['flies', 90, 0.1],
  sickle: ['sickle', 90, 0.1],
  storm: ['storm', 120, 0.15],
  flash: ['storm', 120],
  bell: ['bell', 200],
  launch: ['launch', 160, 0.2],
  pop: ['pop', 75, 0.3],
  breath: ['breath', 160, 0.1],
  winter: ['breath', 160, 0.1],
  drum: ['drum', 120, 0.08],
  bite: ['bite', 80, 0.3],
  coin: ['coin', 110, 0.1],
  crowd: ['crowd', 500],
  crown: ['crowd', 500],
  arrive: ['arrive', 0],
  swoop: ['swoop', 0],
  slam: ['slam', 0],
  struck: ['pop', 60],
  stare: ['stare', 0],
  stared: ['stared', 0],
  found: ['warn', 0],
  dust: ['launch', 0],
  spit: ['launch', 120],
  fallen: ['fallen', 0],
  out: ['out', 0],
};

const note = (n) => 440 * 2 ** ((n - 69) / 12);
/** Four bars each: the bass note, and the chord over it. */
const SONGS = {
  home: [[38, [62, 65, 69, 72]], [46, [62, 65, 70, 74]], [41, [60, 65, 69, 72]], [36, [60, 64, 67, 74]]],
  dusk: [[38, [62, 65, 69, 74]], [46, [62, 65, 70, 74]], [41, [60, 65, 69, 77]], [36, [60, 64, 67, 72]]],
  midnight: [[38, [62, 65, 69, 76]], [43, [62, 67, 70, 74]], [46, [62, 65, 70, 77]], [45, [61, 64, 69, 73]]],
  small: [[38, [62, 65, 69, 74]], [39, [63, 67, 70, 75]], [43, [62, 67, 70, 79]], [45, [61, 64, 67, 73]]],
  great: [[38, [62, 65, 68, 74]], [38, [62, 65, 68, 74]], [39, [63, 66, 70, 75]], [37, [61, 64, 68, 73]]],
  dawn: [[38, [62, 66, 69, 74]], [45, [61, 64, 69, 76]], [47, [62, 66, 71, 74]], [43, [62, 67, 71, 79]]],
};
const RIFF = [0, 2, 1, 3, 2, 1, 3, 2, 0, 3, 1, 2, 3, 1, 2, 3];
const TUNE = [3, -1, -1, 2, -1, 3, -1, -1, 1, -1, 2, -1, -1, -1, 0, -1];

export function createEar() {
  const sound = createSound(EFFECTS);
  const last = {};
  let climb = 0;
  let ctx, out, hiss;
  let beat = 0;
  let due = 0;
  let mood = { song: 'home', full: 0.2 };
  let full = 0.2;

  const wake = () => {
    if (document.hidden || !sound.musicOn || navigator.userActivation?.isActive === false) return;
    if (!ctx) {
      try {
        ctx = new AudioContext();
      } catch {
        return; // No audio here: the night is silent.
      }
      out = ctx.createGain();
      out.gain.value = 0;
      const soft = ctx.createDynamicsCompressor();
      out.connect(soft).connect(ctx.destination);
      hiss = ctx.createBuffer(1, ctx.sampleRate / 2, ctx.sampleRate);
      const data = hiss.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  };
  // An iPhone starts sound on the lift of a finger, and leaves it interrupted after a switch of apps: so each tap wakes it.
  for (const type of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(type, wake, true);
  document.addEventListener('visibilitychange', () => (document.hidden ? ctx?.suspend().catch(() => {}) : ctx?.resume().catch(() => {})));

  function voice(hz, at, long, gain, wave, bright, slide = 0) {
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = wave;
    o.frequency.setValueAtTime(hz, at);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, at + long);
    f.type = 'lowpass';
    f.frequency.setValueAtTime(bright, at);
    f.frequency.exponentialRampToValueAtTime(Math.max(120, bright * 0.3), at + long);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(gain, at + Math.min(0.02, long / 4));
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    o.connect(f).connect(g).connect(out);
    o.start(at);
    o.stop(at + long + 0.02);
  }
  function tick(at, long, gain, hz, type = 'highpass') {
    const n = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    n.buffer = hiss;
    f.type = type;
    f.frequency.value = hz;
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + long);
    n.connect(f).connect(g).connect(out);
    n.start(at, Math.random() * 0.3);
    n.stop(at + long);
  }
  /** One sixteenth of the music. */
  function play(at, sixteenth) {
    const { song } = mood;
    const step = beat % 16;
    const bar = Math.floor(beat / 16);
    const [root, chord] = SONGS[song][bar % 4];
    const turn = Math.floor(bar / 4);
    if (step === 0) for (const n of chord.slice(0, 3)) voice(note(n - 12), at, sixteenth * 17, 0.05, 'sawtooth', song === 'dawn' ? 1500 : 520 + full * 600);
    // The bass walks once there is a crowd to walk from.
    const walks = full > 0.55 ? step % 2 === 0 : full > 0.25 ? step % 4 === 0 || step === 10 : step === 0;
    if (walks) voice(note(root + (step === 10 || step === 14 ? 12 : 0)), at, sixteenth * (full > 0.55 ? 1.8 : 3.5), 0.21, 'triangle', 900);
    if (song === 'great') {
      if (step % 4 === 0) voice(120, at, 0.2, 0.42, 'sine', 800, 40);
      if (step % 4 === 2 || step === 15) tick(at, 0.05, 0.06, 6000);
      if (step === 0 || step === 6 || step === 11) voice(note(chord[(bar + step) % 4] + 12), at, 0.22, 0.055, 'square', 1500);
      if (step === 12) tick(at, 0.2, 0.12, 1800, 'bandpass');
      return;
    }
    const quiet = full < 0.12;
    if (!quiet || step % 4 === 0) voice(note(chord[RIFF[(step + turn * 3) % 16]] + (step % 8 === 7 ? 12 : 0)), at, sixteenth * 2.4, 0.035 + full * 0.03, 'triangle', 1800 + full * 2200);
    if (full > 0.18 && (step % 8 === 0 || (full > 0.6 && step % 4 === 0) || (full > 0.4 && step === 10))) voice(130, at, 0.17, 0.4, 'sine', 900, 42);
    if (full > 0.32 && step % 8 === 4) tick(at, 0.16, 0.14, 1700, 'bandpass');
    if (full > 0.24 && (step % 4 === 2 || (full > 0.7 && step % 2 === 1))) tick(at, 0.045, 0.05, 7000);
    const sung = TUNE[(step + (turn % 2) * 4) % 16];
    if ((full > 0.45 || song === 'dawn' || song === 'home') && sung >= 0 && bar % 4 !== 3) voice(note(chord[sung] + 12), at, sixteenth * 3.2, 0.05, song === 'dawn' ? 'triangle' : 'square', 1300 + full * 900);
  }

  return {
    sound,
    /** Lets what happened be heard. */
    hear(events) {
      const now = performance.now();
      for (const { type, how } of events) {
        const heard = HEARD[type];
        if (type === 'turn' && how) sound.play('open');
        else if (type === 'turn') sound.play('warn');
        if (!heard) continue;
        const [name, rest, varies = 0] = heard;
        if (now - (last[name] ?? 0) < rest) continue;
        if (type === 'spark') climb = now - (last.spark ?? 0) < 260 ? Math.min(12, climb + 1) : 0;
        last[name] = now;
        sound.play(name, { pitch: type === 'spark' ? 2 ** (climb / 12) : 1 + varies * (Math.random() - 0.5) });
      }
    },
    /** The music for this moment: which song, and how much of it, 0 to 1. */
    mood(song, much) {
      if (song !== mood.song) beat = Math.ceil(beat / 16) * 16;
      mood = { song, full: much };
    },
    /** Called every frame: lays down the sixteenths that are about to come. */
    tick(quiet) {
      if (ctx?.state !== 'running') return;
      const now = ctx.currentTime;
      const level = sound.musicOn ? (quiet ? 0.28 : 0.62) : 0;
      out.gain.setTargetAtTime(level, now, 0.25);
      if (due < now) due = now + 0.05;
      full += (mood.full - full) * 0.02;
      const sixteenth = 60 / (mood.song === 'great' ? 132 : mood.song === 'home' ? 96 : 108 + full * 14) / 4;
      while (due < now + 0.2) {
        if (level) play(due, sixteenth);
        beat++;
        due += sixteenth;
      }
    },
  };
}
