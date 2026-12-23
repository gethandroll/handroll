// Do a story's words and its pictures agree, and is it right for bedtime? A plain module with no page, so an agent that can
// run code runs it before it saves a story: `checkStory(story, names)` gives a list of what to look at again.
import { ANIMALS } from './animals.js';
import { KIT, arrange, read } from './scene.js';

// Names of pieces that are also everyday words, so finding one in a sentence says nothing about the picture.
const PLAIN = new Set(
  'light watch letter house ring cap box toy steps home world food tea den counter cup coat blanket machine camp lock mail store school sub engine lamp bed star stars sun moon music bell pillow book drum market branch fire tower fort hill hills mountain mountains island seat food milk pie bug orchard acorn squash picnic stone coconut candle petal sponge'.split(' '),
);
// What a place or a piece shows though nothing in the page's list says so.
const SHOWN = { snow: ['headland', 'snowman', 'pine'], woods: ['tree', 'pine', 'bush'], town: ['house', 'shop', 'door', 'window'], meadow: ['flower', 'headland'], sky: ['cloud'], sea: [], underwater: ['seaweed', 'reef'], room: ['window', 'moon', 'sun', 'lamp', 'bookshelf', 'door'] };
const HOLDS = { snowman: ['hat'], house: ['door', 'window'], shop: ['door', 'window'], castle: ['door', 'window'], train: ['window'], bus: ['window'], table: ['teapot', 'basket'], tree: ['basket'], bicycle: ['basket'], balloon: ['basket'], squirrel: [], bed: ['bed'] };
const FRIGHT = /\b(blood\w*|kill\w*|die[ds]?|dead|death|knife|knives|guns?|sword\w*|scream\w*|ghosts?|witch\w*|nightmares?|monsters?|terrif\w*|horr\w*|hate[ds]?|hurt\w*|drown\w*|poison\w*|kidnap\w*|stolen|weapon\w*|fire engine|chased?|trapped|bitten|attack\w*)\b/i;
const REST = /\b(asleep|sleep\w*|slept|good night|dream\w*|bed|rest\w*|quiet\w*|still|yawn\w*|closed (?:his|her|their|both) eyes)\b/i;
const words = (t) => String(t ?? '').match(/[\p{L}\p{N}’'-]+/gu) ?? [];
const listed = (all) => new Intl.ListFormat('en', { type: 'conjunction' }).format(all);

const NAMES = new Map();
for (const [name, p] of Object.entries(KIT)) for (const w of [name, ...(p.words ?? [])]) if (!NAMES.has(w)) NAMES.set(w, name);
const single = (w) => NAMES.get(w) ?? NAMES.get(w.replace(/s$/, '')) ?? NAMES.get(w.replace(/es$/, '')) ?? NAMES.get(w.replace(/ies$/, 'y'));

/** The kit's pieces that a text names, longest names first, so a teddy bear is no bear. */
export function named(text) {
  const w = words(text).map((x) => x.toLowerCase().replace(/[’']s$/, ''));
  const found = new Set();
  for (let i = 0; i < w.length; i++)
    for (let k = 3; k > 0; k--) {
      const run = w.slice(i, i + k).join(' ');
      const hit = w.length >= i + k && !PLAIN.has(run) && !(k === 1 && PLAIN.has(run.replace(/s$/, ''))) && single(run);
      if (hit) {
        found.add(hit);
        i += k - 1;
        break;
      }
    }
  return found;
}

/**
 * @param {object} story a `story` record's data
 * @param {object[]} [figures] the data of the family's `figure` records
 * @returns {string[]} one plain sentence for each thing to look at again; none when it is right
 */
export function checkStory(story, figures = []) {
  const names = figures.map((f) => String(f.name));
  const cast = (name) => figures.find((f) => String(f.name).toLowerCase() === name.toLowerCase());
  const said = [];
  const pages = Array.isArray(story?.pages) ? story.pages : [];
  const where = (i) => `Page ${i + 1}`;
  if (!String(story?.title ?? '').trim()) said.push('It has no title.');
  if (pages.length < 4 || pages.length > 8) said.push(`It has ${pages.length} page${pages.length === 1 ? '' : 's'}: write four to eight.`);
  const english = /^en\b|^$/i.test(String(story?.lang ?? 'en'));
  const everything = pages.map((p) => p?.text ?? '').join(' ');
  const people = [...new Set(['{child}', '{pet}', ...names, ...pages.flatMap((p) => read(p?.scene).who.map((w) => w.name))])];
  const before = new Set(); // what earlier pages showed: the last page may look back at it
  const anywhere = new Set(pages.flatMap((p) => read(p?.scene).pieces.map((x) => x.piece)));
  const nameOf = new Map([['child', '{child}'], ['pet', '{pet}']]);
  pages.forEach((page, i) => {
    const text = String(page?.text ?? '');
    const scene = read(page?.scene);
    const count = words(text).length;
    if (count < 12) said.push(`${where(i)} is only ${count} words: aim for 20 to 60.`);
    if (count > 75) said.push(`${where(i)} is ${count} words: 75 is the most that fits beside the picture.`);
    for (const [what, value] of scene.lost) said.push(`${where(i)} asks for ${what === 'piece' ? 'the piece' : what === 'on' ? 'a ride on' : `the ${what}`} “${value}”, which the kit does not have.`);
    for (const w of scene.who) if (w.on && !KIT[w.on].seats) said.push(`${where(i)} seats ${w.name} on the ${w.on}, which carries nobody.`);
    // Names are the same in every language.
    const shown = new Set(scene.who.map((w) => nameOf.get(w.name.toLowerCase()) ?? w.name));
    for (const n of people) if (!nameOf.has(n) && text.includes(n) && !shown.has(n)) said.push(`${where(i)} names ${n}, who is not in its picture.`);
    if (!english) return;
    const shownItems = arrange(page?.scene, cast).items;
    const drawn = shownItems.map((x) => x.piece).filter(Boolean);
    const seen = new Set([...drawn, ...scene.pieces.map((p) => p.piece), ...(SHOWN[scene.place] ?? []), ...drawn.flatMap((p) => HOLDS[p] ?? []), ...scene.who.map((w) => w.on)]);
    const gone = [...named(people.reduce((t, n) => t.replaceAll(n, ' '), text))].filter((p) => !seen.has(p) && !(i === pages.length - 1 && before.has(p)) && !(anywhere.has(p) && !(p in ANIMALS)));
    for (const p of seen) before.add(p);
    if (gone.length) said.push(`${where(i)} names ${listed(gone)}, not in its picture: add ${gone.length > 1 ? 'them' : 'it'}, or say it another way.`);
    const fits = new Set(shownItems.filter((x) => !x.dress).map((x) => x.piece));
    const crowded = scene.pieces.map((p) => p.piece).filter((p) => !fits.has(p) && !(scene.place === 'room' && ['sun', 'moon'].includes(p)));
    if (crowded.length) said.push(`${where(i)} has no room for ${listed([...new Set(crowded)])}: show fewer pieces.`);
    const fright = text.match(FRIGHT);
    if (fright) said.push(`${where(i)} says “${fright[0]}”, which may frighten a small child.`);
  });
  const total = words(everything).length;
  if (total > 450) said.push(`It is ${total} words, more than three minutes read aloud: 450 is the most.`);
  const last = pages.at(-1);
  if (last && !read(last.scene).who.some((w) => w.pose === 'sleep') && !(english && REST.test(last.text ?? ''))) said.push('The last page has nobody asleep or at rest.');
  if (english) {
    const told = named(everything);
    const ridden = new Set(pages.flatMap((p) => read(p?.scene).who.map((w) => w.on)));
    const unsaid = [...new Set(pages.map((p) => read(p?.scene)).filter((x) => x.place !== 'room').flatMap((x) => x.pieces.map((p) => p.piece)))].filter((p) => !ridden.has(p) && (KIT[p].row === 'front' || KIT[p].seats) && !told.has(p) && !new RegExp(`\\b${p}`, 'i').test(everything) && !(KIT[p].words ?? []).some((w) => new RegExp(`\\b${w}`, 'i').test(everything)));
    if (unsaid.length) said.push(`The pictures show ${listed(unsaid)}, which the words never mention.`);
  } else said.push(`Not checked: whether the words agree with the pictures, or could frighten. This check reads English only, and the story is in “${story.lang}”.`);
  return said;
}
