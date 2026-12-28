// Plays the beat, the taps and the effects with Web Audio, and records. Every hit of the loop is given to the browser
// ahead, with its exact time on the audio's own clock, so a page that is busy for a moment moves nothing.
import { Clock, placeOf, stepLength } from './beat.js';
import { RATE, LONGEST } from './sound.js';

/** How far ahead hits are given over, in seconds: longer than a phone's page is ever busy, shorter than one notices when a step is changed. */
const AHEAD = 0.25;
/** A tap that had to wait for the audio to start is played only if it started within this many milliseconds. */
const LATE = 400;

/** Sums many sounds without crackling: up to 0.7 a sum passes as it is, and above that it bends towards 1. */
function limiter(ctx) {
  const input = new GainNode(ctx, { gain: 1 / 4 });
  const bend = new WaveShaperNode(ctx, {
    curve: Float32Array.from({ length: 8193 }, (_, i) => {
      const x = i / 1024 - 4;
      const over = Math.abs(x) - 0.7;
      return over < 0 ? x : Math.sign(x) * (0.7 + 0.29 * Math.tanh(over / 0.29));
    }),
  });
  input.connect(bend);
  return { input, output: bend };
}

/**
 * Sounds one pad after another into `out`. A pad cuts its own last hit short, and so does one of its group, as a closed
 * hat does an open one; the cut is a fade of 4 ms, since a sound broken off clicks.
 */
function player(ctx, out) {
  let voices = [];
  const cutAt = (voice, at) => {
    if (at >= voice.end - 0.006 || voice.cut <= at) return;
    voice.cut = at;
    voice.gain.gain.cancelScheduledValues(at);
    voice.gain.gain.setValueAtTime(voice.level, at);
    voice.gain.gain.linearRampToValueAtTime(0, at + 0.004);
    voice.source.stop(at + 0.005);
  };
  return {
    /** `sound` is `{buffer, reversed, group}`, `pad` a pad of the beat. */
    hit(i, pad, sound, at, soft = false) {
      const length = sound.buffer.duration;
      const from = Math.min(pad.start / 1000, Math.max(0, length - 0.01));
      const to = Math.min(length, Math.max(from + 0.01, pad.end === null ? length : pad.end / 1000));
      const speed = 2 ** (pad.pitch / 12);
      const lasts = (to - from) / speed;
      const end = at + lasts;
      const level = (pad.volume / 80) ** 1.6 * (soft ? 0.42 : 1);
      voices = voices.filter((v) => v.end > at - 1);
      let mine = Infinity;
      for (const v of voices) {
        if (v.i !== i && !(sound.group && v.group === sound.group)) continue;
        if (v.at <= at) cutAt(v, at);
        else mine = Math.min(mine, v.at);
      }
      const source = new AudioBufferSourceNode(ctx, { buffer: pad.back ? sound.reversed() : sound.buffer, playbackRate: speed });
      const gain = new GainNode(ctx, { gain: 0 });
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(level, at + 0.0007);
      gain.gain.setValueAtTime(level, Math.max(at + 0.0007, end - 0.006));
      gain.gain.linearRampToValueAtTime(0, end);
      source.connect(gain).connect(out);
      source.onended = () => gain.disconnect();
      source.start(at, pad.back ? length - to : from, to - from);
      const voice = { i, at, end, level, gain, source, group: sound.group, cut: Infinity };
      voices.push(voice);
      if (mine < Infinity) cutAt(voice, mine);
    },
    /** Ends what sounds and forgets what was to come. */
    hush(at) {
      for (const v of voices) {
        if (v.at > at) v.source.stop(at);
        else cutAt(v, at);
      }
      voices = [];
    },
  };
}

/** Whether a pad is heard in the loop. */
const plays = (pad, sound) => sound && !pad.mute;

/**
 * The beat as one stretch of samples: its loop `rounds` times, and then what still rings.
 * `soundOf` gives a pad's sound, or nothing for one that is empty.
 */
export async function print(beat, soundOf, rounds, rate = 44100) {
  const steps = beat.bars * 16 * rounds;
  const clock = new Clock(beat, 0.01);
  const seconds = clock.timeOf(steps) + 1.5;
  const ctx = new OfflineAudioContext(1, Math.ceil(seconds * rate), rate);
  const end = limiter(ctx);
  end.output.connect(ctx.destination);
  const out = player(ctx, end.input);
  for (const { step, time } of clock.until(clock.timeOf(steps) - 1e-6)) {
    beat.pads.forEach((pad, i) => {
      const mark = pad.steps[placeOf(step, beat.bars)];
      if (mark !== '.' && plays(pad, soundOf(pad))) out.hit(i, pad, soundOf(pad), time, mark === 'o');
    });
  }
  return (await ctx.startRendering()).getChannelData(0);
}

/**
 * @param {object} on
 * @param {() => object} on.beat The beat to play, read again at every look ahead, so a change is heard at once.
 * @param {(pad: object) => object | undefined} on.soundOf
 * @param {(i: number) => void} on.sounded A pad of the loop is heard now.
 * @param {() => boolean} on.click Whether every beat has a click.
 * @param {(why: string | null) => void} on.stopped The beat stopped: `null` when it was asked to, else what stopped it.
 */
export function createEngine(on) {
  let ctx = null;
  let nodes = null;
  let clock = null;
  let timer = 0;
  let marks = []; // hits given over and not heard yet, for the picture
  let skips = new Set(); // hits just tapped in, which already sounded this time round
  let held = {};
  let ear = null;
  let waking = null;

  const session = (type) => {
    try {
      // Sound comes out with the phone's silent switch on, as from any instrument.
      if (navigator.audioSession) navigator.audioSession.type = type;
    } catch {}
  };

  function open() {
    session('playback');
    ctx = new AudioContext({ latencyHint: 'interactive' });
    const mine = ctx;
    const end = limiter(ctx);
    const loud = new GainNode(ctx);
    const bus = new GainNode(ctx);
    bus.connect(end.input);
    end.output.connect(loud).connect(ctx.destination);
    nodes = { bus, end: end.input, loud, out: player(ctx, bus), effects: null };
    ctx.addEventListener('statechange', () => {
      if (mine !== ctx || ctx.state === 'running') return;
      // A call, an alarm or another app took the sound.
      if (ear) ear.finish('taken');
      if (clock) halt('taken');
    });
    nodes.ready = ctx.audioWorklet
      ?.addModule('/fx.js')
      .then(() => {
        nodes.effects = new AudioWorkletNode(mine, 'thump-effects', { outputChannelCount: [1] });
        bus.disconnect();
        bus.connect(nodes.effects).connect(end.input);
        tellEffects();
        return true;
      })
      .catch(() => false);
  }

  const tellEffects = () => nodes?.effects?.port.postMessage({ held, step: stepLength(on.beat().bpm) });

  /** Audio that runs, or false. An iPhone can leave it dead after a call: then it is made again. */
  function wake() {
    if (ctx?.state === 'running') return Promise.resolve(true);
    return (waking ??= (async () => {
      for (let fresh = !ctx; ; fresh = true) {
        if (fresh) {
          ctx?.close().catch(() => {});
          open();
        }
        const { state } = ctx;
        await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 800))]);
        if (ctx.state === 'running') return true;
        if (fresh || state === 'suspended') return false;
      }
    })().finally(() => (waking = null)));
  }

  /** How long after its time on the audio clock a sound leaves the phone, as far as the browser knows. */
  const delay = () => Math.min(0.5, ctx.outputLatency || ctx.baseLatency || 0);
  const heardAt = () => ctx.currentTime - delay();

  function tick(at) {
    const tone = new OscillatorNode(ctx, { frequency: at.strong ? 1760 : 1175 });
    const gain = new GainNode(ctx, { gain: 0 });
    gain.gain.setValueAtTime(0, at.time);
    gain.gain.linearRampToValueAtTime(0.22, at.time + 0.001);
    gain.gain.exponentialRampToValueAtTime(0.001, at.time + 0.045);
    tone.connect(gain).connect(nodes.end);
    tone.start(at.time);
    tone.stop(at.time + 0.05);
  }

  /** Gives the browser every hit up to AHEAD from now. */
  function look() {
    if (!clock) return;
    const beat = on.beat();
    clock.set(beat);
    const now = ctx.currentTime;
    for (const { step, time } of clock.until(now + AHEAD)) {
      if (time < now - 0.02) continue; // the page slept: what was missed is not played late
      const place = placeOf(step, beat.bars);
      if (step % 4 === 0 && (step < 0 || on.click())) tick({ time: Math.max(time, now), strong: step % 16 === 0 });
      if (step < 0) continue;
      beat.pads.forEach((pad, i) => {
        const sound = on.soundOf(pad);
        if (pad.steps[place] === '.' || !plays(pad, sound)) return;
        if (skips.delete(`${i} ${step}`)) return;
        nodes.out.hit(i, pad, sound, Math.max(time, now), pad.steps[place] === 'o');
        marks.push({ i, time });
      });
    }
  }

  function halt(why = null) {
    clearInterval(timer);
    clock = null;
    marks = [];
    skips.clear();
    if (ctx.state !== 'closed') nodes.out.hush(ctx.currentTime);
    on.stopped(why);
  }

  return {
    get playing() {
      return !!clock;
    },
    get recording() {
      return !!ear;
    },
    /** Made before the first tap, asleep, so that the tap itself has nothing to wait for. */
    prepare() {
      if (!ctx) open();
      return nodes.ready;
    },

    /** Starts the loop; with `lead` a bar is counted in first. False when the phone gives no sound. */
    async play(lead = false) {
      if (!(await wake()) || clock) return !!clock;
      nodes.out.hush(ctx.currentTime);
      clock = new Clock(on.beat(), ctx.currentTime + 0.06, lead ? 16 : 0);
      look();
      timer = setInterval(look, 25);
      tellEffects();
      return true;
    },
    stop: () => clock && halt(),
    tempo: tellEffects,

    /** A finger on a pad: it sounds now. Gives the step it belongs to while the loop runs, else null. */
    tap(i, pad, sound, stamp) {
      if (ctx?.state !== 'running') {
        const asked = performance.now();
        wake().then((up) => up && performance.now() - asked < LATE && sound && nodes.out.hit(i, pad, sound, ctx.currentTime));
        return null;
      }
      if (sound) nodes.out.hit(i, pad, sound, ctx.currentTime);
      if (!clock) return null;
      // The finger answers what is heard, which left the audio clock a moment ago; and the page may hear of it late.
      const ago = Math.max(0, Math.min(200, performance.now() - stamp)) / 1000;
      const step = clock.near(heardAt() - ago);
      if (step < 0) return null;
      return { step, place: placeOf(step, on.beat().bars) };
    },
    /** The tap is in the loop now. If its step is still to come this time round, it is not played twice. */
    tappedIn: (i, step) => clock && step >= clock.next && skips.add(`${i} ${step}`),

    hold(name, down) {
      held = { ...held, [name]: down };
      tellEffects();
      if (down) wake();
    },

    /** For the picture: the place in the loop that is heard, below 0 while it counts in. Tells `sounded` on the way. */
    look() {
      if (!clock) return null;
      const now = heardAt();
      const due = marks.filter((m) => m.time <= now);
      if (due.length) marks = marks.filter((m) => m.time > now);
      for (const { i } of due) on.sounded(i);
      const step = clock.last(now);
      return step < 0 ? step : placeOf(step, on.beat().bars);
    },

    /**
     * Records until `finish` is called, LONGEST is reached or the microphone goes. `live` is called when it listens;
     * `loud` with each piece's loudness. Gives `{samples, rate, why}`; throws what the browser throws when it refuses.
     */
    async record({ live, loud }) {
      if (ear) return null;
      const pieces = [];
      let end;
      const over = new Promise((resolve) => (end = resolve));
      let why = null;
      let stopped = false;
      ear = {
        finish(reason = 'done') {
          if (stopped) return;
          stopped = true;
          why = reason;
          if (ear.node) ear.node.port.postMessage('stop');
          else end();
          // A context that was stopped does not run the ear's last piece.
          setTimeout(end, 150);
        },
      };
      let stream;
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new DOMException('This browser gives no page a microphone.', 'NotFoundError');
        session('play-and-record');
        // The room as it is: what makes a call clear takes the punch out of a clap.
        const raw = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
        stream = await navigator.mediaDevices.getUserMedia({ audio: raw });
        if (!(await wake()) || !(await nodes.ready)) throw new DOMException('This phone gave the app no sound to record with.', 'NotReadableError');
        if (stopped) return { samples: new Float32Array(0), rate: ctx.sampleRate, why: 'early' };
        const mic = new MediaStreamAudioSourceNode(ctx, { mediaStream: stream });
        const node = new AudioWorkletNode(ctx, 'thump-ear', { outputChannelCount: [1], channelCount: 1, channelCountMode: 'explicit' });
        ear.node = node;
        let got = 0;
        node.port.onmessage = ({ data }) => {
          pieces.push(data.samples);
          got += data.samples.length;
          let peak = 0;
          for (const v of data.samples) peak = Math.max(peak, Math.abs(v));
          loud(peak, got / ctx.sampleRate);
          if (data.over) end();
          else if (got > LONGEST * ctx.sampleRate) ear?.finish('full');
        };
        const [track] = stream.getAudioTracks();
        for (const type of ['ended', 'mute']) track.addEventListener(type, () => ear?.finish('taken'));
        // The loop goes on unheard, so that the microphone does not take it in, and is back in its place after.
        nodes.loud.gain.setTargetAtTime(0, ctx.currentTime, 0.004);
        mic.connect(node).connect(ctx.destination);
        live();
        await over;
        node.port.onmessage = null;
        mic.disconnect();
        node.disconnect();
        const samples = new Float32Array(Math.min(got, LONGEST * ctx.sampleRate));
        let at = 0;
        for (const piece of pieces) {
          samples.set(piece.subarray(0, samples.length - at), at);
          at += piece.length;
          if (at >= samples.length) break;
        }
        return { samples, rate: ctx.sampleRate, why };
      } finally {
        // At once: with the microphone open a phone shows a light, and an iPhone plays more quietly.
        for (const track of stream?.getTracks() ?? []) track.stop();
        ear = null;
        session('playback');
        if (nodes) nodes.loud.gain.setTargetAtTime(1, ctx.currentTime + 0.03, 0.01);
      }
    },
    finish: () => ear?.finish(),
    /** Asks for sound again inside a gesture the browser counts: for a finger that is the lift, not the touch. */
    nudge: () => ctx && ctx.state !== 'running' && void ctx.resume().catch(() => {}),
  };
}

/** A sound made ready to play: its buffer, the same backwards when it is first wanted, and its group. */
export function ready(data, rate = RATE, group = null) {
  const bufferOf = (x) => {
    const buffer = new AudioBuffer({ length: Math.max(1, x.length), sampleRate: rate, numberOfChannels: 1 });
    buffer.copyToChannel(x, 0);
    return buffer;
  };
  let turned;
  return { data, rate, group, buffer: bufferOf(data), reversed: () => (turned ??= bufferOf(Float32Array.from(data).reverse())) };
}
