// What a person has to know and may want to act on: somebody else changed the same thing, the same turn was done twice,
// Handroll would not take a change. Each stays until it is answered, on this phone and for this account.
import { button, h } from './page.js';
import { COLOURS, SHAPES } from './art.js';
import { addDays, isDay, repeatOf } from './days.js';
import { accountName, accountOf, app, local, me, nameOf, shared } from './state.js';
import { dayName, listed, repeatWords, sinceName, whose } from './words.js';
import { countBoth } from './people.js';
import { timeOf } from './today.js';

const FIELD = {
  name: 'the name',
  picture: 'the picture',
  points: 'the number of points',
  turns: 'who takes turns',
  repeat: 'when it comes',
  note: 'the note',
  stopped: 'whether it goes on',
  fresh: 'where the turns begin',
  colour: 'the piece',
  account: 'whose phone it is',
  left: 'whether they live here',
  from: 'the time away',
  by: 'who did it',
  day: 'the day',
  again: 'whether it counts again',
  zone: 'the place',
  week_start: 'where the week begins',
  given: 'whether it was given',
};
/** A value in words, or nothing where words would not help. */
function valueWords(field, v) {
  const { today } = app.home;
  if (field === 'name' || field === 'note') return v[field] ? `“${v[field]}”` : 'nothing';
  if (field === 'points') return String(v.points);
  if (field === 'by') return nameOf(app.home.who(v.by));
  if (field === 'turns') return listed((v.turns ?? []).map((p) => nameOf(app.home.who(p)))) || 'nobody';
  if (field === 'day') return isDay(v.day) ? dayName(v.day, today) : '';
  if (field === 'from') return `${v.from ? sinceName(v.from, today) : ''} to ${v.to ? sinceName(v.to, today) : 'not known yet'}`;
  if (field === 'colour') return `${COLOURS[v.colour] ?? ''} ${(SHAPES[v.shape] ?? '').toLowerCase()}`.trim();
  if (field === 'repeat' && isDay(v.start)) {
    const rule = repeatOf(v.repeat, v.start);
    return rule ? repeatWords(rule, v.start).toLowerCase() : '';
  }
  return '';
}
const titleOf = (kind, data = {}) => {
  const chore = app.home.chores.get(data.chore)?.name;
  return { chore: data.name, person: data.name, goal: data.name, done: `what was noted for ${chore ?? 'a chore'}`, skip: `a pass on ${chore ?? 'a chore'}`, away: `${whose(nameOf(app.home.who(data.person)))} days away`, home: 'this home' }[kind] || 'it';
};

/** Writes down what the store says a person should know. */
export function told(what, { op, record, crossed }) {
  if (what === 'refused') return; // the change itself is kept, and `stuck` names it
  const who = record && (accountOf(record.updated_by) === local.account ? null : (record.updated_by ?? null));
  const note = { id: crypto.randomUUID(), what, record: op.id, kind: record?.kind ?? op.kind, title: titleOf(record?.kind ?? op.kind, record?.data ?? op.data ?? {}), who, mine: record && accountOf(record.updated_by) === local.account, crossed, at: Date.now() };
  local.set('notes', [...local.get('notes', []), note].slice(-12));
}
const drop = (id) => () => {
  local.set('notes', local.get('notes', []).filter((n) => n.id !== id));
  app.draw();
};
const note = (key, text, ...buttons) => h('div', { class: 'note-row', key }, h('p', {}, text), h('div', { class: 'two' }, buttons));

function noteRow(n) {
  const who = n.mine ? 'You, on another device,' : accountName(n.who);
  if (n.what === 'crossed') {
    const parts = n.crossed.map(({ fields, theirs, mine }) => {
      const [field] = fields;
      const [now, was] = [valueWords(field, theirs), valueWords(field, mine)];
      return `${FIELD[field] ?? 'one thing'}${now ? ` is ${now} now` : ''}${was ? `, and yours was ${was}` : ''}`;
    });
    const useMine = () => {
      const r = app.store.find(n.record);
      if (r) app.store.edit(n.record, { ...r.data, ...Object.assign({}, ...n.crossed.map((c) => c.mine)) });
      drop(n.id)();
    };
    return note(n.id, `${who} changed ${n.title} as well: ${listed(parts)}.`, button('Use mine', useMine, { key: `mine-${n.id}` }), button('Leave it', drop(n.id), { key: `leave-${n.id}` }));
  }
  if (n.what === 'kept') return note(n.id, `${who} changed ${n.title} meanwhile, so it was not taken back.`, button('All right', drop(n.id), { key: `ok-${n.id}` }));
  return note(n.id, n.title === 'it' ? 'Somebody deleted it meanwhile.' : `Somebody deleted ${n.title} meanwhile, so nothing was changed.`, button('All right', drop(n.id), { key: `ok-${n.id}` }));
}

/** The same turn done on two phones in the last days: both people are told, until each has said that it is all right. */
function twins() {
  const { home } = app;
  const mine = me();
  const seen = local.get('seen', []);
  return home.dones
    .filter((d) => !d.counts && d.day >= addDays(home.today, -7) && !seen.includes(d.id) && (shared() || !mine || d.by === mine || d.first.by === mine))
    .slice(-3)
    .map((d) => {
      const [a, b] = [d.first, d];
      const chore = d.chore?.name ?? 'A chore';
      const at = timeOf(a) ? ` at ${timeOf(a)}` : '';
      const [x, y] = [a, b].map((e) => (e.by === mine && mine ? 'you' : e.by ? nameOf(e.by) : 'somebody'));
      const text =
        a.by === b.by
          ? `${chore} was marked twice for ${x === 'you' ? 'you' : x}, ${dayName(a.day, home.today)}. It counts once.`
          : `${chore}, ${dayName(a.day, home.today)}: ${x} did it${at}, and ${y} marked it too. It counts once, for ${x}.`;
      const ok = () => {
        local.set('seen', [...local.get('seen', []), d.id].slice(-60));
        app.draw();
      };
      return note(`twin-${d.id}`, text, button('Count both', () => countBoth(d), { key: `both-${d.id}` }), button('All right', ok, { key: `once-${d.id}` }));
    });
}

/** Changes Handroll would not take. They are only here, so they are said until they are tried again or let go. */
const stuck = () =>
  app.store.stuck().map((op) =>
    note(
      `stuck-${op.op}`,
      `Not saved: ${op.do === 'create' ? '' : 'the change to '}${titleOf(op.kind, op.data ?? app.store.find(op.id)?.data ?? {})}. ${op.stuck}`,
      button('Try again', () => app.store.retry(op), { key: `retry-${op.op}` }),
      button('Let it go', () => app.store.forget(op), { key: `forget-${op.op}` }),
    ),
  );

/** One at a time, as they stay in sight while the page moves under them. */
export function notes() {
  const all = [...stuck(), ...local.get('notes', []).map(noteRow), ...twins()];
  if (all.length > 1) all[0].prepend(h('p', { class: 'of' }, `1 of ${all.length}`));
  return all.slice(0, 1);
}
