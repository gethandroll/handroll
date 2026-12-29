import { CoreError, DEVICES, LIMITS, type AppPerson, type JoinedApp, type Owner, type SharingCore, type ShareInvite, type ShareLink } from '../contract';
import { freshTouch, originOf, sha256Hex } from './auth';
import { superHost } from '../host';
import { appGrantsOf, appOrigin, guard, iconVersion } from './apps';
import { crossing, directory, owned, type Batchable, type Handle, type Statement } from './db';
import { plans } from './plans';
import { push } from './push';
import { addDaily } from './quota';
import { scratch } from './scratch';
import { storedGrants } from './scripts';
import { SPOTS_TAKEN, WITHIN_SPOTS } from './signup';

// Other people using an owner's app, on the owner's records: `SharingCore` in src/contract.ts says what each call does.
// A shared app stays the owner's one app. A person joins by a link, a `share` row of `invites`, and is then a `members`
// row of the directory until they leave or the owner removes them; leaving updates the same row, and joining again
// revives it. The owner's own tables hold the app and its switch for their agents, the directory the people.

const DAY_MS = 24 * 60 * 60_000;
const TTL_MS = LIMITS.share_link_days * DAY_MS;

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
/** The code of a link that shares or copies an app: 128 random bits. */
export const newLinkCode = () => hex(crypto.getRandomValues(new Uint8Array(16)));
export const linkCodeHash = (code: unknown) => sha256Hex(typeof code === 'string' ? code : '');

/**
 * How many more accounts an owner's share links may make, as SQL: the owner's id is its one bind. Those of an account that
 * itself came by a share link make none, or five accounts could make five each, and so on without end.
 */
const ACCOUNTS_LEFT = `(SELECT CASE WHEN o.joined_via IS 'share' THEN 0 ELSE ${LIMITS.share_accounts} END
  - (SELECT COUNT(*) FROM users m WHERE m.invited_by = o.id AND m.joined_via = 'share') FROM users o WHERE o.id = ?)`;

/** Whether a link can make an account for a person with none: `full` while all the spots are taken, whoever's link it is. */
export async function newAccounts(env: Env, owner: Owner): Promise<'yes' | 'full' | 'none'> {
  const row = await directory(env)
    .prepare(`SELECT ${ACCOUNTS_LEFT} AS remaining, ${SPOTS_TAKEN} < (SELECT spots FROM signup WHERE id = 1) AS room`)
    .bind(owner)
    .first<{ remaining: number; room: number }>();
  return !row?.room ? 'full' : row.remaining > 0 ? 'yes' : 'none';
}

/** For the end of the batch of a join by a link that made the account: rolls it back unless the owner's links had one left and there was a spot. */
export const accountGuard = (db: Handle<'directory'>, owner: Owner) => guard(db, `${WITHIN_SPOTS} AND ${ACCOUNTS_LEFT} >= 0`, owner);

const noLink = () => new CoreError(404, 'not_found', 'This link does not work. Ask for a new one.');
const noApp = () => new CoreError(404, 'not_found', 'No such app');
const conflict = (message: string) => new CoreError(409, 'conflict', message);

const invalid = (field: string, message: string) => new CoreError(422, 'invalid', message, { field });
const flag = (value: unknown, field: string) => {
  if (typeof value !== 'boolean') throw invalid(field, `${field} is true or false`);
  return value;
};

/** The owner's app, when it is theirs and not in the trash. */
async function ownApp(env: Env, owner: Owner, appId: string) {
  const row = await owned(env, owner)
    .prepare('SELECT id, name, live_version, agent_records FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL')
    .bind(appId, owner)
    .first<{ id: string; name: string; live_version: number | null; agent_records: number }>();
  if (!row) throw noApp();
  return row;
}

/** What a live link says: the app as it is now, and whose it is. */
export interface OpenShare extends ShareInvite {
  expires: number;
  owner_name: string;
  slug: string;
  name: string;
  about: string;
  icon: string;
  accent: string;
  grants: string;
}

/**
 * The link a code names while it can still be used. An unknown, used, cancelled or expired code, one for an app that is
 * gone or in the trash and one of an account that is suspended or removed are one 404.
 */
export async function openShare(env: Env, code: unknown): Promise<OpenShare> {
  const link = await directory(env)
    .prepare(
      `SELECT i.id, i.owner, i.app_id, i.expires, u.username AS owner_name
         FROM invites i JOIN users u ON u.id = i.owner AND u.removed IS NULL AND u.suspended IS NULL AND u.username IS NOT NULL
        WHERE i.code_hash = ? AND i.kind = 'share' AND i.used IS NULL AND i.revoked IS NULL AND i.expires > ?`,
    )
    .bind(await linkCodeHash(code), Date.now())
    .first<{ id: string; owner: Owner; app_id: string; expires: number; owner_name: string }>();
  if (!link) throw noLink();
  const app = await owned(env, link.owner)
    .prepare('SELECT slug, name, about, icon, accent, grants FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL AND live_version IS NOT NULL')
    .bind(link.app_id, link.owner)
    .first<{ slug: string; name: string; about: string; icon: string; accent: string; grants: string }>();
  if (!app) throw noLink();
  return { ...link, ...app };
}

/** SQL for how many people are in the app: its id is the one bind. Someone whose account is suspended holds a place. */
const IN_APP = '(SELECT COUNT(*) FROM members WHERE app_id = ? AND ended IS NULL)';

const inApp = async (env: Env, appId: string) => (await directory(env).prepare(`SELECT ${IN_APP} AS n`).bind(appId).first<number>('n')) ?? 0;

/** How many people the owner may have in one app now: their plan's, or `LIMITS.app_members` with billing off. */
export const mostIn = async (env: Env, owner: Owner) => (await plans.limits(env, owner)).app_members;

/** The owner's refusal of a new link to a full app. An agent or a store app may show it, so it names nothing to buy. */
async function full(env: Env, owner: Owner, app: { id: string; name: string }) {
  const [{ plan, app_members: limit }, used] = await Promise.all([plans.limits(env, owner), inApp(env, app.id)]);
  const most = `${limit} ${limit === 1 ? 'person' : 'people'} besides you`;
  const over = used - limit + 1;
  return new CoreError(
    409,
    'quota',
    `${plan === null ? `An app can have ${most}` : `Your plan lets each app have ${most}`}, and ${app.name} has ${used}. Remove ${over > 1 ? `${over} people` : 'someone'} first.`,
    { limit, used },
  );
}

/**
 * Why a batch of `joinStatements` rolled back, read again: the link was spent, cancelled or has expired since it was read
 * (its 404), or it is the owner's own, or `member` is in already, or the app is full. How many it may have is the owner's
 * plan, which is not the joining person's to know.
 */
export async function joinRefusal(env: Env, code: unknown, member: Owner): Promise<CoreError> {
  const link = await openShare(env, code).catch((error: unknown) => {
    if (error instanceof CoreError) return error;
    throw error;
  });
  if (link instanceof CoreError) return link;
  if (link.owner === member) return conflict('This is your own app.');
  const db = directory(env);
  if (await db.prepare('SELECT 1 FROM members WHERE app_id = ? AND member = ? AND ended IS NULL').bind(link.app_id, member).first())
    return conflict('You are already in this app.');
  if ((await inApp(env, link.app_id)) >= (await mostIn(env, link.owner)))
    return conflict(`${link.name} has all the people it can have, so you cannot join it now.`);
  return conflict('This link was used a moment ago. Ask for a new one.');
}

/**
 * What turns the app's agents on or off, and by whom when off: the `owner`, or making the first link. Off
 * also drops the preview's scratch, a copy of the records. A change starts the count of the app's routines again
 * (src/core/behind.ts): the time with them off is no fault of the agent's.
 */
const agentStatements = (env: Env, owner: Owner, appId: string, on: boolean, by: 'owner' | 'sharing'): Batchable<'owned'>[] => [
  owned(env, owner)
    .prepare(
      'UPDATE routines SET since = ?1 WHERE app_id = ?2 AND owner = ?3 AND EXISTS (SELECT 1 FROM apps WHERE id = ?2 AND owner = ?3 AND agent_records <> ?4)',
    )
    .bind(Date.now(), appId, owner, +on),
  owned(env, owner)
    .prepare('UPDATE apps SET agent_records = ?, agents_kept_out = ? WHERE id = ? AND owner = ?')
    .bind(+on, on ? null : +(by === 'owner'), appId, owner),
  ...(on ? [] : scratch.dropStmts(env, owner, appId)),
];

/** Whether the app has ever had a link, open or not: from the first one on, the owner's choice for their agents is the stored one. */
const everShared = async (env: Env, appId: string) =>
  !!(await directory(env)
    .prepare("SELECT EXISTS (SELECT 1 FROM invites WHERE app_id = ?1 AND kind = 'share') OR EXISTS (SELECT 1 FROM members WHERE app_id = ?1) AS had")
    .bind(appId)
    .first<number>('had'));

/** The statements that end `member`'s place in `appId`: one batch, rolled back for someone who is not in. */
async function end(env: Env, appId: string, member: Owner, notIn: string) {
  const db = directory(env);
  const now = Date.now();
  await db
    .batch([
      guard(db, 'EXISTS (SELECT 1 FROM members WHERE app_id = ?1 AND member = ?2 AND ended IS NULL)', appId, member),
      db.prepare('UPDATE members SET ended = ? WHERE app_id = ? AND member = ? AND ended IS NULL').bind(now, appId, member),
      db.prepare('UPDATE app_tokens SET revoked = ? WHERE app_id = ? AND member = ? AND revoked IS NULL').bind(now, appId, member),
      db.prepare('DELETE FROM grant_codes WHERE app_id = ? AND member = ?').bind(appId, member),
      db.prepare('DELETE FROM push_subscriptions WHERE app_id = ? AND member = ?').bind(appId, member),
    ])
    .catch((error: unknown) => {
      if (String(error).includes('malformed JSON')) throw new CoreError(404, 'not_found', notIn);
      throw error;
    });
}

function joinStatements(db: Handle<'directory'>, invite: ShareInvite, member: Owner, most: number, now: number): Statement<'directory'>[] {
  return [
    db.prepare('UPDATE invites SET used = ?, used_by = ? WHERE id = ? AND used IS NULL AND revoked IS NULL AND expires > ?').bind(now, member, invite.id, now),
    guard(db, 'changes() = 1'),
    guard(db, 'NOT EXISTS (SELECT 1 FROM members WHERE app_id = ? AND member = ? AND ended IS NULL)', invite.app_id, member),
    db
      .prepare(
        'INSERT INTO members (app_id, owner, member, joined, ended) VALUES (?, ?, ?, ?, NULL) ON CONFLICT (app_id, member) DO UPDATE SET joined = excluded.joined, ended = NULL',
      )
      .bind(invite.app_id, invite.owner, member, now),
    // Counted after the write, this person included, so two joins racing for the last place leave one of them in.
    guard(db, `${IN_APP} <= ?`, invite.app_id, most),
  ];
}

/**
 * Tells the owner who joined by their link, with an account they had or one they just made: a link that reached the wrong
 * person is learned of here. The person is in whether or not this reaches the owner, so it never throws.
 */
export async function tellOwner(env: Env, link: OpenShare, member: Owner) {
  try {
    const name = await directory(env).prepare('SELECT username FROM users WHERE id = ?').bind(member).first<string | null>('username');
    await push.send(env, link.owner, null, {
      title: `${name ?? 'Someone'} joined ${link.name}`,
      body: 'They can use it now. See who is in it from the app.',
      url: `/apps/${link.slug}`,
    });
  } catch (error) {
    console.error('sharing: the owner could not be told who joined', error);
  }
}

/**
 * The people who hold a place in an app. Someone whose account is suspended is one of them, though nothing of theirs
 * works meanwhile: they count towards the most an app may have, so the owner has to see them to remove them.
 */
const PEOPLE = 'FROM members m JOIN users u ON u.id = m.member AND u.removed IS NULL';

/**
 * Where to report an app someone shared, with an email that names it under room to write, and says nothing of who sends
 * it. A name may hold line breaks, and some mail apps could take one in a subject for the start of another header, so
 * the subject is one line.
 */
function reportOf(to: string, name: string, url: string): JoinedApp['report'] {
  if (!to) return null;
  const subject = `Report: ${name}`.replace(/[\s\p{Cc}]+/gu, ' ');
  return { to, link: `mailto:${to}?subject=${encodeURIComponent(subject)}&body=%0D%0A%0D%0A${encodeURIComponent(url)}` };
}

export const sharing: SharingCore = {
  async offer(env, session, appId, agents) {
    const app = await ownApp(env, session.owner, appId);
    if (app.live_version === null) throw conflict(`"${app.name}" has never been published, so there is nothing to share. Publish it first.`);
    // The app's first link stores the owner's choice to keep their agents out, before the link exists; a later one leaves it as
    // it is, as does the first when they are out already. "On" is what an app starts with, so it writes nothing: a link must not let agents back in, which takes a passkey.
    if (!(await everShared(env, app.id)) && !flag(agents, 'agents') && app.agent_records)
      await owned(env, session.owner).batch(agentStatements(env, session.owner, app.id, false, 'sharing'));
    const code = newLinkCode();
    const created = Date.now();
    const link: ShareLink = { id: crypto.randomUUID(), created, expires: created + TTL_MS };
    const across = crossing(env, 'sharing.offer');
    const made = across
      .prepare(
        `INSERT INTO invites (id, code_hash, kind, owner, created_by, note, created, expires, app_id)
           SELECT ?, ?, 'share', ?, ?, '', ?, ?, ? WHERE ${IN_APP} < ?`,
      )
      .bind(link.id, await linkCodeHash(code), session.owner, session.owner, created, link.expires, app.id, app.id, await mostIn(env, session.owner));
    if (!(await addDaily(env, across, session.owner, 'share_links', made))) throw await full(env, session.owner, app);
    return { code, url: `${originOf(superHost(env))}/shared/${code}`, link };
  },

  async people(env, session, appId) {
    const app = await ownApp(env, session.owner, appId);
    const db = directory(env);
    const [people, links, shared, most] = await Promise.all([
      db
        .prepare(
          `SELECT m.member AS id, COALESCE(u.username, '') AS name, m.joined, u.suspended ${PEOPLE} WHERE m.app_id = ? AND m.ended IS NULL ORDER BY m.joined, m.member`,
        )
        .bind(app.id)
        .all<{ id: Owner; name: string; joined: number; suspended: number | null }>(),
      db
        .prepare(
          "SELECT id, created, expires FROM invites WHERE app_id = ? AND owner = ? AND kind = 'share' AND used IS NULL AND revoked IS NULL AND expires > ? ORDER BY created DESC, id",
        )
        .bind(app.id, session.owner, Date.now())
        .all<ShareLink>(),
      everShared(env, app.id),
      mostIn(env, session.owner),
    ]);
    return {
      people: people.results.map((p) => ({ ...p, suspended: p.suspended !== null })),
      links: links.results,
      shared,
      agents: app.agent_records === 1,
      most,
    };
  },

  async cancel(env, session, appId, linkId) {
    const app = await ownApp(env, session.owner, appId);
    const done = await directory(env)
      .prepare(
        "UPDATE invites SET revoked = ? WHERE id = ? AND app_id = ? AND owner = ? AND kind = 'share' AND used IS NULL AND revoked IS NULL AND expires > ?",
      )
      .bind(Date.now(), linkId, app.id, session.owner, Date.now())
      .run();
    if (!done.meta.changes) throw new CoreError(404, 'not_found', 'No such open link');
  },

  async setAgents(env, session, appId, on, assertion) {
    const app = await ownApp(env, session.owner, appId);
    const agents = flag(on, 'on');
    // Letting agents in takes a fresh touch of a passkey, not only the session, also when they are in already: another
    // device may keep them out before the write.
    if (agents) await freshTouch(env, session.owner, assertion);
    await owned(env, session.owner).batch(agentStatements(env, session.owner, app.id, agents, 'owner'));
  },

  async remove(env, session, appId, member) {
    const app = await ownApp(env, session.owner, appId);
    await end(env, app.id, String(member), 'No such person in this app');
  },

  async peek(env, code) {
    const link = await openShare(env, code);
    const grants = appGrantsOf(link.grants);
    return {
      app_name: link.name,
      about: link.about,
      accent: link.accent,
      owner_name: link.owner_name,
      url: appOrigin(env, link.slug, link.owner_name),
      devices: DEVICES.filter((device) => grants[device]),
      hosts: ((await storedGrants(env, link.owner, link.app_id)).hosts ?? []).map((h) => h.host),
      new_accounts: await newAccounts(env, link.owner),
      full: (await inApp(env, link.app_id)) >= (await mostIn(env, link.owner)),
      expires: link.expires,
    };
  },

  async icon(env, code) {
    const { icon, accent } = await openShare(env, code);
    return { icon, accent };
  },

  async accept(env, person, code) {
    const link = await openShare(env, code);
    if (link.owner === person.owner) throw conflict('This is your own app.');
    const db = directory(env);
    await db.batch(joinStatements(db, link, person.owner, await mostIn(env, link.owner), Date.now())).catch(async (error: unknown) => {
      if (String(error).includes('malformed JSON')) throw await joinRefusal(env, code, person.owner);
      throw error;
    });
    await tellOwner(env, link, person.owner);
    return { url: appOrigin(env, link.slug, link.owner_name) };
  },

  async leave(env, session, appId) {
    await end(env, appId, session.owner, 'You are not in this app');
  },

  async joined(env, session) {
    const db = directory(env);
    const { results } = await db
      .prepare(
        `SELECT m.app_id, m.owner, u.username AS owner_name
           FROM members m JOIN users u ON u.id = m.owner AND u.removed IS NULL AND u.suspended IS NULL AND u.username IS NOT NULL
          WHERE m.member = ? AND m.ended IS NULL ORDER BY m.joined, m.app_id`,
      )
      .bind(session.owner)
      .all<{ app_id: string; owner: Owner; owner_name: string }>();
    const byOwner = new Map<Owner, { ids: string[]; name: string }>();
    for (const r of results) byOwner.set(r.owner, { ids: [...(byOwner.get(r.owner)?.ids ?? []), r.app_id], name: r.owner_name });
    const found = new Map<string, JoinedApp>();
    for (const [owner, { ids, name }] of byOwner) {
      const { results: rows } = await owned(env, owner)
        .prepare(
          'SELECT id, slug, name, icon, accent, grants FROM apps WHERE owner = ?1 AND deleted IS NULL AND live_version IS NOT NULL AND id IN (SELECT value FROM json_each(?2))',
        )
        .bind(owner, JSON.stringify(ids))
        .all<{ id: string; slug: string; name: string; icon: string; accent: string; grants: string }>();
      for (const row of rows) {
        const url = appOrigin(env, row.slug, name);
        found.set(row.id, {
          id: row.id,
          slug: row.slug,
          name: row.name,
          url,
          icon_url: `/s/joined/${row.id}/icon.svg?v=${await iconVersion(row.icon)}`,
          accent: row.accent,
          owner_name: name,
          shares: appGrantsOf(row.grants).share_target,
          widget: appGrantsOf(row.grants).widget !== null,
          report: reportOf(env.ABUSE_EMAIL, row.name, url),
        });
      }
    }
    const mine = await owned(env, session.owner).prepare('SELECT id FROM apps WHERE owner = ? AND deleted IS NULL').bind(session.owner).all<{ id: string }>();
    const using = await db
      .prepare(`SELECT COUNT(DISTINCT m.member) AS n ${PEOPLE} WHERE m.owner = ?1 AND m.ended IS NULL AND m.app_id IN (SELECT value FROM json_each(?2))`)
      .bind(session.owner, JSON.stringify(mine.results.map((a) => a.id)))
      .first<number>('n');
    return { apps: results.flatMap((r) => found.get(r.app_id) ?? []), using_mine: using ?? 0 };
  },

  async joinedIcon(env, session, appId) {
    const missing = new CoreError(404, 'not_found', 'You are not in this app');
    const app = await directory(env)
      .prepare(
        `SELECT m.owner FROM members m JOIN users u ON u.id = m.owner AND u.removed IS NULL AND u.suspended IS NULL
          WHERE m.app_id = ? AND m.member = ? AND m.ended IS NULL`,
      )
      .bind(appId, session.owner)
      .first<{ owner: Owner }>();
    if (!app) throw missing;
    const icon = await owned(env, app.owner)
      .prepare('SELECT icon FROM apps WHERE id = ? AND owner = ? AND deleted IS NULL AND live_version IS NOT NULL')
      .bind(appId, app.owner)
      .first<string>('icon');
    if (!icon) throw missing;
    return icon;
  },

  // A person whose account is closed has no name to give: their `members` rows go with the account, and one that is
  // closing is left out here.
  async names(env, appId) {
    const { results } = await directory(env)
      .prepare(
        `SELECT m.member AS id, u.username AS name, m.ended IS NOT NULL AS gone
           FROM members m JOIN users u ON u.id = m.member
          WHERE m.app_id = ? AND u.removed IS NULL ORDER BY m.joined, m.member`,
      )
      .bind(appId)
      .all<{ id: string; name: string | null; gone: number }>();
    return results.map((r): AppPerson => ({ id: r.id, name: r.name ?? '', left: r.gone === 1 }));
  },

  joinStatements,
};
