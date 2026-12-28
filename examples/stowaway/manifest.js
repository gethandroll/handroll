// The manifest: what a box, or everything, holds and is worth, on paper, as a spreadsheet and on labels.
import { canShare, print, save } from './label.js';
import { button, count, fitWord, h, toast } from './page.js';
import { boxesIn, codeOf, fileName, listCsv, sayCode, sorted, thingsIn, thingsUnder, under, wayOf, worth } from './rules.js';
import { photoWords } from './places.js';

const isoDay = (time) => {
  const d = new Date(time);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export function manifest(app, { id }) {
  const el = h('div', { class: 'paper bill' });
  let sign = '';
  const box = () => (id ? app.look().tree.box.get(id) : null);
  const title = () => box()?.data.name ?? 'Everything';
  const things = () => thingsUnder(app.look().tree, id || null);
  const file = () => new File([listCsv(app.look().tree, things(), { currency: app.currency(), digits: app.look().money.digits, day: isoDay })], `${fileName('stowaway', title(), isoDay(Date.now()))}.csv`, { type: 'text/csv' });

  /** The list as a page for an insurer or a mover: every thing with where it is. */
  function printList() {
    const { tree, money, sums } = app.look();
    const sum = sums.get(id || null);
    const rows = sorted(tree, things()).map((t) => [wayOf(tree, t.data.box), t]);
    print(fileName('manifest', title()), 'list', [
      h('h1', {}, title()),
      h('p', {}, `${app.day(Date.now())}. ${count(sum.things, 'thing')}, ${count(sum.boxes, 'box', 'boxes')}${sum.worth ? `, worth ${money.say(sum.worth)}` : ''}.`),
      h('table', {},
        h('thead', {}, h('tr', {}, ['Place', 'Thing', 'Serial or barcode', 'How many', 'Worth'].map((t) => h('th', {}, t)))),
        h('tbody', {}, rows.map(([way, t]) => h('tr', {}, h('td', {}, way || 'In no box'), h('td', {}, app.nameOf(t)), h('td', {}, t.data.serial ?? ''), h('td', {}, t.data.qty ?? 1), h('td', {}, t.data.value === undefined ? '' : money.say(worth(t, money.digits))))))),
    ]); // prettier-ignore
  }

  function currencyField() {
    const names = new Intl.DisplayNames(undefined, { type: 'currency' });
    const now = app.currency();
    const all = [...new Set([now, ...(Intl.supportedValuesOf?.('currency') ?? ['EUR', 'GBP', 'USD'])])].sort();
    const select = h('select', { id: 'currency' }, all.map((c) => h('option', { value: c }, `${c}, ${names.of(c)}`)));
    select.value = now;
    select.addEventListener('change', async () => {
      app.done(`Values are in ${select.value} now. The numbers stay as they were typed.`, await app.unlessKept(app.setCurrency(select.value)));
    });
    return h('div', { class: 'field' }, h('label', { for: 'currency' }, 'Values are in'), select);
  }

  /** What was deleted on this phone, each time as one, to put back. */
  function deletedLately() {
    const all = app.store.deleted();
    if (!all.length) return null;
    const words = ({ records }) => {
      const name = (r) => r.data.name ?? 'A thing with no name';
      const [first, ...rest] = [...records.filter((r) => r.kind === 'box'), ...records.filter((r) => r.kind !== 'box')];
      return `${name(first)}${rest.length ? ` and ${rest.length} more` : ''}`;
    };
    return h('section', {}, h('h2', {}, 'Deleted on this phone'), h('ul', { class: 'bin' }, all.slice(0, 20).map((g) =>
      h('li', {}, h('p', {}, h('b', { dir: 'auto' }, words(g)), h('small', {}, app.day(g.at))), button('Put back', () => app.putBack(g.group), { 'aria-label': `Put back ${words(g)}` })))),
      h('p', { class: 'hint' }, 'What was deleted on another phone is put back there, or by the owner in Handroll.')); // prettier-ignore
  }

  return {
    el,
    title: () => `Manifest, ${title()}`,
    update() {
      const { store } = app;
      const { tree, sums, money, from } = app.look();
      const sum = sums.get(id || null);
      if (!sum || (!store.wasRead() && !from.size)) {
        el.replaceChildren(h('p', { class: 'void' }, store.wasRead() ? 'This box is not here. It was deleted.' : 'Your boxes are not on this phone yet.'));
        return 2;
      }
      const inner = boxesIn(tree, id || null);
      const here = thingsIn(tree, id || null);
      const now = JSON.stringify([title(), sum, app.currency(), store.wasRead(), app.several(), inner.map((b) => [b.id, b.data.name, codeOf(b), sums.get(b.id)]), here.length, photoWords(things()), !id && store.deleted().map((g) => g.group)]);
      if (now === sign) return 2;
      sign = now;
      const line = (href, code, name, s) => h('tr', {}, h('td', { class: 'code' }, code), h('th', { scope: 'row', dir: 'auto' }, href ? h('a', { href }, name) : name), h('td', {}, s.things), h('td', {}, s.worth ? money.say(s.worth) : ''));
      const boxes = id ? under(tree, id) : tree.order;
      const csv = file();
      const loose = here.reduce((s, t) => ({ things: s.things + 1, worth: s.worth + worth(t, money.digits) }), { things: 0, worth: 0 });
      const photos = photoWords(things());
      el.replaceChildren(h('div', { class: 'sheetlike' },
        h('div', { class: 'bars', 'aria-hidden': 'true' }),
        fitWord(h('h1', { dir: 'auto' }, title())),
        h('dl', { class: 'facts' },
          h('div', {}, h('dt', {}, 'Things'), h('dd', {}, sum.things)),
          sum.pieces !== sum.things && h('div', {}, h('dt', {}, 'Pieces'), h('dd', {}, sum.pieces)),
          h('div', {}, h('dt', {}, 'Boxes'), h('dd', {}, sum.boxes)),
          sum.places > 0 && h('div', {}, h('dt', {}, 'Places'), h('dd', {}, sum.places)),
          h('div', {}, h('dt', {}, 'No name'), h('dd', {}, sum.unnamed)),
          h('div', { class: 'worth' }, h('dt', {}, 'Worth'), fitWord(h('dd', {}, sum.worth ? money.say(sum.worth) : 'No values yet')))),
        sum.priced > 0 && sum.priced < sum.things && h('p', { class: 'hint' }, `${count(sum.things - sum.priced, 'thing')} ${sum.things - sum.priced === 1 ? 'has' : 'have'} no value yet and ${sum.things - sum.priced === 1 ? 'is' : 'are'} not in this sum.`),
        inner.length || here.length ? h('table', {},
          h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Code'), h('th', { scope: 'col' }, 'Box'), h('th', { scope: 'col' }, 'Things'), h('th', { scope: 'col' }, 'Worth'))),
          h('tbody', {}, inner.map((b) => line(`/?list=${b.id}`, sayCode(codeOf(b)), b.data.name, sums.get(b.id))), here.length ? line(id ? `/?box=${id}` : '/', '', id ? 'Right in it' : 'In no box', loose) : null)) : null,
        h('div', { class: 'row' },
          button('Save spreadsheet', () => save(file()), { class: 'main', disabled: !sum.things }),
          canShare(csv) && button('Share spreadsheet', () => navigator.share({ files: [file()] }).catch((e) => e.name !== 'AbortError' && toast('It could not be shared from here. Save it instead.'))),
          button('Print list', printList, { disabled: !sum.things }),
          boxes.length > 0 && button(`Print ${count(boxes.length, 'label')}`, () => app.label(boxes))),
        !id && currencyField(),
        !id && photos && h('section', {}, h('h2', {}, 'Room for photos'), h('p', {}, `${photos} of the 500 MB that all your Handroll apps share. Photos of deleted things take room until they leave Handroll’s trash, and are not counted here.`)),
        !id && deletedLately(),
        !id && sum.unnamed > 0 && h('section', {}, h('h2', {}, 'Names'), h('p', {}, `${count(sum.unnamed, 'thing')} ${sum.unnamed === 1 ? 'has' : 'have'} no name yet. Your agent can list them. It can name one only if it is able to open the photo, which many chats are not.`), h('div', { class: 'row' }, h('a', { class: 'button', href: '/?find=&text=unnamed' }, 'See them')))));
      return 2;
    },
  }; // prettier-ignore
}
