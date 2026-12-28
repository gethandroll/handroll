// Who did how much: a race of the pieces over a week, a month or all of it, the goals, and everything that was done.
import { aside, button, finish, h, labelled, choice, say, tooLong, wrong } from './page.js';
import { piece, sign } from './art.js';
import { form, formNamed } from './forms.js';
import { between, isDay } from './days.js';
import { period, score } from './home.js';
import { app, nameOf, pieceOf } from './state.js';
import { capital, count, dayName, dayWords } from './words.js';
import { doneRow } from './today.js';

let span = 'week';
let back = 0;
let shown = 30; // days of what was done; more on a tap

const short = (day) => dayWords(day, { day: 'numeric', month: 'short' });
function spanWords(home, p) {
  if (span === 'all') return 'From the beginning';
  if (span === 'month') return back === 0 ? 'This month' : dayWords(p.from, { month: 'long', year: 'numeric' });
  return back === 0 ? 'This week' : back === 1 ? 'Last week' : `${short(p.from)} to ${short(p.to)}`;
}

/** One lane of the race: ten squares to the one who is furthest, and the piece on it. */
function lane({ person, points, times }, most, away) {
  const track = h('div', { class: 'lane', 'aria-hidden': 'true' }, h('i', { 'data-c': person.colour }), piece(person));
  track.style.setProperty('--at', String(most ? points / most : 0));
  return h(
    'li',
    {},
    h('p', {}, h('b', {}, person.name), h('span', {}, `${count(times, 'chore', 'chores')}${away ? `, ${count(away, 'day', 'days')} away` : ''}`)),
    track,
    h('strong', {}, String(points), aside(points === 1 ? ' point' : ' points')),
  );
}

export function scoreScreen() {
  const { home } = app;
  const p = period(home, span, back);
  const s = score(home, p);
  const most = Math.max(0, ...s.rows.map((r) => r.points));
  const until = p.to < home.today ? p.to : home.today;
  /** Days away in the time shown: a low score with them is no idle one. */
  const daysAway = (id) =>
    span === 'all' ? 0 : Array.from({ length: Math.max(0, between(p.from, until) + 1) }, (_, i) => i).filter((i) => home.awayOn(id, new Date(Date.parse(`${p.from}T12:00:00Z`) + i * 86_400_000).toISOString().slice(0, 10))).length;
  const set = (next) => () => {
    [span, back] = next;
    app.draw();
  };
  const older = home.dones.some((d) => d.day < p.from);
  const listedDones = home.dones.filter((d) => d.day >= p.from && d.day <= p.to).reverse();
  const days = new Map();
  for (const d of listedDones) days.set(d.day, [...(days.get(d.day) ?? []), d]);
  const list = [...days].sort((a, b) => (a[0] < b[0] ? 1 : -1));
  return [
    h('div', { class: 'spans', role: 'group', 'aria-label': 'Which time to show' }, [['week', 'Week'], ['month', 'Month'], ['all', 'All']].map(([v, label]) => button(label, set([v, 0]), { 'aria-pressed': String(span === v), key: `span-${v}` }))),
    h(
      'div',
      { class: 'when-bar' },
      span !== 'all' && button(sign('back'), set([span, back + 1]), { 'aria-label': `The ${span} before`, disabled: !older, key: 'back' }),
      h('h2', {}, spanWords(home, p)),
      span !== 'all' && button(sign('on'), set([span, back - 1]), { 'aria-label': `The ${span} after`, disabled: back === 0, key: 'on' }),
    ),
    h('ol', { class: 'race' }, s.rows.map((r) => lane(r, most, daysAway(r.person.id)))),
    h('p', { class: 'lead' }, s.total || s.lost ? `${count(s.total, 'point', 'points')} between you.${s.lost ? ` ${count(s.lost, 'more point is', 'more points are')} from somebody who is not in the list.` : ''}` : 'Nothing was done yet in this time.'),
    goals(home),
    h('section', { class: 'log' }, h('h2', {}, 'What was done'), list.length ? list.slice(0, shown).map(([day, ds]) => h('div', {}, h('h3', {}, capital(dayName(day, home.today))), h('ul', {}, ds.map((d) => doneRow(d))))) : h('p', { class: 'lead' }, 'Tap Done on a chore and it is listed here, to be put right if it is wrong.'), list.length > shown && button('Show earlier days', () => ((shown += 30), app.draw()), { key: 'more', class: 'wide' })),
  ];
}

// ---- goals ----

export const goalLine = (g) => `${g.person ? nameOf(g.person) : 'Everybody together'}: ${g.got} of ${count(g.points, 'point', 'points')}`;
/** The button that ends a goal which was reached. */
export const giveGoal = (g) =>
  button(
    [sign('done'), h('span', {}, 'You had your reward: finish this goal')],
    () => {
      const made = app.store.edit(g.id, { ...g.record.data, given: app.home.today });
      say(`${g.name}: well earned.`, { buttons: [button([sign('undo'), 'Undo'], () => app.store.revert(made) && say('The goal goes on.'), { key: 'undo' })] });
    },
    { class: 'primary', key: `given-${g.id}` },
  );

function goals(home) {
  const open = home.goals.filter((g) => !g.given);
  const past = home.goals.filter((g) => g.given);
  return h(
    'section',
    { class: 'goals' },
    h('h2', {}, 'Goals'),
    open.map((g) => {
      const reached = g.got >= g.points;
      const cells = 12;
      const full = Math.min(cells, Math.floor((g.got / g.points) * cells));
      return h(
        'div',
        { class: reached ? 'goal reached' : 'goal' },
        h('div', { class: 'goal-top' }, g.person ? piece(pieceOf(g.person)) : h('span', { class: 'crowd', 'aria-hidden': 'true' }, home.living.slice(0, 4).map((p) => piece(p))), button([h('b', {}, g.name), h('span', {}, goalLine(g))], () => goalForm(g.id), { key: `goal-${g.id}` })),
        h('div', { class: 'cells', 'aria-hidden': 'true' }, Array.from({ length: cells }, (_, i) => h('i', { class: i < full ? 'on' : '' }))),
        reached && giveGoal(g),
      );
    }),
    !open.length && h('p', { class: 'lead' }, 'Something to save points for, all together or one of you.'),
    button([sign('add'), h('span', {}, 'Set a goal')], () => goalForm(), { key: 'goal' }),
    past.length > 0 && h('details', {}, h('summary', {}, `Reached before: ${past.length}`), h('ul', { class: 'plain' }, past.map((g) => h('li', { class: 'line' }, h('span', {}, `${g.name}, ${short(g.given)}`), button('Change', () => goalForm(g.id), { 'aria-label': `Change the goal ${g.name}`, key: `goal-${g.id}` }))))),
  );
}
export function goalForm(id) {
  const { home } = app;
  const g = id && home.goals.find((x) => x.id === id);
  form('goal-form', id ?? null, g ? `Change ${g.name}` : 'A goal', {
    start: g ? { ...g.record.data, points: String(g.record.data.points) } : { name: '', points: '50', from: home.today },
    label: g ? 'Save' : 'Set the goal',
    build: (v, set) => {
      const name = h('input', { id: 'goal-name', value: v.name, placeholder: 'Pizza night', autocomplete: 'off' });
      name.addEventListener('input', () => set({ name: name.value }));
      const points = h('input', { id: 'goal-points', value: v.points, inputmode: 'numeric', maxlength: 5, class: 'small', autocomplete: 'off' });
      points.addEventListener('input', () => set({ points: points.value }));
      const from = h('input', { id: 'goal-from', type: 'date', value: v.from });
      from.addEventListener('input', () => set({ from: from.value }));
      return [
        labelled('What for?', name),
        labelled('How many points?', points),
        choice('Whose points?', 'person', [['', 'Everybody together', h('span', { class: 'crowd' }, home.living.slice(0, 3).map((p) => piece(p)))], ...home.living.map((p) => [p.id, p.name, piece(p), { 'data-c': p.colour }])], v.person ?? '', (person) => set({ person: person || undefined }), 'whos'),
        labelled('Counted from', from),
        g && button([sign('close'), 'Delete this goal'], () => {
          const data = g.record.data;
          app.store.remove(id);
          finish();
          say(`${g.name} is deleted.`, { buttons: [button([sign('undo'), 'Undo'], () => app.store.create('goal', data))] });
        }, { key: 'delete' }),
      ];
    },
    save: (v, was, el) => {
      const name = v.name.trim();
      const points = Number(v.points);
      if (!name) return wrong(el.querySelector('#goal-name'), 'Say what it is for, like “Pizza night”.'), false;
      if (tooLong(el.querySelector('#goal-name'), 60)) return false;
      if (!/^\d+$/.test(String(v.points).trim()) || points < 1 || points > 10_000) return wrong(el.querySelector('#goal-points'), 'Enter a whole number from 1 to 10000.'), false;
      if (!isDay(v.from)) return wrong(el.querySelector('#goal-from'), 'Choose a day.'), false;
      if (g) app.store.edit(id, { ...v, name, points }, { ...was, points: Number(was.points) });
      else app.store.create('goal', { ...v, name, points });
      say(g ? `${name}: changed.` : `${name}, at ${count(points, 'point', 'points')}.`);
    },
  });
}
formNamed('goal-form', goalForm);
