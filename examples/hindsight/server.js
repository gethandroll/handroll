// Handroll, asked directly. `no-store` goes past the app's offline worker, which would answer a slow read with an old
// copy and hold a write in a queue of its own, where it can be refused or dropped long after. Here an answer is
// Handroll's own, or there is none: then this throws, and the same request can be made again.

/** `{status, body, person}`: the answer's JSON, and who is signed in on this device. */
export async function ask(method, path, body, headers = {}) {
  const file = body instanceof Blob;
  const res = await fetch(path, {
    method,
    cache: 'no-store',
    signal: AbortSignal.timeout(file ? 120_000 : 60_000),
    headers: { ...(body && { 'content-type': file ? body.type : 'application/json' }), ...headers },
    body: body && !file ? JSON.stringify(body) : body,
  });
  const answer = await res.json(); // a sign-in page of a café's network is no answer, and throws here
  return { status: res.status, body: answer, person: res.headers.get('handroll-person') };
}
