import {
  ALL_TAKEN,
  CHECK_FAILED,
  CoreError,
  INVITE_TTL_MS,
  RECOVERY_WAIT_MS,
  TERMS_VERSION,
  type Enrolled,
  type InviteView,
  type Owner,
  type PersonView,
  type PlanKey,
  type UsersCore,
} from '../contract';
import { superHost } from '../host';
import {
  DEFAULT_GATES,
  auth,
  dropPasskey,
  freshTouch,
  originOf,
  passkeyAdded,
  recoveryLinkMade,
  registrationOptions,
  sessionHash,
  sha256Hex,
  takeChallenge,
  verifiedPasskey,
} from './auth';
import { guard } from './apps';
import { platformOf, refSource, signedUp } from './counters';
import { endRole } from './try-role';
import { crossing, directory, type Handle } from './db';
import { PAGE, asked, page, sizeWords } from './find';
import { billingOn } from './plan-sql';
import { heldPlan } from './plans';
import { newcomers } from './newcomers';
import { dropUnsigned } from './push';
import { isReservedName } from './reserved-names';
import { accountGuard, joinRefusal, mostIn, newAccounts, openShare, sharing, tellOwner, type OpenShare } from './sharing';
import { WITHIN_SPOTS, signup } from './signup';
import { verifyTurnstile } from './turnstile';

// Accounts: usernames, invites, join, recovery, and the admin's reads. The admin's reads are the only SQL in Handroll
// that reads across owners; each names its columns, and none returns a record's data, a file or a key.

const NOTE_MAX = 200;
/**
 * How long a removed account's username stays taken before the admin can release it. A wait, because no way of clearing
 * what browsers kept for the apps' old addresses proved sound.
 */
export const USERNAME_HOLD_MS = 90 * 24 * 60 * 60 * 1000;
const BASE32 = 'abcdefghijklmnopqrstuvwxyz234567';

/** `bytes` in base32 (RFC 4648, lowercase, no padding). */
function base32(bytes: Uint8Array) {
  let out = '';
  let bits = 0;
  let value = 0;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

/** An invite's code: 128 random bits. */
const inviteCode = () => base32(crypto.getRandomValues(new Uint8Array(16)));
/** A recovery code: 100 random bits, twenty base32 characters, in groups of four. */
const recoveryCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(20)), (b) => BASE32[b & 31]!.toUpperCase())
    .join('')
    .replace(/(.{4})(?!$)/g, '$1-');
/** Case, spaces and dashes do not matter when a code is typed back. */
const codeHash = (code: unknown) =>
  sha256Hex(
    String(code ?? '')
      .toLowerCase()
      .replace(/[\s-]/g, ''),
  );

const badName = (message: string) => new CoreError(422, 'invalid', message, { field: 'username' });

/** A username someone may take now: it fits `USERNAME`, is not reserved, and no account has it. */
export async function checkUsername(env: Env, username: unknown): Promise<string> {
  if (typeof username !== 'string' || !username) throw badName('Choose a username.');
  if (!/^[a-z0-9]*$/.test(username)) throw badName('A username uses only lowercase letters and digits.');
  if (!/^[a-z]/.test(username)) throw badName('A username starts with a letter.');
  if (username.length < 2 || username.length > 16) throw badName('A username is 2 to 16 characters long.');
  if (isReservedName(username)) throw badName('That username is reserved. Choose another.');
  if (await directory(env).prepare('SELECT 1 FROM users WHERE username = ?').bind(username).first()) throw taken();
  return username;
}

const taken = () => new CoreError(409, 'conflict', 'Someone already has that username. Choose another.', { field: 'username' });

/** A batch that failed on the unique username index lost a race for the name. */
const nameRace = (error: unknown) => {
  if (String(error).includes('users.username')) throw taken();
  throw error;
};

const noInvite = () => new CoreError(404, 'not_found', 'This invite link does not work. Ask for a new one.');
const notThisSignUp = () => new CoreError(400, 'bad_request', 'That challenge is not for this sign-up. Start again.');

/** A live invite of `kind` by its code. Unknown, used, revoked and expired codes are one 404. */
async function liveInvite(env: Env, code: unknown, kind: 'join' | 'recover') {
  const row = await directory(env)
    .prepare('SELECT id, owner, created_by, created FROM invites WHERE code_hash = ? AND kind = ? AND used IS NULL AND revoked IS NULL AND expires > ?')
    .bind(await codeHash(code), kind, Date.now())
    .first<{ id: string; owner: string | null; created_by: string; created: number }>();
  if (!row) throw noInvite();
  return row;
}

const unlessUnknown = (error: unknown) => {
  if (error instanceof CoreError && error.status === 404) return null;
  throw error;
};

/**
 * What a code typed to join names: a live join invite, or a live link an owner made to share an app, whose owner then
 * invites the account. Anything else is one 404, whichever it was.
 */
async function liveJoin(env: Env, code: unknown) {
  const invite = await liveInvite(env, code, 'join').catch(unlessUnknown);
  if (invite) return { id: invite.id, invited_by: invite.created_by, share: null };
  const share = await openShare(env, code).catch(unlessUnknown);
  if (!share) throw noInvite();
  return { id: share.id, invited_by: share.owner, share };
}

const accountsFull = () =>
  new CoreError(409, 'conflict', 'This link has made all the accounts it can. If you have an account, sign in and open the link again.');

const signupFull = () => new CoreError(409, 'signup_full', ALL_TAKEN);

/** Why a link can make no account now; null when it can. */
async function noNewAccount(env: Env, share: OpenShare) {
  const can = await newAccounts(env, share.owner);
  return can === 'yes' ? null : can === 'none' ? accountsFull() : signupFull();
}

/** Why a join by a link of an app rolled back, read again. */
async function shareRefusal(env: Env, share: OpenShare, code: unknown, owner: Owner) {
  const refusal = await joinRefusal(env, code, owner);
  if (refusal.status === 404) return noInvite();
  return (await noNewAccount(env, share)) ?? refusal;
}

/** Spends an invite inside a batch; the guard rolls the batch back if another use got there first. */
const spendInvite = (db: Handle<'directory'>, id: string, owner: Owner, now: number) => [
  db.prepare('UPDATE invites SET used = ?, used_by = ? WHERE id = ? AND used IS NULL AND revoked IS NULL AND expires > ?').bind(now, owner, id, now),
  guard(db, 'changes() = 1'),
];

/**
 * Ends an open sign-up's batch: rolls it back unless the door is open and the accounts made without an invite, this
 * one included, are within the spots. D1 runs a batch as one transaction, so joins racing for the last spot leave exactly the number.
 */
const withinDoor = (db: Handle<'directory'>) => guard(db, `(SELECT open FROM signup WHERE id = 1) = 1 AND ${WITHIN_SPOTS}`);

const wrongPair = () => new CoreError(404, 'not_found', 'That username and recovery code do not match.');

const noRecovery = () => new CoreError(409, 'conflict', 'That recovery link was already used, or has ended. Check your passkeys in Settings.');

/** Whose passkey a recovery adds: by `{username, code}`, or by a recovery invite whose wait is over. */
async function recoveryOwner(env: Env, input: { username?: unknown; code?: unknown; invite?: unknown }) {
  if (input.invite !== undefined) {
    const invite = await liveInvite(env, input.invite, 'recover');
    const username = await directory(env)
      .prepare('SELECT username FROM users WHERE id = ? AND removed IS NULL')
      .bind(invite.owner)
      .first<string | null>('username');
    if (username === null || username === undefined) throw noInvite();
    const opens = invite.created + RECOVERY_WAIT_MS;
    if (Date.now() < opens) throw new CoreError(409, 'conflict', 'This link starts to work 24 hours after it was made. Open it again then.', { opens });
    return { owner: invite.owner!, username, invite: invite.id, hash: null };
  }
  const row = await directory(env)
    .prepare('SELECT id, recovery_hash FROM users WHERE username = ? AND removed IS NULL')
    .bind(String(input.username ?? ''))
    .first<{ id: string; recovery_hash: string | null }>();
  const hash = await codeHash(input.code);
  if (!row?.recovery_hash || row.recovery_hash !== hash || !input.code) throw wrongPair();
  return { owner: row.id, username: String(input.username), invite: null, hash };
}

export const isAdmin = async (env: Env, owner: Owner) => !!(await directory(env).prepare('SELECT 1 FROM users WHERE id = ? AND admin = 1').bind(owner).first());

/** The session's account, if it is an admin's; anyone else is told there is nothing here. */
export async function asAdmin(env: Env, session: { owner: Owner } | null | undefined) {
  const admin =
    session &&
    (await directory(env).prepare('SELECT admin FROM users WHERE id = ? AND suspended IS NULL AND removed IS NULL').bind(session.owner).first<number>('admin'));
  if (admin !== 1) throw new CoreError(404, 'not_found', 'Not found');
}

/** Creates the user, settings, passkey and recovery hash and spends the invite, in one batch. Also answers the passkey, for the session. */
export async function joinVerify(env: Env, req: Request, body: Parameters<UsersCore['joinVerify']>[2]): Promise<Enrolled & { passkeyId: string }> {
  if (body.terms !== TERMS_VERSION) throw new CoreError(422, 'invalid', 'Accept the terms to join.', { field: 'terms' });
  // The challenge is spent before the code is read, and an invite's names the invite its options were for. So a verify
  // tries a code only once, with a challenge a limited joinOptions issued for that same code, and with no code it is an
  // open sign-up, which only a challenge from an open joinOptions, past Turnstile, finishes.
  const challenge = await takeChallenge(env, body.challenge_id);
  const m = (body.code === undefined ? /^open:([^:]+):()(.+)$/ : /^join:([^:]+):([^:]+):(.+)$/).exec(challenge.purpose);
  if (!m) throw notThisSignUp();
  const invite = body.code === undefined ? null : await liveJoin(env, body.code);
  // Another live invite's code is refused as an unknown one is, so the answer says nothing about it.
  if (invite && invite.id !== m[2]) throw noInvite();
  const username = await checkUsername(env, body.username);
  if (m[3] !== username) throw notThisSignUp();
  const owner = m[1]!;
  const passkey = await verifiedPasskey(env, req, challenge.challenge, body.response, owner, body.name);
  const recovery_code = recoveryCode();
  const now = Date.now();
  // The user and their settings are written together, so the batch is a crossing, whole.
  const db = crossing(env, 'users.join');
  await db
    .batch([
      db
        .prepare('INSERT INTO users (id, username, created, invited_by, recovery_hash, terms, joined_via) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(
          owner,
          username,
          now,
          invite?.invited_by ?? null,
          await codeHash(recovery_code),
          TERMS_VERSION,
          invite ? (invite.share ? 'share' : 'invite') : 'open',
        ),
      db.prepare('INSERT INTO settings (owner, gates) VALUES (?, ?)').bind(owner, JSON.stringify(DEFAULT_GATES)),
      passkey.insert,
      ...(invite && !invite.share ? [] : [newcomers.start(db, owner, now)]),
      // A link of an app is spent, and the account made its member, in this batch, which counts the account towards what
      // the owner's links may make and towards the spots.
      ...(invite?.share
        ? [
            accountGuard(directory(env), invite.share.owner),
            ...sharing.joinStatements(directory(env), invite.share, owner, await mostIn(env, invite.share.owner), now),
          ]
        : invite
          ? spendInvite(directory(env), invite.id, owner, now)
          : [withinDoor(directory(env))]),
    ])
    .catch(async (error) => {
      if (!String(error).includes('malformed JSON')) return nameRace(error);
      // The guard rolled the batch back: a spent invite, or a door that closed or filled since the options.
      if (invite?.share) throw await shareRefusal(env, invite.share, body.code, owner);
      if (invite || !(await signup.state(env)).open) throw noInvite();
      throw signupFull();
    });
  signedUp(env, owner, typeof body.ref === 'string' && body.ref !== '' ? refSource(body.ref) : '', platformOf(req));
  if (invite?.share) await tellOwner(env, invite.share, owner);
  return { owner: owner, recovery_code, passkeyId: passkey.id };
}

/** Enrols the passkey, replaces the recovery hash and answers the new code. Also answers the passkey, for the session. */
export async function recoverVerify(env: Env, req: Request, body: Parameters<UsersCore['recoverVerify']>[2]): Promise<Enrolled & { passkeyId: string }> {
  const who = await recoveryOwner(env, body);
  const challenge = await takeChallenge(env, body.challenge_id);
  if (challenge.purpose !== `recover:${who.owner}`) throw new CoreError(400, 'bad_request', 'That challenge is not for this recovery. Start again.');
  const passkey = await verifiedPasskey(env, req, challenge.challenge, body.response, who.owner, body.name);
  const recovery_code = recoveryCode();
  const now = Date.now();
  // The code or invite is spent in the same batch, so two recoveries racing with one of them add one passkey.
  const db = directory(env);
  const spend = who.invite
    ? spendInvite(db, who.invite, who.owner, now)
    : [db.prepare('UPDATE users SET recovery_hash = NULL WHERE id = ? AND recovery_hash = ?').bind(who.owner, who.hash), guard(db, 'changes() = 1')];
  await db
    .batch([...spend, passkey.insert, db.prepare('UPDATE users SET recovery_hash = ? WHERE id = ?').bind(await codeHash(recovery_code), who.owner)])
    .catch((error) => {
      if (String(error).includes('malformed JSON')) throw who.invite ? noInvite() : wrongPair();
      throw error;
    });
  await passkeyAdded(env, who.owner);
  return { owner: who.owner, recovery_code, passkeyId: passkey.id };
}

/** The people list's filters. The `+` keeps the index on `joined_via` out of it, whose order would need a sort: see `find`. */
const PEOPLE_SHOWN = {
  all: 'u.removed IS NULL',
  new: 'u.removed IS NULL AND u.created >= (unixepoch() - 7 * 86400) * 1000',
  suspended: 'u.removed IS NULL AND u.suspended IS NOT NULL',
  removed: 'u.removed IS NOT NULL',
  invited: "u.removed IS NULL AND +u.joined_via = 'invite'",
  'no-invite': "u.removed IS NULL AND +u.joined_via = 'open'",
  'shared-app': "u.removed IS NULL AND +u.joined_via = 'share'",
};

/** What the admin's list says of someone once their row is open. */
function aboutPerson(removed: number | null, username: string | null, apps: number, bytes: number): Pick<PersonView, 'about' | 'can_release'> {
  if (removed === null) return { about: `${apps} ${apps === 1 ? 'app' : 'apps'}, ${sizeWords(bytes)} stored`, can_release: false };
  const from = removed + USERNAME_HOLD_MS;
  const held = !!username && from > Date.now();
  const day = new Date(from).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
  return { about: held ? `The username can be released on ${day}.` : '', can_release: !!username && !held };
}

/** The part of a person's line that says how they joined: see `PersonView.how`. */
export const joinedHow = (p: { joined_via: string | null; invited_by_username: string | null }) =>
  p.joined_via === 'open'
    ? 'without an invite'
    : p.invited_by_username
      ? `${p.joined_via === 'share' ? 'by a link from' : 'by invite from'} ${p.invited_by_username}`
      : p.joined_via === 'invite'
        ? 'with an invite'
        : '';

/** The invites list's filters. The overview counts the open ones by the same rule (src/core/glance.ts). */
export const INVITES_SHOWN = {
  open: 'i.used IS NULL AND i.revoked IS NULL AND i.expires > unixepoch() * 1000',
  used: 'i.used IS NOT NULL',
  ended: 'i.used IS NULL AND (i.revoked IS NOT NULL OR i.expires <= unixepoch() * 1000)',
};

export const users: UsersCore = {
  usernameOf: async (env, owner) =>
    (await directory(env).prepare('SELECT username FROM users WHERE id = ?').bind(owner).first<string | null>('username')) ?? '',

  async claimUsername(env, session, username) {
    const name = await checkUsername(env, username);
    const done = await directory(env)
      .prepare('UPDATE users SET username = ? WHERE id = ? AND username IS NULL AND removed IS NULL')
      .bind(name, session.owner)
      .run()
      .catch(nameRace);
    if (!done?.meta.changes) throw new CoreError(409, 'conflict', 'Your account already has a username, and it never changes.');
  },

  async joinOptions(env, _req, input) {
    if (input.code !== undefined) {
      const invite = await liveJoin(env, input.code);
      const refusal = invite.share && (await noNewAccount(env, invite.share));
      if (refusal) throw refusal;
      const username = await checkUsername(env, input.username);
      const owner = crypto.randomUUID();
      // The owner and the name ride in the purpose, so the passkey's user handle, its name and the users row agree; the
      // invite does, so the challenge finishes a join with this invite's code and no other.
      return registrationOptions(env, owner, username, `join:${owner}:${invite.id}:${username}`, 'here');
    }
    // An open sign-up. A closed door looks like an unknown invite, so it tells a stranger nothing.
    const door = await signup.state(env);
    if (!door.open || !door.turnstile) throw noInvite();
    const username = await checkUsername(env, input.username);
    if (!(await verifyTurnstile(env, input.turnstile, input.ip))) throw new CoreError(403, 'turnstile', CHECK_FAILED);
    if (door.taken >= door.spots) throw signupFull();
    const owner = crypto.randomUUID();
    return registrationOptions(env, owner, username, `open:${owner}:${username}`, 'here');
  },

  joinVerify,

  async recoverOptions(env, _req, input) {
    const who = await recoveryOwner(env, input);
    return registrationOptions(env, who.owner, who.username, `recover:${who.owner}`, 'here');
  },

  recoverVerify,

  invites: {
    async create(env, admin, input, assertion) {
      await asAdmin(env, admin);
      if (input?.kind !== 'join' && input?.kind !== 'recover')
        throw new CoreError(422, 'invalid', 'An invite is to join or to recover an account.', { field: 'kind' });
      const note = typeof input.note === 'string' ? input.note.trim() : '';
      if (note.length > NOTE_MAX) throw new CoreError(422, 'invalid', `Keep the note to ${NOTE_MAX} characters.`, { field: 'note' });
      const now = Date.now();
      const expires = input.expires ?? now + INVITE_TTL_MS;
      if (!Number.isFinite(expires) || expires <= now) throw new CoreError(422, 'invalid', 'Choose an expiry in the future.', { field: 'expires' });
      let owner: string | null = null;
      if (input.kind === 'recover') {
        owner =
          (await directory(env)
            .prepare('SELECT id FROM users WHERE id = ? AND removed IS NULL AND username IS NOT NULL')
            .bind(String(input.owner ?? ''))
            .first<string>('id')) ?? null;
        if (!owner) throw new CoreError(422, 'invalid', 'Choose whose account the invite recovers.', { field: 'owner' });
        if (expires <= now + RECOVERY_WAIT_MS)
          throw new CoreError(422, 'invalid', 'A recovery link starts to work after 24 hours. Choose a later expiry.', { field: 'expires' });
      }
      await freshTouch(env, admin.owner, assertion);
      const code = inviteCode();
      await directory(env)
        .prepare('INSERT INTO invites (id, code_hash, kind, owner, created_by, note, created, expires) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(crypto.randomUUID(), await codeHash(code), input.kind, owner, admin.owner, note, now, expires)
        .run();
      if (owner) await recoveryLinkMade(env, owner);
      const origin = originOf(superHost(env));
      return input.kind === 'join'
        ? { code, url: `${origin}/join/${code}`, says: 'Send this link. It works once and is not shown again.' }
        : {
            code,
            url: `${origin}/recover?invite=${code}`,
            says: 'Send them this link. It adds a passkey to their account, works once and is not shown again. It starts to work in 24 hours. Until it is used they can refuse it, in any browser where they are signed in.',
          };
    },

    async find(env, admin, find) {
      await asAdmin(env, admin);
      const { q, where, after } = asked(find, INVITES_SHOWN);
      const { results } = await directory(env)
        .prepare(
          `SELECT i.rowid AS at, i.id, i.kind, i.note, i.created, i.expires, i.used, i.revoked,
             CASE WHEN i.used IS NOT NULL THEN 'Used by ' || COALESCE(u.username, 'someone') WHEN i.revoked IS NOT NULL THEN 'Revoked' WHEN i.expires <= unixepoch() * 1000 THEN 'Expired' ELSE 'Open' END AS state
           FROM invites i LEFT JOIN users u ON u.id = i.used_by
           WHERE i.kind <> 'share' AND i.rowid < ?1 AND (${where}) AND (instr(lower(i.note), ?2) > 0 OR instr(COALESCE(u.username, ''), ?2) > 0)
           ORDER BY i.rowid DESC LIMIT ?3`,
        )
        .bind(after ?? Number.MAX_SAFE_INTEGER, q, PAGE + 1)
        .all<InviteView & { at: number }>();
      return page(results);
    },

    async revoke(env, admin, id) {
      await asAdmin(env, admin);
      const db = directory(env);
      // An owner's share links are theirs: the admin neither sees nor cancels them.
      const done = await db
        .prepare("UPDATE invites SET revoked = ? WHERE id = ? AND kind <> 'share' AND revoked IS NULL AND used IS NULL")
        .bind(Date.now(), id)
        .run();
      if (!done.meta.changes && !(await db.prepare("SELECT 1 FROM invites WHERE id = ? AND kind <> 'share'").bind(id).first()))
        throw new CoreError(404, 'not_found', 'No such invite');
    },
  },

  recovery: {
    async pending(env, session) {
      const made = await directory(env)
        .prepare("SELECT MIN(created) AS made FROM invites WHERE kind = 'recover' AND owner = ? AND used IS NULL AND revoked IS NULL AND expires > ?")
        .bind(session.owner, Date.now())
        .first<number | null>('made');
      return typeof made === 'number' ? { opens: made + RECOVERY_WAIT_MS } : null;
    },

    async refuse(env, session, assertion) {
      if (!(await users.recovery.pending(env, session))) throw noRecovery();
      await freshTouch(env, session.owner, assertion);
      const now = Date.now();
      // A recovery spends its link by the same conditions, so of the two only one finds it live.
      const done = await directory(env)
        .prepare("UPDATE invites SET revoked = ?1 WHERE kind = 'recover' AND owner = ?2 AND used IS NULL AND revoked IS NULL AND expires > ?1")
        .bind(now, session.owner)
        .run();
      if (!done.meta.changes) throw noRecovery();
    },
  },

  users: {
    async find(env, admin, find) {
      await asAdmin(env, admin);
      const { q, where, after } = asked(find, PEOPLE_SHOWN);
      // The admin's list counts each person's apps and files beside their user row: a crossing. In the order of the rows,
      // with no sort, so only the people on the page have theirs counted: a sort would count everyone's first.
      const { results } = await crossing(env, 'users.list')
        .prepare(
          `SELECT u.rowid AS at, u.id, u.username, u.admin, u.suspended, u.created, u.removed, u.joined_via, i.username AS invited_by_username,
           (SELECT COUNT(*) FROM apps a WHERE a.owner = u.id AND a.deleted IS NULL) AS apps,
           (SELECT COALESCE(SUM(size), 0) FROM (SELECT DISTINCT f.blob, f.size FROM app_files f JOIN apps a ON a.id = f.app_id WHERE a.owner = u.id)) AS storage_bytes,
           p.plan AS plan_key, p.until AS plan_until, p.source AS plan_source, p.note AS plan_note, p.subscription AS plan_subscription
         FROM users u LEFT JOIN users i ON i.id = u.invited_by LEFT JOIN plans p ON p.owner = u.id
         WHERE u.rowid < ? AND (${where}) AND instr(COALESCE(u.username, ''), ?) > 0 ORDER BY u.rowid DESC LIMIT ?`,
        )
        .bind(after ?? Number.MAX_SAFE_INTEGER, q, PAGE + 1)
        .all<
          Omit<PersonView, 'admin' | 'suspended' | 'username' | 'plan' | 'how' | 'about' | 'can_release'> & {
            at: number;
            joined_via: string | null;
            invited_by_username: string | null;
            apps: number;
            storage_bytes: number;
            admin: number;
            suspended: number | null;
            username: string | null;
            plan_key: PlanKey | null;
            plan_until: number | null;
            plan_source: 'stripe' | 'grant' | null;
            plan_note: string | null;
            plan_subscription: string | null;
          }
        >();
      const { items, cursor } = page(results);
      return {
        items: items.map(({ plan_key, plan_until, plan_source, plan_note, plan_subscription, joined_via, invited_by_username, apps, storage_bytes, ...r }) => ({
          ...r,
          how: joinedHow({ joined_via, invited_by_username }),
          username: r.username ?? '',
          admin: r.admin === 1,
          suspended: r.suspended !== null,
          ...aboutPerson(r.removed, r.username, apps, storage_bytes),
          ...(billingOn(env) && {
            plan: heldPlan(plan_key && { plan: plan_key, until: plan_until!, source: plan_source!, note: plan_note ?? '', subscription: plan_subscription }),
          }),
        })),
        cursor,
      };
    },

    async suspend(env, admin, owner, on) {
      await asAdmin(env, admin);
      if (owner === admin.owner) throw new CoreError(409, 'conflict', 'You cannot suspend your own account.');
      const now = Date.now();
      const db = crossing(env, 'users.suspend');
      const [done] = await db.batch([
        on
          ? db.prepare('UPDATE users SET suspended = COALESCE(suspended, ?) WHERE id = ?').bind(now, owner)
          : db.prepare('UPDATE users SET suspended = NULL WHERE id = ?').bind(owner),
        // Their agents could not come while suspended, so their routines are counted from now (src/core/behind.ts).
        on
          ? db.prepare('UPDATE app_tokens SET revoked = ?1 WHERE (owner = ?2 OR member = ?2) AND revoked IS NULL').bind(now, owner)
          : db.prepare('UPDATE routines SET since = ? WHERE owner = ?').bind(now, owner),
        // Every device of their apps, and theirs in apps they joined, is signed out, so it hears nothing after the suspension is lifted either.
        ...(on ? [dropUnsigned(db, '((owner = ?1 AND app_id IS NOT NULL) OR member = ?1)', owner)] : []),
        // Nor are its try pages back then, or its leave to ask for one: an admin gives both again. Lifting ends them too, for a
        // suspension by a version from before they were here.
        ...endRole(db, owner, now),
      ]);
      if (!done!.meta.changes) throw new CoreError(404, 'not_found', 'No such person');
      // A repo checks its tokens itself, so theirs are ended there too.
      if (on) await auth.endGitTokens(env, owner);
    },

    async releaseUsername(env, admin, owner) {
      await asAdmin(env, admin);
      const db = directory(env);
      const done = await db
        .prepare('UPDATE users SET username = NULL WHERE id = ? AND removed <= ?')
        .bind(owner, Date.now() - USERNAME_HOLD_MS)
        .run();
      if (done.meta.changes) return;
      const person = await db.prepare('SELECT removed FROM users WHERE id = ?').bind(owner).first<{ removed: number | null }>();
      if (!person) throw new CoreError(404, 'not_found', 'No such person');
      if (person.removed === null) throw new CoreError(409, 'conflict', 'Only a removed account can give up its username.');
      throw new CoreError(409, 'conflict', 'This username can be released 90 days after its account was removed.');
    },
  },

  passkeys: {
    remove: async (env, session, id) => dropPasskey(env, session.owner, id),
  },

  sessions: {
    async endAll(env, session, req, { apps }) {
      const db = directory(env);
      // A one-time code is spent just before its sign-in is written (src/core/grantcodes.ts), so an app that was opening
      // in those milliseconds may stay signed in; ending everything again ends it.
      await db.batch([
        db.prepare('DELETE FROM sessions WHERE owner = ? AND token_hash IS NOT ?').bind(session.owner, await sessionHash(env, req)),
        ...(apps
          ? [
              db.prepare('DELETE FROM grant_codes WHERE (owner = ?1 AND member IS NULL) OR member = ?1').bind(session.owner),
              // A repo token's row is left to `endGitTokens`, which ends it at the repo.
              db
                .prepare("UPDATE app_tokens SET revoked = ?1 WHERE ((owner = ?2 AND member IS NULL) OR member = ?2) AND type <> 'git' AND revoked IS NULL")
                .bind(Date.now(), session.owner),
            ]
          : []),
        dropUnsigned(db, apps ? '((owner = ?1 AND member IS NULL) OR member = ?1)' : 'owner = ?1 AND app_id IS NULL', session.owner),
      ]);
      await auth.endGitTokens(env, session.owner, session.owner); // those the owner made, in whichever session
    },
  },
};
