// What the car sounds like, made as it drives: an engine that climbs through its gears, tyres, wind, and the road. The short
// sounds are the platform's sound module; this file is for the ones that never stop.
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';

export const sound = createSound({
  go: { hz: [392, 587, 784], s: 0.26, wave: 'square', gain: 0.1, hold: 0.6 },
  split: { hz: [784, 1047], s: 0.16, wave: 'square', gain: 0.09, hold: 0.5 },
  behind: { hz: [523, 440], s: 0.2, wave: 'square', gain: 0.08, hold: 0.5 },
  crash: { hz: 210, to: 45, s: 0.3, wave: 'square', noise: 0.75, gain: 0.45 },
  brush: { hz: 2400, to: 1300, s: 0.14, noise: 0.9, gain: 0.22 },
  land: { hz: 120, to: 48, s: 0.2, wave: 'triangle', noise: 0.4, gain: 0.45 },
  fall: { hz: 620, to: 90, s: 0.7, wave: 'triangle', gain: 0.2 },
  back: { hz: [330, 494], s: 0.16, wave: 'triangle', gain: 0.18, hold: 0.4 },
  finish: { hz: [659, 784, 1047, 1319], s: 0.6, wave: 'square', gain: 0.1, hold: 0.7 },
  medal: { hz: [784, 988, 1175, 1568, 1175, 1568], s: 0.9, wave: 'triangle', gain: 0.24, hold: 0.8 },
  tap: { hz: 520, to: 780, s: 0.06, wave: 'square', gain: 0.06 },
});

const GEARS = [0, 11, 18, 26, 34, 60];
let ctx = null, parts = null;

function build() {
  ctx = new (window.AudioContext || window.webkitAudioContext)();
  const out = ctx.createGain();
  out.gain.value = 0;
  const squash = ctx.createDynamicsCompressor();
  out.connect(squash).connect(ctx.destination);
  const loop = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const data = loop.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const hiss = (type, hz, q) => {
    const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
    source.buffer = loop;
    source.loop = true;
    filter.type = type;
    filter.frequency.value = hz;
    filter.Q.value = q;
    gain.gain.value = 0;
    source.connect(filter).connect(gain).connect(out);
    source.start(0, Math.random());
    return { filter, gain };
  };
  const tone = ctx.createBiquadFilter(), engine = ctx.createGain();
  tone.type = 'lowpass';
  tone.Q.value = 2.5;
  engine.gain.value = 0;
  tone.connect(engine).connect(out);
  // Its loudest part lies above 200 Hz, since a phone's speaker plays nothing lower.
  // Four cylinders: a note, its half below, and a rougher one a little off.
  const voices = [['sawtooth', 1, 0.34], ['square', 0.5, 0.16], ['sawtooth', 1.507, 0.15]].map(([type, times, level]) => {
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type;
    gain.gain.value = level;
    osc.connect(gain).connect(tone);
    osc.start();
    return { osc, times };
  });
  parts = { out, tone, engine, voices, squeal: hiss('bandpass', 1050, 5), grit: hiss('lowpass', 700, 0.5), wind: hiss('highpass', 1800, 0.3) };
}

/** From a tap or a key: browsers let sound start only then. */
export function wake() {
  try {
    if (!ctx) build();
    if (ctx.state !== 'running') ctx.resume().catch(() => {});
  } catch {
    ctx = null; // no audio here: the game plays silent
  }
}

let shift = 0;
/** Once a frame: what the car does, or null when it should be quiet. */
export function hum(run) {
  if (!ctx || !parts) return;
  const now = ctx.currentTime;
  const to = (param, value, slow = 0.05) => param.setTargetAtTime(value, now, slow);
  to(parts.out.gain, run && sound.effectsOn ? 0.8 : 0, 0.06);
  if (!run) return;
  const v = run.speed;
  let gear = shift;
  if (v > GEARS[gear + 1]) gear++;
  else if (gear && v < GEARS[gear] - 2.5) gear--;
  shift = Math.min(gear, GEARS.length - 2);
  const low = GEARS[shift], high = GEARS[shift + 1];
  const spin = 0.45 + 0.55 * Math.min(1, Math.max(0, (v - low * 0.85) / (high - low * 0.85)));
  const free = run.grounded ? 1 : 1.25; // wheels in the air race
  const gas = run.push > 0 ? 1 : 0.45;
  for (const { osc, times } of parts.voices) to(osc.frequency, (70 + 235 * spin * spin) * times * free, 0.035);
  to(parts.tone.frequency, 900 + 2900 * spin * gas);
  to(parts.engine.gain, 0.12 + 0.17 * gas);
  const slide = run.grounded ? Math.min(1, Math.max(0, Math.abs(run.slip) - 0.1) * 3.2 + (run.brake > 0.8 ? 0.35 : 0)) * Math.min(1, v / 9) : 0;
  const tar = run.on === 0 && !run.loose;
  to(parts.squeal.gain.gain, tar ? slide * 0.42 : 0);
  to(parts.squeal.filter.frequency, 900 + v * 14 - Math.abs(run.slip) * 260);
  to(parts.grit.gain.gain, run.grounded && !tar ? Math.min(0.5, v * 0.009 + slide * 0.32) : Math.min(0.07, v * 0.0018));
  to(parts.grit.filter.frequency, run.on === 2 ? 1500 : 640 + v * 9);
  to(parts.wind.gain.gain, Math.min(0.12, (v / 45) ** 2 * 0.12));
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) ctx?.suspend().catch(() => {});
});
