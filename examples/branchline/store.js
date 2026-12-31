// Where countries are kept: one record each in Handroll, and on this phone every country that Handroll is not known to hold
// yet. A country can be open in two windows and on two phones, saves can be refused, and answers can be late or lost. The rules:
// 1. A window writes only its own copy, which says whose play it is, how far it got and what it went on from.
// 2. A copy takes the place of another only if it was played on from it. Otherwise both stand, as two countries.
// 3. Of two copies of one play, the one that got further wins, on the phone or in Handroll.
// 4. A copy leaves the phone when a list has shown that Handroll holds it or what was played on from it, or when it was taken away.
// 5. A refusal, however late it is told, only makes a copy wait to be sent again.
import { sound } from './check.js';

const HERE = 'branchline.game.';
const LATER = 'open the app again, or try to save it again';
const RETRY = 8000; // how long a first save that was cut off may still be on its way, in milliseconds

/** What this phone keeps by itself. What does not fit is held only while the app is open, and the game plays on. */
const memory = new Map();
export const local = {
  get(name, or) {
    try {
      return JSON.parse(memory.get(name) ?? localStorage.getItem(name) ?? 'null') ?? or;
    } catch {
      return or;
    }
  },
  /** Writes it where it stays when the app is closed. False when it does not fit, and what was there before still is. */
  store(name, value) {
    try {
      localStorage.setItem(name, JSON.stringify(value));
      memory.delete(name);
      return true;
    } catch {
      return false;
    }
  },
  set(name, value) {
    if (value !== null) return void (local.store(name, value) || memory.set(name, JSON.stringify(value)));
    memory.delete(name);
    try {
      localStorage.removeItem(name);
    } catch {
      /* nothing is stored where nothing can be */
    }
  },
  names(start) {
    try {
      return [...new Set([...Object.keys(localStorage), ...memory.keys()])].filter((k) => k.startsWith(start));
    } catch {
      return [...memory.keys()].filter((k) => k.startsWith(start));
    }
  },
};

/** A game as text, every number whole, so that the game taken up from it goes on exactly as the one that was closed. */
export const pack = (state) => JSON.stringify(state);

/** A game's text without its mark. */
const plain = (text) => text.replace(/,"mark":"[^"]*"}$/, '}');
/** A number that another text hardly ever has. */
const sum = (text) => {
  let n = 0;
  for (let i = 0; i < text.length; i++) n = (n * 31 + text.charCodeAt(i)) | 0;
  return n;
};
const marks = new Map(); // a text is looked at once
/**
 * Whose play a copy is, one window's since it began or went on, and how far it got. It is kept in the game's text, as
 * "window.12.sum", where the version before this one leaves it. That one may carry it on to a game that it changed: when the
 * sum is not the game's, the mark is that of the copy it was played on from.
 */
function mark({ data, id }) {
  if (!marks.has(data.state)) {
    if (marks.size > 500) marks.clear();
    const [, leg, n, own] = /,"mark":"(.+)\.(\d+)\.(-?\d+)"}$/.exec(data.state.slice(-80)) ?? [];
    const game = sum(plain(data.state));
    marks.set(data.state, { ...(leg && { leg, n: Number(n) }), game, carried: game !== Number(own) });
  }
  const { game, carried, ...found } = marks.get(data.state);
  if (found.leg && !carried) return found;
  // Written by hand, or by the version before this one: how long it ran and the game itself are all there is to go by.
  return { leg: `${data.device}/${data.run ?? id}`, n: data.steps, bare: `game ${data.steps}.${game}`, from: found.leg && found };
}
/** The plays that a copy holds, each with how far. */
function plays(copy) {
  const { leg, n, from, bare } = mark(copy);
  return { ...(from && { [from.leg]: from.n }), ...copy.legs, [leg]: n, ...(bare && { [bare]: 0 }) };
}
/** Whether a copy with these `legs`, each play it holds and how far, is `other` or was played on from it. */
function holds(legs, other) {
  const { leg, n, bare } = mark(other);
  return bare ? bare in legs || n < (legs[leg] ?? -1) : n <= (legs[leg] ?? -1);
}
/** Whether a record is this very copy, or the same play further on. A line laid while it is paused changes a game and not its steps. */
const further = (record, copy) => plain(record.data.state) === plain(copy.data.state) || (!mark(copy).bare && mark(record).leg === mark(copy).leg && mark(record).n > mark(copy).n);

/** `changed()` is called when what is kept, or what waits to be saved, has changed. */
export function makeStore(handroll, changed = () => {}, wait = RETRY) {
  const device = local.get('branchline.device', null) ?? crypto.randomUUID();
  local.set('branchline.device', device);
  let who = local.get('branchline.who', 'owner'); // whose countries these are: two people may use one phone
  // The games that were on this phone when this window opened, or that the person asked to send. A clock can be set back.
  const met = new Set(local.names(HERE).map((name) => local.get(name, null)?.data?.state));
  let known = []; // the records, as last read or written
  let refusals = 0; // how often a waiting write was refused
  let listed = new Map(); // the version of each record in the last list read: with no signal that is an old list
  let mine = null; // what this window plays: { leg, n, legs, text, id, version }
  let work = null;
  let again = false;
  let timer;

  const prefix = () => `${HERE}${who}.`;
  const latest = () => `branchline.latest.${who}`; // the play written down last on this phone
  // The version before this one may be open in another window, and is what a phone goes back to. It finds a copy by a name of
  // its own, its `run`, and would send one that waits, over what it saved itself. So to it, that one was refused and has no
  // record: it is listed, and can be gone on with or sent when the person asks.
  const named = ({ slot, ...copy }) => {
    const { id, version, refused } = copy;
    const hidden = copy.due ? { id: null, version: 0, refused: refused ?? LATER, ours: { id, version, refused } } : { ours: undefined };
    return [prefix() + slot, { ...copy, ...hidden, run: slot, data: { ...copy.data, run: slot } }];
  };
  const put = (copy) => local.set(...named(copy));
  const drop = ({ slot }) => local.set(prefix() + slot, null);
  const by = (r) => (r.made_here ? who : (r.created_by ?? 'owner'));
  const own = (r) => by(r) === who;

  /** The copies on this phone, without those that another one was played on from. */
  function copies() {
    const all = local
      .names(prefix())
      .map((name) => ({ ...local.get(name, null), slot: name.slice(prefix().length) }))
      .filter((c) => c.data)
      .map((c) => ({ ...c, ...(c.due && c.ours && { refused: undefined, ...c.ours }), legs: plays(c) }));
    return all.filter((c) => !all.some((o) => o.slot !== c.slot && holds(o.legs, c)));
  }
  /** What a copy is by now, as its window may have played on. None once another copy has gone on from it. */
  const now = (copy) => copies().find((c) => mark(c).leg === mark(copy).leg);
  /** Lets go of the copies that this one was played on from. */
  function replace({ slot, legs }) {
    for (const name of local.names(prefix())) {
      const old = local.get(name, null);
      if (name !== prefix() + slot && old?.data && holds(legs, old)) local.set(name, null);
    }
  }

  const learn = (record, data) => {
    const old = known.find((r) => r.id === record.id);
    known = [{ kind: 'country', created: Date.now(), ...old, ...(old ? {} : { made_here: true }), ...record, data }, ...known.filter((r) => r !== old)];
  };
  /** Reads the records, and gives how many writes wait in Handroll's queue. */
  async function list() {
    const all = [];
    let cursor;
    const before = await handroll.queue.count();
    const told = refusals;
    do {
      const page = await handroll.records.list({ kind: 'country', limit: 100, ...(cursor && { cursor }) });
      all.push(...page.records);
      cursor = page.cursor;
    } while (cursor && all.length < 500);
    const waiting = await handroll.queue.count();
    // One read while a write left the queue shows that write as saved, also when it was refused.
    if (waiting < before || refusals !== told) return list();
    known = all;
    listed = new Map(all.map((r) => [r.id, r.version]));
    return waiting;
  }

  /** Two records of one play come from a first save that was made twice, or a window of the version before: the further one stays. */
  async function mend() {
    const ours = known.filter((r) => own(r) && !r.pending);
    const here = copies();
    for (const r of ours) {
      const twin = ours.find((o) => o !== r && known.includes(o) && mark(o).leg === mark(r).leg && (mark(o).n > mark(r).n || (mark(o).n === mark(r).n && o.created < r.created)));
      // Or a first save landed late, when what was played on from it had been saved in another record.
      const late = here.some((c) => holds(c.legs, r) && !further(r, c) && ours.some((o) => o.id === c.id && o !== r && further(o, c)));
      // Or the version before this one played on from it, and made a record of its own.
      const older = ours.some((o) => mark(o).from && known.includes(o) && holds({ [mark(o).from.leg]: mark(o).from.n }, r));
      if (!twin && !late && !older) continue;
      await handroll.records.remove(r.id, r.version);
      known = known.filter((k) => k !== r);
    }
  }

  /**
   * Lets go of what was taken away elsewhere. A list can be an old one, so a saved country that it lacks is asked for by
   * itself: Handroll says when it is gone, and with no signal there is no answer.
   */
  async function forget() {
    for (const copy of copies()) {
      if (copy.due || listed.has(copy.id)) continue;
      const gone = await handroll.records.get(copy.id).then(
        (r) => r.deleted,
        (error) => error.status === 404,
      );
      const c = now(copy);
      if (gone && c && !c.due) drop(c);
    }
  }

  /** Makes a country of its own of a copy. */
  function part(copy) {
    const slot = crypto.randomUUID();
    const next = { ...copy, slot, id: null, version: 0, tried: 0, data: { ...copy.data, run: slot } };
    drop(copy);
    put(next);
    return next;
  }

  /** Handroll holds this record of a copy. What was played since still waits. */
  function settle(copy, record) {
    const c = now(copy);
    replace(copy);
    if (c) put({ ...c, id: record.id, version: record.version, tried: 0, refused: undefined, due: !further(record, c) });
  }

  /** Saves one copy. True when something is left to do for it. */
  async function deliver(copy, waiting) {
    for (let tries = 0; tries < 4; tries++) {
      copy = now(copy);
      if (!copy?.due) return false;
      const { id, version, legs } = copy;
      // The version before this one writes over what has its phone's name, so to it a record from here is another phone's.
      const data = mark(copy).bare ? copy.data : { ...copy.data, device: `${device}.2` };
      const record = known.find((r) => r.id === id) ?? known.find((r) => own(r) && holds(legs, r));
      if (record && further(record, copy)) {
        if (!record.pending) settle(copy, record); // else Handroll's own queue has it, and says when it lands or is refused
        return false;
      }
      // Nor is it queued twice where the list is too old to have the record.
      if (waiting && copy.queued === mark(copy).n) return false;
      if (record && !holds(legs, record) && (record.version >= version || mark(copy).bare)) {
        // Played on elsewhere, and not from this: it is a country of its own.
        copy = part(copy);
        continue;
      }
      try {
        let res;
        if (record ?? id) res = await handroll.records.update(record?.id ?? id, data, record?.version ?? version);
        else {
          // A first save that was cut off may have landed: it is looked for again before a second is made.
          if (copy.tried && Date.now() - copy.tried < wait) return true;
          put({ ...copy, tried: Date.now() });
          res = await handroll.records.create('country', data);
        }
        learn({ ...res.record, pending: Boolean(res.queued) }, data);
        const c = now(copy);
        // The version of a write that only waits is a guess, which another phone's save may come to have. It is not kept.
        if (!res.queued) settle(copy, { ...res.record, data });
        else if (c) put({ ...c, id: res.record.id, queued: mark(copy).n });
        return Boolean(c) && !further({ data }, c);
      } catch (error) {
        const { current } = error;
        const c = now(copy);
        if (!c) return false;
        if (current && !current.deleted) {
          known = [...known.filter((r) => r.id !== current.id), { ...known.find((r) => r.id === current.id), ...current }];
          continue;
        }
        if (error.status === 404 || current) {
          known = known.filter((r) => r.id !== (record?.id ?? id));
          if (current && further(current, c)) {
            drop(c); // it had landed, and then it was taken away
            return false;
          }
          // Taken away elsewhere while it was played here: it is kept as a country of its own.
          copy = part(c);
          continue;
        }
        // Any other refusal stands until the person asks again, but one for want of room is tried at each look: room may be made.
        if (error.status >= 400 && error.status < 500 && ![401, 408, 429].includes(error.status)) {
          put({ ...c, tried: 0, refused: error.message, full: error.code === 'quota' });
          return false;
        }
        throw error;
      }
    }
    return true;
  }

  async function drain() {
    if (work) {
      again = true;
      return work;
    }
    work = (async () => {
      do {
        again = false;
        let left = false;
        let failed = null;
        const waiting = await list();
        await mend().catch(() => {}); // another day will do
        await forget();
        // Oldest first, so that this person's other phones too go on with the one played last. One that Handroll does not
        // take holds back no other.
        // What a window of the version before wrote since this one was opened is its own to send.
        const due = copies().filter((c) => c.due && (!c.refused || c.full) && (!mark(c).bare || met.has(c.data.state)));
        for (const copy of due.sort((a, b) => a.at - b.at)) {
          try {
            left = (await deliver(copy, waiting)) || left;
          } catch (error) {
            failed = error;
          }
        }
        tidy();
        if (left) {
          clearTimeout(timer);
          timer = setTimeout(() => drain().catch(() => {}), wait);
        }
        if (failed && !again) throw failed;
      } while (again);
    })().finally(() => {
      work = null;
      changed();
    });
    return work;
  }
  /** The country played last stays on the phone when Handroll has it too, so that the title has it at once. */
  function tidy() {
    const played = local.get(latest(), null);
    for (const c of copies()) {
      if (c.due) continue;
      const shown = c.shown || listed.get(c.id) >= c.version;
      if (shown && mark(c).leg !== played) drop(c);
      else if (shown && !c.shown) put({ ...c, shown });
    }
  }

  // A write that waited in Handroll's queue was refused. A list read meanwhile may have shown it as saved, and the notice can
  // come twice and late, so what it held waits again until a reading shows where it stands. The record is found again by what it went on from.
  handroll.on('write-failed', (error) => {
    const { body } = error.request ?? {};
    // One that Handroll holds already, if only in the trash, has nothing left to save.
    if (!body?.data || (error.current && further(error.current, body))) return;
    refusals++;
    const { leg, n } = mark(body);
    const name = body.data.run && !local.get(prefix() + body.data.run, null) ? body.data.run : crypto.randomUUID();
    const copy = copies().find((c) => holds(c.legs, body)) ?? { slot: name, legs: { [leg]: n }, at: Date.now(), data: body.data };
    put({ ...copy, id: null, version: 0, due: true, tried: 0, queued: 0 });
    drain().catch(() => {});
  });

  /** Every country as this phone knows it: what waits here, what Handroll has that no list has shown, and the records. */
  function view() {
    const here = copies();
    const due = here.filter((c) => c.due);
    const saved = here.filter((c) => !c.due);
    const item = (c) => ({ id: c.id, version: c.version, legs: c.legs, data: c.data, updated: c.at, mine: true, waits: c.due, refused: c.refused });
    return [
      ...due.map(item),
      ...saved.filter((c) => !known.some((r) => r.id === c.id)).map(item),
      ...known
        .filter((r) => !(own(r) && due.some((c) => holds(c.legs, r))))
        .map((r) => {
          const c = saved.find((o) => o.id === r.id && o.version > r.version);
          return { ...r, maker: by(r), mine: own(r), ...(c && { version: c.version, legs: c.legs, data: c.data, updated: Math.max(r.updated, c.at) }) };
        }),
    ];
  }

  return {
    /** Says who is there, by their id, null for the owner. */
    person(id) {
      who = id ?? 'owner';
      local.set('branchline.who', who);
    },
    /** Starts keeping a country: a new one, or one that `last` or `all` gave. */
    begin(from = null) {
      const leg = crypto.randomUUID();
      mine = { leg, n: 0, legs: {}, text: null, id: null, version: 0 };
      if (from) Object.assign(mine, { legs: plays(from), text: plain(from.data.state), id: from.id, version: from.version });
    },
    /** Lets go of the country being played. */
    rest() {
      mine = null;
    },
    /** Writes the game down on this phone at once. */
    jot(game) {
      if (!mine) return;
      const { mark: _, ...state } = game.state;
      const text = pack(state);
      if (text === mine.text) return; // nothing was played here since
      mine.text = text;
      mine.legs[mine.leg] = ++mine.n;
      // What it goes on from may have been saved since it was taken up.
      const here = copies();
      const base = here.filter((c) => holds(mine.legs, c));
      const { id, version } = base.find((c) => c.id) ?? mine;
      const copy = {
        legs: mine.legs,
        id,
        version,
        tried: Math.max(0, ...base.map((c) => c.tried ?? 0)),
        at: Date.now(),
        due: true,
        data: {
          number: state.number,
          name: game.land.name,
          calm: state.calm,
          carried: state.carried,
          towns: state.towns.length,
          steps: state.t,
          over: Boolean(state.over),
          device,
          state: pack({ ...state, mark: `${mine.leg}.${mine.n}.${sum(text)}` }),
        },
      };
      local.set(latest(), mine.leg);
      const own = here.find((c) => mark(c).leg === mine.leg)?.slot ?? crypto.randomUUID();
      // On a full phone it takes the place of one that it was played on from, or that Handroll has. The version before this
      // one may be writing in the place of its own.
      const places = [...base, ...here.filter((c) => !c.due)].filter((c) => !mark(c).bare).map((c) => c.slot);
      const slot = [own, ...places].find((s) => local.store(...named({ ...copy, slot: s })));
      if (slot) replace({ ...copy, slot });
      else put({ ...copy, slot: own });
    },
    /** Writes it down and sends it. */
    save(game) {
      this.jot(game);
      return drain();
    },
    /** Reads what Handroll has, and sends what waits here. */
    load: drain,
    /** Tries again what Handroll would not take. */
    retry() {
      for (const c of copies().filter((c) => c.refused)) {
        met.add(c.data.state);
        put({ ...c, refused: undefined });
      }
      return drain();
    },
    /** The country to go on with: the last one that was played and not finished, here or on another of this person's phones. */
    last() {
      const all = view().filter((c) => c.mine);
      const played = all.find((c) => mark(c).leg === local.get(latest(), null));
      // This phone's own come to Handroll in the order they were sent, which a refusal or a cut-off save changes.
      const at = (c) => (c !== played && c.data.device?.startsWith(device) ? Math.min(c.updated, (played?.updated ?? Infinity) - 1) : c.updated);
      return all.filter((c) => !c.data.over && sound(c.data.state)).sort((a, b) => at(b) - at(a))[0];
    },
    /** Every country, with those that only this phone has yet. `waits` marks these, and `refused` says why one was not taken. */
    all() {
      return view().sort((a, b) => b.updated - a.updated);
    },
    /** This person's other goes at a country, for the best and to know a first one. */
    goes(number, calm) {
      return view().filter((c) => c.mine && c.data.number === number && c.data.calm === calm && !(mine && holds(mine.legs, c)));
    },
  };
}
