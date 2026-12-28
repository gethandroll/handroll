// Makes the sound files away from the page, so that the page always answers a tap.
import { CHAPTER, CHAPTERS, CLIP, courseOf, excerpt, file, make, shortFile, tidy } from './mix.js';

let wanted = null; // the latest file asked for: an older one is dropped
let last = { mix: '', chapters: [] };
const rest = (ms = 0) => new Promise((done) => setTimeout(done, ms));

async function work() {
  while (wanted) {
    const job = wanted;
    const { id, sounds, night, start, until, fade, limit, hurry } = job;
    const course = courseOf(night);
    tidy(sounds.map(([sound]) => sound));
    const mix = JSON.stringify(sounds);
    if (last.mix !== mix) last = { mix, chapters: [] };
    if (last.chapters.filter(Boolean).length < CHAPTERS) {
      // Something to hear first, from what is quickly made.
      for (const [sound] of sounds) {
        if (wanted !== job) break;
        make(sound, true);
        await rest();
      }
      if (wanted !== job) continue;
      const seconds = Math.max(2, Math.min(CLIP, Math.floor(until ?? CLIP)));
      postMessage({ id, blob: shortFile({ samples: excerpt(sounds, course, start, start + seconds, true), until, fade, limit }) });
      // The night is much work and much memory: not while a finger still slides.
      for (let i = 0; !hurry && i < 8 && wanted === job; i++) await rest(100);
      if (wanted !== job) continue;
    }
    for (const [sound] of sounds) {
      if (wanted !== job) break;
      make(sound);
      await rest();
    }
    for (let i = 0; i < CHAPTERS && wanted === job; i++) {
      if (last.chapters[i]) continue;
      // Half a minute at a time, so that the phone never holds much of it twice.
      const parts = [];
      for (let from = 0; from < CHAPTER && wanted === job; from += 30) {
        parts.push(new Blob([excerpt(sounds, () => i, from, from + 30)]));
        await rest();
      }
      if (wanted === job) last.chapters[i] = new Blob(parts);
    }
    if (wanted !== job) continue;
    const blob = await file({ ...last, course, start, until, fade, limit });
    if (wanted !== job) continue;
    postMessage({ id, blob });
    wanted = null;
  }
}

let busy = false;
onmessage = async ({ data }) => {
  wanted = data;
  if (busy) return;
  busy = true;
  await work();
  busy = false;
};
