import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie } from 'hono/cookie';
import { createMiddleware } from 'hono/factory';
import {
  CoreError,
  SECRET_PURPOSE,
  retryAfter,
  type Actor,
  type ConnectionInput,
  type ConnectorKeyInput,
  type DuplicateInput,
  type Gates,
  type PushSubscriptionInput,
  type SignupDoor,
  type WeekOneBody,
} from '../contract';
import { apps, iconVersion } from '../core/apps';
import { approvals } from '../core/approvals';
import { PASSKEY_PURPOSE, SESSION_COOKIE, auth, originOf, removePasskey, renamePasskey, requestOrigin, sessionPasskey, sha256Hex } from '../core/auth';
import { pinnedDiff, versionDiff } from '../core/diff';
import { asCoreError } from '../core/errors';
import { events } from '../core/events';
import { redirectUrl } from '../core/oauth';
import { review } from '../core/review';
import { preferences } from '../core/preferences';
import { push } from '../core/push';
import { records } from '../core/records';
import { requests } from '../core/requests';
import { routines } from '../core/routines';
import { scripts } from '../core/scripts';
import { secrets } from '../core/secrets';
import { signup } from '../core/signup';
import { asAdmin, users } from '../core/users';
import { weekOne } from '../core/week-one';
import { revokeAgent } from '../mcp/grants';
import { starterPrompt } from '../mcp/instructions';
import * as q from './queries';
import { account } from './account';
import { copies } from './copies';
import { data } from './data';
import { devices } from './devices';
import { native } from './native';
import { examples } from './examples';
import { superHost } from '../host';

type Session = Extract<Actor, { type: 'session' }>;
type InviteInput = Parameters<typeof users.invites.create>[2];
type SessionEnv = { Bindings: Env; Variables: { me: Session } };

/**
 * What the super app sends in a route's JSON body or query. Types only what `hc` lets the super app send: the route
 * still reads every field as `unknown` and checks it itself, so its refusals stay its own. The JSON body is `{}` when
 * there is none or it does not parse, which the route's own checks then refuse.
 */
const sends = {
  json: <T extends object>() =>
    createMiddleware<SessionEnv, string, { in: { json: T }; out: { json: { [K in keyof T]?: unknown } } }>(async (c, next) => {
      c.req.addValidatedData('json', await c.req.json<object>().catch(() => ({})));
      await next();
    }),
  query: <T extends Record<string, string | undefined>>() =>
    createMiddleware<SessionEnv, string, { in: { query: T }; out: { query: { [K in keyof T]?: string } } }>(async (c, next) => {
      c.req.addValidatedData('query', c.req.query());
      await next();
    }),
};

const number = (v: string | undefined) => (v === undefined || v === '' ? undefined : Number(v));

/** What ties a connection being set up to this browser session: the hash of its cookie, as `sessions` holds it. */
const sessionOf = async (c: Context<SessionEnv>) => sha256Hex(getCookie(c, SESSION_COOKIE) ?? '');

/** The fresh passkey touch that saving a key, connecting a service, removing a passkey, turning a gate off, approving script grants that name a key, or opening sign-up takes. */
type Proof = { challengeId: string; response: unknown };
const proof = (c: Context, b: { challengeId?: unknown; response?: unknown }) => ({
  challengeId: String(b.challengeId ?? ''),
  response: b.response,
  origin: requestOrigin(c.req.raw),
});

const STATUSES = ['pending', 'approved', 'denied'] as const;

// Self only, nothing inline: an icon is app-written SVG, served as its own response that can load and run nothing,
// for use through <img>.
const svg = (icon: string, cache: string) =>
  new Response(icon, {
    headers: {
      'Content-Type': 'image/svg+xml',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'",
      'Cache-Control': cache,
      'X-Content-Type-Options': 'nosniff',
    },
  });

// /s/*: the JSON the super app reads and writes. Thin over core; only a passkey session gets in,
// so an agent or app credential can never reach it. One chain, so its type (`SuperApi`) carries every route for the
// super app's typed client (web/src/api.ts).
export const api = new Hono<SessionEnv>()
  .onError((error, c) => {
    const known = asCoreError(error);
    if (known) return c.json(known.toJSON(), known.status, retryAfter(known));
    throw error;
  })
  .use('*', async (c, next) => {
    await next();
    c.header('Cache-Control', c.res.headers.get('Cache-Control') ?? 'no-store');
  })

  // The app's first question. Signed out is a plain answer, not a 401: a failed request would be logged as a browser
  // error on the sign-in screen. `first_run` is true only while there is no user at all, so the app offers set-up.
  // Signed in, it says who this is (`id` is the owner's; `username` is '' until one is picked) and carries what the "Connect an agent" card
  // shows: the MCP address and the starter message.
  .get('/me', async (c) => {
    const me = await auth.session(c.env, c.req.raw);
    const first_run = !(await q.hasUser(c.env));
    // `policies`: this Handroll has a privacy note and terms to link to. `review`: it has the reviewer's sign-in.
    const policies = c.env.POLICIES === 'true';
    if (!me) {
      // A cookie the server no longer knows (the session ran out, was ended elsewhere, or its account is gone) is
      // deleted here, so the iOS app, which reads the session from the cookie, learns of it at its next load.
      if (getCookie(c, SESSION_COOKIE)) deleteCookie(c, SESSION_COOKIE, { secure: true, path: '/' });
      // `signup`: whether a stranger may join without an invite now. `turnstile_site_key` is for the join screen's
      // widget, and empty while the door is closed.
      const door = await signup.state(c.env);
      const open = door.open && door.turnstile;
      return c.json({
        signed_in: false as const,
        first_run,
        policies,
        review: review.enabled(c.env),
        signup: (!open ? 'invite' : door.joined_today >= door.daily_cap ? 'full' : 'open') as SignupDoor,
        turnstile_site_key: open ? c.env.TURNSTILE_SITE_KEY : '',
      });
    }
    const admin = await q.isAdmin(c.env, me.owner);
    return c.json({
      signed_in: true as const,
      id: me.owner,
      name: me.name,
      username: me.username,
      admin,
      first_run,
      policies,
      approval_view: c.env.APPROVAL_VIEW as 'simple' | 'technical',
      mcp_url: `${originOf(superHost(c.env))}/mcp`,
      starter: starterPrompt(),
      // Whether the super app shows the one-time week-one card now.
      week_one: await weekOne.due(c.env, me.owner, Date.now()),
    });
  })

  // Where a service sends the owner back after they sign in to it. The only route here a browser navigates to, so it
  // answers with a redirect, never JSON: always to Settings on this origin, with one fixed word for how it went.
  // Nothing the service sent (the code, an error, a description) is in that address, a log or the page.
  .get('/connections/callback', async (c) => {
    const done = (query: string) => c.redirect(`${requestOrigin(c.req.raw)}/settings?${query}`, 303);
    try {
      const me = await auth.session(c.env, c.req.raw);
      if (!me) return done('connection=expired');
      const view = await secrets.finishConnection(c.env, me, await sessionOf(c), { state: c.req.query('state'), code: c.req.query('code') });
      return done(`connected=${encodeURIComponent(view.name)}`);
    } catch (error) {
      return done(`connection=${error instanceof CoreError && error.code === 'bad_request' ? 'expired' : 'refused'}`);
    }
  })

  .use('*', async (c, next) => {
    const me = await auth.session(c.env, c.req.raw);
    if (!me) throw new CoreError(401, 'unauthenticated', 'Sign in first');
    if (c.req.method !== 'GET' && c.req.header('origin') !== requestOrigin(c.req.raw)) throw new CoreError(403, 'forbidden', 'Cross-site request refused');
    c.set('me', me);
    await next();
  })

  // The admin's routes are not there for anyone else. This stands before the routers below, so it covers theirs too.
  .use('/admin/*', async (c, next) => {
    if (!(await q.isAdmin(c.env, c.var.me.owner))) throw new CoreError(404, 'not_found', 'No such page');
    await next();
  })

  // Routers in files of their own. They sit behind the session check above.
  .route('/', examples)
  .route('/', copies)
  .route('/', data)
  .route('/', account)
  .route('/', devices)
  .route('/', native)

  // The week-one card's answer, or its dismissal. Core checks the body and answers 409 once it has been answered.
  .post('/week-one', sends.json<WeekOneBody>(), async (c) => {
    await weekOne.answer(c.env, c.var.me.owner, c.req.valid('json'), Date.now());
    return c.body(null, 204);
  })

  .get('/apps', async (c) => c.json({ apps: await apps.list(c.env, c.var.me) }))
  .get('/apps/:ref', async (c) => c.json(await apps.get(c.env, c.var.me, c.req.param('ref'))))
  .delete('/apps/:id', async (c) => {
    await apps.remove(c.env, c.var.me, c.req.param('id'));
    return c.json({ ok: true });
  })

  .get('/apps/:id/icon.svg', async (c) => {
    const icon = await q.icon(c.env, c.var.me.owner, c.req.param('id'));
    if (!icon) throw new CoreError(404, 'not_found', 'No such app');
    // The address names the icon (`icon_url`), so it is kept for good. An address without its hash, or with an old one, is answered but always asked about again.
    const named = c.req.query('v') === (await iconVersion(icon));
    return svg(icon, named ? 'private, max-age=31536000, immutable' : 'private, no-cache');
  })

  // A rollback is a publish of an earlier version.
  .post('/apps/:id/publish', sends.json<{ version: number }>(), async (c) => {
    const { version } = c.req.valid('json');
    if (!Number.isInteger(version)) throw new CoreError(422, 'invalid', 'version must be a whole number', { field: 'version' });
    return c.json(await apps.publish(c.env, c.var.me, c.req.param('id'), version as number, 'Went back to an earlier version'));
  })

  // What making `to` live would change for someone on `from` (left out: the live version). The consent screen for a
  // publish reads it. Made from the stored files, never from git, so it answers with Artifacts off too.
  .get('/apps/:id/diff', sends.query<{ to: string; from?: string }>(), async (c) => {
    const [to, from] = [number(c.req.query('to')), number(c.req.query('from'))];
    if (to === undefined || !Number.isInteger(to)) throw new CoreError(422, 'invalid', 'to must be a version number', { field: 'to' });
    if (from !== undefined && !Number.isInteger(from)) throw new CoreError(422, 'invalid', 'from must be a version number', { field: 'from' });
    return c.json(await versionDiff(c.env, c.var.me, c.req.param('id'), { to, ...(from !== undefined && { from }) }));
  })

  // "Clone with git" on the app page: a token for an hour and the address to clone from. Shown once; nothing here stores it.
  .post('/apps/:id/git', sends.json<{ scope?: 'read' | 'write' }>(), async (c) => {
    const { scope = 'read' } = c.req.valid('json');
    if (scope !== 'read' && scope !== 'write') throw new CoreError(422, 'invalid', 'scope must be "read" or "write"', { field: 'scope' });
    return c.json(await apps.gitAccess(c.env, c.var.me, c.req.param('id'), scope));
  })

  // "Make a copy": a new app that starts from this one's live files. A session is never gated, so the answer is the new app.
  .post('/apps/:id/duplicate', sends.json<DuplicateInput>(), async (c) => {
    const { slug, name } = c.req.valid('json');
    const made = await apps.duplicate(c.env, c.var.me, c.req.param('id'), { slug, name } as DuplicateInput, '');
    if (made.status !== 'applied') throw new CoreError(409, 'conflict', 'The copy was not made');
    return c.json(made.value, 201);
  })

  .post('/apps/:id/undo', sends.json<{ event_id: number }>(), async (c) => {
    const { event_id } = c.req.valid('json');
    if (!Number.isInteger(event_id)) throw new CoreError(422, 'invalid', 'event_id must be a whole number', { field: 'event_id' });
    return c.json(await records.undo(c.env, c.var.me, c.req.param('id'), event_id as number));
  })

  // "Stop expecting it". The routine's name is in the body: a name may be any text, and one such as ".." would not
  // reach the route as part of its path.
  .post('/apps/:id/routines/remove', sends.json<{ routine: string }>(), async (c) => {
    const { routine } = c.req.valid('json');
    if (typeof routine !== 'string') throw new CoreError(422, 'invalid', 'routine must be the name of a routine', { field: 'routine' });
    await routines.remove(c.env, c.var.me, c.req.param('id'), routine);
    return c.json({ ok: true });
  })

  .post('/apps/:id/script/pause', async (c) => c.json(await scripts.setPaused(c.env, c.var.me, c.req.param('id'), true)))
  .post('/apps/:id/script/resume', async (c) => c.json(await scripts.setPaused(c.env, c.var.me, c.req.param('id'), false)))
  .get('/apps/:id/runs/:run', async (c) => c.json(await scripts.getRun(c.env, c.var.me, c.req.param('id'), c.req.param('run'))))
  // Every write of one script run, reversed together or not at all.
  .post('/apps/:id/runs/:run/undo', async (c) => c.json(await records.undoRun(c.env, c.var.me, c.req.param('id'), c.req.param('run'))))

  // What the app's script sent out, or tried to: newest first.
  .get('/apps/:id/egress', async (c) => c.json({ requests: await q.egress(c.env, c.var.me.owner, c.req.param('id')) }))

  .get('/apps/:id/trash', async (c) => {
    const id = c.req.param('id');
    const { records: list, cursor } = await records.list(c.env, c.var.me, id, {
      deleted: true,
      cursor: c.req.query('cursor'),
      limit: number(c.req.query('limit')),
    });
    const undo = await q.deleteEvents(
      c.env,
      c.var.me.owner,
      id,
      list.map((r) => r.id),
    );
    return c.json({ records: list.map((r) => ({ ...r, delete_event: undo.get(r.id) ?? null })), cursor });
  })

  .delete('/apps/:id/records/:rid', async (c) => {
    await records.purge(c.env, c.var.me, c.req.param('id'), c.req.param('rid'));
    return c.json({ ok: true });
  })

  .get('/events', sends.query<{ limit?: string; app?: string; cursor?: string }>(), async (c) =>
    c.json(await events.list(c.env, c.var.me, { appId: c.req.query('app'), cursor: number(c.req.query('cursor')), limit: number(c.req.query('limit')) })),
  )

  .get('/approvals', sends.query<{ status?: (typeof STATUSES)[number] }>(), async (c) => {
    const status = STATUSES.find((s) => s === c.req.query('status'));
    return c.json({ approvals: await approvals.list(c.env, c.var.me, status) });
  })
  // A pending publish comes with what it would make live: its pinned files against live, read with it, so the screen
  // never shows a diff other than what approving would publish. `diff` is null while the version's files differ from the pin.
  .get('/approvals/:id', async (c) => {
    const view = await approvals.get(c.env, c.var.me, c.req.param('id'));
    const p = view.payload;
    const pinned = view.status === 'pending' && p.type === 'publish' && p.files && view.app_id;
    return c.json({ ...view, ...(pinned && { diff: await pinnedDiff(c.env, c.var.me, view.app_id!, p.version, p.files!) }) });
  })
  // The icon a new app or identity change proposes, for the owner to see before deciding. Served like an app's own icon.
  .get('/approvals/:id/icon.svg', async (c) => {
    const { payload } = await approvals.get(c.env, c.var.me, c.req.param('id'));
    const icon = payload.type === 'change_identity' ? payload.icon : payload.type === 'create_app' ? payload.app.icon : undefined;
    if (!icon) throw new CoreError(404, 'not_found', 'This approval proposes no icon');
    return svg(icon, 'private, no-store');
  })
  .post('/approvals/:id/decide', sends.json<{ approve: boolean } & Partial<Proof>>(), async (c) => {
    const { approve } = c.req.valid('json');
    if (typeof approve !== 'boolean') throw new CoreError(422, 'invalid', 'approve must be true or false', { field: 'approve' });
    return c.json(await approvals.decide(c.env, c.var.me, c.req.param('id'), approve, proof(c, c.req.valid('json'))));
  })

  .get('/settings/gates', async (c) => c.json(await approvals.gates(c.env, c.var.me.owner)))
  // Turning a gate off takes the passkey again, as saving a key does: the body carries the touch beside the gates.
  .put('/settings/gates', sends.json<Gates & Partial<Proof>>(), async (c) => {
    const { challengeId, response, ...gates } = c.req.valid('json');
    return c.json(await approvals.setGates(c.env, c.var.me, gates as Gates, proof(c, { challengeId, response })));
  })
  // "How I like my apps": the owner's note that their agents read with the list of their apps.
  .get('/settings/preferences', async (c) => c.json({ preferences: await preferences.get(c.env, c.var.me) }))
  .put('/settings/preferences', sends.json<{ preferences: string }>(), async (c) =>
    c.json({ preferences: await preferences.set(c.env, c.var.me, c.req.valid('json').preferences as string) }),
  )

  // Each agent with the routines it holds: the app's id to group them by, and its name to show.
  .get('/agents', async (c) => {
    const [list, held] = await Promise.all([q.agents(c.env, c.var.me.owner), routines.heldBy(c.env, c.var.me.owner)]);
    return c.json({ agents: list.map((a) => ({ ...a, routines: held.get(a.id) ?? [] })) });
  })
  .delete('/agents/:id', async (c) => {
    await q.agentExists(c.env, c.var.me.owner, c.req.param('id'));
    await revokeAgent(c.env, c.var.me.owner, c.req.param('id'));
    return c.json({ ok: true });
  })

  // This device finds itself in `devices` by the sha-256 of its own push endpoint, so the endpoints stay on the devices.
  .get('/push', async (c) => c.json({ public_key: c.env.VAPID_PUBLIC_KEY, devices: await push.list(c.env, c.var.me, null) }))
  .post('/push', sends.json<PushSubscriptionInput>(), async (c) =>
    c.json(await push.subscribe(c.env, c.var.me, null, c.req.valid('json') as PushSubscriptionInput), 201),
  )
  .delete('/push', sends.json<{ endpoint: string }>(), async (c) => {
    await push.unsubscribe(c.env, c.var.me, null, c.req.valid('json').endpoint as string);
    return c.json({ ok: true });
  })

  // The ask boxes save what was asked before the words go to an agent; the agent can read it back over MCP.
  // The box makes the request's id itself, so the link it opens in the same tap can name the request.
  .post('/requests', sends.json<{ id?: string; text: string; app_id?: string | null }>(), async (c) => {
    const { id, text, app_id } = c.req.valid('json');
    if (typeof text !== 'string') throw new CoreError(422, 'invalid', 'text must be a string', { field: 'text' });
    if (app_id !== undefined && app_id !== null && typeof app_id !== 'string')
      throw new CoreError(422, 'invalid', 'app_id must be a string', { field: 'app_id' });
    if (id !== undefined && typeof id !== 'string') throw new CoreError(422, 'invalid', 'id must be a string', { field: 'id' });
    return c.json(await requests.add(c.env, c.var.me, text, app_id ?? null, id), 201);
  })

  // Keys for other services, and connections to them. A value goes in and never comes out: no route here returns one. `used_by` names the
  // apps whose scripts are allowed to use each key, for the list and for the question before one is removed.
  .get('/secrets', async (c) => {
    const [keys, users] = await Promise.all([secrets.list(c.env, c.var.me), q.keyUsers(c.env, c.var.me.owner)]);
    return c.json({ keys: keys.map((k) => ({ ...k, used_by: users.get(k.name) ?? [] })), redirect_url: redirectUrl(c.env) });
  })
  // Saving takes the passkey again, not only the session: the challenge made here is signed by the browser and spent by the save.
  .post('/secrets/options', async (c) => c.json(await auth.assertionOptions(c.env, SECRET_PURPOSE, c.var.me.owner)))
  .post('/secrets', sends.json<ConnectorKeyInput & Proof>(), async (c) => {
    const b = c.req.valid('json');
    const { name, host, header, scheme, value } = b;
    return c.json(await secrets.save(c.env, c.var.me, { name, host, header, scheme, value } as ConnectorKeyInput, proof(c, b)), 201);
  })
  // Connecting a service takes the passkey too (the same challenge as saving a key). The answer is the service's own
  // sign-in address for the browser to go to; the service sends the owner back to /s/connections/callback.
  .post('/connections', sends.json<ConnectionInput & Proof>(), async (c) => {
    const b = c.req.valid('json');
    const { name, host, authorization_url, token_url, client_id, client_secret, scopes, client_auth } = b;
    return c.json(
      await secrets.connect(
        c.env,
        c.var.me,
        { name, host, authorization_url, token_url, client_id, client_secret, scopes, client_auth } as ConnectionInput,
        proof(c, b),
        await sessionOf(c),
      ),
    );
  })
  .post('/connections/:name/reconnect', sends.json<Proof>(), async (c) =>
    c.json(await secrets.reconnect(c.env, c.var.me, c.req.param('name'), proof(c, c.req.valid('json')), await sessionOf(c))),
  )
  .delete('/secrets/:name', async (c) => {
    await secrets.remove(c.env, c.var.me, c.req.param('name'));
    return c.json({ ok: true });
  })

  // An account that has no username yet picks one, once.
  .post('/username', sends.json<{ username: string }>(), async (c) => {
    await users.claimUsername(c.env, c.var.me, c.req.valid('json').username);
    return c.json({ ok: true });
  })

  // Passkeys. `current` marks the one this session signed in with. Removing one takes a fresh touch of a passkey, made
  // from the challenge here, not only the session. Adding one is /auth/enroll/*.
  .get('/passkeys', async (c) => {
    const [passkeys, current] = await Promise.all([q.passkeys(c.env, c.var.me.owner), sessionPasskey(c.env, c.req.raw)]);
    return c.json({ passkeys: passkeys.map((p) => ({ ...p, current: p.id === current })) });
  })
  .post('/passkeys/options', async (c) => c.json(await auth.assertionOptions(c.env, PASSKEY_PURPOSE, c.var.me.owner)))
  .patch('/passkeys/:id', sends.json<{ name: string }>(), async (c) => {
    await renamePasskey(c.env, c.var.me.owner, c.req.param('id'), c.req.valid('json').name);
    return c.json({ ok: true });
  })
  .delete('/passkeys/:id', sends.json<Proof>(), async (c) => {
    await removePasskey(c.env, c.var.me.owner, c.req.param('id'), proof(c, c.req.valid('json')));
    return c.json({ ok: true });
  })
  .post('/sessions/end-all', async (c) => {
    await users.sessions.endAll(c.env, c.var.me, c.req.raw);
    return c.json({ ok: true });
  })

  // The admin: the open door, invites and the people who have accounts.
  .get('/admin/signup', async (c) => {
    await asAdmin(c.env, c.var.me);
    return c.json(await signup.state(c.env));
  })
  .put('/admin/signup', sends.json<Partial<{ open: boolean; daily_cap: number } & Proof>>(), async (c) => {
    const b = c.req.valid('json');
    return c.json(await signup.set(c.env, c.var.me, { open: b.open, daily_cap: b.daily_cap }, proof(c, b)));
  })
  .get('/admin/invites', async (c) => c.json({ invites: await users.invites.list(c.env, c.var.me) }))
  .post('/admin/invites', sends.json<InviteInput>(), async (c) => {
    const { kind, note, owner, expires } = c.req.valid('json');
    return c.json(await users.invites.create(c.env, c.var.me, { kind, note, owner, expires } as InviteInput), 201);
  })
  .delete('/admin/invites/:id', async (c) => {
    await users.invites.revoke(c.env, c.var.me, c.req.param('id'));
    return c.json({ ok: true });
  })
  .get('/admin/users', async (c) => c.json({ users: await users.users.list(c.env, c.var.me) }))
  .post('/admin/users/:id/suspend', sends.json<{ on: boolean }>(), async (c) => {
    const { on } = c.req.valid('json');
    if (typeof on !== 'boolean') throw new CoreError(422, 'invalid', 'on must be true or false', { field: 'on' });
    await users.users.suspend(c.env, c.var.me, c.req.param('id'), on);
    return c.json({ ok: true });
  })

  .get('/feedback', async (c) => c.json({ feedback: await q.feedback(c.env, c.var.me.owner) }))
  .post('/feedback/:id/triage', async (c) => {
    await q.triage(c.env, c.var.me.owner, c.req.param('id'));
    return c.json({ ok: true });
  });

/** Every route under /s, for the super app's typed client. */
export type SuperApi = typeof api;
