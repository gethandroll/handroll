// Packing: a list for each traveller and one they share. One thing is one record, so two people can tick at once.
import { button, fit, h, icon, redraw, toast } from '/page.js';
import { LISTS } from '/lists.js';
import { linesOf, newThings } from '/rules.js';
import { draft, items, keep, leadsTo, personName, saveDraft, shared, store, travellers, undoable } from '/state.js';

const OPEN = 'jaunt.bag';

export function packScreen(root) {
  let bag = keep.get(OPEN) ?? '';
  const top = h('div');
  const list = h('div');
  const start = h('div');
  const input = h('textarea', { rows: 1, id: 'things', placeholder: 'Sun cream', enterkeyhint: 'done', maxlength: 8000 });
  const grow = () => {
    input.rows = Math.min(8, Math.max(1, input.value.split('\n').length));
  };
  input.value = draft('pack')?.text ?? '';
  grow();
  input.addEventListener('input', () => {
    grow();
    saveDraft('pack', input.value ? { text: input.value, at: Date.now() } : null);
  });

  /** A thing whose traveller is gone is on the shared list, where somebody sees it. */
  const inBag = (id) => {
    const known = new Set(travellers().map((t) => t.id));
    return items().filter((i) => (known.has(leadsTo(i.data.traveller)) ? leadsTo(i.data.traveller) : '') === id);
  };
  const add = (texts) => {
    const fresh = newThings(texts, inBag(bag));
    const ops = fresh.map((text) => store.create('item', { text, traveller: bag }));
    const twice = texts.length - fresh.length;
    if (ops.length) undoable(`${ops.length} ${ops.length === 1 ? 'thing' : 'things'} added${twice ? `, ${twice} already there` : ''}.`, ops);
    else if (twice) toast('Already on this list.', null, '', 3000);
  };
  const form = h('form', { class: 'quick pad' }, h('label', { for: 'things' }, 'Add things, a line for each'), h('div', { class: 'row' }, input, h('button', { type: 'submit', class: 'btn solid' }, 'Add')));
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const texts = linesOf(input.value);
    if (!texts.length) return input.focus();
    add(texts);
    input.value = '';
    grow();
    saveDraft('pack', null);
  });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return;
    e.preventDefault();
    form.requestSubmit();
  });
  root.append(top, form, list, start);

  const tick = (id) => {
    const item = items().find((i) => i.id === id);
    if (!item) return;
    const by = store.me()?.id ?? 'owner';
    store.change(item, { patch: { ticked: item.data.ticked ? null : by }, was: { ticked: item.data.ticked ?? null } });
  };
  return {
    update() {
      const people = travellers();
      bag = leadsTo(bag);
      if (bag && !people.some((t) => t.id === bag)) bag = '';
      const here = inBag(bag);
      const left = here.filter((i) => !i.data.ticked).length;
      const all = items().filter((i) => !i.data.ticked).length;
      const tab = (id, name) => {
        const n = inBag(id).filter((i) => !i.data.ticked).length;
        return button([name, h('small', {}, inBag(id).length ? (n ? String(n) : 'all in') : '')], () => {
          bag = id;
          keep.set(OPEN, id);
          this.update();
        }, { class: 'tab', 'aria-pressed': String(id === bag), 'data-key': `bag-${id}` });
      };
      redraw(
        top,
        h(
          'div',
          { class: 'poster t-trip pack' },
          h('div', { class: 'field' }, h('h1', {}, 'Packing'), fit(h('p', { class: 'giant' }, here.length && !left ? icon('tick') : String(left)), String(left), { most: 44, cap: '11rem' }), h('p', { class: 'count' }, !here.length ? 'Nothing on this list yet' : left ? `left to pack${all > left ? `, ${all} on all lists` : ''}` : all ? `All in this bag. ${all} left on other lists` : 'Everything is packed')),
          h('div', { class: 'tabs', role: 'group', 'aria-label': 'Whose list' }, tab('', 'Shared'), people.map((t) => tab(t.id, t.data.name))),
        ),
      );
      redraw(
        list,
        h(
          'ul',
          { class: 'things' },
          here.map((i) =>
            h(
              'li',
              { class: i.data.ticked ? 'in' : null },
              button([h('span', { class: 'box' }, i.data.ticked && icon('tick')), h('span', { class: 'grow' }, i.data.text, i.data.ticked && shared() && h('small', {}, personName(i.data.ticked === 'owner' ? null : i.data.ticked)))], () => tick(i.id), { class: 'thing', role: 'checkbox', 'aria-checked': String(!!i.data.ticked), 'data-key': i.id }),
              h('a', { class: 'more', href: `#item/${i.id}`, 'aria-label': `Change ${i.data.text}` }, h('span', {}, '⋯')),
            ),
          ),
        ),
      );
      redraw(
        start,
        h(
          'section',
          { class: 'pad' },
          h('h2', {}, 'Start from a list'),
          h('p', { class: 'hint' }, `They go on ${bag ? `${people.find((t) => t.id === bag)?.data.name}’s list` : 'the shared list'}, without what is there already.`),
          h('div', { class: 'row' }, Object.keys(LISTS).map((name) => button(name, () => add(LISTS[name]), { class: 'btn quiet' }))),
        ),
      );
    },
  };
}
