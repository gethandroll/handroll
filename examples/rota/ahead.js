// The screen Ahead: each chore of the next 14 days and the person whose turn it is. Nobody gets a turn while away.
import { button, h, aside } from './page.js';
import { picture, piece } from './art.js';
import { plan } from './home.js';
import { app, me, nameOf, pieceOf } from './state.js';
import { capital, count, dayName, dayWords, listed } from './words.js';
import { choreSheet } from './chore.js';

let only = null; // whose turns are shown, or everybody's

export function aheadScreen() {
  const { home } = app;
  if (only && !home.living.some((p) => p.id === only)) only = null;
  const days = plan(home, 14);
  const mine = me();
  const pick = (id) => () => {
    only = only === id ? null : id;
    app.draw();
  };
  const some = days.some((d) => d.items.length);
  return [
    home.living.length > 1 &&
      h(
        'div',
        { class: 'only', role: 'group', 'aria-label': 'Whose turns to show' },
        home.living.map((p) => button([piece(p), h('span', {}, p.id === mine ? 'Mine' : p.name)], pick(p.id), { 'aria-pressed': String(only === p.id), 'data-c': p.colour, key: `only-${p.id}` })),
      ),
    h('p', { class: 'lead' }, some ? `The turns as they fall if each is done on its day. It changes with what is done.` : 'Nothing is planned: chores with days of their own show here.'),
    h(
      'ol',
      { class: 'days' },
      days.map((d) => {
        const items = d.items.filter((x) => !only || x.turn.person === only);
        const gone = d.away.filter((p) => !only || p.id === only);
        const name = capital(dayName(d.day, home.today));
        return h(
          'li',
          { class: items.length ? 'day' : 'day none' },
          h('h2', {}, h('span', {}, dayWords(d.day, { weekday: 'short' })), h('b', {}, dayWords(d.day, { day: 'numeric' })), aside(dayWords(d.day, { month: 'long' }))),
          h(
            'div',
            {},
            d.day === home.today && h('p', { class: 'tag' }, name),
            items.length > 0 &&
              h(
                'ul',
                {},
                items.map((x) =>
                  h(
                    'li',
                    {},
                    button(
                      [picture(x.chore.picture), h('b', {}, x.chore.name, x.late > 0 && h('small', {}, `${count(x.late, 'day', 'days')} late`)), h('span', { class: 'whose' }, x.turn.person ? [piece(pieceOf(x.turn.person)), h('span', {}, nameOf(x.turn.person))] : h('span', {}, 'Nobody'))],
                      () => choreSheet(x.chore.id, x.due),
                      { key: `plan-${x.chore.id}-${d.day}` },
                    ),
                  ),
                ),
              ),
            gone.length > 0 && h('p', { class: 'gone' }, gone.map((p) => piece(p)), h('span', {}, `${listed(gone.map((p) => p.name))} away`)),
            !items.length && !gone.length && h('p', { class: 'free' }, 'Free'),
          ),
        );
      }),
    ),
  ];
}
