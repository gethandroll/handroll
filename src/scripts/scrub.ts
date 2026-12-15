// A saved key, or the token it was traded for, taken out of the answer a script reads, so a host that echoes what it
// was sent (an error that quotes the request, a service that lists its headers) never hands the key to the script and
// from there to a record, a log line or an agent. What is removed is the value as sent and the common ways a server
// writes it back: JSON-escaped (`/` as `\/` too), URL-encoded (upper- or lower-case), base64 or base64url at any
// alignment, and a Basic credential decoded. A server that changes it in some other way (hex, HTML entities), or hands
// it back a piece at a time, is not caught; nor are about two bytes at each end of a base64 form.

/** What stands in for a removed key. */
export const REMOVED = '[key removed by Handroll]';
/** Shorter forms are not removed: they would match ordinary text. */
const MIN = 8;

const utf8 = new TextEncoder();

/** The forms of one secret that a server might write back. */
export function forms(secret: string): string[] {
  const values = new Set([secret]);
  // `Bearer abc`, `Basic abc`: the credential on its own too.
  const scheme = /^([A-Za-z][\w-]*)\s+(\S+)$/.exec(secret);
  if (scheme) {
    values.add(scheme[2]!);
    // `Basic` is base64 of `user:password`: a server that decodes it may write either back.
    if (scheme[1]!.toLowerCase() === 'basic')
      try {
        const plain = atob(scheme[2]!);
        values.add(plain);
        if (plain.includes(':')) values.add(plain.slice(plain.indexOf(':') + 1));
      } catch {}
  }
  const out = new Set<string>();
  for (const v of values) {
    out.add(v);
    const json = JSON.stringify(v).slice(1, -1);
    out.add(json);
    out.add(json.replace(/\//g, '\\/'));
    const url = encodeURIComponent(v);
    out.add(url);
    out.add(url.replace(/%[0-9A-F]{2}/g, (e) => e.toLowerCase()));
    const bytes = utf8.encode(v);
    for (let shift = 0; shift < 3; shift++) {
      const padded = new Uint8Array(shift + bytes.length);
      padded.set(bytes, shift);
      const b64 = btoa(String.fromCharCode(...padded));
      // Only the groups of three bytes that lie wholly inside the value read the same whatever comes before or after.
      const first = Math.ceil(shift / 3);
      const end = Math.floor((shift + bytes.length) / 3);
      if (end <= first) continue;
      const middle = b64.slice(first * 4, end * 4);
      out.add(middle);
      out.add(middle.replace(/\+/g, '-').replace(/\//g, '_'));
    }
  }
  return [...out].filter((f) => f.length >= MIN);
}

/** `text` without any form of the secrets. */
export function scrubText(text: string, secrets: string[]): string {
  let out = text;
  for (const f of secrets.flatMap(forms).sort((a, b) => b.length - a.length)) out = out.split(f).join(REMOVED);
  return out;
}

/** A stream that passes bytes through without any form of the secrets, holding back only what a match could span. */
export function scrubStream(secrets: string[]): TransformStream<Uint8Array, Uint8Array> {
  const patterns = [...new Set(secrets.flatMap(forms))].map((f) => utf8.encode(f));
  const longest = Math.max(0, ...patterns.map((p) => p.length));
  const removed = utf8.encode(REMOVED);
  let carry: Uint8Array = new Uint8Array(0);
  const pass = (buf: Uint8Array, last: boolean, controller: TransformStreamDefaultController<Uint8Array>) => {
    // A match must start before `safe` to be decided now; one that starts later may run into the next chunk.
    const safe = last ? buf.length : buf.length - (longest - 1);
    // Each pattern's next match in this buffer, found once and searched for again only once passed: a body that holds
    // the key many times is still read about once per pattern.
    const hits = patterns.map(() => -2);
    const hit = (k: number, from: number) => {
      if (hits[k] === -1 || hits[k]! >= from) return hits[k]!;
      const p = patterns[k]!;
      let at = buf.indexOf(p[0]!, from);
      while (at !== -1) {
        let i = 1;
        while (i < p.length && at + i < buf.length && buf[at + i] === p[i]) i++;
        if (i === p.length) break;
        at = buf.indexOf(p[0]!, at + 1);
      }
      return (hits[k] = at);
    };
    const next = (from: number) => {
      let best: { at: number; length: number } | null = null;
      for (let k = 0; k < patterns.length; k++) {
        const at = hit(k, from);
        if (at !== -1 && (best === null || at < best.at || (at === best.at && patterns[k]!.length > best.length))) best = { at, length: patterns[k]!.length };
      }
      return best;
    };
    let i = 0;
    while (i < safe) {
      const found = next(i);
      // A match that starts in the safe part but runs past the end of what has arrived is decided with the next chunk.
      if (found === null || found.at >= safe) {
        controller.enqueue(buf.slice(i, safe));
        i = safe;
        break;
      }
      if (found.at > i) controller.enqueue(buf.slice(i, found.at));
      controller.enqueue(removed);
      i = found.at + found.length;
    }
    carry = buf.slice(Math.max(i, 0));
  };
  return new TransformStream({
    transform(chunk, controller) {
      const buf = new Uint8Array(carry.length + chunk.length);
      buf.set(carry);
      buf.set(chunk, carry.length);
      pass(buf, false, controller);
    },
    flush(controller) {
      if (carry.length) pass(carry, true, controller);
    },
  });
}

/** The response with the secrets taken out of its headers and body. Its length is no longer known, so it is dropped. */
export function scrubResponse(response: Response, secrets: string[]): Response {
  if (!secrets.some((s) => forms(s).length)) return response;
  const headers = new Headers();
  for (const [name, value] of response.headers) if (name !== 'content-length') headers.append(name, scrubText(value, secrets));
  // A status that may carry no body keeps none, whatever stream the fetch handed over.
  const body = [204, 205, 304].includes(response.status) ? null : (response.body?.pipeThrough(scrubStream(secrets)) ?? null);
  return new Response(body, { status: response.status, statusText: response.statusText, headers });
}
