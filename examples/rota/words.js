// What the app says about the turns, in sentences: whose it is and why, when it comes, how a chore comes round.
import { between, weekday } from './days.js';
import { ahead } from './turns.js';

export const count = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const lists = new Intl.ListFormat('en-GB', { type: 'conjunction' });
export const listed = (names) => lists.format(names);
/** "Ana’s", and "James’" stays "James’s": one rule reads well enough for every name. */
export const whose = (name) => `${name}’s`;

const formats = new Map();
/** A day in words. It is read as noon in no zone at all, so it is the same day wherever the phone is. */
export function dayWords(day, options) {
  const key = JSON.stringify(options);
  if (!formats.has(key)) formats.set(key, new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options }));
  const at = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(at.getTime()) ? day : formats.get(key).format(at);
}
export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** A day as people say it: "today", "tomorrow", "Friday", "on Monday" for one gone by, "Fri 8 Jan", with the year when it is not this one. */
export function dayName(day, today) {
  const n = between(today, day);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  if (n > 1 && n < 7) return WEEKDAYS[weekday(day)];
  if (n < 0 && n > -7) return `on ${WEEKDAYS[weekday(day)]}`;
  return dayWords(day, { weekday: 'short', day: 'numeric', month: 'short', ...(day.slice(0, 4) !== today.slice(0, 4) && { year: 'numeric' }) });
}
/** The same after "since" or "from": "since Monday". */
export const sinceName = (day, today) => dayName(day, today).replace(/^on /, '');
export const capital = (text) => text.charAt(0).toLocaleUpperCase() + text.slice(1);

/** When a chore is due: "Today", "Since yesterday", "In 3 days". */
export function dueWords(chore, today) {
  if (chore.over) return 'Done, and it does not come again';
  if (chore.stopped) return 'Stopped';
  if (chore.due === null) return 'When needed';
  if (chore.late === 1) return 'Late since yesterday';
  if (chore.late) return `${count(chore.late, 'day', 'days')} late`;
  return capital(dayName(chore.since > today ? chore.since : chore.due, today));
}

const nth = (n) => `${n}${n % 100 > 10 && n % 100 < 14 ? 'th' : (['th', 'st', 'nd', 'rd'][n % 10] ?? 'th')}`;
/** How a chore comes round: "Every Monday and Thursday", "Every 2 weeks on Saturday", "7 days after it was last done". */
export function repeatWords(rule, start) {
  const { how, n } = rule;
  if (how === 'needed') return 'When needed';
  if (how === 'once') return `Once, on ${dayWords(start, { weekday: 'long', day: 'numeric', month: 'long' })}`;
  if (how === 'after') return `${count(n, 'day', 'days')} after it was last done`;
  if (how === 'days') return n === 1 ? 'Every day' : n === 2 ? 'Every other day' : `Every ${n} days`;
  if (how === 'months') return `${n === 1 ? 'Every month' : `Every ${n} months`} on the ${nth(rule.date)}${rule.date > 28 ? ', or the last day' : ''}`;
  if (rule.days.length === 7) return n === 1 ? 'Every day' : `Every day, every ${n} weeks`;
  const days = listed([...rule.days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map((d) => WEEKDAYS[d]));
  return n === 1 ? `Every ${days}` : `Every ${n} weeks on ${days}`;
}

const one = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 1 });
/** How somebody stands, in whole turns, as nobody does a part of one: "about 2 turns behind". The bar beside it is exact. */
export function standing(state, id) {
  const n = ahead(state, id);
  if (one.format(Math.abs(n)) === '0') return 'has done an equal share';
  const way = n > 0 ? 'ahead' : 'behind';
  return Math.abs(n) < 0.75 ? `a little ${way}` : `about ${count(Math.round(Math.abs(n)), 'turn', 'turns')} ${way}`;
}

/** Why it is somebody's turn, in a sentence or two that anyone can check against what was done. */
export function why(home, chore, turn = chore.turn) {
  const name = (id) => home.person.get(id)?.name ?? 'somebody';
  const names = (ids) => listed(ids.map(name));
  const { person, state } = turn;
  const me = name(person);
  if (turn.why === 'nobody') return 'Nobody takes turns in this. Choose who does.';
  if (turn.why === 'away') return chore.turns.length === 1 ? `This is always ${whose(names(chore.turns))}, and ${names(chore.turns)} is away.` : `Everybody who takes turns in this is away: ${names(turn.gone)}.`;
  const out = [];
  if (turn.gone.length) out.push(`${names(turn.gone)} ${turn.gone.length === 1 ? 'is' : 'are'} away`);
  if (turn.passed.length && turn.why !== 'round') out.push(`${names(turn.passed)} passed`);
  const but = out.length ? `${listed(out)}. ` : '';
  const last = chore.dones.findLast((d) => d.counts && d.by === person && d.at >= chore.from);
  const when = last ? ` (${dayName(last.day, home.today)})` : '';
  const did = state.did.get(person) ?? 0;
  switch (turn.why) {
    case 'given':
      return `${name(turn.from)} passed this one to ${me}.`;
    case 'only':
      return `This is always ${whose(me)}.`;
    case 'round':
      return `Everybody passed, so it is back to ${me}, ${turn.stands === 'first' ? 'the first in the order' : turn.stands === 'behind' ? 'who is furthest behind' : last ? `who did it longest ago${when}` : 'who is next in the order'}.`;
    case 'left':
      return `${but}That leaves ${me}.`;
    case 'first':
      return `${but}Nobody has done it yet, so it begins with ${me}, the first in the order.`;
    case 'level':
      return `${but}Everybody${but ? ' else' : ''} has done an equal share, and ${me} ${last ? `did it longest ago${when}` : 'is next in the order'}.`;
    case 'tied':
      return `${but}${names([person, ...turn.tied])} are equally far behind, and ${me} ${last ? `did it longest ago${when}` : 'is next in the order'}.`;
    default:
      return `${but}${me} has ${['not done it yet', 'done it once', 'done it twice'][did] ?? `done it ${did} times`}, and nobody else ${but ? 'who can ' : ''}is as far behind an equal share.`;
  }
}

/** The rule itself, for whoever asks. */
export const RULE =
  'Every time a chore is done, it is shared out equally among those who take turns in it and are not away. Doing it counts as one whole time. Whoever is furthest behind their share goes next. When some are level, it is the one who did it longest ago, and before anybody has done it, the order you set.';
export const RULE_MORE = [
  ['Pass', 'Somebody else takes it, and because passing gives you nothing, you are the next one again.'],
  ['Do another’s turn', 'It counts as yours, so you are asked later.'],
  ['Away', 'Nothing is shared out to you, so you owe nothing when you are back.'],
  ['New here', 'You begin level with the others.'],
];

/** What a record that makes no sense is called, what is wrong with it, and what happens to it meanwhile: `[title, text]`. */
export function oddWords(home, o) {
  const d = o.record.data;
  const chore = home.chores.get(d.chore)?.name;
  const name = home.person.get(home.who(d.person ?? d.by))?.name;
  const title = {
    home: 'The home',
    person: home.person.get(o.id)?.name ?? 'A person',
    away: name ? `${whose(name)} time away` : 'Time away',
    chore: home.chores.get(o.id)?.name ?? 'A chore',
    done: chore ? `${chore}, done` : 'A chore done',
    skip: chore ? `${chore}, passed` : 'A pass',
    goal: `The goal “${d.name ?? ''}”`,
  }[o.kind];
  const text = {
    zone: `“${d.zone}” is no time zone, so days are counted by this phone’s.`,
    left: `The day they left, “${d.left}”, is no day. They count as living here.`,
    namesake: 'Two people have this name.',
    account: `Two people are the same account: ${o.other?.name} counts.`,
    alike: `${o.other?.name} has the same piece. Choose another, so you can be told apart.`,
    stranger: 'It names somebody who is not in the list, so it counts for nobody.',
    dates: `Its days make no sense (${[d.from, d.to ?? d.given].filter(Boolean).join(' to ')}), so it is left out.`,
    start: `The day it begins, “${d.start}”, is no day. The day it was added is used.`,
    repeat: 'How it comes round makes no sense, so it counts as “when needed”.',
    turns: 'Somebody in its turns is not in the list. The others take turns.',
    stopped: `The day it was stopped, “${d.stopped}”, is no day. It counts as stopped.`,
    day: `“${d.day}” is no day, so it does not count.`,
    future: `It is dated ${dayWords(String(d.day), { day: 'numeric', month: 'long', year: 'numeric' })}, which is still to come, so it does not count yet.`,
    chore: 'The chore it is about is gone. Its points still count.',
  }[o.what];
  return [title, o.kind === 'skip' && o.what === 'chore' ? 'The chore it is about is gone.' : text];
}

/** When it comes next, once it is done: for the message after a tap. */
export function nextWords(home, chore) {
  if (!chore.live) return '';
  const { person } = chore.turn;
  const name = home.person.get(person)?.name;
  if (chore.due === null) return name ? `Next time it is ${whose(name)} turn.` : '';
  const on = chore.due <= home.today ? 'today' : dayName(chore.due, home.today);
  return name ? `Next: ${name}, ${on}.` : `Next: ${on}.`;
}
