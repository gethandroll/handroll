// One write to Handroll. The data client makes a record's id and a write's key itself, new each time. This app has to say
// both: the id is made with the tap, so a record sent twice is one record, and a write whose answer was lost is sent again
// under its first key (store.js). Reads, events and the queue are the client's, and the service worker queues these
// writes offline as it does the client's own.
const ANSWER = 20_000;

const WHO = 'handroll-person';
/**
 * Who is signed in: `{me, people}`, as the client's `me()` answers, and `person`, what Handroll calls them, the owner too, who
 * has no id there. Answered from this phone with no signal, as it was last.
 */
export async function whoIsIt() {
  const res = await fetch('/api/me', { signal: AbortSignal.timeout?.(ANSWER) });
  const json = await res.json();
  if (!res.ok) throw Object.assign(new Error(json?.error?.message), { status: res.status });
  return { me: json.me, people: json.people, person: res.headers.get(WHO) };
}

/**
 * `{record}`, or `{queued: true}` when this phone's queue took it. Throws `{status, code, message, current}`; status 0 is no
 * answer. `by` is whose change it is: signed in as somebody else by now, Handroll refuses it, and the code is `stranger`.
 */
export async function write(method, id, { kind, data, version }, key, by) {
  const path = `/api/records${method === 'POST' ? '' : `/${encodeURIComponent(id)}`}${method === 'DELETE' ? `?version=${version}` : ''}`;
  const body = method === 'POST' ? { id, kind, data } : method === 'PUT' ? { data, version } : undefined;
  let res;
  let json;
  try {
    res = await fetch(path, {
      method,
      headers: { 'idempotency-key': key, ...(by && { 'handroll-by': by }), ...(body && { 'content-type': 'application/json' }) },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout?.(ANSWER),
    });
    json = await res.json();
  } catch (error) {
    if (!res) throw Object.assign(new Error('No answer', { cause: error }), { status: 0, code: 'offline' });
  }
  if (res.status === 202 && json?.queued) return { queued: true };
  // The same 409 as for a record that is there already, so it is told by the name in the answer.
  const now = res.headers.get(WHO);
  if (res.status === 409 && by && now && now !== by) throw Object.assign(new Error('Somebody else is signed in'), { status: 409, code: 'stranger' });
  if (!res.ok || !json) throw Object.assign(new Error(json?.error?.message ?? `HTTP ${res.status}`), { code: 'http', ...json?.error, status: res.ok ? 0 : res.status });
  return json;
}
