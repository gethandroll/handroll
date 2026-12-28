import { GrantType, OAuthError, OAuthProvider, getOAuthApi, type OAuthProviderOptions } from '@cloudflare/workers-oauth-provider';
import { localhostAllowedOrigins } from '@modelcontextprotocol/server';
import { createMcpHandler } from 'agents/mcp/server';
import { env as workerEnv } from 'cloudflare:workers';
import { CoreError } from '../contract';
import { originOf } from '../core/auth';
import { active } from '../core/counters';
import { TOO_MANY, overLimit, ownerOverMcpLimit, tooManyHeaders } from '../core/ratelimit';
import type { Limit } from '../core/reads';
import { consentRoutes } from './consent';
import { agentState, registerGrant, type AgentProps, type CallProps } from './grants';
import { createServer } from './server';
import { superHost } from '../host';

// /mcp, /oauth/* and /.well-known/* on the super host: the OAuth provider in front, the stateless MCP server
// behind its token check, and the consent page for everything else. No Durable Object.

const origin = originOf(superHost(workerEnv as Env));
/** The URL agents connect to. Tokens are bound to it, so two Handrolls on one domain never share a grant. */
export const MCP_URL = `${origin}/mcp`;

/** The one scope: what a connected agent may do is held back by its reach (src/core/reach.ts) and the approvals, not by scopes. */
const SCOPE = 'mcp';

/**
 * The MCP endpoint. It answers the 2026-07-28 revision request by request, and the earlier revisions through the
 * handler's stateless lane, with one server definition for both.
 *
 * A browser sends an Origin; an agent does not. A page may call the endpoint only from Handroll's own origin or from
 * this computer (a developer's inspector): any other site's page is refused with 403 before anything is read, as the
 * transport requires. Index.ts has already held the Host to the super host.
 */
const serve = (paused?: Limit) =>
  createMcpHandler(() => createServer(paused), {
    allowedOriginHostnames: [new URL(origin).hostname, ...localhostAllowedOrigins()],
    onerror: (error) => console.error('mcp', error),
  });
/** By the agent's state, which for a paused one is the limit it passed. A paused one still connects, and each of its calls is answered with why it is refused. */
const mcp = { active: serve(), own: serve('own'), all: serve('all') };

/** RFC 6750: why the request was refused, and where a client learns how to get a token that works. */
const challenge = (error: string, description: string) =>
  `Bearer realm="OAuth", error="${error}", error_description="${description}", resource_metadata="${origin}/.well-known/oauth-protected-resource/mcp", scope="${SCOPE}"`;

const options: OAuthProviderOptions<Env> = {
  apiRoute: '/mcp',
  apiHandler: {
    async fetch(request, env, ctx) {
      const props = ctx.props as AgentProps | undefined;
      // KV may serve a revoked token for a while; the agents row is the immediate cut-off.
      const live = await agentState(env, props);
      if (!live) {
        const description = 'This agent was disconnected from Handroll. Connect again to continue.';
        return Response.json(
          { error: 'invalid_token', error_description: description },
          { status: 401, headers: { 'WWW-Authenticate': challenge('invalid_token', description) } },
        );
      }
      // The protocol asks a server to limit how fast its tools can be called. Per owner: their agents share one
      // allowance, so one owner's loop cannot crowd out another and a second agent does not double it.
      if (await ownerOverMcpLimit(env, request, props!.owner)) {
        return Response.json(
          { error: 'rate_limited', error_description: "Too many requests from this account's agents. Try again in a minute." },
          { status: 429, headers: tooManyHeaders },
        );
      }
      active(env, props!.owner, '');
      Object.assign(ctx, { props: { ...props!, reach: live.reach } satisfies CallProps });
      return mcp[live.state](request, env, ctx);
    },
  },
  defaultHandler: consentRoutes as ExportedHandler<Env>,
  authorizeEndpoint: '/oauth/authorize',
  tokenEndpoint: '/oauth/token',
  // How a client gets an id, in the order the protocol prefers. A client that publishes a metadata document names
  // itself by that document's https URL: nothing is stored for it and its domain is verified (wrangler.jsonc turns on
  // the compatibility flag the library needs to fetch such a document safely). Registration is the older way, kept
  // for the clients that have nothing else.
  clientIdMetadataDocumentEnabled: true,
  clientRegistrationEndpoint: '/oauth/register',
  scopesSupported: [SCOPE],
  requiredScopes: [SCOPE],
  resourceMetadata: { resource: MCP_URL, resource_name: 'Handroll', bearer_methods_supported: ['header'] },
  // The library names the grant only here, so this is where the agents row is created and its id joins the props.
  async tokenExchangeCallback({ grantType, props, clientId, grantId, env }) {
    if (grantType !== GrantType.AUTHORIZATION_CODE) return;
    try {
      return { newProps: await registerGrant(env, props, clientId, grantId) };
    } catch (error) {
      // An owner with as many agents as an account may have. The library answers an OAuthError as the token endpoint's
      // own error, which is what the agent's client shows; anything else thrown here is a bare 500.
      if (error instanceof CoreError && error.code === 'quota') throw new OAuthError('access_denied', { description: error.message });
      // An owner whose account was removed after they consented gets no agent.
      if (error instanceof CoreError && error.status === 401) throw new OAuthError('invalid_grant', { description: error.message, statusCode: 401 });
      throw error;
    }
  },
};

export const oauthApi = (env: Env) => getOAuthApi(options, env);

const provider = new OAuthProvider<Env>(options);

/**
 * The cache the OAuth library keeps each client's metadata document in, under the document's URL, at each Cloudflare
 * location for as long as the document's Cache-Control allows. The library does not export the name; a test fails if
 * it changes.
 */
export const CIMD_CACHE = 'workers-oauth-provider:cimd:v1';

/** A client id that is a metadata document's URL, which the library fetches unless it holds the document. */
const isUrlClient = (id: string) => /^https:\/\//i.test(id);

/** The client id in HTTP Basic credentials, read as the library reads them (RFC 6749 §2.3.1), or null. */
function basicClientId(header: string | null) {
  if (!header) return null;
  const schemeEnd = header.search(/[ \t]/);
  if (schemeEnd === -1 || header.slice(0, schemeEnd).toLowerCase() !== 'basic') return null;
  const encoded = header.slice(schemeEnd).trim();
  if (!encoded || /[ \t]/.test(encoded)) return null;
  try {
    const credentials = atob(encoded);
    const colon = credentials.indexOf(':');
    return colon === -1 ? null : decodeURIComponent(credentials.slice(0, colon).replace(/\+/g, ' '));
  } catch {
    return null;
  }
}

/** A client assertion's unverified `iss`, decoded as the library decodes a JWT's claims, or null. */
function assertionIssuer(assertion: unknown) {
  if (typeof assertion !== 'string') return null;
  try {
    const base64 = (assertion.split('.')[1] ?? '').replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=')), (c) => c.charCodeAt(0));
    const claims: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return claims && typeof claims === 'object' && 'iss' in claims && typeof claims.iss === 'string' ? claims.iss : null;
  } catch {
    return null;
  }
}

/**
 * Every client id a token request names, wherever it is sent: HTTP Basic credentials, the form's `client_id`, or a
 * client assertion's unverified `iss`, each read the way the library reads it. The library picks one of them by its
 * own rules; counting all of them means a request cannot pick a place this check does not read.
 */
async function tokenClientIds(request: Request) {
  const ids = [basicClientId(request.headers.get('authorization'))];
  // The library reads a body only with this content type, by this test.
  if ((request.headers.get('content-type') ?? '').split(';')[0]!.trim().toLowerCase() === 'application/x-www-form-urlencoded') {
    const form = await request
      .clone()
      .formData()
      .catch(() => null);
    for (const id of form?.getAll('client_id') ?? []) if (typeof id === 'string') ids.push(id);
    for (const assertion of form?.getAll('client_assertion') ?? []) ids.push(assertionIssuer(assertion));
  }
  return ids.filter((id): id is string => id !== null);
}

/** Whether the library would fetch `id`'s metadata document here: it is not in this location's cache. */
async function unfamiliar(id: string) {
  try {
    return !(await (await caches.open(CIMD_CACHE)).match(id));
  } catch {
    return true;
  }
}

/**
 * A token request by a client named by a URL that this location does not hold makes the Worker fetch that URL, so such
 * requests are limited per address, like the consent page's. An agent platform's own clients are fetched once per
 * cache lifetime at each location and are then never counted; a registered client never is. The refusal is
 * `temporarily_unavailable`, which a client retries, never `invalid_grant`, which would make it discard its tokens: a
 * refused refresh spends nothing.
 */
async function tokenLimited(request: Request, env: Env) {
  const urls = [...new Set((await tokenClientIds(request)).filter(isUrlClient))];
  // A request names one client, at most twice (a client_id and an assertion's iss). One naming more is counted without
  // looking any up, so a form of many URLs cannot buy many lookups.
  if (urls.length > 2) return overLimit(env, request, 'token');
  for (const id of urls) if (await unfamiliar(id)) return overLimit(env, request, 'token');
  return false;
}

// index.ts hands over Hono's view of the execution context, which is the Worker's own under a narrower type.
// Client registration is open to anyone (RFC 7591) and each one is a KV entry, and a token request for an unfamiliar
// client URL makes the Worker fetch it, so both are limited per address here, before the library sees them.
export const mcpRoutes = {
  async fetch(request: Request, env: Env, ctx: unknown) {
    // Some agents may look for the resource document at the root of the host, not under /mcp where our challenge points.
    const url = new URL(request.url);
    if (url.pathname === '/.well-known/oauth-protected-resource') {
      url.pathname += '/mcp';
      request = new Request(url, request);
    }
    const path = request.method === 'POST' ? new URL(request.url).pathname : '';
    if (path === '/oauth/register' && (await overLimit(env, request, 'signup'))) {
      return Response.json(
        { error: 'rate_limited', error_description: 'Too many client registrations from this address. Try again in a minute.' },
        { status: 429, headers: tooManyHeaders },
      );
    }
    if (path === '/oauth/token' && (await tokenLimited(request, env))) {
      return Response.json({ error: 'temporarily_unavailable', error_description: TOO_MANY }, { status: 429, headers: tooManyHeaders });
    }
    return provider.fetch(request, env, ctx as ExecutionContext);
  },
};
