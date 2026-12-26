// What differs between two versions of an app, from their manifests and R2. No git: the same with Artifacts off.
import { createTwoFilesPatch, FILE_HEADERS_ONLY } from 'diff';
import { CoreError, LIMITS, type Actor, type DiffCore, type FileChange, type FileEntry, type VersionDiff } from '../contract';
import { apps, canRun, filesOf } from './apps';
import { blobs } from './blobs';

/**
 * How far the line comparison looks before it gives up on one changed file. Two files with nothing in common cost the
 * square of this, and time does not pass inside a Worker while it computes, so a clock could not stop it. A file that
 * is only added or only removed has nothing to compare, and is never cut short by this.
 */
const MAX_EDITS = 4000;

const side = (f: FileEntry | undefined) => (f ? { blob: f.blob, size: f.size, content_type: f.content_type } : null);

/** A file's text, or null when it is not UTF-8 text (or holds a NUL, as binaries that happen to decode do). */
async function text(env: Env, f: FileEntry | undefined) {
  if (!f) return '';
  const body = await blobs.get(env, f.blob);
  if (!body) return null;
  try {
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(await new Response(body).arrayBuffer());
    return decoded.includes('\0') ? null : decoded;
  } catch {
    return null;
  }
}

/** Whether a stored file's bytes are text, as `text` decides it, read piece by piece: a file too large for a diff may be too large to hold. */
export async function isText(body: ReadableStream<Uint8Array>) {
  const decoder = new TextDecoder('utf-8', { fatal: true });
  try {
    for await (const piece of body) if (decoder.decode(piece, { stream: true }).includes('\0')) return false;
    decoder.decode();
    return true;
  } catch {
    return false;
  }
}

export const versionDiff: DiffCore['versionDiff'] = (env, actor, appId, q) => compare(env, actor, appId, q) as Promise<VersionDiff>;

/**
 * What approving a pinned publish would make live: the pinned files against the live version, read in the same query
 * that checks them, or null while the version's files are not the pinned ones (approving it then would be refused).
 */
export const pinnedDiff = (env: Env, actor: Actor, appId: string, version: number, pinned: Record<string, string>) =>
  compare(env, actor, appId, { to: version }, pinned);

async function compare(env: Env, actor: Actor, appId: string, q: { to: number; from?: number | null }, pinned?: Record<string, string>) {
  if (actor.type !== 'session' && actor.type !== 'agent') throw new CoreError(403, 'forbidden', 'Only the owner or an agent can compare versions');
  const app = await apps.get(env, actor, appId);
  const known = (version: number) => {
    const found = Number.isInteger(version) ? app.versions.find((v) => v.version === version) : undefined;
    if (!found) throw new CoreError(404, 'not_found', `This app has no version ${version}`);
    return { version: found.version, commit: found.commit };
  };
  const to = known(q.to);
  const base = q.from === undefined ? app.live_version : q.from;
  const from = base === null ? null : known(base);

  const [before, after] = await Promise.all([from ? filesOf(env, actor.owner, app.id, from.version) : [], filesOf(env, actor.owner, app.id, to.version)]);
  if (pinned && (after.length !== Object.keys(pinned).length || after.some((f) => pinned[f.path] !== f.blob))) return null;
  const was = new Map(before.map((f) => [f.path, f]));
  const now = new Map(after.map((f) => [f.path, f]));
  const paths = [...new Set([...was.keys(), ...now.keys()])].sort();

  const files: FileChange[] = [];
  let unchanged = 0;
  let bytes = 0;
  let read = 0;
  let cut = false;
  for (const path of paths) {
    const [a, b] = [was.get(path), now.get(path)];
    if (a && b && a.blob === b.blob) {
      unchanged++;
      continue;
    }
    let patch: string | null = null;
    let readable = !!b;
    if ((a?.size ?? 0) <= LIMITS.diff_file_bytes && (b?.size ?? 0) <= LIMITS.diff_file_bytes) {
      if (cut || read >= LIMITS.diff_files) {
        cut = true;
      } else {
        read++;
        const [old, fresh] = await Promise.all([text(env, a), text(env, b)]);
        readable = !!b && fresh !== null;
        const made =
          old === null || fresh === null
            ? undefined
            : createTwoFilesPatch(path, path, old, fresh, undefined, undefined, {
                context: 3,
                headerOptions: FILE_HEADERS_ONLY,
                ...(a && b && { maxEditLength: MAX_EDITS }),
              });
        if (made !== undefined) {
          if (bytes + made.length > LIMITS.diff_bytes) cut = true;
          else {
            patch = made;
            bytes += made.length;
          }
        }
      }
    }
    files.push({
      path,
      change: !a ? 'added' : !b ? 'removed' : 'changed',
      before: side(a),
      after: side(b),
      patch,
      runs: !!b && canRun(b.content_type),
      text: readable,
    });
  }
  return { from, to, files, unchanged, cut };
}
