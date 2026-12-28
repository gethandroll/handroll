// Blue Chalk's sounds, made from what makes them. A click of two balls is the air pushed aside as both change speed within
// a third of a thousandth of a second: Hertz gives how long they touch, shorter the harder they meet, and Koss and Alfredson
// (1973) what a sphere jerked like that sends out. So a hard hit is not only louder than a soft one but sharper. The served
// sound module fades every effect in over 4 ms, longer than the whole click, which is why this one is made here.
import { R } from './sim.js';

export const RATE = 44100;
/** The speeds the clicks are made for, in m/s. */
const SPEEDS = [0.1, 0.3, 0.8, 2, 5, 11];

/** A click: a push of `touch` seconds on a sphere of radius `r`, heard from afar, with a little of the room after it. */
export function click(touch, r = R, room = 0.05) {
  const over = 8; // finer than the sound's own steps: the push lasts a dozen of them
  const n = Math.round(RATE * 0.16);
  const out = new Float32Array(n);
  const w = 343 / r; // the sphere's own pace: sound crosses its radius
  const dt = 1 / (RATE * over);
  let a = 0, b = 0, peak = 0;
  for (let i = 0; i < n * over && i * dt < 0.02; i++) {
    const t = i * dt;
    const push = t < touch ? Math.sin((Math.PI * t) / touch) ** 1.5 : 0;
    // The sphere's answer: s / (s² + 2s + 2), in units of w.
    const da = w * (push - 2 * a - 2 * b), db = w * a;
    a += da * dt;
    b += db * dt;
    out[(i / over) | 0] += a / over;
  }
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < n; i++) out[i] /= peak;
  // The room: a few walls, then a murmur.
  const dry = out.slice();
  for (const [ms, k] of [[3.1, 0.3], [7.7, 0.16], [12.9, 0.11], [21.3, 0.07]]) {
    const d = Math.round((ms / 1000) * RATE);
    for (let i = d; i < n; i++) out[i] += dry[i - d] * k * (room / 0.05);
  }
  let s = 9;
  let low = 0;
  for (let i = 0; i < n; i++) {
    s = (s * 48271) % 2147483647;
    low += 0.35 * ((s / 2147483647) * 2 - 1 - low);
    out[i] += low * room * Math.exp(-i / (RATE * 0.03)) * Math.min(1, i / 100);
  }
  return out;
}

/** A dull blow: noise and a falling tone, for the cushions, the slate and the pockets. */
function thud({ hz, to, seconds, noise, soft }) {
  const n = Math.round(RATE * seconds);
  const out = new Float32Array(n);
  let s = 5, low = 0, phase = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, k = i / n;
    s = (s * 48271) % 2147483647;
    low += soft * ((s / 2147483647) * 2 - 1 - low);
    phase += (2 * Math.PI * (hz + (to - hz) * Math.sqrt(k))) / RATE;
    out[i] = (Math.sin(phase) * (1 - noise) + low * noise * 3) * Math.min(1, t / 0.0015) * Math.exp(-6 * k);
  }
  return out;
}

/** How long two balls touch when they meet at `v` m/s, in seconds (Hertz). */
export const touching = (v) => 0.00031 * Math.max(v, 0.02) ** -0.2;

export function createSound() {
  let on = true;
  try { on = localStorage.getItem('bluechalk.sound') !== 'off'; } catch { /* private browsing: the switch lasts until the app closes */ }
  let ctx = null, out = null, made = null, roll = null;

  function wake() {
    if (!on || document.hidden || navigator.userActivation?.isActive === false) return;
    if (!ctx) {
      try {
        // Beside the person's own music, and silent when the phone's switch is.
        if (navigator.audioSession) navigator.audioSession.type = 'ambient';
        ctx = new AudioContext({ latencyHint: 'interactive' });
      } catch {
        return; // no audio here: the game plays silent
      }
      out = ctx.createDynamicsCompressor();
      out.threshold.value = -10;
      out.ratio.value = 6;
      out.attack.value = 0.001;
      out.release.value = 0.08;
      out.connect(ctx.destination);
      const buffer = (data) => {
        const b = ctx.createBuffer(1, data.length, RATE);
        b.copyToChannel(data, 0);
        return b;
      };
      made = {
        clicks: SPEEDS.map((v) => buffer(click(touching(v)))),
        tip: buffer(click(0.0012, 0.05, 0.03)),
        rail: buffer(thud({ hz: 150, to: 70, seconds: 0.16, noise: 0.45, soft: 0.12 })),
        slate: buffer(thud({ hz: 210, to: 90, seconds: 0.12, noise: 0.35, soft: 0.2 })),
        pocket: buffer(thud({ hz: 120, to: 48, seconds: 0.34, noise: 0.5, soft: 0.09 })),
      };
      // Balls rolling on cloth: a low rush, as loud as they are fast.
      const rush = new Float32Array(RATE * 2);
      let s = 3, low = 0;
      for (let i = 0; i < rush.length; i++) {
        s = (s * 48271) % 2147483647;
        low += 0.03 * ((s / 2147483647) * 2 - 1 - low);
        rush[i] = low * 5;
      }
      const source = ctx.createBufferSource();
      source.buffer = buffer(rush);
      source.loop = true;
      roll = ctx.createGain();
      roll.gain.value = 0;
      source.connect(roll).connect(out);
      source.start();
    }
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  }
  for (const type of ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown']) addEventListener(type, wake, true);
  document.addEventListener('visibilitychange', () => { if (document.hidden) ctx?.suspend().catch(() => {}); else ctx?.resume().catch(() => {}); });

  const sounding = () => on && ctx?.state === 'running';
  function sample(buffer, gain, { rate = 1, pan = 0, after = 0 } = {}) {
    if (!sounding() || gain < 0.002) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = gain;
    const p = ctx.createStereoPanner?.();
    source.connect(g);
    if (p) { p.pan.value = pan; g.connect(p).connect(out); } else g.connect(out);
    source.start(ctx.currentTime + after);
  }
  const note = (hz, after, seconds, gain, type = 'triangle') => {
    if (!sounding()) return;
    const t = ctx.currentTime + after;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type;
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(gain, t + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
    o.connect(g).connect(out);
    o.start(t);
    o.stop(t + seconds + 0.02);
  };

  return {
    /** Two balls meet at `v` m/s; `pan` is where across the table, -1 to 1. */
    balls(v, pan) {
      if (!made) return;
      let k = 0;
      while (k + 1 < SPEEDS.length && v > Math.sqrt(SPEEDS[k] * SPEEDS[k + 1])) k++;
      sample(made.clicks[k], Math.min(1, 0.62 * (v / 2) ** 0.75), { pan, rate: (v / SPEEDS[k]) ** 0.08 });
    },
    rail: (v, pan) => made && sample(made.rail, Math.min(0.9, 0.3 * v ** 0.9), { pan, rate: 0.9 + Math.min(0.5, v * 0.06) }),
    slate: (v, pan) => made && sample(made.slate, Math.min(0.8, 0.35 * v), { pan }),
    pocket(v, pan) {
      if (!made) return;
      sample(made.pocket, Math.min(1, 0.45 + 0.12 * v), { pan });
      // It knocks against the ones already there.
      sample(made.clicks[1], 0.12, { pan, after: 0.17, rate: 0.7 });
      sample(made.clicks[0], 0.07, { pan, after: 0.26, rate: 0.62 });
    },
    tip: (v) => made && sample(made.tip, Math.min(1, 0.25 + 0.1 * v), { rate: 0.85 + Math.min(0.4, v * 0.04) }),
    /** The rush of the balls rolling: their speeds, added up. */
    rolling(sum) { if (roll) roll.gain.setTargetAtTime(sounding() ? Math.min(0.09, sum * 0.011) : 0, ctx.currentTime, 0.06); },
    win: () => [523, 659, 784, 1047, 1319].forEach((hz, i) => note(hz, i * 0.09, 0.5, 0.16)),
    lose: () => [392, 330, 262].forEach((hz, i) => note(hz, i * 0.16, 0.5, 0.13)),
    good: () => [784, 1175].forEach((hz, i) => note(hz, i * 0.08, 0.3, 0.12)),
    foul: () => [196, 156].forEach((hz, i) => note(hz, i * 0.13, 0.28, 0.13, 'square')),
    get on() { return on; },
    set on(value) {
      on = value;
      try { localStorage.setItem('bluechalk.sound', on ? 'on' : 'off'); } catch { /* as above */ }
      if (on) wake(); else roll?.gain.setTargetAtTime(0, ctx.currentTime, 0.02);
    },
  };
}
