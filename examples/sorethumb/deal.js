// Which word comes next. Every pack that is on is as likely as the others, however many words it has, and no word comes
// back until its whole pack has been seen, however many evenings that takes.

const key = (word) => word.toLowerCase();
export const any = (list, random = Math.random) => list[Math.floor(random() * list.length)];

export const MOST_WORDS = 400;
export const LONGEST = 30;

/** The words of a pack not seen since it was last begun again. */
export function unseen(words, seen = []) {
  const gone = new Set(seen.map(key));
  return words.filter((word) => !gone.has(key(word)));
}

/**
 * Takes a word from one of `packs`. `seen` holds the words shown of each pack, by its id. Gives the pack, the word and the
 * pack's new list of words seen, or null when no pack has a word.
 */
export function draw(packs, seen, random = Math.random) {
  const pack = any(
    packs.filter((p) => p.words.length),
    random,
  );
  if (!pack) return null;
  const was = seen[pack.id] ?? [];
  let left = unseen(pack.words, was);
  let now = was;
  if (!left.length) {
    // The pack begins again, but not with the word it ended on.
    left = unseen(pack.words, was.slice(-1));
    if (!left.length) left = pack.words;
    now = [];
  }
  const word = any(left, random);
  return { pack, word, seen: [...now, word] };
}

export const HELPS = [
  ['none', 'Nothing'],
  ['pack', 'The pack'],
  ['hint', 'A hint'],
  ['near', 'A near word'],
];

/**
 * What the sore thumb is told of the word: its label and its text. A pack somebody wrote has no hints, so the name of the
 * pack serves, and any other of its words, said to be only that, stands for a near one.
 */
export function helpFor(help, pack, word, random = Math.random) {
  if (help === 'none') return null;
  const group = pack.groups?.find((g) => g.words.includes(word));
  if (help === 'hint' && group) return { label: 'Hint', text: group.hint };
  const near = (group ?? pack).words.filter((w) => key(w) !== key(word));
  if (help === 'near' && near.length) return { label: group ? 'A near word' : 'Same pack', text: any(near, random) };
  return { label: 'Pack', text: pack.name };
}

/** What somebody typed as a pack: a word a line, or commas between, with blanks and repeats left out. */
export function readWords(text) {
  const words = new Map();
  for (const part of text.split(/[\n,]/)) {
    const word = part.trim().replace(/\s+/g, ' ');
    if (word && !words.has(key(word))) words.set(key(word), word);
  }
  return [...words.values()];
}

/** A pack somebody wrote, or an assistant for them, from its record. What cannot be shown is left out and counted. */
export function packOf({ id, data }) {
  const given = Array.isArray(data?.words) ? data.words : [];
  const all = readWords(given.filter((w) => typeof w === 'string').join('\n'));
  const words = all.filter((w) => w.length <= LONGEST).slice(0, MOST_WORDS);
  const name = (typeof data?.name === 'string' && data.name.trim().slice(0, 40)) || 'A pack with no name';
  return { id, name, words, own: true, left: all.length - words.length };
}
