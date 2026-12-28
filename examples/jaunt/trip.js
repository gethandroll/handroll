// The trip itself: its days, who goes, what it costs, every paper, and the ways in and out of the app.
import { button, h, redraw, toast } from '/page.js';
import { calendarOf } from '/ics.js';
import { agentCard, nextTrip } from '/now.js';
import { handOver, paperList, whereIs } from '/papers.js';
import { costsOf } from '/rules.js';
import { nameKey } from '/settle.js';
import { about, bookings, draft, leadsTo, papers, say, saveDraft, store, travellers, undoable } from '/state.js';
import { zoneName } from '/time.js';

export function tripScreen(root) {
  const top = h('div');
  const who = h('div');
  const rest = h('div');
  const name = h('input', { id: 'who', maxlength: 60, autocomplete: 'off', autocapitalize: 'words', placeholder: 'Name', enterkeyhint: 'done' });
  name.value = draft('who')?.text ?? '';
  name.addEventListener('input', () => saveDraft('who', name.value ? { text: name.value, at: Date.now() } : null));
  const add = h('form', { class: 'quick pad' }, h('label', { for: 'who' }, 'Add a traveller'), h('div', { class: 'row' }, name, h('button', { type: 'submit', class: 'btn solid' }, 'Add')));
  add.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = name.value.trim();
    if (!text) return name.focus();
    if (travellers().some((t) => nameKey(t.data.name) === nameKey(text))) return toast(`${text} is on the trip already. Tell two of one name apart, like ${text} B.`);
    undoable(`${text} comes along.`, [store.create('traveller', { name: text })]);
    name.value = '';
    saveDraft('who', null);
  });
  root.append(top, who, add, rest);

  const calendar = () => {
    const { text, left } = calendarOf(bookings(), about(), { say, now: Date.now() });
    const file = new File([text], `${(about()?.name ?? 'trip').replace(/[/\\:]/g, '-')}.ics`, { type: 'text/calendar' });
    handOver(file);
    if (left.length) toast(`Left out, as this phone cannot tell their time: ${left.join(', ')}.`, null, '', 12_000);
  };
  return {
    update() {
      const d = about();
      redraw(
        top,
        h('div', { class: 'poster t-trip head' }, h('div', { class: 'field' }, h('h1', {}, d?.name ?? 'No trip yet'), d && h('p', { class: 'count' }, `${say.dayYear(d.start)} to ${say.dayYear(d.end)}`), d && h('p', { class: 'place' }, `Home is on ${zoneName(d.home_zone)} time`), h('a', { class: 'btn', href: '#setup' }, d ? 'Change the trip' : 'Set it up'))),
      );
      redraw(who, h('section', { class: 'pad' }, h('h2', {}, 'Travellers'), h('ul', { class: 'plain' }, travellers().map((t) => h('li', {}, h('a', { href: `#who/${t.id}` }, h('b', {}, t.data.name), h('span', {}, 'Change')))))));
      const costs = costsOf(bookings());
      const list = papers();
      const booked = new Set(bookings().map((b) => b.id));
      const missing = list.filter((p) => whereIs(p) === 'away').length;
      const others = (store.me()?.people ?? []).filter((p) => !p.left);
      redraw(
        rest,
        h(
          'section',
          { class: 'pad' },
          h('h2', {}, 'Papers'),
          list.length > 0 && h('p', { class: 'hint' }, missing ? `${missing} of ${list.length} not on this phone yet. They come by themselves while Jaunt is open with a connection.` : 'All on this phone, to open with no signal.'),
          paperList(list.toSorted((a, b) => Number(booked.has(leadsTo(a.data.booking))) - Number(booked.has(leadsTo(b.data.booking))))),
        ),
        costs.length > 0 && h('section', { class: 'pad' }, h('h2', {}, 'Cost'), costs.map(({ currency, amount }) => h('p', { class: 'cost' }, say.money(amount, currency)))),
        h('section', { class: 'pad' }, h('h2', {}, 'Calendar'), h('p', {}, 'The plan as a file for your calendar, as it is now. Later changes need a new file.'), button('Make the calendar file', calendar, { class: 'btn' })),
        h('div', { class: 'pad' }, agentCard()),
        others.length > 1 && h('section', { class: 'pad' }, h('h2', {}, 'In this app'), h('p', {}, `${others.map((p) => p.name).join(', ')}. You all see and change the same trip.`)),
        h('div', { class: 'pad' }, nextTrip(), h('p', { class: 'hint' }, 'Jaunt does not know of delays or gate changes. Look at the airline’s own page on the day.')),
      );
    },
  };
}
