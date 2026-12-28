import { handroll } from '/_handroll/client.js';
import { bring } from './bring.js';
import { askAgent, drafts, editCard, makeDeck, notes, writeNotes } from './edit.js';
import bigFont from './font-big.js';
import textFont from './font-text.js';
import { INKS, LOOSE, createModel } from './model.js';
import { NEW, ahead, clearedOn, dayFrom, dayOf, isoOf, morningAfter, newADay } from './schedule.js';
import { openShelf, openStore } from './store.js';
import { study, week } from './study.js';
import { changes, named, plain } from './text.js';
import { decide, unsavedStrip } from './unsaved.js';
import { $, button, cardsOf, count, dayWords, h, icon, say, sheet, toast, wrong } from './ui.js';

/** Ten to begin with, for a person who wants to see it work before writing one. */
const TASTE = [
  ['Australia', 'Canberra'],
  ['Turkey', 'Ankara'],
  ['Canada', 'Ottawa'],
  ['Brazil', 'Brasília'],
  ['Switzerland', 'Bern'],
  ['New Zealand', 'Wellington'],
  ['Morocco', 'Rabat'],
  ['Vietnam', 'Hanoi'],
  ['Kazakhstan', 'Astana'],
  ['Pakistan', 'Islamabad'],
];

let round = null; // the study going on
let only = null; // the cards of the round just finished, to practise
let failure = null;
let stale = false; // the records changed since the model read them
let signedOut = false;
let queued = 0;

const store = await openStore(handroll, {
  shelf: await openShelf(),
  storage: (() => {
    try {
      return localStorage;
    } catch {
      return null;
    }
  })(),
  locks: navigator.locks,
  changed(error) {
    failure = error ?? null;
    stale = true;
    soon();
  },
  sent: () => showSync(),
  trouble: (error) => toast(wrong(error)),
});
const model = createModel(store);

const app = {
  store,
  model,
  name: 'Swot',
  slug: location.hostname.split('--')[0],
  now: () => Date.now(),
  today: () => dayOf(Date.now()),
  at: () => route()[0],
  /** Opens a screen. `instead`: in place of this one, so that going back skips it. */
  go(to, instead) {
    if (route().join('/') === to) return render();
    history[instead ? 'replaceState' : 'pushState'](null, '', `#/${to}`);
    open();
  },
  render: () => render(),
  /** Practises these cards, instead of the screen that asked for it. */
  repeat(deck, ids) {
    only = ids;
    history.replaceState(null, '', `#/practise${deck ? `/${deck}` : ''}`);
    open();
  },
  edit: (id) => editCard(app, id),
  /** Whether the person asked for everything at once today, after a break. */
  allToday: () => localStorage.getItem('swot.all') === String(dayOf(Date.now())),
  sessionDone: saveProgress,
};
const route = () => location.hash.replace(/^#\/?/, '').split('/');

// ---- drawing ----

let drawing = 0;
/** Draws again once things have settled. During a round the cards are read again only when nobody is tapping. */
function soon() {
  clearTimeout(drawing);
  drawing = setTimeout(
    () => {
      if (stale) model.refresh();
      stale = false;
      if (round) round.changed();
      else render(true);
      showSync();
    },
    round ? 400 : 16,
  );
}

const PAGES = { '': home, deck, notes, drafts, bring };

const seen = new WeakMap(); // which state of the records a place was drawn from: its buttons act on that
/** Puts elements in a place. `quiet`: not when nothing changed and they would look the same, so that a tap on its way still finds its button. */
function fill(place, elements, quiet) {
  const next = h('div', {}, elements);
  if (quiet && seen.get(place) === store.changes() && next.innerHTML === place.innerHTML) return;
  seen.set(place, store.changes());
  // Whoever goes by keyboard or by ear stays where they were: at the button now in the place of the one they pressed.
  const at = reachable(place).indexOf(document.activeElement);
  place.replaceChildren(...next.childNodes);
  if (at >= 0) (reachable(place)[at] ?? reachable(place).at(-1) ?? $('view')).focus({ preventScroll: true });
}
const reachable = (place) => [...place.querySelectorAll('button:not(:disabled), input, a[href]')];

function render(quiet = false) {
  if (stale) model.refresh();
  stale = false;
  const [name, id] = route();
  if (round) return;
  const main = $('view');
  const first = !name && store.ready() && !model.decks.length && !model.cards.length && !model.notes.length && !model.gone.length;
  $('empty').hidden = !first;
  document.body.dataset.at = name || 'home';
  if (first) {
    main.replaceChildren();
    $('bar').replaceChildren();
    return;
  }
  if (!store.ready()) {
    $('bar').replaceChildren();
    main.replaceChildren(
      failure
        ? h('div', {}, h('p', {}, failure.code === 'offline' ? 'Swot opens with no signal once it has been opened with one.' : wrong(failure)), button('Try again', () => ((failure = null), render(), store.load())))
        : h('p', { role: 'status' }, 'Getting your cards…'),
    );
    return;
  }
  const page = (PAGES[name] ?? home)(app, id);
  if (!page) return app.go('', true);
  const typed = document.activeElement?.id === 'find' ? document.activeElement.selectionStart : null;
  fill(main, [page.title && h('div', { class: 'back' }, button(icon('back'), () => app.go(''), { class: 'bare', 'aria-label': 'Back to your decks' }), h('h2', {}, page.title)), page.body], quiet);
  fill($('bar'), [page.bar], quiet);
  if (typed !== null && $('find')) {
    $('find').focus();
    $('find').setSelectionRange(typed, typed);
  }
}

function open() {
  const [name, id, how] = route();
  round?.end();
  round = null;
  for (const box of document.querySelectorAll('dialog[open]')) box.close();
  if ((name === 'study' || name === 'practise') && store.ready()) {
    if (stale) model.refresh();
    stale = false;
    $('empty').hidden = true;
    $('bar').replaceChildren();
    $('toast').replaceChildren();
    document.body.dataset.at = 'study';
    model.plan({ at: app.now(), day: app.today(), all: app.allToday() });
    round = study(app, { deck: id || null, practise: name === 'practise', eager: how === 'new', only });
    only = null;
    return;
  }
  render();
  $('view').focus({ preventScroll: true });
  scrollTo(0, 0);
}
addEventListener('popstate', open);

/** What is on this device and not yet sent, and whether there is a connection. */
function showSync() {
  const n = Math.max(store.unsent(), 0);
  $('sync').textContent = signedOut ? '' : n + queued > 0 && !navigator.onLine ? 'Kept here until you are online' : !navigator.onLine ? 'Offline' : n + queued > 0 ? 'Sending…' : '';
  $('notices').replaceChildren(
    ...[
      unsavedStrip(app),
      signedOut && h('div', { class: 'strip ink' }, h('p', {}, 'This device is signed out. Your answers are safe here and are sent once you sign in.'), h('a', { class: 'button', href: '/install' }, 'Sign in')),
    ].filter(Boolean),
  );
}

// ---- the first screen ----

const about = (n) => {
  const minutes = Math.max(1, Math.round((n * 9) / 60));
  return `About ${count(minutes, 'minute', 'minutes')}`;
};

/** A number as large as fits on one line, however long it is and however large the text. */
function big(text) {
  const el = h('span', { class: 'count num' }, text);
  el.style.setProperty('--long', Math.max(2, text.length));
  return el;
}

function home() {
  const [at, day] = [app.now(), app.today()];
  const now = model.plan({ at, day, all: app.allToday() });
  const cards = model.asked();
  const coming = model.coming(day, now);
  handroll.badge.set(Math.min(9999, now.total));
  const next = coming.findIndex((n) => n > 0);
  const later = cards.reduce((least, { card }) => (card.due > day && card.due < least ? card.due : least), Infinity);
  const parts = [now.review.length + now.learning.length && `${say(now.review.length + now.learning.length)} to repeat`, now.fresh.length && `${say(now.fresh.length)} new`].filter(Boolean).join(', ');
  const poster = now.total
    ? button(h('div', { class: 'card' }, big(say(now.total)), h('p', {}, now.total === 1 ? 'card today' : 'cards today'), h('p', {}, `${parts}. ${about(now.total)}.`)), () => app.go('study'), { class: 'poster' })
    : h('div', { class: 'poster' }, h('div', { class: 'card' }, h('span', { class: 'count word' }, cards.length ? (now.behind ? 'Done today.' : 'All done.') : 'No cards.'), h('p', {}, !cards.length ? (model.drafts.length ? 'Keep some of the new ones below.' : 'Add one, or hand over notes.') : later === Infinity && next < 0 ? 'Nothing is waiting.' : `Next: ${next >= 0 ? `${cardsOf(coming[next])} ${dayWords(day + 1 + next, day)}` : `a card ${dayWords(later, day)}`}.`)));
  const waiting = model.notes.filter((n) => n.state === 'new').length;
  return {
    body: h(
      'div',
      { class: 'home' },
      h(
        'div',
        {},
        poster,
        now.behind &&
          h(
            'div',
            { class: 'strip ink' },
            h('p', {}, app.allToday() ? 'You are doing all of them today.' : `${say(now.behind.waiting)} are waiting from earlier days. At ${say(now.behind.pace)} a day ${now.behind.until === null ? 'they would not be cleared in two years' : `they are cleared ${dayWords(now.behind.until, day)}`}. ${now.held ? `${cardsOf(now.held)} not seen yet ${now.held === 1 ? 'waits' : 'wait'} until then.` : ''}${now.behind.short.length ? ` That is too late for ${now.behind.short.map((id) => model.deckOf.get(id).name).join(' and ')}: choose a faster pace, or what waits will not all be asked in time.` : ''}`),
            button('Change pace', choosePace),
          ),
        now.crowded.length > 0 && h('div', { class: 'strip ink' }, h('p', {}, `${now.crowded.map((id) => model.deckOf.get(id).name).join(' and ')}: not all new cards can be seen before the day.`)),
        model.drafts.length > 0 && button([h('b', {}, count(model.drafts.length, 'new card', 'new cards')), h('span', {}, 'From your notes, for you to look over')], () => app.go('drafts'), { class: 'slab blue' }),
        waiting > 0 && h('div', { class: 'strip plain' }, h('p', {}, `${count(waiting, 'note waits', 'notes wait')} for your agent.`), h('button', { type: 'button', class: 'go', onclick: () => askAgent(app) }, 'Ask it now')),
      ),
      h(
        'div',
        {},
        h('ul', { class: 'decks' }, model.decks.map((d) => deckRow(d, at, day))),
        week(coming, day),
        h('div', { class: 'links' }, button('All cards', () => app.go('deck/all')), button('Notes', () => app.go('notes')), button('Bring in a deck', () => app.go('bring')), model.gone.length > 0 && button(`Deleted decks`, deletedDecks)),
      ),
    ),
    bar: [
      button([icon('plus'), 'Add'], add),
      now.total ? button(`Study ${say(now.total)}`, () => app.go('study'), { class: 'go' }) : model.drafts.length ? button(`Look over ${say(model.drafts.length)}`, () => app.go('drafts'), { class: 'go' }) : model.again(null, day).length ? button('Practise', () => app.go('practise'), { class: 'go' }) : button('Hand over notes', () => writeNotes(app), { class: 'go' }),
    ],
  };
}

function deckRow(d, at, day) {
  const now = model.plan({ at, day, all: app.allToday(), deck: d.id, quick: true });
  const { cards } = model.standing(d.id);
  const drafts = model.drafts.filter((c) => c.deck === d.id).length;
  const due = now.review.length + now.learning.length;
  const words = now.total ? [due && `${say(due)} to repeat`, now.fresh.length && `${say(now.fresh.length)} new`].filter(Boolean).join(', ') : drafts ? `${cardsOf(drafts)} to look over` : cards ? `${cardsOf(cards)}, ${now.put_off > 0 ? `${say(now.put_off)} put off to later days` : 'none due'}` : 'No cards yet';
  const days = model.daysTo(d, day);
  return h(
    'li',
    { class: INKS[d.ink] ?? 'pink' },
    button([h('b', { dir: 'auto' }, d.name), h('span', { class: 'num' }, days === null ? words : `${words}. ${days === 0 ? 'Today is the day' : count(days, 'day left', 'days left')}`)], () => app.go(`deck/${d.id}`), { class: 'open' }),
    now.total > 0 && button(say(now.total), () => app.go(`study/${d.id}`), { class: 'start num', 'aria-label': `Study ${cardsOf(now.total)} of ${d.name}` }),
  );
}

function add() {
  const act = (label, about, ink, run) => button([h('b', {}, label), h('span', {}, about)], () => (box.close(), run()), { class: `slab ${ink}` });
  const [name, id] = route();
  const box = sheet(
    'Add',
    act('Write a card', 'A question and its answer', 'pink', () => editCard(app, null, { deck: name === 'deck' && id !== LOOSE && id !== 'all' ? id : undefined })),
    act('Hand over notes', 'Your agent makes the cards', 'blue', () => writeNotes(app)),
    act('Bring in a deck', 'From Anki, Quizlet or a spreadsheet', 'violet', () => app.go('bring')),
  );
}

/** How fast to catch up after a break, each pace with the day it ends. */
function choosePace() {
  const day = app.today();
  const now = model.plan({ at: app.now(), day });
  if (!now.behind) return;
  const cards = model.asked();
  const { waiting } = now.behind;
  const done = cards.filter((c) => c.card.reviewed === day).length;
  const paces = [...new Set([now.behind.pace, 30, 50, 80, 120, 200])].sort((a, b) => a - b).filter((p) => p < waiting + done);
  const choose = async (work) => {
    box.close();
    try {
      await work();
    } catch (error) {
      toast(wrong(error));
    }
    render();
  };
  const set = (a_day) => async () => {
    localStorage.removeItem('swot.all');
    const [kept] = store.list('pace');
    if (kept) await store.edit(kept.id, () => ({ a_day }));
    else await store.create('pace', { a_day });
  };
  const box = sheet(
    'How fast?',
    h('p', {}, `${say(waiting)} are waiting. The ones you are most likely to still know come first.`),
    h(
      'div',
      { class: 'choices' },
      paces.map((p) => {
        const until = clearedOn(cards, day, p, { doneToday: done, decks: model.deckOf });
        return button([h('span', {}, `${say(p)} a day`), h('span', {}, until === null ? 'never quite cleared' : `cleared ${dayWords(until, day)}`)], () => choose(set(p)), { 'aria-pressed': String(!app.allToday() && p === now.behind.pace) });
      }),
      button([h('span', {}, `All ${say(waiting)} today`), h('span', {}, about(waiting).toLowerCase())], () => choose(async () => localStorage.setItem('swot.all', String(day))), { 'aria-pressed': String(app.allToday()) }),
    ),
  );
}

// ---- a deck ----

const PAGE = 60;
let find = { deck: null, text: '', shown: PAGE };

function deck(_, id) {
  const whole = id === 'all'; // every deck's cards, to look through
  const d = whole ? { name: 'All cards' } : model.decks.find((x) => x.id === id);
  if (!d) return null;
  if (find.deck !== id) find = { deck: id, text: '', shown: PAGE };
  const day = app.today();
  const now = model.plan({ at: app.now(), day, all: app.allToday(), deck: whole ? null : id });
  const all = whole ? model.cards : model.cards.filter((c) => c.deck === id);
  const { cards, fresh, known } = model.standing(whole ? null : id);
  const held = !whole && fresh > 0 && !now.fresh.length && now.behind;
  const wanted = find.text.trim().toLowerCase();
  const list = wanted ? all.filter((c) => `${plain(c.front)} ${plain(c.back)}`.toLowerCase().includes(wanted)) : all;
  const when = (c) => (c.double ? 'double' : c.state === 'paused' ? 'paused' : c.card.phase === NEW ? 'new' : c.card.due === null ? 'today' : c.card.due <= day && now.behind ? 'waiting' : dayWords(c.card.due, day));
  return {
    title: d.name,
    body: [
      all.length > 0 && h('dl', { class: 'sums' }, [['Cards', cards], ['Not seen yet', fresh], ['Known well', known]].map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', { class: 'num' }, say(v))))),
      h(
        'div',
        { class: 'links' },
        !whole && id !== LOOSE && button([icon('gear'), 'Deck settings'], () => deckSettings(d)),
        held && button('Study new cards now', () => app.go(`study/${id}/new`)),
        now.total > 0 && !whole && cards > fresh && button('Practise', () => app.go(`practise/${id}`)),
      ),
      all.length > 3 && h('input', { type: 'search', id: 'find', 'aria-label': 'Find a card', placeholder: 'Find a card', value: find.text, oninput: (e) => ((find = { ...find, text: e.target.value, shown: PAGE }), render()) }),
      !all.length && h('p', {}, 'No cards in here yet. Write one, or hand over notes and let your agent make them.'),
      all.length > 0 && !list.length && h('p', {}, `Nothing here matches “${find.text}”. `, button('Clear search', () => ((find.text = ''), render()))),
      h('ul', { class: 'cards' }, list.slice(0, find.shown).map((c) => h('li', {}, button([h('span', { dir: 'auto' }, named(c.front)), h('span', { class: 'when' }, when(c)), h('span', { class: 'reply', dir: 'auto' }, whole ? `${named(c.back)} · ${model.deckOf.get(c.deck).name}` : named(c.back))], () => editCard(app, c.id))))),
      list.length > find.shown && button(`Show more of ${cardsOf(list.length)}`, () => ((find.shown += PAGE * 3), render()), { class: 'wide' }),
    ],
    bar: [button([icon('plus'), 'Add'], add), now.total ? button(`Study ${say(now.total)}`, () => app.go(whole ? 'study' : `study/${id}`), { class: 'go' }) : cards > fresh && button('Practise', () => app.go(whole ? 'practise' : `practise/${id}`), { class: 'go' })],
  };
}

/** What a day to be ready by asks of the person, and what will not fit before it. */
function readiness(d, by, day) {
  const deck = { ...d, by };
  const { fresh } = model.standing(d.id);
  const left = dayFrom(by) - day;
  const lines = [];
  if (fresh) {
    const n = newADay(deck, fresh, 0, day);
    const last = day + Math.ceil(fresh / n) - 1;
    lines.push(
      last < dayFrom(by)
        ? `${say(n)} new cards a day: you have seen them all ${dayWords(last, day)}.`
        : `Not all of it fits: at ${say(n)} new cards a day, ${say(fresh - n * left)} of ${say(fresh)} are still not seen on that day.`,
    );
  }
  const { behind } = model.plan({ at: app.now(), day, decks: new Map(model.deckOf).set(d.id, deck) });
  if (behind?.short.includes(d.id)) lines.push(`${say(behind.waiting)} cards wait from earlier days, and at ${say(behind.pace)} a day they are not cleared by then.`);
  else if (behind) lines.push(`Cards wait from earlier days. At ${say(behind.pace)} a day, enough of them from this deck for it to be through before then.`);
  return lines.join(' ') || 'You have seen all of its cards.';
}

function deckSettings({ id }) {
  const d = model.deckOf.get(id);
  const day = app.today();
  const name = h('input', { id: 'deckName', value: d.name, maxlength: 80 });
  const by = h('input', { id: 'deckBy', type: 'date', value: d.by, min: isoOf(day) });
  const shown = by.value; // empty for a date that is none
  const fresh = h('input', { id: 'deckNew', inputmode: 'numeric', value: d.new_a_day ?? 20, maxlength: 3 });
  const amount = h('div', { class: 'field' }, h('label', { for: 'deckNew' }, 'New cards a day'), fresh, h('p', { class: 'soft small' }, 'With 0, only cards you have seen are asked.'));
  const pacing = h('p', { class: 'soft small' });
  const error = h('p', { class: 'error', role: 'alert' });
  let ink = d.ink;
  const inks = h('div', { class: 'swatches', role: 'group', 'aria-label': 'Colour' });
  const paint = () => inks.replaceChildren(...INKS.map((c, i) => button('', () => ((ink = i), paint()), { class: c, 'aria-label': c, 'aria-pressed': String(i === ink) })));
  const tell = () => {
    const left = by.value ? dayFrom(by.value) - day : 0;
    amount.hidden = left > 0;
    pacing.textContent = left > 0 ? readiness(d, by.value, day) : 'Leave it empty if there is no day.';
  };
  by.addEventListener('input', tell);
  paint();
  tell();
  const box = sheet(
    'Deck settings',
    h(
      'form',
      {
        novalidate: true,
        async onsubmit(e) {
          e.preventDefault();
          const n = Number(fresh.value);
          if (!name.value.trim()) {
            error.textContent = 'Give the deck a name.';
            return name.focus();
          }
          if (by.value && by.value !== d.by && dayFrom(by.value) < day) {
            error.textContent = 'That day is over. Choose one to come, or leave it empty.';
            return by.focus();
          }
          if (!Number.isInteger(n) || n < 0) {
            error.textContent = 'New cards a day is a whole number, like 20.';
            return fresh.focus();
          }
          try {
            const was = { name: d.name, ink: d.ink, by: shown, new_a_day: d.new_a_day ?? 20 };
            const patch = changes(was, { name: name.value.trim(), ink, by: by.value, new_a_day: n });
            const open = store.unsaved().length;
            await store.edit(d.id, (data) => ({ ...data, ...patch }));
            box.close();
            if (store.unsaved().length > open) decide(app);
          } catch (why) {
            error.textContent = wrong(why);
          }
        },
      },
      h('div', { class: 'field' }, h('label', { for: 'deckName' }, 'Name'), name),
      h('div', { class: 'field' }, h('label', { for: 'deckBy' }, 'I need it by'), by, pacing),
      amount,
      h('div', { class: 'field' }, h('strong', {}, 'Colour'), inks),
      error,
      h(
        'div',
        { class: 'foot' },
        button('Delete deck', async () => {
          box.close();
          try {
            await store.edit(d.id, (data) => ({ ...data, gone: true }));
            app.go('', true);
            toast(`${d.name} is deleted.`, () => store.edit(d.id, (data) => ({ ...data, gone: undefined })));
          } catch (why) {
            toast(wrong(why));
          }
        }, { class: 'drop' }),
        h('button', { type: 'submit', class: 'go wide' }, 'Save deck'),
      ),
    ),
  );
}

function deletedDecks() {
  const box = sheet(
    'Deleted decks',
    h('p', {}, 'Their cards and dates are kept.'),
    h('div', { class: 'choices' }, model.gone.map((d) => button([h('span', {}, d.name), h('span', {}, 'Bring back')], async () => {
      box.close();
      try {
        await store.edit(d.id, (data) => ({ ...data, gone: undefined }));
        toast(`${d.name} is back.`);
      } catch (error) {
        toast(wrong(error));
      }
    }))),
  );
}

// ---- what an agent reads ----

async function saveProgress() {
  // The owner's agent looks after the owner's cards; a person who shares the app has dates of their own.
  if (store.me() !== null) return;
  const day = app.today();
  const now = model.plan({ at: app.now(), day, all: app.allToday(), quick: true });
  const data = model.progress(day, now, ahead(model.asked(), day, 14, now));
  try {
    const [kept] = store.list('progress');
    if (kept) await store.edit(kept.id, () => data);
    else await store.create('progress', data);
  } catch {} // written again after the next session
}

// ---- starting ----

for (const el of document.querySelectorAll('[data-first]'))
  el.addEventListener('click', async () => {
    const what = el.dataset.first;
    if (what === 'card') return editCard(app, null);
    if (what === 'notes') return writeNotes(app);
    if (what === 'bring') return app.go('bring');
    el.disabled = true;
    try {
      const deck = await makeDeck(app, 'Capitals');
      await store.create('pack', { deck, source: 'Swot', cards: TASTE.map(([land, city]) => ({ key: `capital:${land}`, front: `Capital of ${land}?`, back: city })) });
      app.go('study');
    } catch (error) {
      toast(wrong(error));
    }
    el.disabled = false;
  });

handroll.on('change', () => store.load());
handroll.queue.count().then((n) => ((queued = n), showSync()));
handroll.on('queue', ({ count: n }) => {
  queued = n;
  showSync();
});
handroll.on('write-failed', async (error) => {
  if (!(await store.refused(error))) toast(`A change was not saved. ${wrong(error)}`);
});
handroll.on('auth-required', () => {
  signedOut = true;
  showSync();
});
handroll.on('shared', ({ title, text, url }) => {
  app.go('notes');
  writeNotes(app, [title, text, url].filter((part, i, list) => part && list.indexOf(part) === i).join('\n'));
});
addEventListener('online', () => (showSync(), store.send(), store.load()));
addEventListener('offline', showSync);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') store.send();
  else soon(); // the day may have turned
});
// A page left open over four in the morning begins the new day by itself.
(function turnOfDay() {
  setTimeout(() => (soon(), turnOfDay()), morningAfter(Date.now()) - Date.now() + 1000);
})();

const load = async (family, faces, weight) => {
  for (const [range, base64] of faces) {
    const face = new FontFace(family, Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)), { unicodeRange: range, weight, display: 'swap' });
    document.fonts.add(await face.load());
  }
};
Promise.all([load('Dela Gothic One', bigFont, '400'), load('Familjen Grotesk', textFont, '400 700')]).catch(() => {});

model.refresh();
open();
showSync();
await store.load();
// Opened at a round, by a reminder, before there were cards to show.
if (!round && /^(study|practise)$/.test(route()[0])) open();
