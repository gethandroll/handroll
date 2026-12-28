// The forms. Everything typed is kept on this phone with every key, until it is saved or thrown away. A form remembers what the
// record was when it was opened: only the fields somebody changed in it are sent, whatever happened to the others meanwhile.
import { button, h, icon, scene, toast } from '/page.js';
import { changeOf, clean } from '/merge.js';
import { findPorts, findZones } from '/ports.js';
import { endOf, likely, moves, shiftOf, spanOf, TYPES, toCheck, WORDS } from '/rules.js';
import { answered, DAY } from '/now.js';
import { about, bookings, draft, keep, leadsTo, saveDraft, say, store, theTrip, titleOf, travellers, undoable } from '/state.js';
import { addDays, dateOf, instantOf, knows, localAt, span, timed, zoneName } from '/time.js';
import { nameKey } from '/settle.js';
import { keyFor, ownKey } from '/same.js';
import { BLANK, HAS, HINTS, begun, readBooking, valuesOf, zonesFor } from '/typed.js';

export { begun };

const HALF_DAY = 12 * 3_600_000;
const zones = () => {
  try {
    return Intl.supportedValuesOf('timeZone');
  } catch {
    return [];
  }
};

/** A form whose fields keep themselves: `values` are what is typed, `touched` the names changed by hand or for them. */
function keeping(name, fresh) {
  const saved = draft(name);
  const state = saved?.values ? structuredClone(saved) : { ...fresh(), touched: [] };
  const errors = new Map();
  const remember = () => saveDraft(name, { ...state, at: Date.now() });
  /** One wrong thing can lie in two fields, a first day and a last: all that was said beside it goes. */
  const clear = (touched) => {
    const near = touched.closest('.pair') ?? touched.closest('.fieldset');
    for (const { control, error } of errors.values())
      if (near?.contains(control)) {
        error.textContent = '';
        control.removeAttribute('aria-invalid');
      }
  };
  return {
    state,
    set(field, value, by = true) {
      if (state.values[field] === value) return;
      state.values[field] = value;
      if (!state.touched.includes(field)) state.touched.push(field);
      if (by) state.typed = true;
      remember();
    },
    forget: () => saveDraft(name, null),
    /** One labelled control, `error` in words under it. */
    field(field, label, control, more) {
      const error = h('span', { class: 'error', id: `e-${field}` });
      control.id = `f-${field}`;
      errors.set(field, { control, error });
      // Said once: what is typed next is judged when it is saved.
      control.addEventListener('input', () => clear(control));
      return h('div', { class: 'fieldset' }, h('label', { for: control.id }, label), control, more, error);
    },
    /** Shows what is wrong and goes to the first. True when nothing is. */
    judge(wrong) {
      for (const [field, { control, error }] of errors) {
        error.textContent = wrong[field] ?? '';
        if (wrong[field]) {
          control.setAttribute('aria-invalid', 'true');
          control.setAttribute('aria-describedby', error.id);
        } else control.removeAttribute('aria-invalid');
      }
      const first = [...errors].find(([field]) => wrong[field]);
      first?.[1].control.focus();
      return !first;
    },
  };
}

const head = (text, href) => h('div', { class: 'bar' }, h('a', { href, class: 'round', 'aria-label': 'Back. What you typed is kept' }, icon('back')), h('h1', {}, text));
const foot = (label, extra) => h('div', { class: 'save' }, h('button', { type: 'submit', class: 'btn solid' }, label), extra);

/** A time zone by the name of a city: what it is now, and a search that opens in its place. */
function zoneField(form, field, label, listen) {
  const input = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'words', placeholder: 'A city, such as Lisbon', enterkeyhint: 'done' });
  const list = h('div', { class: 'offers', role: 'group', 'aria-label': `Time zones for ${label}` });
  const now = h('span', { class: 'zone' });
  const show = () => {
    const zone = form.state.values[field];
    now.textContent = !zone ? 'No time zone yet' : knows(zone) ? `${zoneName(zone)} time` : `${zone}, which this phone does not know`;
  };
  const search = h('div', { class: 'search', hidden: true });
  const pick = (zone) => {
    form.set(field, zone);
    form.set(`${field}By`, 'hand');
    input.value = '';
    list.replaceChildren();
    search.hidden = true;
    open.setAttribute('aria-expanded', 'false');
    show();
    listen?.();
    open.focus();
  };
  input.addEventListener('input', () => {
    const found = findZones(input.value, zones());
    list.replaceChildren(...(found.length ? found.map(({ zone, name }) => button(`${name || zoneName(zone)}, ${zone}`, () => pick(zone), { class: 'offer' })) : input.value.trim().length > 1 ? [h('p', { class: 'hint' }, 'No such city here. Try the nearest large one.')] : []));
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    list.querySelector('button')?.click();
  });
  const open = button('Change', () => {
    search.hidden = !search.hidden;
    open.setAttribute('aria-expanded', String(!search.hidden));
    if (!search.hidden) input.focus();
  }, { class: 'link', 'aria-expanded': 'false', 'aria-label': `Change the time zone: ${label}` });
  search.append(form.field(field, `Time zone, ${label}`, input), list);
  show();
  return { el: h('div', { class: 'zoned' }, h('p', {}, now, ' ', open), search), show, open: () => (search.hidden = false) };
}

/** Adds a booking, or changes the one with `id`. */
export function bookingForm(root, id, { leave, now, day }) {
  const name = id ? `booking:${id}` : 'booking:new';
  // Nothing was typed in the last one: it does not hold on to its day.
  if (!id && !begun(draft(name)?.values)) saveDraft(name, null);
  const record = id && store.get(id);
  if (id && !record && !draft(name)) {
    root.append(head('Not in the plan', '#plan'), h('p', { class: 'hint pad' }, 'This booking is not in the trip. It may have been deleted.'));
    return {};
  }
  const trip = about();
  const form = keeping(name, () => {
    if (record) return { values: { ...valuesOf(record.data), travellers: [...new Set((record.data.travellers ?? []).map(leadsTo))] }, was: record.data };
    const recent = keep.get(DAY);
    const guess = likely(bookings(), trip, now(), day ?? (recent && now() - recent.at < HALF_DAY ? recent.day : undefined));
    const last = bookings().findLast((b) => b.data.currency);
    return { values: { ...BLANK, type: 'flight', startDate: guess.start, endDate: guess.start, startZone: guess.zone, endZone: guess.zone, currency: last?.data.currency ?? '' }, was: null };
  });
  const v = form.state.values;
  const body = h('div', { class: 'fields pad' });
  const sum = h('p', { class: 'sum', role: 'status' });
  const el = h('form', { novalidate: true, class: 'form' });
  const controls = {};
  let more = null;
  const stale = h('p', { class: 'hint', hidden: true, role: 'status' }, 'The check-in time was for the old departure, so it is taken out. Enter the new one if you have it.');

  const input = (field, attributes = {}) => {
    const box = h(attributes.rows ? 'textarea' : 'input', { autocomplete: 'off', ...attributes });
    box.value = v[field];
    box.addEventListener('input', () => {
      form.set(field, box.value);
      follow(field);
    });
    return (controls[field] = box);
  };
  /** Works out both zones from what is typed now (typed.js), and shows them. */
  function rezone() {
    const { startZone, endZone } = zonesFor(form.state, { bookings: bookings().filter((b) => b.id !== id), home: trip?.home_zone });
    form.set('startZone', startZone, false);
    form.set('endZone', endZone, false);
    parts.startZone?.show();
    parts.endZone?.show();
  }
  /** A place typed after a zone was chosen by hand is what is meant now, if it is one that is known. */
  const placedAnew = (side) => {
    const by = `${side}ZoneBy`;
    if (v[by] !== 'hand') return;
    v[by] = undefined;
    const before = v[`${side}Zone`];
    const found = zonesFor({ ...form.state, touched: [...form.state.touched, 'from', 'to', 'address', 'to_address'] }, { bookings: [], home: 'Etc/UTC' })[`${side}Zone`];
    if (found === 'Etc/UTC' || found === before || (side === 'end' && found === v.startZone)) v[by] = 'hand';
  };
  /** Fills in what follows from what was typed, as long as nobody has put it there by hand. */
  function follow(field) {
    if (field === 'from' || field === 'address') placedAnew('start');
    if (field === 'to' || field === 'to_address') placedAnew('end');
    if (['startDate', 'startTime', 'address', 'title', 'from', 'to', 'to_address'].includes(field)) rezone();
    if (parts.endLine) parts.endLine.hidden = !(HAS[v.type].includes('to') || v.endDate || v.endTime);
    if (moves(v.type) && ['startDate', 'startTime', 'endTime', 'from', 'to'].includes(field) && v.startDate && !v.endDateBy) {
      let end = v.startDate;
      if (v.startTime && v.endTime && knows(v.startZone) && knows(v.endZone)) {
        const from = instantOf(`${v.startDate}T${v.startTime}`, v.startZone);
        const day = [-1, 0, 1, 2].map((n) => addDays(v.startDate, n)).find((date) => instantOf(`${date}T${v.endTime}`, v.endZone) > from);
        end = day ?? end;
      }
      if (v.endTime || v.endDate) {
        form.set('endDate', end, false);
        if (controls.endDate) controls.endDate.value = end;
      }
    }
    // A check-in time was for the old departure.
    if (id && ['startDate', 'startTime'].includes(field) && v.checkin && !form.state.touched.includes('checkin')) {
      form.set('checkin', '', false);
      if (controls.checkin) controls.checkin.value = '';
      more.open = true;
      stale.hidden = false;
    }
    if (field === 'endDate') form.set('endDateBy', 'hand', false);
    if (v.type === 'stay' && field === 'startDate' && v.endDate && v.startDate && v.endDate <= v.startDate) {
      form.set('endDate', addDays(v.startDate, 1), false);
      controls.endDate.value = v.endDate;
    }
    total();
  }
  function total() {
    const { data, wrong } = readBooking({ ...form.state, touched: [] }, true);
    sum.textContent = '';
    if (!data.start || !data.end || wrong.startZone || wrong.endZone) return;
    const { from, to } = spanOf(data);
    const days = shiftOf(data);
    if (from === null || to === null) return;
    if (to < from) sum.textContent = moves(v.type) ? 'It would land before it leaves. Check both days and time zones.' : 'It would end before it starts.';
    else if (moves(v.type) && timed(data.start) && timed(data.end)) sum.textContent = `Takes ${span(to - from)}${days ? `, arrives ${say.day(data.end)}` : ''}.`;
    else if (v.type === 'stay') sum.textContent = `${days} ${days === 1 ? 'night' : 'nights'}.`;
  }

  function placeField(side) {
    const label = HINTS[side][v.type];
    const box = input(side, { placeholder: v.type === 'flight' ? 'City or code' : '', autocapitalize: 'words', maxlength: 120 });
    const list = h('div', { class: 'offers', role: 'group', 'aria-label': `Airports for ${label}` });
    const use = (port) => {
      box.value = `${port.code} ${port.name}`;
      box.dispatchEvent(new Event('input'));
    };
    if (v.type === 'flight')
      box.addEventListener('input', () => {
        const found = findPorts(box.value);
        list.replaceChildren(...(found.some((p) => `${p.code} ${p.name}` === box.value) ? [] : found.map((p) => button([h('b', {}, p.code), ` ${p.name}`], () => use(p), { class: 'offer' }))));
      });
    return h('div', {}, form.field(side, label, box), list);
  }

  let parts = {};
  function draw() {
    parts = {};
    const has = HAS[v.type];
    const [label, example] = HINTS.title[v.type];
    parts.startZone = zoneField(form, 'startZone', HINTS.start[v.type].toLowerCase(), () => follow('startTime'));
    parts.endZone = zoneField(form, 'endZone', HINTS.end[v.type].toLowerCase(), () => follow('startTime'));
    parts.endLine = parts.endZone.el;
    const when = (side) => h('div', { class: 'pair dates' }, form.field(`${side}Date`, `${HINTS[side][v.type]}, day`, input(`${side}Date`, { type: 'date' })), form.field(`${side}Time`, 'Time', input(`${side}Time`, { type: 'time' })));
    const people = travellers();
    more = h(
      'details',
      { class: 'more' },
      h('summary', {}, 'More'),
      moves(v.type) && form.field('to_address', 'Address where you arrive', input('to_address', { maxlength: 300, autocapitalize: 'words' })),
      has.includes('to_terminal') && form.field('to_terminal', 'Arrival terminal', input('to_terminal', { maxlength: 40 })),
      has.includes('checkin') && stale,
      has.includes('checkin') && form.field('checkin', 'Check in by', input('checkin', { type: 'time' })),
      form.field('phone', 'Phone', input('phone', { type: 'tel', maxlength: 40 })),
      form.field('link', 'Web page', input('link', { type: 'url', inputmode: 'url', maxlength: 500, placeholder: 'https://', autocapitalize: 'none' })),
      h('div', { class: 'pair' }, form.field('cost', 'Price', input('cost', { inputmode: 'decimal', placeholder: '129.50', maxlength: 14 })), form.field('currency', 'Currency', input('currency', { placeholder: 'EUR', maxlength: 3, autocapitalize: 'characters' }))),
      people.length > 1 &&
        h(
          'fieldset',
          {},
          h('legend', {}, 'Who it is for. None ticked is everyone'),
          people.map((p) => {
            const box = h('input', { type: 'checkbox', checked: v.travellers.includes(p.id) });
            box.addEventListener('change', () => form.set('travellers', box.checked ? [...v.travellers, p.id] : v.travellers.filter((t) => t !== p.id)));
            return h('label', { class: 'tick' }, box, h('span', {}, p.data.name));
          }),
        ),
    );
    more.open = ['phone', 'link', 'cost', 'checkin', 'to_terminal', ...(moves(v.type) ? ['to_address'] : [])].some((f) => v[f]) || v.travellers.length > 0;
    body.replaceChildren(
      ...[
        h(
          'div',
          { class: 'types', role: 'group', 'aria-label': 'Kind of booking' },
          TYPES.map((t) =>
            button([icon(t), h('span', {}, WORDS[t].name)], () => {
              if (t === v.type) return;
              form.set('type', t);
              // The day stays the one that was asked for. Only what goes with it is another.
              if (!id && !v.endTime && !v.endDateBy) v.endDate = (v.startDate && endOf(t, v.startDate, bookings(), trip)) ?? '';
              rezone();
              draw();
            }, { class: `type t-${t}`, 'aria-pressed': String(t === v.type) }),
          ),
        ),
        form.field('title', label, input('title', { placeholder: example, maxlength: 120, autocapitalize: v.type === 'flight' ? 'characters' : 'sentences' })),
        has.includes('from') && placeField('from'),
        has.includes('to') && placeField('to'),
        when('start'),
        parts.startZone.el,
        when('end'),
        parts.endLine,
        sum,
        form.field('confirmation', 'Confirmation number', input('confirmation', { maxlength: 40, autocapitalize: 'characters', spellcheck: 'false' })),
        (has.includes('terminal') || has.includes('seat')) && h('div', { class: 'pair' }, has.includes('terminal') && form.field('terminal', 'Terminal', input('terminal', { maxlength: 40 })), has.includes('seat') && form.field('seat', 'Seat', input('seat', { maxlength: 80, autocapitalize: 'characters' }))),
        form.field('address', has.includes('to_address') ? HINTS.address[v.type] : 'Address', input('address', { maxlength: 300, autocapitalize: 'words' })),
        v.type === 'car' && form.field('to_address', 'Address where you bring it back', input('to_address', { maxlength: 300, autocapitalize: 'words' })),
        form.field('note', 'Note', input('note', { rows: 3, maxlength: 4000 })),
        more,
      ].filter(Boolean),
    );
    follow();
  }
  draw();
  // Whoever came to put right what was to be checked can say so with the same save.
  const open_ = record && toCheck(record.data);
  const settles = h('input', { type: 'checkbox', checked: true });
  el.append(
    body,
    open_ ? h('div', { class: 'check settle' }, h('p', {}, open_), h('label', { class: 'tick' }, settles, h('span', {}, 'That is settled now'))) : '',
    foot(id ? 'Save changes' : 'Add to the plan', button('Throw away', () => {
      form.forget();
      leave(id ? `#b/${id}` : '#plan');
    }, { class: 'btn quiet' })),
  );
  root.append(head(id ? `Change ${titleOf(record ?? { data: form.state.was })}` : 'Add a booking', id ? `#b/${id}` : '#plan'), el);
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const { data, wrong } = readBooking(form.state, !id);
    if (wrong.startZone) parts.startZone.open();
    if (wrong.endZone) parts.endZone.open();
    if (['cost', 'currency', 'link'].some((f) => wrong[f])) el.querySelector('.more').open = true;
    if (!form.judge(wrong)) return;
    if (!id) {
      const op = store.create('booking', { ...data, key: ownKey(data, bookings()) });
      keep.set(DAY, { day: dateOf(data.start), at: now() });
      form.forget();
      undoable(`${data.title} is in the plan.`, [op]);
      return leave(`#b/${op.id}`);
    }
    const { was } = form.state;
    const after = clean({ ...was, ...data });
    // Its number given only now: from here on it is known by it.
    if (!after.key && after.confirmation !== was.confirmation && keyFor(after)) after.key = ownKey(after, bookings().filter((b) => b.id !== id));
    if (open_ && settles.checked) Object.assign(after, clean(answered(was).patch), { check: undefined });
    // From now on a mail sent before this no longer changes it.
    if (was.as_of && changeOf(was, clean({ ...after, check: was.check, checked: was.checked }))) after.as_of = localAt(now(), 'UTC');
    const change = changeOf(was, clean(after));
    form.forget();
    if (change) undoable(`${data.title ?? was.title} is changed.`, [store.change(store.get(id) ?? { id, kind: 'booking', data: was }, change)]);
    leave(`#b/${id}`);
  });
  return {};
}

/** The first screen: the trip itself. Later the same form changes it. */
export function tripForm(root, { leave, now }) {
  const record = theTrip();
  const phone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = dateOf(localAt(now(), knows(phone) ? phone : 'UTC'));
  const form = keeping(record ? `trip:${record.id}` : 'trip:new', () => ({
    values: record ? { ...record.data, people: '' } : { name: '', start: today, end: addDays(today, 7), home_zone: knows(phone) ? phone : '', people: '' },
    was: record?.data ?? null,
  }));
  const v = form.state.values;
  const input = (field, attributes) => {
    const box = h(attributes.rows ? 'textarea' : 'input', { autocomplete: 'off', ...attributes });
    box.value = v[field];
    box.addEventListener('input', () => {
      form.set(field, box.value);
      // The last day follows the first until it is chosen.
      if (field === 'start' && !record && !form.state.touched.includes('end') && box.value) {
        v.end = addDays(box.value, 7);
        root.querySelector('#f-end').value = v.end;
      }
    });
    return box;
  };
  const zone = zoneField(form, 'home_zone', 'home');
  const el = h(
    'form',
    { novalidate: true, class: 'form' },
    h(
      'div',
      { class: 'fields pad' },
      form.field('name', 'Name of the trip', input('name', { placeholder: 'Lisbon in June', maxlength: 80, autocapitalize: 'words' })),
      h('div', { class: 'pair dates' }, form.field('start', 'First day', input('start', { type: 'date' })), form.field('end', 'Last day', input('end', { type: 'date' }))),
      h('p', { class: 'label' }, 'Home'),
      zone.el,
      !record && form.field('people', 'Who is going, one on a line', input('people', { rows: 3, placeholder: 'Ana\nTomás', autocapitalize: 'words' })),
    ),
    foot(record ? 'Save changes' : 'Start the trip', record && button('Throw away', () => (form.forget(), leave('#trip')), { class: 'btn quiet' })),
  );
  root.append(...[record && head('Change the trip', '#trip'), el, !record && scene('pack', 12, 0.3)].filter(Boolean));
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const data = clean({ name: v.name.trim(), start: v.start, end: v.end, home_zone: v.home_zone });
    const wrong = {};
    if (!data.name) wrong.name = 'Enter a name, like Lisbon in June.';
    if (!data.start) wrong.start = 'Enter the first day.';
    if (!data.end) wrong.end = 'Enter the last day.';
    else if (data.start && data.end < data.start) wrong.end = 'The last day is before the first.';
    if (!knows(data.home_zone)) {
      wrong.home_zone = 'Choose a city whose time it is at home.';
      zone.open();
    }
    if (!form.judge(wrong)) return;
    if (record) {
      const change = changeOf(form.state.was, data);
      form.forget();
      if (change) undoable('The trip is changed.', [store.change(store.get(record.id) ?? record, change)]);
      return leave('#trip');
    }
    form.forget();
    // Somebody else may have set it up while this was typed.
    if (theTrip()) toast(`${theTrip().data.name} was set up meanwhile, so yours was not added.`);
    else store.create('trip', data);
    const names = new Set(travellers().map((t) => nameKey(t.data.name)));
    for (const line of v.people.split('\n').map((x) => x.trim().slice(0, 60)))
      if (line && !names.has(nameKey(line)) && names.add(nameKey(line))) store.create('traveller', { name: line });
    leave('#now');
  });
  return { first: !record };
}

/** One thing on a packing list, or one traveller: its words, and for a thing whose bag. */
export function smallForm(root, kind, id, { leave, remove }) {
  const back = kind === 'item' ? '#pack' : '#trip';
  const record = store.get(id);
  const words = kind === 'item' ? 'text' : 'name';
  if (!record && !draft(`${kind}:${id}`)) {
    root.append(head('Not here any more', back), h('p', { class: 'hint pad' }, 'It may have been deleted.'));
    return {};
  }
  const form = keeping(`${kind}:${id}`, () => ({ values: { [words]: record.data[words], traveller: leadsTo(record.data.traveller) ?? '' }, was: record.data }));
  const v = form.state.values;
  const text = h('input', { maxlength: kind === 'item' ? 200 : 60, autocomplete: 'off', enterkeyhint: 'done' });
  text.value = v[words];
  text.addEventListener('input', () => form.set(words, text.value));
  const bag = h('select', {}, h('option', { value: '' }, 'Shared'), travellers().map((t) => h('option', { value: t.id, selected: t.id === v.traveller }, t.data.name)));
  bag.addEventListener('change', () => form.set('traveller', bag.value));
  const el = h(
    'form',
    { novalidate: true, class: 'form' },
    h('div', { class: 'fields pad' }, form.field(words, kind === 'item' ? 'What to pack' : 'Name', text), kind === 'item' && form.field('traveller', 'Whose bag', bag)),
    foot('Save changes', button(kind === 'item' ? 'Delete it' : 'Take off the trip', () => {
      form.forget();
      const now = store.get(id);
      if (now) remove(now);
      leave(back);
    }, { class: 'btn quiet' })),
  );
  root.append(head(kind === 'item' ? 'Change a thing' : 'Change a traveller', back), el);
  el.addEventListener('submit', (e) => {
    e.preventDefault();
    const taken = kind === 'traveller' && travellers().some((t) => t.id !== id && nameKey(t.data.name) === nameKey(v.name));
    if (!form.judge(!v[words].trim() ? { [words]: 'Enter a word or two, or delete it.' } : taken ? { name: 'Somebody on the trip has this name. Tell them apart, like Ana B.' } : {})) return;
    const { was, touched } = form.state;
    const after = clean({ ...was, [words]: v[words].trim(), ...(touched.includes('traveller') && { traveller: v.traveller }) });
    const change = changeOf(was, after);
    form.forget();
    if (change) undoable(`${after[words]} is changed.`, [store.change(store.get(id) ?? { id, kind, data: was }, change)]);
    leave(back);
  });
  return {};
}
