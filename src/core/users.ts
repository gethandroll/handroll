import { CoreError, INVITE_TTL_MS, TERMS_VERSION, type Enrolled, type InviteView, type Owner, type PersonView, type UsersCore } from '../contract';
import { RESERVED_USERNAMES, superHost } from '../host';
import { DEFAULT_GATES, dropPasskey, originOf, passkeyAdded, registrationOptions, sessionHash, sha256Hex, takeChallenge, verifiedPasskey } from './auth';
import { guard } from './apps';
import { platformOf, refSource, signedUp } from './counters';
import { crossing, directory, type Handle } from './db';
import { OPEN_TODAY, signup, utcDayStart } from './signup';
import { verifyTurnstile } from './turnstile';

// Accounts: usernames, invites, join, recovery, and the admin's reads. The admin's reads are the only SQL in Handroll
// that reads across owners; each names its columns, and none returns a record's data, a file or a key.

const NOTE_MAX = 200;
/** How long a removed account's username stays taken before the admin can release it. */
const USERNAME_HOLD_MS = 90 * 24 * 60 * 60 * 1000;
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
  if (RESERVED_USERNAMES.has(username)) throw badName('That username is reserved. Choose another.');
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
    .prepare('SELECT id, owner, created_by FROM invites WHERE code_hash = ? AND kind = ? AND used IS NULL AND revoked IS NULL AND expires > ?')
    .bind(await codeHash(code), kind, Date.now())
    .first<{ id: string; owner: string | null; created_by: string }>();
  if (!row) throw noInvite();
  return row;
}

/** Spends an invite inside a batch; the guard rolls the batch back if another use got there first. */
const spendInvite = (db: Handle<'directory'>, id: string, owner: Owner, now: number) => [
  db.prepare('UPDATE invites SET used = ?, used_by = ? WHERE id = ? AND used IS NULL AND revoked IS NULL AND expires > ?').bind(now, owner, id, now),
  guard(db, 'changes() = 1'),
];

const signupFull = () =>
  new CoreError(409, 'signup_full', 'Handroll has taken all the sign-ups it takes today. Try again tomorrow, or ask someone here for an invite.');

/**
 * Ends an open sign-up's batch: rolls it back unless the door is open and the day's open sign-ups, this one included,
 * are within the cap. D1 runs a batch as one transaction, so joins racing at the cap leave exactly the cap.
 */
const withinDoor = (db: Handle<'directory'>, now: number) =>
  guard(db, `(SELECT open FROM signup WHERE id = 1) = 1 AND ${OPEN_TODAY} <= (SELECT daily_cap FROM signup WHERE id = 1)`, utcDayStart(now));

const wrongPair = () => new CoreError(404, 'not_found', 'That username and recovery code do not match.');

/** Whose passkey a recovery adds: by `{username, code}`, or by a recovery invite. */
async function recoveryOwner(env: Env, input: { username?: unknown; code?: unknown; invite?: unknown }) {
  if (input.invite !== undefined) {
    const invite = await liveInvite(env, input.invite, 'recover');
    const username = await directory(env)
      .prepare('SELECT username FROM users WHERE id = ? AND removed IS NULL')
      .bind(invite.owner)
      .first<string | null>('username');
    if (username === null || username === undefined) throw noInvite();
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
  const invite = body.code === undefined ? null : await liveInvite(env, body.code, 'join');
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
        .bind(owner, username, now, invite?.created_by ?? null, await codeHash(recovery_code), TERMS_VERSION, invite ? 'invite' : 'open'),
      db.prepare('INSERT INTO settings (owner, gates) VALUES (?, ?)').bind(owner, JSON.stringify(DEFAULT_GATES)),
      passkey.insert,
      ...(invite ? spendInvite(directory(env), invite.id, owner, now) : [withinDoor(directory(env), now)]),
    ])
    .catch(async (error) => {
      if (!String(error).includes('malformed JSON')) return nameRace(error);
      // The guard rolled the batch back: a spent invite, or a door that closed or filled since the options.
      if (invite || !(await signup.state(env)).open) throw noInvite();
      throw signupFull();
    });
  signedUp(env, owner, typeof body.ref === 'string' && body.ref !== '' ? refSource(body.ref) : '', platformOf(req));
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
      const invite = await liveInvite(env, input.code, 'join');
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
    if (!(await verifyTurnstile(env, input.turnstile, input.ip)))
      throw new CoreError(403, 'turnstile', 'Handroll could not check your browser. Reload the page and try again.');
    if (door.joined_today >= door.daily_cap) throw signupFull();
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
    async create(env, admin, input) {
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
      }
      const code = inviteCode();
      await directory(env)
        .prepare('INSERT INTO invites (id, code_hash, kind, owner, created_by, note, created, expires) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(crypto.randomUUID(), await codeHash(code), input.kind, owner, admin.owner, note, now, expires)
        .run();
      const origin = originOf(superHost(env));
      return { code, url: input.kind === 'join' ? `${origin}/join/${code}` : `${origin}/recover?invite=${code}` };
    },

    async list(env, admin) {
      await asAdmin(env, admin);
      const { results } = await directory(env)
        .prepare(
          'SELECT i.id, i.kind, i.note, i.created, i.expires, i.used, u.username AS used_by_username, i.revoked FROM invites i LEFT JOIN users u ON u.id = i.used_by ORDER BY i.created DESC',
        )
        .all<InviteView>();
      return results;
    },

    async revoke(env, admin, id) {
      await asAdmin(env, admin);
      const db = directory(env);
      const done = await db.prepare('UPDATE invites SET revoked = ? WHERE id = ? AND revoked IS NULL AND used IS NULL').bind(Date.now(), id).run();
      if (!done.meta.changes && !(await db.prepare('SELECT 1 FROM invites WHERE id = ?').bind(id).first()))
        throw new CoreError(404, 'not_found', 'No such invite');
    },
  },

  users: {
    async list(env, admin) {
      await asAdmin(env, admin);
      // The admin's list counts each person's apps and files beside their user row: a crossing.
      const { results } = await crossing(env, 'users.list')
        .prepare(
          `SELECT u.id, u.username, u.admin, u.suspended, u.created, u.removed, u.joined_via, i.username AS invited_by_username,
           (SELECT COUNT(*) FROM apps a WHERE a.owner = u.id AND a.deleted IS NULL) AS apps,
           (SELECT COALESCE(SUM(size), 0) FROM (SELECT DISTINCT f.blob, f.size FROM app_files f JOIN apps a ON a.id = f.app_id WHERE a.owner = u.id)) AS storage_bytes
         FROM users u LEFT JOIN users i ON i.id = u.invited_by ORDER BY u.created`,
        )
        .all<Omit<PersonView, 'admin' | 'suspended' | 'username'> & { admin: number; suspended: number | null; username: string | null }>();
      return results.map((r) => ({ ...r, username: r.username ?? '', admin: r.admin === 1, suspended: r.suspended !== null }));
    },

    async suspend(env, admin, owner, on) {
      await asAdmin(env, admin);
      if (owner === admin.owner) throw new CoreError(409, 'conflict', 'You cannot suspend your own account.');
      const now = Date.now();
      const db = directory(env);
      const [done] = await db.batch([
        on
          ? db.prepare('UPDATE users SET suspended = COALESCE(suspended, ?) WHERE id = ?').bind(now, owner)
          : db.prepare('UPDATE users SET suspended = NULL WHERE id = ?').bind(owner),
        ...(on ? [db.prepare('UPDATE app_tokens SET revoked = ? WHERE owner = ? AND revoked IS NULL').bind(now, owner)] : []),
      ]);
      if (!done!.meta.changes) throw new CoreError(404, 'not_found', 'No such person');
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
    async endAll(env, session, req) {
      await directory(env)
        .prepare('DELETE FROM sessions WHERE owner = ? AND token_hash IS NOT ?')
        .bind(session.owner, await sessionHash(req))
        .run();
    },
  },
};
