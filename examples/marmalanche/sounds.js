// Marmalanche's sounds: thumps, squelches and a tune, made from numbers by the platform's sound module. Hundreds of fruit
// burst at once, so each sound is held to a few a second.
import { createSound } from '/_handroll/lib/sound@1.0.0/index.js';

export const sound = createSound({
  mallet: { hz: 150, to: 48, s: 0.16, wave: 'triangle', noise: 0.25, gain: 0.32 },
  knife: { hz: 2600, to: 900, s: 0.09, noise: 0.85, gain: 0.12 },
  gelato: { hz: [1500, 1900, 2400], s: 0.22, wave: 'sine', gain: 0.05 },
  pan: { hz: 900, to: 500, s: 0.25, noise: 1, gain: 0.07 },
  cork: { hz: 420, to: 1100, s: 0.07, wave: 'triangle', noise: 0.2, gain: 0.26 },
  sugar: { hz: 5200, to: 3600, s: 0.16, noise: 1, gain: 0.05 },
  fan: { hz: 300, to: 760, s: 0.4, noise: 1, gain: 0.12 },
  squish: { hz: 340, to: 110, s: 0.13, wave: 'sine', noise: 0.55, gain: 0.17 },
  big: { hz: 170, to: 42, s: 0.5, wave: 'sine', noise: 0.6, gain: 0.4 },
  stain: { hz: [220, 165], to: 90, s: 0.34, wave: 'sawtooth', noise: 0.3, gain: 0.16 },
  build: { hz: [294, 440], s: 0.16, wave: 'triangle', gain: 0.24, hold: 0.4 },
  better: { hz: [392, 523, 784], s: 0.26, wave: 'triangle', gain: 0.22, hold: 0.4 },
  sold: { hz: [440, 294], s: 0.16, wave: 'triangle', gain: 0.2, hold: 0.4 },
  horn: { hz: [349, 349, 440], s: 0.5, wave: 'sawtooth', gain: 0.1, hold: 0.7 },
  clear: { hz: [523, 659, 784, 1047], s: 0.5, wave: 'triangle', gain: 0.2, hold: 0.6 },
  recipe: { hz: [784, 988, 1175, 1568], s: 0.6, wave: 'sine', gain: 0.2, hold: 0.6 },
  won: { hz: [523, 659, 784, 1047, 784, 1047, 1319], s: 1.3, wave: 'triangle', gain: 0.24, hold: 0.7 },
  lost: { hz: [392, 370, 349, 262], s: 1.3, wave: 'sawtooth', gain: 0.12, hold: 0.7 },
  no: { hz: 160, s: 0.09, wave: 'square', gain: 0.07 },
});

const last = {};
/** Plays a sound unless it was heard within the last `apart` milliseconds. */
export function hear(name, apart = 60, options) {
  const now = performance.now();
  if (now - (last[name] ?? -1e9) < apart) return;
  last[name] = now;
  sound.play(name, options);
}

const TUNE = {
  bpm: 132,
  lead: 'E4 . G4 A4 - G4 E4 . D4 . E4 G4 - . . . C5 . B4 A4 - G4 A4 . G4 . E4 D4 - . . . E4 . G4 A4 - C5 D5 . C5 . A4 G4 - . E4 . D4 E4 G4 E4 - D4 C4 . D4 - C4 - . . . .',
  bass: 'C2 . G2 . C3 . G2 . A2 . E2 . A2 . E2 . F2 . C3 . F2 . C3 . G2 . D3 . G2 . B2 .',
  drums: 'k h s h k k s h k h s h k h s s',
  wave: 'triangle',
  gain: 0.55,
};
export const music = { play: () => sound.start(TUNE), stop: () => sound.stop() };
export const work = { mallet: ['mallet', 70], gelato: ['gelato', 260], pan: ['pan', 200], sugar: ['sugar', 260], fan: ['fan', 260] };
