// Reads a question out, where the phone can do it by itself. Some voices are made on a server, so only one that the
// browser says is on the device counts: it works with no signal, and nothing about the child goes anywhere. Where there is
// none, there is no button.
const speech = globalThis.speechSynthesis;
const voice = () => {
  const mine = (speech?.getVoices() ?? []).filter((v) => v.localService && v.lang.toLowerCase().startsWith('en'));
  return mine.find((v) => v.lang.replace('_', '-') === navigator.language) ?? mine[0];
};

/** Calls `ready` with whether there is a voice: now, and again when the browser has found its voices. */
export function voices(ready) {
  ready(!!voice());
  speech?.addEventListener?.('voiceschanged', () => ready(!!voice()));
}

export function say(words) {
  const mine = voice();
  if (!mine) return;
  speech.cancel();
  const one = new SpeechSynthesisUtterance(words);
  one.voice = mine;
  one.lang = mine.lang;
  one.rate = 0.9;
  speech.speak(one);
}
export const hush = () => speech?.cancel();
