// The home as its records tell it: who lives in it, which chores are due and whose turn each is, what is to come and who
// did how much. Everything here is worked out from the records and the time, and nothing is kept, so every phone with the
// same records shows the same. One record that makes no sense is left out and named in `odd`; it never stops the rest.
import { addDays, between, dayIn, fixed, hourIn, isDay, isZone, lastSlot, monthOf, nextSlot, repeatOf, weekOf } from './days.js';
import { pick, play, start as fresh } from './turns.js';

const MINUTE = 60_000;
/** Done twice within this time is one time done, seen by two people, unless they say otherwise. */
export const SAME = 20 * MINUTE;
/** Until this hour the evening before is not over: a daily chore done at half past midnight was yesterday's. */
const NIGHT = 4;

const byAge = (a, b) => a.created - b.created || (a.id < b.id ? -1 : 1);
const time = (iso) => (typeof iso === 'string' && Number.isFinite(Date.parse(iso)) ? Date.parse(iso) : null);
const list = (x) => (Array.isArray(x) ? x : []);
const same = (name) => name.trim().toLocaleLowerCase();

/** Everything the screens show, from the records there are (each `{id, kind, data, created}`) and the time now. */
export function homeOf(records, now, here = Intl.DateTimeFormat().resolvedOptions().timeZone) {
  const odd = [];
  const wrong = (record, what, more) => odd.push({ id: record.id, kind: record.kind, record, what, ...more });
  const kinds = { home: [], person: [], away: [], chore: [], done: [], skip: [], goal: [] };
  for (const r of records) if (!r.deleted && r.data && kinds[r.kind]) kinds[r.kind].push(r);
  for (const k of Object.values(kinds)) k.sort(byAge);

  const [settings] = kinds.home; // two phones set up at once make two: the older one stands
  const zone = isZone(settings?.data.zone) ? settings.data.zone : here;
  if (settings && zone !== settings.data.zone) wrong(settings, 'zone');
  const first = settings?.data.week_start ?? 1;
  const today = dayIn(zone, now);
  const night = hourIn(zone, now) < NIGHT;

  // ---- people ----
  const everyone = new Map(kinds.person.map((r) => [r.id, r]));
  /** Who an id stands for: somebody entered twice is one person. Null for an id nobody has. */
  const who = (id) => {
    for (let i = 0; i < 5; i++) {
      const next = everyone.get(id)?.data.same_as;
      if (!next || next === id || !everyone.has(next)) break;
      id = next;
    }
    return everyone.has(id) ? id : null;
  };
  const people = kinds.person
    .filter((r) => who(r.id) === r.id)
    .map((r) => {
      const { name, colour, shape, account, left } = r.data;
      if (left !== undefined && !isDay(left)) wrong(r, 'left');
      return { id: r.id, record: r, name: String(name ?? '').trim() || 'No name', colour, shape, account: account ?? null, left: isDay(left) ? left : null };
    });
  const person = new Map(people.map((p) => [p.id, p]));
  const lives = (id, day) => person.has(id) && !(person.get(id).left <= day && person.get(id).left);
  const living = people.filter((p) => lives(p.id, today));
  for (const [i, p] of living.entries()) {
    const twin = living.slice(0, i).find((o) => same(o.name) === same(p.name));
    if (twin) wrong(p.record, 'namesake', { other: twin });
    const linked = p.account && living.slice(0, i).find((o) => o.account === p.account);
    if (linked && !twin) wrong(p.record, 'account', { other: linked });
    const alike = living.slice(0, i).find((o) => o.colour === p.colour && o.shape === p.shape);
    if (alike && !twin) wrong(p.record, 'alike', { other: alike });
  }

  // ---- away ----
  const aways = [];
  for (const r of kinds.away) {
    const { from, to, person: id } = r.data;
    if (!who(id)) wrong(r, 'stranger');
    else if (!isDay(from) || (to !== undefined && !isDay(to)) || to < from) wrong(r, 'dates');
    else aways.push({ id: r.id, record: r, person: who(id), from, to: to ?? null });
  }
  /** The time away somebody is in on a day, or undefined. */
  const awayOn = (id, day) => aways.find((a) => a.person === id && a.from <= day && (!a.to || day <= a.to));
  const absent = (day) => (id) => !lives(id, day) || !!awayOn(id, day);

  // ---- chores, and what was done ----
  const ids = (turns) => [...new Set(list(turns).map(who).filter(Boolean))];
  const chores = new Map();
  for (const r of kinds.chore) {
    const { name, picture, points, turns, start, note, stopped, fresh: from } = r.data;
    const begins = isDay(start) ? start : dayIn(zone, r.created);
    if (begins !== start) wrong(r, 'start');
    let rule = repeatOf(r.data.repeat, begins);
    if (!rule) {
      wrong(r, 'repeat');
      rule = { how: 'needed' };
    }
    const members = ids(turns);
    if (members.length < new Set(list(turns)).size && list(turns).some((id) => !who(id))) wrong(r, 'turns');
    if (stopped !== undefined && !isDay(stopped)) wrong(r, 'stopped');
    chores.set(r.id, {
      id: r.id,
      record: r,
      name: String(name ?? '').trim() || 'A chore with no name',
      picture,
      points: Number.isInteger(points) ? Math.min(5, Math.max(1, points)) : 1,
      turns: members.filter((id) => lives(id, today)),
      rule,
      start: begins,
      note: note ?? '',
      stopped: stopped !== undefined && (!isDay(stopped) || stopped <= today),
      from: time(from) ?? -Infinity,
      dones: [],
      skips: [],
    });
  }

  const dones = [];
  for (const r of kinds.done) {
    const { chore: id, day, by, at, due, nth, points, again } = r.data;
    const chore = chores.get(id);
    const entry = {
      id: r.id,
      record: r,
      chore: chore ?? null,
      by: who(by),
      day,
      at: time(at) ?? time(`${day}T12:00:00Z`),
      timed: time(at) !== null,
      due: isDay(due) ? due : null,
      nth: Number.isInteger(nth) && nth > 0 ? nth : 0,
      again: again === true,
      points: Number.isInteger(points) && points >= 0 ? points : (chore?.points ?? 1),
      counts: true,
    };
    if (!isDay(day)) wrong(r, 'day');
    else if (day > addDays(today, 1)) wrong(r, 'future');
    else {
      if (!entry.by) wrong(r, 'stranger');
      if (!chore) wrong(r, 'chore');
      dones.push(entry);
    }
  }
  dones.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
  for (const d of dones) d.chore?.dones.push(d);
  for (const r of kinds.skip) {
    const chore = chores.get(r.data.chore);
    if (!chore || !who(r.data.person)) wrong(r, chore ? 'stranger' : 'chore');
    else chore.skips.push({ id: r.id, record: r, person: who(r.data.person), to: who(r.data.to), due: isDay(r.data.due) ? r.data.due : null, at: time(r.data.at) ?? r.created });
  }
  for (const chore of chores.values()) {
    chore.skips.sort((a, b) => a.at - b.at || (a.id < b.id ? -1 : 1));
    settle(chore, { today, night, absent, ids });
  }

  const goals = [];
  for (const r of kinds.goal) {
    const { name, points, person: id, from, given } = r.data;
    if (!isDay(from) || (given !== undefined && !isDay(given))) wrong(r, 'dates');
    else if (id !== undefined && !who(id)) wrong(r, 'stranger');
    else {
      const got = sum(dones, (d) => d.day >= from && (!given || d.day <= given) && (id === undefined || d.by === who(id)));
      goals.push({ id: r.id, record: r, name: String(name ?? '').trim() || 'A goal with no name', points: Math.max(1, points || 1), person: id === undefined ? null : who(id), from, given: given ?? null, got });
    }
  }

  const home = { records, now, settings, zone, first, today, night, people, living, person, who, aways, awayOn, absent, lives, chores, dones, goals, odd };
  for (const chore of chores.values()) chore.turn = turnOn(home, chore, chore.due);
  return home;
}

const sum = (dones, which) => dones.reduce((n, d) => (d.counts && d.by && which(d) ? n + d.points : n), 0);

/**
 * Which of a chore's times done count. Each is its own but where two people marked the same one: `first` of the one that
 * does not count is the one that does. Only the records decide it, never how the chore comes round, so what has
 * counted goes on counting whatever is changed about the chore.
 *
 * - With the same day due, and as many before it (`nth`), it is the same turn.
 * - With no day due it was done when needed: the same within `SAME`, or on one day where one of them has no time.
 * - `again` says that it was once more.
 *
 * The first tap counts. What was entered afterwards has no time of its own and never outranks a tap.
 */
function count(dones) {
  const turns = new Map(); // what counts, in lists by the day due
  const days = new Map(); // and by the day it was done
  let latest = null; // the last tap that counts
  /** Whether `x`, for the turn of a day, is what `y` says was done on a day: that turn's, or the one it was made up on. */
  const covers = (x, y) => y.day === x.due || (y.day === x.day && x.due < x.day);
  const alike = (d, e) => {
    if (d.due && e.due) return !e.again && d.due === e.due && d.nth === e.nth;
    if (e.again) return !d.due && d.timed && d.at - e.at < SAME;
    if (d.timed && e.timed && !d.due && !e.due) return Math.abs(d.at - e.at) < SAME;
    return d.due ? covers(d, e) : e.due ? covers(e, d) : d.day === e.day;
  };
  for (const d of dones.toSorted((a, b) => b.timed - a.timed || (a.timed ? a.at - b.at : a.record.created - b.record.created) || (a.id < b.id ? -1 : 1))) {
    const near = [...(turns.get(d.due) ?? []), ...(turns.get(d.day) ?? []), ...(days.get(d.day) ?? []), ...(days.get(d.due) ?? []), latest];
    const other = d.again ? null : near.find((e) => e && alike(d, e));
    if (!other) {
      if (d.due) turns.set(d.due, [...(turns.get(d.due) ?? []), d]);
      days.set(d.day, [...(days.get(d.day) ?? []), d]);
      if (d.timed) latest = d;
      continue;
    }
    d.counts = false;
    d.first = other;
    (other.twins ??= []).push(d);
  }
}

/** What a chore's own records come to: what is due, since when, and how the turns stand. */
function settle(chore, { today, night, absent, ids }) {
  const { rule, start } = chore;
  let covered = null; // the last due day that is done
  let last = null;
  let latest = null;
  let state = fresh();
  count(chore.dones);
  for (const d of chore.dones) {
    if (!d.counts) continue;
    // What a phone wrote says which day it was for. What came from elsewhere is taken to be for the last one before it.
    let slot = rule.how === 'needed' || d.again ? null : d.due;
    if (!slot && !d.again) {
      if (fixed(rule)) slot = lastSlot(rule, start, d.day);
      else if (rule.how === 'once' && d.day >= start) slot = start;
    }
    // Done early it was for the next time, and for none after that.
    if (slot && fixed(rule)) {
      const next = nextSlot(rule, start, d.day);
      if (slot > next) slot = next;
    }
    if (slot && !(covered >= slot)) covered = slot;
    last = d;
    if (!(latest >= d.day)) latest = d.day;
    if (d.at < chore.from) continue;
    // Shared among those who took turns then, as the record says, so a change of who does it leaves the past alone. Who
    // was away is asked of the days away, so time away entered afterwards counts as well.
    const then = d.record.data.turns === undefined ? chore.turns : ids(d.record.data.turns);
    const out = absent(d.day);
    d.among = then.filter((id) => id === d.by || !out(id));
    state = play(state, d.by, d.among);
  }

  chore.state = state;
  chore.last = last;
  chore.over = false;
  chore.due = null;
  chore.since = null;
  if (rule.how === 'once') {
    chore.over = covered !== null && covered >= start;
    chore.due = start;
  } else if (rule.how === 'after') chore.due = latest ? addDays(latest, rule.n) : start;
  else if (fixed(rule)) {
    const open = (day) => {
      const slot = lastSlot(rule, start, day);
      return slot && !(covered >= slot) ? slot : null;
    };
    chore.due = (night && open(addDays(today, -1))) || open(today) || nextSlot(rule, start, covered > today ? covered : today);
    // Missed more than once, it is due once, and late since the first.
    chore.since = chore.due <= today ? nextSlot(rule, start, covered ?? '1000-01-01') : chore.due;
  }
  chore.since ??= chore.due;
  chore.covered = covered;
  chore.live = !chore.over && !chore.stopped;
  chore.late = chore.live && chore.since !== null && chore.since < today ? between(chore.since, today) : 0;
  chore.now = chore.live && (chore.due === null || chore.due <= today);
}

/** The passes that are for the turn due on a day. One that names no day is for the turn that was open when it was made. */
const passesFor = (chore, due) =>
  chore.skips.filter((s) => (due && s.due ? s.due === due : due === chore.due && (!s.due || !due) && s.at >= (chore.last?.at ?? -Infinity)));

/** Whose turn the one due on `due` is, as `pick` answers. What is late is done today, by somebody who is there today. */
function turnOn(home, chore, due, { state = chore.state, day = !due || due < home.today ? home.today : due, passes = passesFor(chore, due) } = {}) {
  const away = home.absent(day);
  return { ...pick(state, chore.turns, { away, passes, home: (id) => !away(id) }), day };
}

/**
 * The turns to come as they would be if each were done on its day by whoever's turn it is: `{chore, due, day, late, turn}`,
 * at most `most`, up to the day `until`. A plan, and it changes with what is done.
 */
export function comingUp(home, chore, { until = '9999-12-31', most = 60 } = {}) {
  const out = [];
  if (!chore.live) return out;
  let { state, due, turn } = chore;
  const later = fixed(chore.rule) ? (day) => nextSlot(chore.rule, chore.start, due > day ? due : day) : chore.rule.how === 'after' ? (day) => addDays(day, chore.rule.n) : null;
  while (out.length < most) {
    // What has a day of its own passes with nobody at home. Anything else waits for the first who is back.
    for (let i = 0; !turn.person && !fixed(chore.rule) && chore.turns.length && i < 400; i++) turn = turnOn(home, chore, due, { state, day: addDays(turn.day, 1) });
    const { day } = turn;
    if (day > until) break;
    out.push({ chore, due, day, late: out.length ? 0 : chore.late, turn });
    const gone = home.absent(day);
    if (turn.person) state = play(state, turn.person, chore.turns.filter((id) => id === turn.person || !gone(id)));
    if (chore.rule.how === 'once' || (!turn.person && !fixed(chore.rule))) break;
    if (later) due = later(day);
    turn = later ? turnOn(home, chore, due, { state }) : turnOn(home, chore, null, { state, passes: [] });
  }
  return out;
}

/** The next days, each `{day, items, back, away}`: what is planned on it, and who is away. */
export function plan(home, days = 14) {
  const until = addDays(home.today, days - 1);
  const items = [...home.chores.values()].filter((c) => c.rule.how !== 'needed').flatMap((c) => comingUp(home, c, { until }));
  return Array.from({ length: days }, (_, i) => {
    const day = addDays(home.today, i);
    return {
      day,
      items: items.filter((x) => x.day === day).sort((a, b) => b.late - a.late || byAge(a.chore.record, b.chore.record)),
      away: home.living.filter((p) => home.awayOn(p.id, day)),
    };
  });
}

/** The time done that counts already for what `data` says, were it written down now (in place of the record `id`), or null. */
export function taken(home, data, id) {
  const records = [...home.records.filter((r) => r.id !== id), { id: 'new', kind: 'done', data, created: Infinity }];
  return homeOf(records, home.now, home.zone).dones.find((d) => d.id === 'new')?.first ?? null;
}

/**
 * The first screen, for whoever `me` is (null on a shared phone): what is due now, mine first and then what is late;
 * what is done when needed; what comes in the next days; what was done today; and `next`, my next turn in the same plan
 * that Ahead shows, with `planned` saying whether there is any turn in it.
 */
export function board(home, me) {
  const live = [...home.chores.values()].filter((c) => c.live);
  const mine = (c) => (me && c.turn.person === me ? 0 : 1);
  const order = (a, b) => mine(a) - mine(b) || b.late - a.late || byAge(a.record, b.record);
  const until = addDays(home.today, 7);
  const coming = plan(home)
    .flatMap((d) => d.items)
    .filter((x) => x.day > home.today);
  return {
    next: coming.find((x) => !me || x.turn.person === me) ?? null,
    planned: coming.length > 0,
    now: live.filter((c) => c.now && c.due !== null).sort(order),
    needed: live.filter((c) => c.due === null).sort((a, b) => mine(a) - mine(b) || byAge(a.record, b.record)),
    soon: live.filter((c) => !c.now && c.due <= until).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : order(a, b))),
    done: home.dones.filter((d) => d.counts && d.day === home.today).reverse(),
  };
}

/** A week, a month or all of it, `back` periods before the one now: `{from, to}`, both days in it. */
export function period(home, span, back = 0) {
  if (span === 'all') return { from: '1000-01-01', to: '9999-12-31' };
  if (span === 'week') {
    const from = addDays(weekOf(home.today, home.first), -7 * back);
    return { from, to: addDays(from, 6) };
  }
  let from = monthOf(home.today);
  for (let i = 0; i < back; i++) from = monthOf(addDays(from, -1));
  return { from, to: addDays(monthOf(addDays(from, 31)), -1) };
}

/** The order for a new chore: as it is, but beginning with whoever begins the fewest of the chores there are. */
export function orderFor(home, turns, more = []) {
  const firsts = [...[...home.chores.values()].filter((c) => c.live), ...more].map((c) => c.turns[0]);
  const begins = (id) => firsts.filter((x) => x === id).length;
  const k = turns.indexOf(turns.toSorted((a, b) => begins(a) - begins(b))[0]);
  return [...turns.slice(k), ...turns.slice(0, k)];
}

/** Who did how much from one day to another: `{person, points, times}` by points, everybody at home in it with 0 as well. */
export function score(home, { from, to }) {
  const rows = new Map(home.living.map((p) => [p.id, { person: p, points: 0, times: 0 }]));
  let lost = 0; // done by somebody nobody knows: said, so the sum never seems whole when it is not
  for (const d of home.dones) {
    if (!d.counts || d.day < from || d.day > to) continue;
    if (!d.by) {
      lost += d.points;
      continue;
    }
    if (!rows.has(d.by)) rows.set(d.by, { person: home.person.get(d.by), points: 0, times: 0 });
    const row = rows.get(d.by);
    row.points += d.points;
    row.times++;
  }
  const order = [...rows.values()].sort((a, b) => b.points - a.points || b.times - a.times || byAge(a.person.record, b.person.record));
  return { rows: order, lost, total: order.reduce((n, r) => n + r.points, 0) };
}

/**
 * Which turn a tap on Done fills, as its record says it, for every way a chore comes round. Nothing else decides it.
 *
 * - `{due}`: the turn that is open, or before its day the very next one.
 * - `{again: true}`: a time more, where that one is filled already. It says so, since a turn further on that it named would
 *   look done when its day comes.
 * - `nth` beside `due`: the turn is open though records name its day already, as they can once the chore comes round in another
 *   way or a day was put right. The tap is one of its own then, and the same tap on another phone still is the same.
 * - Neither, when it is done as needed; `again` there too, where a record from when it had days names today as one.
 */
export function tapFor(home, chore) {
  const { rule, start, due } = chore;
  const { today } = home;
  if (due === null) return taken(home, { chore: chore.id, day: today, at: new Date(home.now).toISOString() })?.due ? { again: true } : {};
  const next = due <= today || (fixed(rule) ? due === nextSlot(rule, start, today) : rule.how === 'once' || !chore.dones.some((d) => d.counts && d.day >= today));
  if (!next) return { again: true };
  const nth = Math.max(0, ...chore.dones.filter((d) => d.due === due && !d.again).map((d) => d.nth + 1));
  return { due, ...(nth && { nth }) };
}

/**
 * Who a tap on Done stands for. On my own phone: me, when it is my turn or that of somebody who taps on a phone of their
 * own. For somebody with no account, such as a child, or on a shared phone: the one whose turn it is. The button says it
 * before the tap and the message after it.
 */
export function doer(home, chore, me) {
  const turn = chore.turn.person;
  if (!turn) return me;
  if (!me || turn === me) return turn;
  return home.person.get(turn).account ? me : turn;
}
