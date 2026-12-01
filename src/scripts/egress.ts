// Every outbound request of a script whose grants name hosts: `globalOutbound` of its Dynamic Worker.
// Nothing of the script's request is passed on as it came: the URL is rebuilt from its checked parts, the body is
// read in full under the cap, and the headers are copied without the ones that say where a request goes or who sent
// it. Define no `connect`: without one, a script's raw sockets have nowhere to go.
import { WorkerEntrypoint } from 'cloudflare:workers';
import { LIMITS, type EgressProps, type HostMethod } from '../contract';
import { secrets } from '../core/secrets';
import { isOutsideHost } from '../host';

const MAX_PATH_CHARS = 500;
const MAX_HOST_CHARS = 253;
const MAX_METHOD_CHARS = 20;

// Never the script's to set. `host` and the forwarding headers claim another destination or sender; the override
// headers ask a server to treat a GET as another method; `content-length` is set from the body that was read.
const DROPPED = /^(host|content-length|forwarded|x-forwarded-.*|x-real-ip|true-client-ip|cf-connecting-ip|cf-worker|x-http-method-override|x-http-method|x-method-override)$/;

type Decision = { allowed: false; status: 403; say: string } | { allowed: true; status: number | null; response: Response };

const plain = (status: number, say: string) => new Response(`Handroll: ${say}`, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
const refuse = (say: string): Decision => ({ allowed: false, status: 403, say });

/** The body, or null when it is larger than `max`. At most one chunk beyond `max` is ever held. */
async function readBody(request: Request, max: number): Promise<Uint8Array<ArrayBuffer> | null | undefined> {
  if (!request.body) return undefined;
  if (Number(request.headers.get('content-length') ?? 0) > max) {
    await request.body.cancel().catch(() => {});
    return null;
  }
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const body = new Uint8Array(size);
  let at = 0;
  for (const chunk of chunks) {
    body.set(chunk, at);
    at += chunk.byteLength;
  }
  return body;
}

export class Egress extends WorkerEntrypoint<Env, EgressProps> {
  /**
   * Refuse with 403 and a plain-text reason unless the request is https on the default port, to a host in
   * `props.hosts`, with a method that host allows (GET only in a dry run) and a body within
   * `LIMITS.egress_body_bytes`. A host that names a `secret` gets the key from `secrets.reveal`, in place of any
   * header of that name and any `authorization` the script set; in a trial, or once the key is gone, it is refused.
   * Sent with `redirect: 'manual'`. Every request, refused or not, writes one `egress_log` row in `waitUntil`.
   */
  async fetch(request: Request): Promise<Response> {
    let url: URL | null = null;
    let decision: Decision;
    try {
      url = new URL(request.url);
      decision = await this.decide(request, url);
    } catch {
      decision = refuse('the request could not be checked, so it was not sent');
    }
    this.log(request.method, url, decision);
    return decision.allowed ? decision.response : plain(403, decision.say);
  }

  private async decide(request: Request, url: URL): Promise<Decision> {
    const { hosts, dryRun, trial, owner } = this.ctx.props;
    // The URL parser has already lowercased the name and turned any non-ASCII label into punycode, so a look-alike
    // is a different name, and so is one with a trailing dot.
    const host = url.hostname;
    const named = `"${host.slice(0, 100)}"`;
    const method = request.method;

    // 1. https, the default port, no user or password.
    if (url.protocol !== 'https:') return refuse(`only https is allowed, and this request to ${named} was ${url.protocol.slice(0, 20)}`);
    if (url.port) return refuse(`a port is not allowed, and this request named port ${url.port} of ${named}`);
    if (url.username || url.password) return refuse(`a user or password in the URL is not allowed (${named})`);
    // 2. Exactly a host of the grants. `isOutsideHost` repeats what grant validation holds, should a stored grant ever not.
    const entry = hosts.find((h) => h.host === host);
    if (!entry || !isOutsideHost(host, this.env)) return refuse(`this script is not allowed to contact ${named}`);
    // 3. The method, and no upgrade: a websocket would be a channel nothing here could see into.
    if (!(entry.methods ?? ['GET']).includes(method as HostMethod)) return refuse(`this script is not allowed to send ${method.slice(0, MAX_METHOD_CHARS)} to ${named}`);
    if (dryRun && method !== 'GET') return refuse(`a dry run only sends GET, so ${method} to ${named} was not sent`);
    if (request.headers.has('upgrade')) return refuse(`websockets and other upgrades are not allowed (${named})`);
    // 4. The body, read in full before anything is sent.
    const body = await readBody(request, LIMITS.egress_body_bytes);
    if (body === null) return refuse(`the body sent to ${named} is larger than ${LIMITS.egress_body_bytes} bytes`);

    const headers = new Headers();
    for (const [name, value] of request.headers) if (!DROPPED.test(name)) headers.append(name, value);

    // 5. The key: never in a trial, and never a request without it.
    if (entry.secret !== undefined) {
      const key = `the key "${entry.secret.slice(0, 40)}"`;
      if (trial) return refuse(`${named} needs ${key}, and a trial run with grants the owner has not approved never uses a key`);
      const found = await secrets.reveal(this.env, owner, entry.secret, entry.host).catch(() => null);
      if (!found) return refuse(`${key} for ${named} is not saved any more, or its connection could not be renewed, so the request was not sent`);
      headers.delete('authorization');
      headers.delete(found.header);
      try {
        headers.set(found.header, found.value);
      } catch {
        return refuse(`${key} for ${named} cannot be sent as a header, so the request was not sent`);
      }
    }

    // A new request from the checked parts only; the fragment is dropped.
    const target = `https://${entry.host}${url.pathname}${url.search}`;
    try {
      const response = await fetch(target, { method, headers, body, redirect: 'manual' });
      return { allowed: true, status: response.status, response };
    } catch {
      return { allowed: true, status: null, response: plain(502, `${named} could not be reached`) };
    }
  }

  /** One row per request: no query string, no headers, no body. */
  private log(method: string, url: URL | null, decision: Decision) {
    const { owner, appId } = this.ctx.props;
    this.ctx.waitUntil(
      this.env.DB.prepare('INSERT INTO egress_log (owner, app_id, method, host, path, allowed, status, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(owner, appId, method.slice(0, MAX_METHOD_CHARS), (url?.hostname ?? '').slice(0, MAX_HOST_CHARS), (url?.pathname ?? '').slice(0, MAX_PATH_CHARS), decision.allowed ? 1 : 0, decision.status, Date.now())
        .run()
        .catch(() => {}),
    );
  }
}
