// Writing cards by hand, looking over the ones an agent drafted, and the notes they are made from.
import { handroll } from '/_handroll/client.js';
import { NEW } from './schedule.js';
import { changes, filesIn, findLine, plain, sameness, typedIn } from './text.js';
import { button, cardsOf, count, dayWords, h, icon, say, sheet, sideOf, toast, wrong } from './ui.js';
import { FILES, LOOSE } from './model.js';
import { decide } from './unsaved.js';

const HALF = 'swot.half'; // a card or notes half written, kept until they are saved
const half = {
  read(key) {
    try {
      return JSON.parse(localStorage.getItem(`${HALF}.${key}`));
    } catch {
      return null;
    }
  },
  keep(key, value) {
    try {
      if (value) localStorage.setItem(`${HALF}.${key}`, JSON.stringify(value));
      else localStorage.removeItem(`${HALF}.${key}`);
    } catch {}
  },
};

/** A picture or a sound as Handroll shows it in a page: any other kind of picture is drawn again as a PNG. */
export async function fit(blob) {
  if (!blob.type.startsWith('image/') || /^image\/(jpeg|png|webp|gif|avif)$/.test(blob.type)) return blob;
  const url = URL.createObjectURL(blob);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(4, 1200 / Math.max(img.naturalWidth || 300, img.naturalHeight || 300));
    const canvas = Object.assign(document.createElement('canvas'), { width: Math.max(1, (img.naturalWidth || 300) * scale), height: Math.max(1, (img.naturalHeight || 300) * scale) });
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise((resolve) => canvas.toBlob((b) => resolve(b ?? blob), 'image/png'));
  } finally {
    URL.revokeObjectURL(url);
  }
}
/** A moving GIF stays one; any other picture is made no larger than a card can show. */
export const upload = async (blob, kind) => (await handroll.files.put(await fit(blob), { kind, ...(blob.type !== 'image/gif' && { resize: 1600 }) })).id;

/** The line of the notes a card came from, or nothing for a card that has none. */
export function sourceOf(app, card, always = false) {
  const note = card.note && app.store.get(card.note);
  if (!card.from) return always && !card.replaces ? h('p', { class: 'warn' }, 'No line from your notes with this one. Check it before you keep it.') : null;
  if (note && !findLine(note.data.text, card.from)) return h('p', { class: 'warn' }, `This line is not in your notes: “${card.from}”`);
  return h('p', { class: 'from' }, h('small', {}, note ? 'From your notes' : 'From notes since deleted'), h('mark', {}, card.from));
}

/** The deck new cards go to: the one used last, else the first. */
export function usual(app) {
  const last = half.read('deck');
  return app.model.decks.find((d) => d.id === last && d.id !== LOOSE)?.id ?? app.model.decks.find((d) => d.id !== LOOSE)?.id ?? null;
}
export async function makeDeck(app, name) {
  const decks = app.store.list('deck');
  const { id } = await app.store.create('deck', { name: name.trim().slice(0, 80), ink: decks.length % 6 });
  return id;
}

/** A choice of deck, with a place to name a new one. `read()` gives its id, made on the way when it is new. */
function deckField(app, chosen) {
  const decks = app.model.decks.filter((d) => d.id !== LOOSE);
  const name = h('input', { id: 'newDeck', maxlength: 80, placeholder: 'Portuguese', autocomplete: 'off' });
  const naming = h('div', { class: 'naming' }, h('label', { for: 'newDeck' }, 'Name of the new deck'), name);
  const select = h('select', { id: 'deckOf' }, decks.map((d) => h('option', { value: d.id, selected: d.id === chosen }, d.name)), h('option', { value: '' }, 'A new deck…'));
  const turn = () => (naming.hidden = select.value !== '');
  select.addEventListener('change', () => (turn(), !naming.hidden && name.focus()));
  if (!chosen) select.value = '';
  turn();
  const el = h('div', { class: 'field' }, decks.length > 0 && [h('label', { for: 'deckOf' }, 'Deck'), select], naming);
  return {
    el,
    async read() {
      if (select.value) return select.value;
      const wanted = name.value.trim() || 'My cards';
      const id = decks.find((d) => d.name.toLowerCase() === wanted.toLowerCase())?.id ?? (await makeDeck(app, wanted));
      if (![...select.options].some((o) => o.value === id)) select.prepend(h('option', { value: id }, wanted));
      select.value = id;
      if (!select.isConnected) naming.before(h('label', { for: 'deckOf' }, 'Deck'), select);
      turn();
      return id;
    },
  };
}

const fileAt = ({ id }) => handroll.files.url(id);

/** One side to write: its words, and the pictures and sounds on it. */
function sideField(label, name, text, kind, example, busy) {
  const area = h('textarea', { id: name, rows: 2, maxlength: 7000, placeholder: example, dir: 'auto' });
  area.value = typedIn(text);
  let files = filesIn(text).map((f) => ({ ...f }));
  const held = h('span', { class: 'row' });
  const pick = (what, accept) => {
    const input = h('input', { type: 'file', accept, hidden: true });
    input.addEventListener('change', async () => {
      const [file] = input.files;
      if (!file) return;
      busy(1);
      try {
        files.push({ kind: what, id: await upload(file, kind) });
      } catch (error) {
        toast(wrong(error));
      }
      busy(-1);
      draw();
    });
    return [input, button([icon('plus'), what === 'picture' ? 'Picture' : 'Sound'], () => input.click())];
  };
  const draw = () => {
    held.replaceChildren(
      ...files.map((f) => {
        const address = fileAt(f);
        return h(
          'span',
          { class: 'held' },
          f.kind === 'picture' ? h('img', { src: address, alt: '' }) : h('audio', { controls: true, src: address }),
          button(icon('close'), () => ((files = files.filter((x) => x !== f)), draw()), { class: 'off', 'aria-label': `Take off the ${f.kind}` }),
        );
      }),
    );
    area.dispatchEvent(new Event('input', { bubbles: true }));
  };
  draw();
  const before = [typedIn(text), files.map((f) => f.id).join()].join('|');
  return {
    area,
    el: h('div', { class: 'field' }, h('label', { for: name }, label), area, h('div', { class: 'row' }, pick('picture', 'image/*'), pick('sound', 'audio/*'), held)),
    read() {
      // Untouched, its pictures stay where they were among the words.
      if ([area.value.trim(), files.map((f) => f.id).join()].join('|') === before) return text;
      return [area.value.trim(), ...files.map((f) => `[${f.kind}:${f.id}]`)].filter(Boolean).join('\n');
    },
    clear() {
      area.value = '';
      files = [];
      draw();
    },
  };
}

/** The sheet for a card: a new one, one of the deck, or a draft. */
export function editCard(app, id, { deck } = {}) {
  const { store, model } = app;
  const card = id && (model.byId.get(id) ?? model.cards.find((c) => c.id === id) ?? model.drafts.find((c) => c.id === id));
  if (id && !card) return;
  const kept = card ? null : half.read('card');
  let uploading = 0;
  const save = h('button', { type: 'submit', class: 'go wide' }, card ? 'Save card' : 'Add card');
  const busy = (n) => {
    uploading += n;
    save.disabled = uploading > 0;
    save.textContent = uploading ? 'Sending the file…' : card ? 'Save card' : 'Add card';
  };
  const kind = card?.pack ? 'extra' : 'card';
  const front = sideField('Question', 'front', card?.front ?? kept?.front ?? '', kind, 'Capital of Australia?', busy);
  const back = sideField('Answer', 'back', card?.back ?? kept?.back ?? '', kind, 'Canberra', busy);
  const where = deckField(app, card ? (card.deck === LOOSE ? null : card.deck) : (deck ?? usual(app)));
  const error = h('p', { class: 'error', role: 'alert' });
  let warned = ''; // a question the person was told they have, and may still add
  const change = (fn) => store.edit(card.record, (data) => (card.pack ? { ...data, cards: data.cards.map((c) => (c.key === card.id ? fn(c) : c)) } : fn(data)));
  /** A record names the files its text does, each once. */
  const named = (data) => ({ ...data, files: filesOf([data]) });

  const form = h(
    'form',
    {
      novalidate: true,
      async onsubmit(e) {
        e.preventDefault();
        const [f, b] = [front.read(), back.read()];
        error.textContent = '';
        for (const [side, text, words] of [[front, f, 'Write a question, or add a picture.'], [back, b, 'Write the answer, or add a picture.']]) {
          side.area.removeAttribute('aria-invalid');
          if (text) continue;
          side.area.setAttribute('aria-invalid', 'true');
          error.textContent = words;
          side.area.focus();
          return;
        }
        if (filesOf([{ front: f, back: b }]).length > FILES) {
          error.textContent = `A card holds up to ${FILES} pictures and sounds. Take some off.`;
          return;
        }
        save.disabled = true;
        try {
          const to = await where.read();
          half.keep('deck', to);
          if (card) {
            const open = store.unsaved().length;
            const next = changes({ front: card.front, back: card.back, deck: card.deck }, { front: f, back: b, deck: to });
            if (card.pack) {
              const before = new Set(filesOf([card]));
              await holdFiles(app, card, filesOf([{ front: f, back: b }]).filter((id) => !before.has(id)));
              await store.edit(card.record, (data) => {
                if (!data.cards.some((c) => c.key === card.id)) throw new Error('This card was deleted on another device.');
                return { ...data, cards: data.cards.map((c) => (c.key === card.id ? { ...c, ...next, ...(next.deck === data.deck && { deck: undefined }) } : c)) };
              });
            } else await store.edit(card.record, (data) => named({ ...data, ...next }));
            box.close();
            return store.unsaved().length > open ? decide(app) : toast('Saved.');
          }
          model.refresh(); // the card added a moment ago is one to compare with
          const have = model.cards.find((c) => c.deck === to && c.asks === sameness(f));
          if (have && have.same === `${sameness(f)}\n${sameness(b)}`) {
            error.textContent = 'You have this card already.';
            return;
          }
          if (have && warned !== f) {
            warned = f;
            error.textContent = `You have a card that asks this. Its answer is “${plain(have.back).slice(0, 80)}”. Tap again to add this one too.`;
            return;
          }
          await store.create('card', named({ deck: to, front: f, back: b, state: 'live' }));
          half.keep('card', null);
          front.clear();
          back.clear();
          front.area.focus();
          toast(`Added to ${store.get(to).data.name}. Write the next one.`);
        } catch (failure) {
          error.textContent = wrong(failure);
        } finally {
          save.disabled = false;
        }
      },
      oninput: () => !card && half.keep('card', front.area.value || back.area.value ? { front: front.area.value, back: back.area.value } : null),
    },
    card?.from && sourceOf(app, card),
    front.el,
    back.el,
    where.el,
    card?.card && h('p', { class: 'soft small' }, standing(card, app.today())),
    error,
    h(
      'div',
      { class: 'foot' },
      card && button('Delete', () => (box.close(), removeCard(app, card)), { class: 'drop' }),
      card?.card &&
        button(card.state === 'paused' ? 'Ask again' : 'Pause', async () => {
          const paused = card.state === 'paused';
          box.close();
          try {
            await change((c) => ({ ...c, state: paused ? 'live' : 'paused' }));
            toast(paused ? 'It is asked again.' : 'Paused: it is not asked until you say so.', () => change((c) => ({ ...c, state: paused ? 'paused' : 'live' })));
          } catch (failure) {
            toast(wrong(failure));
          }
        }),
      save,
    ),
  );
  const box = sheet(card ? 'Fix card' : 'New card', form);
  if (!card) front.area.focus();
}

function standing({ card, state, double }, today) {
  if (double) return 'Another card says the same, so this one is not asked.';
  if (state === 'paused') return 'Paused: it is not asked.';
  if (card.phase === NEW) return 'New: not asked yet.';
  const missed = card.misses ? ` Missed ${count(card.misses, 'time', 'times')}.` : '';
  return `Asked next ${card.due === null ? 'today' : dayWords(card.due, today)}.${missed}`;
}

/** Takes a card out of its record, the whole record when it is alone in it. Gives the way back, or null when there is none. */
async function takeOut({ store }, card) {
  if (!card.pack) return store.remove(card.record);
  let [held, at] = [null, 0];
  await store.edit(card.record, (data) => {
    at = data.cards.findIndex((c) => c.key === card.id);
    held = data.cards[at];
    return { ...data, cards: data.cards.filter((c) => c.key !== card.id) };
  });
  return () => store.edit(card.record, (data) => (!held || data.cards.some((c) => c.key === card.id) ? data : { ...data, cards: data.cards.toSpliced(at, 0, held) }));
}

const filesOf = (cards) => [...new Set(cards.flatMap((c) => filesIn(c.front, c.back)).map((f) => f.id))];

/**
 * Has the files added to a card of a pack held by a record of their own. The pack may name as many as a record can, and a
 * file no record names is swept away. The card stays where it is, so its change is one change of one record. A second try
 * after a failure finds the files held and does not name them again.
 */
async function holdFiles({ store }, card, ids) {
  const held = new Set([...(store.get(card.record).data.files ?? []), ...store.list('extra').flatMap((r) => r.data.files)]);
  const loose = ids.filter((id) => !held.has(id));
  if (loose.length) await store.create('extra', { card: card.id, files: loose });
}

/** Deletes a card, and says so with a way back. */
export async function removeCard(app, card, words = 'Deleted.') {
  try {
    if (card.pack && !app.store.get(card.record)?.data.cards.some((c) => c.key === card.id)) return toast('It was deleted already.');
    toast(words, await takeOut(app, card));
  } catch (error) {
    toast(wrong(error));
  }
}

// ---- drafts ----

const busyWith = new Set(); // drafts decided on, whose saving is on its way

/** Keeps a draft, and what it is a better version of goes. Gives the way back, or null when the old card cannot return yet. */
async function keep(app, draft) {
  const again = () => app.store.edit(draft.id, (data) => ({ ...data, state: 'draft', ...(draft.replaces && { replaces: draft.replaces }) }));
  await app.store.edit(draft.id, (data) => ({ ...data, state: 'live', replaces: undefined }));
  const old = draft.replaces && app.model.cards.find((c) => c.id === draft.replaces);
  if (!old) return again;
  const back = await takeOut(app, old);
  return back && (async () => (await back(), again()));
}

export function drafts(app) {
  const { model, store } = app;
  const list = model.drafts.filter((d) => !busyWith.has(d.id));
  const sure = list.filter((d) => !d.like && !d.replaces && d.from && !sourceOf(app, d).matches('.warn'));
  const decide = async (ids, work) => {
    for (const id of ids) busyWith.add(id);
    app.render();
    try {
      await work();
    } catch (error) {
      toast(wrong(error));
    }
    for (const id of ids) busyWith.delete(id);
    app.render();
  };
  const one = (draft) => {
    const old = draft.replaces && model.cards.find((c) => c.id === draft.replaces);
    return h(
      'article',
      { class: 'card draft' },
      h('header', {}, h('span', {}, model.deckOf.get(draft.deck)?.name ?? ''), old && h('span', {}, 'A better version')),
      sideOf(draft.front),
      sideOf(draft.back, { class: 'reply' }),
      old && h('p', { class: 'from' }, h('small', {}, `Instead of this card, missed ${count(old.card.misses, 'time', 'times')}`), `${old.front} / ${old.back}`),
      sourceOf(app, draft, true),
      draft.like && h('p', { class: 'warn' }, 'You have a card that asks this already.'),
      h(
        'footer',
        {},
        button('Drop', () => decide([draft.id], async () => toast('Dropped.', await store.remove(draft.id)))),
        button('Fix', () => editCard(app, draft.id)),
        button('Keep', () => decide([draft.id], async () => {
          toast('Kept.', await keep(app, draft));
        }), { class: 'go' }),
      ),
    );
  };
  const bar =
    sure.length > 1 &&
    button(sure.length === list.length ? `Keep all ${say(list.length)}` : `Keep the ${say(sure.length)} with nothing to check`, () =>
      decide(
        sure.map((d) => d.id),
        async () => {
          for (const d of sure) await keep(app, d);
          toast(`${cardsOf(sure.length)} kept.`, async () => {
            for (const d of sure) await store.edit(d.id, (data) => ({ ...data, state: 'draft' }));
          });
        },
      ), { class: 'go' });
  return {
    title: 'New cards to look over',
    body: list.length
      ? [h('p', {}, 'Your agent wrote these. Each shows the line it came from. Nothing is asked until you keep it.'), list.map(one)]
      : [h('p', {}, 'Nothing to look over. When your agent has made cards from your notes, they wait here for your yes.'), button('See your notes', () => app.go('notes', true))],
    bar,
  };
}

// ---- notes ----

export function writeNotes(app, given = '') {
  const kept = half.read('note');
  const area = h('textarea', { id: 'noteText', rows: 8, maxlength: 40000, placeholder: 'Paste a page from a lesson, a book or your own notes.', dir: 'auto', oninput: () => half.keep('note', area.value ? { text: area.value } : null) });
  area.value = [kept?.text, given].filter(Boolean).join('\n\n');
  const where = deckField(app, usual(app));
  const save = h('button', { type: 'submit', class: 'go wide' }, 'Save notes');
  const error = h('p', { class: 'error', role: 'alert' });
  const box = sheet(
    'Hand over notes',
    h(
      'form',
      {
        novalidate: true,
        async onsubmit(e) {
          e.preventDefault();
          if (!area.value.trim()) {
            error.textContent = 'Paste or write some notes first.';
            return area.focus();
          }
          save.disabled = true; // a second tap would save them twice
          try {
            const deck = await where.read();
            await app.store.create('note', { text: area.value.trim(), deck, state: 'new' });
            half.keep('note', null);
            box.close();
            app.go('notes');
            askAgent(app);
          } catch (failure) {
            error.textContent = wrong(failure);
          }
          save.disabled = false;
        },
      },
      h('div', { class: 'field' }, h('label', { for: 'noteText' }, 'Your notes'), area),
      where.el,
      error,
      h('div', { class: 'foot' }, save),
    ),
  );
  area.focus();
}

/** What to say to the agent. An app cannot start one, so the person does. */
export function askAgent(app) {
  const text = `Look after my Handroll app ${app.name} (${app.slug}). Its file agent.json says how: set it up that way, then make cards from the notes that wait there.`;
  const copy = button('Copy this', async () => {
    try {
      await navigator.clipboard.writeText(text);
      copy.textContent = 'Copied. Paste it to your agent';
    } catch {
      copy.textContent = 'Hold the words above to copy them';
    }
  }, { class: 'go wide' });
  const box = sheet('Ask your agent', h('p', {}, 'Say this to the assistant that made your Handroll apps. Once it has done it, it can go on by itself: cards from new notes, and a reminder at the hour you choose.'), h('p', { class: 'say' }, text), h('div', { class: 'foot' }, copy));
  copy.focus();
  return box;
}

export function notes(app) {
  const { model, store } = app;
  const made = (note) => [...model.cards, ...model.drafts].filter((c) => c.note === note.id);
  const open = (note) => {
    const cards = made(note);
    // The lines that became cards are marked where they stand.
    const spans = cards.map((c) => c.from && findLine(note.text, c.from)).filter(Boolean).sort((a, b) => a[0] - b[0]);
    const words = [];
    let at = 0;
    for (const [from, to] of spans) {
      if (from < at) continue;
      words.push(note.text.slice(at, from), h('mark', {}, note.text.slice(from, to)));
      at = to;
    }
    words.push(note.text.slice(at));
    const box = sheet(
      'Notes',
      note.reply && h('p', {}, h('strong', {}, 'Your agent: '), note.reply),
      cards.length > 0 && h('p', { class: 'small' }, `The marked lines are on ${cardsOf(cards.length)}.`),
      h('p', { class: 'whole', dir: 'auto' }, words),
      h(
        'div',
        { class: 'foot' },
        button('Delete notes', async () => {
          box.close();
          try {
            toast('Notes deleted. Their cards stay.', await store.remove(note.id));
          } catch (error) {
            toast(wrong(error));
          }
        }, { class: 'drop wide' }),
        note.state === 'done' &&
          button('Go over them again', async () => {
            box.close();
            try {
              await store.edit(note.id, (data) => ({ ...data, state: 'new' }));
              askAgent(app);
            } catch (error) {
              toast(wrong(error));
            }
          }, { class: 'wide' }),
      ),
    );
  };
  const line = (note) => {
    const n = made(note).length;
    const state = note.state === 'new' ? (n ? 'Your agent has more to do on this one' : 'Waits for your agent') : (note.reply ?? (n ? cardsOf(n) : 'No cards from this one'));
    return h('li', {}, button([h('span', { dir: 'auto' }, note.title ?? note.text.slice(0, 160)), h('span', { class: 'when' }, n ? cardsOf(n) : ''), h('span', { class: 'reply' }, state)], () => open(note)));
  };
  const waiting = model.notes.filter((n) => n.state === 'new').length;
  return {
    title: 'Notes',
    body: [
      h('p', {}, 'Hand over what you are learning. Your agent turns it into cards and shows the line each one came from.'),
      waiting > 0 && h('div', { class: 'strip ink' }, h('p', {}, `${count(waiting, 'note waits', 'notes wait')} for your agent.`), button('Ask it now', () => askAgent(app))),
      model.notes.length > 0 && h('ul', { class: 'cards' }, model.notes.map(line)),
      reminders(app),
    ],
    bar: button([icon('plus'), 'Hand over notes'], () => writeNotes(app), { class: 'go' }),
  };
}

/** The switch for notifications on this device. */
function reminders(app) {
  const el = h('div', { class: 'strip plain' }, h('p', {}, 'Reminders'));
  const draw = (state) => {
    if (state === 'unsupported') {
      const phone = /iPhone|iPad/.test(navigator.userAgent);
      return el.replaceChildren(h('p', {}, phone ? 'For reminders, add Swot to your Home Screen and open it from there.' : 'This browser has no notifications.'));
    }
    if (state === 'blocked') return el.replaceChildren(h('p', {}, 'Notifications are blocked for this app. Your browser’s site settings allow them again.'));
    const on = state === 'on';
    const words = on ? 'Reminders reach this device. Your agent sends them: tell it at what hour.' : 'A reminder when cards are waiting, at the hour you tell your agent.';
    const turn = async () => {
      try {
        app.push = handroll.push[on ? 'disable' : 'enable']();
        draw(await app.push);
      } catch (error) {
        app.push = null;
        toast(wrong(error));
      }
    };
    el.replaceChildren(h('p', {}, words), button(on ? 'Turn off' : 'Turn on', turn));
  };
  app.push ??= handroll.push.status().catch(() => 'unsupported');
  app.push.then(draw);
  return el;
}
