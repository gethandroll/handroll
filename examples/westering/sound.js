// The sound of a flight, made as it is heard. The wind says how fast it is; and the flight plays its own tune: every fourteen
// metres of height is a note of the day's scale, a bell on the way up and a soft low string on the way down.
const SCALES = [
  [0, 2, 4, 7, 9],
  [0, 3, 5, 7, 10],
  [0, 2, 5, 7, 9],
  [0, 2, 4, 7, 11],
];
const STEP = 14;

export function createSound(on) {
  let ctx = null;
  let out;
  let wind;
  let windTone;
  let pad = null;
  let root = 220;
  let scale = SCALES[0];
  let note = 0;
  let rang = 0;
  let chord = 0;

  const hz = (k) => root * 2 ** ((scale[((k % 5) + 5) % 5] + 12 * Math.floor(k / 5)) / 12);
  const live = () => ctx && ctx.state === 'running';

  function make() {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (navigator.audioSession) navigator.audioSession.type = 'ambient'; // beside the person's own music
    out = ctx.createGain();
    out.gain.value = 0.8;
    out.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
    const hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = hiss.getChannelData(0);
    let s = 1;
    for (let i = 0; i < data.length; i++) {
      s = (s * 16807) % 2147483647;
      data[i] = (s / 2147483647) * 2 - 1;
    }
    const source = ctx.createBufferSource();
    source.buffer = hiss;
    source.loop = true;
    windTone = ctx.createBiquadFilter();
    windTone.type = 'bandpass';
    windTone.Q.value = 0.7;
    wind = ctx.createGain();
    wind.gain.value = 0;
    source.connect(windTone).connect(wind).connect(out);
    source.start();
    make.hiss = hiss;
  }

  function wake() {
    if (document.hidden || !(on.effects || on.music)) return;
    try {
      if (!ctx) make();
      if (ctx.state !== 'running') ctx.resume().catch(() => {});
    } catch {
      ctx = null; // no audio here: the flight is silent
    }
  }
  for (const type of ['pointerup', 'click', 'keydown']) addEventListener(type, wake, true);
  document.addEventListener('visibilitychange', () => document.hidden && ctx?.suspend().catch(() => {}));

  function tone(freq, seconds, gain, { type = 'sine', to = freq, late = 0, soft = 0.006 } = {}) {
    const t = ctx.currentTime + late;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to !== freq) o.frequency.exponentialRampToValueAtTime(to, t + seconds);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + soft);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + seconds + 0.02);
  }
  function rush(freq, to, seconds, gain) {
    const t = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = make.hiss;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.setValueAtTime(freq, t);
    f.frequency.exponentialRampToValueAtTime(to, t + seconds);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    source.connect(f).connect(g).connect(out);
    source.start(t, 0.3);
    source.stop(t + seconds + 0.02);
  }
  const bell = (k, gain, late = 0) => {
    tone(hz(k), 1.1, gain, { late });
    tone(hz(k) * 2.01, 0.5, gain * 0.35, { late });
  };

  /** A slow chord under everything, a new one every eight seconds. */
  function breathe() {
    const roots = [0, 3, 1, 4];
    const k = roots[chord++ % 4];
    [k - 5, k, k + 2].forEach((n, i) => {
      tone(hz(n) * (1 + (i - 1) * 0.002), 10, 0.028, { type: 'triangle', soft: 3 });
    });
  }

  const EFFECTS = {
    spark: ({ got }) => bell(6 + got, 0.09),
    whole: () => [0, 2, 4, 7].forEach((k, i) => bell(10 + k, 0.07, i * 0.07)),
    wings: () => {
      rush(300, 1600, 0.7, 0.35);
      [0, 2, 5].forEach((k, i) => bell(5 + k, 0.1, i * 0.12));
    },
    mark: () => [5, 7, 9, 12].forEach((k, i) => tone(hz(k), 0.5, 0.08, { type: 'triangle', late: i * 0.1 })),
    line: () => [7, 10].forEach((k, i) => bell(k, 0.11, i * 0.14)),
    skip: () => {
      rush(1400, 300, 0.5, 0.5);
      tone(190, 0.22, 0.25, { to: 70 });
    },
    knock: () => {
      rush(500, 160, 0.28, 0.55);
      tone(130, 0.2, 0.32, { to: 48 });
    },
    leap: () => rush(240, 1100, 0.5, 0.3),
    lantern: () => {
      rush(200, 1800, 1, 0.45);
      [0, 2, 4, 5, 7].forEach((k, i) => bell(3 + k, 0.08, i * 0.08));
    },
    whale: () => {
      rush(260, 2200, 0.8, 0.55);
      tone(110, 1.3, 0.16, { to: 175, type: 'triangle', soft: 0.2 });
    },
    breath: () => rush(200, 900, 0.9, 0.3),
    sunset: () => [0, 2, 4].forEach((k, i) => tone(hz(k - 5), 4, 0.08, { type: 'triangle', soft: 0.5, late: i * 0.3 })),
    down: () => {
      rush(900, 200, 0.9, 0.45);
      [4, 2, 0].forEach((k, i) => bell(k, 0.09, 0.25 + i * 0.22));
    },
    best: () => [5, 7, 9, 10, 12].forEach((k, i) => bell(k, 0.09, 0.9 + i * 0.13)),
  };

  return {
    wake,
    /** The day's own key. */
    key(number) {
      root = 174.6 * 2 ** ((number % 6) / 12);
      scale = SCALES[number % SCALES.length];
    },
    play(name, more) {
      if (live() && on.effects && !document.hidden) EFFECTS[name]?.(more);
    },
    /** Called in each frame of a flight, and with null when there is none. */
    fly(f) {
      if (!live()) return;
      const now = ctx.currentTime;
      const v = f && on.effects ? f.v : 0;
      wind.gain.setTargetAtTime(v ? Math.min(0.5, 0.02 + ((v - 12) / 62) ** 2 * 0.42) : 0, now, 0.12);
      windTone.frequency.setTargetAtTime(220 + v * 17, now, 0.1);
      if (!f) {
        pad = null;
        return;
      }
      if (!on.music) return;
      if (pad === null || now - pad > 8) {
        pad = now;
        breathe();
      }
      const k = Math.floor(f.y / STEP);
      if (k !== note && now - rang > 0.11) {
        if (k > note) bell(k - 1, 0.055);
        else tone(hz(k - 6), 0.5, 0.05, { type: 'triangle' });
        note = k;
        rang = now;
      }
    },
  };
}
