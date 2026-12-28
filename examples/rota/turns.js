// Whose turn it is. Nothing stores it: it is worked out from who has done the chore, so two phones with the same records
// always name the same person.
//
// The rule, as a person can read it: "Every time a chore is done, it is shared out equally among those who take turns in it
// and are not away. Doing it counts as one whole time. Whoever is furthest behind their share goes next; when some are
// level, it is the one who did it longest ago, and before anybody has done it, the order you set."
//
// So with everybody home it simply goes round. Passing gives nothing, which makes you the next one again. Doing somebody
// else's turn is a turn done. The days you are away nothing is shared out to you. Somebody new begins level with the others.

/** A time done, in parts that share out evenly among any number of people up to twelve. */
export const WHOLE = 27_720;

/** Nobody has done anything: `level` is how far ahead of their share each is, `last` when each did it, `did` how often. */
export const start = () => ({ n: 0, level: new Map(), last: new Map(), did: new Map() });
const copy = (s) => ({ n: s.n, level: new Map(s.level), last: new Map(s.last), did: new Map(s.did) });

/** Somebody the turns have not met begins level with the middle of the others, and after them. */
function join(state, people) {
  const known = people.filter((p) => state.level.has(p));
  const middle = known.length ? Math.round(known.reduce((sum, p) => sum + state.level.get(p), 0) / known.length) : 0;
  for (const p of people) {
    if (state.level.has(p)) continue;
    state.level.set(p, middle);
    state.last.set(p, state.n - 0.5); // later than anybody who has done it
    state.did.set(p, 0);
  }
}

/** The turns after `by` did it once, `among` being those who shared it. Done by somebody outside them, nothing moves. */
export function play(before, by, among) {
  const state = copy(before);
  join(state, among);
  if (!among.includes(by)) return state;
  for (const p of among) state.level.set(p, state.level.get(p) - WHOLE / among.length);
  state.level.set(by, state.level.get(by) + WHOLE);
  state.did.set(by, state.did.get(by) + 1);
  state.last.set(by, state.n++);
  return state;
}

/**
 * Who goes next among `order`, the ids of those who take turns: `{person, why, ...}`. `away(id)` says who is not there, and
 * `stands` is how they stand among those who can, whatever else made it theirs, and `passes` are the passes on this turn, `{person, to}` in the order they were made. `person` is null when nobody is there.
 */
export function pick(before, order, { away = () => false, passes = [], home = () => true } = {}) {
  const state = copy(before);
  join(state, order);
  const gone = order.filter(away);
  const here = order.filter((p) => !gone.includes(p));
  const passed = new Set();
  let to = null;
  for (const pass of passes) {
    passed.add(pass.person);
    if (to === pass.person) to = null;
    if (pass.to && home(pass.to)) {
      to = pass.to;
      passed.delete(to);
    }
  }
  const facts = { gone, passed: here.filter((p) => passed.has(p)), state };
  if (to) return { person: to, why: 'given', from: passes.findLast((p) => p.to === to).person, ...facts };
  if (!here.length) return { person: null, why: order.length ? 'away' : 'nobody', ...facts };
  const willing = here.filter((p) => !passed.has(p));
  const open = willing.length ? willing : here;
  // Whoever did it just now comes after somebody new as well, so nobody level with the others is asked twice in a row.
  const since = (p) => (state.n && state.last.get(p) === state.n - 1 ? state.n : state.last.get(p));
  const [person, ...rest] = open.toSorted((a, b) => state.level.get(a) - state.level.get(b) || since(a) - since(b) || order.indexOf(a) - order.indexOf(b));
  const level = rest.filter((p) => state.level.get(p) === state.level.get(person));
  const stands = !state.n ? 'first' : !level.length ? 'behind' : level.length === rest.length ? 'level' : 'tied';
  let why = stands;
  if (order.length === 1) why = 'only';
  else if (!willing.length) why = 'round';
  else if (open.length === 1) why = 'left';
  return { person, why, stands, tied: level, ...facts };
}

/** How far ahead of (or behind, below 0) their share somebody is, in turns. */
export const ahead = (state, person) => (state.level.get(person) ?? 0) / WHOLE;
