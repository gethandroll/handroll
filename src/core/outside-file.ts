// One file fetched from an address someone else chose. It knows nothing of who asked or of where the file goes: its
// caller has checked the first, counted the request, and stores what comes back.
//
// The address can be a trap, so every hop is held to the same rule: https on the default port, no user or password, and
// a public name that is not one of this Handroll's own (`isOutsideHost`). A public name that points to a private address
// passes that rule. Cloudflare refuses it instead, on every `fetch` of a deployed Worker, with status 530 and error 1016
// (https://developers.cloudflare.com/workers/runtime-apis/fetch/#outbound-fetch-ip-protections). Redirects are followed
// here, one `fetch` each, so that both hold for each hop. A local run has no such refusal.
//
// What the address answered is never told: only the file, or one of a few reasons.
import { isOutsideHost } from '../host';

/** The same for every request, so a site learns that Handroll asked and nothing of whom for. Some sites refuse a request without one. */
const USER_AGENT = 'Handroll/1.0';

/** Enough of a file's first bytes to say what it is. */
const HEAD_BYTES = 256;

/** Enough of an answer of Cloudflare's own to read its error code, "error code: 1016". */
const ERROR_BYTES = 200;

export interface OutsideFile {
  address: string;
  /** The most characters `address` may have, and those of an address a site redirects to, which may be long: signed addresses are. */
  chars: number;
  hopChars: number;
  /** How many redirects are followed. With 0, only `address` itself is ever asked. */
  redirects: number;
  /** The most bytes the file may have. Reading stops there, whatever length the site gave. */
  bytes: number;
  /** The type a file is, by its first bytes, or null for one that is not wanted. What the site calls it is never read. */
  typeOf(head: Uint8Array): string | null;
  /** Ends the whole of it, every hop and the reading. */
  signal: AbortSignal;
}

/**
 * Why there is no file. `address`: the address breaks the rule, so nothing was asked. `unreachable`: no answer, a refusal,
 * or a redirect that is not followed. `type`: `typeOf` does not want it.
 */
export type NoFile = 'address' | 'unreachable' | 'type' | 'too_large' | 'timeout';

/** The address as it may be asked, or null when it breaks the rule. The parsed form is held to the length too: it is what is sent. */
function allowed(address: string, chars: number, env: Env, base?: URL): URL | null {
  if (address.length > chars) return null;
  let url: URL;
  try {
    url = new URL(address, base);
  } catch {
    return null;
  }
  const plain = url.protocol === 'https:' && !url.port && !url.username && !url.password;
  return plain && url.href.length <= chars && isOutsideHost(url.hostname, env) ? url : null;
}

/** Reads `body` until `enough` says so of the bytes so far, or it ends. */
async function read(body: ReadableStream<Uint8Array>, soon: <T>(p: Promise<T>) => Promise<T>, enough: (size: number, chunks: Uint8Array[]) => boolean) {
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await soon(reader.read());
      if (done) return joined(chunks, size);
      chunks.push(value);
      size += value.byteLength;
      if (enough(size, chunks)) return joined(chunks, size);
    }
  } finally {
    // Nothing more is read, so the site need send no more. After the end this does nothing.
    void reader.cancel().catch(() => {});
  }
}

function joined(chunks: Uint8Array[], size: number) {
  const whole = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    whole.set(chunk, at);
    at += chunk.byteLength;
  }
  return whole;
}

const REDIRECTS = [301, 302, 303, 307, 308];

export async function fetchOutside(env: Env, want: OutsideFile): Promise<{ bytes: Uint8Array<ArrayBuffer>; type: string } | { refused: NoFile }> {
  const { signal } = want;
  let url = allowed(want.address, want.chars, env);
  if (!url) return { refused: 'address' };
  if (signal.aborted) return { refused: 'timeout' };
  const late = new Promise<never>((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  late.catch(() => {});
  const soon = <T>(p: Promise<T>) => Promise.race([p, late]);
  try {
    for (let hop = 0; ; hop++) {
      const response: Response = await soon(fetch(url.href, { method: 'GET', headers: { 'user-agent': USER_AGENT }, redirect: 'manual', signal }));
      if (REDIRECTS.includes(response.status)) {
        void response.body?.cancel().catch(() => {});
        const to: string | null = response.headers.get('location');
        url = to === null || hop === want.redirects ? null : allowed(to, want.hopChars, env, url);
        // Not `address`: where a site redirects to is something it said.
        if (!url) return { refused: 'unreachable' };
        continue;
      }
      if (response.status !== 200) {
        // The one log line for a private address that was refused. It names neither the address nor who asked; Cloudflare's own trace of the request has the address, for seven days.
        const said = response.status === 530 && response.body ? new TextDecoder().decode(await read(response.body, soon, (size) => size >= ERROR_BYTES)) : '';
        if (!said) void response.body?.cancel().catch(() => {});
        console.warn('outside file: an address was not answered', { hop, status: response.status, code: /error code: (\d{4})/.exec(said)?.[1] ?? null });
        return { refused: 'unreachable' };
      }
      return await fileOf(response, want, soon);
    }
  } catch {
    return { refused: signal.aborted ? 'timeout' : 'unreachable' };
  }
}

/** The file in an answer, read no further than it takes to refuse it. */
async function fileOf(response: Response, want: OutsideFile, soon: <T>(p: Promise<T>) => Promise<T>) {
  if (!response.body) return { refused: 'type' as const };
  if (Number(response.headers.get('content-length')) > want.bytes) {
    void response.body.cancel().catch(() => {});
    return { refused: 'too_large' as const };
  }
  let type: string | null | undefined;
  const bytes = await read(response.body, soon, (size, chunks) => {
    if (type === undefined && size >= HEAD_BYTES) type = want.typeOf(joined(chunks, size).subarray(0, HEAD_BYTES));
    return type === null || size > want.bytes;
  });
  if (type === undefined) type = want.typeOf(bytes.subarray(0, HEAD_BYTES));
  if (type === null) return { refused: 'type' as const };
  if (bytes.byteLength > want.bytes) return { refused: 'too_large' as const };
  return { bytes, type };
}
