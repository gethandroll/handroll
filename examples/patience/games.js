// The finished games, kept as records: the statistics in the menu, and the calendar of daily deals with each day's best.
import { handroll } from '/_handroll/client.js';
import { dayOf } from './table.js';
import { clock } from './words.js';

const $ = (id) => document.getElementById(id);

const { me: whoIsHere, records } = handroll;

let games = null; // every record's data with `by`, or null before the first read has worked
let made = []; // records of games finished here that no read has shown yet: with the signal gone since, a read is an older one
let failed = false;
let people = [];
let me = null;
let days = null; // the calendar as it is open: { month, day, begun, leave, play }

/** Reads every finished game again, and shows what is open anew. */
export async function refresh() {
  try {
    const found = [];
    let cursor;
    const who = await whoIsHere();
    const seen = new Set();
    do {
      const page = await records.list({ kind: 'game', limit: 200, ...(cursor && { cursor }) });
      for (const r of page.records) {
        seen.add(r.id);
        found.push({ ...r.data, by: r.made_here ? (who.me?.id ?? null) : (r.created_by ?? null) });
      }
      ({ cursor } = page);
    } while (cursor);
    made = made.filter((r) => !seen.has(r.id));
    found.push(...made.map((r) => ({ ...r.data, by: who.me?.id ?? null })));
    people = who.people ?? [];
    me = who.me?.id ?? null;
    games = found;
    failed = false;
  } catch {
    failed = true;
  }
  if ($('menu').open) stats();
  if ($('days').open) calendar();
}
// The service worker keeps each answer it passes on for when there is no connection. On the first visit it takes over
// after the first read, so read once more through it.
navigator.serviceWorker?.addEventListener('controllerchange', () => void refresh());

/** Keeps a finished game. */
export async function record(game, { won, day, score }) {
  const data = { deal: game.deal, draw: game.draw, won, seconds: Math.floor(game.ms / 1000), moves: game.moves.length };
  if (won) data.score = score;
  if (day) data.day = day;
  made.push((await records.create('game', data)).record);
  await refresh();
}

export const openStats = () => (stats(), refresh());

function stats() {
  const mine = (games ?? []).filter((g) => g.by === me);
  $('stats').hidden = !mine.length;
  $('stats-none').hidden = Boolean(mine.length);
  $('stats-none').textContent = games ? 'No finished games yet. Win one and your best times are kept here.' : failed ? 'Your finished games could not be read. They are safe: open this again when you have a connection.' : 'Reading your games…';
  const least = (list, key) => list.reduce((n, g) => Math.min(n, g[key]), Infinity);
  const rows = [
    ['Played', (all) => all.length.toLocaleString()],
    ['Won', (all, won) => (all.length ? `${won.length.toLocaleString()} (${Math.round((100 * won.length) / all.length)}%)` : '0')],
    ['Best time', (_, won) => (won.length ? clock(least(won, 'seconds') * 1000) : '–')],
    ['Fewest moves', (_, won) => (won.length ? least(won, 'moves').toLocaleString() : '–')],
  ];
  $('stats').tBodies[0].replaceChildren(
    ...rows.map(([name, of]) => {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = name;
      tr.append(th);
      for (const draw of [1, 3]) {
        const all = mine.filter((g) => g.draw === draw);
        tr.insertCell().textContent = of(all, all.filter((g) => g.won));
      }
      return tr;
    }),
  );
}

const nameOf = (id) => (id === me ? 'You' : (people.find((p) => p.id === id)?.name ?? 'Someone who left'));

/** Each person's fastest win of a day, fastest first. */
function winsOf(day, draw) {
  const best = new Map();
  for (const g of games ?? []) if (g.day === day && g.won && (!draw || g.draw === draw) && !(best.get(`${g.by} ${g.draw}`)?.seconds <= g.seconds)) best.set(`${g.by} ${g.draw}`, g);
  return [...best.values()].sort((a, b) => a.draw - b.draw || a.seconds - b.seconds);
}

/** A line on who has been fastest at a day's deal, when other people play here. */
export function bestOfDay(day, draw) {
  const [best] = winsOf(day, draw);
  if (!best || people.length < 2) return null;
  const of = longDay(day, { day: 'numeric', month: 'long' });
  return best.by === me ? `Your win is the fastest here for ${of}.` : `${nameOf(best.by)} is the fastest here for ${of}: ${clock(best.seconds * 1000)}.`;
}

export function openDays(options) {
  days = { ...options, month: options.day.slice(0, 7) };
  calendar();
  $('days').showModal();
  void refresh();
}

const longDay = (day, how) => new Date(`${day}T12:00`).toLocaleDateString(undefined, how);

function calendar() {
  const { month, day, begun, leave } = days;
  const today = dayOf(new Date());
  const [y, m] = month.split('-').map(Number);
  $('month').textContent = longDay(`${month}-01`, { month: 'long', year: 'numeric' });
  $('later').disabled = month >= today.slice(0, 7);
  $('earlier').disabled = month <= '2024-01';
  // Weeks start on the day they do here, where the browser can say.
  const locale = new Intl.Locale(navigator.language);
  const first = ((locale.getWeekInfo?.() ?? locale.weekInfo)?.firstDay ?? 1) % 7;
  const cells = [];
  for (let i = 0; i < 7; i++) {
    const name = document.createElement('span');
    name.textContent = new Date(2026, 1, 1 + first + i).toLocaleDateString(undefined, { weekday: 'narrow' });
    name.setAttribute('aria-hidden', 'true');
    cells.push(name);
  }
  const mine = new Set((games ?? []).filter((g) => g.won && g.day && g.by === me).map((g) => g.day));
  const length = new Date(y, m, 0).getDate();
  for (let d = 1; d <= length; d++) {
    const name = `${month}-${String(d).padStart(2, '0')}`;
    const el = document.createElement('button');
    el.type = 'button';
    el.textContent = d;
    el.disabled = name > today;
    el.setAttribute('aria-pressed', String(name === day));
    const state = mine.has(name) ? ['✓', 'won'] : begun(name) ? ['···', 'begun'] : null;
    el.setAttribute('aria-label', `${longDay(name, { weekday: 'long', day: 'numeric', month: 'long' })}${state ? `, ${state[1]}` : ''}`);
    if (state) {
      const sign = document.createElement('i');
      sign.textContent = state[0];
      el.append(sign);
    }
    if (d === 1) el.style.gridColumnStart = ((new Date(y, m - 1, 1).getDay() - first + 7) % 7) + 1;
    el.addEventListener('click', () => {
      days.day = name;
      const again = document.activeElement === el;
      calendar();
      if (again) $('calendar').querySelector('[aria-pressed=true]')?.focus({ preventScroll: true });
    });
    cells.push(el);
  }
  $('calendar').replaceChildren(...cells);

  const wins = winsOf(day);
  const lines = wins.length ? wins.slice(0, 6).map((g) => `${nameOf(g.by)}: ${clock(g.seconds * 1000)}, ${g.moves} moves, draw ${g.draw === 1 ? 'one' : 'three'}`) : [!games ? (failed ? 'Who has won this one is not known: your finished games could not be read.' : 'Reading the finished games…') : begun(day) ? 'You have begun this one.' : 'Nobody has won this one yet.'];
  $('day-best').replaceChildren(
    ...lines.map((line) => {
      const p = document.createElement('p');
      p.textContent = line;
      return p;
    }),
  );
  $('play-day').textContent = `${begun(day) ? 'Go on with' : mine.has(day) ? 'Play again:' : 'Play'} ${longDay(day, { day: 'numeric', month: 'long' })}`;
  $('leave-day').hidden = !leave;
}

const turn = (by) => {
  const [y, m] = days.month.split('-').map(Number);
  days.month = dayOf(new Date(y, m - 1 + by, 1)).slice(0, 7);
  calendar();
};
$('earlier').addEventListener('click', () => turn(-1));
$('later').addEventListener('click', () => turn(1));
$('play-day').addEventListener('click', () => {
  $('days').close();
  days.play(days.day);
});
$('leave-day').addEventListener('click', () => {
  $('days').close();
  days.leave();
});
