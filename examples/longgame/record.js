// A finished game as its record holds it, and what the engine found in it, put in words. No page: the tests run it as it is.
import { explain } from './explain.js';
import { level } from './levels.js';
import { openingOf } from './openings.js';
import { chance } from './people.js';
import { after, Game, other, san, unsan, write } from './rules.js';

/** How much of the chance to win a move must give away to be worth telling, from 0 to 1. */
const WORTH_TELLING = 0.08;

/** A finished game as its record holds it. */
export function finishedGame({ game, end, mode, side, level: who, hints, backs, key, friend }) {
  const data = {
    mode,
    moves: game.written.join(' '),
    winner: end.winner === 'w' ? 'white' : end.winner === 'b' ? 'black' : 'nobody',
    ended_by: end.how,
    key,
  };
  const opening = openingOf(game.moves);
  if (opening) data.opening = opening;
  if (side) {
    data.played = side === 'w' ? 'white' : 'black';
    data.result = !end.winner ? 'draw' : end.winner === side ? 'won' : 'lost';
  }
  if (who) Object.assign(data, { against: level(who).name, strength: level(who).strength, hints, taken_back: backs });
  if (friend) Object.assign(data, { friend, match: key });
  return data;
}

/** The moves of a record's text, as rules.js writes them. */
export function movesOf({ moves }) {
  const game = new Game();
  for (const word of moves.split(' ')) {
    const move = unsan(game.now, word);
    if (!move || !game.add(move)) break;
  }
  return game;
}

/** Whether a record holds the engine's reading of its game: chances for every position. An agent may write a game without. */
export const isReviewed = (data) => Boolean(data.reviewed) && data.chances?.length === movesOf(data).moves.length + 1;
/** What a reading adds to a record. Mistakes told there already stay. */
export const reviewed = (data, found) => ({ ...found, ...(data.mistakes?.length && { mistakes: data.mistakes }), reviewed: true });

/** The mistakes of a record that can be shown on its game, with what an agent may have left out of them. */
export function mistakesOf(data, game) {
  const at = (ply, side) => {
    const white = data.chances?.[ply] ?? 50;
    return side === 'white' ? white : 100 - white;
  };
  return (data.mistakes ?? [])
    .filter(({ ply }) => ply <= game.moves.length)
    .map((m) => ({ answer: '', chance_before: at(m.ply - 1, m.side), chance_after: at(m.ply, m.side), ...m }));
}

const sans = (position, line) => {
  const out = [];
  let at = position;
  for (const m of line) {
    out.push(san(at, m));
    at = after(at, m);
  }
  return out;
};
export const percent = (x) => Math.round(100 * x);

/** What the engine's reading of a game says, as the record keeps it. `sides` are the ones to tell: one, or both. */
export function told(game, { looks, costs, scores }, sides, names) {
  // In a game already lost a queen given away costs little, and a player still wants to hear of it: so the pieces count too.
  const fell = costs.map((_, i) => Math.min(1500, looks[i].score + looks[i + 1].score));
  const mistakes = costs
    .map((cost, i) => ({ cost, i }))
    .filter(({ cost, i }) => (cost >= WORTH_TELLING || (cost >= 0.02 && fell[i] >= 450)) && sides.includes(game.positions[i].turn))
    .sort((a, b) => b.cost + fell[b.i] / 8000 - a.cost - fell[a.i] / 8000)
    .slice(0, 3)
    .sort((a, b) => a.i - b.i)
    .map(({ cost, i }) => {
      const position = game.positions[i];
      const them = other(position.turn);
      const now = -looks[i + 1].score;
      const story = explain({ position, played: game.moves[i], answers: looks[i + 1].line, best: looks[i].move, line: looks[i].line, before: looks[i].score, now, them: names[them] });
      return {
        ply: i + 1,
        side: position.turn === 'w' ? 'white' : 'black',
        position: write(position),
        move: san(position, game.moves[i]),
        better: san(position, looks[i].move),
        answer: sans(game.positions[i + 1], looks[i + 1].line.slice(0, 6)).join(' '),
        better_line: sans(position, looks[i].line.slice(0, 6)).join(' '),
        chance_before: percent(chance(looks[i].score)),
        chance_after: percent(chance(looks[i].score) - cost),
        title: story.title,
        what: story.what,
        instead: story.better,
      };
    });
  return { mistakes, chances: scores.map((s) => percent(chance(s))) };
}

/** The game as other chess programs read it. */
export function written({ moves, white, black, result = '*', when }) {
  const lines = [['Event', 'Long Game'], ['Date', when ? new Date(when).toISOString().slice(0, 10).replaceAll('-', '.') : '????.??.??'], ['White', white], ['Black', black], ['Result', result]];
  const body = moves.map((m, i) => (i % 2 ? m : `${i / 2 + 1}. ${m}`)).join(' ');
  return `${lines.map(([k, v]) => `[${k} "${String(v).replace(/["\\]/g, '')}"]`).join('\n')}\n\n${body} ${result}\n`;
}
