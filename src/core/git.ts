// App versions as git commits in Cloudflare Artifacts: one repo per app, named app-<app id>, in the
// namespace of the env's REPOS binding. This is the only module that touches env.REPOS or a git library.
//
// The Worker never clones and never fetches. A commit is built in memory (isomorphic-git on a memfs volume) and sent
// as one pack of the objects the repo lacks to the repo's git-receive-pack; reads go through the binding, one object
// at a time. `app_files.git` says which files the repo already holds.
import * as Cause from 'effect/Cause';
import * as Clock from 'effect/Clock';
import * as Data from 'effect/Data';
import * as Effect from 'effect/Effect';
import * as Fiber from 'effect/Fiber';
import * as Stream from 'effect/Stream';
import git from 'isomorphic-git';
import { Volume, createFsFromVolume } from 'memfs';
import { CoreError, LIMITS, type ReposCore } from '../contract';
import { waitUntil } from 'cloudflare:workers';
import { blobs } from './blobs';
import { Thrown, call, messageOf, run } from './effect';

/**
 * Is Artifacts on? The one reader of the var ARTIFACTS: "on" for local runs and tests, "off" in a deployed
 * Handroll until its owner turns it on. Off also when the binding is missing, so a config without it can never half-work.
 */
export const artifactsOn = (env: Env) => env.ARTIFACTS === 'on' && !!env.REPOS;

/** What every git-only call answers while Artifacts is off. Read by an agent and by the owner. */
export const gitOff = () =>
  new CoreError(
    409,
    'conflict',
    'This Handroll does not keep app versions in git, so there is nothing to clone, push to or copy from. Upload files with write_app_files; versions, publishing and going back to an earlier version work without git.',
    { feature: 'git' },
  );

/** The repo of an app: a name Artifacts accepts, and one nobody else can pick. */
export const repoName = (appId: string) => `app-${appId}`;

const DIR = '/r';
const BRANCH = 'main'; // the name the binding resolves (see `service.head`)
const REF = `refs/heads/${BRANCH}`; // the name a push updates
const PUSH_TOKEN_SECONDS = 60; // the shortest life Artifacts gives a token
const TREE_READS = 8; // folders of one commit read at a time

type FileRow = { path: string; blob: string; size: number; git: string | null };
type Head = { hash: string; treeHash: string } | null;
type Fs = ReturnType<typeof createFsFromVolume>;
type TreeEntry = Parameters<NonNullable<Parameters<ReposCore['tree']>[3]>>[0];

const codeOf = (error: unknown) => (error as { code?: unknown } | null)?.code;
const why = (error: unknown) => messageOf(error).slice(0, 500);
const pktLine = (line: string) => (line.length + 4).toString(16).padStart(4, '0') + line;

/** A push the repo refused. `stale`: `main` moved since its head was read. `missing`: the commit reaches an object the repo lacks. */
export type Refusal = { kind: 'stale' | 'missing' | 'other'; text: string };

// How a try at a commit fails, besides a call that threw (`Thrown`). Each message is what `app_repos.error` says.
class Refused extends Data.TaggedError('Refused')<{ message: string; refusal: Refusal }> {}
class Changed extends Data.TaggedError('Changed')<{ message: string }> {}
class Broken extends Data.TaggedError('Broken')<{ message: string }> {}
class TimedOut extends Data.TaggedError('TimedOut')<{ message: string }> {}
const refused = (refusal: Refusal) => new Refused({ refusal, message: `The app's repo refused the commit: ${refusal.text}` });

/**
 * The calls whose answers Handroll depends on, each written to what the real service answers. The local simulator is
 * more forgiving in ways that can hide a broken head read, so everything else in this module goes
 * through these, and each is held to answers recorded from Artifacts itself (measured on Nov 29, 2026):
 * - `log` resolves a short branch name ("main"), a commit id, or nothing at all. For "refs/heads/main" and for
 *   "HEAD" the service answers an empty list, as it does for a ref that does not exist; the simulator resolves both.
 * - A push whose old head is stale is refused with "stale ref"; the simulator's git says "failed to update ref".
 * - A push whose commit reaches an object the repo lacks is refused with "missing object"; the simulator takes it.
 * - `readBlob` resolves with the whole file (a 31 MiB one in 0.7 s) and a tree entry carries no size, so a file's
 *   size is known only once it is in memory.
 */
export const service = {
  /** `main`'s head, or null for a repo with no commit. Read right after a push, it is that push (measured: no lag). */
  async head(repo: Pick<ArtifactsRepo, 'log'>): Promise<Head> {
    const [commit] = await repo.log({ ref: BRANCH, limit: 1 });
    return commit ? { hash: commit.hash, treeHash: commit.treeHash } : null;
  },

  /** What a receive-pack answer says of the push to `main`: null when it was taken. The answer is pkt-lines: "unpack ok", then "ok <ref>" or "ng <ref> <why>". */
  refusal(ok: boolean, status: number, answer: string): Refusal | null {
    if (ok && answer.includes(`ok ${REF}`)) return null;
    const text = /ng \S+ ([^\n]*)/.exec(answer)?.[1] ?? /unpack ([^\n]*)/.exec(answer)?.[1] ?? `HTTP ${status}`;
    return { kind: /stale ref|failed to update ref/.test(text) ? 'stale' : /missing/.test(text) ? 'missing' : 'other', text };
  },

  /** One receive-pack request: move `main` from `old` to `commit`, with the pack that holds what the repo lacks. A compare-and-set on `old`. */
  async push(remote: string, token: string, old: string | null, commit: string, pack: Uint8Array, signal: AbortSignal): Promise<Refusal | null> {
    const command = pktLine(`${old ?? '0'.repeat(40)} ${commit} ${REF}\0 report-status agent=handroll\n`) + '0000';
    const res = await fetch(`${remote}/git-receive-pack`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/x-git-receive-pack-request', accept: 'application/x-git-receive-pack-result' },
      body: new Blob([command, pack as Uint8Array<ArrayBuffer>]),
      signal,
    });
    return service.refusal(res.ok, res.status, new TextDecoder().decode(await res.arrayBuffer()));
  },

  /** One blob: its size, and its bytes unless it is larger than `max`. Null when the repo has none by that id. */
  async blob(repo: Pick<ArtifactsRepo, 'readBlob'>, id: string, max: number) {
    const blob = await repo.readBlob(id);
    return blob && { size: blob.size, bytes: blob.size > max ? null : new Uint8Array(await blob.arrayBuffer()) };
  },

  /**
   * Every file under a root tree, flat. One level of folders per round, `TREE_READS` folders at a time, and a tree
   * object that sits at several paths is read once. `seen` hears of every entry as it is listed, in order, and ends
   * the walk by throwing: the reads still in flight are dropped.
   */
  files(repo: Pick<ArtifactsRepo, 'readTree'>, root: string, seen?: (entry: TreeEntry) => void) {
    return run(walk(repo, root, seen));
  },
};

type Folder = { hash: string; prefix: string };

const walk = (repo: Pick<ArtifactsRepo, 'readTree'>, root: string, seen?: (entry: TreeEntry) => void) =>
  Effect.gen(function* () {
    const files: Awaited<ReturnType<ReposCore['tree']>> = [];
    const read = new Map<string, ReturnType<ArtifactsRepo['readTree']>>();
    const list = (dir: Folder) =>
      call(() => read.get(dir.hash) ?? read.set(dir.hash, repo.readTree(dir.hash)).get(dir.hash)!).pipe(Effect.map((entries) => ({ dir, entries })));
    for (let level: Folder[] = [{ hash: root, prefix: '' }]; level.length;) {
      const next: Folder[] = [];
      // Read up to TREE_READS folders at once, and hear of them in the order they were listed.
      yield* Stream.fromIterable(level).pipe(
        Stream.mapEffect(list, { concurrency: TREE_READS }),
        Stream.runForEach(({ dir, entries }) =>
          Effect.try({
            try: () => {
              if (!entries) throw new Error(`The app's repo is missing the folder "${dir.prefix}" of the commit`);
              for (const entry of entries) {
                const path = dir.prefix + entry.name;
                seen?.({ path, type: entry.type });
                if (entry.type === 'tree') next.push({ hash: entry.hash, prefix: `${path}/` });
                else files.push({ path, git: entry.hash, type: entry.type });
              }
            },
            catch: (cause) => new Thrown({ cause }),
          }),
        ),
      );
      level = next;
    }
    return files.sort((a, b) => (a.path < b.path ? -1 : 1));
  });

/** Deletes the repo by name. One that does not exist counts as deleted. */
async function destroy(env: Env, appId: string) {
  try {
    await env.REPOS.delete(repoName(appId));
  } catch (error) {
    if (codeOf(error) !== 'NOT_FOUND') throw error;
  }
}

/**
 * The app's repo, or null when it has none. With `make`, a missing repo is made; `made` says it was, so it has no commit yet.
 * A repo made for an app whose row is gone, because its account was removed while this call was under way, is deleted
 * again at once and the call fails: removing an account deletes repos before and after its rows, and this covers a
 * repo made after both.
 */
async function open(env: Env, appId: string, make: boolean): Promise<{ repo: ArtifactsRepo; made: boolean } | null> {
  const name = repoName(appId);
  try {
    return { repo: await env.REPOS.get(name), made: false };
  } catch (error) {
    if (codeOf(error) !== 'NOT_FOUND') throw error;
    if (!make) return null;
  }
  await env.REPOS.create(name, { setDefaultBranch: BRANCH });
  if (!(await env.DB.prepare('SELECT 1 FROM apps WHERE id = ?').bind(appId).first())) {
    await destroy(env, appId);
    throw new CoreError(404, 'not_found', 'The app was removed, so its repo was not kept');
  }
  return { repo: await env.REPOS.get(name), made: true };
}

// The app's `app_repos` row: there once the repo is, or once making it was tried. `error` and `failed` are why and when
// the last try at a commit failed; `attempts` counts the tries since the last success and `retry_at` is when the cron
// tick tries next, null when there is nothing to try.

/** The row of a repo that was made outside a commit (a token for an app with no version, a fork). */
const rowFor = (env: Env, appId: string) =>
  env.DB.prepare('INSERT INTO app_repos (app_id, owner, name, created) SELECT id, owner, ?2, ?3 FROM apps WHERE id = ?1 ON CONFLICT (app_id) DO NOTHING')
    .bind(appId, repoName(appId), Date.now())
    .run();

/**
 * Before a try at a commit: one more attempt on the row, and the tick's next try booked as if this one will fail,
 * `LIMITS.repair_first_ms` doubled with every attempt since the last success, up to `LIMITS.repair_max_ms`. So a try
 * that dies without a word (the Worker is stopped mid-push) is still tried again, and a repo that keeps failing is
 * tried less and less often.
 */
const book = (env: Env, appId: string, now: number) =>
  env.DB.prepare(
    `INSERT INTO app_repos (app_id, owner, name, created, attempts, retry_at) SELECT id, owner, ?2, ?3, 1, ?3 + ?4 FROM apps WHERE id = ?1
     ON CONFLICT (app_id) DO UPDATE SET attempts = attempts + 1, retry_at = ?3 + MIN(?5, ?4 * (1 << MIN(attempts, 20)))`,
  ).bind(appId, repoName(appId), now, LIMITS.repair_first_ms, LIMITS.repair_max_ms);

/** After a commit: nothing failed, nothing to try again. */
const settled = (env: Env, appId: string) =>
  env.DB.prepare('UPDATE app_repos SET error = NULL, failed = NULL, attempts = 0, retry_at = NULL WHERE app_id = ?').bind(appId);

/** A try at a commit failed. Not written once the version has its commit: a try that was cut off late must not mark a repo that another try has since caught up. */
const failed = (env: Env, appId: string, version: number, error: unknown, now: number) =>
  env.DB.prepare(
    'UPDATE app_repos SET error = ?2, failed = ?3 WHERE app_id = ?1 AND (SELECT "commit" FROM app_versions WHERE app_id = ?1 AND version = ?4) IS NULL',
  )
    .bind(appId, why(error), now, version)
    .run();

const filesOf = async (env: Env, appId: string, version: number) =>
  (await env.DB.prepare('SELECT path, blob, size, git FROM app_files WHERE app_id = ? AND version = ? ORDER BY path').bind(appId, version).all<FileRow>())
    .results;

/** Writes the trees of a flat file list (path → git blob id) and returns the root's id. Every tree written is added to `oids`. */
async function writeTrees(fs: Fs, files: Map<string, string>, oids: string[]) {
  type Dir = Map<string, string | Dir>;
  const root: Dir = new Map();
  for (const [path, oid] of files) {
    const parts = path.split('/');
    let dir = root;
    for (const part of parts.slice(0, -1)) {
      let next = dir.get(part);
      if (!(next instanceof Map)) dir.set(part, (next = new Map()));
      dir = next;
    }
    dir.set(parts.at(-1)!, oid);
  }
  const write = async (dir: Dir): Promise<string> => {
    const tree = [];
    for (const [name, entry] of dir) {
      tree.push(
        typeof entry === 'string'
          ? { mode: '100644', path: name, oid: entry, type: 'blob' as const }
          : { mode: '040000', path: name, oid: await write(entry), type: 'tree' as const },
      );
    }
    const oid = await git.writeTree({ fs, dir: DIR, tree });
    oids.push(oid);
    return oid;
  };
  return write(root);
}

/**
 * Commits one version's files on top of `main` and returns the sha. Files the repo lacks go up in pushes of at most
 * `LIMITS.commit_bytes` (one file is always one push); each push is a commit, the last one's tree is the whole
 * manifest, and each file's git id is stored as soon as its push is in, so a run that is cut short is not repeated.
 */
const commitFiles = (env: Env, repo: ArtifactsRepo, made: boolean, appId: string, version: number, rows: FileRow[], message: string, author: string) =>
  Effect.gen(function* () {
    let head: Head = made ? null : yield* call(() => service.head(repo));
    let access: { remote: string; token: string } | undefined;
    const have = new Map(rows.flatMap((f) => (f.git ? [[f.path, f.git]] : [])));
    const pending = rows.filter((f) => !f.git);
    const parts: FileRow[][] = [];
    let room = 0;
    for (const file of pending) {
      if (!parts.length || file.size > room) {
        parts.push([]);
        room = LIMITS.commit_bytes;
      }
      parts.at(-1)!.push(file);
      room -= file.size;
    }
    if (!parts.length) parts.push([]);

    for (const [i, part] of parts.entries()) {
      const fs = createFsFromVolume(new Volume());
      yield* call(() => git.init({ fs, dir: DIR, defaultBranch: BRANCH }));
      const oids: string[] = [];
      const written: { path: string; blob: string; git: string }[] = [];
      for (const file of part) {
        const body = yield* call(() => blobs.get(env, file.blob));
        if (!body) return yield* new Broken({ message: `The bytes of ${file.path} are missing from storage` });
        const oid = yield* call(async () => git.writeBlob({ fs, dir: DIR, blob: new Uint8Array(await new Response(body).arrayBuffer()) }));
        oids.push(oid);
        have.set(file.path, oid);
        written.push({ path: file.path, blob: file.blob, git: oid });
      }
      const tree = yield* call(() => writeTrees(fs, have, oids));
      const text = parts.length > 1 && i < parts.length - 1 ? `${message} (part ${i + 1} of ${parts.length})` : message;
      let tries = 0;
      // Until the head holds exactly these files. It already may: nothing changed, or another try at this commit got there first.
      const pushed = Effect.gen(function* () {
        // A retry follows a stale push: someone pushed since the head was read, so commit on top of what is there now.
        if (tries++) head = yield* call(() => service.head(repo));
        if (head?.treeHash === tree) return;
        const stamp = { name: author, email: 'versions@handroll.invalid', timestamp: Math.floor((yield* Clock.currentTimeMillis) / 1000), timezoneOffset: 0 };
        const commit = yield* call(() =>
          git.writeCommit({ fs, dir: DIR, commit: { message: text, tree, parent: head ? [head.hash] : [], author: stamp, committer: stamp } }),
        );
        const { packfile } = yield* call(() => git.packObjects({ fs, dir: DIR, oids: [...new Set([...oids, commit])], write: false }));
        access ??= yield* call(async () => ({ remote: (await repo.info()).remote, token: (await repo.createToken('write', PUSH_TOKEN_SECONDS)).plaintext }));
        const refusal = yield* call((signal) => service.push(access!.remote, access!.token, head?.hash ?? null, commit, packfile!, signal));
        if (refusal) return yield* refused(refusal);
        head = { hash: commit, treeHash: tree };
      }).pipe(
        Effect.retry({ times: 1, while: (error) => error._tag === 'Refused' && error.refusal.kind === 'stale' }),
        // A file this version was thought to share with the repo is not there: the next try sends every file.
        Effect.tapError((error) =>
          error._tag === 'Refused' && error.refusal.kind === 'missing'
            ? call(() => env.DB.prepare('UPDATE app_files SET git = NULL WHERE app_id = ? AND version = ?').bind(appId, version).run())
            : Effect.void,
        ),
      );
      const store = written.length
        ? call(() =>
            env.DB.prepare(
              `UPDATE app_files SET git = j.value ->> 'git' FROM json_each(?3) j
               WHERE app_id = ?1 AND version = ?2 AND app_files.path = j.value ->> 'path' AND blob = j.value ->> 'blob'`,
            )
              .bind(appId, version, JSON.stringify(written))
              .run(),
          )
        : Effect.void;
      // A time limit can cut the push off (its fetch is aborted), but once the push is in, its files' ids are stored
      // whatever happens next: a try cut off here loses nothing.
      yield* Effect.uninterruptibleMask((restore) => Effect.andThen(restore(pushed), store));
    }
    return head!.hash;
  });

const commitVersion = (env: Env, appId: string, version: number, message: string) =>
  Effect.gen(function* () {
    const now = yield* Clock.currentTimeMillis;
    const [, read] = yield* call(() =>
      env.DB.batch<{ created_by: string; commit: string | null }>([
        book(env, appId, now),
        env.DB.prepare('SELECT created_by, "commit" FROM app_versions WHERE app_id = ? AND version = ?').bind(appId, version),
      ]),
    );
    const row = read!.results[0];
    if (!row) return yield* new Broken({ message: `The app has no version ${version}` });
    // A write to a version clears its commit in the same batch, so a commit that is there names the files as they are.
    if (row.commit) {
      yield* call(() => settled(env, appId).run());
      return row.commit;
    }
    // Opening the repo is a call to Artifacts like any other: a time limit cuts it off too. A handle that arrives after
    // the cut is released when it arrives, since no release is waiting for it.
    const { repo, made } = yield* Effect.acquireRelease(
      Effect.suspend(() => {
        const opening = open(env, appId, true);
        return call(() => opening).pipe(
          Effect.onInterrupt(() =>
            Effect.sync(
              () =>
                void opening.then(
                  (opened) => opened?.repo[Symbol.dispose](),
                  () => {},
                ),
            ),
          ),
          Effect.map((opened) => opened!),
        );
      }),
      ({ repo }) => Effect.sync(() => repo[Symbol.dispose]()),
      { interruptible: true },
    );
    const author = row.created_by.replace(/[<>\n]/g, '').trim() || 'Handroll';
    let rounds = 0;
    return yield* Effect.gen(function* () {
      const rows = yield* call(() => filesOf(env, appId, version));
      const sha = yield* commitFiles(env, repo, made && !rounds++, appId, version, rows, message, author);
      // The sha is stored only while the version still has exactly the files that were committed, in one statement: a
      // write that landed meanwhile is never left with a commit that names older files.
      const [stored] = yield* call(() =>
        env.DB.batch([
          env.DB.prepare(
            `UPDATE app_versions SET "commit" = ?1 WHERE app_id = ?2 AND version = ?3
             AND ?4 = (SELECT COALESCE(json_group_array(json_array(path, blob) ORDER BY path), '[]') FROM app_files WHERE app_id = ?2 AND version = ?3)`,
          ).bind(sha, appId, version, JSON.stringify(rows.map((f) => [f.path, f.blob]))),
          env.DB.prepare(
            'UPDATE app_repos SET error = NULL, failed = NULL, attempts = 0, retry_at = NULL WHERE app_id = ?2 AND EXISTS (SELECT 1 FROM app_versions WHERE app_id = ?2 AND version = ?3 AND "commit" = ?1)',
          ).bind(sha, appId, version),
        ]),
      );
      if (!stored!.meta.changes) return yield* new Changed({ message: 'The files kept changing while they were being committed' });
      return sha;
    }).pipe(Effect.retry({ times: 1, while: (error) => error._tag === 'Changed' }));
  }).pipe(Effect.scoped);

/**
 * The commit of a version as Effects, for `repos.mirror` and for tests that drive time with a test clock.
 * - `attempt`: one try, interrupted at `LIMITS.commit_ms`, which aborts the push in flight. Never fails: null when
 *   the try failed, with why on the app's row.
 * - `mirror`: starts `attempt` on its own fiber, kept alive with `waitUntil`, and waits `wait` ms for it. The commit
 *   carries on after the answer. Two tries at one commit, from this request and another, do no harm: a push is a
 *   compare-and-set on the head, and the one that loses finds the head already holds its files.
 */
export const commits = {
  attempt: (env: Env, appId: string, version: number, message: string) =>
    commitVersion(env, appId, version, message).pipe(
      Effect.timeoutOrElse({
        duration: LIMITS.commit_ms,
        orElse: () =>
          Effect.fail(
            new TimedOut({
              message: `The app's repo did not take the commit within ${LIMITS.commit_ms / 1000} seconds; what was pushed is kept, and the next try carries on from there`,
            }),
          ),
      }),
      Effect.catchCause((cause) =>
        Effect.gen(function* () {
          const now = yield* Clock.currentTimeMillis;
          yield* Effect.ignore(call(() => failed(env, appId, version, Cause.squash(cause), now)));
          return null;
        }),
      ),
    ),

  mirror: (env: Env, appId: string, version: number, message: string, wait: number) =>
    Effect.gen(function* () {
      if (!artifactsOn(env)) return null;
      const work = yield* Effect.forkDetach(commits.attempt(env, appId, version, message));
      waitUntil(run(Fiber.join(work)));
      return yield* Fiber.join(work).pipe(Effect.timeoutOrElse({ duration: wait, orElse: () => Effect.succeed(null) }));
    }),
};

export const repos: ReposCore = {
  mirror: (env, appId, version, message, wait = LIMITS.mirror_ms) => run(commits.mirror(env, appId, version, message, wait)),

  async head(env, appId) {
    using repo = (await open(env, appId, false))?.repo;
    return repo ? ((await service.head(repo))?.hash ?? null) : null;
  },

  async subject(env, appId, commit) {
    using repo = (await open(env, appId, false))?.repo;
    return ((await repo?.readCommit(commit))?.message ?? '').split('\n')[0]!.trim();
  },

  async tree(env, appId, commit, seen) {
    using repo = (await open(env, appId, false))?.repo;
    const root = (await repo?.readCommit(commit))?.treeHash;
    if (!repo || !root) throw new Error(`The app's repo has no commit ${commit}`);
    return await service.files(repo, root, seen); // awaited: the repo's handle is released when this returns
  },

  async blobs(env, appId, gits, max, each) {
    using repo = (await open(env, appId, false))?.repo;
    for (const id of gits) await each(id, repo ? await service.blob(repo, id, max) : null);
  },

  async token(env, appId, scope) {
    using repo = (await open(env, appId, true))!.repo;
    await rowFor(env, appId);
    const [info, token] = await Promise.all([repo.info(), repo.createToken(scope, LIMITS.git_token_seconds)]);
    return { remote: info.remote, token: token.plaintext, expires: Date.parse(token.expiresAt) };
  },

  async fork(env, fromAppId, toAppId) {
    using source = await env.REPOS.get(repoName(fromAppId));
    await source.fork(repoName(toAppId), { defaultBranchOnly: true });
    await rowFor(env, toAppId);
  },

  async remove(env, appId) {
    if (!artifactsOn(env)) return;
    try {
      if (!(await env.DB.prepare('SELECT 1 FROM app_repos WHERE app_id = ?').bind(appId).first())) return;
      await env.REPOS.delete(repoName(appId));
      await env.DB.prepare('DELETE FROM app_repos WHERE app_id = ?').bind(appId).run();
    } catch (error) {
      await env.DB.prepare('UPDATE app_repos SET error = ?, failed = ? WHERE app_id = ?')
        .bind(why(error), Date.now(), appId)
        .run()
        .catch(() => {});
    }
  },

  async purge(env, appId) {
    if (env.REPOS) {
      try {
        await destroy(env, appId);
      } catch (error) {
        throw new CoreError(502, 'upstream', `The app's git repo could not be deleted. Try again in a moment. (${why(error)})`);
      }
    }
    await env.DB.prepare('DELETE FROM app_repos WHERE app_id = ?').bind(appId).run();
  },

  async repair(env, now = Date.now()) {
    if (!artifactsOn(env)) return { repaired: 0 };
    let repaired = 0;
    try {
      // The newest version of each app whose booked retry is due, the longest-waiting first.
      const due = await env.DB.prepare(
        `SELECT r.app_id, v.version, v.note, v."commit" FROM app_repos r JOIN apps a ON a.id = r.app_id AND a.deleted IS NULL
         JOIN app_versions v ON v.app_id = r.app_id AND v.version = (SELECT MAX(version) FROM app_versions WHERE app_id = r.app_id)
         WHERE r.retry_at <= ? ORDER BY r.retry_at LIMIT ?`,
      )
        .bind(now, LIMITS.repair_apps)
        .all<{ app_id: string; version: number; note: string | null; commit: string | null }>();
      for (const app of due.results) {
        // Each is waited for to its end, one app at a time. A version that has its commit needs none: `mirror` only clears what was booked.
        if (await repos.mirror(env, app.app_id, app.version, app.note ?? `Version ${app.version}`, LIMITS.commit_ms + 5_000)) repaired++;
      }
    } catch (error) {
      console.error('repos.repair failed', error);
    }
    return { repaired };
  },
};
