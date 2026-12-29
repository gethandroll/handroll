// The screens you walk through: everything there is, one box with what is in it, and the search.
import { $, button, count, fitWord, h, icon, measure, put, sync } from './page.js';
import { boxesFor, boxesIn, codeOf, isPacked, photoBytes, placeOf, readCode, sayCode, search, thingsIn, thingsUnder } from './rules.js';
import { MARKS } from './words.js';

/** Which of the three paints a box wears: by its code, so it is the same on every phone and after a move. */
export const toneOf = (box) => [...codeOf(box)].reduce((n, c) => n + c.charCodeAt(0), 0) % 3;
export const holds = ({ things, pieces, boxes, places }) =>
  [things ? count(things, 'thing') : '', pieces !== things && pieces ? count(pieces, 'piece') : '', boxes ? count(boxes, 'box', 'boxes') : '', places ? count(places, 'place') : ''].filter(Boolean).join(', ') || 'Empty';

const toggle = (app, id) => () => {
  if (!app.picked.delete(id)) app.picked.add(id);
  app.render();
};
/** A link that opens something, or while choosing a button that takes it or leaves it. */
const opener = (app, id, href, attributes, ...children) =>
  app.picked
    ? h('button', { type: 'button', 'aria-pressed': String(app.picked.has(id)), onclick: toggle(app, id), ...attributes }, children)
    : h('a', { href, ...attributes }, children);

/** Two phones put each in the other while apart. */
const ringWords = (tree, b) => (tree.rings.get(b.id).length > 1 ? `It and ${tree.box.get(b.data.in).data.name} are inside each other` : 'It was put inside itself');

/**
 * Whether it is a place or a box is asked where it matters, once: of what holds boxes, since a garage stays and a crate of
 * albums is packed.
 */
function askStays(app, b) {
  const say = (stays, words) => async () => app.done(words, await app.unlessKept(app.store.act([{ do: 'patch', id: b.id, patch: { stays } }])));
  return h('div', { class: 'odd' }, h('p', {}, 'Does ', h('b', { dir: 'auto' }, b.data.name), ' stay where it is, like a room or a shelf, or does it move with what is in it?'),
    h('div', { class: 'row' }, button('It stays', say(true, `${b.data.name} is a place that stays.`)), button('It moves', say(false, `${b.data.name} is a box that moves.`)))); // prettier-ignore
}

/** The boxes in a place, each as the side of a container. */
function drawBoxes(app, el, boxes, { marked } = {}) {
  const { sums, covers, tree, money } = app.look();
  const signOf = (b) => [b.data.name, codeOf(b), isPacked(tree, b), b.waits, sums.get(b.id), covers.get(b.id), money.say(100), app.picked && app.picked.has(b.id), marked === b.id, tree.rings.has(b.id) && ringWords(tree, b), tree.strays.has(b.id), b.data.marks];
  sync(el, boxes, signOf, (b) => {
    const sum = sums.get(b.id);
    const code = sayCode(codeOf(b));
    return h('li', { class: `crate tone${toneOf(b)}${marked === b.id ? ' marked' : ''}` },
      opener(app, b.id, `/?box=${b.id}`, {},
        h('span', { class: 'side' },
          h('span', { class: 'code' }, code),
          fitWord(h('strong', { dir: 'auto' }, b.data.name)),
          h('span', { class: 'holds' }, holds(sum), sum.worth ? `, ${money.say(sum.worth)}` : ''),
          (b.data.marks?.length || b.waits) && h('span', { class: 'marks' }, b.data.marks?.map((m) => h('span', {}, MARKS[m])), b.waits && h('span', { class: 'waits' }, 'Not sent yet')),
          tree.rings.has(b.id) && h('span', { class: 'odd' }, ringWords(tree, b)),
          tree.strays.has(b.id) && h('span', { class: 'odd' }, 'The place it was in is gone')),
        h('span', { class: 'peek' }, covers.get(b.id).map((id) => app.pictures.small(id)), isPacked(tree, b) && h('span', { class: 'sealed' }, h('b', {}, 'Packed')))));
  }); // prettier-ignore
}

/** Things as their pictures, edge to edge. One without a picture is its name. */
function drawWall(app, el, things, { marked, href = (t) => `/?thing=${t.id}` } = {}) {
  const { tree } = app.look();
  sync(el, things, (t) => [t.data.name, t.data.photos?.[0], t.data.qty, t.waits, app.picked && app.picked.has(t.id), marked === t.id, tree.strays.has(t.id), href(t)], (t) => {
    const { name, photos, qty } = t.data;
    return h('li', { class: `tile${photos?.length ? '' : ' bare'}${marked === t.id ? ' marked' : ''}` },
      opener(app, t.id, href(t), { 'aria-label': `${name ?? (photos?.length ? 'Not named yet' : 'No name, no photo')}${qty === undefined || qty === 1 ? '' : `, ×${qty}`}${t.waits ? ', not sent yet' : ''}` },
        photos?.length ? app.pictures.small(photos[0]) : null,
        (name || !photos?.length) && (photos?.length ? (el) => el : fitWord)(h('span', { class: 'name', dir: 'auto' }, name ?? 'No name, no photo')),
        qty !== undefined && qty !== 1 && h('b', { class: 'qty' }, `×${qty}`),
        t.waits && h('i', { class: 'dot', title: 'Not sent yet' })));
  }); // prettier-ignore
}

const chooser = (app) => button('Choose', () => ((app.picked = new Set()), app.render()));
/** Forgets what is chosen and no longer there. */
function prune(app) {
  if (app.picked) for (const id of app.picked) if (!app.store.get(id)) app.picked.delete(id);
}
/** Brings the thing somebody looked for into view. */
const showMark = (el, id) => () => {
  const found = [...el.querySelectorAll('.marked')].find((li) => li.dataset.key === id);
  found?.scrollIntoView({ block: 'center' });
  found?.querySelector('a')?.focus({ preventScroll: true });
};

/** Two eyes in a dark gap: what a box shows while nothing is in it. */
const eyes = () => h('div', { class: 'eyes', 'aria-hidden': 'true' }, h('i'), h('i'));

/** Instead of an empty list, while nothing was read yet or the reading failed. */
function unread(app) {
  const { failed } = app.store.status;
  if (!failed) return h('div', { class: 'void' }, eyes(), h('p', {}, 'Reading your boxes…'));
  return h('div', { class: 'void' }, eyes(), h('p', {}, failed.status === 401 ? 'Sign in to see your boxes.' : 'Your boxes could not be read, and this phone has none kept yet.'), button('Try again', () => app.reload(), { class: 'main' }));
}

// These two are in the page from the start, before anything is read; the words for an empty app show only after a reading.
const title = document.querySelector('h1');
const nothing = $('empty');

export function home(app, { mark }) {
  measure(title);
  const strip = h('a', { href: '/?list', class: 'strip' });
  const packed = h('div', { class: 'packed', hidden: true });
  const asked = h('div', { class: 'asked', hidden: true });
  const unnamed = h('span');
  const naming = h('a', { href: '/?find=&text=unnamed', class: 'plank', hidden: true }, unnamed, icon('on'));
  const loose = h('ul', { class: 'wall' });
  const looseHead = h('h2');
  const looseBar = h('div', { class: 'head' }, looseHead);
  const boxes = h('ul', { class: 'stack' });
  const boxHead = h('div', { class: 'head' }, h('h2', {}, 'Boxes and places'));
  const blank = h('div');
  const add = h('a', { href: '/?add=box', class: 'plank add' }, icon('add'), 'New box or place');
  const el = h('div', { class: 'home' }, h('div', { class: 'hero' }, title, h('div', { class: 'tape' })), strip, packed, asked, naming, blank, looseBar, loose, boxHead, boxes, add);
  let state = '';
  return {
    el,
    update() {
      const { store } = app;
      const { tree, sums, money } = app.look();
      prune(app);
      const all = sums.get(null);
      const known = store.wasRead() || store.all().size > 0;
      const empty = known && !all.things && !tree.order.length;
      strip.hidden = !known || empty;
      put(strip, h('span', {}, h('b', {}, all.things), all.things === 1 ? ' thing' : ' things'), h('span', {}, h('b', {}, all.boxes), all.boxes === 1 ? ' box' : ' boxes'), all.places ? h('span', {}, h('b', {}, all.places), all.places === 1 ? ' place' : ' places') : null, all.worth ? h('span', {}, h('b', {}, money.say(all.worth))) : null, h('span', { class: 'more' }, 'Manifest'));
      const done = tree.order.filter((b) => isPacked(tree, b)).length;
      packed.hidden = !done;
      packed.style.setProperty('--part', `${(100 * done) / (all.boxes || 1)}%`);
      packed.replaceChildren(h('span', {}, `${done} of ${count(all.boxes, 'box', 'boxes')} packed`));
      naming.hidden = !all.unnamed;
      const [open] = done ? tree.unsaid : [];
      asked.hidden = !open;
      if (open && asked.dataset.sign !== JSON.stringify([open, tree.box.get(open).data.name])) {
        asked.dataset.sign = JSON.stringify([open, tree.box.get(open).data.name]);
        asked.replaceChildren(askStays(app, tree.box.get(open)));
      }
      unnamed.textContent = `${count(all.unnamed, 'thing')} not named yet`;

      const next = known ? (empty ? 'empty' : 'some') : store.status.failed ? `failed ${store.status.failed.status}` : 'reading';
      if (state !== next) {
        state = next;
        nothing.hidden = next !== 'empty';
        blank.replaceChildren(
          ...(next === 'some' ? [] : next === 'empty'
            ? [nothing]
            : [unread(app)]),
        ); // prettier-ignore
      }
      const free = thingsIn(tree, null);
      looseBar.hidden = loose.hidden = !free.length;
      looseHead.textContent = `${count(free.length, 'thing')} in no box`;
      if (free.length && looseBar.children.length === 1) looseBar.append(chooser(app));
      drawWall(app, loose, free, { marked: mark });
      boxHead.hidden = !tree.order.length;
      add.hidden = next !== 'some';
      drawBoxes(app, boxes, boxesIn(tree, null), { marked: mark });
      return 0;
    },
    shown: mark && showMark(el, mark),
  };
}

export function boxPage(app, { id, mark }) {
  const el = h('div', { class: 'box' });
  let shown = null; // the box drawn, or why there is none
  let parts = null;

  function build(box) {
    parts = {
      head: h('div', { class: 'top' }),
      inner: h('ul', { class: 'stack' }),
      wallHead: h('div', { class: 'head' }),
      wall: h('ul', { class: 'wall' }),
      blank: h('div'),
      sign: null,
    };
    el.replaceChildren(parts.head, parts.inner, parts.wallHead, parts.blank, parts.wall);
    shown = box.id;
  }

  function drawHead(box) {
    const { tree, sums, money } = app.look();
    const sum = sums.get(box.id);
    const here = thingsIn(tree, box.id).length;
    const code = sayCode(codeOf(box));
    const twins = boxesFor(tree, codeOf(box)).filter((b) => b.id !== box.id);
    const sign = JSON.stringify([box.data, code, sum, here, box.waits, twins.map((b) => b.id), tree.rings.get(box.id)?.map((r) => tree.box.get(r).data.name), tree.strays.has(box.id), money.say(100), tree.places.has(box.id), tree.unsaid.includes(box.id), Boolean(app.picked)]);
    if (sign === parts.sign) return;
    parts.sign = sign;
    const act = async (patch, words) => app.done(words, await app.unlessKept(app.store.act([{ do: 'patch', id: box.id, patch }])));
    const ring = tree.rings.get(box.id);
    const place = tree.places.has(box.id);
    const packed = isPacked(tree, box);
    const big = h('p', { class: 'code fills', 'aria-label': `Code ${[...code].join(' ')}` }, code);
    measure(big);
    parts.head.style.setProperty('--wide', big.style.getPropertyValue('--wide'));
    put(
      parts.head,
      big,
      h('div', { class: `tape${packed ? ' on' : ''}` }, packed && h('span', {}, 'Packed')),
      fitWord(h('h1', { dir: 'auto' }, box.data.name)),
      h('a', { class: 'strip', href: `/?list=${box.id}` },
        h('span', {}, h('b', {}, sum.things), sum.things === 1 ? ' thing' : ' things'),
        sum.pieces !== sum.things && h('span', {}, h('b', {}, sum.pieces), sum.pieces === 1 ? ' piece' : ' pieces'),
        sum.boxes > 0 && h('span', {}, h('b', {}, sum.boxes), sum.boxes === 1 ? ' box' : ' boxes'),
        sum.places > 0 && h('span', {}, h('b', {}, sum.places), sum.places === 1 ? ' place' : ' places'),
        sum.worth > 0 && h('span', {}, h('b', {}, money.say(sum.worth))),
        h('span', { class: 'more' }, 'Manifest')),
      box.data.marks?.length ? h('p', { class: 'marks' }, box.data.marks.map((m) => h('span', {}, MARKS[m]))) : null,
      box.data.note && h('p', { class: 'note', dir: 'auto' }, box.data.note),
      tree.unsaid.includes(box.id) && askStays(app, box),
      ring && h('div', { class: 'odd' }, h('p', {}, ring.length > 1 ? `These boxes were each put inside the other, perhaps on two phones at once: ${ring.map((r) => tree.box.get(r).data.name).join(', ')}. Say where this one is and the rest follows.` : 'This box was put inside itself. Say where it is.'),
        h('div', { class: 'row' }, button('It is in no other box', () => act({ in: null }, `${box.data.name} is at the top now.`)), button('Move it', () => app.move([box.id])))),
      tree.strays.has(box.id) && h('p', { class: 'odd' }, 'The place this box was in is gone. Move it to where it is now.'),
      twins.length ? h('div', { class: 'odd' }, h('p', {}, `Another box has this code too: ${twins.map((b) => b.data.name).join(', ')}. Their labels still open the right one, but the code alone does not.`),
        button('Give this box a new code', () => act({ code: app.newCode(box.id) }, 'It has a new code. Print its label again.'))) : null,
      !app.picked && h('div', { class: 'panel' },
        place ? null : packed
          ? button('Unpack', () => act({ packed: null }, `${box.data.name} is open.`))
          : button('Pack', () => act({ packed: true }, `${box.data.name} is packed.`)),
        button('Label', () => app.label([box])),
        button('Move', () => app.move([box.id])),
        h('a', { class: 'button', href: `/?change=${box.id}` }, 'Change')),
    ); // prettier-ignore
  }

  /** A label whose box was deleted: says so, and brings the box back or makes it again, as its code is still on the label. */
  async function findLost(lost) {
    const { store } = app;
    const code = readCode(id);
    const own = id.length < 9 ? store.deleted().flatMap((g) => g.records).find((r) => r.kind === 'box' && codeOf(r) === code) : null; // prettier-ignore
    const was = await store.trashed(own?.id ?? id);
    if (!el.contains(lost) || was?.record.kind !== 'box') return;
    const { record, group } = was;
    const { tree } = app.look();
    const [again] = tree.order.filter((b) => codeOf(b) === codeOf(record));
    if (again) return app.go(`/?box=${again.id}`, { replace: true }); // it was made again, under the code of this label
    const { name } = record.data;
    lost.replaceChildren(`“${name}” was deleted${record.deleted ? `, ${app.day(record.deleted)}` : ' on this phone'}.`);
    lost.after(
      group
        ? button('Put it back', () => app.putBack(group), { class: 'main' })
        : button(`Make it again as ${sayCode(codeOf(record))}`, async () => {
            const { in: inside, packed, ...data } = record.data;
            const [made] = await app.unlessKept(store.act([{ do: 'create', kind: 'box', data: { ...data, code: codeOf(record), ...(tree.box.has(inside) && { in: inside }) } }]));
            app.go(`/?box=${made.id}`, { replace: true });
            app.done(`${name} is made again. Its old label opens it.`, [made]);
          }, { class: 'main' }),
    ); // prettier-ignore
  }

  return {
    el,
    title: () => app.look().tree.box.get(shown)?.data.name ?? 'Stowaway',
    update() {
      const { store } = app;
      const { tree } = app.look();
      prune(app);
      const found = boxesFor(tree, id);
      if (found.length !== 1) {
        const why = found.length ? `twins ${found.map((b) => b.id)}` : store.wasRead() ? 'none' : `unread ${store.status.failed?.status}`;
        if (shown === why) return 0;
        shown = why;
        const list = h('ul', { class: 'stack' });
        const lost = h('p', {}, 'No box here has this label or link.');
        if (!found.length && store.wasRead()) findLost(lost);
        el.replaceChildren(
          ...(found.length
            ? [h('div', { class: 'void' }, h('h1', {}, sayCode(readCode(id))), h('p', {}, 'Two boxes were given this code on two phones. Which one is it?')), list]
            : store.wasRead()
              ? [h('div', { class: 'void' }, eyes(), h('h1', {}, 'No such box'), lost, button('Scan or type a code', () => app.scan()), h('a', { class: 'button', href: '/' }, 'See all boxes'))]
              : [unread(app)]),
        ); // prettier-ignore
        if (found.length) drawBoxes(app, list, found);
        return 0;
      }
      const [box] = found;
      if (shown !== box.id) build(box);
      drawHead(box);
      const inner = boxesIn(tree, box.id);
      const things = thingsIn(tree, box.id);
      drawBoxes(app, parts.inner, inner, { marked: mark });
      const unnamed = things.filter((t) => !t.data.name).length;
      const wallSign = JSON.stringify([things.length, unnamed, Boolean(app.picked), inner.length]);
      if (parts.wallHead.dataset.sign !== wallSign) {
        parts.wallHead.dataset.sign = wallSign;
        parts.wallHead.hidden = !things.length && !inner.length;
        // The line stands over what it counts.
        if (inner.length && !things.length) parts.inner.before(parts.wallHead);
        else parts.inner.after(parts.wallHead);
        put(parts.wallHead,
          h('h2', {}, !inner.length ? count(things.length, 'thing') : things.length ? `${count(things.length, 'thing')} right here` : `${count(inner.length, 'box', 'boxes')} inside`),
          h('div', { class: 'row' },
            unnamed && !app.picked ? h('a', { class: 'button', href: `/?thing=${things.find((t) => !t.data.name).id}&naming=${box.id}` }, `Name ${unnamed}`) : null,
            !app.picked && chooser(app)),
        ); // prettier-ignore
        parts.blank.replaceChildren(...(things.length || inner.length ? [] : [h('div', { class: 'void' }, eyes(), h('p', {}, h('b', {}, 'Empty.'), ' Take photos of what goes in, one after another. Names can wait.'))]));
      }
      drawWall(app, parts.wall, things, { marked: mark });
      return toneOf(box);
    },
    shown: mark && showMark(el, mark),
  };
}

const MANY = 60;
export function findPage(app, { id, text }) {
  const field = h('input', { type: 'search', id: 'findText', autocomplete: 'off', enterkeyhint: 'search', 'aria-label': 'Find by name, note, tag, box or code' });
  field.value = id ?? '';
  let only = text === 'unnamed' ? 'unnamed' : null;
  let all = false;
  const chips = h('div', { class: 'row chips' });
  const said = h('p', { class: 'said', role: 'status' });
  const list = h('ul', { class: 'hits' });
  const wall = h('ul', { class: 'wall' });
  const more = h('div', { class: 'row' });
  const el = h('div', { class: 'find' }, h('h1', { class: 'unseen' }, 'Find'), h('form', { class: 'seek', role: 'search' }, field), chips, said, more, list, wall);
  const stay = () => history.replaceState(history.state, '', `/?find=${encodeURIComponent(field.value)}${only ? `&text=${only}` : ''}`);
  field.form.addEventListener('submit', (e) => {
    e.preventDefault();
    field.blur(); // the keyboard goes, and the hits have the screen
  });
  field.addEventListener('input', () => {
    only = null;
    all = false;
    stay();
    draw();
  });
  let last = '';
  function draw() {
    const { tree, sums } = app.look();
    const unnamed = sums.get(null).unnamed;
    const seen = JSON.stringify([field.value, only, all, unnamed]);
    const same = last === seen && draw.from === app.look().from;
    if (same) return;
    last = seen;
    draw.from = app.look().from;
    const pick = (what) => () => {
      only = only === what ? null : what;
      field.value = '';
      all = false;
      stay();
      draw();
    };
    chips.replaceChildren(
      button(`Not named yet (${unnamed})`, pick('unnamed'), { 'aria-pressed': String(only === 'unnamed') }),
      button(`Not packed yet (${tree.order.filter((b) => !b.data.packed && !tree.places.has(b.id)).length})`, pick('open'), { 'aria-pressed': String(only === 'open') }),
    );
    const nameless = only === 'unnamed' ? thingsUnder(tree, null).filter((t) => !t.data.name).sort((a, b) => b.created - a.created) : [];
    const hits = only === 'open' ? tree.order.filter((b) => !b.data.packed && !tree.places.has(b.id)) : only ? [] : search(tree, field.value);
    drawWall(app, wall, nameless);
    const typed = field.value.trim();
    said.textContent = only === 'unnamed' ? (nameless.length ? `${count(nameless.length, 'thing')} with no name.` : 'Everything has a name.')
      : only === 'open' ? `${count(hits.length, 'box', 'boxes')} not packed yet.`
      : !typed ? 'Type a name, a note, a tag, a box or its code.' : hits.length ? count(hits.length, 'hit') : `Nothing matches “${typed}”.`; // prettier-ignore
    more.replaceChildren(
      ...(nameless.length ? [h('a', { class: 'button main', href: `/?thing=${nameless[0].id}&naming=all` }, 'Name them one by one')] : []),
      ...(!only && typed && !hits.length ? [button('Clear', () => ((field.value = ''), stay(), draw(), field.focus()))] : []),
    );
    sync(list, all ? hits : hits.slice(0, MANY), (r) => [r.data.name, r.data.photos?.[0], placeOf(tree, r).map((b) => b.data.name), r.kind === 'box' && [codeOf(r), sums.get(r.id)]], (r) => {
      const place = placeOf(tree, r);
      const in_ = place.at(-1)?.id;
      const href = r.kind === 'box' ? `/?box=${r.id}` : `${in_ ? `/?box=${in_}&` : '/?'}mark=${r.id}`;
      return h('li', {}, h('a', { href },
        r.kind === 'box' ? h('span', { class: `chip tone${toneOf(r)}` }, sayCode(codeOf(r))) : h('span', { class: 'chip' }, r.data.photos?.length ? app.pictures.small(r.data.photos[0]) : null),
        h('span', { class: 'words' }, h('strong', { dir: 'auto' }, app.nameOf(r)), h('small', { dir: 'auto' }, place.map((b) => b.data.name).join(' > ') || (r.kind === 'box' ? 'At the top' : 'In no box')), r.kind === 'box' && h('small', {}, holds(sums.get(r.id))))));
    }); // prettier-ignore
    if (!all && hits.length > MANY) more.append(button(`Show all ${hits.length}`, () => ((all = true), draw())));
  }
  return { el, title: () => 'Find', update: () => (draw(), 0), shown: () => !field.value && !only && field.focus() };
}

/** What the photos of some things take, in words that hold: only sizes that were written down are counted. */
export function photoWords(things) {
  const { bytes, unknown } = photoBytes(things);
  if (!bytes && !unknown) return null;
  const mb = bytes / 1e6;
  const size = `About ${new Intl.NumberFormat(undefined, { maximumFractionDigits: mb < 10 ? 1 : 0 }).format(mb)} MB`;
  return `${size}${unknown ? `, and ${count(unknown, 'thing')} with photos whose size is not known here` : ''}`;
}
