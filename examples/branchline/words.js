// What the game says, in one place.
import { PLACES } from './glyphs.js';
import { FAIR, HARBOUR } from './land.js';
import { LINES, SEASON } from './rules.js';

const plural = new Intl.PluralRules('en');
export const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en')} ${plural.select(n) === 'one' ? one : many}`;
export const lineName = (i) => `${LINES[i]} line`;

/** Why a town is, or was, too full, with the thing to do about it. */
export function because(r) {
  const line = r.line >= 0 ? `the ${lineName(r.line)}` : 'its line';
  switch (r.why) {
    case 'unjoined':
      return 'No line went there.';
    case 'notrain':
      return `There was no train on ${line}.`;
    case 'noway':
      return `${count(r.asked, 'person', 'people')} asked for ${PLACES[r.kind]}, and no line led to one.`;
    case 'tree':
      return `A tree lay across ${line}.`;
    case 'flood':
      return `Floods slowed ${line}. Higher ground or a bridge stays dry.`;
    case 'leaves':
      return `Wet leaves slowed ${line} in the woods.`;
    case 'snow':
      return `Snow slowed ${line} on the uplands. A way round or a tunnel stays clear.`;
    case 'oneline':
      return `${count(r.asked, 'person', 'people')} for ${PLACES[r.kind]} had only ${line}. A second line or more carriages would have helped.`;
    default:
      return `Trains came full, with ${r.asked} waiting for ${PLACES[r.kind]}. More carriages or a shorter way would have helped.`;
  }
}
/** The same, while there is still time. */
export function help(r) {
  const line = r.line >= 0 ? `the ${lineName(r.line)}` : 'its line';
  switch (r.why) {
    case 'unjoined':
      return 'bring it a line.';
    case 'notrain':
      return `${line} has no train.`;
    case 'noway':
      return `no way to ${PLACES[r.kind]}.`;
    case 'tree':
      return 'clear the tree on its line.';
    case 'oneline':
      return 'it needs a second line, or more carriages.';
    case 'busy':
      return `more seats to ${PLACES[r.kind]}, please.`;
    default:
      return `${{ flood: 'the flood slows', leaves: 'leaves slow', snow: 'snow slows' }[r.why]} ${line}.`;
  }
}

const SEASON_TEXT = [
  'Rivers rise over the pale ground beside them. Track there is slow until summer.',
  'Everybody wants to go to the harbour, so expect crowds there and back.',
  'Wet leaves slow trains in the woods, and a storm can bring a tree down. Tap it to clear it.',
  'Snow slows trains on the uplands. Go round, or go under.',
];
/** The same seasons when they are hard, from the third year on. */
const HARD_TEXT = [
  'High floods: track on the pale ground beside the water all but stops. Build above it, or take trains off.',
  'A great summer: everybody wants the harbour and the fair at once.',
  'A stormy autumn: leaves in the woods, and trees come down two at a time.',
  'A hard winter: the uplands are buried, and the plain is slower too. Only bridges and tunnels run free.',
];
const CALM_SUMMER = 'Dry ground, clear track and long days: a good time to build.';
const GUARDED = ['Your high banks keep the water off the track.', '', 'Your brushes keep the leaves off the track.', 'Your ploughs keep the uplands open.'];

/** What the season on the clock means here and now: only what is in the country, and no danger that has been paid to remove. */
export function seasonText({ state, kindOf }) {
  const season = Math.floor(state.t / SEASON) % 4;
  const guard = ['banks', null, 'broom', 'plough'][season];
  if (guard) return state.owned[guard] ? GUARDED[season] : (state.hard ? HARD_TEXT : SEASON_TEXT)[season];
  const [harbour, fair] = [HARBOUR, FAIR].map((kind) => state.towns.some((_, i) => kindOf(i) === kind));
  if (state.hard && fair) return harbour ? HARD_TEXT[1] : 'A great summer: everybody wants to go to the fair, so expect crowds there and back.';
  return harbour ? SEASON_TEXT[1] : CALM_SUMMER;
}

const NOTE = { arch: 'an arch', cars: 'two carriages' };
export function wishText(game) {
  const { wish } = game.state;
  if (wish.pair) return `${wish.pair.map((t) => game.place(t).name).join(' and ')} ask for one line that serves both. It brings ${NOTE[wish.gift]}.`;
  return `This season’s aim: ${wish.want} people to ${PLACES[wish.kind]}, for ${NOTE[wish.gift]}. ${wish.got} so far.`;
}
