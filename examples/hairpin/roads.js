// The nine roads, each with one thing to teach, and the road of the day, made from its date.
import { bendsOf, closest, layRoad } from './road.js';
import { chance, hash } from './exact.js';
import { NERVES, drive, medalsOf } from './driver.js';

/**
 * `id` is what a run is kept under, so it never changes; `lesson` is the line under the name, and `keys` the same for who drives
 * with keys, where it differs; `tips` are said on the way: a metre, the words for a thumb, and those for keys where they differ, at
 * a metre of the road, until the road has been finished; `sky` names the colours in paint.js.
 */
export const ROADS = [
  {
    id: 'primo', name: 'Primo', sky: 'lemon',
    lesson: 'Slide your thumb to steer. The gas looks after itself.',
    keys: 'Steer with the arrow keys. The gas looks after itself.',
    tips: [
      [14, 'Slide your thumb left and right to steer', 'Steer with the left and right arrows'],
      [150, 'Small moves. The car follows your thumb', 'Tap for a little, hold for more'],
      [330, 'Too fast for a bend? Pull your thumb down to brake', 'Too fast for a bend? Hold the down arrow to brake'],
    ],
    road: 'rails w6.5 g-2 s70 r60:55 s40 l55:70 g-4 s50 r45:80 s30 l42:95 g-2 s60 r38:75 s50 l60:50 s60',
  },
  {
    id: 'frena', name: 'Frena', sky: 'lemon',
    lesson: 'Pull your thumb down to brake, before the bend and not in it.',
    keys: 'Hold the down arrow to brake, before the bend and not in it.',
    tips: [
      [40, 'Hairpin ahead: pull down to brake', 'Hairpin ahead: hold the down arrow to brake'],
      [130, 'Off the brake, and turn'],
      [250, 'Brake again'],
      [436, 'Pulled half way down, it only lifts off the gas: enough here', 'Shift only lifts off the gas: enough here'],
    ],
    road: 'rails w5.5 g-5 s105 l14:178 s90 r14:178 g-7 s120 l15:150 s30 r40:60 s70 r13:160 g-4 s110 l30:80 s60',
  },
  {
    id: 'traverso', name: 'Traverso', sky: 'lemon',
    lesson: 'Turn in and brake at once: the tail comes round. Hold it there.',
    tips: [
      [30, 'Turn in and pull down at once: the tail slides', 'Turn in and hold the down arrow at once: the tail slides'],
      [120, 'Now steer the slide with your thumb', 'Now steer the slide with the arrows'],
      [240, 'Let go of the brake and it pulls you out'],
    ],
    road: 'rails w6 g-7 s55 r15:175 s62 l15:175 s62 r14:178 s66 l14:170 s60 r26:80 s30 r28:75 s50 l18:150 s80',
  },
  {
    id: 'polvere', name: 'Polvere', sky: 'ember',
    lesson: 'Dirt lets go early. Steer sooner, and let it drift.',
    tips: [[30, 'Dirt: turn in early and let it drift']],
    road: 'dirt openr w5.5 g3 s80 l45:70 s30 r32:110 g-3 s60 openl l26:95 s25 r26:95 s90 rails r15:170 g-6 s75 l18:160 open s50 r50:60 s70',
  },
  {
    id: 'salto', name: 'Salto', sky: 'ember',
    lesson: 'In the air nothing steers. Straighten up before the crest.',
    tips: [[50, 'A crest: be straight when you leave the ground']],
    road: 'dirt rails w6 g-2 s80 j2:36 s110 r40:75 s50 j1.8:34 s100 l35:90 g-6 s50 j2.3:38 s120 r16:160 g2 s60 l55:70 s20 j1.8:34 s110 l22:120 g-5 s60 j2.8:42 s130 r45:60 s40',
  },
  {
    id: 'strapiombo', name: 'Strapiombo', sky: 'ember',
    lesson: 'No rail. The drop is real, and the road is narrow.',
    tips: [[30, 'No rail on this side. Keep off the edge']],
    road: 'tar openl w4.6 g-6 s90 r28:100 s35 l45:80 openr s60 l13:165 g-8 s80 openl r13:175 s45 open l60:60 s50 r32:75 openr s60 l20:140 rails s40 r38:70 s60',
  },
  {
    id: 'neve', name: 'Neve', sky: 'ice',
    lesson: 'Snow. Brake twice as early and be gentle with your thumb.',
    keys: 'Snow. Brake twice as early, and tap the arrows more than you hold them.',
    tips: [[30, 'Snow: do everything early, and softly']],
    road: 'snow rails w6.5 g-3 s90 l50:80 s50 r38:100 s50 g-5 r60:40 s40 l16:160 s90 r16:165 s60 l45:70 s40 r40:80 s70',
  },
  {
    id: 'serpente', name: 'Serpente', sky: 'ice',
    lesson: 'Nine hairpins, one after another. Find the beat.',
    tips: [],
    road: 'tar rails w5.2 g-9 s70 r12.5:178 s52 l12.5:178 s52 r12.5:178 s64 l12.5:178 s64 r12.5:178 s48 l12.5:178 s48 r12.5:178 s75 l12.5:178 s60 r14:140 s70',
  },
  {
    id: 'tutto', name: 'Tutto', sky: 'neon',
    lesson: 'Everything at once, from the snow down to the village.',
    tips: [],
    road: 'snow rails w6 g-6 s80 r45:80 s50 l28:120 s90 dirt openl j1.7:36 s110 r30:100 s30 l24:110 g-8 s70 r15:170 tar rails w5.2 s90 l13:178 s70 openr r13:150 s40 l36:90 s30 r30:80 rails g-5 s60 j2:38 s130 l18:150 s60 r50:60 s60',
  },
];

/** What the days are called: a first word and a second, both drawn from the date. */
const HIGH = ['Passo', 'Colle', 'Cima', 'Valle', 'Bocca', 'Sella', 'Croce', 'Punta'];
const LOW = ['del Lupo', 'della Luna', 'del Vento', 'dei Corvi', 'dell’Orso', 'della Volpe', 'del Tuono', 'delle Stelle', 'del Falco', 'delle Capre', 'del Sale', 'della Neve'];
const SKIES = { tar: ['lemon', 'neon', 'ember'], dirt: ['ember', 'lemon'], snow: ['ice', 'neon'] };

/** Writes a road by chance: bends that answer one another, with a hairpin or two and sometimes a crest or a drop. */
function writeRoad(next) {
  const pick = (list) => list[Math.floor(next() * list.length)];
  const whole = (from, to) => Math.round(from + next() * (to - from));
  const first = pick(['tar', 'tar', 'dirt', 'dirt', 'snow']);
  const other = first === 'tar' ? 'dirt' : 'tar';
  const parts = [first, 'rails', `w${pick([5, 5.5, 6])}`, `g${-whole(2, 6)}`, `s${whole(60, 95)}`];
  const bends = whole(8, 11);
  const change = next() < 0.55 ? whole(3, bends - 3) : -1;
  let side = next() < 0.5 ? 'l' : 'r';
  let dry = 0; // bends since the last hairpin
  for (let i = 0; i < bends; i++) {
    if (i === change) parts.push(other, `g${-whole(3, 8)}`);
    const drop = next();
    parts.push(drop < 0.18 ? 'openl' : drop < 0.36 ? 'openr' : 'rails');
    dry++;
    if (dry > 2 && next() < 0.6) {
      parts.push(`${side}${pick([13, 14, 15, 16])}:${whole(150, 178)}`);
      dry = 0;
    } else parts.push(`${side}${whole(24, 58)}:${whole(45, 115)}`);
    if (next() < 0.16) parts.push('s25', `j${pick([1.6, 2])}:36`, `s${whole(90, 110)}`);
    else parts.push(`s${pick([28, 40, 55, 70, 95])}`);
    if (next() < 0.86) side = side === 'l' ? 'r' : 'l';
  }
  return { first, text: parts.join(' ') };
}

/**
 * The road of a day, the same on every phone. A road goes out only when it is proven: no part of it comes near another, it
 * holds enough bends to be worth a day, and two drivers, one calm and one in earnest, reach its end without a rail or a fall.
 * Its medals are then driven on it, as medalsOf says.
 */
export function roadOfTheDay(date) {
  const words = chance(hash(`tornanti ${date}`));
  const name = `${HIGH[Math.floor(words() * HIGH.length)]} ${LOW[Math.floor(words() * LOW.length)]}`;
  for (let tries = 0; tries < 400; tries++) {
    const next = chance(hash(`${date} ${tries}`));
    const { first, text } = writeRoad(next);
    const road = layRoad(text);
    if (road.finish < 620 || road.finish > 1150 || closest(road) < 9) continue;
    if (bendsOf(road).length < 7) continue;
    const clean = Object.values(NERVES).every((nerve) => {
      const done = drive(road, nerve, 90);
      return done && !done.run.falls && !done.run.hits;
    });
    if (!clean) continue;
    const medals = medalsOf(road, { many: 12, lessons: 14, experts: 1, seed: hash(date) });
    if (!medals) continue;
    const skies = SKIES[first];
    return { id: `day-${date}`, date, name, sky: skies[Math.floor(words() * skies.length)], lesson: 'A new road every day, the same for everyone.', tips: [], road: text, laid: road, medals, tries };
  }
  throw new Error(`no road for ${date}`);
}
