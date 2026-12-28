// What Blue Chalk keeps: games under way, finished racks and lessons done. Every game has a record of its own, so that one
// begun on another phone, or before the records were read, is never written over. What is to be saved is first put down on
// this phone, and struck off there once Handroll has taken it: a save that is refused is shown and tried again, not lost.
//
// What was taken stays on this phone too, until a list from Handroll holds it: offline the lists are the last ones read,
// which can be older than the last shot. All of it is kept apart for each person who signs in here. In a shared app
// everybody's records are in the lists: only what the person who plays has made is theirs to see and to go on with.
import { LIMIT_X, LIMIT_Y } from './sim.js';
import { CHOICES, targets } from './rules.js';

const KEPT = 'bluechalk.kept.'; // and whose it is; nobody's while that is not known
const MARKS = 60;
const COUNT = { eight: 16, nine: 10, clear: 16 };
const whole = (v) => Number.isInteger(v) && v >= 0;
const pair = (v, ok) => Array.isArray(v) && v.length === 2 && v.every(ok);
const player = (v) => v === 0 || v === 1;

/** A kept game, or null when its text does not hold one that can be gone on with. */
export function readGame(text) {
  try {
    const s = JSON.parse(text);
    const g = s.game;
    const group = (v) => v === null || v === 'solid' || v === 'stripe';
    const place = (b) => b === null || (Math.abs(b.x) <= LIMIT_X + 0.09 && Math.abs(b.y) <= LIMIT_Y + 0.09);
    const right =
      COUNT[s.kind] && g.kind === s.kind && (s.kind === 'clear' ? s.against === -1 : whole(s.against) && s.against <= 3) &&
      player(s.breaker) && player(g.turn) && player(g.breaker) && typeof s.rack === 'string' && whole(s.race.to) && s.race.to > 0 && pair(s.race.won, whole) &&
      ['shots', 'potted', 'best', 'fouls'].every((k) => pair(s.tally[k], whole)) && whole(s.tally.run) && whole(s.tally.began) &&
      Array.isArray(g.balls) && g.balls.length === COUNT[s.kind] && g.balls.every(place) && pair(g.groups, group) && pair(g.fouls, whole) &&
      [false, 'head', 'any'].includes(g.hand) && [g.breaking, g.mayPush, g.callAll].every((v) => typeof v === 'boolean') && whole(g.seed) && whole(g.shots) &&
      g.winner === null && (g.choice === null || (player(g.choice.who) && typeof g.choice.why === 'string' && g.choice.options.length > 0 && g.choice.options.every((o) => Object.hasOwn(CHOICES, o)))) &&
      (g.balls[0] || g.hand || g.choice) && (g.groups[0] === null ? g.groups[1] === null : g.groups[1] !== null && g.groups[0] !== g.groups[1]) &&
      (g.kind === 'nine' ? g.balls[9] : g.kind === 'clear' || g.balls[8]) && targets(g).length > 0;
    return right ? s : null;
  } catch {
    return null;
  }
}

/** The marks of the saves a game's data has been through, its own the last: they tell whether one save came after another. */
const marksOf = (data) => { try { const { saves } = JSON.parse(data.state); return Array.isArray(saves) ? saves : []; } catch { return []; } };
const keyOf = (kind, data) => (kind === 'match' ? data.rack : kind === 'lesson' ? data.id : data.key);

/**
 * @param {{ records: object, storage: Storage, who: () => Promise<string>, server: (path: string) => Promise<object | null>, changed?: () => void }} with
 *   `records` is `handroll.records`. `who` names the person signed in. `server` reads a path from Handroll itself, never from
 *   what the phone keeps of it: null when it is not there, and it throws when there is no answer. `changed` is called when
 *   there is something new to show.
 */
export function createKeeper({ records, storage, who, server, changed = () => {} }) {
  /** @typedef {{ key: string, id: string | null, version: number, saves: string[], tried?: boolean }} Slot Where a game is kept: its own key,
   * the record once there is one, and the marks of its saves. `tried` when a record was asked for and no answer has come. */
  /** @type {{ kind: string, key: string, slot?: Slot, data: object | null, at: number, why: string }[]} Not yet with Handroll; null data takes a game away. */
  let held = [];
  /** @type {Record<string, { id: string, kind: string, version: number, data?: object, created?: number, updated?: number, gone?: boolean, key?: string, saves?: string[] }>} What Handroll took from this phone, by id, until its lists say so. */
  let saved = {};
  let person = ''; // 'owner', or a member's id
  let safe = true; // whether this phone itself keeps all this
  let lists = { table: [], match: [], lesson: [] }; // as last read
  let known = false; // whether they have been
  let early = []; // refusals told before it was known who plays, or could not be
  let asks = 0;
  let shown = 0;
  let chain = Promise.resolve();

  /** What the phone keeps for somebody: `{held, saved}` each by name, as other windows of the app may have left it by now. */
  const stored = (whose) => { try { return { held: {}, saved: {}, ...JSON.parse(storage.getItem(KEPT + whose)) }; } catch { return { held: {}, saved: {} }; } };
  const nameOf = (h) => `${h.kind} ${h.slot?.key ?? h.key}`;
  let down = { held: {}, saved: {} }; // each as this window last wrote or read it
  /** Writes what this window has changed, and leaves what another one has. */
  const putDown = () => {
    const mine = { held: Object.fromEntries(held.map((h) => [nameOf(h), h])), saved };
    const there = stored(person);
    const texts = { held: {}, saved: {} };
    for (const part of ['held', 'saved']) {
      for (const [name, value] of Object.entries(mine[part])) {
        texts[part][name] = JSON.stringify(value);
        if (texts[part][name] !== down[part][name]) there[part][name] = value;
      }
      for (const name of Object.keys(down[part])) if (!(name in mine[part])) delete there[part][name];
    }
    try {
      storage.setItem(KEPT + person, JSON.stringify(there));
      down = texts;
      safe = true;
    } catch {
      safe = false;
    }
  };
  const note = () => {
    putDown();
    changed();
  };
  const same = (a, b) => a.kind === b.kind && (a.slot ? a.slot.key === b.slot.key : a.key === b.key);
  /** Takes up what the phone keeps for somebody, beside what is here already. */
  const takeUp = (whose) => {
    const before = stored(whose);
    down = { held: {}, saved: {} };
    for (const part of ['held', 'saved']) for (const [name, value] of Object.entries(before[part])) down[part][name] = JSON.stringify(value);
    held = [...Object.values(before.held).filter((h) => !held.some((other) => same(h, other))), ...held];
    saved = { ...before.saved, ...saved };
  };
  takeUp('');

  /** From here on it is this person's. What was done before that was known is theirs too. */
  function meet(name) {
    if (person) return;
    takeUp(name);
    person = name;
    putDown();
    try { storage.setItem(KEPT, '{}'); } catch { /* it is added twice then, which changes nothing */ }
  }

  /** Whether the person who plays has made a record. One that waits on this phone names nobody yet. */
  const own = (r) => (r.made_here ? person : (r.created_by ?? 'owner')) === person;
  /** Whether a record is a game taken away here that a save, unanswered until then, has reached first: the taking away made no version. */
  const slipped = (s, r) => r.version === s.version + 1 && s.saves.includes(marksOf(r.data).at(-1));

  /** The records of a kind: the lists as last read, with what this phone has saved since laid over them. */
  function rows(kind) {
    const listed = lists[kind].filter((r) => { const s = saved[r.id]; return !s || (!s.gone && r.version >= s.version); });
    return [...Object.values(saved).filter((s) => s.kind === kind && !s.gone && !listed.some((r) => r.id === s.id)), ...listed];
  }
  const wrote = (kind, record, data) => { saved[record.id] = { id: record.id, kind, data, version: record.version, created: record.created, updated: record.updated ?? Date.now() }; };
  const lost = (slot) => { saved[slot.id] = { id: slot.id, kind: 'table', version: slot.version, gone: true, key: slot.key, saves: slot.saves }; };
  const adopt = (slot, record) => Object.assign(slot, { id: record.id, version: record.version });
  /** Another phone went on with this game. Both stay: from here on this one has a record to itself. */
  const fork = (slot) => Object.assign(slot, { key: crypto.randomUUID(), id: null, version: 0, tried: false });

  /** The record a game got from a save that was never answered, if it did. */
  async function find(slot) {
    if (slot.id || !slot.tried) return null;
    const listed = await all('table', (q) => server(`/api/records?${new URLSearchParams(q)}`));
    return listed.find((r) => r.data.key === slot.key) ?? null;
  }

  /** Saves a game, and answers with its record as it then is. */
  async function put(slot, data) {
    const marks = marksOf(data);
    let there = await find(slot);
    for (;;) {
      if (there) {
        const last = marksOf(there.data);
        if (last.includes(marks.at(-1))) {
          // This very save arrived. If another phone has gone on from it, the next shot here finds that out.
          if (last.at(-1) === marks.at(-1)) adopt(slot, there);
          return there;
        }
        if (marks.includes(last.at(-1))) adopt(slot, there); else fork(slot);
      }
      const kept = { ...data, key: slot.key };
      try {
        if (!slot.id) {
          slot.tried = true;
          putDown(); // the app can be closed before the answer
        }
        const { record } = slot.id ? await records.update(slot.id, kept, slot.version) : await records.create('table', kept);
        adopt(slot, record);
        return { ...record, data: kept };
      } catch (e) {
        if (!slot.id || !(e.current || e.status === 404)) throw e;
        there = e.current?.deleted ? null : e.current;
        if (there) wrote('table', there, there.data);
        else {
          lost(slot);
          fork(slot);
        }
      }
    }
  }

  /** Takes a record away, unless another phone has gone on with it: then it is that phone's, and shown as that phone left it. */
  async function take(slot) {
    const there = await find(slot);
    if (there) adopt(slot, there);
    while (slot.id) {
      try {
        await records.remove(slot.id, slot.version);
      } catch (e) {
        const now = e.current;
        if (!now && e.status !== 404) throw e;
        if (now && !now.deleted) {
          if (!slot.saves.includes(marksOf(now.data).at(-1))) return wrote('table', now, now.data);
          adopt(slot, now);
          continue;
        }
      }
      lost(slot);
      return;
    }
  }

  async function send(entry) {
    if (!held.includes(entry)) return;
    const { kind, slot, data } = entry;
    try {
      if (kind !== 'table') {
        // It may have arrived although no answer came back.
        if (!rows(kind).some((r) => keyOf(kind, r.data) === entry.key)) wrote(kind, (await records.create(kind, data)).record, data);
      } else if (data) {
        const record = await put(slot, data);
        wrote('table', record, record.data);
      } else {
        await take(slot);
        // A save that arrived after all, once the game had another record, went with it.
        for (const r of rows('table')) if (r.data.key === slot.key && r.id !== slot.id) await take({ key: slot.key, id: r.id, version: r.version, saves: [] });
      }
      held = held.filter((h) => h !== entry);
    } catch (e) {
      entry.why = e.message || String(e);
    }
    note();
  }

  function hold(entry) {
    const mine = { at: Date.now(), why: '', ...entry };
    held = [...held.filter((h) => !same(h, mine)), mine];
    note();
    chain = chain.then(() => send(mine));
    return chain;
  }

  /** Every record of a kind, whoever made it. */
  async function all(kind, list) {
    const found = [];
    let cursor;
    do {
      const page = await list({ kind, limit: 100, ...(cursor && { cursor }) });
      found.push(...page.records);
      cursor = page.cursor;
    } while (cursor);
    return found;
  }

  /** Lets go of what the lists hold by now. What they lack may be new or gone, which only Handroll itself can say. */
  async function compare(now) {
    await Promise.all(Object.values(saved).map(async (s) => {
      const r = now[s.kind].find((row) => row.id === s.id);
      let over;
      // A write still waiting on this phone is laid over the list, and is not in it.
      if (r) over = s.gone ? r.version > s.version && !slipped(s, r) : r.version >= s.version && !r.pending && !r.made_here;
      else {
        try {
          const there = await server(`/api/records/${encodeURIComponent(s.id)}`);
          over = !there || !!there.deleted || !own(there);
        } catch {
          over = false;
        }
      }
      if (over && saved[s.id] === s) delete saved[s.id]; // it may have been taken away or saved again meanwhile
    }));
  }

  const finished = () => new Set(keeper.matches().map((m) => m.rack));
  const keeper = {
    /** A place for a new game. */
    slot: () => ({ key: crypto.randomUUID(), id: null, version: 0, saves: [] }),
    saveGame(slot, state) {
      slot.saves = [...slot.saves, crypto.randomUUID().slice(0, 8)].slice(-MARKS);
      return hold({ kind: 'table', key: slot.key, slot, data: { key: slot.key, state: JSON.stringify({ ...state, saves: slot.saves }) } });
    },
    dropGame: (slot) => hold({ kind: 'table', key: slot.key, slot, data: null }),
    /** A finished rack, counted once however often or from wherever it is sent. */
    addMatch: (data) => hold({ kind: 'match', key: data.rack, data }),
    addLesson: (data) => hold({ kind: 'lesson', key: data.id, data }),

    /** The games to go on with, the last played first, each once: `{slot, state, at}`, with `state` null when it cannot be read. */
    games() {
      const mine = held.filter((h) => h.kind === 'table');
      const over = finished();
      const list = [
        ...mine.filter((h) => h.data).map((h) => ({ slot: h.slot, state: readGame(h.data.state), at: h.at })),
        ...rows('table').filter((r) => !mine.some((h) => h.slot.key === r.data.key)).map((r) => ({ slot: { key: r.data.key, id: r.id, version: r.version, saves: marksOf(r.data) }, state: readGame(r.data.state), at: r.updated })),
      ].sort((a, b) => b.at - a.at);
      return list.filter((g, i) => (!g.state || !over.has(g.state.rack)) && list.findIndex((other) => other.slot.key === g.slot.key) === i);
    },
    /** Finished racks, the last first, each once. */
    matches() {
      const seen = new Map();
      for (const h of held) if (h.kind === 'match') seen.set(h.key, { data: h.data, at: h.at });
      // Of a rack that two phones finished, the end that reached Handroll first counts.
      for (const r of rows('match').sort((a, b) => b.created - a.created)) seen.set(r.data.rack, { data: r.data, at: r.created });
      return [...seen.values()].sort((a, b) => b.at - a.at).map((m) => m.data);
    },
    lessons: () => new Map([...held.filter((h) => h.kind === 'lesson'), ...rows('lesson')].map((r) => [r.data.id, r.data])),

    /** Whether nothing has been played yet, as far as Handroll has said. */
    fresh: () => known && !held.length && !['table', 'match', 'lesson'].some((kind) => rows(kind).length),

    /** Why something is not with Handroll yet, or ''. */
    trouble() {
      const why = held.find((h) => h.why)?.why;
      if (!why) return '';
      return `Not saved to Handroll: ${why.replace(/\.?$/, '.')} ${safe ? 'It is kept on this phone.' : 'It is kept only while this stays open.'}`;
    },
    /** Tries everything still held once more. */
    retry() {
      for (const entry of held) chain = chain.then(() => send(entry));
      return chain;
    },
    /**
     * A queued write that was refused later. It is held again, for the next try, from no version: the one it names was counted
     * on this phone, and another phone's save may have that number by now. Handroll then says what it has.
     */
    refused(error) {
      if (early) return void early.push(error);
      const { method, path = '', body } = error.request ?? {};
      const id = method === 'POST' ? null : decodeURIComponent(path.split('?')[0].split('/')[3] ?? '');
      const away = saved[id];
      // Refused with a save before it, most often one that had arrived after all: the game is taken away as it is now.
      if (method === 'DELETE' && away?.gone) hold({ kind: 'table', key: away.key, slot: { key: away.key, id, version: 0, saves: away.saves }, data: null });
      if (!body?.data) return;
      const kind = body.kind ?? (body.data.key ? 'table' : body.data.rack ? 'match' : 'lesson');
      const key = keyOf(kind, body.data);
      // The writes made from a refused one are refused after it, each with its own word: the newest is the one to keep.
      const other = held.find((h) => h.kind === kind && h.key === key);
      if (Object.values(saved).some((s) => s.gone && s.key === key)) return; // a save of a game that was taken away after it
      if (other && !(kind === 'table' && marksOf(body.data).slice(0, -1).includes(other.slot.saves.at(-1)))) return;
      const entry = { kind, key, data: body.data, at: Date.now(), why: error.message };
      lists[kind] = lists[kind].filter((r) => keyOf(kind, r.data) !== key);
      for (const s of Object.values(saved)) if (s.kind === kind && !s.gone && keyOf(kind, s.data) === key) delete saved[s.id];
      held = [...held.filter((h) => h !== other), kind === 'table' ? { ...entry, slot: { key, id, version: 0, saves: marksOf(body.data) } } : entry];
      note();
    },
    /** Learns who plays, reads what Handroll keeps, and sends what it lacks. */
    async load() {
      const ask = ++asks;
      const met = who().then(meet, () => {}).then(() => { // not to be known now: what is done stays nobody's until it is
        const told = early ?? [];
        early = null;
        for (const error of told) keeper.refused(error);
      });
      try {
        const read = await Promise.all([...['match', 'lesson', 'table'].map((kind) => all(kind, records.list)), met]);
        if (!person) throw new Error('Nobody to read for'); // the lists are everybody's
        const [match, lesson, table] = read.slice(0, 3).map((list) => list.filter(own));
        const now = { match, lesson, table };
        await compare(now);
        if (ask < shown) return; // a later reading is there already
        shown = ask;
        lists = now;
        known = true;
        for (const s of Object.values(saved)) {
          const r = s.gone && table.find((row) => row.id === s.id);
          if (r && slipped(s, r)) held.push({ kind: 'table', key: s.key, slot: { key: s.key, id: s.id, version: r.version, saves: s.saves }, data: null, at: Date.now(), why: '' });
        }
      } catch {
        await met;
        changed();
        return; // nothing to be read now: what this phone keeps is shown, and the next change reads again
      }
      note();
      await keeper.retry();
    },
  };
  return keeper;
}
