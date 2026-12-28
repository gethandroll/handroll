// The cards as the app shows them: every card of the records, in one form, with where it stands.
import { NEW, REVIEW, dayFrom, fold, forecast, isoOf, newADay, plan } from './schedule.js';
import { filesIn, findLine, sameness } from './text.js';

/** The colours a deck can have, by its `ink`. */
export const INKS = ['pink', 'blue', 'yellow', 'violet', 'orange', 'ink'];
const PACE = 'swot.pace';
/** Keeps today's pace on this device, or gives the one kept. */
function remember(pace) {
  try {
    if (pace) localStorage.setItem(PACE, JSON.stringify(pace));
    return JSON.parse(localStorage.getItem(PACE)) ?? {};
  } catch {
    return {};
  }
}
/** Cards whose deck is not there, such as one an agent gave a wrong id, are still shown and asked. */
export const LOOSE = 'loose';
/** A card that waits this many days is known well. */
const KNOWN = 21;
/** Missed this often, it is the card that is wrong and not the person. */
export const OFTEN = 4;

/** Files a record can name. */
export const FILES = 20;
const CARDS = 100;
const BYTES = 150_000; // of cards in one record, well under what a record holds

/** Cards put together into records: one deck in each, and no more cards, files or bytes than a record takes. */
export function packed(cards) {
  const packs = [];
  const open = new Map();
  for (const card of cards) {
    const files = [...new Set(filesIn(card.front, card.back).map((f) => f.id))].slice(0, FILES);
    const bytes = JSON.stringify(card).length * 2;
    let pack = open.get(card.deck);
    if (!pack || pack.cards.length >= CARDS || pack.bytes + bytes > BYTES || new Set([...pack.files, ...files]).size > FILES) {
      pack = { deck: card.deck, cards: [], files: new Set(), bytes: 0 };
      open.set(card.deck, pack);
      packs.push(pack);
    }
    pack.cards.push(card);
    pack.bytes += bytes;
    for (const id of files) pack.files.add(id);
  }
  return packs;
}

export function createModel(store) {
  const read = new Map(); // what a record's cards say, by the record's version
  const folded = new Map(); // where a card stands, by its answers
  let answers = new Map();
  let seven = {};
  let paced = remember(); // today's pace of catching up: what is asked today does not shrink while it is done
  const model = { cards: [], drafts: [], decks: [], notes: [], byId: new Map(), deckOf: new Map(), refresh, plan: planned, again };

  function cardsOf(record) {
    const held = read.get(record.id);
    if (held?.version === record.version && held.data === record.data) return held.cards;
    const { data } = record;
    const shared = { record: record.id, made: record.created };
    // An agent's cards are saved together, at one moment: they stand in the order of the lines they came from.
    const note = data.note && data.from && store.get(data.note);
    const place = (note && findLine(note.data.text, data.from)?.[0]) || 0;
    const kin = (key) => /^(.+):\d+$/.exec(key)?.[1];
    const one = (card, id, at) => ({ ...shared, id, at, kin: kin(id), ...card, same: `${sameness(card.front)}\n${sameness(card.back)}`, asks: sameness(card.front) });
    const cards = record.kind === 'card' ? [one(data, record.id, place)] : (data.cards ?? []).map((card, i) => one({ state: 'live', ...card, deck: card.deck ?? data.deck, pack: true }, card.key, i));
    read.set(record.id, { version: record.version, data, cards });
    return cards;
  }

  function stand(card) {
    const list = answers.get(card.id) ?? [];
    const sign = `${card.start?.due}/${list.map((a) => `${a.at}.${a.n}.${a.grade}`).join()}`;
    const held = folded.get(card.id);
    if (held?.sign === sign) return held.card;
    const now = fold(card.start, list);
    folded.set(card.id, { sign, card: now });
    return now;
  }

  /** Reads the store again. */
  function refresh() {
    answers = store.answers();
    const decks = new Map(store.list('deck').map((r) => [r.id, { id: r.id, made: r.created, ink: 0, ...r.data }]));
    const all = [...store.list('card'), ...store.list('pack')].flatMap(cardsOf).sort((a, b) => a.made - b.made || a.at - b.at || (a.id < b.id ? -1 : 1));
    const seen = new Set();
    const cards = [];
    const drafts = [];
    for (const card of all) {
      const deck = decks.has(card.deck) ? card.deck : LOOSE;
      if (decks.get(deck)?.gone) continue;
      const entry = { ...card, deck };
      if (card.state === 'draft') {
        drafts.push(entry);
        continue;
      }
      const same = `${deck}\n${card.same}`;
      entry.double = seen.has(same) || seen.has(card.id);
      seen.add(same).add(card.id);
      entry.card = stand(card);
      cards.push(entry);
    }
    model.byId = new Map(cards.filter((c) => !c.double).map((c) => [c.id, c]));
    // A draft that asks what a card asks already, or another draft.
    const asked = new Map(cards.map((c) => [`${c.deck}\n${c.asks}`, c]));
    for (const draft of drafts) {
      const same = asked.get(`${draft.deck}\n${draft.asks}`);
      draft.like = same && same.id !== draft.replaces ? same : null;
      asked.set(`${draft.deck}\n${draft.asks}`, draft);
    }
    if ([...cards, ...drafts].some((c) => c.deck === LOOSE)) decks.set(LOOSE, { id: LOOSE, name: 'Loose cards', ink: 5, made: 0 });
    model.cards = cards;
    model.drafts = drafts;
    model.deckOf = decks;
    model.gone = [...decks.values()].filter((d) => d.gone);
    model.decks = [...decks.values()].filter((d) => !d.gone).sort((a, b) => a.name.localeCompare(b.name));
    model.notes = store
      .list('note')
      .map((r) => ({ id: r.id, made: r.created, pending: r.pending, ...r.data }))
      .sort((a, b) => b.made - a.made);
  }

  /** The cards that can be asked, of one deck or all. */
  const asked = (deck) => model.cards.filter((c) => c.state === 'live' && !c.double && (!deck || c.deck === deck));

  /**
   * What there is to do now. The pace of catching up is over all decks, so one deck's part is cut from the whole, and the
   * numbers on the decks add up to the one above them.
   */
  function planned({ day, all = false, deck = null, quick = false, eager = null, decks = model.deckOf }) {
    const who = store.me?.() ?? null; // people who share a device each have a day of their own
    const pace = store.list('pace')[0]?.data.a_day ?? null;
    const cards = asked();
    const real = decks === model.deckOf;
    // The day keeps its pace until the person chooses another, needs a deck by another day, or brings in cards with dates.
    const sign = JSON.stringify([day, who, pace, cards.filter((c) => c.start).length, [...decks.values()].map((d) => d.by ?? '')]);
    const whole = plan(cards, { day, decks, pace, all, quick, eager, kept: real && paced.sign === sign ? paced.kept : null });
    if (real && whole.paced && paced.sign !== sign) {
      paced = { sign, kept: whole.paced };
      remember(paced);
    }
    if (!deck) return whole;
    const part = Object.fromEntries(['learning', 'review', 'fresh'].map((k) => [k, whole[k].filter((c) => c.deck === deck)]));
    return { ...whole, ...part, put_off: whole.behind ? asked(deck).filter((c) => c.card.due !== null && c.card.due <= day).length - part.review.length : 0, total: part.learning.length + part.review.length + part.fresh.length };
  }

  /** The cards to practise: those of a deck that were asked before; over all decks, those answered today if there are any. */
  function again(deck, day) {
    const begun = asked(deck).filter((c) => c.card.phase !== NEW);
    const today = begun.filter((c) => c.card.last === day);
    return !deck && today.length ? today : begun;
  }

  model.asked = asked;
  model.standing = (deck) => {
    const cards = asked(deck);
    return {
      cards: cards.length,
      fresh: cards.filter((c) => c.card.phase === NEW).length,
      known: cards.filter((c) => c.card.phase === REVIEW && c.card.due - c.card.last >= KNOWN).length,
    };
  };
  /** Cards asked on each of the next seven days, old and new. `now` is today's plan. */
  model.coming = (day, now) => {
    const cards = asked();
    // Seven plans take a moment with thousands of cards, so they are made again only when something was answered or saved.
    const sign = [day, store.changes?.(), cards.length, now.total, now.behind?.pace, cards.reduce((n, c) => n + c.card.count, 0)].join();
    if (seven.sign !== sign) seven = { sign, days: forecast(cards, { day, decks: model.deckOf, pace: store.list('pace')[0]?.data.a_day ?? null, today: now }) };
    return seven.days;
  };
  /** New cards offered on each day from tomorrow on, over all decks; those that wait for a backlog are not counted. */
  model.offered = (day, held) =>
    model.decks.reduce((sum, d) => {
      const { fresh } = model.standing(d.id);
      return sum + (held && !d.by ? 0 : Math.min(fresh, newADay(d, fresh, 0, day + 1)));
    }, 0);
  /** What an agent reads to see how it is going: what waits, and which cards are missed most. */
  model.progress = (day, now, ahead) => ({
    known: model.standing().known,
    cards: asked().length,
    missed: asked()
      .filter((c) => c.card.misses >= 2)
      .sort((a, b) => b.card.misses - a.card.misses)
      .slice(0, 30)
      .map((c) => ({ card: c.id, front: c.front.slice(0, 300), back: c.back.slice(0, 300), deck: model.deckOf.get(c.deck).name, times: c.card.misses })),
    day: isoOf(day),
    today: now.total,
    repeat: now.review.length + now.learning.length,
    ahead,
    new_a_day: model.offered(day, now.held > 0),
    ...(now.behind && { pace: now.behind.pace }),
  });
  /** Whole days until a deck's day, or null. */
  model.daysTo = (deck, day) => (deck.by && dayFrom(deck.by) >= day ? dayFrom(deck.by) - day : null);
  return model;
}
