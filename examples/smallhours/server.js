// How the log talks to the server. It does not use the data client, which answers a read from the phone and queues a write
// when there is no signal, both without this app hearing of it: what is read here is the server's own or says that it is
// not, and what is written has reached the server or is still with the app.

/**
 * With no answer from the server the phone gives the last one it kept, as if nothing were wrong. The server names the person
 * in a header of each of its answers, and a kept answer has none: so the answer itself tells which it is.
 */
const own = (res) => res.headers.has('handroll-person');

/** A request the phone's worker leaves alone: it reaches the server, or fails. */
const past = (ms) => ({ cache: 'no-store', signal: AbortSignal.timeout(ms) });

// How far this phone's clock is behind the server's. A little is the way there and back. Half a day or more is a wrong date,
// which a person sees.
let skew = 0;
function compare(res, began) {
  const at = Date.parse(res.headers.get('date'));
  if (!own(res) || Number.isNaN(at) || Date.now() - began > 4000) return;
  const behind = at + 500 - (began + Date.now()) / 2;
  skew = Math.abs(behind) > 90_000 && Math.abs(behind) < 12 * 3_600_000 ? Math.round(behind) : 0;
}

async function call(path, init) {
  const by = init?.headers?.['handroll-by'];
  let res;
  const began = Date.now();
  try {
    res = await fetch(path, init);
    // Not of an answer the phone may have kept: that has the time it was made.
    if (init?.cache === 'no-store') compare(res, began);
  } catch {
    throw Object.assign(new Error('There is no connection.'), { status: 0 });
  }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw Object.assign(new Error(), { message: `HTTP ${res.status}` }, body?.error, { status: res.status, own: own(res), other: !!by && own(res) && res.headers.get('handroll-person') !== by });
  return { res, body };
}

/**
 * A write, straight to the server and under the name of who tapped it: the server refuses it, and the error says `other`,
 * when somebody else is signed in. Sent again with the same key it is answered as it was the first time.
 */
const write = async (method, path, { person }, key, body) =>
  (await call(path, { ...past(20_000), method, headers: { 'handroll-by': person, 'idempotency-key': key, ...(body && { 'content-type': 'application/json' }) }, ...(body && { body: JSON.stringify(body) }) })).body;
const record = (id) => `/api/records/${encodeURIComponent(id)}`;

/** A page of a kind, newest change first: `{records, cursor, live}`. */
async function list(kind, cursor) {
  const path = `/api/records?${new URLSearchParams({ kind, ...(cursor && { cursor }), limit: 200 })}`;
  // Through the phone's worker first, which keeps the answer for when there is no signal.
  const first = await call(path).catch((error) => ({ error }));
  if (first.error && first.error.own) throw first.error;
  if (!first.error && own(first.res)) return { ...first.body, live: true };
  // It gives up on the server after five seconds, and with no room to keep an answer. Then the server is asked past it.
  const second = await call(path, past(20_000)).catch((error) => ({ error }));
  if (!second.error && own(second.res)) return { ...second.body, live: true };
  if (first.error) throw second.error ?? first.error;
  return { ...first.body, live: false };
}

/** One record as the server has it, a deleted one with `deleted` set, or null when it has none. Throws when it does not answer. */
async function get(id) {
  try {
    const { res, body } = await call(record(id), past(5000));
    if (own(res)) return body;
  } catch (error) {
    if (error.status === 404 && error.own) return null;
    throw error;
  }
  throw Object.assign(new Error('The server did not answer.'), { status: 0 });
}

export const server = {
  list,
  get,
  create: (op) => write('POST', '/api/records', op, op.id, { kind: op.kind, data: op.data, id: op.id }),
  update: (op, data, version) => write('PUT', record(op.id), op, `${op.op}.${version}`, { data, version }),
  remove: (op, version) => write('DELETE', `${record(op.id)}?version=${version}`, op, op.op),
  /** Undoes a delete by the `event_id` it answered. */
  undo: (op, event) => write('POST', '/api/undo', op, op.op, { event_id: event }),
  /** Who is signed in, and who else is in the log: `{person, me, people}`. With no signal, as the phone last heard. */
  async who() {
    const { res, body } = await call('/api/me');
    return { ...body, person: res.headers.get('handroll-person') };
  },
  /** The time by the server's clock, as near as this phone knows it. */
  time: () => Date.now() + skew,
  /** The number of the last change the server has, or null when it does not say. A log read after it was asked has that change. */
  last: () => call('/api/changes', past(5000)).then(({ res, body }) => (own(res) ? body.last : null), () => null),
  /** Whether the server can be reached at all. */
  reached: () => fetch('/api/changes', past(5000)).then(own, () => false),
};
