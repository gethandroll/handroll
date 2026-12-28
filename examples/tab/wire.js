// The app's own requests to Handroll. Reading goes through the data client. Writing sends the same requests as the client
// does, with two things it leaves out: the record's id, made with the tap, so that something sent twice is saved once; and
// who made the change, so that Handroll refuses it if somebody else has signed in on this phone since.

const PATIENCE = 20_000; // a write that hangs longer is tried again: sending one twice is safe
const LOOK = 10_000; // a reading that hangs longer is given up, and asked for again later

const failure = (status, error) => Object.assign(new Error(error?.message ?? (status ? `HTTP ${status}` : 'No connection')), { code: status ? 'http' : 'offline' }, error, { status });

/** The answer, or a failure like that of no connection when it takes too long: a request that hangs ends no other way. */
const soon = (answer) => Promise.race([answer, new Promise((_, no) => setTimeout(() => no(failure(0)), LOOK))]);

export function makeWire(client, storage) {
  let owner = storage.get('tab.owner'); // the owner's own id, which only an answer of the server names
  let shared = false;
  async function write(method, path, body, who) {
    const headers = { 'content-type': 'application/json', 'idempotency-key': crypto.randomUUID() };
    const by = who === 'owner' ? owner : who;
    if (by) headers['handroll-by'] = by;
    let res;
    let answer;
    try {
      res = await fetch(path, { method, headers, body: JSON.stringify(body), signal: AbortSignal.timeout(PATIENCE) });
      answer = await res.json();
    } catch {
      if (!res || res.ok) throw failure(0);
    }
    // The data client asks for the changes of others once one of its own answers says that there are any. These are not its own.
    if (!shared && res.headers.get('handroll-shared') === '1') {
      shared = true;
      client.me().catch(() => {});
    }
    if (res.status === 202) return { queued: true };
    if (!res.ok) throw failure(res.status, answer?.error);
    return { record: answer.record };
  }
  return {
    /**
     * Who holds this phone: `{who, people, live}`, `who` being 'owner' or a person's id and `live` false when it is the last
     * answer, kept by the phone. Throws with status 401 when the phone is signed out.
     */
    async me() {
      let res;
      try {
        res = await fetch('/api/me', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
        if (res.ok) {
          const { me, people } = await res.json();
          if (me.id === null) storage.set('tab.owner', (owner = res.headers.get('handroll-person')));
          return { who: me.id ?? 'owner', people, live: true };
        }
      } catch {}
      if (res?.status === 401) throw failure(401);
      const { me, people } = await soon(client.me());
      return { who: me.id ?? 'owner', people, live: false };
    },
    list: (kind, cursor) => soon(client.records.list({ kind, limit: 200, cursor })),
    get: (id) => soon(client.records.get(id)),
    create: (kind, id, data, who) => write('POST', '/api/records', { kind, data, id }, who),
    update: (id, data, version, who) => write('PUT', `/api/records/${encodeURIComponent(id)}`, { data, version }, who),
    /** Writes in Handroll's own queue on this phone. */
    waiting: () => client.queue.count(),
  };
}

/** What this phone keeps for itself. Where the browser keeps nothing it lasts as long as the page does. */
export function makeStorage(real) {
  const memory = new Map();
  const raw = (key) => {
    try {
      return real.getItem(key);
    } catch {
      return null;
    }
  };
  return {
    get(key) {
      try {
        return JSON.parse(memory.get(key) ?? raw(key) ?? 'null');
      } catch {
        return null;
      }
    },
    /** False when it is only in memory: a full phone, or a browser that keeps nothing. */
    set(key, value) {
      const text = JSON.stringify(value);
      try {
        real.setItem(key, text);
        memory.delete(key);
        return true;
      } catch {
        memory.set(key, text);
        return false;
      }
    },
    drop(key) {
      memory.delete(key);
      try {
        real.removeItem(key);
      } catch {}
    },
    keys(start) {
      const keys = new Set(memory.keys());
      try {
        for (let i = 0; i < real.length; i++) keys.add(real.key(i));
      } catch {}
      return [...keys].filter((key) => key.startsWith(start));
    },
  };
}
