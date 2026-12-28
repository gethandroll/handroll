// What the app asks of Handroll. Reads, and changes to a record, go straight to the server (`no-store` passes the service
// worker by), so an answer is never an old one and a refusal comes back to the store that can mend it. New photos and new
// records go through the service worker: with no signal it keeps them in its own queue too, and on some phones sends them
// while the app is closed. Each is made with its id here, so sent twice it is still one.
//
// Every call throws `{status, code, message, current, retry}` when it was not done; status 0 is no answer at all.
import { handroll } from '/_handroll/client.js';
import { local } from './page.js';

const WAIT = 30_000;
/**
 * Who this phone is signed in as, by the name each answer of the server carries. A write says who made it, and the server
 * refuses one of somebody else than who is signed in by then, so no change ever goes out under another name.
 */
export const signed = { as: undefined, changed: () => {} };
function heard(res) {
  const person = res.headers.get('handroll-person');
  if (person && person !== signed.as) signed.changed(person);
}

async function ask(method, path, { body, type, key, by, worker = false } = {}) {
  let res;
  let answer;
  try {
    res = await fetch(path, {
      method,
      ...(!worker && { cache: 'no-store' }),
      headers: { ...(body !== undefined && { 'content-type': type ?? 'application/json' }), ...(key && { 'idempotency-key': key }), ...(by && { 'handroll-by': by }) },
      body: body === undefined || body instanceof Blob ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(WAIT),
    });
    answer = await res.json().catch(() => null);
    if (!worker || res.status === 409) heard(res); // the service worker can answer from its queue, but a refusal is the server's
  } catch {
    throw Object.assign(new Error('No answer'), { status: 0, code: 'offline' });
  }
  if (res.status === 202) return { queued: true };
  // Refused for who sent it, not for what it says: it waits for them.
  if (res.status === 409 && by && ![by, null].includes(res.headers.get('handroll-person'))) throw Object.assign(new Error('Somebody else is signed in'), { status: 401, code: 'another' });
  if (!res.ok) throw Object.assign(new Error(answer?.error?.message ?? `HTTP ${res.status}`), answer?.error, { status: res.status, retry: Number(res.headers.get('retry-after')) || 0 });
  return answer;
}

async function whoIn(res) {
  if (!res.ok) throw Object.assign(new Error('Not known'), { status: res.status });
  const { me, people } = await res.json();
  return { at: Date.parse(res.headers.get('date')) || 0, as: res.headers.get('handroll-person') ?? me.id ?? 'owner', me, people };
}

const at = (id) => `/api/records/${encodeURIComponent(id)}`;
export const net = {
  /** A page of every record, the last changed first: `{records, cursor}`. */
  list: (cursor) => ask('GET', `/api/records?limit=200${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`),
  /** The record, in the trash or not, or null when there is none. */
  get: (id) => ask('GET', at(id)).catch((error) => (error.status === 404 ? null : Promise.reject(error))),
  upload: (id, kind, blob, by, worker) => ask('PUT', `/api/files/${id}?kind=${kind}`, { body: blob, type: blob.type, by, worker }),
  /** A photo's bytes, from the server or as this phone last showed it. */
  async photo(id) {
    const res = await fetch(handroll.files.url(id));
    if (!res.ok) throw Object.assign(new Error('No photo'), { status: res.status });
    return res.blob();
  },
  create: ({ id, kind, data, by }) => ask('POST', '/api/records', { body: { id, kind, data }, key: id, by, worker: true }),
  update: (id, data, version, key, by) => ask('PUT', at(id), { body: { data, version }, key, by }),
  remove: (id, version, key, by) => ask('DELETE', `${at(id)}?version=${version}`, { key, by }),
  undo: (event, by) => ask('POST', '/api/undo', { body: { event_id: event }, by }),
  /** Who is here, `{as, me, people}`, by the server. */
  async who() {
    const answer = await whoIn(await fetch('/api/me', { cache: 'no-store' }));
    local.set('who', answer);
    return answer;
  },
  /**
   * Who was here last, for a page opened with no signal: by the server's last word to the app, or by what the service
   * worker kept of a sign-in since. Null when neither ever heard.
   */
  async whoLast() {
    const signIn = await caches
      .match('/api/me')
      .then((res) => res && whoIn(res))
      .catch(() => null);
    const last = local.get('who');
    return signIn && !(last?.at > signIn.at) ? signIn : last;
  },
  /** How many writes the service worker still holds. */
  queued: () => handroll.queue.count(),
  /**
   * Asks the service worker to send what it holds. By itself it does so when the app is opened or shown or the phone says it
   * is online, and not when a slow network comes to life or the minute of a rate limit is over.
   */
  nudge: () => navigator.serviceWorker?.controller?.postMessage({ type: 'FLUSH', why: 'stowaway' }),
};
