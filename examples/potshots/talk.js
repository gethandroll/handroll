// What the pots say, each in its own way, and what the paper prints when a match is over.
import { SIDES } from './art.js';
import { VEG } from './sim.js';

export const NAMES = { cactus: 'Prickles', marigold: 'Goldie', flytrap: 'Vera', fern: 'Fern', bonsai: 'Mr Bonn', daisy: 'Daisy', ivy: 'Ivy', chives: 'Chip' };

/** The pitch and beat of each voice, in the sound module's terms. */
export const VOICES = {
  cactus: { hz: [150, 130, 170, 120], s: 0.42, wave: 'sawtooth', gain: 0.1, hold: 0.7 },
  marigold: { hz: [660, 880, 740, 990], s: 0.34, wave: 'triangle', gain: 0.2, hold: 0.7 },
  flytrap: { hz: [240, 320, 200, 260], s: 0.4, wave: 'square', gain: 0.07, hold: 0.7 },
  fern: { hz: [820, 780, 860, 800, 880], s: 0.36, wave: 'sine', gain: 0.18, hold: 0.7 },
  bonsai: { hz: [196, 165, 147], s: 0.6, wave: 'triangle', gain: 0.24, hold: 0.7 },
  daisy: { hz: [520, 440, 580, 390], s: 0.38, wave: 'square', gain: 0.06, hold: 0.7 },
  ivy: { hz: [410, 350, 470, 330, 300], s: 0.5, wave: 'triangle', gain: 0.18, hold: 0.7 },
  chives: { hz: [330, 494, 330, 523], s: 0.28, wave: 'sawtooth', gain: 0.08, hold: 0.7 },
};

const LINES = {
  cactus: {
    turn: ['Hmph. My go.', 'Stand back.'], hurt: ['Mind the spines!', 'Who threw that?'], hit: ['Good.', 'Got the point?'], miss: ['Wind.', 'It slipped.'], near: ['Closer than my last hug.'],
    cry: ['I am NOT crying.'], hot: ['MY BACKSIDE!'], flee: ['No. Nope. No.'], bat: ['That cat!'], own: ['Nobody saw that.'], smash: ['Fine! I liked the desert more!'], win: ['Hmph. Good.'],
  },
  marigold: {
    turn: ['Me! Me! Me!', 'What a day for it!'], hurt: ['Ooh, that stings!', 'Rude!'], hit: ['Lovely!', 'Straight on the rim!'], miss: ['So nearly!', 'I waved at it, at least.'], near: ['Hello, vegetable!'],
    cry: ['Such a sad onion!'], hot: ['WHEEEEE!'], flee: ['Fresh air! Fresh air!'], bat: ['Clever kitty! Bad kitty!'], own: ['Oopsie daisy. Sorry, Daisy.'], smash: ['Free at laaaast!'], win: ['Hooray for us!'],
  },
  flytrap: {
    turn: ['Feed them to me.', 'Dinner is served.'], hurt: ['I bite, you know!', 'I shall eat the lot!'], hit: ['Delicious.', 'Chew on that.'], miss: ['I was aiming at a fly.', 'It got away.'], near: ['Almost caught it!'],
    cry: ['It smells of lunch…'], hot: ['TOO SPICY!'], flee: ['Even I have limits!'], bat: ['I will eat that cat.'], own: ['Self-service.'], smash: ['You will hear from my dentist!'], win: ['Burp.'],
  },
  fern: {
    turn: ['Oh dear, me?', 'Everybody down, please.'], hurt: ['Ow! My fronds!', 'I knew it!'], hit: ['Oh! Sorry! Ha!', 'Did I do that?'], miss: ['I closed my eyes.', 'Perhaps next time…'], near: ['I saw my whole life. It was damp.'],
    cry: ['I was crying already.'], hot: ['MUMMYYYY!'], flee: ['Leaving! I am leaving!'], bat: ['Is it safe to look?'], own: ['Of course. Of course it was me.'], smash: ['Told you! Told you all!'], win: ['We… won?'],
  },
  bonsai: {
    turn: ['Breathe. Aim. Lob.', 'Patience.'], hurt: ['Pain is a leaf.', 'Hm. A lesson.'], hit: ['As it was drawn.', 'The turnip teaches.'], miss: ['The sky, too, is a target.', 'I hit exactly nothing.'], near: ['The wind missed me.'],
    cry: ['The onion speaks truth.'], hot: ['I AM ONE WITH THE SKY!'], flee: ['A wise tree walks.'], bat: ['The cat is the true master.'], own: ['I am my own enemy.'], smash: ['The pot was never me.'], win: ['It is quiet now.'],
  },
  daisy: {
    turn: ['Watch and learn.', 'Do I have to?'], hurt: ['Oh, very mature.', 'I felt that. Barely.'], hit: ['He loves me not.', 'You are welcome.'], miss: ['I meant to do that.', 'Whose idea was wind?'], near: ['Wow. A draught.'],
    cry: ['Great. My make-up.'], hot: ['NOT FUNNYYYY!'], flee: ['Who died in here?'], bat: ['Is that allowed?'], own: ['We never speak of this.'], smash: ['I was leaving anyway!'], win: ['Try to look surprised.'],
  },
  ivy: {
    turn: ['Heh heh heh.', 'Slowly… slowly…'], hurt: ['I shall remember that.', 'Noted.'], hit: ['Oh, was that you?', 'It grows on you.'], miss: ['All part of the plan.', 'They suspect nothing.'], near: ['Missed me. Hee hee.'],
    cry: ['Curses! Tears!'], hot: ['THE PLAN! THE PLAAAN!'], flee: ['A tactical retreat!'], bat: ['Who pays that cat?'], own: ['A double bluff.'], smash: ['I always creep back!'], win: ['Just as I planned.'],
  },
  chives: {
    turn: ['OI OI!', 'Turn it UP!'], hurt: ['Is that all?!', 'My hair, mate!'], hit: ['HAVE IT!', 'Encore!'], miss: ['That was the warm-up!', 'Rubbish. Again!'], near: ['Go on, try harder!'],
    cry: ['It is a sad song, right?'], hot: ['STAGE DIIIIVE!'], flee: ['Mate. MATE. That stinks.'], bat: ['Cat for drummer!'], own: ['Smashed my own guitar!'], smash: ['Goodnight, everybody!'], win: ['WE ARE THE CHIVES!'],
  },
};

/** A line for a pot, by what happened. `chance` is in [0, 1). */
export const line = (plant, what, chance = Math.random()) => { const all = LINES[plant][what]; return all[Math.floor(chance * all.length)]; };

const a = (word) => (/^[aeiou]/.test(word) ? `an ${word}` : `a ${word}`);
const nameOf = (s, id) => NAMES[s.pots[id].plant];
const both = (names) => (names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]);

/** How good a story each throw makes, and how the paper tells it. */
function story(s, t) {
  if (!t.veg) return null;
  // Which of a few ways to tell it: the same for a match each time, another for the next.
  const tell = (...ways) => ways[(s.seed + t.turn) % ways.length];
  const veg = VEG[t.veg].name.toLowerCase();
  const who = nameOf(s, t.who);
  const gone = t.smashed.map((id) => nameOf(s, id));
  const down = t.faller >= 0 ? nameOf(s, t.faller) : '';
  if (t.lost !== undefined && t.swat) return [150, 'Cat returns serve', `${who} threw ${a(veg)}. The cat sent it back. ${nameOf(s, t.lost)} is now loose in the flower bed.`];
  if (gone.length > 1) return [140 + gone.length * 20, `${gone.length === 3 ? 'Three' : 'Two'} pots, one ${veg}`, `${both(gone)} went to pieces together. ${who} has asked for a photograph.`];
  if (t.lost !== undefined) return [125, 'Own goal', `${who} let go of ${a(veg)}, and ${t.lost === t.who ? 'was the first to meet it' : `${nameOf(s, t.lost)} paid for it`}.`];
  if (gone.length && t.crushed) return [135, 'The ground gave way', tell(`${who} aimed ${a(veg)} low, and the garden came down on ${gone[0]}.`, `${gone[0]} was hit by a piece of garden. ${who} blames the ${veg}.`)];
  if (gone.length && t.fell > 12) return [120 + t.fell, 'A long way down', tell(`One ${veg} from ${who}, and ${gone[0]} found out how high the garden was.`, `${gone[0]} left the ground because of ${a(veg)} from ${who}, and came back to it all at once.`)];
  if (t.swat && t.own) return [90 + t.own, 'Cat returns serve', `${who} threw ${a(veg)}. The cat had other ideas.`];
  if (gone.length) return [80 + t.dealt, tell(`${gone[0]} meets ${a(veg)}`, `${gone[0]} goes to pieces`, `One ${veg} too many`), tell(`${who} threw it. The pot could not be saved. The plant ran home.`, `It was ${a(veg)}, from ${who}. Neighbours heard the crash three gardens away.`, `${who} says the ${veg} slipped. ${gone[0]} has asked for a bigger wall.`)];
  if (t.fell > 15) return [40 + t.fell, `${down} takes a tumble`, `A ${veg} from ${who} took away the edge ${down} was standing on.`];
  return [t.dealt + t.own * 0.5, `${VEG[t.veg].name} hits home`, `${who} did ${t.dealt} harm with one throw.`];
}

/** The best throw of a match: `{ turn, title, text }`, where `turn` is its place among the moves. */
export function best(s) {
  let top = null;
  for (const t of s.log) {
    const told = story(s, t);
    if (told && (!top || told[0] >= top.rank)) top = { rank: told[0], turn: t.turn, title: told[1], text: told[2] };
  }
  if (!top) return { turn: -1, title: 'Nothing happened', text: 'At great length.' };
  // Won from far behind: nothing else in a match is as good a story.
  const behind = s.winner < 0 ? 0 : Math.max(...s.log.map((t) => (s.winner ? t.lead : -t.lead)));
  if (behind >= 75 && top.rank < 160) {
    const own = s.log.filter((t) => t.side === s.winner && t.veg).map((t) => ({ t, told: story(s, t) })).sort((x, y) => y.told[0] - x.told[0])[0];
    return { turn: own.t.turn, title: 'Back from the compost heap', text: `${Math.round(behind)} behind, and still they won. The throw that will be talked about was ${nameOf(s, own.t.who)}’s ${VEG[own.t.veg].name.toLowerCase()}.` };
  }
  return top;
}

/** The front page's three small facts. */
export function facts(s, side) {
  const own = s.log.filter((t) => t.side === side && t.veg);
  const hits = own.filter((t) => t.dealt > 0).length;
  const most = own.reduce((a, t) => Math.max(a, t.dealt), 0);
  return [
    [SIDES[side].name, ''],
    ['Throws that hurt', `${hits} of ${own.length}`],
    ['Best throw', String(most)],
    ['Pots left', String(s.pots.filter((p) => p.side === side && !p.out).length)],
  ];
}
