// What Marmalanche keeps. On the phone: the games under way, and results Handroll has not taken yet. In Handroll: a record for
// each street kept, each first try of a day and each recipe found. Records are only ever added, never changed, and a best is
// worked out from all of them. So two phones cannot overwrite each other, and a result sent twice counts once.
import { CLOTH, RECIPES, STREETS } from './data.js';
import { mostOf, stars, streetById } from './spills.js';

const NAME = 'marmalanche';
/** What this phone keeps by itself. With no storage it keeps nothing, and the game plays on until it is closed. */
export const local = {
  get(name, or = null) {
    try {
      return JSON.parse(localStorage.getItem(`${NAME}.${name}`)) ?? or;
    } catch {
      return or;
    }
  },
  set(name, value) {
    try {
      if (value === null) localStorage.removeItem(`${NAME}.${name}`);
      else localStorage.setItem(`${NAME}.${name}`, JSON.stringify(value));
      return true;
    } catch {
      return false;
    }
  },
};

const whole = (n, low, high) => Number.isInteger(n) && n >= low && n <= high;
const realDay = (date) => {
  if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const day = new Date(`${date}T12:00:00Z`);
  // Somewhere it may be tomorrow already, but no later than that.
  return !Number.isNaN(+day) && day.toISOString().slice(0, 10) === date && +day < Date.now() + 2 * 864e5;
};

/** Whether a record can be true. An agent, or an older version, may have written what no game gives. */
export function sound(kind, data) {
  if (!data || typeof data !== 'object') return false;
  if (kind === 'win') return !!streetById(data.street) && whole(data.cloth, 1, data.helped ? 2 * CLOTH : CLOTH);
  if (kind === 'recipe') return typeof data.recipe === 'string' && Object.hasOwn(RECIPES, data.recipe);
  return kind === 'day' && realDay(data.date) && whole(data.spills, 0, 99) && whole(data.stopped, 0, 99999) && data.stopped <= mostOf(data.date, data.spills);
}

/** Everyone's results from their records: `{wins, days, recipes}`, each by person. Pure, so that it is tested in Node. */
export function tally(records, people = null) {
  const wins = new Map(); // person -> street -> {cloth, stars}
  const days = new Map(); // date -> person -> {stopped, spills, run}
  const recipes = new Map(); // person -> Set
  const runs = new Set();
  const put = (map, key, make) => map.get(key) ?? map.set(key, make()).get(key);
  for (const { id, kind, data, created_by: by = null } of [...records].sort((a, b) => a.created - b.created || (a.id < b.id ? -1 : 1))) {
    if (!sound(kind, data) || runs.has(data.run ?? id)) continue;
    runs.add(data.run ?? id);
    if (kind === 'win') {
      const mine = put(wins, by, () => new Map());
      const now = { cloth: data.cloth, stars: stars(data.cloth, data.helped === true) };
      const had = mine.get(data.street);
      if (!had || now.stars > had.stars || (now.stars === had.stars && now.cloth > had.cloth)) mine.set(data.street, now);
    } else if (kind === 'recipe') put(recipes, by, () => new Set()).add(data.recipe);
    else {
      const day = put(days, data.date, () => new Map());
      if (!day.has(by)) day.set(by, { stopped: data.stopped, spills: data.spills, run: data.run ?? id });
    }
  }
  return { wins, days, recipes, people };
}

/**
 * `changed(why)` is called when there is something new to show; `why` is 'person' when somebody else is signed in than before.
 * `told(words)` gives the player a sentence on what went wrong.
 */
export function makeStore(handroll, { changed, told }) {
  let who = local.get('who', 'new'); // whose games these are: a person's id, 'owner', or 'new' until Handroll has said
  // Results not yet seen in Handroll: {run, kind, data, at}. Another window of the game may add to them or cross them off, so the
  // phone's list is read again before each change. Without storage there is only this one.
  let out = local.get(`out.${who}`, []);
  let stored = true;
  const waiting = () => (stored && (out = local.get(`out.${who}`, [])), out);
  let read = local.get(`read.${who}`, []); // the records as last read, for a phone with no signal or signed out
  let people = local.get(`people.${who}`, []);
  let busy = null;
  let again = 0;

  const me = () => (who === 'new' || who === 'owner' ? null : who);
  const change = (fn) => {
    out = fn(waiting());
    stored = local.set(`out.${who}`, out);
  };

  // Each time a game is written down it gets a new mark. A window whose mark is not the one there has an older game.
  const marks = new Map();
  // Games the phone had no room for, as text: they last until the app closes, and come before the older ones it still holds.
  const held = new Map();
  const markOf = (slot) => local.get(`mark.${who}.${slot}`);

  function meet(id, all) {
    const next = id ?? 'owner';
    people = all ?? people;
    if (next !== who) {
      const before = who;
      if (before === 'new') {
        // What was played before Handroll said who plays is theirs.
        for (const slot of ['day', ...STREETS.map((s) => s.id)])
          for (const name of ['game', 'mark']) {
            if (local.get(`${name}.new.${slot}`) && !local.get(`game.${next}.${slot}`)) local.set(`${name}.${next}.${slot}`, local.get(`${name}.new.${slot}`));
          }
        const made = waiting();
        for (const name of ['out', 'read', 'people']) local.set(`${name}.new`, null);
        for (const slot of ['day', ...STREETS.map((s) => s.id)]) for (const name of ['game', 'mark']) local.set(`${name}.new.${slot}`, null);
        who = next;
        change((kept) => [...(stored ? kept : []), ...made.filter((o) => !stored || !kept.some((k) => k.run === o.run))]);
      } else {
        who = next;
        marks.clear();
        held.clear();
        if (stored) waiting();
        else out = [];
      }
      read = local.get(`read.${who}`, []);
      local.set('who', who);
      changed(before === 'new' ? 'named' : 'person');
    }
    local.set(`people.${who}`, people);
  }

  async function all(kind) {
    const list = [];
    let cursor;
    do {
      const page = await handroll.records.list({ kind, limit: 200, cursor });
      list.push(...page.records);
      cursor = page.cursor;
    } while (cursor && list.length < 5000);
    return list;
  }

  /** Reads everything again and sends what Handroll does not have. */
  function sync() {
    clearTimeout(again);
    busy ??= (async () => {
      try {
        const { me: whoPlays } = handroll;
        const self = await whoPlays();
        if (self.me) meet(self.me.id, self.people);
        else meet(null, self.people);
        const mine = who;
        const lists = await Promise.all(['win', 'day', 'recipe'].map(all));
        if (mine !== who) return;
        read = lists.flat().map(({ id, kind, data, created, created_by, pending }) => ({ id, kind, data, created, ...(created_by && { created_by }), ...(pending && { pending }) }));
        const there = new Map(read.map((r) => [r.data?.run, r]));
        // Seen in Handroll, it is safe. Still in the phone's own queue, it is on its way: neither sent again nor crossed off.
        change((list) => list.filter((o) => !there.has(o.run) || there.get(o.run).pending));
        local.set(`read.${who}`, read.filter((r) => !r.pending));
        changed();
        for (const o of waiting().filter((o) => !there.has(o.run))) {
          try {
            const res = await handroll.records.create(o.kind, o.data);
            if (res.queued) continue;
            read.push({ id: res.record.id, kind: o.kind, data: o.data, created: res.record.created, ...(me() && { created_by: me() }) });
            change((list) => list.filter((x) => x.run !== o.run));
            local.set(`read.${who}`, read.filter((r) => !r.pending));
            changed();
          } catch (error) {
            if (error.status === 403 || error.status === 422) drop(o, error);
            else throw error;
          }
        }
      } catch {
        // No signal, signed out, or an answer that was lost: it is all still here, and is looked at again.
        again = setTimeout(sync, 20_000);
      }
    })().finally(() => {
      busy = null;
      changed();
    });
    return busy;
  }
  function drop(o, error) {
    change((list) => list.filter((x) => x.run !== o.run));
    told(`Handroll did not take a result: ${error.message}`);
  }
  handroll.on('change', sync);
  // One the phone's own queue held was refused. One that waited too long is still in `out`, and is sent afresh.
  handroll.on('write-failed', (error) => {
    const run = error.request?.body?.data?.run;
    const o = waiting().find((x) => x.run === run);
    if (o && (error.status === 403 || error.status === 422)) drop(o, error);
    else if (o) void sync();
  });
  addEventListener('online', () => void sync());

  return {
    sync,
    get me() {
      return me();
    },
    /** Writes a result down here at once, then sends it. */
    add(kind, data) {
      const run = data.run ?? crypto.randomUUID();
      change((list) => [...list, { run, kind, data: { ...data, run }, at: Date.now() }]);
      changed();
      void Promise.resolve(busy).then(sync);
    },
    waiting: () => waiting().length,
    /** Everyone's results, with those of this phone that are still on their way. */
    results: () => tally([...read.filter((r) => !waiting().some((o) => o.run === r.data?.run)), ...out.map((o) => ({ id: o.run, kind: o.kind, data: o.data, created: o.at, ...(me() && { created_by: me() }) }))], people),
    nameOf(id) {
      if (id === me()) return 'You';
      const person = people.find((p) => p.id === id);
      return person ? person.name + (person.left ? ' (left)' : '') : id === null ? 'The owner' : 'Someone who left';
    },
    /** The game kept in a slot: a street's id, or 'day'. */
    game(slot) {
      // Another window that has gone on with it found room: what this one held of it is older.
      if (this.behind(slot)) held.delete(slot);
      marks.set(slot, markOf(slot));
      return held.has(slot) ? JSON.parse(held.get(slot)) : local.get(`game.${who}.${slot}`);
    },
    /** Writes a game down: 'kept', 'full' when the phone stores nothing, or 'elsewhere' when another window has gone on with it since. */
    keep(slot, value) {
      if (marks.has(slot) && markOf(slot) !== marks.get(slot)) return 'elsewhere';
      const name = `game.${who}.${slot}`;
      if (!local.set(name, value)) {
        held.set(slot, JSON.stringify(value));
        // An older state of a game that is over is not to be found again after the app was closed.
        if (!value || value.game?.over) local.set(name, null);
        return 'full';
      }
      held.delete(slot);
      const mark = crypto.randomUUID();
      // A mark that found no room is none at all, here as there.
      const marked = local.set(`mark.${who}.${slot}`, mark);
      if (!marked) local.set(`mark.${who}.${slot}`, null);
      marks.set(slot, marked ? mark : null);
      return 'kept';
    },
    behind: (slot) => marks.has(slot) && markOf(slot) !== marks.get(slot),
  };
}
