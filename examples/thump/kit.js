// The sounds there are before anything is recorded: sixteen, each made here from a few numbers, so the app has no sound
// files. Every one is the same each time, and as loud as its place in a beat wants it.

export const KIT_RATE = 44100;
const TAU = 2 * Math.PI;

/** The same hiss each time: a small random number generator. */
function noise(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2147483648 - 1;
  };
}

/** A filter that lets through what is below, around or above a pitch, which may move while it runs. */
function filter(q = 0.7) {
  let low = 0;
  let band = 0;
  return (x, hz) => {
    const g = Math.tan((Math.PI * Math.min(hz, 18000)) / KIT_RATE);
    const k = 1 / q;
    const high = (x - low - (g + k) * band) / (1 + g * (g + k));
    const mid = g * high + band;
    const deep = g * mid + low;
    band = g * high + mid;
    low = g * mid + deep;
    return { low: deep, band: mid * k, high };
  };
}

/** A tone with its corners rounded, so it does not whistle. `at` goes round from 0 to 1. */
const edge = (at, step) => (at < step ? 2 * (at / step) - (at / step) ** 2 - 1 : at > 1 - step ? ((at - 1) / step) ** 2 + 2 * ((at - 1) / step) + 1 : 0);
function saw(phase = 0) {
  let at = phase;
  return (hz) => {
    const step = hz / KIT_RATE;
    at = (at + step) % 1;
    return 2 * at - 1 - edge(at, step);
  };
}
function square(phase = 0) {
  let at = phase;
  return (hz) => {
    const step = hz / KIT_RATE;
    at = (at + step) % 1;
    return (at < 0.5 ? 1 : -1) + edge(at, step) - edge((at + 0.5) % 1, step);
  };
}
function sine() {
  let at = 0;
  return (hz) => Math.sin((at += (TAU * hz) / KIT_RATE));
}

/** `seconds` of `make(t)`, eased in and out so that neither end clicks, with its loudest sample at `level`. */
function render(seconds, level, make) {
  const x = Float32Array.from({ length: Math.round(seconds * KIT_RATE) }, (_, i) => make(i / KIT_RATE));
  const [into, out] = [KIT_RATE * 0.0008, KIT_RATE * 0.02];
  let peak = 0;
  let mean = 0;
  for (const v of x) mean += v / x.length;
  for (let i = 0; i < x.length; i++) {
    x[i] = (x[i] - mean) * Math.min(1, i / into, (x.length - 1 - i) / out);
    peak = Math.max(peak, Math.abs(x[i]));
  }
  for (let i = 0; i < x.length; i++) x[i] *= level / peak;
  return x;
}
const fall = (t, seconds) => Math.exp(-t / seconds);
const warm = (x, drive) => Math.tanh(x * drive) / Math.tanh(drive);

const hat = (seed, seconds, tail, level) => {
  const hiss = noise(seed);
  const metal = [317, 465, 562, 747, 811, 1109].map((hz) => [square(hz / 1200), hz * 1.42]);
  const [thin, bright] = [filter(0.9), filter(0.8)];
  return render(seconds, level, (t) => {
    const x = metal.reduce((sum, [tone, hz]) => sum + tone(hz), 0) * 0.16 + hiss() * 0.55;
    return bright(thin(x, 7200).high, 9500).high * (fall(t, tail) + 0.5 * fall(t, 0.006));
  });
};
const drum = (from, to, drop, tail, seconds, level, click) => {
  const [tone, hiss] = [sine(), noise(3)];
  return render(seconds, level, (t) => warm(tone(to + (from - to) * fall(t, drop)), 2.2) * fall(t, tail) + hiss() * click * fall(t, 0.0025));
};

/** By name: what it is called when it shouts, how it is made, and the group in which one sound cuts another short. */
const SOUNDS = {
  kick: ['BOOF', () => drum(235, 47, 0.028, 0.17, 0.55, 0.82, 0.35)],
  snare: [
    'KRAK',
    () => {
      const [a, b, hiss, body] = [sine(), sine(), noise(7), filter(0.6)];
      return render(0.32, 0.72, (t) => warm((a(188 + 90 * fall(t, 0.012)) + 0.6 * b(331)) * 0.75 * fall(t, 0.06) + body(hiss(), 1500).high * 0.8 * fall(t, 0.085), 2.6));
    },
  ],
  hat: ['TSS', () => hat(11, 0.11, 0.022, 0.42), 'hats'],
  open: ['TSHHH', () => hat(12, 0.6, 0.17, 0.4), 'hats'],
  clap: [
    'KLAP',
    () => {
      const [hiss, hands, air] = [noise(21), filter(1.6), filter(0.7)];
      return render(0.36, 0.72, (t) => {
        const hits = [0, 0.011, 0.021, 0.034].reduce((sum, at, i) => (t < at ? sum : fall(t - at, i < 3 ? 0.004 : 0.085)), 0);
        const x = hiss();
        return (hands(x, 1250).band * 1.4 + air(x, 3500).high * 0.35) * hits;
      });
    },
  ],
  rim: [
    'TOK',
    () => {
      const [a, b, hiss] = [sine(), sine(), noise(31)];
      return render(0.12, 0.66, (t) => (a(1720) * 0.7 + b(512)) * fall(t, 0.017) + hiss() * 0.5 * fall(t, 0.002));
    },
  ],
  shaker: [
    'CHKA',
    () => {
      const [hiss, seeds] = [noise(41), filter(1.1)];
      return render(0.16, 0.4, (t) => seeds(hiss(), 6300).band * (t < 0.035 ? (t / 0.035) ** 2 : fall(t - 0.035, 0.028)));
    },
  ],
  cowbell: [
    'DONK',
    () => {
      const [a, b, tin] = [square(), square(0.3), filter(2.2)];
      return render(0.42, 0.52, (t) => tin(a(562) + b(845), 1500).band * (0.55 * fall(t, 0.02) + 0.45 * fall(t, 0.11)));
    },
  ],
  bass: [
    'WOMM',
    () => {
      const [a, sub, low] = [saw(), sine(), filter(2.4)];
      return render(0.62, 0.62, (t) => warm(low(a(65.41) * 0.7, 160 + 1500 * fall(t, 0.09)).low + 0.55 * sub(65.41), 2) * Math.min(1, fall(t - 0.3, 0.09)));
    },
  ],
  stab: [
    'BWAH',
    () => {
      const notes = [261.63, 311.13, 392, 466.16].flatMap((hz, i) => [[saw(i * 0.17), hz * 0.996], [saw(i * 0.31 + 0.4), hz * 1.005]]);
      const low = filter(1.5);
      return render(0.5, 0.62, (t) => low(notes.reduce((sum, [tone, hz]) => sum + tone(hz), 0) * 0.14, 500 + 4200 * Math.min(1, t / 0.03) * fall(t, 0.13)).low * fall(t, 0.2));
    },
  ],
  bell: [
    'TING',
    () => {
      const [carrier, bend, high] = [sine(), sine(), sine()];
      return render(1.1, 0.5, (t) => (carrier(1046.5 + bend(1046.5 * 3.51) * 1900 * fall(t, 0.12)) + 0.3 * high(2093 * 1.003)) * fall(t, 0.28));
    },
  ],
  voice: [
    'YOW',
    () => {
      const [cords, wobble, breath] = [saw(), sine(), noise(51)];
      const mouth = [filter(9), filter(10), filter(11)];
      // From "ee" over "ah" to "oo": where the mouth's three echoes lie.
      const path = [
        [300, 2250, 3000],
        [780, 1250, 2600],
        [340, 760, 2300],
      ];
      return render(0.52, 0.72, (t) => {
        const x = cords(196 * (1 + 0.32 * Math.sin(Math.PI * Math.min(1, t / 0.42)) + 0.012 * wobble(6))) + breath() * 0.06;
        const at = Math.min(1.999, (t / 0.42) * 2);
        const i = Math.floor(at);
        const sung = mouth.reduce((sum, f, k) => sum + f(x, path[i][k] + (path[i + 1][k] - path[i][k]) * (at - i)).band * [1, 0.7, 0.3][k], 0);
        return sung * Math.min(1, t / 0.02) * Math.min(1, fall(t - 0.34, 0.05));
      });
    },
  ],
  tom: ['DOOM', () => drum(210, 92, 0.05, 0.16, 0.5, 0.68, 0.12)],
  zap: [
    'PEWW',
    () => {
      const [tone, low] = [saw(), filter(1.2)];
      return render(0.34, 0.5, (t) => low(tone(95 + 2600 * fall(t, 0.055)), 5200).low * fall(t, 0.1));
    },
  ],
  pluck: [
    'PLIK',
    () => {
      const [a, b, low] = [square(), saw(0.2), filter(1.8)];
      return render(0.4, 0.55, (t) => low(a(523.25) * 0.5 + b(523.25 * 1.004) * 0.5, 600 + 5200 * fall(t, 0.05)).low * fall(t, 0.11));
    },
  ],
  hum: [
    'HMMM',
    () => {
      const [a, b, wobble, low] = [saw(), saw(0.5), sine(), filter(3)];
      return render(0.7, 0.6, (t) => low((a(130.81 * (1 + 0.006 * wobble(5))) + b(131.4)) * 0.5, 420).low * Math.min(1, t / 0.05, fall(t - 0.45, 0.07)));
    },
  ],
};

export const KIT = Object.keys(SOUNDS);
export const callOf = (name) => SOUNDS[name][0];
export const groupOf = (name) => SOUNDS[name]?.[2] ?? null;
export const make = (name) => SOUNDS[name][1]();
