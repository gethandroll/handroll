import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie } from 'hono/cookie';
import {
  CoreError,
  SECRET_PURPOSE,
  retryAfter,
  type ConnectionInput,
  type ConnectorKeyInput,
  type DuplicateInput,
  type EventView,
  type FeedEvent,
  type Gates,
  type PushSubscriptionInput,
  type Tip,
  type TipAnswer,
  type WeekOneBody,
  type Find,
} from '../contract';
import { apps, iconVersion } from '../core/apps';
import { approvals } from '../core/approvals';
import { billing } from '../core/billing';
import { blobs } from '../core/blobs';
import { PASSKEY_PURPOSE, SESSION_COOKIE, auth, originOf, removePasskey, renamePasskey, requestOrigin, sessionHash, sessionPasskey } from '../core/auth';
import { isText, pinnedDiff, versionDiff } from '../core/diff';
import { asCoreError } from '../core/errors';
import { feedback } from '../core/feedback';
import { GLANCES, doorSays, glance } from '../core/glance';
import { events } from '../core/events';
import { forever } from '../core/forever';
import { redirectUrl } from '../core/oauth';
import { didWith } from '../headline';
import { review } from '../core/review';
import { preferences } from '../core/preferences';
import { plans } from '../core/plans';
import { push } from '../core/push';
import { reachWords } from '../core/reach';
import { pausedWords, reads } from '../core/reads';
import { records } from '../core/records';
import { reports } from '../core/reports';
import { requests } from '../core/requests';
import { routines } from '../core/routines';
import { scripts } from '../core/scripts';
import { secrets } from '../core/secrets';
import { sharing } from '../core/sharing';
import { doorOf, signup } from '../core/signup';
import { fromIosApp } from '../core/counters';
import { tips } from '../core/tips';
import { asAdmin, isAdmin, users } from '../core/users';
import { waitlist } from '../core/waitlist';
import { GATE_LABELS } from '../headline';
import { terms } from '../core/terms';
import { weekOne } from '../core/week-one';
import { revokeAgent, revokeAllAgents } from '../mcp/grants';
import { starterPrompt } from '../mcp/instructions';
import * as q from './queries';
import { account } from './account';
import { connectable, listingsOf, WORDS } from './connect';
import { copies } from './copies';
import { exported } from './exported-apps';
import { data } from './data';
import { devices } from './devices';
import { widgetLinks } from './widget-links';
import { native } from './native';
import { people } from './people';
import { examples } from './examples';
import { said } from './said';
import { proof, sends, type Asked, type Proof, type SessionEnv } from './sends';
import { undoRun } from './undo-run';
import { superHost } from '../host';
import { iconHeaders } from '../icon';
import { iconPng } from '../icon-png';
import { LIBRARY_INDEX } from '../libraries';

type InviteInput = Parameters<typeof users.invites.create>[2];

/** The admin's lists, by the names of their addresses. */
const ADMIN_LISTS = {
  people: users.users.find,
  feedback: feedback.find,
  invites: users.invites.find,
  waitlist: waitlist.find,
  // Counts of the served ids alone: a file can name anything, so an id Handroll does not serve is left out.
  libraries: (env: Env, admin: SessionEnv['Variables']['me'], find: Find) => glance.libraries(env, admin, Object.keys(LIBRARY_INDEX), find),
};
const noPage = () => new CoreError(404, 'not_found', 'No such page');

const number = (v: string | undefined) => (v === undefined || v === '' ? undefined : Number(v));

/** What ties a connection being set up to this browser session: the hash of its cookie, as `sessions` holds it. */
const sessionOf = async (c: Context<SessionEnv>) => (await sessionHash(c.env, c.req.raw)) ?? '';

const mcpUrl = (env: Env) => `${originOf(superHost(env))}/mcp`;
/** The agents a person can connect to this Handroll, each with its steps. */
export const connectableHere = (env: Env, starter = '') => connectable(mcpUrl(env), listingsOf(env), env.MUSE_CLIENT_ID, starter);

const STATUSES = ['pending', 'approved', 'denied'] as const;

const svg = (icon: string, cache: string) => new Response(icon, { headers: iconHeaders(cache) });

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
  // Signed in, it says who this is (`id` is the owner's; `username` is '' until one is picked) and the
  // MCP address.
  .get('/me', async (c) => {
    const [me, hasUser] = await Promise.all([auth.session(c.env, c.req.raw), q.hasUser(c.env)]);
    const first_run = !hasUser;
    // `policies`: this Handroll has a privacy note and terms to link to. `review`: it has the reviewer's sign-in.
    const policies = c.env.POLICIES === 'true';
    if (!me) {
      // A cookie the server no longer knows (the session ran out, was ended elsewhere, or its account is gone) is
      // deleted here, so the iOS app, which reads the session from the cookie, learns of it at its next load.
      if (getCookie(c, SESSION_COOKIE)) deleteCookie(c, SESSION_COOKIE, { secure: true, path: '/' });
      // `signup`: whether a stranger may join without an invite now. `turnstile_site_key` is for the join screen's
      // widget, and empty while the door is closed.
      const door = doorOf(await signup.state(c.env));
      return c.json({
        signed_in: false as const,
        first_run,
        policies,
        review: review.enabled(c.env),
        signup: door,
        turnstile_site_key: door === 'invite' ? '' : c.env.TURNSTILE_SITE_KEY,
      });
    }
    const now = Date.now();
    const [admin, week_one, terms_notice, choice, plan] = await Promise.all([
      isAdmin(c.env, me.owner),
      weekOne.due(c.env, me.owner, now),
      terms.notice(c.env, me.owner, now),
      tips.choice(c.env, me.owner, now),
      plans.view(c.env, me.owner),
    ]);
    return c.json({
      signed_in: true as const,
      id: me.owner,
      name: me.name,
      username: me.username,
      admin,
      first_run,
      policies,
      approval_view: c.env.APPROVAL_VIEW as 'simple' | 'technical',
      mcp_url: mcpUrl(c.env),
      // Whether the super app shows the one-time week-one card now.
      week_one,
      // A change to the terms this account has not been told of, in the words to show, or null.
      terms_notice,
      // Where this Handroll's own phone apps are; an address is '' where there is none.
      phone_apps: { android: c.env.PLAY_LINK, ios: c.env.TESTFLIGHT_LINK },
      // Whether the owner is in their first four weeks, and then whether they show tips and ask for them as notifications; null after day 28.
      tips: choice,
      // The account's plan, what it allows and what is used; null where billing is off, and Settings then shows none.
      plan,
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
      const { key, left } = await secrets.finishConnection(c.env, me, await sessionOf(c), { state: c.req.query('state'), code: c.req.query('code') });
      return done(`connected=${encodeURIComponent(key.name)}${left ? `&connection=${left.shared ? 'shared' : 'replaced'}` : ''}`);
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
    if (!(await isAdmin(c.env, c.var.me.owner))) throw new CoreError(404, 'not_found', 'No such page');
    await next();
  })

  // Routers in files of their own. They sit behind the session check above.
  .route('/', examples)
  .route('/', copies)
  .route('/', exported)
  .route('/', data)
  .route('/', account)
  .route('/', devices)
  .route('/', widgetLinks)
  .route('/', native)
  .route('/', people)

  // Paying for a plan: Stripe's hosted pages, on the web. Both answer the address to send the browser to.
  .post('/billing/checkout', sends.json<{ plan: string; interval: string }>(), async (c) =>
    c.json(await billing.checkout(c.env, c.var.me, c.req.valid('json'))),
  )
  // The browser is back from paying, with the checkout's id in its address.
  .post('/billing/returned', sends.json<{ checkout: string }>(), async (c) => {
    await billing.returned(c.env, c.var.me, c.req.valid('json'));
    return c.body(null, 204);
  })
  .post('/billing/portal', async (c) => c.json(await billing.portal(c.env, c.var.me)))

  // The notice of a change to the terms, put away. Core answers 409 for a version that is not the change's.
  .post('/terms', sends.json<{ version: string }>(), async (c) => {
    await terms.seen(c.env, c.var.me.owner, c.req.valid('json').version);
    return c.body(null, 204);
  })

  // The week-one card's answer, or its dismissal. Core checks the body and answers 409 once it has been answered.
  .post('/week-one', sends.json<WeekOneBody>(), async (c) => {
    await weekOne.answer(c.env, c.var.me.owner, c.req.valid('json'), Date.now());
    return c.body(null, 204);
  })

  // The tip Home draws, or null. A POST because asking records it as told. Core answers 409 to an answer for a tip that is not open.
  .post('/tip', async (c) => c.json({ tip: await tips.next(c.env, c.var.me.owner, Date.now(), fromIosApp(c.req.raw)) }))
  .post('/tip/answer', sends.json<{ tip: Tip; answer: TipAnswer }>(), async (c) => {
    const body = c.req.valid('json');
    if (Object.keys(body).sort().join(',') !== 'answer,tip') throw new CoreError(400, 'bad_request', 'Send {tip, answer}');
    await tips.answer(c.env, c.var.me.owner, body.tip as Tip, body.answer as TipAnswer, Date.now());
    return c.body(null, 204);
  })
  .put('/tips', sends.json<{ on: boolean; zone: string | null }>(), async (c) => {
    await tips.choose(c.env, c.var.me.owner, c.req.valid('json') as { on: boolean; zone: string | null }, Date.now());
    return c.body(null, 204);
  })

  .get('/apps', async (c) => c.json({ apps: await apps.list(c.env, c.var.me) }))
  .get('/apps/:ref', async (c) => {
    const ref = c.req.param('ref');
    const owner = c.var.me.owner;
    const [app, last_agent, phone_app] = await Promise.all([apps.get(c.env, c.var.me, ref), q.lastAgent(c.env, owner, ref), q.phoneApp(c.env, owner, ref)]);
    return c.json({ ...app, last_agent, phone_app });
  })
  // Removing an app and erasing an item for good each take the passkey again, as saving a key does.
  .delete('/apps/:id', sends.json<Proof>(), async (c) => {
    await forever.removeApp(c.env, c.var.me, c.req.param('id'), proof(c, c.req.valid('json')));
    return c.json({ ok: true });
  })

  // Review mode: the app's pages show their tab on every device while it is on.
  .put('/apps/:id/review-mode', sends.json<{ on: boolean }>(), async (c) => {
    const { on } = c.req.valid('json');
    if (typeof on !== 'boolean') throw new CoreError(422, 'invalid', 'on must be true or false', { field: 'on' });
    await apps.setReviewMode(c.env, c.var.me, c.req.param('id'), on);
    return c.json({ ok: true });
  })
  // What the owner sent from inside the app, newest first.
  .get('/apps/:id/reports', async (c) => c.json({ reports: await reports.list(c.env, c.var.me, c.req.param('id')) }))

  .get('/apps/:id/icon.svg', async (c) => {
    const app = await q.icon(c.env, c.var.me.owner, c.req.param('id'));
    if (!app) throw new CoreError(404, 'not_found', 'No such app');
    const { icon } = app;
    // The address names the icon (`icon_url`), so it is kept for good. An address without its hash, or with an old one, is answered but always asked about again.
    const named = c.req.query('v') === (await iconVersion(icon));
    return svg(icon, named ? 'private, max-age=31536000, immutable' : 'private, no-cache');
  })
  // The icon a notification shows, which takes no SVG. The worker loads it, then the browser does, so it is kept for a minute.
  .get('/apps/:id/icon.png', async (c) => {
    const app = await q.icon(c.env, c.var.me.owner, c.req.param('id'));
    if (!app) throw new CoreError(404, 'not_found', 'No such app');
    const { png, stand_in } = await iconPng(c.executionCtx, app, 'any', 192);
    if (stand_in) return new Response(null, { status: 503, headers: { 'cache-control': 'no-store' } });
    return new Response(png, { headers: { 'content-type': 'image/png', 'cache-control': 'private, max-age=60', 'x-content-type-options': 'nosniff' } });
  })
  // The same for an app the person is in, while they are.
  .get('/joined/:id/icon.svg', async (c) => svg(await sharing.joinedIcon(c.env, c.var.me, c.req.param('id')), 'private, no-cache'))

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

  // "Remove", on a routine. The routine's name is in the body: a name may be any text, and one such as ".." would not
  // reach the route as part of its path.
  .post('/apps/:id/routines/remove', sends.json<{ routine: string }>(), async (c) => {
    const { routine } = c.req.valid('json');
    if (typeof routine !== 'string') throw new CoreError(422, 'invalid', 'routine must be the name of a routine', { field: 'routine' });
    await routines.remove(c.env, c.var.me, c.req.param('id'), routine);
    return c.json({ ok: true });
  })
  // Another agent asked to do it: the owner takes a routine from its agent, so any agent may claim it.
  .post('/apps/:id/routines/release', sends.json<{ routine: string }>(), async (c) => {
    const { routine } = c.req.valid('json');
    if (typeof routine !== 'string') throw new CoreError(422, 'invalid', 'routine must be the name of a routine', { field: 'routine' });
    await routines.release(c.env, c.var.me, c.req.param('id'), routine);
    return c.json({ ok: true });
  })

  .post('/apps/:id/script/pause', async (c) => c.json(await scripts.setPaused(c.env, c.var.me, c.req.param('id'), true)))
  .post('/apps/:id/script/resume', async (c) => c.json(await scripts.setPaused(c.env, c.var.me, c.req.param('id'), false)))
  .get('/apps/:id/runs/:run', async (c) => c.json(await scripts.getRun(c.env, c.var.me, c.req.param('id'), c.req.param('run'))))
  // Every write of one script run, reversed together or not at all.
  .post('/apps/:id/runs/:run/undo', async (c) => c.json(await undoRun(c.env, c.var.me, c.req.param('id'), c.req.param('run'))))

  // What the app's script sent out, or tried to: newest first.
  .get('/apps/:id/egress', async (c) => c.json({ requests: await q.egress(c.env, c.var.me.owner, c.req.param('id')) }))

  .get('/apps/:id/trash', sends.query<{ cursor?: string; limit?: string }>(), async (c) => {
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

  .delete('/apps/:id/records/:rid', sends.json<Proof>(), async (c) => {
    await forever.eraseRecord(c.env, c.var.me, c.req.param('id'), c.req.param('rid'), proof(c, c.req.valid('json')));
    return c.json({ ok: true });
  })

  .get('/events', sends.query<{ limit?: string; app?: string; cursor?: string }>(), async (c) => {
    const [names, feed] = await Promise.all([
      q.appNames(c.env, c.var.me.owner),
      events.list(c.env, c.var.me, { appId: c.req.query('app'), cursor: number(c.req.query('cursor')), limit: number(c.req.query('limit')) }),
    ]);
    // An app removed since has only the name its own event kept.
    const nameOf = (e: EventView) => names.get(e.app_id ?? '') || (e.before as { name?: string } | null)?.name || 'an app';
    const calls = await q.calls(c.env, c.var.me.owner, [...new Set(feed.events.flatMap((e) => (e.run_id && e.actor_type === 'agent' ? [e.run_id] : [])))]);
    return c.json({ ...feed, events: feed.events.map((e): FeedEvent => ({ ...said(e, nameOf(e)), call: calls.get(e.run_id ?? '') })) });
  })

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
  // One file of a pending publish, whole, for the owner to read where the diff leaves its lines out: the bytes that were
  // pinned, whatever the draft holds by now. Always plain text that loads and runs nothing, whatever the app serves it as.
  .get('/approvals/:id/file', sends.query<{ path: string }>(), async (c) => {
    const { status, payload } = await approvals.get(c.env, c.var.me, c.req.param('id'));
    const pinned = status === 'pending' && payload.type === 'publish' ? new Map(Object.entries(payload.files ?? {})) : null;
    const blob = pinned?.get(c.req.query('path') ?? '');
    const read = async () => {
      const body = blob && (await blobs.get(c.env, blob));
      if (!body) throw new CoreError(404, 'not_found', 'This request has no such file');
      return body;
    };
    if (!(await isText(await read()))) throw new CoreError(422, 'invalid', 'It is not text, so it cannot be shown.', { field: 'path' });
    return c.body(await read(), 200, {
      'content-type': 'text/plain; charset=utf-8',
      'content-security-policy': "default-src 'none'; sandbox",
      'x-content-type-options': 'nosniff',
    });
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

  // With what Settings calls each rule: here, not in the super app's JavaScript.
  .get('/settings/gates', async (c) => c.json({ ...(await approvals.gates(c.env, c.var.me.owner)), labels: GATE_LABELS }))
  // One gate at a time, so a screen that is out of date changes only the one its owner pressed. Turning a gate off
  // takes the passkey again, as saving a key does: the body carries the touch beside it.
  .put('/settings/gates', sends.json<{ gate: keyof Gates; on: boolean } & Partial<Proof>>(), async (c) => {
    const { gate, on, ...touch } = c.req.valid('json');
    return c.json(await approvals.setGate(c.env, c.var.me, gate as keyof Gates, on as boolean, proof(c, touch)));
  })
  // "How I like my apps": the owner's note that their agents read with the list of their apps.
  .get('/settings/preferences', async (c) => c.json({ preferences: await preferences.get(c.env, c.var.me) }))
  .put('/settings/preferences', sends.json<{ preferences: string }>(), async (c) =>
    c.json({ preferences: await preferences.set(c.env, c.var.me, c.req.valid('json').preferences as string) }),
  )

  // Each agent with the routines it holds: the app's id to group them by, and its name to show. `paused` is what the
  // screens say of an agent that read too much, or null.
  .get('/agents', async (c) => {
    const [list, held] = await Promise.all([q.agents(c.env, c.var.me.owner), routines.heldBy(c.env, c.var.me.owner)]);
    return c.json({
      agents: list.map(({ reaches, ...a }) => ({
        ...a,
        reach: reachWords(reaches),
        routines: held.get(a.id) ?? [],
        paused: a.paused === null ? null : pausedWords(a.name, a.paused),
      })),
    });
  })
  // What the "Connect an agent" card shows: the agents to pick from with their steps, and a first message.
  .get('/connect', (c) => {
    const starter = starterPrompt();
    return c.json({ starter, words: WORDS, agents: connectableHere(c.env, starter) });
  })
  .delete('/agents/:id', async (c) => {
    await q.agentExists(c.env, c.var.me.owner, c.req.param('id'));
    await revokeAgent(c.env, c.var.me.owner, c.req.param('id'));
    return c.json({ ok: true });
  })

  .post('/agents/:id/resume', sends.json<Proof>(), async (c) => {
    await q.agentExists(c.env, c.var.me.owner, c.req.param('id'));
    await reads.resume(c.env, c.var.me, c.req.param('id'), proof(c, c.req.valid('json')));
    return c.json({ ok: true });
  })

  // This device finds itself in `devices` by the sha-256 of its own push endpoint, so the endpoints stay on the devices.
  .get('/push', async (c) => c.json({ public_key: c.env.VAPID_PUBLIC_KEY, devices: await push.list(c.env, c.var.me, null) }))
  .post('/push', sends.json<PushSubscriptionInput>(), async (c) =>
    c.json(await push.subscribe(c.env, c.var.me, null, c.req.valid('json') as PushSubscriptionInput, await sessionHash(c.env, c.req.raw)), 201),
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

  // Deletes one report the owner sent from an app; an ask is not one (404).
  .delete('/requests/:id', async (c) => {
    await reports.remove(c.env, c.var.me, c.req.param('id'));
    return c.json({ ok: true });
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
    const { key, left } = await secrets.save(c.env, c.var.me, { name, host, header, scheme, value } as ConnectorKeyInput, proof(c, b));
    return c.json({ ...key, note: didWith('Saved', key.name, false, left) }, 201);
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
    const name = c.req.param('name');
    const { connection, left } = await secrets.remove(c.env, c.var.me, name);
    return c.json({ ok: true, note: didWith('Removed', name, connection, left) });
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
  // Every other browser, and with them the apps and the agents the owner ticked. No passkey: it only takes access away.
  .post('/sessions/end-all', sends.json<{ apps: boolean; agents: boolean }>(), async (c) => {
    const { apps: installed = false, agents = false } = c.req.valid('json');
    if (typeof installed !== 'boolean') throw new CoreError(422, 'invalid', 'apps must be true or false', { field: 'apps' });
    if (typeof agents !== 'boolean') throw new CoreError(422, 'invalid', 'agents must be true or false', { field: 'agents' });
    await users.sessions.endAll(c.env, c.var.me, c.req.raw, { apps: installed });
    if (agents) await revokeAllAgents(c.env, c.var.me.owner);
    return c.json({ ok: true });
  })

  // The admin: the open door, invites and the people who have accounts.
  .get('/admin/signup', async (c) => {
    await asAdmin(c.env, c.var.me);
    const state = await signup.state(c.env);
    return c.json({ ...state, says: doorSays(state) });
  })
  .put('/admin/signup', sends.json<Partial<{ open: boolean; spots: number } & Proof>>(), async (c) => {
    const b = c.req.valid('json');
    return c.json(await signup.set(c.env, c.var.me, { open: b.open, spots: b.spots }, proof(c, b)));
  })
  .post('/admin/invites', sends.json<InviteInput & Partial<Proof>>(), async (c) => {
    const b = c.req.valid('json');
    const { kind, note, owner, expires } = b;
    return c.json(await users.invites.create(c.env, c.var.me, { kind, note, owner, expires } as InviteInput, proof(c, b)), 201);
  })
  .delete('/admin/invites/:id', async (c) => {
    await users.invites.revoke(c.env, c.var.me, c.req.param('id'));
    return c.json({ ok: true });
  })
  .delete('/admin/waitlist', sends.json<{ email: string }>(), async (c) => {
    await waitlist.remove(c.env, c.var.me, c.req.valid('json').email);
    return c.json({ ok: true });
  })
  // The overview, a card at a time.
  .get('/admin/glance/:card', async (c) => {
    const card = GLANCES.find((name) => name === c.req.param('card'));
    if (!card) throw noPage();
    return c.json(await glance[card](c.env, c.var.me));
  })
  // A list is read by a POST, with what is searched for in the body: request logs keep addresses, and it can be a person's.
  .post('/admin/find/:list', sends.json<Asked>(), async (c) => {
    const list = c.req.param('list');
    if (!Object.hasOwn(ADMIN_LISTS, list)) throw noPage();
    return c.json(await ADMIN_LISTS[list as keyof typeof ADMIN_LISTS](c.env, c.var.me, c.req.valid('json')));
  })
  // A plan given with no payment, until a date.
  .post('/admin/users/:id/plan', sends.json<{ plan: string; until: number; note: string }>(), async (c) => {
    return c.json({ plan: await plans.grant(c.env, c.var.me, c.req.param('id'), c.req.valid('json')) });
  })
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
