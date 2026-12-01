export type Host =
  | { kind: 'super' }
  | { kind: 'app'; slug: string; preview: boolean }
  | { kind: 'unknown' };

type HostVars = Pick<Env, 'BASE_HOST' | 'SUPER_HOST' | 'ENV_SUFFIX'>;

// BASE_HOST is the domain. A Handroll that is the only one on its domain sets only that and leaves SUPER_HOST, RP_ID
// and VAPID_SUBJECT empty. A config with a second environment on the same domain (ENV_SUFFIX) sets all four, because
// that environment's super host is not the domain.
/** The super app's host: SUPER_HOST, or the domain itself. */
export const superHost = (env: Pick<Env, 'BASE_HOST' | 'SUPER_HOST'>) => env.SUPER_HOST || env.BASE_HOST;
/** The passkey RP ID: RP_ID, or the domain without a port. Every app host is under it, so one passkey works on all. */
export const rpId = (env: Pick<Env, 'BASE_HOST' | 'RP_ID'>) => env.RP_ID || env.BASE_HOST.split(':')[0];
/** The contact Web Push services see in each VAPID token: VAPID_SUBJECT, or the super app's https URL. */
export const vapidSubject = (env: Pick<Env, 'BASE_HOST' | 'SUPER_HOST' | 'VAPID_SUBJECT'>) => env.VAPID_SUBJECT || `https://${superHost(env).split(':')[0]}`;

const SLUG = /^[a-z][a-z0-9]{1,30}$/;
const RESERVED = new Set(['www', 'stg', 'api', 'mcp', 'preview', 'handroll']);
const PREVIEW = '--preview';

// super: superHost(env); live app: <slug>${ENV_SUFFIX}.${BASE_HOST}; preview: <slug>--preview${ENV_SUFFIX}.${BASE_HOST}
export function parseHost(host: string, env: HostVars): Host {
  host = host.toLowerCase();
  if (host === superHost(env)) return { kind: 'super' };
  const tail = `${env.ENV_SUFFIX}.${env.BASE_HOST}`;
  if (!host.endsWith(tail)) return { kind: 'unknown' };
  let slug = host.slice(0, -tail.length);
  const preview = slug.endsWith(PREVIEW);
  if (preview) slug = slug.slice(0, -PREVIEW.length);
  if (!SLUG.test(slug) || RESERVED.has(slug)) return { kind: 'unknown' };
  return { kind: 'app', slug, preview };
}

const LABEL = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const PRIVATE_TLDS = new Set(['localhost', 'local', 'internal']);

/** The hostname the WHATWG URL parser reads `host` as, or null when it reads none. */
function parsedHostname(host: string): string | null {
  try {
    return new URL(`https://${host}`).hostname;
  } catch {
    return null;
  }
}

/**
 * Whether `host` is a name a script may reach and a connector key may be bound to (the rule of `HostGrant.host`):
 * an exact lowercase DNS name of two labels or more, with no scheme, port, path, wildcard or IP literal, that is
 * neither a private name nor a host of this Handroll.
 *
 * The URL parser has the last word on what is a name, since it is what reads the host of a script's request: `host`
 * must be exactly the hostname it gives back. It turns every spelling of an IPv4 address ("127.1", "0x7f.0.0.1",
 * "1.2.3.0x4") into four decimal parts, which the all-digit last label then refuses, and it reads no hostname at
 * all from a name whose last label is a number but which is not an address. An `xn--` label passes as the ASCII
 * label it is: that is how a name outside ASCII exists in DNS, and it is always shown as written, never decoded.
 */
export function isOutsideHost(host: unknown, env: Pick<Env, 'BASE_HOST'>): host is string {
  if (typeof host !== 'string' || host.length > 253) return false;
  const labels = host.split('.');
  const tld = labels[labels.length - 1];
  if (labels.length < 2 || !labels.every((label) => LABEL.test(label))) return false;
  if (parsedHostname(host) !== host) return false;
  if (!/[a-z]/.test(tld) || PRIVATE_TLDS.has(tld)) return false; // an all-digit last label is an IPv4 address
  const own = env.BASE_HOST.split(':')[0];
  return host !== own && !host.endsWith(`.${own}`);
}
