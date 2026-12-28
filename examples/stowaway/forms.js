// The screens where something is typed: a thing, a new one, a box, a new one.
import { openCamera, pickFiles } from './camera.js';
import { button, fitWord, h, icon, makeForm, put as fill, toast } from './page.js';
import { fromFile } from './pictures.js';
import { holds } from './places.js';
import { codeOf, pathOf, sayCode, thingsIn, thingsUnder, valueOf } from './rules.js';
import { MARKS } from './words.js';

const words = (most) => ({ text: (v) => v ?? '', value: (t) => t.trim().slice(0, most) || null });
const input = (attributes = {}) => h('input', { type: 'text', autocomplete: 'off', ...attributes });
const area = () => h('textarea', { rows: 3, dir: 'auto', maxlength: 5000 });

const plainly = (n) => new Intl.NumberFormat(navigator.language, { minimumFractionDigits: n % 1 ? 2 : 0 }).format(n);

/** The fields of a thing, with a way to fill the serial number from its barcode. */
function thingFields(app) {
  const { money } = app.look();
  const serial = input({ maxlength: 200, autocapitalize: 'characters', spellcheck: 'false' });
  return [
    { name: 'name', label: 'Name', wide: true, el: input({ maxlength: 200, dir: 'auto', enterkeyhint: 'done', autocapitalize: 'sentences', placeholder: 'Bike pump' }), ...words(200) },
    {
      name: 'qty', label: 'How many', el: input({ inputmode: 'numeric', placeholder: '1' }), text: (v) => (v === null ? '' : String(v)),
      value(t) {
        if (!t.trim()) return null;
        const n = valueOf(t, navigator.language);
        if (!Number.isInteger(n) || n > 100_000) throw new Error('Enter how many as a whole number, like 6.');
        return n;
      },
    },
    {
      name: 'value', label: `Worth each, ${app.currency()}`, el: input({ inputmode: 'decimal', placeholder: money.digits ? '12.50' : '1250' }), text: (v) => (v === null ? '' : new Intl.NumberFormat(navigator.language, { useGrouping: false, maximumFractionDigits: 2 }).format(v)),
      value(t) {
        const n = valueOf(t, navigator.language);
        if (Number.isNaN(n)) throw new Error(`Enter what one is worth as a plain amount, like ${plainly(12.5)} or ${plainly(1250)}.`);
        if (n > 100_000_000) throw new Error(`Enter at most ${plainly(100_000_000)}.`);
        return n;
      },
    },
    { name: 'serial', label: 'Serial or barcode', wide: true, el: serial, ...words(200), beside: button([icon('scan'), 'Scan'], () => app.scan({ fill: (text) => ((serial.value = text), serial.dispatchEvent(new Event('input', { bubbles: true }))) }), { 'aria-label': 'Scan its barcode' }) },
    {
      name: 'tags', label: 'Tags', wide: true, hint: 'With a comma between them', el: input({ dir: 'auto', autocapitalize: 'none', placeholder: 'winter, camping' }), text: (v) => (v ?? []).join(', '),
      value(t) {
        const tags = [...new Set(t.split(/[,،;]/).map((x) => x.trim().slice(0, 40)).filter(Boolean))];
        if (tags.length > 30) throw new Error('A thing has at most 30 tags.');
        return tags.length ? tags : null;
      },
    },
    { name: 'note', label: 'Note', wide: true, el: area(), ...words(5000) },
  ]; // prettier-ignore
}

/** One thing: its photos, where it is, and what is known of it. With `naming`, the next one without a name follows. */
export function thingPage(app, { id, naming }) {
  const { store } = app;
  const el = h('div', { class: `thing paper${naming ? ' naming' : ''}` });
  const photos = h('div', { class: 'photos' });
  const title = h('h1', { dir: 'auto' });
  const where = h('div', { class: 'where' });
  const by = h('p', { class: 'by' });
  const gone = h('div', { class: 'odd', hidden: true });
  let record = store.get(id);
  let form = null;
  let signs = {};
  let leaving = false;

  /** The things of the same round that still want a name, the ones after this first. */
  const rest = () => {
    const { tree } = app.look();
    const list = (naming === 'all' ? thingsUnder(tree, null).sort((a, b) => b.created - a.created || (a.id < b.id ? -1 : 1)) : thingsIn(tree, naming)).filter((t) => !t.data.name || t.id === id);
    const i = list.findIndex((t) => t.id === id);
    return [...list.slice(i + 1), ...list.slice(0, Math.max(0, i))];
  };
  const onward = () => {
    const [next] = rest();
    if (next) app.go(`/?thing=${next.id}&naming=${naming}`, { replace: true });
    else {
      app.back();
      toast('Everything here has a name.');
    }
  };

  async function put({ patch, was }) {
    if (!Object.keys(patch).length) return [];
    if (patch.value !== undefined && patch.value !== null) await app.setCurrency(app.currency());
    const made = await app.unlessKept(store.act([{ do: 'patch', id, patch, was }]));
    form.settle(patch); // here too, since in a naming run the page is on the next thing by now
    return made;
  }

  async function change(patch, pictures, text) {
    app.done(text, await app.unlessKept(store.act([{ do: 'patch', id, patch }], pictures)));
  }
  const held = () => store.get(id)?.data.photos ?? [];
  /** These photos, each with its size where that is known. */
  const holding = (photos, more = {}) => {
    const sizes = { ...store.get(id)?.data.sizes, ...more };
    return { photos, sizes: Object.fromEntries(photos.filter((p) => sizes[p]).map((p) => [p, sizes[p]])) };
  };
  const less = (i) => holding(held().filter((_, n) => n !== i));
  async function addPhoto(picture, i) {
    const list = held().filter((_, n) => n !== i);
    if (list.length >= 12) throw new Error('a thing has at most 12 photos.');
    list.splice(i ?? list.length, 0, picture.id);
    await change(holding(list, { [picture.id]: picture.blob.size }), [picture], i === undefined ? 'Photo added.' : 'Photo replaced.');
  }
  const take = (i) => openCamera({ into: app.nameOf(store.get(id)), one: true, keep: (picture) => addPhoto(picture, i) });
  const pick = () => pickFiles(async ([file]) => {
    try {
      await addPhoto(await fromFile(file));
    } catch (error) {
      toast(`That photo was not added: ${error.message}`);
    }
  }, { several: false }); // prettier-ignore

  function drawPhotos() {
    const ids = held();
    const sign = JSON.stringify([ids, record.data.name]);
    if (signs.photos === sign) return;
    signs.photos = sign;
    const film = h('div', { class: 'film', ...(ids.length > 1 && { tabindex: 0, role: 'group', 'aria-label': `${ids.length} photos, side by side` }) }, ids.map((p, i) => {
      const img = h('img', { alt: `Photo ${ids.length > 1 ? `${i + 1} of ${ids.length} ` : ''}of ${record.data.name ?? 'a thing with no name yet'}` });
      app.pictures.whole(img, p);
      return h('figure', {}, img, ids.length > 1 && h('figcaption', {}, `${i + 1}/${ids.length}`));
    }));
    const at = () => Math.min(ids.length - 1, Math.round(Math.abs(film.scrollLeft) / film.clientWidth));
    fill(
      photos,
      ids.length ? film : h('div', { class: 'void' }, h('p', {}, 'No photo yet.')),
      h('div', { class: 'panel' },
        button(ids.length ? 'Add' : 'Take a photo', () => take(), ids.length ? { 'aria-label': 'Add another photo' } : {}),
        button('Library', pick, { 'aria-label': 'Library: add a photo from it' }),
        ids.length > 0 && button('Retake', () => take(at()), { 'aria-label': 'Retake this photo' }),
        ids.length > 1 && button('Show first', () => {
          const i = at();
          change({ photos: [ids[i], ...ids.filter((_, n) => n !== i)] }, [], 'This photo is shown first now.');
        }),
        ids.length > 0 && button('Remove', () => change(less(at()), [], 'Photo removed.'), { 'aria-label': 'Remove this photo' })),
    ); // prettier-ignore
  }

  function drawWhere() {
    const { tree } = app.look();
    const path = pathOf(tree, record.data.box);
    const stray = tree.strays.has(id);
    const sign = JSON.stringify([path.map((b) => [b.id, b.data.name]), stray]);
    if (signs.where === sign) return;
    signs.where = sign;
    fill(
      where,
      h('p', {}, path.length ? ['In ', h('a', { href: `/?box=${path.at(-1).id}`, dir: 'auto' }, path.at(-1).data.name)] : stray ? 'The box it was in is gone.' : 'In no box'),
      button([icon('move'), 'Move'], () => app.move([id])),
    );
  }

  function build() {
    const save = h('button', { type: 'submit', class: 'main' }, 'Save');
    const foot = h('div', { class: 'row save' }, save, naming ? button('Skip', () => ((leaving = true), onward())) : button([icon('bin'), 'Delete'], () => remove(), { class: 'danger' }));
    form = makeForm(id, thingFields(app), {
      data: record.data,
      foot,
      async save(typed) {
        if (naming && !Object.keys(typed.patch).length) return; // Skip goes on without a name; a second Enter does not
        const putting = put(typed);
        // At once, while the keyboard is up: it stays up for the next one.
        if (naming) {
          leaving = true;
          onward();
        }
        const made = await putting;
        if (made.length) app.done('Saved.', made);
        else if (!naming) toast('Nothing was changed.');
      },
    });
    el.replaceChildren(photos, h('div', { class: 'sheetlike' }, title, gone, where, form.form, by));
  }
  async function remove() {
    leaving = true;
    const { box } = store.get(id).data;
    const made = await app.unlessKept(store.act([{ do: 'remove', id }]));
    form.forget();
    app.go(app.look().tree.box.has(box) ? `/?box=${box}` : '/', { replace: true });
    app.done(`${record.data.name ?? 'It'} deleted.`, made);
  }

  return {
    el,
    title: () => record?.data.name ?? 'Stowaway',
    update() {
      const now = store.get(id);
      if (!now && !record) {
        const text = store.wasRead() ? 'This thing is not here. It was deleted, or it is on another account.' : 'Reading…';
        if (el.textContent !== text) el.replaceChildren(h('p', { class: 'void' }, text));
        return 2;
      }
      record = now ?? record;
      if (!form) build();
      gone.hidden = Boolean(now);
      form.form.querySelector('.save').hidden = where.hidden = photos.hidden = !now;
      if (!now) {
        if (!gone.childElementCount)
          gone.append(
            h('p', {}, 'It was deleted on another phone while you had it open. What you changed and typed is still here.'),
            button('Put it back', async () => {
              const typed = form.read(false);
              if (!typed) return;
              const [made] = await app.unlessKept(store.revive('thing', { ...record.data, ...(await app.takeGone(id)), ...typed.patch }));
              form.forget();
              app.go(`/?thing=${made.id}`, { replace: true });
              toast('It is back.');
            }, { class: 'main' }),
          ); // prettier-ignore
        return 2;
      }
      gone.replaceChildren();
      title.textContent = app.nameOf(record);
      fitWord(title);
      title.className = record.data.name ? '' : 'unnamed';
      form.follow(record.data);
      if (naming) form.form.querySelector('.save .main').textContent = rest().length ? `Save, next (${rest().length} left)` : 'Save';
      drawPhotos();
      drawWhere();
      by.textContent = `Added ${app.several() ? `by ${app.who(record.created_by)}, ` : ''}${app.day(record.created)}${record.version > 1 ? `. Last changed ${app.several() ? `by ${app.who(record.updated_by)}, ` : ''}${app.day(record.updated)}` : ''}${record.waits ? '. Not sent yet' : ''}.`;
      return 2;
    },
    /** This phone changed the thing, here or by an undo. */
    did: (patch) => form?.settle(patch),
    known: () => form?.recall(),
    shown: () => naming && form?.form.elements.name.focus(),
    /** Left with something typed: what can be saved is, and can be taken back; the rest is kept as a draft. */
    async leave() {
      if (leaving || !form?.dirty() || !store.get(id)) return;
      const typed = form.read(true);
      if (!typed) app.left(`The change to ${app.nameOf(record)}`, form);
      if (typed) app.done('Saved.', await put(typed));
    },
  };
}

/** A thing typed in, for what has no photo. */
export function addThing(app, { in: box, text }) {
  const into = app.store.get(box);
  const form = makeForm(`new-thing-${box ?? ''}`, thingFields(app), {
    foot: h('div', { class: 'row save' }, h('button', { type: 'submit', class: 'main' }, 'Add thing')),
    async save({ patch }) {
      if (!patch.name) return form.fail('Give it a name, or go back and take its photo instead.');
      if (patch.value) await app.setCurrency(app.currency());
      const made = await app.unlessKept(app.store.act([{ do: 'create', kind: 'thing', data: { ...patch, ...(app.store.get(box) && { box }) } }]));
      form.forget();
      form.reset();
      app.go(app.store.get(box) ? `/?box=${box}&mark=${made[0].id}` : `/?mark=${made[0].id}`, { replace: true });
      app.done(`${patch.name} added.`, made);
    },
  });
  if (text && !form.dirty()) {
    form.form.elements.name.value = text;
    form.form.dispatchEvent(new Event('input'));
  }
  const el = h('div', { class: 'paper' }, h('div', { class: 'sheetlike' }, fitWord(h('h1', {}, 'New thing')), h('p', { class: 'where' }, into ? ['In ', h('b', { dir: 'auto' }, into.data.name)] : 'In no box'), form.form));
  return { el, title: () => 'New thing', known: form.recall, leave: () => form.dirty() && app.left('The new thing', form), update: () => 2, shown: () => form.form.elements.name.focus() };
}

/** Boxes to tick that stand for one field, so that a form keeps and compares them like any other: the ticked ones, in words. */
function ticks(options) {
  const el = h('input', { type: 'hidden' });
  const boxes = Object.entries(options).map(([value, label]) => h('label', { class: 'check' }, h('input', { type: 'checkbox', value }), ` ${label}`));
  const all = boxes.map((l) => l.firstChild);
  const own = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(el, 'value', {
    get: () => own.get.call(el),
    set(v) {
      own.set.call(el, v);
      for (const c of all) c.checked = v.split(' ').includes(c.value);
    },
  });
  for (const c of all) c.addEventListener('input', () => own.set.call(el, all.filter((x) => x.checked).map((x) => x.value).join(' '))); // prettier-ignore
  return { el, all: h('div', { class: 'checks' }, boxes) };
}

const boxFields = () => {
  const marks = ticks(MARKS);
  const place = ticks({ stays: 'A place that stays, like a room or a shelf' });
  return [
    { name: 'name', label: 'Name', wide: true, el: input({ maxlength: 120, dir: 'auto', enterkeyhint: 'done', autocapitalize: 'sentences', placeholder: 'Blue crate' }), text: (v) => v ?? '',
      value(t) {
        if (!t.trim()) throw new Error('Give it a name, like Blue crate or Shelf 2.');
        return t.trim();
      } },
    { name: 'marks', label: 'On its label', wide: true, el: marks.el, beside: marks.all, text: (v) => Object.keys(MARKS).filter((m) => v?.includes(m)).join(' '), value: (t) => (t ? t.split(' ') : null) },
    { name: 'stays', label: 'Box or place', wide: true, el: place.el, beside: place.all, text: (v) => (v ? 'stays' : ''), value: (t) => t === 'stays' },
    { name: 'note', label: 'Note', wide: true, el: area(), ...words(5000) },
  ]; // prettier-ignore
};
/** A place is never packed, so a box that becomes one is open. */
const opened = (patch) => (patch.stays ? { ...patch, packed: null } : patch);

export function addBox(app, { in: box }) {
  const into = app.store.get(box);
  const form = makeForm(`new-box-${box ?? ''}`, boxFields(), {
    foot: h('div', { class: 'row save' }, h('button', { type: 'submit', class: 'main' }, 'Make the box')),
    async save({ patch }) {
      if (!patch.name) {
        form.form.elements.name.focus();
        return form.fail('Give it a name, like Blue crate or Shelf 2.');
      }
      const id = crypto.randomUUID();
      const made = await app.unlessKept(app.store.act([{ do: 'create', kind: 'box', id, data: { ...opened(patch), code: app.newCode(id), ...(app.store.get(box) && { in: box }) } }]));
      form.forget();
      form.reset();
      app.go(`/?box=${id}`, { replace: true });
      app.done(`${patch.name} is made.`, made);
    },
  });
  const el = h('div', { class: 'paper' }, h('div', { class: 'sheetlike' }, fitWord(h('h1', {}, 'New box or place')), h('p', { class: 'where' }, into ? ['Inside ', h('b', { dir: 'auto' }, into.data.name)] : 'A crate, a room, a shelf: anything that holds things or other boxes.'), form.form));
  return { el, title: () => 'New box', known: form.recall, leave: () => form.dirty() && app.left('The new box', form), update: () => 2, shown: () => form.form.elements.name.focus() };
}

export function changeBox(app, { id }) {
  const { store } = app;
  const el = h('div', { class: 'paper' });
  let record = store.get(id);
  let form = null;
  const put = ({ patch, was }) => app.unlessKept(store.act([{ do: 'patch', id, patch: opened(patch), was }]));
  return {
    el,
    did: (patch) => form?.settle(patch),
    known: () => form?.recall(),
    /** As a thing: left with something typed, it is saved if it can be. */
    async leave() {
      if (!form?.dirty() || !store.get(id)) return;
      const typed = form.read(true);
      if (!typed) app.left(`The change to ${record.data.name}`, form);
      if (typed) app.done('Saved.', await put(typed));
    },
    title: () => record?.data.name ?? 'Stowaway',
    update() {
      const now = store.get(id);
      if (!now) {
        if (el.dataset.gone) return 2;
        el.dataset.gone = 'yes';
        const typed = form?.dirty() && form.read(true);
        fill(el, h('div', { class: 'void' }, h('p', {}, 'This box is not here. It was deleted.'), typed && button('Make it again with what you typed', async () => {
          const [made] = await app.unlessKept(store.revive('box', { ...record.data, ...(await app.takeGone(id)), ...typed.patch }));
          form.forget();
          app.go(`/?box=${made.id}`, { replace: true });
        }), h('a', { class: 'button', href: '/' }, 'See all boxes'))); // prettier-ignore
        return 2;
      }
      record = now;
      if (form) return (form.follow(record.data), 2);
      form = makeForm(id, boxFields(), {
        data: record.data,
        foot: h('div', { class: 'row save' }, h('button', { type: 'submit', class: 'main' }, 'Save'), button([icon('bin'), 'Delete'], () => app.removeBox(id), { class: 'danger' })),
        async save(typed) {
          const made = await put(typed);
          app.back();
          if (made.length) app.done('Saved.', made);
        },
      });
      const { sums } = app.look();
      el.replaceChildren(h('div', { class: 'sheetlike' }, h('p', { class: 'code' }, sayCode(codeOf(record))), fitWord(h('h1', {}, 'Change box')), h('p', { class: 'where' }, sums.get(id).things || sums.get(id).boxes ? `Holds ${holds(sums.get(id))}.` : 'Empty.'), form.form, h('p', { class: 'by' }, `Made ${app.several() ? `by ${app.who(record.created_by)}, ` : ''}${app.day(record.created)}.`)));
      return 2;
    },
  };
}
