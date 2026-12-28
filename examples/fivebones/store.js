// The score book on this phone: what Handroll holds, and the finished games it has not taken yet (`out` in keep.js). A
// game gets its id when it starts and is sent under it however often that takes, so one whose answer was lost is saved
// once. It is crossed off only when Handroll has answered that it has it.
import { inOrder, readGame } from './book.js';
import { now, put } from './keep.js';

const RETRY = 15_000;
/** How long an answer is waited for before the game is sent again. */
const PATIENCE = 20_000;

/** `changed()`: there is something new to show. `told(text)`: something to tell the person. */
export function createStore(handroll, { changed, told }) {
  let records = new Map();
  let state = 'reading'; // 'reading', 'whole', 'part' (some pages could not be read) or 'failed'
  let signedOut = false;
  let full = ''; // why there is no room for another record, while there is none
  let sending = false;
  let retry = 0;
  let turn = 0;
  const leaving = new Set(); // being removed

  /** `records.create` picks an id of its own at each call. This is the same request with the game's, which is its key too. */
  async function create(id, data) {
    let res;
    try {
      res = await fetch('/api/records', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': id },
        body: JSON.stringify({ kind: 'game', id, data }),
        signal: AbortSignal.timeout(PATIENCE),
      });
    } catch {
      throw Object.assign(new Error('There is no connection.'), { status: 0 });
    }
    const answer = await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Error(answer?.error?.message ?? `HTTP ${res.status}`), answer?.error, { status: res.status });
    // 202: the phone's own queue holds it until there is a connection.
    return res.status === 202 ? { id, data, created: answer.at, version: 1, pending: true } : answer.record;
  }

  const cross = (id) => put(({ out: { [id]: _, ...out } }) => ({ out }));

  /**
   * Looks again in a while, as long as something waits. Handroll's queue sends what it holds when the browser says that it
   * is online or the app is shown again, and not every browser says so. A write made while there is a connection starts
   * the queue as well, so once the server answers, the game is sent again under its own key.
   */
  function later() {
    clearTimeout(retry);
    if (!Object.values(now().out).some(({ why }) => !why)) return;
    retry = setTimeout(async () => {
      const live = !document.hidden && (await fetch('/api/me', { cache: 'no-store', signal: AbortSignal.timeout(5000) }).then((res) => res.ok, () => false));
      if (live) await send(true);
      else later();
    }, RETRY);
  }

  /** Sends what the book has not taken, one after another; what the queue holds only when `all`. */
  async function send(all = false) {
    if (sending) return;
    sending = true;
    clearTimeout(retry);
    for (const [id, { data, why }] of Object.entries(now().out)) {
      if (why || (!all && records.get(id)?.pending)) continue;
      try {
        const record = await create(id, data);
        records.set(id, record);
        if (record.pending) continue;
        cross(id);
        signedOut = false;
        full = '';
      } catch (error) {
        if (error.code === 'quota') {
          // The account is full. The game waits here, and is sent again until there is room.
          full = error.message;
          break;
        } else if (error.current) {
          // It had arrived, and this phone never heard.
          if (!error.current.deleted) records.set(id, error.current);
          cross(id);
          signedOut = false;
          full = '';
        } else if (error.status === 401) {
          signedOut = true;
          break;
        } else if (error.status >= 400 && error.status < 500 && ![408, 409, 429].includes(error.status)) refused(id, error.message);
        else break;
      }
      changed();
    }
    sending = false;
    changed();
    later();
  }

  /** The book will not have it as it is. It stays on this phone, and the person is told. */
  const refused = (id, why) => put(({ out }) => ({ out: out[id] ? { ...out, [id]: { ...out[id], why } } : out }));

  /** Reads the whole book, page by page. What cannot be read now keeps what was read before. */
  async function load() {
    const mine = ++turn;
    const found = new Map();
    let whole = true;
    let cursor;
    do {
      try {
        const page = await handroll.records.list({ kind: 'game', limit: 200, cursor });
        for (const record of page.records) found.set(record.id, record);
        cursor = page.cursor;
      } catch (error) {
        if (error.status === 401) signedOut = true;
        whole = false;
        break;
      }
      if (mine !== turn) return;
    } while (cursor);
    if (mine !== turn) return;
    if (whole || found.size) {
      // A part of the book read now lays over what was known, and takes nothing away.
      records = whole ? found : new Map([...records, ...found]);
      state = whole ? 'whole' : 'part';
    } else if (state !== 'whole') state = records.size ? 'part' : 'failed';
    if (whole) signedOut = false;
    for (const id of Object.keys(now().out)) if (records.has(id) && !records.get(id).pending) cross(id);
    changed();
    send();
  }

  handroll.on('change', load);
  handroll.on('auth-required', () => {
    signedOut = true;
    changed();
  });
  handroll.on('write-failed', (error) => {
    const { method, body } = error.request ?? {};
    if (method === 'POST' && body?.id) {
      records.delete(body.id);
      // One that only waited too long is sent again: it is still in `out`.
      if (error.status === 422 || error.status === 403) refused(body.id, error.message);
    } else if (method === 'DELETE') told('A game you removed is back: it was changed on another phone meanwhile.');
    load();
  });
  addEventListener('online', () => send());

  return {
    load,
    send,
    get state() {
      return state;
    },
    get signedOut() {
      return signedOut;
    },
    get full() {
      return full;
    },
    /** The games to show, the newest first. `sent` is false for one only this phone has. */
    games() {
      const { out } = now();
      const here = Object.entries(out).filter(([id]) => !records.has(id) || records.get(id).pending);
      const all = new Map([...records].map(([id, record]) => [id, { ...record, sent: true }]));
      for (const [id, { data, why }] of here) all.set(id, { created: Date.now(), ...records.get(id), id, data, sent: false, why });
      return inOrder(
        [...all.values()].flatMap((record) => {
          const game = !leaving.has(record.id) && !record.deleted && readGame(record);
          return game ? [{ ...game, sent: record.sent, why: record.why }] : [];
        }),
      );
    },
    /** How many records there are that say nothing a game can be shown from. */
    unread: () => [...records.values()].filter((record) => !record.deleted && !readGame(record)).length,
    /** Takes a game out of the book. Gives what brings it back, or null when it could not be taken out. */
    async remove(id) {
      const { out } = now();
      const record = records.get(id);
      if (out[id]?.why) {
        cross(id);
        changed();
        return async () => {
          put((kept) => ({ out: { ...kept.out, [id]: out[id] } }));
          changed();
        };
      }
      if (!record) return null;
      leaving.add(id);
      changed();
      try {
        const res = await handroll.records.remove(id, record.version);
        records.delete(id);
        void load(); // one under way may still bring it
        if (!res.queued)
          return async () => {
            await handroll.undo(res.event_id);
            await load();
          };
        // Taken out while there is no connection: it comes back as a new record that says the same.
        return async () => {
          put((kept) => ({ out: { ...kept.out, [crypto.randomUUID()]: { data: record.data } } }));
          await send();
        };
      } catch (error) {
        if (error.current) records.set(id, error.current);
        if (error.code === 'not_found' || error.current?.deleted) records.delete(id);
        else told(error.code === 'stale' ? 'Not removed: it was changed on another phone. This is how it is now.' : 'Not removed. Check the connection and try again.');
        return null;
      } finally {
        leaving.delete(id);
        changed();
      }
    },
  };
}
